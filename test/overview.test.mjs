import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overviewIssue } from './editorial-fixtures.js'

test('gameplay readouts belong in detailed reading', () => {
  for (const text of [
    '手动只打到 4750 分、79.2%，切自动后不计分',
    '准确率79.2%',
    '一口气打出66连击',
    '4,750分',
  ])
    assert.match(overviewIssue('音乐会变成音游，' + text), /精读/)
})
test('keep editorial context, meaningful results and unrelated values', () => {
  for (const text of [
    '演唱会变成了三轨音游。',
    '玩家花了3分钟走到舞台。游戏里按下一个键能打出3个音符。',
    '游戏比赛比分是3:2。',
    '音游得分突破了世界纪录，得分为100分。',
    '晶圆厂产能利用率达到97.3%。',
    '分类准确率达98%。',
  ])
    assert.equal(overviewIssue(text), undefined)
})

import { narrativeIssues } from './editorial-fixtures.js'
test('preserve AI recreation background without enforcing a particular model or work', () => {
  const title = '用 GPT6.3 复刻一座老车站'
  assert.equal(narrativeIssues('你可以在月台走来走去。', title).length, 1)
  assert.deepEqual(narrativeIssues('作者说他用 AI 搭了座老车站。', title), [])
  assert.deepEqual(narrativeIssues('一群人搭了座车站。', '手工复刻老车站'), [])
})
test('reject editorial scaffolding, keep technical use of feedback loops', () => {
  assert.equal(narrativeIssues('最值得转述的是从输入到输出的闭环。').length, 1)
  assert.deepEqual(narrativeIssues('他把电机换成了闭环控制，转速就稳了。'), [])
})

test('a remake needs both its origin and the actual scene, not an unrelated mention of AI', () => {
  const title = 'gpt6.3复刻音乐节'
  assert.equal(narrativeIssues('观众上台接过了歌手手里的话筒。', title).length, 1)
  assert.equal(narrativeIssues('主持人介绍了 AI，观众上台接过了话筒。', title).length, 1)
  assert.deepEqual(narrativeIssues('作者用 GPT 重现了音乐节，观众能上台接过话筒。', title), [])
  assert.deepEqual(narrativeIssues('模型调整了亮度。', 'Shanghai 老街复刻'), [])
})

import { completionIssue } from '../src/overview.js'
import { compose } from '../src/compose.js'
test('keep unverified outcomes out of the lead', () => {
  const limits = '只展示设置，导出是否完成未核实'
  assert.ok(completionIssue('读完还能把原文打包存走', limits))
  assert.ok(completionIssue('成功导出了文件', limits))
  assert.equal(completionIssue('导出设置里可以选择是否附上原文', limits), undefined)
  assert.equal(completionIssue('成功安装了软件', limits), undefined)
})
test('proof frames use exact endpoints or explicit result, excluding uncited frames', () => {
  const frames = [137, 140, 142].map((at, i) => ({
    at,
    atLabel: '02:' + String(at - 120),
    id: 'frame-00' + (i + 1),
    file: i + '.jpg',
  }))
  const result = (figures) =>
    compose(
      {},
      {
        chapters: [
          { detail: '02:17 开始，02:20 变化，02:22 结束', evidence: frames.map((f) => f.id), figures },
        ],
      },
      frames,
      (t) => 't=' + t,
    ).chapters[0].figure
  assert.match(result(), /t=137[\s\S]*t=142/)
  assert.doesNotMatch(result(), /t=140/)
  assert.match(result(['frame-003']), /t=142/)
  assert.doesNotMatch(result(['frame-003']), /t=137/)
  assert.equal(result(['frame-004']), '')
})

test('overlong selection shows endpoints but never hides a bad reference', () => {
  const frames = [2, 3, 1].map((at) => ({ at, id: 'f' + at, atLabel: '00:0' + at, file: at + '.jpg' }))
  const evidence = frames.map((f) => f.id)
  const run = (figures) =>
    compose({}, { chapters: [{ evidence, figures }] }, frames, (t) => 't=' + t).chapters[0]
  assert.deepEqual(run(evidence).figures, ['f1', 'f3'])
  assert.deepEqual(run(evidence).evidence, evidence)
  assert.deepEqual(run(['f3', 'f2']).figures, ['f3', 'f2'])
  assert.ok(run([...evidence, 'bad']).figures.includes('bad'))
})
