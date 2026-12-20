import { elapsed } from './timing.js'
/**
 * A small serialising queue for outbound Bilibili requests.
 *
 * All requests go through one queue so the plugin never floods the API or a
 * CDN with parallel calls.  The queue is process-local; the low default
 * interval is intentional and can be overridden by the caller's config.
 */

/** @param {number} ms @param {AbortSignal=} signal */
export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = setTimeout(
      () => {
        signal?.removeEventListener('abort', onAbort)
        resolve()
      },
      Math.max(0, ms),
    )
    function onAbort() {
      clearTimeout(timer)
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export class PoliteQueue {
  /** @param {{minIntervalMs?: number, beforeStart?: () => void}} [options] */
  constructor({ minIntervalMs = 1500, beforeStart } = {}) {
    this.minIntervalMs = Math.max(0, Number(minIntervalMs) || 0)
    this.beforeStart = beforeStart
    this.tail = Promise.resolve()
    this.lastFinishedAt = 0
  }

  /**
   * Run a task once the previous task has finished and the interval elapsed.
   *
   * @template T
   * @param {() => Promise<T>} task
   * @param {AbortSignal=} signal
   * @returns {Promise<T>}
   */
  run(task, signal) {
    return this.enqueue(task, signal)
  }

  /**
   * Reserve one network slot without making a request. This lets an external
   * tool such as FFmpeg's HTTP reader participate in the same spacing.
   *
   * @param {AbortSignal=} signal
   */
  async gate(signal) {
    await this.run(async () => {}, signal)
  }

  /**
   * @template T
   * @param {() => Promise<T>} task
   * @param {AbortSignal=} signal
   * @returns {Promise<T>}
   */
  enqueue(task, signal) {
    const start = Date.now()
    const previous = this.tail
    let release
    this.tail = new Promise((resolve) => {
      release = resolve
    })
    return (async () => {
      await previous
      try {
        this.beforeStart?.()
        const waitMs = this.lastFinishedAt + this.minIntervalMs - Date.now()
        if (waitMs > 0) await sleep(waitMs, signal)
        signal?.throwIfAborted?.()
        elapsed('queue', start)
        try {
          return await task()
        } finally {
          this.lastFinishedAt = Date.now()
        }
      } finally {
        release()
      }
    })()
  }
}
