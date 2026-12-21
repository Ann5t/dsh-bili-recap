import assert from 'node:assert/strict'
import { test } from 'node:test'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { WorkStore, writeJson } from '../src/work-store.js'
import { registerWebApi } from '../src/server-api.js'
import { reader } from '../src/reader.js'
import { matchVideos, quoteText } from '../ui/reading.js'

const id = 'BV1JHJD6fEU8-p2__42-300000'
const meta = {
  workId: id,
  bvid: 'BV1JHJD6fEU8',
  title: '阅读工具',
  owner: '作者',
  page: 2,
  pageTitle: '笔记',
  duration: 300,
}
const chapters = [
  { at: 0, title: '起点', brief: '概况', detail: '介绍' },
  { at: 254, title: 'Zotero 文献库', brief: '按关键词查找', detail: '这部分展示了导入。' },
  { at: 270, title: 'Zotero 文献库', brief: '另一个例子', detail: '筛选结果' },
]
const book = {
  levels: { L1: '一句话', L2: '简述', L4: '全文' },
  analysis: { L2: '简述', focusAt: 254 },
  chapters,
}

test('search results target the matching chapter in its original revision', () => {
  const items = [
    { ...meta, id, chapters, version: '6 月收录' },
    { id: 'older', title: '旧版', chapters: chapters.slice(0, 1) },
  ]
  assert.deepEqual(
    matchVideos(items, ' ZotERO ')[0].hits.map((h) => [h.index, h.at]),
    [
      [1, 254],
      [2, 270],
    ],
  )
  assert.equal(matchVideos(items, '文献库').length, 1)
  for (const q of ['p2', '作者', '6 月', '阅读工具']) {
    const [result] = matchVideos(items, q)
    assert.equal(result.video.id, id)
    assert.deepEqual(result.hits, [])
  }
  assert.deepEqual(matchVideos(items, '不存在'), [])
  assert.equal(matchVideos(items, '').length, 2)
})

test('chat and history use referenced local images without sending a whole document to the list', async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'recap-ui-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const store = new WorkStore({ dataDir })
  const p = await store.ensure(id)
  await store.writeMeta(id, meta)
  const file = 'images/frame-001.jpg'
  const original = Buffer.from([0xff, 0xd8, 0xff, 1])
  await writeFile(join(p.dir, file), original)
  await writeFile(join(p.dir, 'outside.jpg'), Buffer.from([0xff, 0xd8, 0xff, 2]))
  await writeJson(join(p.dir, 'book.json'), { ...book, images: ['images/../outside.jpg', file] })
  const routes = new Map()
  registerWebApi(
    {
      inject(_, register) {
        register({
          credentials: {},
          connection: { fetch: { register: ({ path, fetch }) => routes.set(path, fetch) } },
        })
      },
    },
    { store },
  )
  const call = async (payload) => {
    const url = '/api/bili-recap/reader'
    const res = await routes.get(url)(
      new Request('http://localhost' + url, { method: 'POST', body: JSON.stringify({ id, ...payload }) }),
    )
    return res.json()
  }
  const [item] = (await (await routes.get('/api/bili-recap/history')()).json()).items
  assert.equal(item.hasPreview, true)
  assert.equal(item.duration, 300)
  assert.deepEqual(item.chapters[1], { title: chapters[1].title, at: 254 })
  assert.equal(item.thumbnail, undefined)
  const thumb = 'data:image/jpeg;base64,' + original.toString('base64')
  assert.deepEqual(await call({ thumbnailOnly: true }), { ok: true, thumbnail: thumb })
  const preview = await call({ preview: true })
  assert.equal(preview.thumbnail, thumb)
  assert.equal(preview.title, '阅读工具 · P2 笔记')
  assert.equal(preview.count, 3)
  assert.equal(preview.html, undefined)
  assert.equal((await call({ preview: true, skipThumbnail: true })).thumbnail, undefined)
  assert.equal((await call({ thumbnailOnly: true, id: '../other' })).ok, false)
  await writeFile(join(p.dir, file), Buffer.alloc(0))
  assert.deepEqual(await call({ thumbnailOnly: true }), { ok: true })
  assert.equal((await call({ preview: true })).intro.text, '简述')
  const warning = '仅据画面整理，语音处理失败。口述内容未经核验，请回看原片。'
  await writeJson(join(p.dir, 'book.json'), {
    ...book,
    visualOnly: true,
    levels: { L1: '> ' + warning + '\n\n一句话', L2: '> ' + warning + '\n\n总览' },
  })
  const visual = await call({ preview: true })
  assert.equal(visual.lead, warning + '\n\n一句话')
  assert.equal(visual.summary, warning + '\n\n总览')
  await writeJson(join(p.dir, 'book.json'), { ...book, levels: { L1: '> 5 秒才算超时' } })
  assert.equal((await call({ preview: true })).lead, '> 5 秒才算超时')
})

test('only a distributed sample identifies itself as an example, above the first action', () => {
  const sample = reader({ dir: '.' }, meta, book, 'L2', { example: true })
  assert.match(sample, /<aside>[^<]*回顾示例[^<]*登录 DeepSeek[^<]*费用/)
  assert.ok(sample.indexOf('<aside>') < sample.indexOf('<a id="source"'))
  assert.doesNotMatch(reader({ dir: '.' }, meta, book, 'L2'), /<aside>/)
})

test('a broken chapter index falls back to the saved text without offering misleading time links', () => {
  for (const index of [[null, chapters[0]], [{ title: '缺时间', detail: '部分内容' }], {}]) {
    const page = reader({ dir: '.' }, meta, { ...book, chapters: index }, 'L2')
    assert.doesNotMatch(page, /<select id="jump"/)
    assert.match(page, /<summary>阅读完整图文<\/summary>[^]*?全文/)
  }
  const page = reader({ dir: '.' }, meta, book, 'L2')
  assert.match(page, /aria-labelledby="chapter-1"><h2 id="chapter-1"/)
  assert.match(page, /aria-describedby="chapter-1">引用本节/)
})

test('open the requested section instead of a saved spot, commit navigation immediately and guard rapid quotes', () => {
  const page = reader({ dir: '.' }, meta, book, 'L2')
  const script = page.match(/<script nonce="[^"]+">([\s\S]+?)<\/script>/)[1]
  const posted = [],
    render = [],
    timers = [],
    handlers = {}
  const parent = { postMessage: (message) => posted.push(message) }
  const sections = chapters.map(({ at, title, brief }, i) => ({
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ top: 300 * i + 100 - env.scrollY }),
    focus() {},
    setAttribute() {},
    removeAttribute() {},
    scrollIntoView() {
      env.scrollY = 300 * i + 52
    },
    querySelector(selector) {
      return {
        'h2 a': {
          textContent: i === 0 ? '00:00' : i === 1 ? '04:14' : '04:30',
          href: 'https://www.bilibili.com/video/' + meta.bvid + '?p=2&t=' + at,
        },
        'h2 span': { textContent: title },
        '.brief': { textContent: brief },
      }[selector]
    },
  }))
  const buttons = sections.map((section) => ({ closest: () => section, textContent: '引用本节' }))
  const menu = {
      options: ['', '开头', ...chapters.map((c) => c.title)].map((textContent) => ({ textContent })),
      get selectedIndex() {
        return this.value === 'top' ? 1 : this.value ? Number(this.value) + 2 : 0
      },
      set selectedIndex(i) {
        this.value = i === 1 ? 'top' : String(i - 2)
      },
    },
    pick = {
      hidden: true,
      style: {},
      focus: () => {
        env.document.activeElement = pick
      },
    },
    root = { classList: { contains: () => false } }
  const env = {
    parent,
    innerWidth: 390,
    innerHeight: 740,
    scrollY: 0,
    scrollTo(_, y) {
      env.scrollY = y
    },
    document: {
      body: root,
      documentElement: { dataset: {} },
      querySelector: (key) => (key === '#jump' ? menu : key === '#pick' ? pick : key === '#raw' ? null : {}),
      querySelectorAll: (key) => ({ 'section[data-index]': sections, '.chapter-quote': buttons })[key] || [],
    },
    addEventListener: (k, fn) => {
      handlers[k] = fn
    },
    requestAnimationFrame: (fn) => render.push(fn),
    clearTimeout() {},
    setTimeout: (fn) => timers.push(fn),
  }
  runInNewContext(script, env)
  const message = (data, source = parent) =>
    handlers.message({ source, data: { key: 'bili:' + id, ...data } })
  message({ state: { scroll: 321, anchor: 0, offset: 8 } })
  message({ scheme: 'dark' })
  message({ scheme: 'light' }, {})
  message({ scheme: 'unexpected' })
  assert.equal(env.document.documentElement.dataset.scheme, 'dark')
  message({ scheme: 'light' })
  assert.equal(env.document.documentElement.dataset.scheme, 'light')
  message({ chapter: 1 })
  message({ chapter: 2 }, {})
  render.splice(0).forEach((fn) => fn())
  assert.equal(env.scrollY, 352)
  assert.equal(posted.at(-1).state.anchor, 1)
  const key = (key) => ({ key, preventDefault() {} })
  for (let i = 0; i < 3; i++) menu.onkeydown(key('ArrowDown'))
  assert.equal(menu.value, '2')
  assert.equal(render.length, 0)
  menu.onkeydown(key('Escape'))
  assert.equal(menu.value, '')
  assert.equal(render.length, 0)
  menu.onkeydown(key('End'))
  menu.onkeydown(key('Enter'))
  render.shift()()
  assert.equal(posted.at(-1).state.anchor, 2)
  menu.value = '2'
  menu.onchange()
  render.shift()()
  assert.equal(posted.at(-1).state.anchor, 2)
  buttons[1].onclick()
  buttons[1].onclick()
  const picked = posted.filter((m) => m.quote)
  assert.equal(picked.length, 1)
  const text = quoteText(meta.title, id, picked[0].quote)
  assert.ok(text.startsWith('04:14 · Zotero 文献库'))
  assert.ok(text.includes('?p=2&t=254'))
  assert.ok(text.endsWith('[' + id + ']'))
  message({ done: picked[0].token, feedback: '已引用' })
  assert.equal(buttons[1].textContent, '已引用')
  buttons[2].onclick()
  assert.match(posted.at(-1).quote, /^04:30/)
  timers.forEach((fn) => fn())
  assert.equal(buttons[1].disabled, false)
  assert.equal(buttons[1].textContent, '引用本节')
  let selected = '按关键词查找'
  env.getSelection = () => ({
    rangeCount: 1,
    toString: () => selected,
    removeAllRanges: () => {
      selected = ''
    },
    anchorNode: { parentElement: { closest: (s) => (s.startsWith('section') ? sections[1] : null) } },
    getRangeAt: () => ({
      cloneRange: () => ({ getBoundingClientRect: () => ({ top: 170, bottom: 205, left: 20 }) }),
    }),
  })
  env.document.onselectionchange()
  assert.equal(pick.hidden, false)
  env.document.onkeydown(key('Escape'))
  assert.equal(pick.hidden, true)
  selected = '筛选'
  env.document.onselectionchange()
  env.document.onkeydown(key('Tab'))
  assert.equal(env.document.activeElement, pick)
  pick.onclick()
  assert.equal(pick.hidden, true)
  assert.match(posted.at(-1).quote, /04:14 · 筛选\n.*t=254\n总结选文/)
})
