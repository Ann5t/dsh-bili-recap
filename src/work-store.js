/**
 * Per-video work directories under DSH's own data area.
 *
 * `meta.json` and `transcript.json` are the stable interchange formats; the
 * human-readable transcript.txt is derived from them. The `.asr` subdirectory
 * is disposable staging for bounded WAV chunks and is removed after success.
 */

import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { formatTime, isValidWorkId } from './url.js'
import { transcriptSourceLabel } from './summary-export.js'

export async function atomicWriteFile(file, data) {
  const temp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  try {
    await writeFile(temp, data, 'utf8')
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(temp, file)
        return
      } catch (error) {
        if (attempt >= 3 || !['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error
        await new Promise((resolve) => setTimeout(resolve, 25 * 2 ** attempt))
      }
    }
  } finally {
    await rm(temp, { force: true }).catch(() => {})
  }
}

export async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback
    throw error
  }
}

export async function writeJson(file, value) {
  await atomicWriteFile(file, `${JSON.stringify(value, null, 2)}\n`)
}

/** @param {any} meta @param {any} transcript */
export function formatTranscriptText(meta, transcript) {
  const lines = [
    `# ${meta?.title ?? meta?.workId ?? 'B 站视频'} — 转写稿`,
    '',
    `原视频：${meta?.watchUrl ?? ''}`,
    `来源：${transcriptSourceLabel(transcript)}`,
    '',
  ]
  for (const segment of transcript?.segments ?? []) {
    lines.push(
      `[${formatTime(segment.start)}] ${String(segment.text ?? '')
        .replace(/\s+/g, ' ')
        .trim()}`,
    )
  }
  lines.push('')
  return lines.join('\n')
}

export async function ensureTranscriptText(path, meta, transcript) {
  const info = await stat(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!info?.size) await atomicWriteFile(path, formatTranscriptText(meta, transcript))
}

export class WorkStore {
  /** @param {{dataDir: string, cacheDir: string}} options */
  constructor({ dataDir, cacheDir }) {
    this.dataDir = dataDir
    this.cacheDir = cacheDir
    this.root = resolve(dataDir, 'work')
  }

  /** @param {string} workId */
  dirFor(workId) {
    if (!isValidWorkId(workId)) throw new Error(`无效的工作 ID：${String(workId ?? '')}`)
    const match = /^([A-Za-z0-9_-]+-p\d+)__([0-9]+-\d+)$/.exec(workId)
    const dir = match ? resolve(this.root, match[1], 'versions', match[2]) : resolve(this.root, workId)
    if (dir !== this.root && !dir.startsWith(this.root + sep)) throw new Error('工作路径越界')
    return dir
  }

  /** @param {string} workId */
  pathsFor(workId) {
    const dir = this.dirFor(workId)
    return {
      dir,
      meta: join(dir, 'meta.json'),
      transcript: join(dir, 'transcript.json'),
      transcriptText: join(dir, 'transcript.txt'),
      frames: join(dir, 'frames.json'),
      images: join(dir, 'images'),
      summaryMd: join(dir, 'summary.md'),
      summaryHtml: join(dir, 'summary.html'),
      asr: join(dir, '.asr'),
    }
  }

  /** @param {string} workId */
  async ensure(workId) {
    const paths = this.pathsFor(workId)
    await mkdir(paths.dir, { recursive: true })
    await mkdir(paths.images, { recursive: true })
    return paths
  }

  /** @param {string} workId */
  async readMeta(workId) {
    return readJson(this.pathsFor(workId).meta, null)
  }

  /** @param {string} workId @param {any} meta */
  async writeMeta(workId, meta) {
    await this.ensure(workId)
    await writeJson(this.pathsFor(workId).meta, meta)
  }

  /** @param {string} workId */
  async readTranscript(workId) {
    return readJson(this.pathsFor(workId).transcript, null)
  }

  /** @param {string} workId @param {any} transcript */
  async writeTranscript(workId, transcript) {
    const paths = await this.ensure(workId)
    const meta = await this.readMeta(workId)
    await writeJson(paths.transcript, transcript)
    await atomicWriteFile(paths.transcriptText, formatTranscriptText(meta ?? { workId }, transcript))
  }

  /** @param {string} workId */
  async readFrames(workId) {
    return (await readJson(this.pathsFor(workId).frames, [])) || []
  }

  /** @param {string} workId @param {any[]} frames */
  async writeFrames(workId, frames) {
    await this.ensure(workId)
    await writeJson(this.pathsFor(workId).frames, frames)
  }

  /** @param {string} workId */
  async clearAsrStaging(workId) {
    await rm(this.pathsFor(workId).asr, { recursive: true, force: true })
  }
}

/** @param {any} video */
export function workIdFor(video) {
  if (!Number.isSafeInteger(+video.cid) || +video.cid <= 0 || !(video.duration > 0))
    throw Error('片源信息不完整')
  return baseId(video) + '__' + video.cid + '-' + Math.round(video.duration * 1000)
}

export function baseId(video) {
  return `${video.bvid}-p${Number(video.page) || 1}`
}
