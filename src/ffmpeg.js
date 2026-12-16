/**
 * FFmpeg runtime discovery, managed download, and subprocess helpers.
 *
 * The plugin never redistributes FFmpeg. On Windows x64 it can download the
 * gyan.dev "release essentials" build into the DSH cache directory, checking
 * both its HTTPS origin and the SHA-256 published beside the archive. On other
 * platforms the user supplies a path or has it on PATH.
 */

import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, open, readFile, rename, rm, stat, chmod } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { unzip } from 'fflate'
import pkg from '../package.json' with { type: 'json' }
const agent = 'dsh-bili-recap/' + pkg.version
const extract = promisify(unzip)

const execFileAsync = promisify(execFile)

export const FFMPEG_DOWNLOAD = Object.freeze({
  url: 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
  checksumUrl: 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip.sha256',
  sizeHint: 119_467_219,
  label: 'FFmpeg release essentials (gyan.dev)',
})

/**
 * Run an executable with a bounded timeout. `maxBuffer` is intentionally
 * large enough for a single command's diagnostics but not unbounded.
 *
 * @param {string} file
 * @param {string[]} args
 * @param {{signal?: AbortSignal, timeoutMs?: number, maxBuffer?: number}} [options]
 */
export async function runExecutable(
  file,
  args,
  { signal, timeoutMs = 30_000, maxBuffer = 8 * 1024 * 1024 } = {},
) {
  const result = await execFileAsync(file, args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: timeoutMs,
    maxBuffer,
    signal,
  })
  return { stdout: String(result.stdout ?? ''), stderr: String(result.stderr ?? '') }
}

/**
 * @param {string} file
 * @param {AbortSignal=} signal
 */
async function inspectFfmpeg(file, signal) {
  const info = await stat(file)
  if (!info.isFile()) throw new Error('路径不是文件')
  const { stdout, stderr } = await runExecutable(file, ['-hide_banner', '-version'], {
    signal,
    timeoutMs: 15_000,
    maxBuffer: 1024 * 1024,
  })
  const combined = `${stdout}\n${stderr}`
  const match = combined.match(/ffmpeg version\s+(\S+)/i)
  if (match === null) throw new Error('ffmpeg -version 没有返回可识别的版本信息')
  const firstLine =
    combined
      .split(/\r?\n/)
      .find((line) => line.trim() !== '')
      ?.trim() ?? ''
  return { version: match[1], versionLine: firstLine, path: file }
}

/**
 * Find an executable on PATH without a shell (so paths with spaces work).
 *
 * @param {string} name
 * @param {{platform?: NodeJS.Platform, env?: NodeJS.ProcessEnv, exists?: (path:string)=>Promise<boolean>}} [options]
 */
export async function findExecutableOnPath(
  name,
  { platform = process.platform, env = process.env, exists = defaultIsFile } = {},
) {
  const rawPath = env.PATH ?? env.Path ?? ''
  const dirs = String(rawPath)
    .split(platform === 'win32' ? ';' : ':')
    .map((entry) => entry.trim().replace(/^"(.*)"$/, '$1'))
    .filter(Boolean)
  const extensions =
    platform === 'win32'
      ? [
          '',
          ...String(env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM')
            .split(';')
            .filter(Boolean),
        ]
      : ['']
  for (const dir of dirs) {
    for (const extension of extensions) {
      const candidate = join(dir, name + extension)
      if (await exists(candidate)) return candidate
    }
  }
  return null
}

async function defaultIsFile(file) {
  try {
    return (await stat(file)).isFile()
  } catch {
    return false
  }
}

/**
 * @param {string} file
 */
async function hashFile(file) {
  const hash = createHash('sha256')
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024)
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) break
      hash.update(buffer.subarray(0, bytesRead))
    }
  } finally {
    await handle.close()
  }
  return hash.digest('hex')
}

/** @param {any} state */
function cloneState(state) {
  return JSON.parse(JSON.stringify(state))
}

function initialFfmpegState() {
  return {
    status: 'unchecked',
    path: null,
    source: null,
    version: null,
    versionLine: null,
    error: null,
    progress: null,
    download: null,
    checkedAt: null,
  }
}

export class FfmpegRuntime {
  /**
   * @param {{cacheDir: string, getManualPath: () => Promise<string> | string,
   *   platform?: NodeJS.Platform, arch?: string, fetchImpl?: typeof fetch,
   *   download?: typeof FFMPEG_DOWNLOAD}} options
   */
  constructor({
    cacheDir,
    getManualPath = () => '',
    platform = process.platform,
    arch = process.arch,
    fetchImpl = globalThis.fetch,
    download = FFMPEG_DOWNLOAD,
  }) {
    this.cacheDir = cacheDir
    this.getManualPath = getManualPath
    this.platform = platform
    this.arch = arch
    this.fetchImpl = fetchImpl
    this.download = download
    this.binDir = join(cacheDir, 'bin')
    this.managedPath = join(this.binDir, platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg')
    this.tempDir = join(cacheDir, 'downloads')
    this.state = initialFfmpegState()
    this._downloadPromise = null
  }

  getState() {
    return cloneState(this.state)
  }

  _setState(partial) {
    this.state = { ...this.state, ...partial }
  }

  /**
   * Look for ffmpeg in order: manual path, PATH, then the plugin-managed copy.
   * The result is kept until `detect({force:true})` is requested.
   *
   * @param {{signal?: AbortSignal, force?: boolean}} [options]
   */
  async detect({ signal, force = false } = {}) {
    if (!force && this.state.status === 'ok' && this.state.path) return this.getState()
    if (!force && (this.state.status === 'downloading' || this.state.status === 'extracting'))
      return this.getState()
    // A failed detection/download remains visible until an explicit retry or
    // a new manual path, instead of silently turning into "missing".
    if (!force && this.state.status === 'error') return this.getState()
    this._setState({ status: 'unchecked', error: null, progress: null })
    const problems = []

    let manual = ''
    try {
      manual = String((await this.getManualPath()) ?? '').trim()
    } catch (error) {
      problems.push(`读取手动路径失败：${error?.message ?? error}`)
    }
    if (manual !== '') {
      try {
        const found = await inspectFfmpeg(manual, signal)
        this._setState({
          ...found,
          source: 'manual',
          status: 'ok',
          error: null,
          progress: null,
          checkedAt: new Date().toISOString(),
        })
        return this.getState()
      } catch (error) {
        problems.push(`手动路径不可用（${manual}）：${error?.message ?? error}`)
      }
    }

    if (manual === '') {
      try {
        const onPath = await findExecutableOnPath('ffmpeg', { platform: this.platform, env: process.env })
        if (onPath !== null) {
          try {
            const found = await inspectFfmpeg(onPath, signal)
            this._setState({
              ...found,
              source: 'path',
              status: 'ok',
              error: null,
              progress: null,
              checkedAt: new Date().toISOString(),
            })
            return this.getState()
          } catch (error) {
            problems.push(`PATH 中的 ffmpeg 无法运行（${onPath}）：${error?.message ?? error}`)
          }
        }
      } catch (error) {
        problems.push(`检查 PATH 失败：${error?.message ?? error}`)
      }
    }

    if (!manual)
      try {
        const found = await inspectFfmpeg(this.managedPath, signal)
        this._setState({
          ...found,
          source: 'managed',
          status: 'ok',
          error: null,
          progress: null,
          checkedAt: new Date().toISOString(),
        })
        return this.getState()
      } catch {
        // Expected when the managed runtime has not been downloaded yet.
      }

    const error = problems.length > 0 ? problems.join('；') : null
    this._setState({
      status: error === null ? 'missing' : 'error',
      path: null,
      source: null,
      version: null,
      versionLine: null,
      error,
      progress: null,
      checkedAt: new Date().toISOString(),
    })
    return this.getState()
  }

  /**
   * Start (or join) the managed download. Never throws for download errors;
   * inspect the returned state instead.
   *
   * @returns {Promise<ReturnType<FfmpegRuntime['getState']>>}
   */
  downloadManaged({ signal } = {}) {
    if (this._downloadPromise !== null) return this._downloadPromise
    if (this.state.status !== 'downloading' && this.state.status !== 'extracting') {
      this._setState({
        status: 'downloading',
        source: 'managed',
        error: null,
        progress: { received: 0, total: null },
        checkedAt: new Date().toISOString(),
      })
    }
    this._downloadPromise = this._downloadManaged(signal).finally(() => {
      this._downloadPromise = null
    })
    return this._downloadPromise
  }

  async _downloadManaged(parent) {
    const deadline = AbortSignal.timeout(600000)
    const signal = parent ? AbortSignal.any([parent, deadline]) : deadline
    if (this.platform !== 'win32' || this.arch !== 'x64') {
      this._setState({
        status: 'error',
        error: '自动下载仅支持 Windows x64；请安装 FFmpeg 并在设置里填写可执行文件路径。',
        progress: null,
        source: null,
        checkedAt: new Date().toISOString(),
      })
      return this.getState()
    }
    await mkdir(this.tempDir, { recursive: true })
    await mkdir(this.binDir, { recursive: true })
    const archive = join(this.tempDir, 'ffmpeg-release-essentials.zip.part')
    this._setState({
      status: 'downloading',
      source: 'managed',
      error: null,
      progress: { received: 0, total: null },
      checkedAt: new Date().toISOString(),
    })
    try {
      const response = await this.fetchImpl(this.download.url, {
        headers: { 'User-Agent': agent },
        signal,
        redirect: 'follow',
      })
      if (!response.ok || response.body === null) throw new Error(`下载 FFmpeg 失败：HTTP ${response.status}`)
      const total = Number(response.headers.get('content-length'))
      const tracker = { received: 0, total: Number.isFinite(total) && total > 0 ? total : null }
      this._setState({ progress: { ...tracker } })
      const archiveHandle = await open(archive, 'w')
      try {
        const reader = response.body.getReader()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (value && value.byteLength > 0) {
            await archiveHandle.write(value)
            tracker.received += value.byteLength
            this._setState({ progress: { ...tracker } })
          }
        }
      } finally {
        await archiveHandle.close()
      }
      if (tracker.total !== null && tracker.received !== tracker.total) {
        throw new Error(`FFmpeg 下载不完整（${tracker.received}/${tracker.total} 字节）`)
      }

      const checksumResponse = await this.fetchImpl(this.download.checksumUrl, {
        headers: { 'User-Agent': agent },
        signal,
      })
      if (!checksumResponse.ok) throw new Error(`下载 FFmpeg 校验值失败：HTTP ${checksumResponse.status}`)
      const checksumText = await checksumResponse.text()
      const expected = checksumText.match(/\b([0-9a-fA-F]{64})\b/)?.[1]?.toLowerCase()
      if (!expected) throw new Error('FFmpeg 校验值格式无效')
      const actual = await hashFile(archive)
      if (actual !== expected)
        throw new Error(`FFmpeg 压缩包 SHA-256 校验失败（期望 ${expected}，实际 ${actual}）`)

      this._setState({ status: 'extracting', progress: null })
      const zipBytes = await readFile(archive)
      signal.throwIfAborted()
      const entries = await extract(
        new Uint8Array(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength),
        {
          filter: (info) => /(?:^|\/)bin\/ffmpeg\.exe$/i.test(info.name.replaceAll('\\', '/')),
        },
      )
      const entryName = Object.keys(entries).find((name) =>
        /(?:^|\/)bin\/ffmpeg\.exe$/i.test(name.replaceAll('\\', '/')),
      )
      if (!entryName) throw new Error('FFmpeg 压缩包里没有找到 bin/ffmpeg.exe')
      signal.throwIfAborted()
      const tempBinary = `${this.managedPath}.part.exe`
      await rm(tempBinary, { force: true })
      const binaryHandle = await open(tempBinary, 'w')
      try {
        await binaryHandle.write(entries[entryName])
      } finally {
        await binaryHandle.close()
      }
      signal.throwIfAborted()
      await inspectFfmpeg(tempBinary, signal)
      await rename(tempBinary, this.managedPath)
      try {
        await chmod(this.managedPath, 0o755)
      } catch {
        /* not meaningful on Windows */
      }
      await rm(archive, { force: true })
      const found = await inspectFfmpeg(this.managedPath)
      this._setState({
        ...found,
        source: 'managed',
        status: 'ok',
        error: null,
        progress: null,
        checkedAt: new Date().toISOString(),
      })
      return this.getState()
    } catch (error) {
      this._setState({
        status: 'error',
        source: null,
        path: null,
        version: null,
        error: `FFmpeg 自动安装失败：${error?.message ?? error}。也可以手动安装后在“B站视频设置”中填写 ffmpeg 可执行文件路径。`,
        progress: null,
        checkedAt: new Date().toISOString(),
      })
      return this.getState()
    }
  }

  /**
   * Return an executable path, downloading the managed runtime if needed.
   *
   * @param {{signal?: AbortSignal, allowDownload?: boolean}} [options]
   */
  async ensureAvailable({ signal, allowDownload = true } = {}) {
    let state = await this.detect({ signal })
    if (state.status === 'ok' && state.path) return state.path
    if (state.status === 'downloading' || state.status === 'extracting') {
      state = await this.downloadManaged({ signal })
      if (state.status === 'ok' && state.path) return state.path
      throw new Error(state.error ?? 'FFmpeg 不可用，请到“B站视频设置”检查。')
    }
    if (!allowDownload || state.status !== 'missing') {
      throw new Error(state.error ?? '找不到 FFmpeg。请在“B站视频设置”中填写 FFmpeg 路径或下载托管版本。')
    }
    state = await this.downloadManaged({ signal })
    if (state.status === 'ok' && state.path) return state.path
    throw new Error(state.error ?? 'FFmpeg 不可用，请到“B站视频设置”检查。')
  }
}

export { dirname, basename }
