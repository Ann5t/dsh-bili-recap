import test from 'node:test'
import assert from 'node:assert/strict'
import { PoliteQueue } from '../src/polite.js'

test('serializes tasks and leaves the minimum interval after the previous task', async () => {
  const queue = new PoliteQueue({ minIntervalMs: 30 })
  const events = []
  const run = (name) =>
    queue.run(async () => {
      events.push({ name, start: Date.now() })
      await new Promise((resolve) => setTimeout(resolve, 5))
      events.push({ name: `${name}:end`, end: Date.now() })
      return name
    })
  assert.deepEqual(await Promise.all([run('a'), run('b'), run('c')]), ['a', 'b', 'c'])
  assert.deepEqual(
    events.map((event) => event.name),
    ['a', 'a:end', 'b', 'b:end', 'c', 'c:end'],
  )
  assert.ok(events[2].start - events[1].end >= 20, 'second task should wait for the quiet interval')
  assert.ok(events[4].start - events[3].end >= 20, 'third task should wait for the quiet interval')
})

test('a failed task does not poison later tasks', async () => {
  const queue = new PoliteQueue({ minIntervalMs: 0 })
  await assert.rejects(
    queue.run(async () => {
      throw new Error('nope')
    }),
    /nope/,
  )
  assert.equal(await queue.run(async () => 'after'), 'after')
})
