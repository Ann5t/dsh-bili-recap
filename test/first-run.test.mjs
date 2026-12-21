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

async function settingsRoutes(t, credentials) {
  const root = await mkdtemp(join(tmpdir(), 'recap-version-'))
  const oldHome = process.env.DSH_HOME
  t.after(async () => {
    if (oldHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = oldHome
    await rm(root, { recursive: true, force: true })
  })
  process.env.DSH_HOME = root
  const { apply } = await import('../index.js')
  const routes = new Map()
  apply(
    {
      on() {},
      get: (name) => (name === 'credentials' ? credentials : undefined),
      skills: { register() {} },
      tools: { register() {} },
      inject(_, register) {
        register({
          credentials,
          connection: { fetch: { register: ({ path, fetch }) => routes.set(path, fetch) } },
        })
      },
    },
    { minRequestIntervalMs: 0 },
  )
  return routes
}

test('fresh settings report the installed version and recover from an invalid manual FFmpeg path', async (t) => {
  const { default: manifest } = await import('../package.json', { with: { type: 'json' } })
  const routes = await settingsRoutes(t, {
    describeRecord: async () => ({ configured: false, writable: true }),
  })
  const root = process.env.DSH_HOME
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

test('account checks distinguish a saved but expired login from a working replacement without polling or exposing credentials', async (t) => {
  let record, response
  const credentials = {
    describeRecord: async () => ({ configured: !!record, writable: true }),
    readRecord: async () => record,
    modifyRecord: async (_, edit) => {
      record = await edit(record)
    },
    deleteRecord: async () => {
      record = undefined
    },
  }
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push([url, init.headers.Cookie])
    return response()
  })
  const routes = await settingsRoutes(t, credentials)
  async function call(path, body = {}) {
    const url = '/api/bili-recap/' + path
    const result = await routes.get(url)(
      new Request('http://localhost' + url, { method: 'POST', body: JSON.stringify(body) }),
    )
    const data = await result.json()
    assert.doesNotMatch(JSON.stringify(data), /PRIVATE|SESSDATA|username|secret/i)
    return data.cookie
  }
  const check = () => call('cookie/check')
  assert.equal((await check()).configured, false)
  await call('cookie', { sessdata: 'PRIVATEexpired123456' })
  await routes.get('/api/bili-recap/state')()
  assert.equal(requests.length, 0)
  response = () => Response.json({ code: -101, message: 'PRIVATE' })
  assert.deepEqual(await check(), { configured: true, writable: true, login: 'expired' })
  response = () => Response.json({ code: 0, data: { isLogin: false } })
  assert.equal((await check()).login, 'expired')
  await call('cookie', { sessdata: 'PRIVATErenewed123456' })
  response = () => Response.json({ code: 0, data: { isLogin: true, username: 'secret' } })
  assert.equal((await check()).login, 'valid')
  assert.deepEqual(
    requests,
    ['expired', 'expired', 'renewed'].map((k) => [
      'https://api.bilibili.com/x/web-interface/nav',
      'SESSDATA=PRIVATE' + k + '123456',
    ]),
  )
  for (const failure of [
    () => {
      throw Error('PRIVATE')
    },
    () => Response.json({ code: 0, data: {} }),
    () => Response.redirect('https://a.bilivideo.com/redirect'),
    () => Response.json({ code: -101 }, { status: 503 }),
    () => new Response(null, { status: 429 }),
  ]) {
    response = failure
    assert.equal((await check()).login, 'unknown')
  }
  assert.equal((await check()).login, 'unknown')
  assert.equal(requests.length, 8)
  await call('cookie/clear')
  assert.equal((await check()).configured, false)
  assert.equal(requests.length, 8)
})

test('account write failures hide request fragments and provider errors but retain format feedback', async (t) => {
  const fail = t.mock.fn(async () => {
    throw Error('PRIVATE credential service detail')
  })
  const routes = await settingsRoutes(t, { modifyRecord: fail, deleteRecord: fail })
  const save = (body) => routes.get('/api/bili-recap/cookie')({ text: async () => body })
  const invalid = await save(JSON.stringify({ sessdata: 'bad value' }))
  assert.equal(invalid.status, 400)
  assert.match((await invalid.json()).error, /SESSDATA/)
  assert.equal(fail.mock.callCount(), 0)
  for (const [result, status] of [
    [await save('{"sessdata":PRIVATE}'), 400],
    [await save(JSON.stringify({ sessdata: 'PRIVATEvalue12345678' })), 400],
    [await routes.get('/api/bili-recap/cookie/clear')(), 500],
  ]) {
    assert.equal(result.status, status)
    const data = await result.json()
    assert.equal(data.ok, false)
    assert.match(data.error, /失败/)
    assert.doesNotMatch(JSON.stringify(data), /PRIVATE|credential service/)
  }
  assert.equal(fail.mock.callCount(), 2)
})

test('unreadable credentials never send an anonymous login probe or report expiry', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: -101 }))
  const routes = await settingsRoutes(t, {
    describeRecord: async () => ({ configured: true, writable: false }),
    readRecord: async () => {
      throw Error('PRIVATE')
    },
  })
  const response = await routes.get('/api/bili-recap/cookie/check')()
  assert.deepEqual((await response.json()).cookie, { configured: true, writable: false, login: 'unknown' })
  assert.equal(fetch.mock.callCount(), 0)
})
