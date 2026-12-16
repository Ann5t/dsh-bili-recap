import { chartChecks } from './numbers.js'
import { audience } from './audience.js'
/**
 * RecapEngine — the stateful, testable core behind the four model tools.
 *
 * `prepare` resolves a link and produces a transcript (subtitles first,
 * chunked DeepSeek ASR otherwise). `readTranscript` pages the transcript so a
 * child agent can read it without dumping everything into one result.
 * `captureFrames` downloads still frames only at the timestamps the child
 * asks for. `saveSummary` writes the Markdown source and the self-contained
 * HTML copy.
 */

import { migrate, checkpoint, publish, progress } from './library.js'
import { mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { BILI_REFERER, BILI_UA } from './bilibili.js'
import { runExecutable } from './ffmpeg.js'
import { readJson, writeJson, workIdFor } from './work-store.js'
import { formatTime, parseTimestamp, timeSlug } from './url.js'
import {
  buildChatMarkdown,
  buildSummaryFileLinks,
  buildSummaryMarkdown,
  inspectSummarySections,
  transcriptSourceLabel,
  writeSummaryArtifacts,
} from './summary-export.js'

const DEFAULT_ASR_CHUNK_SECONDS = 60
const DEFAULT_READ_LIMIT = 80
const MAX_READ_LIMIT = 200
const MAX_READ_CHARS = 14_000

function isAbort(error, signal) {
  return signal?.aborted === true || error?.name === 'AbortError' || error?.code === 'ABORT_ERR'
}

function roundSeconds(value) {
  return Math.round(Number(value) * 1000) / 1000
}

function normalizeAsrText(value) {
  return String(value ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function fileExists(path) {
  try {
    const info = await stat(path)
    return info.isFile() && info.size > 0
  } catch {
    return false
  }
}

/**
 * Walk the RIFF chunks (FFmpeg's WAV muxer adds a LIST metadata chunk).
 * The DSH DeepSeek ASR provider, however, requires the strict canonical
 * 44-byte header layout with `data` immediately at offset 36.
 *
 * @param {Buffer} data
 */
function inspectWav(data) {
  if (
    data.length < 44 ||
    data.toString('ascii', 0, 4) !== 'RIFF' ||
    data.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw new Error('不是有效的 WAV 分片')
  }
  let offset = 12
  let format
  let pcm
  while (offset + 8 <= data.length) {
    const id = data.toString('ascii', offset, offset + 4)
    const size = data.readUInt32LE(offset + 4)
    if (id === 'fmt ' && offset + 16 <= data.length) {
      format = {
        audioFormat: data.readUInt16LE(offset + 8),
        channels: data.readUInt16LE(offset + 10),
        sampleRate: data.readUInt32LE(offset + 12),
        byteRate: data.readUInt32LE(offset + 16),
        blockAlign: data.readUInt16LE(offset + 20),
        bitsPerSample: data.readUInt16LE(offset + 22),
      }
    }
    if (id === 'data') {
      if (offset + 8 + size > data.length) throw new Error('WAV 分片的 data 块不完整')
      pcm = data.subarray(offset + 8, offset + 8 + size)
      break
    }
    offset += 8 + size + (size % 2)
  }
  if (!format) throw new Error('WAV 分片缺少有效的 fmt 块')
  if (!pcm) throw new Error('WAV 分片缺少 data 块')
  return { format, pcm }
}

/** @param {Buffer} data */
export function wavDurationSeconds(data) {
  const { format, pcm } = inspectWav(data)
  if (!(format.byteRate > 0)) throw new Error('WAV 分片的 byteRate 无效')
  return pcm.length / format.byteRate
}

/**
 * Re-wrap FFmpeg's WAV segment (which carries a LIST chunk) as the strict
 * canonical 16 kHz mono PCM16 WAV accepted by the DeepSeek ASR provider.
 *
 * @param {Buffer} data
 */
export function canonicalAsrWav(data) {
  const { format, pcm } = inspectWav(data)
  if (
    format.audioFormat !== 1 ||
    format.channels !== 1 ||
    format.sampleRate !== 16000 ||
    format.bitsPerSample !== 16
  ) {
    throw new Error('FFmpeg 分片不是 16 kHz 单声道 PCM16 WAV，无法发送给 DeepSeek ASR')
  }
  const payload = pcm.length % 2 === 0 ? pcm : pcm.subarray(0, pcm.length - 1)
  const out = Buffer.alloc(44 + payload.length)
  out.write('RIFF', 0, 'ascii')
  out.writeUInt32LE(36 + payload.length, 4)
  out.write('WAVE', 8, 'ascii')
  out.write('fmt ', 12, 'ascii')
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(16000, 24)
  out.writeUInt32LE(32000, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36, 'ascii')
  out.writeUInt32LE(payload.length, 40)
  payload.copy(out, 44)
  return out
}

// Keep signed URLs, local paths and provider messages out of artifacts.
function audioCode(error) {
  const code = error?.cause?.code ?? error?.code
  if (code === 'MEDIA_HOST') return '媒体域名未获准'
  if (Number.isInteger(error?.status)) return 'HTTP ' + error.status
  if (Number.isInteger(code)) return 'API ' + code
  if (/^(?:E[A-Z_]{2,24}|UND_ERR_[A-Z_]+|sign-in-required|api-key-invalid|quota-exceeded|rate-limited|invalid-audio|service-unavailable|timeout|service-error)$/.test(code)) return code
  return error?.name === 'TimeoutError' ? 'timeout' : '未返回错误码'
}
function temporary(error) {
  return /^(?:HTTP (?:408|50[0234])|ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR_(?:CONNECT_TIMEOUT|SOCKET)|timeout)$/.test(audioCode(error)) ||
    error?.message === 'fetch failed'
}

function asrFailureMessage(error, segment, segmentCount, completed) {
  const code = typeof error?.code === 'string' ? error.code : ''
  const labels = {
    'sign-in-required': 'DeepSeek 账号未登录或登录已失效',
    'api-key-invalid': 'DeepSeek API Key 无效',
    'quota-exceeded': 'DeepSeek 账号余额/额度不足',
    'rate-limited': 'DeepSeek ASR 暂时限流',
    'invalid-audio': '音频分片格式不被 ASR 接受',
    'service-unavailable': 'DeepSeek ASR 服务暂时不可用',
    timeout: 'DeepSeek ASR 请求超时',
    'service-error': 'DeepSeek ASR 服务返回错误',
  }
  const reason = labels[code] ?? String(error?.message ?? '未知错误').slice(0, 300)
  return `DeepSeek ASR 在第 ${segment.index + 1}/${segmentCount} 片（从 ${formatTime(segment.start)} 起）失败：${reason}${code ? `（${code}）` : ''}。已完成 ${completed} 片的转写已缓存，修复后可重试，已完成的片段不会重复计费。`
}

function sanitizeFfmpegError(error, secret) {
  let detail = String(error?.stderr ?? '').trim()
  if (detail === '') detail = String(error?.message ?? '未知错误')
  if (secret) detail = detail.replaceAll(secret, '[redacted]')
  detail = detail.replace(/https?:\/\/[^\s'"]+/gi, '[media]').replace(/\s+/g, ' ').trim().slice(-800)
  if (error?.code === 'ENOENT') return 'FFmpeg 可执行文件不存在'
  if (error?.killed || error?.code === 'ETIMEDOUT' || /timed?\s*out/i.test(String(error?.message ?? '')))
    return 'FFmpeg 执行超时'
  return detail || `FFmpeg 失败（退出码 ${String(error?.code ?? '未知')}）`
}

export class RecapEngine {
  /**
   * @param {{
   *   client: import('./bilibili.js').BiliClient,
   *   store: import('./work-store.js').WorkStore,
   *   ffmpeg: import('./ffmpeg.js').FfmpegRuntime,
   *   getSpeechToText?: () => any,
   *   now?: () => Date,
   *   asrChunkSeconds?: number,
   * }} options
   */
  constructor({
    client,
    store,
    ffmpeg,
    getSpeechToText = () => undefined,
    now = () => new Date(),
    asrChunkSeconds = DEFAULT_ASR_CHUNK_SECONDS,
  }) {
    this.client = client
    this.store = store
    this.ffmpeg = ffmpeg
    this.getSpeechToText = getSpeechToText
    this.now = now
    this.asrChunkSeconds = asrChunkSeconds
    this._locks = new Map()
  }

  _nowIso() {
    const value = this.now()
    return (value instanceof Date ? value : new Date(value)).toISOString()
  }

  /**
   * Serialize mutating operations on one work directory. The lock is an
   * in-process barrier only; all durable state is still written atomically.
   *
   * @template T
   * @param {string} key
   * @param {() => Promise<T>} task
   */
  _withLock(key, task) {
    const previous = this._locks.get(key) ?? Promise.resolve()
    let release
    const mine = new Promise((resolve) => {
      release = resolve
    })
    this._locks.set(key, mine)
    return (async () => {
      await previous
      try {
        return await task()
      } finally {
        release()
        if (this._locks.get(key) === mine) this._locks.delete(key)
      }
    })()
  }

  /**
   * @param {string} input
   * @param {{signal?: AbortSignal}} [options]
   */
  async prepare(input, { signal, authorize } = {}) {
    const video = await this.client.resolveVideo(String(input ?? ''), signal)
    await authorize?.(video)
    const workId = workIdFor(video)
    return this._withLock(workId, async () => {
      const paths = await this.store.ensure(workId)
      await migrate(this.store, video)
      await progress(paths, '准备字幕与音频')
      const oldMeta = await this.store.readMeta(workId)
      const fetchedAt = this._nowIso()
      const meta = {
        workId,
        bvid: video.bvid,
        aid: video.aid,
        cid: video.cid,
        page: video.page,
        pageCount: video.pageCount,
        title: video.title,
        pageTitle: video.pageTitle,
        owner: video.owner,
        ownerMid: video.ownerMid,
        duration: video.duration,
        description: video.description,
        cover: video.cover,
        watchUrl: video.watchUrl,
        timeLinkTemplate: video.timeLinkTemplate,
        createdAt: oldMeta?.createdAt ?? fetchedAt,
        fetchedAt,
      }
      await this.store.writeMeta(workId, meta)

      let transcript = await this.store.readTranscript(workId).catch((e) => {
        if (e instanceof SyntaxError) return null
        throw e
      })
      const warnings = []
      let reused = false
      if (
        transcript &&
        transcript.complete !== false &&
        Number(transcript.cid) === Number(video.cid) &&
        Array.isArray(transcript.segments) &&
        (transcript.segments.length > 0 || transcript.source === 'visual')
      ) {
        reused = true
      } else {
        const subtitles = await this.client.getSubtitles(video.bvid, video.cid, signal)
        if (subtitles.status === 'ok' && Array.isArray(subtitles.segments) && subtitles.segments.length > 0) {
          transcript = {
            workId,
            cid: video.cid,
            source: 'subtitle',
            language: subtitles.language ?? null,
            languageLabel: subtitles.languageLabel ?? null,
            createdAt: this._nowIso(),
            complete: true,
            segments: subtitles.segments,
          }
        } else {
          if (typeof subtitles.warning === 'string' && subtitles.warning.trim() !== '')
            warnings.push(subtitles.warning)
          const diagnostic = { stage: '语音服务初始化', retries: [] }
          try {
            transcript = await this._transcribeByAsr(video, workId, { signal, diagnostic })
          } catch (error) {
            if (isAbort(error, signal)) throw error
            const missing = /没有独立音轨|没有可用的音频/.test(error.message)
            transcript = {
              workId,
              cid: video.cid,
              source: 'visual',
              segments: [],
              complete: missing,
              reason: missing ? '无音轨' : diagnostic.stage + '失败（' + audioCode(error) + '），仅据画面分析，未核验语音',
              ...(!missing && { audioFailure: { ...diagnostic, code: audioCode(error) } }),
            }
            warnings.push(transcript.reason)
          }
          if (diagnostic.retries.length) transcript.audioRetries = diagnostic.retries
        }
        await writeJson(join(paths.dir, 'checkpoint.json'), { read: [] })
        await this.store.writeTranscript(workId, transcript)
      }

      await progress(paths, reused ? '已复用转写，等待分析' : '已准备材料，等待分析')
      const characterCount = transcript.segments.reduce(
        (sum, segment) => sum + String(segment.text ?? '').length,
        0,
      )
      return {
        kind: 'bili-recap-prepared',
        workId,
        bvid: meta.bvid,
        title: meta.title,
        chartChecks: chartChecks(transcript.segments, meta.duration),
        creatorDescription: meta.description?.slice(0,800),
        audience: await audience(this.client,video,signal),
        pageTitle: meta.pageTitle,
        owner: meta.owner,
        duration: meta.duration,
        durationLabel: formatTime(meta.duration),
        page: meta.page,
        pageCount: meta.pageCount,
        watchUrl: meta.watchUrl,
        timeLinkTemplate: meta.timeLinkTemplate,
        audioFailure: transcript.audioFailure,
        source: transcript.source,
        sourceLabel: transcriptSourceLabel(transcript),
        language: transcript.language ?? null,
        languageLabel: transcript.languageLabel ?? null,
        chunkSeconds: transcript.chunkSeconds ?? null,
        segmentCount: transcript.segments.length,
        characterCount,
        transcriptPath: paths.transcriptText,
        transcriptJsonPath: paths.transcript,
        outputDir: paths.dir,
        transcriptReused: reused,
        warnings,
        coverageCount: (await checkpoint(paths)).read.length,
        hasDraft: await fileExists(join(paths.dir, 'draft.json')),
        gaps: transcript.gaps ?? [],
        nextStep: transcript.audioFailure
          ? '音频未取得。优先使用缓存截图，按画面可见证据交付视觉版。不要推断口述或重复准备。'
          : transcript.source === 'visual'
            ? '结合 changes 采样全片代表画面，只有影响主旨的疑点才补查，标明无语音或转写失败。'
            : '先用 bili_recap_read_transcript 分页读完整转写稿，再决定哪些时刻需要 bili_recap_capture_frames。',
      }
    })
  }

  /**
   * @param {any} video
   * @param {string} workId
   * @param {{signal?: AbortSignal}} options
   */
  async _transcribeByAsr(video, workId, { signal, diagnostic = { retries: [] } }) {
    const stt = this.getSpeechToText()
    if (!stt || typeof stt.resolve !== 'function' || typeof stt.transcribe !== 'function') {
      throw new Error(
        'DSH 内置语音转写服务（speechToText）不可用。请确认 DSH 的语音输入与 DeepSeek 账号已可用，再重试。',
      )
    }
    diagnostic.stage = 'FFmpeg 检测'
    const ffmpeg = await this.ffmpeg.ensureAvailable({ signal })
    const paths = this.store.pathsFor(workId)
    diagnostic.stage = '音频缓存准备'
    const asrDir = paths.asr
    const stateFile = join(asrDir, 'state.json')
    const chunkSeconds = Math.max(5, Math.min(110, Number(this.asrChunkSeconds) || DEFAULT_ASR_CHUNK_SECONDS))
    const durationMs = Math.round(Number(video.duration) * 1000)
    let state = await readJson(stateFile, null)
    if (
      !state ||
      state.cid !== video.cid ||
      state.durationMs !== durationMs ||
      state.chunkSeconds !== chunkSeconds ||
      !Array.isArray(state.segments) ||
      state.segments.length === 0
    ) {
      state = null
    }

    if (state === null) {
      await rm(asrDir, { recursive: true, force: true })
      await mkdir(asrDir, { recursive: true })
      diagnostic.stage = '获取播放地址'
      const play = await this.client.getPlayInfo(video.bvid, video.cid, signal, 1080, video.duration)
      const audioSource = play.audioUrl || (play.muxed ? play.videoUrl : '')
      if (!audioSource) throw new Error('这个视频没有独立音轨可用于 ASR；也无法回退到字幕。')
      const audioFile = join(asrDir, 'source.m4s')
      diagnostic.stage = '音频下载'
      const backup = play.audioBackups?.find(url => url !== audioSource)
      const download = async url => {
        const result = await this.client.downloadToFile(url, audioFile, { signal })
        if (result?.total > 0 && result.bytes !== result.total)
          throw Object.assign(new Error('音频不完整'), { code: 'ECONNRESET' })
      }
      try {
        await download(audioSource)
      } catch (error) {
        if (isAbort(error, signal) || !(temporary(error) || (backup && error.code === 'MEDIA_HOST'))) throw error
        diagnostic.retries.push({ stage: diagnostic.stage, code: audioCode(error), backup: !!backup })
        await download(backup || audioSource)
      }
      diagnostic.stage = 'FFmpeg 音频切分'
      try {
        await runExecutable(
          ffmpeg,
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-nostdin',
            '-y',
            '-i',
            audioFile,
            '-vn',
            '-map',
            '0:a:0',
            '-ac',
            '1',
            '-ar',
            '16000',
            '-c:a',
            'pcm_s16le',
            '-f',
            'segment',
            '-segment_time',
            String(chunkSeconds),
            '-reset_timestamps',
            '1',
            join(asrDir, 'seg-%03d.wav'),
          ],
          { signal, timeoutMs: 15 * 60_000, maxBuffer: 16 * 1024 * 1024 },
        )
      } catch (error) {
        if (isAbort(error, signal)) throw signal?.reason ?? error
        throw new Error(`FFmpeg 音频切分失败：${sanitizeFfmpegError(error)}`, { cause: error })
      }
      const names = (await readdir(asrDir)).filter((name) => /^seg-\d+\.wav$/.test(name)).sort()
      if (names.length === 0) throw new Error('FFmpeg 没有生成任何 WAV 分片，无法转写。')
      const segments = []
      let cursor = 0
      for (const [index, name] of names.entries()) {
        const bytes = await readFile(join(asrDir, name))
        const audioSeconds = wavDurationSeconds(bytes)
        if (!(audioSeconds > 0)) continue
        segments.push({
          index,
          file: name,
          start: roundSeconds(cursor),
          end: roundSeconds(cursor + audioSeconds),
          audioSeconds: roundSeconds(audioSeconds),
        })
        cursor += audioSeconds
      }
      if (segments.length === 0) throw new Error('FFmpeg 生成的 WAV 分片时长为零，无法转写。')
      state = {
        version: 1,
        cid: video.cid,
        durationMs,
        chunkSeconds,
        audioBytes: (await stat(audioFile)).size,
        segments,
        chunks: {},
        updatedAt: this._nowIso(),
      }
      await writeJson(stateFile, state)
      await rm(audioFile, { force: true })
    }

    const priorChunks = new Set(Object.keys(state.chunks))
    const segmentCount = state.segments.length
    for (const segment of state.segments) {
      const done = state.chunks[String(segment.index)]
      if (done && typeof done.text === 'string') continue
      signal?.throwIfAborted?.()
      diagnostic.stage = '读取音频分片 ' + (segment.index + 1) + '/' + segmentCount
      const wavBytes = canonicalAsrWav(await readFile(join(asrDir, segment.file)))
      if (wavBytes.subarray(44).every((byte) => byte === 0)) {
        state.chunks[String(segment.index)] = { text: '', silence: true }
        await writeJson(stateFile, state)
        continue
      }
      await progress(paths, '语音转写 ' + (Object.keys(state.chunks).length + 1) + '/' + segmentCount)
      diagnostic.stage = '准备 ASR 请求 ' + (segment.index + 1) + '/' + segmentCount
      let spec
      try {
        spec = stt.resolve({
          audio: new Uint8Array(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength),
          providerId: 'deepseek-asr',
        })
      } catch (error) {
        throw new Error(`无法为 DeepSeek ASR 准备音频：${error?.message ?? error}`, { cause: error })
      }
      diagnostic.stage = 'ASR 转写 ' + (segment.index + 1) + '/' + segmentCount
      let result
      try {
        result = await stt.transcribe(spec, signal)
      } catch (error) {
        if (isAbort(error, signal)) throw signal?.reason ?? error
        const completed = Object.keys(state.chunks).length
        throw new Error(asrFailureMessage(error, segment, segmentCount, completed), { cause: error })
      }
      state.chunks[String(segment.index)] = {
        text: normalizeAsrText(result?.text),
        audioSeconds: Number(result?.audioSeconds) || segment.audioSeconds,
        inferenceSeconds: Number(result?.inferenceSeconds) || 0,
      }
      state.updatedAt = this._nowIso()
      await writeJson(stateFile, state)
    }

    const segments = []
    for (const segment of state.segments) {
      const done = state.chunks[String(segment.index)]
      const text = normalizeAsrText(done?.text)
      if (text === '') continue
      segments.push({ start: segment.start, end: segment.end, text })
    }

    await rm(asrDir, { recursive: true, force: true })
    return {
      workId,
      cid: video.cid,
      source: segments.length ? 'asr' : 'visual',
      gaps: state.segments
        .filter((s) => !state.chunks[s.index]?.text)
        .map(({ start, end }) => ({ start, end })),
      reason: segments.length ? undefined : Object.values(state.chunks).every((c) => c.silence) ? '全程静音' : '无可识别语音',
      asrSeconds: Object.entries(state.chunks).reduce(
        (n, [k, c]) => n + (priorChunks.has(k) ? 0 : c.audioSeconds || 0),
        0,
      ),
      language: null,
      languageLabel: 'DeepSeek ASR',
      chunkSeconds,
      createdAt: this._nowIso(),
      complete: true,
      segments,
    }
  }

  /**
   * @param {string} workId
   * @param {{offset?: number, limit?: number}} [options]
   */
  async readTranscript(workId, { offset = 0, limit = DEFAULT_READ_LIMIT } = {}) {
    const transcript = await this.store.readTranscript(workId)
    if (!transcript || !Array.isArray(transcript.segments)) {
      throw new Error('还没有这个视频的转写稿。请先调用 bili_recap_prepare。')
    }
    const total = transcript.segments.length
    const numericOffset = Number(offset)
    const start = Number.isInteger(numericOffset) && numericOffset > 0 ? Math.min(numericOffset, total) : 0
    const numericLimit = Number(limit)
    const maxLines =
      Number.isInteger(numericLimit) && numericLimit > 0
        ? Math.min(numericLimit, MAX_READ_LIMIT)
        : DEFAULT_READ_LIMIT
    const lines = []
    let chars = 0
    for (let index = start; index < total && lines.length < maxLines; index += 1) {
      const segment = transcript.segments[index]
      const text = String(segment.text ?? '')
      if (lines.length > 0 && chars + text.length > MAX_READ_CHARS) break
      lines.push({
        n: index + 1,
        at: roundSeconds(segment.start),
        atLabel: formatTime(segment.start),
        end: roundSeconds(segment.end),
        endLabel: formatTime(segment.end),
        text,
      })
      chars += text.length
    }
    const nextOffset = start + lines.length
    await this._withLock(workId, async () => {
      const p = this.store.pathsFor(workId)
      const cp = await checkpoint(p)
      cp.read = [...new Set([...cp.read, ...lines.map((_, i) => start + i)])]
      await writeJson(join(p.dir, 'checkpoint.json'), cp)
      await progress(p, '已提供转写 ' + cp.read.length + '/' + total)
    })
    return {
      workId,
      source: transcript.source,
      sourceLabel: transcriptSourceLabel(transcript),
      total,
      offset: start,
      nextOffset,
      hasMore: nextOffset < total,
      lines,
    }
  }

  /**
   * Capture frames at the requested timestamps. No total frame budget is
   * applied; the child agent decides which moments are worth looking at.
   *
   * @param {string} workId
   * @param {Array<{at: string | number, reason?: string}>} requests
   * @param {{signal?: AbortSignal}} [options]
   */
  async captureFrames(workId, requests, { signal } = {}) {
    if (!Array.isArray(requests) || requests.length === 0)
      throw new Error('frames 必须是非空数组，每项包含 at（秒或 mm:ss）。')
    return this._withLock(workId, async () => {
      const meta = await this.store.readMeta(workId)
      if (!meta) throw new Error('还没有这个视频的准备工作。请先调用 bili_recap_prepare。')
      const paths = this.store.pathsFor(workId)
      const wanted = []
      const seen = new Set()
      for (const [index, item] of requests.entries()) {
        const raw =
          typeof item === 'object' && item !== null ? (item.at ?? item.time ?? item.timestamp) : item
        const parsed = parseTimestamp(raw)
        if (parsed === null)
          throw new Error(`frames[${index}].at 不是有效的时间：${String(raw ?? '')}。请用秒数或 mm:ss。`)
        if (parsed < 0 || parsed >= Number(meta.duration))
          throw new Error(`frames[${index}].at=${String(raw)} 超过了视频时长 ${formatTime(meta.duration)}。`)
        const at = roundSeconds(Math.min(parsed, Math.max(0, Number(meta.duration) - 0.05)))
        const height = [480, 720, 1080].includes(item?.height) ? item.height : 480
        const crop = item?.crop
        if (
          crop &&
          (!Array.isArray(crop) ||
            crop.length !== 4 ||
            !crop.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ||
            crop[2] <= 0 ||
            crop[3] <= 0 ||
            crop[0] + crop[2] > 1 ||
            crop[1] + crop[3] > 1)
        )
          throw Error('裁剪范围无效')
        const key = JSON.stringify([at, height, crop])
        if (seen.has(key)) continue
        seen.add(key)
        wanted.push({ at, height, crop, key, reason: String(item?.reason ?? '').trim() || '未说明' })
      }

      let frames = await this.store.readFrames(workId)
      const byAt = new Map(
        frames.map((frame) => [JSON.stringify([roundSeconds(frame.at), frame.height, frame.crop]), frame]),
      )
      const selections = new Map()
      const staleIds = new Set()
      for (const request of wanted) {
        const existing =
          byAt.get(request.key) ||
          frames.find((f) => !request.crop && !f.crop && f.at === request.at && f.height >= request.height)
        if (existing) {
          const absolute = join(paths.dir, existing.file)
          if (await fileExists(absolute)) {
            selections.set(request.key, {
              ...existing,
              reason: request.reason,
              reused: true,
              absolutePath: absolute,
            })
          } else {
            staleIds.add(existing.id)
          }
        }
      }
      if (staleIds.size > 0) frames = frames.filter((frame) => !staleIds.has(frame.id))

      const failures = []
      const need = wanted.filter((request) => !selections.has(request.key))
      if (need.length > 0) {
        const ffmpeg = await this.ffmpeg.ensureAvailable({ signal })
        const live = await this.client.resolveVideo(meta.watchUrl, signal)
        if (workIdFor(live) !== workId) throw Error('片源已更新，请重新选择阅读层级')
        const tracks = new Map()
        let nextId =
          frames.reduce((max, frame) => {
            const number = Number(String(frame.id ?? '').replace(/^frame-/, ''))
            return Number.isFinite(number) ? Math.max(max, number) : max
          }, 0) + 1
        for (const request of need) {
          signal?.throwIfAborted?.()
          const id = `frame-${String(nextId).padStart(3, '0')}`
          const fileName = `${id}-${timeSlug(request.at)}.jpg`
          const absolute = join(paths.images, fileName)
          await mkdir(paths.images, { recursive: true })
          await progress(paths, '画面核验 · 已提取 ' + frames.length + ' 张')
          if (!tracks.has(request.height))
            tracks.set(
              request.height,
              await this.client.getPlayInfo(meta.bvid, meta.cid, signal, request.height, meta.duration),
            )
          const play = tracks.get(request.height)
          if (!play.videoUrl) throw Error('无可用画面')
          try {
            await this.client.queue?.gate(signal)
            await this._captureOneFrame({
              ffmpeg,
              crop: request.crop,
              height: request.height,
              videoUrl: play.videoUrl,
              at: request.at,
              output: absolute,
              signal,
            })
          } catch (error) {
            if (isAbort(error, signal) || wanted.length === 1) throw error
            failures.push({at:request.at,reason:'抽帧失败，未作证据'})
            tracks.delete(request.height)
            continue
          }
          const record = {
            id,
            at: request.at,
            height: request.height,
            sourceHeight: play.videoHeight,
            crop: request.crop,
            atLabel: formatTime(request.at),
            file: `images/${fileName}`,
            reason: request.reason,
            capturedAt: this._nowIso(),
          }
          frames.push(record)
          byAt.set(request.key, record)
          selections.set(request.key, { ...record, reused: false, absolutePath: absolute })
          nextId += 1
          await this.store.writeFrames(workId, frames)
        }
      }

      if(!selections.size && failures.length) throw Error("本批抽帧失败，请标明处理失败，不要逐张重试")
      const ordered = wanted.filter(r=>selections.has(r.key)).map((request) => {
        const selected = selections.get(request.key)
        const { absolutePath, ...publicFrame } = selected
        return { ...publicFrame, absolutePath }
      })
      return { workId, frames: ordered, failures }
    })
  }

  async _captureOneFrame({ ffmpeg, videoUrl, at, output, signal, height, crop }) {
    await rm(output, { force: true })
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-y',
      '-user_agent',
      BILI_UA,
      '-referer',
      BILI_REFERER,
    ]
    args.push(
      '-ss',
      String(at),
      '-i',
      videoUrl,
      '-vf',
      (crop ? 'crop=iw*' + crop[2] + ':ih*' + crop[3] + ':iw*' + crop[0] + ':ih*' + crop[1] + ',' : '') +
        'scale=-2:min(ih\\,' +
        height +
        ')',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      '-an',
      output,
    )
    try {
      await runExecutable(ffmpeg, args, { signal, timeoutMs: 120_000, maxBuffer: 4 * 1024 * 1024 })
    } catch (error) {
      if (isAbort(error, signal)) throw signal?.reason ?? error
      throw new Error(`在 ${formatTime(at)} 抽帧失败：${sanitizeFfmpegError(error, videoUrl)}`)
    }
    if (!(await fileExists(output))) throw new Error(`在 ${formatTime(at)} 抽帧失败：FFmpeg 没有产生图片。`)
  }

  /**
   * @param {string} workId
   * @param {string} markdown
   * @param {{signal?: AbortSignal}} [options]
   */
  async saveSummary(workId, markdown, { signal, analysis } = {}) {
    if (typeof markdown !== 'string' || (!analysis && markdown.trim() === ''))
      throw new Error('markdown 摘要正文不能为空。')
    return this._withLock(workId, async () => {
      signal?.throwIfAborted?.()
      const meta = await this.store.readMeta(workId)
      const transcript = await this.store.readTranscript(workId)
      if (!meta) throw new Error('还没有这个视频的准备工作。请先调用 bili_recap_prepare。')
      if (!transcript) throw new Error('还没有这个视频的转写稿，无法生成摘要。')
      let body = markdown.replace(/\r\n/g, '\n').trim()
      // The exporter writes the title and metadata header. If the model
      // follows the instruction this is already absent; tolerate a duplicate
      // top-level title that equals the video title.
      const firstLine = body.match(/^#\s+(.+)\n+/)
      if (firstLine && firstLine[1].trim() === String(meta.title ?? '').trim()) {
        body = body.slice(firstLine[0].length).trim()
      }
      if (!analysis && body.length < 20) throw new Error('摘要正文太短，请写出完整的结论、分章要点与局限。')
      if (workId.includes('__')) return publish(this.store, meta, transcript, body, analysis)
      const fullMarkdown = buildSummaryMarkdown({ meta, transcript, body, generatedAt: this.now() })
      const outputDir = this.store.pathsFor(workId).dir
      const written = await writeSummaryArtifacts({ outputDir, markdown: fullMarkdown, title: meta.title })
      const fileLinks = buildSummaryFileLinks(written.mdPath, written.htmlPath)
      const chatMarkdown = `${buildChatMarkdown(fullMarkdown, outputDir)}\n\n---\n\n${fileLinks}`
      const sections = inspectSummarySections(body)
      const warnings = []
      if (sections.missing.length > 0) warnings.push(`摘要缺少默认章节：${sections.missing.join('、')}。`)
      if (written.missingImages.length > 0)
        warnings.push(`以下图片引用没有找到或无法内嵌：${written.missingImages.join('、')}。`)
      return {
        kind: 'bili-recap-summary-saved',
        workId,
        title: meta.title,
        mdPath: written.mdPath,
        htmlPath: written.htmlPath,
        outputDir,
        chatMarkdown,
        fileLinks,
        warnings,
        imageCount: (await this.store.readFrames(workId)).length,
      }
    })
  }
}
