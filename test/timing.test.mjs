import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PoliteQueue } from '../src/polite.js'
import { timed, measure, stageTotals } from '../src/timing.js'
test('queue time is distinct from transfer and model steps exclude tool execution', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 })
  const s = {},
    queue = new PoliteQueue({ minIntervalMs: 0 })
  const first = queue.run(async () => {
    await Promise.resolve()
    t.mock.timers.tick(75)
  })
  await timed(s, () =>
    queue.run(() =>
      measure('download', () => {
        t.mock.timers.tick(25)
      }),
    ),
  )
  await first
  const events = [
    { type: 'step/start', time: 10300 },
    { type: 'assistant/message', time: 10600 },
    { type: 'step/end', time: 14000 },
  ]
  const totals = stageTotals(s, events)
  assert.equal(totals.queue, 75)
  assert.equal(totals.download, 25)
  assert.equal(totals.model, 300)
  assert.equal(stageTotals({}, []).download, 0)
})
