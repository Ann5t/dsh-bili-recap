import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkStore, workIdFor, baseId } from '../src/work-store.js'
import { RecapEngine } from '../src/engine.js'
import { cached, history } from '../src/library.js'
import { sessionTools, meter, requiresConfirmation, estimate } from '../src/session.js'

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
test('history distinguishes parts and recordings without changing the source title', async (t) => {
  const { store, video } = await setup(t)
  const add = async (page, pageTitle, cid, createdAt) => {
    const meta = { ...video, page, pageCount: 2, pageTitle, cid, createdAt, fetchedAt: createdAt }
    meta.workId = workIdFor(meta)
    await store.ensure(meta.workId)
    await store.writeMeta(meta.workId, meta)
    return meta.workId
  }
  const first = await add(1, '选择镜头', 11, '2026-12-16T12:00:00Z')
  const second = await add(2, '测光和曝光', 12, '2026-12-17T12:00:00Z')
  const revision = await add(2, '测光和曝光', 13, '2026-12-19T12:00:00Z')
  const items = await history(store)
  assert.deepEqual(
    items.map((item) => item.id),
    [revision, second, first],
  )
  assert.match(items[2].title, /P1 选择镜头/)
  assert.equal(items[2].version, undefined)
  for (const item of items.slice(0, 2)) {
    assert.match(item.title, /P2 测光和曝光/)
    assert.match(item.version, /收录/)
  }
  assert.notEqual(items[0].version, items[1].version)
  assert.equal((await store.readMeta(second)).title, video.title)
  await add(2, '测光和曝光', 14, '2026-12-19T12:00:00Z')
  const [, list] = sessionTools({ tools: { register: (tool) => tool } }, {}, store)
  const rows = (await list.execute({}, { agent: {} })).items.filter((r) => r.title.includes('测光和曝光'))
  assert.equal(rows.length, 3)
  assert.equal(new Set(rows.map((r) => r.version)).size, 3)
})

test('republishing keeps the pre-upgrade chapter times available to library and reader', async (t) => {
  const { engine, id, store } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const write = async (times) => {
    const chapters = times.map((at) => ({ ...analysis.chapters[0], at, detail: body }))
    const result = await engine.saveSummary(id, '', { analysis: { ...analysis, structured: true, chapters } })
    assert.ok(result.chatMarkdown)
    return result
  }
  await write([2, 34, 50, 68, 71])
  await write([8, 31, 46, 59, 63, 71])
  const saved = await write([1, 35, 57, 65, 70])
  const [item] = await history(store, { forReader: true })
  assert.deepEqual(item.legacyStarts, [2, 34, 50, 68, 71])
  assert.deepEqual(
    item.chapters.map((c) => c.at),
    [1, 35, 57, 65, 70],
  )
  assert.equal((await history(store))[0].legacyStarts, undefined)
  assert.ok((await readFile(saved.htmlPath, 'utf8')).includes('[2,34,50,68,71]'))
})

test('a renamed part refreshes history and escaped reader headings on a cache hit', async (t) => {
  const { store, engine, video } = await setup(t)
  Object.assign(video, { page: 2, pageCount: 3, pageTitle: '旧标题', watchUrl: video.watchUrl + '?p=2' })
  const id = workIdFor(video)
  await engine.prepare('url')
  await engine.readTranscript(id)
  await engine.saveSummary(id, body, { analysis })
  video.pageTitle = '光圈 <快门> & ISO'
  const hit = await cached(store, video, 'all')
  assert.match(hit.chatMarkdown, /L2 cached/)
  const [row] = await history(store)
  assert.equal(row.title, '演示 · P2 光圈 <快门> & ISO')
  assert.equal(row.id, id)
  assert.equal(row.watchUrl, video.watchUrl)
  const html = await readFile(store.pathsFor(id).summaryHtml, 'utf8')
  assert.ok(html.includes('<h1>演示 · P2 光圈 &lt;快门&gt; &amp; ISO</h1>'))
  assert.ok(html.includes('?p=2'))
  assert.doesNotMatch(html, /旧标题|<快门>/)
})

test('planning restores missing exports from the saved book without overwriting notes', async (t) => {
  const { engine, store, video, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  await engine.saveSummary(id, body, { analysis })
  const p = store.pathsFor(id)
  const level = join(p.dir, 'levels', 'L4', 'summary.md')
  const original = await readFile(p.summaryMd, 'utf8')
  const originalLevel = await readFile(level, 'utf8')
  await writeFile(p.summaryMd, 'my edits')
  await rm(p.summaryHtml)
  await rm(join(p.dir, 'levels', 'L4'), { recursive: true })
  const [plan] = sessionTools({ tools: { register: (tool) => tool } }, engine, store)
  const run = () =>
    plan.execute({ url: video.watchUrl }, { agent: { session: { seq: 1, snapshotEvents: () => [] } } })
  assert.match((await run()).chatMarkdown, /L2 cached/)
  assert.ok((await readFile(p.summaryHtml, 'utf8')).includes(body))
  assert.equal(await readFile(p.summaryMd, 'utf8'), 'my edits')
  assert.equal(await readFile(level, 'utf8'), originalLevel)
  await rm(p.summaryMd)
  await writeFile(level, 'chapter notes')
  assert.match((await run()).chatMarkdown, /L2 cached/)
  assert.equal(await readFile(p.summaryMd, 'utf8'), original)
  assert.equal(await readFile(level, 'utf8'), 'chapter notes')
})

test('incomplete books or missing screenshots cannot trigger export recovery', async (t) => {
  const { engine, store, video, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  await engine.saveSummary(id, body, { analysis })
  const p = store.pathsFor(id)
  const path = join(p.dir, 'book.json')
  const book = JSON.parse(await readFile(path, 'utf8'))
  await rm(p.summaryHtml)
  for (const patch of [
    { levels: null },
    { levels: { ...book.levels, L5: ' ' } },
    { images: ['images/frame-404.jpg'] },
  ]) {
    await writeFile(path, JSON.stringify({ ...book, ...patch }))
    assert.equal(await cached(store, video, 'all'), undefined)
    await assert.rejects(readFile(p.summaryHtml), { code: 'ENOENT' })
  }
})

test('a corrected transcript cannot make a previous truncated recap reusable', async (t) => {
  const { store, engine, id, video } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  await engine.saveSummary(id, body, { analysis })
  const transcript = await store.readTranscript(id)
  await store.writeTranscript(id, { ...transcript, source: 'asr', gaps: [] })
  assert.equal(await cached(store, video, 'all'), undefined)
  assert.equal((await engine.prepare('url')).transcriptReused, false)
  assert.equal(await cached(store, video, 'all'), undefined)
  await engine.readTranscript(id)
  await engine.saveSummary(id, '', { analysis: { mode: 'L1', L1: '修正后' } })
  assert.equal(await cached(store, video, 'all'), undefined)
  assert.ok(await cached(store, video, 'L1'))
})

test('reuse repairs a missing transcript export and only offers reading after publication', async (t) => {
  const { engine, store, client, video, id } = await setup(t)
  const { transcriptPath } = await engine.prepare('url')
  const original = await readFile(transcriptPath, 'utf8')
  assert.equal((await history(store))[0].readable, false)
  client.getSubtitles = () => assert.fail('must not fetch subtitles again')
  for (const empty of [true, false]) {
    if (empty) await writeFile(transcriptPath, '')
    else await rm(transcriptPath)
    assert.ok((await engine.prepare('url')).transcriptReused)
    assert.equal(await readFile(transcriptPath, 'utf8'), original)
  }
  await engine.readTranscript(id)
  await rm(transcriptPath)
  await engine.saveSummary(id, body, { analysis })
  assert.equal((await history(store))[0].readable, true)
  assert.equal(await readFile(transcriptPath, 'utf8'), original)
  await rm(transcriptPath)
  assert.ok(await cached(store, video, 'all'))
  assert.equal(await readFile(transcriptPath, 'utf8'), original)
  await writeFile(transcriptPath, 'edited')
  await engine.prepare('url')
  assert.equal(await readFile(transcriptPath, 'utf8'), 'edited')
  assert.equal((await history(store))[0].readable, true)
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
test('cost gate only above one yuan', () => {
  assert.equal(requiresConfirmation(1), false)
  assert.equal(requiresConfirmation(1.01), true)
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
  const worker = { agent: { session: { id: 'worker-reopened', seq: 1, snapshotEvents: () => [event(30)] } } }
  const [plan] = sessionTools({ tools: { register: (t) => t } }, engine, store)
  await plan.execute({ url: video.watchUrl, mode: 'all' }, { agent: { session } })
  begin(worker)
  prepared(worker, await engine.prepare('url'))
  await engine.readTranscript(id)
  await engine.saveSummary(id, body, { analysis, ...(await finish(worker, store, id)) })
  await account(store, engine, worker.agent.session, event(40, id))
  await account(store, engine, worker.agent.session, { type: 'turn/end' })
  await account(store, engine, session, event(50, id))
  await account(store, engine, session, event(60))
  await account(store, engine, session, { type: 'turn/end' })
  await account(store, engine, session, event(80, id))
  const { stats } = JSON.parse(await readFile(join(store.dirFor(id), 'book.json'), 'utf8'))
  assert.ok(stats.combined)
  assert.equal(stats.tokens, 250)
  worker.agent.session = { id: 'worker-reopened' }
  await account(store, engine, worker.agent.session, event(90))
  await account(store, engine, worker.agent.session, { type: 'turn/end' })
  await account(store, engine, worker.agent.session, { type: 'turn/end' })
  const updated = JSON.parse(await readFile(join(store.dirFor(id), 'book.json'), 'utf8')).stats
  assert.equal(updated.tokens, 350)
  await account(store, engine, worker.agent.session, {
    type: 'user/message',
    data: { source: { kind: 'user' } },
  })
  await account(store, engine, worker.agent.session, event(40, id))
  await account(store, engine, worker.agent.session, { type: 'turn/end' })
  assert.equal(JSON.parse(await readFile(join(store.dirFor(id), 'book.json'), 'utf8')).stats.tokens, 350)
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
  assert.ok(page.indexOf('先找具体实验。') >= 0 && page.indexOf('先找具体实验。') < page.indexOf('id="more"'))
  assert.match(page, /从 00:03 看原片/)
  assert.match(page, /<article id="L2"[^>]*>[\s\S]*?<img src="data:image\/jpeg/)
  const firstChapter = page.match(/<section data-index="0"[^>]*>([\s\S]*?)<\/section>/)[1]
  assert.match(firstChapter, /<figure>[\s\S]*?<img src="data:image\/jpeg/)
  assert.ok(firstChapter.indexOf('<figure>') < firstChapter.indexOf('<details'))
  assert.match(firstChapter, /<details data-index="0">[\s\S]*?展开讲解[\s\S]*?拖动滑块/)
  assert.match(firstChapter, /p=1&amp;t=3" target="_blank"/)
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
  await engine.readTranscript(id)
  await engine.saveSummary(id, body, { analysis, ...(await finish(exec, store, id)) })
  const book = JSON.parse(await readFile(join(store.dirFor(id), 'book.json'), 'utf8'))
  assert.equal(book.stats.tokens, 63)
})

test('a structured recap needs a standalone lead and accepts a targeted repair', async (t) => {
  const { engine, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const a = {
    ...analysis,
    structured: true,
    L2: '',
    focusAt: 297,
    chapters: [{ ...analysis.chapters[0], detail: body }],
  }
  const draft = await engine.saveSummary(id, '', { analysis: a })
  assert.ok(draft.issues.some((x) => x.includes('L2')))
  assert.ok(draft.issues.some((x) => x.includes('focusAt')))
  const saved = await engine.saveSummary(id, '', {
    analysis: {
      mode: 'all',
      incremental: true,
      L2: '看懂例子。\n\n<iframe>核对限制。',
      focusAt: 0,
    },
  })
  const page = await readFile(saved.htmlPath, 'utf8')
  assert.match(page, /看懂例子。<\/p><p>&lt;iframe&gt;核对限制。/)
  assert.match(page, /从 00:00 看原片/)
  assert.match(page, /<div id="more"><nav>[\s\S]*?章节目录 · 1/)
  assert.match(page, /<option value="0">00:01　起点<\/option>/)
  assert.match(page, /<section data-index="0"[^>]*>[\s\S]*?<span>起点<\/span>/)
})

test('cost quote returns immediately, requires a later real reply and issues one scoped permit', async (t) => {
  const { store, engine, video } = await setup(t)
  let now = Date.parse('2026-12-17T13:55:00+08:00')
  t.mock.method(Date, 'now', () => now)
  video.duration = 4000
  const { sessionTools, authorizePrepare } = await import('../src/session.js')
  const [plan] = sessionTools(
    {
      tools: { register: (x) => x },
      userQuestions: {
        ask: () => {
          throw Object.assign(Error(), { code: 'NO_PROVIDER' })
        },
      },
    },
    engine,
    store,
  )
  const log = [{ type: 'turn/start', time: Date.now() }]
  const session = {
    get seq() {
      return log.length
    },
    eventAt: (i) => log[i],
    snapshotEvents: (i) => log.slice(i),
  }
  const exec = { agent: { session } },
    request = () => plan.execute({ url: video.watchUrl, refresh: true }, exec)
  const say = (text, kind = 'user') =>
    log.push({
      type: 'user/message',
      data: { message: { content: [{ type: 'text', text }], source: { kind } } },
    })
  const answer = () => '继续'
  const q = await request()
  assert.equal(q.needsConfirmation, true)
  await assert.rejects(authorizePrepare(store, video))
  say(answer(q), 'directive')
  const q2 = await request()
  assert.equal(q2.needsConfirmation, true)
  say('取消')
  const q3 = await request()
  assert.equal(q3.needsConfirmation, true)
  now += 600000
  log.push({ type: 'turn/start', time: Date.now() })
  say(answer(q3))
  const peak = await request()
  assert.equal(peak.needsConfirmation, true)
  assert.equal(peak.permit, undefined)
  now += 600000
  log.push({ type: 'turn/start', time: Date.now() })
  say(answer(peak))
  const res = await request()
  assert.ok(res.permit)
  await assert.rejects(authorizePrepare(store, { ...video, cid: 999 }, res.permit))
  await authorizePrepare(store, video, res.permit)
  await assert.rejects(authorizePrepare(store, video, res.permit))
  assert.equal((await request()).needsConfirmation, true)
})
test('story renders without artificial chapters and each item has evidence', async (t) => {
  const { engine, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const a = { structured: true, mode: 'all', story: body, L1: '摘要', L2: '示例' }
  const bad = await engine.saveSummary(id, '', { analysis: a })
  assert.ok(bad.issues.some((x) => x.includes('具体字幕')))
  const ok = await engine.saveSummary(id, '', { analysis: { ...a, evidence: ['line:1'] } })
  assert.ok(ok.htmlPath)
  const unsupported = await engine.saveSummary(id, '', {
    analysis: { ...a, evidence: ['line:1'], story: '尾声只在两种近景之间切换。' },
  })
  assert.ok(unsupported.issues.some((x) => x.includes('区间断言')))
})
test('tile difference finds a tiny edit but ignores a vertical cursor', async () => {
  const { change } = await import('../src/changes.js')
  const frame = Buffer.alloc(640 * 360),
    edit = Buffer.from(frame)
  assert.equal(change(frame, edit), undefined)
  for (let i = 0; i < 20; i++) edit.fill(255, 12800 + 640 * i, 12802 + 640 * i)
  assert.equal(change(frame, edit), undefined)
  edit.fill(0)
  edit.fill(255, 12800, 12808)
  assert.equal(change(frame, edit).local, true)
})

test('a bad seek preserves other images and reports the missing instant', async (t) => {
  const { engine, client, id } = await setup(t)
  await engine.prepare('url')
  client.getPlayInfo = async () => ({ videoUrl: 'video' })
  engine.ffmpeg = { ensureAvailable: async () => '' }
  engine._captureOneFrame = async ({ output, at }) => {
    if (at === 2) throw Error('bad seek')
    await writeFile(output, 'test')
  }
  const r = await engine.captureFrames(id, [{ at: 1 }, { at: 2 }, { at: 3 }])
  assert.deepEqual(
    r.frames.map((f) => f.at),
    [1, 3],
  )
  assert.deepEqual(
    r.failures.map((f) => f.at),
    [2],
  )
})

test('real user confirmation resumes the original video and counts quote and delivery once', async (t) => {
  const { video, engine, store } = await setup(t)
  video.duration = 4000
  const { sessionTools, authorizePrepare, begin, prepared, finish, account } =
    await import('../src/session.js')
  const { createPreStepListener } = await import('../src/trigger.js')
  const message = (n, turn, text = '') => ({
    type: 'assistant/message',
    data: {
      turn,
      message: { source: { model: 'deepseek-flash' }, content: [{ type: 'text', text }] },
      usage: { inputTokens: n, outputTokens: 1, cacheReadTokens: 0 },
    },
  })
  const log = [{ type: 'turn/start', time: Date.now() - 610000 }, message(20, 1)]
  const session = {
    get seq() {
      return log.length
    },
    eventAt: (i) => log[i],
    snapshotEvents: (i) => log.slice(i),
  }
  const [plan] = sessionTools({ tools: { register: (x) => x } }, engine, store)
  const exec = { agent: { session } }
  const q = await plan.execute({ url: video.watchUrl, refresh: true }, exec)
  const answer = {
    role: 'user',
    source: { kind: 'user' },
    content: [{ type: 'text', text: '继续' }],
  }
  log.push(
    message(30, 1, q.message),
    { type: 'turn/end' },
    { type: 'turn/start', time: Date.now() },
    { type: 'user/message', data: answer },
  )
  const resumed = await createPreStepListener({})(exec, async () => ({ messages: [answer] }))
  assert.ok(resumed.messages.at(-1).content[0].text.includes(video.watchUrl))
  log.push(message(40, 2))
  const ready = await plan.execute({ url: video.watchUrl, refresh: true }, exec)
  await authorizePrepare(store, video, ready.permit)
  const worker = { agent: { session: { snapshotEvents: () => [message(50, 1)] } } }
  begin(worker)
  const result = await engine.prepare('url')
  const id = result.workId
  prepared(worker, result)
  await engine.readTranscript(id)
  await engine.saveSummary(id, body, { analysis, ...(await finish(worker, store, id)) })
  await account(store, engine, worker.agent.session, message(60, 1, id))
  await account(store, engine, worker.agent.session, { type: 'turn/end' })
  const stats = async () => JSON.parse(await readFile(join(store.dirFor(id), 'book.json'), 'utf8')).stats
  assert.equal((await stats()).tokens, 112)
  await account(store, engine, session, message(70, 2, id))
  await account(store, engine, session, { type: 'turn/end' })
  assert.equal((await stats()).tokens, 276)
  assert.ok((await stats()).seconds < 600)
})

test('motion tracker retains a temporary overlay and schedules early and late checks', async () => {
  const { overlayTracker, checkpoints } = await import('../src/changes.js')
  const tracker = overlayTracker()
  const frame = Buffer.alloc(640 * 360)
  tracker.push(frame, 0)
  for (let y = 32; y < 50; y++) for (let x = 32; x < 60; x += 3) frame[y * 640 + x] = 255
  tracker.push(frame, 1)
  tracker.push(frame, 1.2)
  assert.equal(tracker.best().length, 0)
  tracker.push(frame, 1.4)
  tracker.push(Buffer.alloc(frame.length), 1.6)
  assert.equal(tracker.best().length, 1)
  const picks = checkpoints(tracker.best(), 15)
  assert.equal(picks.length, 3)
  assert.ok(picks[0].at < 2 && picks[2].at > 8)
  assert.ok(checkpoints(tracker.best(), 3).every((x) => x.at < 3))
})

test('an unsupported sender in the overview stays in draft until the lead is corrected', async (t) => {
  const { engine, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const a = {
    ...analysis,
    structured: true,
    L2: '朋友发来一道物理小题：图中物距为30 cm。',
    chapters: [{ ...analysis.chapters[0], detail: '物距是两倍焦距，已知物距为30 cm，所以焦距为15 cm。' }],
  }
  const draft = await engine.saveSummary(id, '', { analysis: a })
  assert.equal(draft.draft, true)
  assert.match(draft.issues.join(' '), /L2.*原片/)
  const saved = await engine.saveSummary(id, '', {
    analysis: { mode: 'all', incremental: true, L2: '图中物距为30 cm，焦距为15 cm。' },
  })
  for (const file of [saved.mdPath, saved.htmlPath]) {
    const content = await readFile(file, 'utf8')
    assert.doesNotMatch(content, /朋友发来/)
    assert.match(content, /物距是两倍焦距/)
  }
})

test('a corrected story lead replaces its generated brief in the outline, article and reader', async (t) => {
  const { engine, id, store } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const a = { mode: 'all', structured: true, story: body, evidence: ['line:1'], focusAt: 3 }
  const outline = join(store.dirFor(id), 'levels', 'L3', 'summary.md')
  for (const level of ['L1', 'L2']) {
    const draft = await engine.saveSummary(id, '', {
      analysis: { ...a, L2: '作者用光具座演示成像。', [level]: '朋友发来一道题。' },
    })
    assert.match(draft.issues.join(' '), new RegExp(level + '.*原片'))
    const saved = await engine.saveSummary(id, '', {
      analysis: { incremental: true, L1: '凸透镜成像', L2: '作者用光具座演示成像。' },
    })
    for (const file of [saved.mdPath, outline, saved.htmlPath]) {
      const content = await readFile(file, 'utf8')
      assert.ok(!content.includes('朋友发来'), file)
      assert.ok(content.includes('凸透镜成像'), file)
    }
  }
  const patch = {
    mode: 'all',
    incremental: true,
    chapters: [{ at: 3, brief: '手写简介', detail: '手写精读' }],
  }
  await engine.saveSummary(id, '', { analysis: patch })
  const edited = await engine.saveSummary(id, '', {
    analysis: { mode: 'all', incremental: true, L1: '重新概括成像过程' },
  })
  assert.match(await readFile(outline, 'utf8'), /手写简介/)
  assert.match(await readFile(edited.mdPath, 'utf8'), /手写简介\s+手写精读/)
})

test('an L2-only save validates the actual lead when it falls back to L1', async (t) => {
  const { engine, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const a = { mode: 'L2', structured: true, L1: '朋友发来一道题。' }
  const draft = await engine.saveSummary(id, '', { analysis: a })
  assert.match(draft.issues?.join(' ') || '', /L2.*原片/)
  const saved = await engine.saveSummary(id, '', { analysis: { incremental: true, L2: '作者演示成像。' } })
  assert.ok(saved.chatMarkdown)
  assert.doesNotMatch(await readFile(saved.htmlPath, 'utf8'), /朋友发来/)
})

async function saveOverview(t, L2, { segments, description } = {}) {
  const { engine, id, client, video } = await setup(t)
  if (segments) client.getSubtitles = async () => ({ status: 'ok', segments })
  video.description = description
  await engine.prepare('url')
  await engine.readTranscript(id)
  return engine.saveSummary(id, '', { analysis: { mode: 'L2', structured: true, L2 } })
}

test('only adjacent subtitles in one sentence can support a split sender claim', async (t) => {
  const lead = '朋友发来一道题。'
  const save = (text, start) =>
    saveOverview(t, lead, {
      segments: [
        { start: 0, end: 2, text },
        { start, end: start + 2, text: '给我发来一道物理题。' },
      ],
    })
  assert.ok((await save('昨天有个朋友。', 2)).draft)
  assert.ok((await save('昨天有个朋友', 12)).draft)
  assert.ok((await save('昨天有个朋友', 2.2)).chatMarkdown)
})

test('the old writing prompt needs evidence and the same phrasing can provide it', async (t) => {
  for (const text of ['朋友刚把链接发来', '朋友把视频发给我']) {
    const draft = await saveOverview(t, text + '，作者演示成像。')
    assert.match(draft.issues?.join(' ') || '', /L2.*原片/)
    const saved = await saveOverview(t, '朋友发来视频，作者演示成像。', { description: '昨天' + text + '。' })
    assert.ok(saved.chatMarkdown, text)
  }
})

test('a message from a friend can be part of the actual video', async (t) => {
  const saved = await saveOverview(t, '朋友发来一道题，作者用光具座演示。', {
    segments: [{ start: 0, end: 10, text: '昨天有个朋友给我发来一道物理题。' }],
  })
  assert.match(await readFile(saved.htmlPath, 'utf8'), /朋友发来一道题/)
})

async function saveFrameOverview(t, detail) {
  const { engine, id, store } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const p = store.pathsFor(id)
  await writeFile(join(p.images, 'frame-001.jpg'), 'image')
  await store.writeFrames(id, [{ file: 'images/frame-001.jpg', id: 'frame-001', at: 3, atLabel: '00:03' }])
  const a = {
    ...analysis,
    structured: true,
    L1: '朋友发来一道题，作者演示了解法。',
    chapters: [{ ...analysis.chapters[0], detail, evidence: ['FRAME:1'] }],
  }
  return engine.saveSummary(id, '', { analysis: a })
}

test('a sender shown on screen accepts the same frame aliases as the reader', async (t) => {
  const saved = await saveFrameOverview(t, '画面可见朋友发来的消息，里面有一道题。')
  assert.ok(saved.chatMarkdown, saved.issues?.join(' '))
  assert.match(await readFile(saved.mdPath, 'utf8'), /images\/frame-001\.jpg/)
})

test('a warning about a hypothetical message is not a claim that somebody sent the video', async (t) => {
  const saved = await saveOverview(t, '作者提醒大家，别随便点开朋友发来的陌生链接。')
  assert.ok(saved.chatMarkdown)
})

test('denials and warnings cannot substantiate a sender in metadata, subtitles or a cited frame', async (t) => {
  const lead = '朋友发来视频，作者演示解法。'
  const denial = '没有任何朋友发来视频。'
  const warning = '不要点开朋友发来的陌生链接。'
  assert.ok((await saveOverview(t, lead, { description: denial })).draft)
  assert.ok((await saveOverview(t, lead, { segments: [{ start: 0, end: 2, text: warning }] })).draft)
  const draft = await saveFrameOverview(t, '画面可见提示：' + warning)
  assert.match(draft.issues?.join(' ') || '', /L1.*原片/)
  const actual = await saveOverview(t, lead, { description: warning + '昨天有位朋友发来一道题。' })
  assert.ok(actual.chatMarkdown)
})

test('a sender needs an object that can be sent', async (t) => {
  for (const text of ['朋友发了高烧。', '朋友发了工资。']) {
    assert.ok((await saveOverview(t, text)).chatMarkdown, text)
    assert.ok((await saveOverview(t, '朋友发了一条消息。', { description: text })).draft, text)
  }
  assert.ok((await saveOverview(t, '朋友发了链接。')).draft)
  assert.ok((await saveOverview(t, '朋友发来视频。', { description: '朋友发了视频。' })).chatMarkdown)
})

test('non-text metadata does not substantiate a sender or interrupt validation', async (t) => {
  const draft = await saveOverview(t, '朋友发来消息。', { description: ['朋友发来消息。'] })
  assert.match(draft.issues?.join(' ') || '', /L2.*原片/)
})

test('long overviews are rewritten without truncating or discarding the detailed chapter', async (t) => {
  const { engine, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const a = {
    ...analysis,
    structured: true,
    L2: '字'.repeat(136),
    chapters: [{ ...analysis.chapters[0], detail: body + '保留精读数字1234万' }],
  }
  const draft = await engine.saveSummary(id, '', { analysis: a })
  assert.ok(draft.issues.some((x) => x.includes('135')))
  const saved = await engine.saveSummary(id, '', {
    analysis: { mode: 'all', incremental: true, L2: '字'.repeat(135) },
  })
  const html = await readFile(saved.htmlPath, 'utf8')
  assert.ok(html.includes('保留精读数字1234万'))
  assert.ok(!html.includes('字'.repeat(136)))
})

test('a gameplay score can move out of L2 without losing its evidence in L4', async (t) => {
  const { engine, id } = await setup(t)
  await engine.prepare('url')
  await engine.readTranscript(id)
  const detail = body + '手动成绩为8500分。'
  const saved = await engine.saveSummary(id, '', {
    analysis: {
      ...analysis,
      structured: true,
      L2: '台下的人一上台，演唱会就变成了音游。',
      chapters: [{ ...analysis.chapters[0], detail }],
    },
  })
  const html = await readFile(saved.htmlPath, 'utf8')
  assert.ok(html.includes('手动成绩为8500分'))
  assert.ok(!html.includes('演唱会变音游，手动成绩'))
})

test('delivery gate requires a matching saved worker and releases on new input', async (t) => {
  const { store, engine, video } = await setup(t)
  const { sessionTools, guardDelivery, account, begin, prepared, seal, standaloneRecap } =
    await import('../src/session.js')
  const link = 'https://www.bilibili.com/video/BV1vLhA6mE9L'
  assert.equal(standaloneRecap(link + ' 再帮我查一下资料'), false)
  assert.equal(standaloneRecap('summary'), false)
  assert.equal(standaloneRecap(link + '?p=2'), true)
  const [plan] = sessionTools({ tools: { register: (x) => x } }, engine, store)
  const user = {
    type: 'user/message',
    data: { source: { kind: 'user' }, content: [{ type: 'text', text: link }] },
  }
  const log = [{ type: 'turn/start', time: Date.now() }, user]
  const session = { seq: 2, snapshotEvents: (i) => log.slice(i), eventAt: (i) => log[i] }
  const parent = { agent: { session }, name: 'read' }
  await plan.execute({ url: video.watchUrl, refresh: true }, parent)
  const wx = { agent: { session: { ...session, id: 'test-bili-worker' } } }
  const workId = (await import('../src/work-store.js')).workIdFor(video)
  begin(wx)
  prepared(wx, { workId })
  const probe = async () => (await guardDelivery(parent, async () => ({ kind: 'allow' }))).kind
  const notify = (id) =>
    account(store, engine, session, {
      type: 'user/message',
      data: {
        source: { kind: 'subagent-settled', stopReason: 'completed', senderSessionId: id },
        content: [{ type: 'text', text: 'result' }],
      },
    })
  notify('test-bili-worker')
  assert.equal(await probe(), 'allow')
  seal(wx, { workId, chatMarkdown: 'result' })
  notify('wrong')
  assert.equal(await probe(), 'allow')
  notify('test-bili-worker')
  assert.equal(await probe(), 'deny')
  account(store, engine, session, user)
  assert.equal(await probe(), 'allow')
})

test('flat full submissions keep caveats without overriding scoped analysis', async () => {
  const { analysisInput } = await import('../src/tools.js')
  const args = { L1: 'a', L2: 'b', limits: ['c'], chapters: [{ at: 0 }], reviewedFigures: true }
  assert.equal(analysisInput(args).mode, 'all')
  assert.equal(analysisInput(args).reviewedFigures, undefined)
  assert.deepEqual(analysisInput(args).limits, ['c'])
  assert.equal(analysisInput({ ...args, analysis: { mode: 'L1', L1: 'only' } }).L2, undefined)
  assert.equal(analysisInput({ ...args, analysis: { mode: 'all', incremental: true } }).chapters, undefined)
})
test('transient CDN failure retries once on the backup, without exposing signed links', async (t) => {
  const { engine, client, id, store } = await setup(t)
  client.getSubtitles = async () => ({})
  engine.ffmpeg = { ensureAvailable: async () => '' }
  engine.getSpeechToText = () => ({ resolve() {}, transcribe() {} })
  client.getPlayInfo = async () => ({ audioUrl: 'first', audioBackups: ['second'] })
  const calls = []
  client.downloadToFile = async (url) => {
    calls.push(url)
    throw Object.assign(Error('https://example.com/?token=PRIVATE'), { status: 503 })
  }
  const prepared = await engine.prepare('url')
  assert.deepEqual(calls, ['first', 'second'])
  assert.equal(prepared.audioFailure.stage, '音频下载')
  assert.equal(prepared.audioFailure.code, 'HTTP 503')
  assert.doesNotMatch(JSON.stringify(await store.readTranscript(id)), /PRIVATE/)
  calls.length = 0
  client.downloadToFile = async (url) => {
    calls.push(url)
    throw Object.assign(Error(), { status: 429 })
  }
  assert.equal((await engine.prepare('url')).audioFailure.code, 'HTTP 429')
  assert.deepEqual(calls, ['first'])
})
test('visual delivery is labelled and never becomes a complete cache hit after audio recovery', async (t) => {
  const { engine, client, store, video, id } = await setup(t)
  const subtitles = client.getSubtitles
  client.getSubtitles = async () => ({})
  await engine.prepare('url')
  const p = store.pathsFor(id)
  await writeFile(join(p.dir, 'images', 'frame-001.jpg'), 'image')
  await store.writeFrames(id, [{ id: 'frame-001', file: 'images/frame-001.jpg', at: 1, atLabel: '00:01' }])
  const a = { ...analysis, chapters: [{ ...analysis.chapters[0], detail: body, evidence: ['frame-001'] }] }
  assert.ok((await engine.saveSummary(id, '', { analysis })).draft)
  const saved = await engine.saveSummary(id, '', { analysis: a })
  assert.ok(saved.visualOnly && saved.chatMarkdown)
  assert.match(await readFile(p.summaryMd, 'utf8'), /^> 仅据画面/m)
  assert.match(await readFile(p.summaryHtml, 'utf8'), /仅据画面/)
  const [row] = await history(store, { forReader: true })
  assert.match(row.topic, /^仅据画面.*\s+简介/)
  client.getSubtitles = subtitles
  assert.equal((await engine.prepare('url')).source, 'subtitle')
  assert.equal(await cached(store, video, 'all'), undefined)
})
test('blocked primary uses the trusted mirror once, local write errors never trigger retries', async (t) => {
  const { engine, client } = await setup(t)
  client.getSubtitles = async () => ({})
  engine.ffmpeg = { ensureAvailable: async () => '' }
  engine.getSpeechToText = () => ({ resolve() {}, transcribe() {} })
  client.getPlayInfo = async () => ({ audioUrl: 'blocked', audioBackups: ['mirror'] })
  const calls = []
  client.downloadToFile = async (url) => {
    calls.push(url)
    throw Object.assign(Error(), { code: url === 'blocked' ? 'MEDIA_HOST' : 'EACCES' })
  }
  const r = await engine.prepare('url')
  assert.deepEqual(calls, ['blocked', 'mirror'])
  assert.equal(r.audioFailure.retries[0].code, '媒体域名未获准')
  assert.equal(r.audioFailure.code, 'EACCES')
  calls.length = 0
  client.getPlayInfo = async () => ({ audioUrl: 'mirror', audioBackups: ['unused'] })
  await engine.prepare('url')
  assert.deepEqual(calls, ['mirror'])
})
test('recovered ASR chunks never report a no-speech reason or a second audio charge', async (t) => {
  const { engine, client, video, store } = await setup(t)
  video.duration = 60
  const id = workIdFor(video)
  client.getSubtitles = async () => ({})
  engine.ffmpeg = { ensureAvailable: async () => '' }
  engine.getSpeechToText = () => ({
    resolve() {},
    transcribe() {
      assert.fail('cached')
    },
  })
  const p = await store.ensure(id)
  const { mkdir } = await import('node:fs/promises')
  await mkdir(p.asr, { recursive: true })
  await writeFile(
    join(p.asr, 'state.json'),
    JSON.stringify({
      cid: video.cid,
      durationMs: video.duration * 1000,
      chunkSeconds: 60,
      segments: [{ index: 0, start: 0, end: 60 }],
      chunks: { 0: { text: '有语音', audioSeconds: 60 } },
    }),
  )
  await engine.prepare('url')
  const tr = await store.readTranscript(id)
  assert.equal(tr.source, 'asr')
  assert.equal(tr.reason, undefined)
  assert.equal(tr.asrSeconds, 0)
})

test('closing the native cost dialog cancels without a permit or a pending chat quote', async (t) => {
  const { store, engine, video } = await setup(t)
  video.duration = 4000
  const { sessionTools, resumeQuote } = await import('../src/session.js')
  const session = { seq: 0, snapshotEvents: () => [] }
  const controller = new AbortController()
  const exec = { agent: { session }, signal: controller.signal }
  let code = 'ASK_CANCELLED'
  const [plan] = sessionTools(
    {
      tools: { register: (x) => x },
      userQuestions: {
        ask() {
          throw Object.assign(new Error('question closed'), { code })
        },
      },
    },
    engine,
    store,
  )
  const request = () => plan.execute({ url: video.watchUrl, refresh: true }, exec)
  const result = await request()
  assert.equal(result.cancelled, true)
  assert.equal(result.permit, undefined)
  assert.equal(result.needsConfirmation, undefined)
  assert.equal(resumeQuote(session, '继续'), undefined)
  code = 'CALLER_NOT_LIVE'
  await assert.rejects(request, { code })
  code = 'ASK_CANCELLED'
  controller.abort()
  await assert.rejects(request, { name: 'AbortError' })
})

test('native choice grants only explicit consent, skip and cancellation stop', async (t) => {
  const { store, engine, video } = await setup(t)
  video.duration = 4000
  Object.assign(video, { page: 2, pageCount: 3, pageTitle: '测光和曝光' })
  const { sessionTools } = await import('../src/session.js')
  const exec = { agent: { session: { seq: 0, snapshotEvents: () => [] } } }
  let answer, asked
  const [plan] = sessionTools(
    {
      tools: { register: (x) => x },
      inject(_, fn) {
        fn({
          userQuestions: {
            ask: async (req) => {
              asked = req
              return { answers: [{ id: 'recap-cost', ...answer }] }
            },
          },
        })
      },
    },
    engine,
    store,
  )
  const request = () => plan.execute({ url: video.watchUrl, refresh: true }, exec)
  for (answer of [
    { selected: ['取消'] },
    { selected: [] },
    { selected: ['继续分析'], skipped: true },
    { selected: [], custom: '先别继续' },
  ]) {
    const r = await request()
    assert.equal(r.cancelled, true)
    assert.equal(r.permit, undefined)
  }
  answer = { selected: ['继续分析'] }
  assert.ok((await request()).permit)
  assert.equal(asked.agent, exec.agent)
  assert.match(asked.questions[0].question, /P2 测光和曝光/)
  assert.match(asked.questions[0].question, /¥/)
  assert.deepEqual(
    asked.questions[0].options.map((x) => x.label),
    ['继续分析', '取消'],
  )
})
