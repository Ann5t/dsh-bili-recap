import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MediaPool } from '../src/media-pool.js'
test('same track supports simultaneous scans and captures, separate source and quality stay distinct', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'recap-media-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  let downloads = 0
  const pool = new MediaPool(
    {
      downloadToFile: async (url, target) => {
        downloads++
        await writeFile(target, url)
        return { bytes: url.length, total: url.length }
      },
    },
    dir,
  )
  const use = (id, height, url) =>
    pool.use(id, 180, { videoHeight: height, videoBandwidth: 120000, videoUrl: url }, undefined, (path) =>
      readFile(path, 'utf8'),
    )
  assert.deepEqual(await Promise.all([use('first', 480, 'a'), use('first', 480, 'a')]), ['a', 'a'])
  assert.equal(await use('first', 480, 'rotated-signature'), 'a')
  assert.equal(await use('first', 720, 'b'), 'b')
  assert.equal(await use('other', 480, 'c'), 'c')
  assert.equal(downloads, 3)
  await pool.release('first')
  await pool.release('other')
  assert.deepEqual(await readdir(dir), [])
})
