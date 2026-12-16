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

test('settings API reports the installed package version on a clean profile', async (t) => {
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
})
