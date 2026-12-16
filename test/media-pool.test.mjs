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

test('batch requests reuse a local rendition until release but never cross video versions or requested heights', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'recap-render-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  let n = 0
  const pool = new MediaPool(
    {
      getPlayInfo: async () => ({ videoUrl: 'url' + ++n, videoBandwidth: 12000, videoHeight: 480 }),
      downloadToFile: async (url, dest) => {
        await writeFile(dest, url)
        return { bytes: url.length }
      },
    },
    dir,
  )
  const meta = { bvid: 'one', cid: 1, duration: 180 }
  const first = await pool.rendition('one', meta, 480)
  await pool.use('one', 180, first, undefined, async () => {})
  assert.equal((await pool.rendition('one', meta, 480)).videoUrl, 'url1')
  assert.equal((await pool.rendition('one', meta, 720)).videoUrl, 'url2')
  assert.equal((await pool.rendition('two', { ...meta, cid: 2 }, 480)).videoUrl, 'url3')
  await pool.release('one')
  assert.equal((await pool.rendition('one', meta, 480)).videoUrl, 'url4')
})
