import test from 'node:test'
import assert from 'node:assert/strict'
import fs, { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RecapEngine } from '../src/engine.js'
import { WorkStore, readJson, workIdFor, writeJson } from '../src/work-store.js'
import { registerTools } from '../src/tools.js'
import { account } from '../src/session.js'
import { history } from '../src/library.js'
import { registerWebApi } from '../src/server-api.js'

function message(n, text = '') {
  return {
    type: 'assistant/message',
    data: {
      turn: 1,
      message: { content: [{ type: 'text', text }], source: { model: 'deepseek-flash' } },
      usage: { inputTokens: n, cacheReadTokens: 0, outputTokens: 10 },
    },
  }
}

function session(id) {
  const log = [{ type: 'turn/start', time: Date.now() }, message(20)]
  return {
    agent: { session: { id, seq: log.length, eventAt: (i) => log[i], snapshotEvents: (i) => log.slice(i) } },
  }
}

async function setup(t, duration = 400) {
  const dir = await mkdtemp(join(tmpdir(), 'recap-tasks-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const video = {
    cid: 11,
    bvid: 'BV1JHJD6fEU8',
    page: 1,
    duration,
    title: '测试',
    watchUrl: 'https://www.bilibili.com/video/BV1JHJD6fEU8',
  }
  const store = new WorkStore({ dataDir: dir, cacheDir: dir })
  const client = {
    resolveVideo: async () => video,
    getSubtitles: async () => ({ status: 'ok', segments: [{ start: 0, end: 10, text: '字幕' }] }),
  }
  const engine = new RecapEngine({ client, store })
  const tools = {}
  const prompts = []
  registerTools(
    {
      tools: {
        register: (tool) => {
          tools[tool.name] = tool.execute
        },
      },
      userQuestions: {
        ask: async ({ questions }) => {
          prompts.push(questions[0].question)
          return { answers: [{ id: 'recap-cost', selected: ['继续分析'] }] }
        },
      },
    },
    { engine, store },
  )
  const workId = workIdFor(video)
  const p = store.pathsFor(workId)
  const book = () => readJson(join(p.dir, 'book.json'))
  const routes = new Map()
  registerWebApi(
    {
      inject(_, register) {
        register({ connection: { fetch: { register: ({ path, fetch }) => routes.set(path, fetch) } } })
      },
    },
    { store },
  )
  const reader = async (options) => {
    const request = new Request('http://localhost/api/bili-recap/reader', {
      method: 'POST',
      body: JSON.stringify({ id: workId, ...options }),
    })
    return (await routes.get('/api/bili-recap/reader')(request)).json()
  }
  const frames = async (n) => {
    await store.ensure(workId)
    const list = []
    for (let at = 1; at <= n; at++) {
      const id = 'frame-00' + at
      const file = 'images/' + id + '.jpg'
      await writeFile(join(p.dir, file), Buffer.from([255, 216, 255, at, 255, 217]))
      list.push({ id, file, at, atLabel: '00:0' + at, height: 480 })
    }
    await store.writeFrames(workId, list)
    return list
  }
  const run = (chat, child) => {
    const main = session(chat)
    const worker = session(child)
    const plan = (mode, refresh = false) =>
      tools.bili_recap_plan({ url: video.watchUrl, mode, refresh }, main)
    const prepare = ({ permit }) => tools.bili_recap_prepare({ url: video.watchUrl, permit }, worker)
    const read = () => tools.bili_recap_read_transcript({ workId }, worker)
    const save = (analysis) => tools.bili_recap_save_summary({ workId, analysis }, worker)
    const draft = async () => (await tools.bili_recap_history({ workId, includeDraft: true }, worker)).draft
    const record = async (who, event) => {
      await account(store, engine, who.agent.session, event)
      await account(store, engine, who.agent.session, { type: 'turn/end' })
    }
    const settle = async () => {
      await record(worker, message(40, workId))
      await record(main, message(50, workId))
    }
    return { plan, prepare, read, save, draft, settle, record, worker, main }
  }
  return { run, workId, p, book, prompts, store, client, reader, frames, engine }
}

function story(name, evidence = ['line:1']) {
  return {
    mode: 'all',
    L1: '一句话' + name,
    L2: '概述' + name,
    focusAt: 1,
    chapters: [
      {
        at: 1,
        title: '章节' + name,
        brief: '简介' + name,
        detail: '单独保留这次分析中总结的步骤，稍后按时间逐项复查。',
        evidence,
      },
    ],
  }
}

test('concurrent recaps keep separate drafts and reject publication over a newer revision', async (t) => {
  const { run, book, store } = await setup(t)
  const a = run('chat-A', 'worker-A')
  const b = run('chat-B', 'worker-B')
  const permits = await Promise.all([a.plan('all'), b.plan('all')])
  await Promise.all([a.prepare(permits[0]), b.prepare(permits[1])])
  await Promise.all([a.read(), b.read()])
  await a.save({ ...story('A'), draft: true })
  await b.save({ ...story('B'), draft: true })
  assert.equal((await a.draft()).a.L1, '一句话A')
  assert.equal((await b.draft()).a.L1, '一句话B')
  const patch = { mode: 'all', incremental: true, L2: '新总览' }
  assert.ok((await a.save(patch)).chatMarkdown)
  assert.equal((await book()).chapters[0].title, '章节A')
  assert.equal((await b.draft()).a.L1, '一句话B')
  assert.equal((await history(store))[0].canClean, false)
  await assert.rejects(b.save(patch), /已更新|已变更/)
  assert.equal((await book()).chapters[0].title, '章节A')
  await b.settle()
  assert.equal((await book()).stats.combined, undefined)
  const resume = run('chat-B', 'new-worker-B')
  assert.ok((await resume.prepare(await resume.plan('all', true))).hasDraft)
  assert.ok((await resume.save(patch)).chatMarkdown)
  assert.equal((await book()).chapters[0].title, '章节B')
  assert.equal((await history(store))[0].canClean, true)
})

test('a stale writer cannot update a draft revised by a newer worker in the same chat', async (t) => {
  const { run } = await setup(t)
  const a = run('same', 'worker-1'),
    b = run('same', 'worker-2')
  await a.prepare(await a.plan('all'))
  await b.prepare(await b.plan('all'))
  await a.read()
  await b.save({ ...story('新'), draft: true })
  await assert.rejects(a.save({ ...story('过时'), draft: true }), /已更新|已变更/)
  assert.equal((await b.draft()).a.L1, '一句话新')
})

test('a cheap materials-only measurement cannot authorize a full recap', async (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-17T20:00:00+08:00'))
  const { run, prompts, book } = await setup(t, 3600)
  const light = run('quote', 'light')
  await light.prepare(await light.plan('L5'))
  assert.ok((await light.save({ mode: 'L5' })).chatMarkdown)
  await light.settle()
  assert.equal((await book()).stats.tokens, 170)
  assert.equal(prompts.length, 1)
  const next = run('quote', 'full')
  const cheap = await next.plan('L5', true)
  assert.equal(prompts.length, 1)
  const full = await next.plan('all')
  assert.equal(prompts.length, 2)
  assert.match(prompts[1], /¥3\.60/)
  await next.prepare(cheap)
  await next.read()
  await assert.rejects(next.save(story('越界')), /范围|层级/)
  await next.prepare(full)
  assert.ok((await next.save(story('完整'))).chatMarkdown)
})

test('a missing HTML export cannot disable backup of edited Markdown on a new level', async (t) => {
  const { run, p } = await setup(t)
  const first = run('backup', 'intro')
  await first.prepare(await first.plan('L1'))
  await first.read()
  await first.save({ mode: 'L1', L1: '旧稿' })
  await writeFile(p.summaryMd, '我的手写笔记')
  await rm(p.summaryHtml)
  const second = run('backup', 'overview')
  await second.prepare(await second.plan('L2'))
  assert.ok((await second.save({ mode: 'L2', L2: '新总览' })).chatMarkdown)
  assert.equal(await readFile(join(p.dir, 'previous', 'summary.md'), 'utf8'), '我的手写笔记')
})

async function failRename(t, file, action) {
  const original = fs.rename
  const mock = t.mock.method(fs, 'rename', async (from, to) => {
    if (to === file) throw Object.assign(Error('disk full'), { code: 'ENOSPC' })
    return original(from, to)
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(action(), { code: 'ENOSPC' })
  } finally {
    mock.mock.restore()
    syncBuiltinESMExports()
  }
}

test('a late publication error restores every prior export, including user edits, before a cache hit', async (t) => {
  const { run, p, book } = await setup(t)
  const first = run('publish', 'old')
  await first.prepare(await first.plan('all'))
  await first.read()
  await first.save(story('旧'))
  const original = await book()
  const files = [
    p.summaryMd,
    ...Object.keys(original.levels).map((k) => join(p.dir, 'levels', k, 'summary.md')),
  ]
  await writeFile(files[0], '保留我的手写笔记')
  await writeFile(files[3], '保留我的结构笔记')
  const markdown = () => Promise.all(files.map((f) => readFile(f, 'utf8')))
  const before = await markdown()
  const second = run('publish', 'new')
  await second.prepare(await second.plan('all', true))
  await failRename(t, join(p.dir, 'book.json'), () => second.save(story('新')))
  const verify = async () => {
    assert.deepEqual(await book(), original)
    assert.deepEqual(await markdown(), before)
    assert.match(await readFile(p.summaryHtml, 'utf8'), /章节旧/)
  }
  await verify()
  assert.ok((await first.plan('all')).chatMarkdown)
  await verify()
  assert.ok((await second.save(story('重试'))).chatMarkdown)
  assert.equal((await book()).levels.L1, '一句话重试')
})

test('a blocked HTML file cannot strand newly written levels over an old recap', async (t) => {
  const { run, p } = await setup(t)
  const first = run('html', 'initial-html')
  await first.prepare(await first.plan('all'))
  await first.read()
  await first.save(story('旧稿'))
  const retry = run('html', 'retry-html')
  await retry.prepare(await retry.plan('all', true))
  await failRename(t, p.summaryHtml, () => retry.save(story('新稿')))
  assert.match(await readFile(join(p.dir, 'levels', 'L3', 'summary.md'), 'utf8'), /章节旧稿/)
  assert.equal(await readJson(join(p.dir, '.publishing.json')), null)
})

test('reopening after an interrupted rollback resumes from the last committed book', async (t) => {
  const { run, p, book } = await setup(t)
  const first = run('reopen', 'initial-reopen')
  await first.prepare(await first.plan('all'))
  await first.read()
  await first.save(story('旧稿'))
  const original = await book()
  await writeFile(p.summaryMd, '手写内容')
  const second = run('reopen', 'next-reopen')
  await second.prepare(await second.plan('all', true))
  const rename = fs.rename
  const mock = t.mock.method(fs, 'rename', async (from, to) => {
    if (to === join(p.dir, 'book.json')) throw Error('failed commit')
    if (from === join(p.dir, 'previous', 'summary.html')) throw Error('interrupted recovery')
    return rename(from, to)
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(second.save(story('未完成')), /interrupted recovery/)
  } finally {
    mock.mock.restore()
    syncBuiltinESMExports()
  }
  assert.equal(await readFile(p.summaryMd, 'utf8'), '手写内容')
  assert.match((await first.plan('all')).chatMarkdown, /cached/)
  assert.equal(await readFile(p.summaryMd, 'utf8'), '手写内容')
  assert.match(await readFile(join(p.dir, 'levels', 'L1', 'summary.md'), 'utf8'), /一句话旧稿/)
  assert.deepEqual(await book(), original)
  assert.equal(await readJson(join(p.dir, '.publishing.json')), null)
})

test('a failed first publication leaves no orphaned exports', async (t) => {
  const { run, p, book } = await setup(t)
  const first = run('fresh', 'initial')
  await first.prepare(await first.plan('all'))
  await first.read()
  await failRename(t, p.summaryHtml, () => first.save(story('未交付')))
  assert.equal(await book(), null)
  for (const path of [p.summaryMd, p.summaryHtml, join(p.dir, 'levels', 'L4', 'summary.md')])
    await assert.rejects(readFile(path), { code: 'ENOENT' })
})

test('replacing L3 with illustrated chapters keeps the existing L4 readable online and offline', async (t) => {
  const { run, frames, p, book, reader } = await setup(t)
  const first = run('outline', 'full')
  await first.prepare(await first.plan('all'))
  await first.read()
  await first.save(story('旧'))
  const detail = (await book()).levels.L4
  await frames(2)
  const next = run('outline', 'update')
  await next.prepare(await next.plan('L3', true))
  assert.ok(
    (
      await next.save({
        mode: 'L3',
        chapters: [{ at: 2, title: '新结构', brief: '新的拆分方式', evidence: ['frame-002'] }],
      })
    ).chatMarkdown,
  )
  assert.equal((await book()).levels.L4, detail)
  assert.ok((await first.plan('L4')).chatMarkdown)
  for (const html of [(await reader()).html, await readFile(p.summaryHtml, 'utf8')]) {
    assert.ok(html.includes('新的拆分方式'))
    assert.ok(html.includes('单独保留这次分析中总结的步骤'))
  }
})

test('only a full recap can resume and deliver an old speech-failure draft', async (t) => {
  const { run, frames, p, client, book } = await setup(t)
  await frames(1)
  client.getSubtitles = async () => ({})
  const path = join(p.dir, 'draft.json')
  const legacy = { code: 'AUDIO_UNAVAILABLE', a: { ...story('旧', ['frame-001']), structured: true } }
  await writeJson(path, legacy)
  for (const mode of ['question', 'L1', 'L2', 'L3', 'L4', 'L5']) {
    const q = run('ask', mode)
    const prepared = await q.prepare(await q.plan(mode))
    assert.equal(prepared.kind, 'bili-recap-prepared')
    assert.equal(prepared.hasDraft, false)
    assert.equal(await book(), null)
    assert.deepEqual(await readJson(path), legacy)
    if (mode === 'question') await assert.rejects(q.save(story('越界')), /提问|范围|层级/)
  }
  const full = run('ask', 'resume')
  const result = await full.prepare(await full.plan('all'))
  assert.ok(result.chatMarkdown)
  assert.equal(result.visualOnly, true)
  assert.equal(await readJson(path), null)
})

test('questions and history reads preserve delivered progress and cleanup eligibility', async (t) => {
  const { run, p, store, engine, workId, book } = await setup(t)
  const first = run('delivered', 'full')
  await first.prepare(await first.plan('all'))
  await first.read()
  await first.save(story('完成'))
  const progress = () => readJson(join(p.dir, 'progress.json'))
  const before = await progress()
  const original = await book()
  const ask = run('followup', 'question')
  await ask.prepare(await ask.plan('question'))
  assert.deepEqual(await progress(), before)
  assert.ok((await ask.read()).lines.length)
  await ask.settle()
  await engine.readTranscript(workId)
  assert.match((await ask.plan('all')).chatMarkdown, /cached/)
  assert.deepEqual(await progress(), before)
  assert.deepEqual(await book(), original)
  const [item] = await history(store)
  assert.equal(item.status, '完成')
  assert.equal(item.canClean, true)
})

for (const role of ['main', 'worker']) {
  test(
    'a late unmetered ' + role + ' turn invalidates displayed totals and the next price estimate',
    async (t) => {
      const { run, book, prompts, reader } = await setup(t, 3600)
      const job = run('bill-' + role, 'bill-child-' + role)
      await job.prepare(await job.plan('all'))
      await job.read()
      await job.save(story('费用'))
      await job.settle()
      assert.equal((await book()).stats.tokens, 170)
      const event =
        role === 'worker'
          ? { type: 'assistant/attempt', data: { turn: 2 } }
          : { type: 'assistant/message', data: { turn: 2, message: { content: [] } } }
      await job.record(job[role], event)
      const preview = await reader({ preview: true })
      assert.equal(preview.waiting, false)
      for (const key of ['input', 'output', 'cache', 'tokens', 'modelPrice', 'price'])
        assert.equal(preview.stats[key], undefined, key)
      assert.ok(preview.stats.asrPrice)
      assert.equal(preview.stats.partial, true)
      await job.plan('all', true)
      assert.equal(prompts.length, 2)
    },
  )
}

test('a missing optional frame does not poison a retry, but missing evidence is rejected', async (t) => {
  const { run, p, frames, book } = await setup(t)
  const first = run('images', 'initial')
  await first.prepare(await first.plan('all'))
  await first.read()
  const [valid, missing] = await frames(2)
  assert.ok((await first.save(story('原稿', [valid.id]))).chatMarkdown)
  await rm(join(p.dir, missing.file))
  const retry = run('images', 'retry')
  const prepared = await retry.prepare(await retry.plan('all'))
  assert.deepEqual(prepared.cachedSeconds, [valid.at])
  const rejected = await retry.save(story('缺图', [valid.id, missing.id]))
  assert.ok(rejected.issues.some((issue) => issue.includes(missing.id)))
  assert.ok((await retry.save(story('新稿', [valid.id]))).chatMarkdown)
  const saved = await book()
  assert.deepEqual(saved.images, [valid.file])
  assert.equal(saved.stats.frames, 1)
  assert.ok(!saved.levels.L5.includes(missing.file))
  assert.match((await first.plan('all')).chatMarkdown, /cached/)
})

test('recapturing a missing frame never reassigns its evidence ID to another timestamp', async (t) => {
  const { run, frames, p, client, engine, workId } = await setup(t)
  const worker = run('img', 'recapture')
  await worker.prepare(await worker.plan('all'))
  const [missing] = await frames(1)
  await rm(join(p.dir, missing.file))
  client.getPlayInfo = async () => ({ videoUrl: 'local' })
  engine.ffmpeg = { ensureAvailable: async () => '' }
  engine._captureOneFrame = ({ output }) => writeFile(output, 'image')
  const captured = await engine.captureFrames(workId, [{ at: 2 }, { at: 1 }])
  assert.equal(captured.frames[0].at, 2)
  assert.notEqual(captured.frames[0].id, missing.id)
  assert.equal(captured.frames[1].at, 1)
})
