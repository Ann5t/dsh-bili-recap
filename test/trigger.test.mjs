import test from 'node:test'
import assert from 'node:assert/strict'
import { createPreStepListener } from '../src/trigger.js'

const rootCtx = { get: (name) => (name === 'subagents' ? { namesOf: () => ({ self: 'lead' }) } : undefined) }
const childCtx = {
  get: (name) => (name === 'subagents' ? { namesOf: () => ({ self: 'worker', parent: 'lead' }) } : undefined),
}
const user = (text) => ({
  id: 'u1',
  role: 'user',
  source: { kind: 'user' },
  content: [{ type: 'text', text }],
})
const signal = new AbortController().signal

test('a real user message with a Bilibili link gets one delegation directive and preserves other decision fields', async () => {
  const message = user('总结一下这个视频 https://www.bilibili.com/video/BV1GJ411x7h7')
  let nextCalls = 0
  const decision = await createPreStepListener(rootCtx)(
    { agent: { id: 'a1' }, messages: [message], signal },
    async () => {
      nextCalls += 1
      return { kind: 'enter', messages: [message], startsRequestSeries: true }
    },
  )
  assert.equal(nextCalls, 1)
  assert.equal(decision.startsRequestSeries, true)
  assert.equal(decision.messages.length, 2)
  const directive = decision.messages[1]
  assert.equal(directive.source.kind, 'dsh-bili-recap')
  assert.match(directive.content[0].text, /subagent/)
  assert.match(directive.content[0].text, /bili-recap/)
  assert.match(directive.content[0].text, /BV1GJ411x7h7/)
})

test('does not inject for arbitrary text, non-user sources, or a child subagent', async () => {
  const plain = user('今天天气不错')
  const echo = { ...user('https://www.bilibili.com/video/BV1GJ411x7h7'), source: { kind: 'dsh-bili-recap' } }
  const next = async () => ({ kind: 'enter', messages: [] })
  let decision = await createPreStepListener(rootCtx)(
    { agent: { id: 'a1' }, messages: [plain, echo], signal },
    next,
  )
  assert.deepEqual(decision, { kind: 'enter', messages: [] })
  decision = await createPreStepListener(childCtx)(
    { agent: { id: 'child' }, messages: [user('https://www.bilibili.com/video/BV1GJ411x7h7')], signal },
    next,
  )
  assert.deepEqual(decision, { kind: 'enter', messages: [] })
})
