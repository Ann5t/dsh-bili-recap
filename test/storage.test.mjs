import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { WorkStore, writeJson } from '../src/work-store.js'
import { history, clearExploration, progress } from '../src/library.js'

test('visual delivery permits cleanup, draft blocks it and cited frames survive', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'recap-storage-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const store = new WorkStore({ dataDir: dir }),
    id = 'BV1JHJD6fEU8-p1__23-60000',
    p = await store.ensure(id)
  await store.writeMeta(id, { title: 'Demo' })
  const frames = ['001', '002'].map((n) => ({ id: 'frame-' + n, file: 'images/frame-' + n + '.jpg' }))
  for (const f of frames) await writeFile(join(p.dir, f.file), 'jpeg')
  await store.writeFrames(id, frames)
  await writeJson(join(p.dir, 'book.json'), {
    visualOnly: true,
    images: [frames[0].file],
    levels: { L2: 'demo' },
  })
  await progress(p, '视觉版已交付 · 语音未核验')
  await writeJson(join(p.dir, 'draft.json'), {})
  assert.equal(await clearExploration(store, id), 0)
  await rm(join(p.dir, 'draft.json'))
  assert.equal((await history(store))[0].canClean, true)
  assert.equal(await clearExploration(store, id), 1)
  assert.equal(await readFile(join(p.dir, frames[0].file), 'utf8'), 'jpeg')
})
