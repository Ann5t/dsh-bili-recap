import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { reader } from '../src/reader.js'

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
