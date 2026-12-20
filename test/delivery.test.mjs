import test from 'node:test'
import assert from 'node:assert/strict'
import { recapForTurn as recover } from '../ui/recap-turn.js'
import { registerTools } from '../src/tools.js'
const id = 'BV1u34y1k75P-p1__518161357-196000'
const card = id + ' L2'
const fence = '\x60\x60\x60bili-recap\n' + card + '\n\x60\x60\x60'
const links = '\n\n[打开图文版 summary.html](<C:/work/' + id.replace('__', '/versions/') + '/summary.html>)'
function fallback(text, notices = [], end = true) {
  const nodes = new Map(
    notices.map((msg, i) => [
      i,
      {
        kind: 'turn-trigger',
        data: {
          source: { kind: 'subagent-settled', stopReason: 'completed' },
          content: [{ type: 'text', text: msg }],
        },
      },
    ]),
  )
  const snapshot = { locations: { getTurn: (n) => (n === 3 ? [...nodes.keys()] : []) }, nodes }
  return recover(snapshot, {
    turn: 3,
    end,
    data: new Map([['turn-tail', { closing: { blocks: [{ kind: 'text', text }] } }]]),
  })
}
test('restore missing or stripped recap; retain exactly one valid fence', () => {
  assert.equal(fallback(card + links), card)
  assert.equal(fallback('已完成', [fence + links]), card)
  assert.equal(fallback(fence + links, [fence + links]), '')
  assert.equal(fallback('其他问题'), '')
  assert.equal(fallback(card + links.replace('518161357', '111')), '')
  assert.equal(fallback('', [fence], false), '')
  assert.equal(fallback('', [fence, fence.replace('196000', '196001')]), '')
})
test('identical transcript pages are suppressed locally, changes and explicit review pass', async () => {
  const tools = new Map()
  let text = '第一段'
  registerTools(
    { tools: { register: (x) => tools.set(x.name, x) } },
    {
      engine: {
        readTranscript: async (workId) => ({
          workId,
          offset: 0,
          nextOffset: 1,
          hasMore: false,
          lines: [{ text }],
        }),
      },
    },
  )
  const read = tools.get('bili_recap_read_transcript').execute
  const agent = {}
  const call = (extra = {}, who = agent) => read({ workId: id, ...extra }, { agent: who })
  const [a, b] = await Promise.all([call(), call({ limit: 200 })])
  assert.equal(a.lines.length, 1)
  assert.equal(b.alreadyProvided, true)
  assert.equal(b.lines.length, 0)
  assert.equal(b.nextOffset, 1)
  assert.equal((await call({ reviewReason: '核对术语' })).lines.length, 1)
  assert.equal((await call({}, {})).lines.length, 1)
  assert.equal((await call({ workId: 'another' })).lines.length, 1)
  text = '修订后'
  assert.equal((await call()).lines[0].text, text)
})

test('repeated rejection pauses writes for this video and turn only, preserving draft and allowing a new turn', async () => {
  const tools = new Map()
  let calls = 0
  registerTools(
    { tools: { register: (x) => tools.set(x.name, x) } },
    {
      store: { readTranscript: async () => ({ source: 'subtitle' }), readFrames: async () => [] },
      engine: {
        prepare: async (workId) => ({ workId, duration: 400 }),
        saveSummary: async () => {
          calls++
          return { draft: true, issues: ['请核实结论'] }
        },
      },
    },
  )
  const session = { seq: 1, eventAt: () => ({ type: 'turn/start' }) }
  const worker = { agent: { session } }
  const prepare = (url) => tools.get('bili_recap_prepare').execute({ url }, worker)
  const save = (workId = id) =>
    tools.get('bili_recap_save_summary').execute({ workId, analysis: { L2: '修订' } }, worker)
  await assert.rejects(save(), /先.*准备/)
  await prepare(id)
  for (let i = 0; i < 3; i++) await save()
  const result = await save()
  assert.equal(calls, 3)
  assert.equal(result.paused, true)
  assert.equal(result.draft, true)
  await prepare('other')
  await save('other')
  session.seq++
  await prepare(id)
  await save()
  assert.equal(calls, 5)
})
