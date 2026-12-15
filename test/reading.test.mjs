import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile, cp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkStore, workIdFor, baseId } from '../src/work-store.js'
import { RecapEngine } from '../src/engine.js'
import { cached, history } from '../src/library.js'
import { meter, choose } from '../src/session.js'

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'recap-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const video = {
    cid: 11,
    bvid: 'BV1JHJD6fEU8',
    page: 1,
    duration: 297,
    title: '演示',
    watchUrl: 'https://www.bilibili.com/video/BV1JHJD6fEU8',
  }
  const store = new WorkStore({ dataDir: dir, cacheDir: dir })
  const client = {
    resolveVideo: async () => video,
    getSubtitles: async () => ({ status: 'ok', segments: [{ start: 0, end: 10, text: '内容' }] }),
  }
  const engine = new RecapEngine({ client, store })
  return { engine, client, store, video, id: workIdFor(video) }
}
const body = '这是一份足够长的图文精读笔记，列出了关键步骤以及对应的演示结果。'
const analysis = {
  mode: 'all',
  L1: '简介',
  L2: '概括',
  chapters: [{ at: 1, title: '起点', brief: '示例', evidence: ['line:1'] }],
}
test('unread pages and false evidence stay draft, five-level result is reusable', async (t) => {
  const { engine, store, video, id } = await setup(t)
  await engine.prepare('url')
  assert.ok((await engine.saveSummary(id, body, { analysis })).draft)
  await engine.readTranscript(id)
  for (const text of [' ![图](images/frame-404.jpg)', ' [越界](https://example.org/?t=299)']) {
    assert.ok((await engine.saveSummary(id, body + text, { analysis })).draft)
  }
  const saved = await engine.saveSummary(id, body, { analysis })
  assert.equal(saved.levels.length, 5)
  assert.match(await readFile(saved.htmlPath, 'utf8'), /原始材料/)
  assert.ok(await cached(store, video, 'all'))
  video.cid++
  assert.equal(await cached(store, video, 'all'), undefined)
  assert.notEqual((await engine.prepare('url')).workId, id)
  assert.equal((await history(store)).length, 2)
})
test('missing audio proceeds to visual and requires evidence', async (t) => {
  const { engine, client, id } = await setup(t)
  client.getSubtitles = async () => ({})
  client.getPlayInfo = async () => ({ videoUrl: 'a' })
  engine.ffmpeg = { ensureAvailable: async () => '' }
  engine.getSpeechToText = () => ({ resolve() {}, transcribe() {} })
  const result = await engine.prepare('url')
  assert.equal(result.source, 'visual')
  assert.match(result.nextStep, /采样/)
  assert.ok((await engine.saveSummary(id, body, { analysis: { mode: 'L4' } })).draft)
})
test('frame cache separates crop and height and blocks replacement', async (t) => {
  const { engine, client, video, id } = await setup(t)
  await engine.prepare('url')
  client.getPlayInfo = async () => ({ videoUrl: 'video' })
  engine.ffmpeg = { ensureAvailable: async () => '' }
  engine._captureOneFrame = async ({ output }) => writeFile(output, 'test')
  const frames = [
    { at: 1, height: 480 },
    { at: 1, height: 720 },
    { at: 1, height: 720, crop: [0, 0, 0.5, 0.5] },
  ]
  assert.equal((await engine.captureFrames(id, frames)).frames.length, 3)
  assert.ok((await engine.captureFrames(id, frames)).frames.every((f) => f.reused))
  video.cid++
  await assert.rejects(engine.captureFrames(id, [{ at: 4 }]), /片源/)
})
test('migration retains original and distinguishes historical L4', async (t) => {
  const { engine, store, video, id } = await setup(t)
  const old = baseId(video)
  await store.writeMeta(old, video)
  await store.writeTranscript(old, { cid: 11, segments: [{ start: 1, text: '旧内容' }] })
  await writeFile(store.pathsFor(old).summaryMd, '旧文档')
  assert.ok((await engine.prepare('url')).transcriptReused)
  assert.equal(await readFile(join(store.dirFor(id), 'levels/L4/legacy.md'), 'utf8'), '旧文档')
  assert.equal(await readFile(store.pathsFor(old).summaryMd, 'utf8'), '旧文档')
  assert.equal(await cached(store, video, 'L4'), undefined)
})
test('timed default, explicit selection and cancellation', async () => {
  assert.equal(await choose({ ask: async () => ({ answers: [{ selected: ['图文精读'] }] }) }, {}), 'L4')
  const ask = ({ signal }) =>
    new Promise((_, reject) => {
      const id = setTimeout(reject, 500)
      signal.onabort = () => {
        clearTimeout(id)
        reject(Error())
      }
    })
  assert.equal(await choose({ ask }, {}, 5), 'all')
  await assert.rejects(
    choose(
      {
        ask: async () => {
          throw Error('cancel')
        },
      },
      {},
    ),
  )
})
test('no double counting cached, reasoning or visual inputs', () => {
  const s = meter(
    [
      {
        type: 'assistant/message',
        data: {
          source: { model: 'deepseek-flash' },
          usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 20, reasoningTokens: 15 },
        },
      },
    ],
    Date.now(),
    60,
  )
  assert.equal(s.tokens, 170)
  assert.match(s.price, /¥/)
  assert.equal(meter([], Date.now(), 0).tokens, undefined)
})

test('long transcript resumes after interrupt and partial levels merge', async (t) => {
  const { engine, client, id, store, video } = await setup(t)
  video.duration = 7200
  const version = workIdFor(video)
  assert.notEqual(version, id)
  client.getSubtitles = async () => ({
    status: 'ok',
    segments: Array.from({ length: 120 }, (_, i) => ({
      start: i * 60,
      end: i * 60 + 60,
      text: '长视频' + i,
    })),
  })
  await engine.prepare('url')
  const { nextOffset } = await engine.readTranscript(version)
  assert.equal(nextOffset, 80)
  assert.equal((await engine.prepare('url')).coverageCount, 80)
  await engine.readTranscript(version, { offset: nextOffset })
  for (const mode of ['L2', 'L1']) {
    await engine.saveSummary(version, body, { analysis: { ...analysis, mode } })
    assert.ok(await cached(store, video, mode))
  }
  assert.equal(await cached(store, video, 'all'), undefined)
  assert.ok(await cached(store, video, 'L2'))
})
test('service error stays retryable and cannot be published as complete', async (t) => {
  const { engine, client, id } = await setup(t)
  client.getSubtitles = async () => ({})
  const prepared = await engine.prepare('url')
  assert.equal(prepared.source, 'visual')
  assert.equal((await engine.prepare('url')).transcriptReused, false)
  const draft = await engine.saveSummary(id, body, { analysis: { mode: 'L2' } })
  assert.ok(draft.issues.some((x) => x.includes('故障') || x.includes('失败')))
})
test('session accounting merges parent and worker once on card delivery', async (t) => {
  const { engine, store, video, id } = await setup(t)
  const { sessionTools, account, begin, prepared, finish } = await import('../src/session.js')
  const event = (n, text = '') => ({
    type: 'assistant/message',
    data: {
      turn: 1,
      message: { content: [{ type: 'text', text }], source: { model: 'deepseek-flash' } },
      usage: { inputTokens: n, cacheReadTokens: 0, outputTokens: 10 },
    },
  })
  const session = { seq: 1, snapshotEvents: () => [event(20)] }
  const worker = { agent: { session: { seq: 1, snapshotEvents: () => [event(30)] } } }
  const [plan] = sessionTools({ tools: { register: (t) => t } }, engine, store)
  await plan.execute({ url: video.watchUrl, mode: 'all' }, { agent: { session } })
  begin(worker)
  prepared(worker, await engine.prepare('url'))
  await engine.readTranscript(id)
  await finish(worker, store, id)
  await engine.saveSummary(id, body, { analysis })
  await account(store, engine, worker.agent.session, event(40, id))
  await account(store, engine, session, event(50, id))
  await account(store, engine, session, event(60, id))
  const { stats } = JSON.parse(await readFile(join(store.dirFor(id), 'book.json'), 'utf8'))
  assert.ok(stats.combined)
  assert.equal(stats.tokens, 180)
})
