import { measure } from './timing.js'
import { isAbort, isMediaTooShort, roundSeconds, sanitizeFfmpegError } from './media-utils.js'
import { IncompleteMediaError } from './bilibili.js'
import { canonicalAsrWav, wavDurationSeconds } from './wav.js'
import { mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from './work-store.js'
import { runExecutable } from './ffmpeg.js'
import { formatTime } from './url.js'
export const DEFAULT_ASR_CHUNK_SECONDS = 60
function normalizeAsrText(value) {
  return String(value ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Keep signed URLs, local paths and provider messages out of artifacts.
export function audioCode(error) {
  const code = error?.cause?.code ?? error?.code
  if (code === 'MEDIA_HOST') return '媒体域名未获准'
  if (Number.isInteger(error?.status)) return 'HTTP ' + error.status
  if (Number.isInteger(code)) return 'API ' + code
  if (
    /^(?:E[A-Z_]{2,24}|UND_ERR_[A-Z_]+|sign-in-required|api-key-invalid|quota-exceeded|rate-limited|invalid-audio|service-unavailable|timeout|service-error)$/.test(
      code,
    )
  )
    return code
  return error?.name === 'TimeoutError' ? 'timeout' : '未返回错误码'
}
function temporary(error) {
  return (
    /^(?:HTTP (?:408|50[0234])|ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR_(?:(?:CONNECT|HEADERS|BODY)_TIMEOUT|SOCKET)|timeout)$/.test(
      audioCode(error),
    ) || error?.message === 'fetch failed'
  )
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

export async function transcribeAudio(
  { client, ffmpeg: runtime, store, getSpeechToText, asrChunkSeconds, nowIso },
  video,
  workId,
  { signal, diagnostic, report },
) {
  const paths = store.pathsFor(workId)
  diagnostic.stage = '音频缓存准备'
  const asrDir = paths.asr
  const stateFile = join(asrDir, 'state.json')
  const chunkSeconds = Math.max(5, Math.min(110, Number(asrChunkSeconds) || DEFAULT_ASR_CHUNK_SECONDS))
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

  async function checkDuration(seconds) {
    if (!isMediaTooShort(seconds, video.duration)) return
    await store.clearAsrStaging(workId).catch(() => {})
    throw new IncompleteMediaError('解码后的音频时长明显短于原片，停止分析。')
  }
  if (state) await checkDuration(state.segments.at(-1).end)

  const isDone = ({ index }) => typeof state.chunks[index]?.text === 'string'
  let stt
  if (!state?.segments.every(isDone)) {
    diagnostic.stage = '语音服务初始化'
    stt = getSpeechToText()
    if (!stt || typeof stt.resolve !== 'function' || typeof stt.transcribe !== 'function') {
      throw new Error(
        'DSH 内置语音转写服务（speechToText）不可用。请确认 DSH 的语音输入与 DeepSeek 账号已可用，再重试。',
      )
    }
  }

  if (state === null) {
    diagnostic.stage = 'FFmpeg 检测'
    const ffmpeg = await runtime.ensureAvailable({ signal })
    diagnostic.stage = '音频缓存准备'
    await rm(asrDir, { recursive: true, force: true })
    await mkdir(asrDir, { recursive: true })
    diagnostic.stage = '获取播放地址'
    const play = await client.getPlayInfo(video.bvid, video.cid, signal, 1080, video.duration)
    const audioSource = play.audioUrl || (play.muxed ? play.videoUrl : '')
    if (!audioSource) throw new Error('这个视频没有独立音轨可用于 ASR；也无法回退到字幕。')
    const audioFile = join(asrDir, 'source.m4s')
    diagnostic.stage = '音频下载'
    const sources = [...new Set([audioSource, ...(play.audioBackups ?? [])])]
    if (sources.length === 1) sources.push(audioSource)
    for (const [i, url] of sources.entries()) {
      try {
        const result = await client.downloadToFile(url, audioFile, { signal })
        if (result?.total > 0 && result.bytes !== result.total)
          throw Object.assign(new Error('音频不完整'), { code: 'ECONNRESET' })
        break
      } catch (error) {
        const next = sources[i + 1]
        if (!next || isAbort(error, signal)) throw error
        const backup = next !== url
        if (!temporary(error) && !(backup && error.code === 'MEDIA_HOST')) throw error
        diagnostic.retries.push({ stage: diagnostic.stage, code: audioCode(error), backup })
      }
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
    await checkDuration(cursor)
    state = {
      version: 1,
      cid: video.cid,
      durationMs,
      chunkSeconds,
      audioBytes: (await stat(audioFile)).size,
      segments,
      chunks: {},
      updatedAt: nowIso(),
    }
    await writeJson(stateFile, state)
    await rm(audioFile, { force: true })
  }

  const priorChunks = new Set(Object.keys(state.chunks))
  const segmentCount = state.segments.length
  for (const segment of state.segments) {
    if (isDone(segment)) continue
    signal?.throwIfAborted?.()
    diagnostic.stage = '读取音频分片 ' + (segment.index + 1) + '/' + segmentCount
    const wavBytes = canonicalAsrWav(await readFile(join(asrDir, segment.file)))
    if (wavBytes.subarray(44).every((byte) => byte === 0)) {
      state.chunks[String(segment.index)] = { text: '', silence: true }
      await writeJson(stateFile, state)
      continue
    }
    await report?.('语音转写 ' + (Object.keys(state.chunks).length + 1) + '/' + segmentCount)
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
      result = await measure('transcription', () => stt.transcribe(spec, signal))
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
    state.updatedAt = nowIso()
    await writeJson(stateFile, state)
  }

  const segments = []
  for (const segment of state.segments) {
    const done = state.chunks[String(segment.index)]
    const text = normalizeAsrText(done?.text)
    if (text === '') continue
    segments.push({ start: segment.start, end: segment.end, text })
  }

  return {
    workId,
    cid: video.cid,
    source: segments.length ? 'asr' : 'visual',
    gaps: state.segments
      .filter((s) => !state.chunks[s.index]?.text)
      .map(({ start, end }) => ({ start, end })),
    reason: segments.length
      ? undefined
      : Object.values(state.chunks).every((c) => c.silence)
        ? '全程静音'
        : '无可识别语音',
    asrSeconds: Object.entries(state.chunks).reduce(
      (n, [k, c]) => n + (priorChunks.has(k) ? 0 : c.audioSeconds || 0),
      0,
    ),
    language: null,
    languageLabel: 'DeepSeek ASR',
    chunkSeconds,
    createdAt: nowIso(),
    complete: true,
    segments,
  }
}
