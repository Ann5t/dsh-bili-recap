import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BiliClient } from '../src/bilibili.js'
import { WorkStore, readJson, workIdFor, writeJson } from '../src/work-store.js'

// Feed already-decoded WAV bytes through the real segment and checkpoint code.
const ffmpegModule = new URL('../src/ffmpeg.js', import.meta.url).href
const hooks = registerHooks({
  load(url, context, next) {
    if (url !== ffmpegModule) return next(url, context)
    return {
      shortCircuit: true,
      format: 'module',
      source: `import { copyFile } from 'node:fs/promises'
        export function runExecutable(_, args) {
          return copyFile(args[args.indexOf('-i') + 1], args.at(-1).replace('%03d', '000'))
        }`,
    }
  },
})
const { RecapEngine } = await import('../src/engine.js')
hooks.deregister()

function wav(seconds = 12) {
  const bytes = Buffer.alloc(44 + seconds * 32000, 1)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(16000, 24)
  bytes.writeUInt32LE(32000, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  return bytes
}

async function setup(t, duration = 12) {
  const dir = await mkdtemp(join(tmpdir(), 'recap-asr-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const video = { bvid: 'BV1JHJD6fEU8', cid: 11, page: 1, duration }
  const id = workIdFor(video)
  const store = new WorkStore({ dataDir: dir, cacheDir: dir })
  const paths = await store.ensure(id)
  const stateFile = join(paths.asr, 'state.json')
  const client = new BiliClient({ fetchImpl: () => assert.fail('unexpected network request') })
  client.resolveVideo = async () => video
  client.getSubtitles = async () => ({ status: 'none' })
  client._getJson = async () => ({
    timelength: duration * 1000,
    durl: [{ url: 'https://a.bilivideo.com/file' }],
  })
  client.downloadToFile = t.mock.fn(async (_, path) => writeFile(path, wav()))
  const transcribe = t.mock.fn(async () => ({ text: '转写内容', audioSeconds: 12 }))
  const engine = new RecapEngine({
    store,
    client,
    ffmpeg: { ensureAvailable: async () => 'mock' },
    getSpeechToText: () => ({ resolve: ({ audio }) => audio, transcribe }),
    asrChunkSeconds: 12,
  })
  return { client, engine, id, paths, stateFile, store, transcribe }
}

for (const failure of ['checkpoint', 'transcript']) {
  test(
    'retry after a failed ' + failure + ' write recovers all paid speech without another charge',
    async (t) => {
      const { client, engine, id, paths, stateFile, store, transcribe } = await setup(t)
      const checkpoint = join(paths.dir, 'checkpoint.json')
      if (failure === 'checkpoint') await mkdir(checkpoint)
      else
        t.mock.method(
          store,
          'writeTranscript',
          async () => {
            throw Object.assign(Error('disk full'), { code: 'ENOSPC' })
          },
          { times: 1 },
        )
      await assert.rejects(
        engine.prepare('url'),
        failure === 'checkpoint' ? { syscall: 'rename' } : { code: 'ENOSPC' },
      )
      if (failure === 'checkpoint') await rmdir(checkpoint)
      assert.equal((await readJson(stateFile))?.chunks[0].text, '转写内容')

      if (failure === 'checkpoint') engine.getSpeechToText = () => undefined
      const result = await engine.prepare('url')
      assert.equal(result.source, 'asr')
      const saved = await store.readTranscript(id)
      assert.equal(saved.segments[0].text, '转写内容')
      assert.equal(saved.asrSeconds, 0)
      assert.equal(transcribe.mock.callCount(), 1)
      assert.equal(client.downloadToFile.mock.callCount(), 1)
      assert.equal(await readJson(stateFile), null)
    },
  )
}

test('a partial ASR failure keeps completed chunks and retries only the unfinished audio', async (t) => {
  const { engine, id, paths, stateFile, store, transcribe } = await setup(t, 24)
  await mkdir(paths.asr)
  await writeFile(join(paths.asr, 'seg-001.wav'), wav())
  await writeJson(stateFile, {
    cid: 11,
    durationMs: 24000,
    chunkSeconds: 12,
    segments: [
      { index: 0, start: 0, end: 12 },
      { index: 1, start: 12, end: 24, file: 'seg-001.wav' },
    ],
    chunks: { 0: { text: '已完成', audioSeconds: 12 } },
  })
  transcribe.mock.mockImplementationOnce(async () => {
    throw Object.assign(Error(), { code: 'quota-exceeded' })
  })
  assert.equal((await engine.prepare('url')).source, 'visual')
  assert.equal((await readJson(stateFile)).chunks[0].text, '已完成')
  assert.equal((await engine.prepare('url')).source, 'asr')
  const saved = await store.readTranscript(id)
  assert.deepEqual(
    saved.segments.map((s) => s.text),
    ['已完成', '转写内容'],
  )
  assert.equal(saved.asrSeconds, 12)
  assert.equal(await readJson(stateFile), null)
})

test('a failed text export after JSON persistence is repaired before staging is cleared', async (t) => {
  const { engine, paths, stateFile, transcribe } = await setup(t)
  await mkdir(paths.transcriptText)
  await assert.rejects(engine.prepare('url'), { syscall: 'rename' })
  assert.equal((await readJson(paths.transcript)).source, 'asr')
  assert.ok(await readJson(stateFile))
  await rmdir(paths.transcriptText)
  assert.equal((await engine.prepare('url')).transcriptReused, true)
  assert.match(await readFile(paths.transcriptText, 'utf8'), /转写内容/)
  assert.equal(transcribe.mock.callCount(), 1)
  assert.equal(await readJson(stateFile), null)
})

test('a cleanup failure leaves the saved transcript usable and a later cache hit finishes cleanup', async (t) => {
  const { engine, store, stateFile, transcribe } = await setup(t)
  t.mock.method(
    store,
    'clearAsrStaging',
    async () => {
      throw Object.assign(Error('busy'), { code: 'EBUSY' })
    },
    { times: 1 },
  )
  const prepared = await engine.prepare('url')
  assert.equal(prepared.source, 'asr')
  assert.match(prepared.warnings.join(' '), /清理/)
  assert.ok(await readJson(stateFile))
  assert.equal((await engine.prepare('url')).transcriptReused, true)
  assert.equal(await readJson(stateFile), null)
  assert.equal(transcribe.mock.callCount(), 1)
})

test('short rounding differences and silent audio still yield a complete unbilled visual result', async (t) => {
  const { client, engine, id, store, stateFile, transcribe } = await setup(t, 13)
  client.downloadToFile = async (_, path) => writeFile(path, wav().fill(0, 44))
  const prepared = await engine.prepare('url')
  assert.equal(prepared.source, 'visual')
  assert.equal(prepared.audioFailure, undefined)
  const saved = await store.readTranscript(id)
  assert.equal(saved.complete, true)
  assert.equal(saved.reason, '全程静音')
  assert.equal(transcribe.mock.callCount(), 0)
  assert.equal(await readJson(stateFile), null)
})

test('playback restrictions stop preparation before download or visual fallback', async (t) => {
  const { client, engine, store, id } = await setup(t)
  const part = { url: 'https://a.bilivideo.com/part' }
  for (const fields of [{ is_preview: 1 }, { timelength: 3000 }, { durl: [part, part] }]) {
    client._getJson = async () => ({ durl: [part], ...fields })
    await assert.rejects(engine.prepare('url'), /试看|时长|分段/)
    assert.equal(await store.readTranscript(id), null)
  }
  assert.equal(client.downloadToFile.mock.callCount(), 0)
})

test('actual decoded duration stops a truncated download before any ASR or transcript write', async (t) => {
  const { engine, id, stateFile, store, transcribe } = await setup(t, 300)
  await assert.rejects(engine.prepare('url'), /时长/)
  assert.equal(transcribe.mock.callCount(), 0)
  assert.equal(await readJson(stateFile), null)
  assert.equal(await store.readTranscript(id), null)
})

test('a stale checkpoint with a short decoded timeline cannot become a full transcript', async (t) => {
  const { engine, id, paths, stateFile, store, transcribe } = await setup(t, 300)
  await mkdir(paths.asr)
  await writeJson(stateFile, {
    cid: 11,
    durationMs: 300000,
    chunkSeconds: 12,
    segments: [{ index: 0, start: 0, end: 12 }],
    chunks: { 0: { text: '只有片头', audioSeconds: 12 } },
  })
  await assert.rejects(engine.prepare('url'), /时长/)
  assert.equal(transcribe.mock.callCount(), 0)
  assert.equal(await readJson(stateFile), null)
  assert.equal(await store.readTranscript(id), null)
})

test('only known short ASR timelines are refreshed, preserving silence gaps and legacy transcripts', async (t) => {
  const { engine, id, store, client } = await setup(t, 300)
  const segments = [{ start: 0, end: 12, text: '片头' }]
  const transcript = { cid: 11, source: 'asr', complete: true, segments }
  client.getSubtitles = async () => ({ status: 'ok', segments })
  for (const gaps of [undefined, [{ start: 12, end: 300 }]]) {
    await store.writeTranscript(id, { ...transcript, gaps })
    assert.equal((await engine.prepare('url')).transcriptReused, true)
  }
  await store.writeTranscript(id, { ...transcript, gaps: [] })
  assert.equal((await engine.prepare('url')).source, 'subtitle')
})
