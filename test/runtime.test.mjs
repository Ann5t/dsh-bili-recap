import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FfmpegRuntime } from '../src/ffmpeg.js'
import pkg from '../package.json' with { type: 'json' }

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
