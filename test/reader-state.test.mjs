import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { reader } from '../src/reader.js'

const original = [2.6, 34.15, 50, 68, 71.15]
const revised = [8.85, 31.35, 46.55, 59.31, 63.68, 71.15]

function openEdition(starts, saved, { legacyStarts, maxScroll = Infinity, embedded = false } = {}) {
  const html = reader(
    { dir: '.' },
    { workId: 'sample', bvid: 'BV123', title: 'Demo' },
    {
      levels: { L4: 'Text' },
      chapters: starts.map((at) => ({ at, title: String(at), detail: 'Text' })),
      legacyStarts,
    },
    'L4',
  )
  const events = {}
  const menu = {}
  const top = (i) => 100 + 205 * i
  const rows = starts.map(() => ({}))
  const sections = starts.map((_, i) => ({
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ top: top(i) - env.scrollY }),
    focus() {},
    setAttribute() {},
    removeAttribute() {},
    scrollIntoView: () => env.scrollTo(0, top(i) - 48),
  }))
  const env = {
    scrollY: 0,
    scrollTo(_, y) {
      const next = Math.min(maxScroll, Math.max(0, y))
      if (next !== this.scrollY) queueMicrotask(() => events.scroll())
      this.scrollY = next
    },
    document: {
      body: { classList: { contains: () => false } },
      querySelector: (k) => (k === '#raw' ? null : k === '#jump' ? menu : {}),
      querySelectorAll: (k) =>
        k === 'details[data-index]' ? rows : k === 'section[data-index]' ? sections : [],
    },
    localStorage: {
      getItem: () => JSON.stringify(saved),
      setItem: (_, v) => {
        saved = JSON.parse(v)
      },
    },
    addEventListener: (type, fn) => {
      events[type] = fn
    },
    clearTimeout() {},
    setTimeout: (fn) => fn(),
    requestAnimationFrame: (fn) => fn(),
  }
  env.window = env
  env.parent = embedded ? { postMessage: ({ state }) => (saved = structuredClone(state)) } : env
  runInNewContext(html.match(/<script nonce="[^"]+">([\s\S]+?)<\/script>/)[1], env)
  const message = (data) => events.message({ source: env.parent, data: { key: 'bili:sample', ...data } })
  if (embedded) message({ state: saved ?? {} })
  return {
    get saved() {
      return saved
    },
    get at() {
      return starts[sections.findLastIndex((s) => s.getBoundingClientRect().top <= 66)]
    },
    get open() {
      return rows.flatMap((row, i) => (row.open ? [starts[i]] : []))
    },
    jump(i) {
      if (embedded) return message({ chapter: i })
      menu.value = String(i)
      menu.onchange()
    },
    toggle(i) {
      rows[i].ontoggle()
    },
    read(i) {
      env.scrollY = Math.min(maxScroll, top(i) + 35)
      rows[i].open = true
      events.scroll()
      return saved
    },
  }
}

test('resume follows the video instant across insertions, deletions and boundary moves', () => {
  const first = openEdition(original)
  const saved = first.read(3)
  const unchanged = openEdition(original, saved)
  assert.equal(unchanged.at, 68)
  const next = openEdition(revised, saved)
  assert.equal(next.at, 63.68)
  assert.deepEqual(next.open, [63.68])
  const fewer = openEdition([0, 35, 60, 71], next.read(4))
  assert.equal(fewer.at, 60)
  assert.deepEqual(fewer.open, [60])
  const byTopic = openEdition([71, 60, 0, 35], saved)
  assert.equal(byTopic.at, 60)
  assert.deepEqual(byTopic.open, [60])
})

test('legacy index-only positions use the original timeline when the book is republished', () => {
  const legacy = { anchor: 3, offset: -40, open: [false, false, false, true, false] }
  const next = openEdition(revised, legacy, { legacyStarts: original })
  assert.equal(next.at, 63.68)
  assert.deepEqual(next.open, [63.68])
  const moved = openEdition([2, 34, 65, 69, 74], legacy, { legacyStarts: original })
  assert.equal(moved.at, 65)
})

for (const embedded of [false, true]) {
  const mode = embedded ? 'embedded' : 'offline'
  test(`${mode} resume keeps the mapped chapter when the page ends before it can align`, async () => {
    const saved = openEdition(original).read(3)
    const page = openEdition(revised, saved, { embedded, maxScroll: 616 })
    await Promise.resolve() // The browser dispatches scroll after the positioning callback.
    assert.equal(page.at, 46.55)
    assert.equal(page.saved.scroll, 616)
    assert.equal(page.saved.anchor, 4)
    page.toggle(4) // A restored open detail can also dispatch a late toggle.
    const reopened = openEdition(revised, page.saved, { embedded, maxScroll: 616 })
    await Promise.resolve()
    assert.equal(openEdition(revised, reopened.saved, { embedded }).at, 63.68)
    const moved = reopened.read(1)
    assert.equal(moved.offset, -35)
    assert.equal(openEdition(revised, moved, { embedded }).at, 31.35)
  })

  test(`${mode} chapter jumps at the bottom replace the restored position immediately`, async () => {
    const page = openEdition(revised, openEdition(original).read(3), { embedded, maxScroll: 616 })
    page.jump(5)
    assert.equal(page.saved.anchor, 5)
    await Promise.resolve()
    assert.equal(openEdition(revised, page.saved, { embedded }).at, 71.15)
  })
}

test('offline reader restores the chapter after reflow and keeps print expansion temporary', () => {
  const page = reader(
    { dir: '.' },
    { workId: 'demo', bvid: 'BV123', title: 'Demo' },
    {
      levels: { L2: 'Introduction', L4: 'Details', L5: 'Transcript' },
      chapters: [{ at: 1, title: 'First', detail: 'Text' }],
    },
    'L2',
  )
  const script = page.match(/<script nonce="[^"]+">([\s\S]+?)<\/script>/)[1]
  let saved = null
  const load = (top) => {
    const events = {}
    const row = {}
    const section = { getClientRects: () => [{}], getBoundingClientRect: () => ({ top: top - env.scrollY }) }
    const more = {},
      raw = { getClientRects: () => [] }
    const env = {
      scrollY: 0,
      scrollTo: (_, y) => {
        env.scrollY = y
      },
      document: {
        querySelector: (key) => ({ '#more': more, '#raw': raw })[key] || {},
        querySelectorAll: (key) =>
          key === 'details[data-index]' ? [row] : key === 'section[data-index]' ? [section] : [],
      },
      localStorage: {
        getItem: () => saved,
        setItem: (_, v) => {
          saved = v
        },
      },
      addEventListener: (key, fn) => {
        events[key] = fn
      },
      clearTimeout() {},
      setTimeout: (fn) => fn(),
      requestAnimationFrame: (fn) => fn(),
    }
    env.window = env.parent = env
    runInNewContext(script, env)
    return { env, events, row, more, raw }
  }
  const first = load(360)
  first.more.open = first.raw.open = true
  first.env.scrollY = 385
  first.events.scroll()
  // Resizing just before unloading must not replace an already saved anchor.
  first.env.scrollY = 510
  first.events.pagehide()
  const next = load(610)
  assert.equal(next.env.scrollY, 635)
  assert.ok(next.raw.open)
  next.env.onbeforeprint()
  next.env.onbeforeprint()
  assert.ok(next.row.open)
  next.events.scroll()
  assert.equal(JSON.parse(saved).open[0], false)
  next.env.onafterprint()
  assert.equal(next.row.open, false)
  next.more.open = false
  next.more.ontoggle()
  assert.equal(load(610).more.open, false)
})
