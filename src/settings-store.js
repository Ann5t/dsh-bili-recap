import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { readJson, writeJson } from './work-store.js'

/**
 * Non-secret plugin settings. Bilibili credentials deliberately never live
 * here; they go through the DSH credentials service.
 */
export class SettingsStore {
  /** @param {{dataDir: string}} options */
  constructor({ dataDir }) {
    this.file = join(dataDir, 'settings.json')
  }

  async read() {
    const value = await readJson(this.file, {})
    const ffmpegPath = typeof value?.ffmpegPath === 'string' ? value.ffmpegPath.trim() : ''
    return { ffmpegPath }
  }

  async getFfmpegPath() {
    return (await this.read()).ffmpegPath
  }

  /** @param {unknown} value */
  async setFfmpegPath(value) {
    const ffmpegPath = typeof value === 'string' ? value.trim() : ''
    await mkdir(dirname(this.file), { recursive: true })
    await writeJson(this.file, { ffmpegPath, updatedAt: new Date().toISOString() })
    return ffmpegPath
  }
}
