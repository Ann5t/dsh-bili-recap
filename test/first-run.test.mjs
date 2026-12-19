import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SettingsStore } from '../src/settings-store.js'

test('save and clear FFmpeg path before the first video creates any folders', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'recap-clean-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const options = { dataDir: join(root, 'data', 'dsh-bili-recap') }
  const settings = new SettingsStore(options)
  assert.equal(await settings.getFfmpegPath(), '')
  const binary = join(root, 'custom path', 'ffmpeg.exe')
  await settings.setFfmpegPath(binary)
  assert.equal(await new SettingsStore(options).getFfmpegPath(), binary)
  await settings.setFfmpegPath('')
  assert.equal(await new SettingsStore(options).getFfmpegPath(), '')
})

test('fresh settings report the installed version and recover from an invalid manual FFmpeg path', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'recap-version-'))
  const oldHome = process.env.DSH_HOME
  t.after(async () => {
    if (oldHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = oldHome
    await rm(root, { recursive: true, force: true })
  })
  process.env.DSH_HOME = root
  const { apply } = await import('../index.js')
  const { default: manifest } = await import('../package.json', { with: { type: 'json' } })
  const routes = new Map()
  apply({
    on() {},
    skills: { register() {} },
    tools: { register() {} },
    inject(_, register) {
      register({
        credentials: { describeRecord: async () => ({ configured: false, writable: true }) },
        connection: { fetch: { register: ({ path, fetch }) => routes.set(path, fetch) } },
      })
    },
  })
  const response = await routes.get('/api/bili-recap/state')(
    new Request('http://localhost/api/bili-recap/state'),
  )
  assert.equal((await response.json()).version, manifest.version)
  const setPath = (path) =>
    routes.get('/api/bili-recap/ffmpeg/path')(
      new Request('http://localhost/api/bili-recap/ffmpeg/path', {
        method: 'POST',
        body: JSON.stringify({ path }),
      }),
    )
  const invalid = join(root, 'missing', 'ffmpeg.exe')
  const failed = await (await setPath(invalid)).json()
  assert.equal(failed.ffmpeg.status, 'error')
  assert.equal(failed.manualFfmpegPath, invalid)
  const download = await routes.get('/api/bili-recap/ffmpeg/download')()
  assert.equal(download.status, 409)
  assert.match((await download.json()).error, /清除手动路径/)
  const recovered = await (await setPath('')).json()
  assert.equal(recovered.manualFfmpegPath, '')
  assert.ok(['missing', 'ok'].includes(recovered.ffmpeg.status))
})
