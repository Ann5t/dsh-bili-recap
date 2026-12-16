import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDelegationInstruction, buildWorkerPrompt, SKILL_CONTENT } from '../src/prompts.js'

test('all prompts require chatMarkdown with clickable file links at the end of a summary reply', () => {
  const main = buildDelegationInstruction(
    '总结 https://www.bilibili.com/video/BV1GJ411x7h7',
    'https://www.bilibili.com/video/BV1GJ411x7h7',
  )
  const worker = buildWorkerPrompt(
    '总结 https://www.bilibili.com/video/BV1GJ411x7h7',
    'https://www.bilibili.com/video/BV1GJ411x7h7',
  )
  for (const text of [main, worker, SKILL_CONTENT]) {
    assert.match(text, /chatMarkdown/)
    assert.match(text, /可点击/)
    assert.match(text, /文件链接/)
    assert.match(text, /summary\.html/)
    assert.match(text, /summary\.md/)
    assert.match(text, /反引号路径/)
  }
})
