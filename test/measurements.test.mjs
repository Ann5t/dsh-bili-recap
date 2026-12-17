import test from 'node:test'
import assert from 'node:assert/strict'
import { chartChecks } from '../src/numbers.js'
test('measurement hints preserve original units and transcript positions', () => {
  for (const text of [
    '误差下降至85%',
    '功耗250 W',
    '运行温度72℃',
    '焦距50 mm',
    '延迟2.5ms',
    '波长632.8 nm',
    '刷新率120 Hz',
  ]) {
    const checks = chartChecks(
      Array.from({ length: 5 }, (_, i) => ({ text, start: i * 20 })),
      105,
    )
    assert.deepEqual(
      checks.map((c) => c.line),
      [1, 2, 3, 4, 5],
    )
    assert.ok(checks.every((c) => text.endsWith(c.measures[0])))
  }
})
import { estimate } from '../src/billing.js'
test('short clips include a model floor, long clips account for transcription and peak exposure', () => {
  assert.ok(estimate({ duration: 15 }) >= 0.18)
  assert.ok(estimate({ duration: 922 }) > 1)
  assert.ok(estimate({ duration: 600 }, null, true) < estimate({ duration: 600 }))
})
