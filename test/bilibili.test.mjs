import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import {
  BiliClient,
  cleanCookie,
  cookieFromFields,
  orderSubtitleTracks,
  subtitleBodyToSegments,
  validateCookie,
} from '../src/bilibili.js'

const BV = 'BV1GJ411x7h7'
const sampleView = {
  bvid: BV,
  aid: 80433022,
  cid: 137649199,
  title: '示例视频',
  desc: '-',
  duration: 213,
  owner: { name: '示例作者', mid: 1 },
  pic: 'http://i1.hdslb.com/x.jpg',
  state: 0,
  is_upower_exclusive: false,
  pages: [{ page: 1, cid: 137649199, part: '第一 P', duration: 213 }],
}

test('sign-in verification times out while queued and never sends the expired request', async (t) => {
  const fetchImpl = t.mock.fn(async () => Response.json({ code: 0, data: { isLogin: true } }))
  const client = new BiliClient({ fetchImpl, getCookie: () => 'SESSDATA=sample', minIntervalMs: 0 })
  const deadline = new AbortController()
  const timeout = t.mock.method(AbortSignal, 'timeout', () => deadline.signal)
  const gate = Promise.withResolvers()
  const busy = client.queue.run(() => gate.promise)
  const check = client.checkLogin()
  assert.equal(timeout.mock.calls[0].arguments[0], 8000)
  deadline.abort()
  try {
    assert.equal(await Promise.race([check, setImmediate('still queued')]), 'unknown')
  } finally {
    gate.resolve()
    timeout.mock.restore()
    await busy
  }
  assert.equal(await client.checkLogin(), 'valid')
  assert.equal(fetchImpl.mock.callCount(), 1)
})

test('cookie helpers accept a pasted Cookie header and require SESSDATA', () => {
  assert.equal(cleanCookie('Cookie: SESSDATA=abc; b=2\nX=1'), 'SESSDATA=abc; b=2; X=1')
  assert.deepEqual(validateCookie('SESSDATA=abc'), { ok: true, cookie: 'SESSDATA=abc' })
  assert.equal(validateCookie('b=2').ok, false)
  assert.equal(validateCookie('').ok, false)
})

test('cookie helpers accept a bare SESSDATA value and normalize whitespace/case', () => {
  const value = 'abcdef0123456789%2C1234567890%2Cabcd'
  assert.deepEqual(validateCookie(value), { ok: true, cookie: `SESSDATA=${value}` })
  assert.deepEqual(validateCookie('sessdata = abc ; b = 2'), { ok: true, cookie: 'SESSDATA=abc; b=2' })
  assert.deepEqual(validateCookie('Cookie：SESSDATA=abc; b=2'), { ok: true, cookie: 'SESSDATA=abc; b=2' })
  assert.equal(validateCookie('too-short').ok, false)
  assert.equal(validateCookie('SESSDATA=').ok, false)
})

test('SESSDATA field input builds a normalized Cookie header', () => {
  const sessdata = 'abcdef0123456789%2C1234567890%2Cabcd'
  assert.deepEqual(cookieFromFields({ sessdata: `SESSDATA = ${sessdata};` }), {
    ok: true,
    cookie: `SESSDATA=${sessdata}`,
  })
  assert.deepEqual(cookieFromFields({ sessdata }), { ok: true, cookie: `SESSDATA=${sessdata}` })
  assert.equal(cookieFromFields({}).ok, false)
  assert.equal(cookieFromFields({ sessdata: 'short' }).ok, false)
  assert.equal(cookieFromFields({ sessdata: 'bad value' }).ok, false)
})

test('prefers human Chinese subtitles, then AI Chinese, then English', () => {
  const ordered = orderSubtitleTracks([
    { lan: 'en-US' },
    { lan: 'ai-zh' },
    { lan: 'zh-CN' },
    { lan: 'zh-TW' },
    { lan: 'ai-en' },
  ])
  assert.deepEqual(
    ordered.map((item) => item.lan),
    ['zh-CN', 'zh-TW', 'ai-zh', 'en-US', 'ai-en'],
  )
})

test('subtitle JSON body becomes sorted, trimmed timeline segments', () => {
  const segments = subtitleBodyToSegments([
    { from: 5, to: 8, content: ' 第二句 ' },
    { from: 0, to: 2, content: '第一句' },
    { from: 'bad', to: 2, content: 'skip' },
    { from: 9, to: 10, content: '   ' },
  ])
  assert.deepEqual(segments, [
    { start: 0, end: 2, text: '第一句' },
    { start: 5, end: 8, text: '第二句' },
  ])
})

test('play info chooses the smallest AAC audio and an AVC stream no taller than 1080p', async () => {
  const client = new BiliClient({ minIntervalMs: 0 })
  client._getJson = async () => ({
    dash: {
      audio: [
        { baseUrl: 'big-audio', mimeType: 'audio/mp4', codecs: 'mp4a.40.2', bandwidth: 203786 },
        { baseUrl: 'small-audio', mimeType: 'audio/mp4', codecs: 'mp4a.40.5', bandwidth: 43962 },
        { baseUrl: 'dolby', mimeType: 'audio/eac3', codecs: 'ec-3', bandwidth: 10 },
      ],
      video: [
        {
          baseUrl: 'hevc-1080',
          mimeType: 'video/mp4',
          codecid: 12,
          codecs: 'hev1.1.6',
          height: 1080,
          bandwidth: 749418,
        },
        {
          baseUrl: 'https://a.bilivideo.com/avc-1080',
          mimeType: 'video/mp4',
          codecid: 7,
          codecs: 'avc1.640032',
          height: 1080,
          bandwidth: 2629444,
        },
        {
          baseUrl: 'https://a.bilivideo.com/avc-480',
          mimeType: 'video/mp4',
          codecid: 7,
          codecs: 'avc1.64001F',
          height: 480,
          bandwidth: 786766,
        },
      ],
    },
  })
  const play = await client.getPlayInfo(BV, 137649199)
  assert.equal(play.audioUrl, 'small-audio')
  assert.equal(play.videoUrl, 'https://a.bilivideo.com/avc-1080')
  assert.equal(play.videoHeight, 1080)
  assert.equal(play.muxed, false)
})

test('resolveVideo selects the requested page and builds a time-link template', async () => {
  const client = new BiliClient({ minIntervalMs: 0 })
  client.getView = async () => ({
    ...sampleView,
    pages: [
      { page: 1, cid: 100, part: '第一 P', duration: 300 },
      { page: 2, cid: 200, part: '第二 P', duration: 400 },
    ],
    duration: 700,
  })
  const video = await client.resolveVideo('https://www.bilibili.com/video/BV1GJ411x7h7?p=2')
  assert.equal(video.cid, 200)
  assert.equal(video.page, 2)
  assert.equal(video.duration, 400)
  assert.equal(video.pageTitle, '第二 P')
  assert.match(video.timeLinkTemplate, /\?p=2&t=\{seconds\}$/)
})

test('short redirects cannot drop an explicit page or silently normalize an invalid one', async () => {
  for (const host of ['b23.tv', 'bili2233.cn']) {
    const short = 'https://' + host + '/example'
    const direct = 'https://www.bilibili.com/video/' + BV
    let calls = 0
    const client = new BiliClient({
      minIntervalMs: 0,
      fetchImpl: async (url) => {
        calls++
        return url.startsWith(short) ? Response.redirect(direct) : new Response()
      },
    })
    client.getView = async () => ({
      ...sampleView,
      pages: [...sampleView.pages, { page: 2, cid: 200, part: '第二 P', duration: 42 }],
    })
    await assert.rejects(client.resolveVideo(short + '?p=0'), /分 P 参数/)
    assert.equal(calls, 0)
    assert.equal((await client.resolveVideo(short + '?p=2')).cid, 200)
  }
})

test('resolveVideo rejects PGC redirects and charge-exclusive previews', async () => {
  const client = new BiliClient({ minIntervalMs: 0 })
  client.getView = async () => ({ ...sampleView, redirect_url: '/bangumi/play/ep1' })
  await assert.rejects(client.resolveVideo(`https://www.bilibili.com/video/${BV}`), /番剧/)
  client.getView = async () => ({
    ...sampleView,
    is_upower_exclusive: true,
    is_upower_play: false,
    is_upower_preview: true,
  })
  await assert.rejects(client.resolveVideo(`https://www.bilibili.com/video/${BV}`), /充电专属/)
})
test('only explicit anonymous playback prompts an account check when subtitles are absent', async () => {
  const client = new BiliClient({ minIntervalMs: 0 })
  for (const login_mid of [0, 42, undefined]) {
    client._getJson = async () => ({ login_mid, subtitle: { subtitles: [] } })
    const missing = await client.getSubtitles(BV, 1)
    assert.equal(missing.status, 'none')
    assert.equal(missing.warning.includes('B站账号'), login_mid === 0)
    assert.doesNotMatch(missing.warning, /失效/)
  }
})

test('media host policy skips untrusted backup entries and never contacts them', async () => {
  const client = new BiliClient({
    minIntervalMs: 0,
    fetchImpl: async () => assert.fail('unexpected network'),
  })
  const primary = 'https://edge.mountaintoys.cn/audio'
  const backup = 'https://upos-sz-mirrorcoso1.bilivideo.com/audio'
  client._getJson = async () => ({ dash: { audio: [{ baseUrl: primary, backupUrl: [primary, backup] }] } })
  const play = await client.getPlayInfo(BV, 1)
  assert.deepEqual(play.audioBackups, [backup])
  client._getJson = async () => ({ dash: { video: [{ baseUrl: primary, backupUrl: [primary, backup] }] } })
  assert.equal((await client.getPlayInfo(BV, 1)).videoUrl, backup)
  await assert.rejects(client.downloadToFile(primary, 'blocked.m4s'), { code: 'MEDIA_HOST' })
})

test('play information rejects previews and truncated timelines', async () => {
  const client = new BiliClient()
  for (const fields of [{ is_preview: 1 }, { timelength: 12000 }]) {
    client._getJson = async () => ({ ...fields, durl: [{ url: 'https://a.bilivideo.com/file' }] })
    await assert.rejects(client.getPlayInfo(BV, 1, undefined, 480, 300), /试看|时长/)
  }
})

test('muxed playback keeps a single file but never treats the first durl part as the whole video', async () => {
  const client = new BiliClient()
  const url = 'https://a.bilivideo.com/first'
  const data = { timelength: 24000, durl: [{ url, length: 24000 }] }
  client._getJson = async () => data
  const play = () => client.getPlayInfo(BV, 1, undefined, 480, 24)
  assert.equal((await play()).videoUrl, url)
  data.durl = [
    { url, length: 12000 },
    { url: 'https://a.bilivideo.com/second', length: 12000 },
  ]
  await assert.rejects(play(), /分段/)
})

test('redirect targets are validated and credentials stay on API requests', async () => {
  const calls = []
  const client = new BiliClient({
    minIntervalMs: 0,
    getCookie: async () => 'SESSDATA=abc',
    fetchImpl: async (url, opts) => {
      calls.push([url, opts.headers.Cookie, opts.redirect])
      return new Response(null, {
        status: 302,
        headers: {
          location: calls.length === 1 ? 'https://a.bilivideo.com/next' : 'https://external.invalid/',
        },
      })
    },
  })
  await assert.rejects(client._request('https://api.bilibili.com/example'), /域名/)
  assert.equal(calls.length, 2)
  assert.ok(calls[0][1])
  assert.equal(calls[1][1], undefined)
  assert.equal(calls[0][2], 'manual')
})

test('HTTP 429 blocks queued API requests for the full Retry-After interval', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) })
  let calls = 0
  const client = new BiliClient({
    minIntervalMs: 0,
    fetchImpl: async () =>
      ++calls === 1
        ? new Response(null, { status: 429, headers: { 'Retry-After': '180' } })
        : Response.json({ code: 0, data: sampleView }),
  })
  const view = () => client.getView({ bvid: BV })
  await Promise.all([assert.rejects(view(), { status: 429 }), assert.rejects(view(), /冷却/)])
  t.mock.timers.tick(179_999)
  await assert.rejects(view(), /冷却/)
  assert.equal(calls, 1)
  t.mock.timers.tick(1)
  assert.deepEqual(await view(), sampleView)
  assert.equal(calls, 2)
})

test('API risk codes stop the next queued request and impose at least 60 seconds of cooldown', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) })
  for (const code of [-352, -412, -799]) {
    let calls = 0
    const client = new BiliClient({
      minIntervalMs: 0,
      fetchImpl: async () =>
        ++calls === 1
          ? Response.json({ code }, { headers: { 'Retry-After': '5' } })
          : Response.json({ code: 0, data: sampleView }),
    })
    const view = () => client.getView({ bvid: BV })
    await Promise.all([assert.rejects(view(), { code }), assert.rejects(view(), /冷却/)])
    t.mock.timers.tick(59_999)
    await assert.rejects(view(), /冷却/)
    assert.equal(calls, 1)
    t.mock.timers.tick(1)
    assert.deepEqual(await view(), sampleView)
  }
})

test('a CDN rate limit cools down both downloads and API requests until the HTTP date', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) })
  const retryAfter = new Date(Date.now() + 120_000).toUTCString()
  const fetchImpl = t.mock.fn(async (url) =>
    url.startsWith('https://a.bilivideo.com')
      ? new Response(null, { status: 429, headers: { 'Retry-After': retryAfter } })
      : Response.json({ code: 0, data: sampleView }),
  )
  const client = new BiliClient({ minIntervalMs: 0, fetchImpl })
  const download = () => client.downloadToFile('https://a.bilivideo.com/audio', 'blocked.m4s')
  await assert.rejects(download(), { status: 429 })
  t.mock.timers.tick(119_999)
  await assert.rejects(download(), /冷却/)
  await assert.rejects(client.getView({ bvid: BV }), /冷却/)
  assert.equal(fetchImpl.mock.callCount(), 1)
  t.mock.timers.tick(1)
  assert.deepEqual(await client.getView({ bvid: BV }), sampleView)
})

test('a transient HTTP 503 can still retry without a risk cooldown', async () => {
  let calls = 0
  const client = new BiliClient({
    minIntervalMs: 0,
    maxRetries: 1,
    fetchImpl: async () =>
      ++calls === 1
        ? new Response(null, { status: 503, headers: { 'Retry-After': '0' } })
        : Response.json({ code: 0, data: sampleView }),
  })
  assert.deepEqual(await client.getView({ bvid: BV }), sampleView)
  assert.equal(calls, 2)
})
