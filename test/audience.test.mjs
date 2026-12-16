import test from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync } from 'node:zlib'
import { reactions, audience } from '../src/audience.js'

test('audience aggregates raw and compressed XML, excludes identities and invalid times', () => {
  const body = Buffer.from('<i><d p="8.3,a,uid">笑</d><d p="5,b,uid">笑</d><d p="90,c">忽略</d></i>')
  for (const b of [body, deflateRawSync(body)])
    assert.deepEqual(reactions(b, 10), { count: 2, represented: 2, byFiveSeconds: [[5, '笑', 2]] })
})
test('audience limits excerpts while retaining late reactions', () => {
  const data = Buffer.from(
    '<i>' + Array.from({ length: 500 }, (_, i) => '<d p="' + i + ',x">测试' + i + '</d>').join('') + '</i>',
  )
  const r = reactions(data, 500)
  assert.equal(r.count, 500)
  assert.equal(r.byFiveSeconds.length, 180)
  assert.equal(r.byFiveSeconds.at(-1)[0], 495)
})
test('anonymous requests use separate video and part identifiers, fail independently', async () => {
  const calls = []
  const result = await audience(
    {
      _getJson: async (_, p, o) => {
        calls.push([p.oid, o.auth])
        return { replies: [{ content: { message: '@昵称 测试 https://example.com' } }] }
      },
      _request: async (url, o) => {
        calls.push([url.split('=').pop(), o.auth])
        throw Error()
      },
    },
    { aid: 1, cid: 2 },
  )
  assert.deepEqual(calls, [
    [1, false],
    ['2', false],
  ])
  assert.deepEqual(result.hot, ['… 测试 …'])
  assert.equal(result.danmaku, null)
})

import { chartChecks } from '../src/numbers.js'
import { begin, prepared, seal, completed } from '../src/session.js'
test('two ranked pages, remove duplicates, bound hot comments', async () => {
  const result = await audience(
    {
      getCookie: async () => true,
      _getJson: async (_, p, o) => ({
        replies: Array.from({ length: 20 }, (_, i) => ({
          content: { message: String(i + 19 * p.pn) },
          like: i,
        })),
      }),
      _request: async () => ({ status: 404 }),
    },
    { aid: 1, cid: 2 },
  )
  assert.equal(result.hot.length, 39)
})
test('chart checks span transcript, bounded and separated', () => {
  const lines = Array.from({ length: 50 }, (_, i) => ({
    start: i * 5,
    text: i === 49 ? '利润110万' : '同比10%',
  }))
  const c = chartChecks(lines, 250)
  assert.equal(c.length, 6)
  assert.equal(c.at(-1).line, 50)
  assert.deepEqual(chartChecks(lines.slice(0, 2), 250), [])
})
test('completed delivery expires at next turn, no lock on draft', () => {
  const session = { seq: 1, eventAt: () => ({ type: 'turn/start' }) }
  const exec = { agent: { session } }
  begin(exec)
  prepared(exec, { workId: 'a' })
  seal(exec, { workId: 'a' })
  assert.equal(completed(exec), undefined)
  seal(exec, { workId: 'a', chatMarkdown: 'ok' })
  assert.equal(completed(exec).chatMarkdown, 'ok')
  session.seq++
  assert.equal(completed(exec), undefined)
})

import { missingChecks } from '../src/numbers.js'
test('detail checks recognize precision, alternate monetary units and missing facts', () => {
  const checks = ['利润9900万', '利用率97%', '净利润1200万'].map((spoken, i) => ({
    spoken,
    line: i + 1,
    at: 10,
    weight: 6,
  }))
  assert.deepEqual(missingChecks(checks, [{ at: 0, detail: '盈利0.99亿元，利用率97.3%' }]), checks.slice(2))
  assert.equal(missingChecks(checks, [{ at: 0, detail: '9,900 万，85.9%，1200万元' }])[0].line, 2)
  assert.equal(missingChecks(checks, [{ at: 0, detail: '99万，97%，1200万' }])[0].line, 1)
})
