import { AsyncLocalStorage } from 'node:async_hooks'
const active = new AsyncLocalStorage()
const meters = new WeakMap()
export function timed(session, fn, reset = false) {
  if (!session) return fn()
  if (reset || !meters.has(session))
    meters.set(session, { queue: 0, download: 0, transcription: 0, visual: 0 })
  return active.run(meters.get(session), fn)
}
export function elapsed(key, start) {
  const meter = active.getStore()
  if (meter) meter[key] += Math.max(0, Date.now() - start)
}
export async function measure(key, fn) {
  const start = Date.now()
  try {
    return await fn()
  } finally {
    elapsed(key, start)
  }
}
// Host model step includes provider latency. Tools run after assistant/message.
export function stageTotals(session, events) {
  let model = 0,
    start
  for (const e of events) {
    if (e.type === 'step/start') start = e.time
    if (e.type === 'assistant/message' && Number.isFinite(start) && Number.isFinite(e.time)) {
      model += Math.max(0, e.time - start)
      start = undefined
    }
    if (e.type === 'step/end') start = undefined
  }
  return { queue: 0, download: 0, transcription: 0, visual: 0, ...meters.get(session), model }
}
