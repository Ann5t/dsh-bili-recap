import { copyFile, mkdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { atomicWriteFile, readJson, writeJson } from './work-store.js'

const exportsByKey = {
  md: 'summary.md',
  html: 'summary.html',
  ...Object.fromEntries(['L1', 'L2', 'L3', 'L4', 'L5'].map((k) => [k, join('levels', k, 'summary.md')])),
}

async function backup(dir, name) {
  const source = join(dir, name)
  try {
    await stat(source)
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
  const target = join(dir, 'previous', name)
  await mkdir(dirname(target), { recursive: true })
  await copyFile(source, target)
  return true
}

// book.json is replaced last. A different revision means the process stopped
// mid-write. Rename the saved files back without allocating space for copies.
export async function recoverPublication({ dir }, changed) {
  const path = join(dir, '.publishing.json')
  const pending = await readJson(path)
  if (!pending) return
  const book = await readJson(join(dir, 'book.json'))
  if (book?.revision !== pending.revision) {
    for (const [key, name] of Object.entries(exportsByKey)) {
      const existed = pending.files[key]
      const target = join(dir, name)
      if (changed && !changed.has(target)) continue
      if (existed === false) await rm(target, { force: true })
      if (existed === true) {
        try {
          await rename(join(dir, 'previous', name), target)
        } catch (error) {
          // An interrupted rollback may have restored this file already.
          if (error.code !== 'ENOENT') throw error
          await stat(target)
        }
      }
    }
  }
  await rm(path, { force: true })
}

export async function commitPublication(p, book, selected, writeExports) {
  const files = {}
  await backup(p.dir, 'book.json')
  for (const key of ['md', 'html', ...Object.keys(selected)])
    files[key] = await backup(p.dir, exportsByKey[key])
  const path = join(p.dir, '.publishing.json')
  await writeJson(path, { revision: book.revision, files })
  const changed = new Set()
  try {
    await writeExports(async (target, data) => {
      await atomicWriteFile(target, data)
      changed.add(target)
    })
    await writeJson(join(p.dir, 'book.json'), book)
  } catch (error) {
    await recoverPublication(p, changed)
    throw error
  }
  await rm(path, { force: true }).catch(() => {})
}
