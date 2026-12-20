import { MediaPool } from './media-pool.js'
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

import { availableFrames, migrate, checkpoint, publish, progress, openDraft } from './library.js'
import { recoverPublication } from './publication.js'
import { mkdir, rm, stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { BILI_REFERER, BILI_UA, IncompleteMediaError } from './bilibili.js'
import { runExecutable } from './ffmpeg.js'
import { ensureTranscriptText, writeJson, workIdFor } from './work-store.js'
import { formatTime, parseTimestamp, timeSlug } from './url.js'
import {
  buildChatMarkdown,
  buildSummaryFileLinks,
  buildSummaryMarkdown,
  inspectSummarySections,
  transcriptSourceLabel,
  writeSummaryArtifacts,
} from './summary-export.js'

import { hasTruncatedAsr, isAbort, roundSeconds, sanitizeFfmpegError } from './media-utils.js'
export { canonicalAsrWav, wavDurationSeconds } from './wav.js'
import { transcribeAudio, DEFAULT_ASR_CHUNK_SECONDS, audioCode } from './transcribe.js'
const DEFAULT_READ_LIMIT = 80
const MAX_READ_LIMIT = 200
const MAX_READ_CHARS = 14_000

async function fileExists(path) {
  try {
    const info = await stat(path)
    return info.isFile() && info.size > 0
  } catch {
    return false
  }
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
    this.media = new MediaPool(client, store?.cacheDir)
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
    const job = await authorize?.(video)
    const workId = workIdFor(video)
    return this._withLock(workId, async () => {
      const paths = await this.store.ensure(workId)
      await recoverPublication(paths)
      await migrate(this.store, video)
      const report = job?.mode === 'question' ? undefined : (status) => progress(paths, status)
      await report?.('准备字幕与音频')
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
        !hasTruncatedAsr(transcript, video.duration) &&
        (transcript.segments.length > 0 || transcript.source === 'visual')
      ) {
        await ensureTranscriptText(paths.transcriptText, meta, transcript)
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
            transcript = await transcribeAudio(
              {
                client: this.client,
                store: this.store,
                getSpeechToText: this.getSpeechToText,
                ffmpeg: this.ffmpeg,
                asrChunkSeconds: this.asrChunkSeconds,
                nowIso: () => this._nowIso(),
              },
              video,
              workId,
              { signal, diagnostic, report },
            )
          } catch (error) {
            if (isAbort(error, signal) || error instanceof IncompleteMediaError) throw error
            const missing = /没有独立音轨|没有可用的音频/.test(error.message)
            transcript = {
              workId,
              cid: video.cid,
              source: 'visual',
              segments: [],
              complete: missing,
              reason: missing
                ? '无音轨'
                : diagnostic.stage + '失败（' + audioCode(error) + '），仅据画面分析，未核验语音',
              ...(!missing && { audioFailure: { ...diagnostic, code: audioCode(error) } }),
            }
            warnings.push(transcript.reason)
          }
          if (diagnostic.retries.length) transcript.audioRetries = diagnostic.retries
        }
        if (transcript.complete) transcript.revision = randomUUID()
        await writeJson(join(paths.dir, 'checkpoint.json'), { read: [] })
        await this.store.writeTranscript(workId, transcript)
      }

      if (transcript.complete && transcript.chunkSeconds) {
        try {
          await this.store.clearAsrStaging(workId)
        } catch {
          warnings.push('转写已保存，临时音频分片清理失败。')
        }
      }

      await report?.(reused ? '已复用转写，等待分析' : '已准备材料，等待分析')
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
        creatorDescription: meta.description?.slice(0, 800),
        audience: await audience(this.client, video, signal),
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
        hasDraft: await openDraft(paths, job, transcript.revision),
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
   * @param {string} workId
   * @param {{offset?: number, limit?: number, inspectOnly?: boolean}} [options]
   */
  async readTranscript(workId, { offset = 0, limit = DEFAULT_READ_LIMIT, inspectOnly } = {}) {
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
    if (!inspectOnly)
      await this._withLock(workId, async () => {
        const p = this.store.pathsFor(workId)
        const cp = await checkpoint(p)
        cp.read = [...new Set([...cp.read, ...lines.map((_, i) => start + i)])]
        await writeJson(join(p.dir, 'checkpoint.json'), cp)
        await progress(p, '已提供转写 ' + cp.read.length + '/' + total, 'materials')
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
   * @param {{signal?: AbortSignal, inspectOnly?: boolean}} [options]
   */
  async captureFrames(workId, requests, { signal, inspectOnly } = {}) {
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

      const indexed = await this.store.readFrames(workId)
      const frames = await availableFrames(this.store, workId, indexed)
      const byAt = new Map(
        frames.map((frame) => [JSON.stringify([roundSeconds(frame.at), frame.height, frame.crop]), frame]),
      )
      const selections = new Map()
      for (const request of wanted) {
        const existing =
          byAt.get(request.key) ||
          frames.find((f) => !request.crop && !f.crop && f.at === request.at && f.height >= request.height)
        if (existing) {
          selections.set(request.key, {
            ...existing,
            reason: request.reason,
            reused: true,
            absolutePath: join(paths.dir, existing.file),
          })
        }
      }

      const failures = []
      const need = wanted.filter((request) => !selections.has(request.key))
      if (need.length > 0) {
        const ffmpeg = await this.ffmpeg.ensureAvailable({ signal })
        const live = await this.client.resolveVideo(meta.watchUrl, signal)
        if (workIdFor(live) !== workId) throw Error('片源已更新，请重新选择阅读层级')
        const tracks = new Map()
        let nextId =
          indexed.reduce((max, frame) => {
            const number = Number(String(frame.id ?? '').replace(/^frame-/, ''))
            return Number.isFinite(number) ? Math.max(max, number) : max
          }, 0) + 1
        for (const request of need) {
          signal?.throwIfAborted?.()
          const id = `frame-${String(nextId).padStart(3, '0')}`
          const fileName = `${id}-${timeSlug(request.at)}.jpg`
          const absolute = join(paths.images, fileName)
          await mkdir(paths.images, { recursive: true })
          if (!inspectOnly) await progress(paths, '画面核验 · 已提取 ' + frames.length + ' 张', 'materials')
          if (!tracks.has(request.height))
            tracks.set(request.height, await this.media.rendition(workId, meta, request.height, signal))
          const play = tracks.get(request.height)
          if (!play.videoUrl) throw Error('无可用画面')
          try {
            await this.media.use(workId, meta.duration, play, signal, (videoUrl) =>
              this._captureOneFrame({
                ffmpeg,
                crop: request.crop,
                height: request.height,
                videoUrl,
                at: request.at,
                output: absolute,
                signal,
              }),
            )
          } catch (error) {
            if (isAbort(error, signal) || wanted.length === 1) throw error
            failures.push({ at: request.at, reason: '抽帧失败，未作证据' })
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

      if (!selections.size && failures.length) throw Error('本批抽帧失败，请标明处理失败，不要逐张重试')
      const ordered = wanted
        .filter((r) => selections.has(r.key))
        .map((request) => {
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
      ...(/^https?:/.test(videoUrl)
        ? ['-user_agent', BILI_UA, '-referer', BILI_REFERER]
        : ['-protocol_whitelist', 'file']),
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
  async saveSummary(workId, markdown, { signal, analysis, job, stats } = {}) {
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
      if (workId.includes('__')) return publish(this.store, meta, transcript, body, analysis, { job, stats })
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
