import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDelegationInstruction,
  buildWorkerPrompt,
  canonicalTargetUrl,
  SKILL_CONTENT,
} from '../src/prompts.js'
import { extractBilibiliReference } from '../src/url.js'
import { registerTools } from '../src/tools.js'

test('the worker and the save tool ask for source-based narration without an imagined sender', () => {
  const tools = new Map()
  registerTools({ tools: { register: (tool) => tools.set(tool.name, tool) } }, {})
  const schema = tools.get('bili_recap_save_summary').parameters.properties.analysis
  for (const text of [SKILL_CONTENT, schema.properties.L2.description]) {
    assert.doesNotMatch(text, /想象朋友|给朋友讲|朋友刚把链接/)
    assert.match(text, /原片/)
  }
})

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

test('canonical targets reject invalid pages and keep explicit pages and bare IDs usable', () => {
  const video = 'https://www.bilibili.com/video/BV1GJ411x7h7'
  assert.equal(canonicalTargetUrl(extractBilibiliReference(`${video}?p=0`)), '')
  assert.equal(canonicalTargetUrl(extractBilibiliReference(`${video}?p=2`)), `${video}?p=2`)
  assert.equal(canonicalTargetUrl(extractBilibiliReference('BV1GJ411x7h7')), video)
})

test('both the canonical short target and worker prompt omit tracking even with a raw target', () => {
  for (const host of ['b23.tv', 'bili2233.cn']) {
    const clean = `https://${host}/BmGrD3M?p=3&t=26`
    const link = `${clean}&share_session_id=secret&vd_source=token`
    assert.equal(canonicalTargetUrl(extractBilibiliReference(link)), clean)
    const prompt = buildWorkerPrompt(`请讲讲 ${link} 的第二步`, link)
    assert.ok(prompt.includes(`\n${clean}\n请讲讲 ${clean} 的第二步\n`))
    assert.doesNotMatch(prompt, /share_session_id|vd_source|secret|token/)
  }
})
