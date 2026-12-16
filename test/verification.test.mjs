import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reviewEvidence } from '../src/verification.js'
test('review aligns negative claims with nearby observations and ignores unrelated intervals', () => {
  const frames = [
    { id: 'f1', at: 5, text: 'AUTO 12V' },
    { id: 'f2', at: 94, text: '1000 rpm' },
    { id: 'f3', at: 96, text: '完成' },
  ]
  const a = {
    chapters: [
      { at: 0, detail: '画面没有标明电压。' },
      { at: 60, detail: '转速逐渐提升' },
    ],
  }
  const r = reviewEvidence(a, frames)
  assert.deepEqual(
    r.recheck.map((f) => f.id),
    ['f1'],
  )
  assert.equal(reviewEvidence({ chapters: [{ at: 0, detail: '转速逐渐提升' }] }, frames).recheck.length, 0)
})

test('lead review asks for relevance of isolated measurements without suppressing meaningful comparisons', () => {
  assert.equal(reviewEvidence({ L2: '记录最后停在 8720 转。' }, []).askNumber, true)
  assert.equal(reviewEvidence({ L2: '转速从 900 转降到 300 转，所以噪音降低。' }, []).askNumber, false)
  assert.equal(reviewEvidence({ L2: '用 v2.4 版本做了个 3D 场景。' }, []).askNumber, false)
})

test('unreferenced transient frames are revisited once even if offline OCR saw no text', () => {
  const frames = [
    { id: 'f1', at: 8, transient: true },
    { id: 'f2', at: 13, transient: true },
  ]
  const analysis = { chapters: [{ at: 0, detail: '屏幕状态发生变化', evidence: ['f1'] }] }
  assert.deepEqual(
    reviewEvidence(analysis, frames).recheck.map((f) => f.id),
    ['f2'],
  )
})

test('adjacent scene changes cannot crowd out a negative visual claim in a later section', () => {
  const frames = [2, 4, 6, 8, 10, 72, 67].map((at) => ({ id: 'k' + at, at, transient: true }))
  const chapters = [
    { at: 0, detail: '未说明旅行天数' },
    { at: 60, detail: '面板没有标注输出电流。' },
  ]
  const selected = reviewEvidence({ chapters }, frames).recheck.map((f) => f.at)
  assert.ok(selected.includes(67))
  assert.ok(selected.includes(72))
  assert.ok(selected.some((t) => t < 60))
})
