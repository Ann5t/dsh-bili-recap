import { measure } from './timing.js'
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
const maxBytes = 128 * 1024 * 1024
// One bounded local copy per version and rendition. Never persist signed URLs.
export class MediaPool {
  entries = new Map()
  constructor(client, dir) {
    this.client = client
    this.dir = dir
  }
  async rendition(id, meta, height, signal) {
    signal?.throwIfAborted()
    for (const entry of this.entries.values()) {
      if (
        entry.id === id &&
        !entry.retire &&
        entry.cached?.requested === height &&
        entry.cached.cid === meta.cid
      )
        return entry.cached
    }
    const play = await this.client.getPlayInfo(meta.bvid, meta.cid, signal, height, meta.duration)
    return { ...play, requested: height, cid: meta.cid }
  }
  async release(id) {
    await Promise.all([...this.entries.values()].filter((e) => e.id === id).map((e) => this.drop(e)))
  }
  async drop(e) {
    if (this.entries.get(e.key) !== e) return
    clearTimeout(e.timer)
    if (e.active) {
      e.retire = true
      return
    }
    this.entries.delete(e.key)
    if (e.dir) await rm(e.dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  }
  async download(e, url, signal) {
    await mkdir(this.dir, { recursive: true })
    e.dir = await mkdtemp(join(this.dir, 'recap-track-'))
    const path = join(e.dir, 'video.mp4')
    const { bytes, total } = await this.client.downloadToFile(url, path, { signal, maxBytes })
    if (!bytes || bytes !== (await stat(path)).size || (total > 0 && bytes !== total))
      throw Error('Incomplete track')
    return path
  }
  async use(id, duration, play, signal, consume) {
    const remote = async () => {
      await this.client.queue?.gate(signal)
      return measure('visual', () => consume(play.videoUrl))
    }
    if (
      !this.dir ||
      !this.client.downloadToFile ||
      !(play.videoBandwidth > 0 && duration > 0) ||
      (duration * play.videoBandwidth) / 8 > maxBytes ||
      duration > 1800
    )
      return remote()
    const key = JSON.stringify([id, play.videoWidth, play.videoHeight, play.videoCodecs, play.videoBandwidth])
    let e = this.entries.get(key)
    if (!e) {
      if (this.entries.size >= 12) return remote()
      e = { key, id, active: 0 }
      this.entries.set(key, e)
      e.ready = this.download(e, play.videoUrl, signal)
    }
    clearTimeout(e.timer)
    e.active++
    try {
      let path
      try {
        path = await e.ready
        e.cached = play
      } catch (err) {
        e.retire = true
        signal?.throwIfAborted()
        if ([403, 412, 429].includes(err.status)) throw err
        return await remote()
      }
      signal?.throwIfAborted()
      try {
        return await measure('visual', () => consume(path))
      } catch {
        signal?.throwIfAborted()
        e.retire = true
        return await remote()
      }
    } finally {
      if (--e.active === 0) {
        if (e.retire) await this.drop(e)
        else e.timer = setTimeout(() => this.drop(e), 300000).unref()
      }
    }
  }
}
