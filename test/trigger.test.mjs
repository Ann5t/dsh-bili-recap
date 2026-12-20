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

test('an invalid page asks for a corrected link without planning or delegating page one', async () => {
  for (const link of [
    'https://www.bilibili.com/video/BV1GJ411x7h7?p=0',
    'https://m.bilibili.com/video/av80433022?p=abc',
    'https://b23.tv/BmGrD3M?p=0',
  ]) {
    const message = user(`总结 ${link}`)
    const decision = await createPreStepListener(rootCtx)({ agent: {}, signal }, async () => ({
      kind: 'enter',
      messages: [message],
    }))
    assert.equal(decision.messages.length, 2)
    const correction = decision.messages[1].content[0].text
    assert.match(correction, /分 P 参数 p 无效.*正整数/)
    assert.doesNotMatch(correction, /https?:\/\/|bili_recap_plan|subagent/)
  }
})

test('the trigger strips tracking from both copies of a short link and leaves the chat message intact', async () => {
  const link = 'https://bili2233.cn/BmGrD3M?share_source=chat&p=3&vd_source=secret&t=26'
  const text = `看 ${link} 这步怎么做？`
  const decision = await createPreStepListener(rootCtx)({ agent: {}, signal }, async () => ({
    kind: 'enter',
    messages: [user(text)],
  }))
  assert.deepEqual(decision.messages[0], user(text))
  const directive = decision.messages[1].content[0].text
  assert.doesNotMatch(directive, /share_source|vd_source|secret/)
  assert.match(directive, /这步怎么做？/)
  assert.equal(directive.split('https://bili2233.cn/BmGrD3M?p=3&t=26').length - 1, 2)
})
