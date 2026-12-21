// Run from an empty consumer project after installing the actual npm tarball.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const home = await mkdtemp(join(tmpdir(), 'bili-install-'))
process.env.DSH_HOME = home
try {
  const installed = createRequire(join(process.cwd(), 'package.json'))
  const manifest = installed('dsh-bili-recap/package.json')
  if (process.env.EXPECTED_NPM_VERSION) assert.equal(manifest.version, process.env.EXPECTED_NPM_VERSION)
  const { apply } = await import(pathToFileURL(installed.resolve('dsh-bili-recap')).href)
  const tools = new Map(),
    routes = new Map(),
    skills = []
  const ctx = {
    tools: { register: (t) => tools.set(t.name, t) },
    skills: { register: (s) => skills.push(s) },
    on() {},
    inject: (_, fn) =>
      fn({
        credentials: { describeRecord: async () => ({ configured: false, writable: true }) },
        connection: { fetch: { register: (r) => routes.set(r.path, r) } },
      }),
  }
  apply(ctx)
  for (const name of [
    'plan',
    'prepare',
    'read_transcript',
    'capture_frames',
    'save_summary',
    'history',
    'changes',
  ])
    assert.ok(tools.has('bili_recap_' + name), name)
  assert.ok(skills.length)
  assert.equal(routes.size, 10)
  const state = await (await routes.get('/api/bili-recap/state').fetch()).json()
  assert.equal(state.version, manifest.version)
  assert.equal(state.cookie.configured, false)
  const check = routes.get('/api/bili-recap/cookie/check')
  assert.deepEqual(check.methods, ['POST'])
  const account = await (await check.fetch()).json()
  assert.equal(account.cookie.configured, false)
  assert.equal(state.dataDir, join(home, 'data', manifest.name))
  assert.deepEqual((await (await routes.get('/api/bili-recap/history').fetch()).json()).items, [])
  console.log(manifest.version, tools.size, 'tools', routes.size, 'routes, clean settings and empty library')
} finally {
  await rm(home, { recursive: true, force: true })
}
