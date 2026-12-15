import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile, cp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkStore, workIdFor, baseId } from '../src/work-store.js'
import { RecapEngine } from '../src/engine.js'
import { cached, history } from '../src/library.js'
import { meter, confirmCost, estimate } from '../src/session.js'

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
  assert.match((await cached(store, video, 'all')).chatMarkdown, /L2 cached/)
  const article = await readFile(saved.htmlPath, 'utf8')
  assert.doesNotMatch(article, /data-key=|子代理小计|分析用量/)
  assert.match(article, /原始材料/)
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
test('cost gate only above one yuan, never approves cancellation', async () => {
  let calls = 0
  const service = {
    ask: async () => {
      calls++
      return { answers: [{ selected: ['继续分析'] }] }
    },
  }
  await confirmCost(service, {}, 1)
  assert.equal(calls, 0)
  await confirmCost(service, {}, 1.01)
  assert.equal(calls, 1)
  await assert.rejects(confirmCost(null, {}, 2))
  await assert.rejects(confirmCost({ ask: async () => ({ answers: [] }) }, {}, 2))
  assert.ok(estimate({ duration: 297 }) < 1)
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
  await account(store, engine, worker.agent.session, { type: 'turn/end' })
  await account(store, engine, session, event(50, id))
  await account(store, engine, session, event(60))
  await account(store, engine, session, { type: 'turn/end' })
  await account(store, engine, session, event(80, id))
  const { stats } = JSON.parse(await readFile(join(store.dirFor(id), 'book.json'), 'utf8'))
  assert.ok(stats.combined)
  assert.equal(stats.tokens, 250)
})

test('structured save generates illustrated overview, chapter and detailed Markdown; repair one evidence reference', async (t) => {
  const { store, engine, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const p = store.pathsFor(id)
  await writeFile(join(p.images, 'frame-001.jpg'), 'image')
  await store.writeFrames(id, [{ file: 'images/frame-001.jpg', id: 'frame-001', at: 3, atLabel: '00:03' }])
  const a = {
    mode: 'all',
    structured: true,
    L1: '核心演示',
    L2: '先找具体实验。再核对原文。',
    focusAt: 3,
    chapters: [
      {
        at: 0,
        title: '关键步骤',
        brief: '阅读层级',
        detail: '拖动滑块可以展开阅读。',
        evidence: ['frame:999'],
      },
    ],
  }
  const draft = await engine.saveSummary(id, '', { analysis: a })
  assert.ok(draft.draft)
  const result = await engine.saveSummary(id, '', {
    analysis: { mode: 'all', incremental: true, chapters: [{ at: 0, evidence: ['frame:1'] }] },
  })
  assert.equal(result.levels.length, 5)
  const page = await readFile(p.summaryHtml, 'utf8')
  assert.ok(page.indexOf("先找具体实验。") >= 0 && page.indexOf("先找具体实验。") < page.indexOf('id="more"'))
  assert.match(page, /从 00:03 看原片/)
  assert.match(page, /<article id="L2"[^>]*>[\s\S]*?<img src="data:image\/jpeg/)
  assert.match(page, /<details data-index="0">[\s\S]*?<img src="data:image\/jpeg/)
  assert.match(await readFile(p.summaryMd, 'utf8'), /拖动滑块.*\n\n!\[00:03/)
  const patch = { mode: 'all', incremental: true, chapters: [{ at: 0, detail: '修正说明' }] }
  await engine.saveSummary(id, '', { analysis: patch })
  assert.match(await readFile(p.summaryMd, 'utf8'), /修正说明.*\n\n!\[00:03/)
})
test('worker ledger counts skill and prepare without counting the previous turn', async (t) => {
  const { engine, store, id } = await setup(t)
  const { begin, prepared, finish } = await import('../src/session.js')
  const msg = (turn, n) => ({
    type: 'assistant/message',
    data: { turn, usage: { inputTokens: n, outputTokens: 1, cacheReadTokens: 0 } },
  })
  const log = [msg(1, 1000), { type: 'turn/start', time: Date.now() }, msg(2, 12), msg(2, 18)]
  const exec = { agent: { session: { seq: 4, eventAt: (i) => log[i], snapshotEvents: (i) => log.slice(i) } } }
  begin(exec)
  prepared(exec, await engine.prepare('url'))
  log.push(msg(2, 30))
  await finish(exec, store, id)
  const cp = JSON.parse(await readFile(join(store.dirFor(id), 'checkpoint.json'), 'utf8'))
  assert.equal(cp.stats.tokens, 63)
})

test('a structured recap needs a standalone lead and accepts a targeted repair', async (t) => {
  const { engine, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const a = { ...analysis, structured: true, L2: '', focusAt: 297,
    chapters: [{ ...analysis.chapters[0], detail: body }] }
  const draft = await engine.saveSummary(id, '', { analysis: a })
  assert.ok(draft.issues.some(x => x.includes('L2')))
  assert.ok(draft.issues.some(x => x.includes('focusAt')))
  const saved = await engine.saveSummary(id, '', { analysis: {
    mode: 'all', incremental: true, L2: '看懂例子。\n\n<iframe>核对限制。', focusAt: 0 } })
  const page = await readFile(saved.htmlPath, 'utf8')
  assert.match(page, /看懂例子。<\/p><p>&lt;iframe&gt;核对限制。/)
  assert.match(page, /从 00:00 看原片/)
  assert.match(page, /<details id="more"><summary>继续看完整图文 · 1 章/)
})
