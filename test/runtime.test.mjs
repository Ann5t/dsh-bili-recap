import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FFMPEG_DOWNLOAD, FfmpegRuntime } from '../src/ffmpeg.js'
import pkg from '../package.json' with { type: 'json' }

test('settings expose managed download only on Windows x64', async () => {
  for (const [platform, arch, supported] of [
    ['win32', 'x64', true],
    ['win32', 'arm64', false],
    ['linux', 'x64', false],
    ['darwin', 'arm64', false],
  ]) {
    const runtime = new FfmpegRuntime({ cacheDir: tmpdir(), platform, arch })
    assert.equal(runtime.getState().canDownload, supported)
    if (!supported) {
      const state = await runtime.downloadManaged()
      assert.equal(state.status, 'error')
      assert.match(state.error, /Windows x64/)
    }
  }
})

test('a blocked cache directory reports a recoverable error instead of endless download progress', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'recap-blocked-'))
  t.after(() => rm(cacheDir, { recursive: true, force: true }))
  let downloads = 0
  const runtime = new FfmpegRuntime({
    cacheDir,
    platform: 'win32',
    arch: 'x64',
    fetchImpl: async () => {
      downloads++
      return new Response('', { status: 403 })
    },
  })
  await writeFile(runtime.tempDir, 'not a directory')
  assert.equal((await runtime.downloadManaged()).status, 'error')
  assert.equal((await runtime.detect()).status, 'error')
  assert.equal(downloads, 0)
  await rm(runtime.tempDir)
  const result = await runtime.downloadManaged()
  assert.equal(downloads, 1)
  assert.match(result.error, /HTTP 403/)
})

test('a temporary upstream error tries only the pinned mirror and verifies its archive', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'recap-mirror-'))
  t.after(() => rm(cacheDir, { recursive: true, force: true }))
  const calls = []
  const runtime = new FfmpegRuntime({
    cacheDir,
    platform: 'win32',
    arch: 'x64',
    fetchImpl: async (url) => {
      calls.push(url)
      return calls.length === 1 ? new Response('', { status: 503 }) : new Response('wrong archive')
    },
  })
  const attempt = runtime.downloadManaged()
  assert.equal(runtime.downloadManaged(), attempt)
  assert.equal((await runtime.detect({ force: true })).status, 'downloading')
  const result = await attempt
  assert.equal(calls.length, 2)
  assert.match(calls[1], /^https:\/\/github\.com\/GyanD\/codexffmpeg\/releases\/download\//)
  assert.equal(result.status, 'error')
  assert.match(result.error, /SHA-256/)
  assert.equal(result.progress, null)
  assert.deepEqual(await readdir(runtime.tempDir), [])
  assert.deepEqual(await readdir(runtime.binDir), [])
})

test('invalid checksums, denied requests and cancellation never switch downloads', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'recap-source-'))
  t.after(() => rm(cacheDir, { recursive: true, force: true }))
  for (const mode of ['mismatch', 'bad checksum', '403', '429', 'cancel']) {
    const controller = new AbortController()
    const urls = []
    const runtime = new FfmpegRuntime({
      cacheDir,
      platform: 'win32',
      arch: 'x64',
      fetchImpl: async (url) => {
        urls.push(url)
        if (mode === 'cancel') {
          controller.abort()
          return new Response('', { status: 503 })
        }
        if (mode === '403' || mode === '429') return new Response('', { status: Number(mode) })
        if (url === FFMPEG_DOWNLOAD.checksumUrl)
          return new Response(mode === 'mismatch' ? '0'.repeat(64) : '')
        return new Response('wrong archive')
      },
    })
    const result = await runtime.downloadManaged({ signal: controller.signal })
    assert.equal(result.status, 'error')
    assert.ok(urls.every((url) => url === FFMPEG_DOWNLOAD.url || url === FFMPEG_DOWNLOAD.checksumUrl))
    if (mode === 'mismatch') assert.match(result.error, /SHA-256/)
    else assert.equal(urls.length, 1, mode)
  }
})

test('managed download has a deadline, supports cancellation and reports package version', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'recap-ffmpeg-'))
  t.after(() => rm(cacheDir, { recursive: true, force: true }))
  const controller = new AbortController()
  let options
  const runtime = new FfmpegRuntime({
    cacheDir,
    platform: 'win32',
    arch: 'x64',
    fetchImpl: async (url, opts) => {
      options = opts
      controller.abort()
      throw Error('aborted')
    },
  })
  const state = await runtime.downloadManaged({ signal: controller.signal })
  assert.equal(state.status, 'error')
  assert.ok(options.signal?.aborted)
  assert.ok(options.headers['User-Agent'].includes(pkg.version))
})
