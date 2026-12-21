import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { reader } from '../src/reader.js'

const original = [2.6, 34.15, 50, 68, 71.15]
const revised = [8.85, 31.35, 46.55, 59.31, 63.68, 71.15]

function openEdition(starts, saved, legacyStarts) {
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
  const rows = starts.map(() => ({}))
  const sections = starts.map((_, i) => ({
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ top: 100 + 360 * i - env.scrollY }),
  }))
  const env = {
    scrollY: 0,
    scrollTo(_, y) {
      this.scrollY = y
    },
    document: {
      querySelector: (k) => (k === '#raw' ? null : {}),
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
  env.window = env.parent = env
  runInNewContext(html.match(/<script nonce="[^"]+">([\s\S]+?)<\/script>/)[1], env)
  return {
    get at() {
      return starts[sections.findLastIndex((s) => s.getBoundingClientRect().top <= 66)]
    },
    get open() {
      return rows.flatMap((row, i) => (row.open ? [starts[i]] : []))
    },
    read(i) {
      env.scrollY = 100 + 360 * i + 35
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
  const next = openEdition(revised, legacy, original)
  assert.equal(next.at, 63.68)
  assert.deepEqual(next.open, [63.68])
  const moved = openEdition([2, 34, 65, 69, 74], legacy, original)
  assert.equal(moved.at, 65)
})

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
