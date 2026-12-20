import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RecapEngine } from '../src/engine.js'
import { WorkStore, readJson, workIdFor } from '../src/work-store.js'
import { registerTools } from '../src/tools.js'
import { account } from '../src/session.js'
import { history } from '../src/library.js'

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
  return { run, workId, p, book, prompts, store, client }
}

function story(name) {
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
        evidence: ['line:1'],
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
