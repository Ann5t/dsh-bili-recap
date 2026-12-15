import { history, cached, checkpoint } from './library.js'
import { reader } from './reader.js'
import { readJson, writeJson, workIdFor, atomicWriteFile } from './work-store.js'
import { join } from 'node:path'

export async function choose(service, exec, ms = 5000) {
  if (!service?.ask) return 'all'
  const timer = AbortSignal.timeout(ms)
  const signal = exec.signal ? AbortSignal.any([exec.signal, timer]) : timer
  const options = ['全部生成', '快速总览', '章节结构', '图文精读', '仅原始材料']
  try {
    const r = await service.ask({
      agent: exec.agent,
      signal,
      questions: [
        {
          id: 'mode',
          question: '如何阅读？5 秒后自动生成全部层级',
          multiSelect: false,
          options: options.map((label) => ({ label })),
        },
      ],
    })
    const label = r.answers[0]?.selected[0]
    if (!options.includes(label)) throw Error('未选择有效层级，请按用户要求继续或停止')
    return ['all', 'L2', 'L3', 'L4', 'L5'][options.indexOf(label)]
  } catch (e) {
    exec.signal?.throwIfAborted()
    if (timer.aborted) return 'all'
    throw e
  }
}
export function meter(events, start, audio) {
  const messages = events.filter((e) => e.type === 'assistant/message')
  const stats = {
    seconds: Math.ceil((Date.now() - start) / 1000),
    audio,
    basis: '2026-12-15 DeepSeek Flash 公开价区间，非实付',
  }
  const money = (n) => '约 ¥' + n.toFixed(4) + '–' + (2 * n).toFixed(4)
  const asr = (audio * 0.39) / 3600
  if (Number.isFinite(asr)) stats.asrPrice = money(asr)
  if (
    !messages.length ||
    events.some((e) => e.type === 'assistant/attempt') ||
    messages.some((e) => !e.data.usage)
  )
    return stats
  const sum = (k) => messages.reduce((n, e) => n + e.data.usage[k], 0)
  const input = sum('inputTokens'),
    output = sum('outputTokens'),
    cache = sum('cacheReadTokens')
  stats.input = input
  stats.output = output
  if (Number.isFinite(cache)) stats.cache = cache
  const total = messages.reduce(
    (n, { data: { usage: u } }) =>
      n +
      (u.totalTokens ??
        u.inputTokens + u.outputTokens + (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0)),
    0,
  )
  if (Number.isFinite(total)) stats.tokens = total
  if (
    total === input + output + cache &&
    messages.every((e) =>
      /deepseek.*flash/i.test(e.data.source?.model || e.data.message?.source?.model || ''),
    )
  ) {
    const cost = (input + cache * 0.02 + output * 4) / 1e6
    stats.modelPrice = money(cost)
    if (Number.isFinite(asr)) stats.price = money(cost + asr)
  }
  return stats
}
const pending = new WeakMap()
function counters(e) {
  return { type: e.type, data: { usage: e.data.usage, source: e.data.message?.source } }
}
function track(session, id, role, start, seq) {
  if (!session?.snapshotEvents) return
  const log = session.snapshotEvents(seq)
  const last = log.findLast((e) => e.type === 'assistant/message')
  const events = log
    .filter(
      (e) => ['assistant/message', 'assistant/attempt'].includes(e.type) && e.data.turn === last?.data.turn,
    )
    .map(counters)
  pending.set(session, { id, role, start, events })
}
export function account(store, engine, session, event) {
  const task = pending.get(session)
  if (!task) return
  if (
    Date.now() - task.start > 86400000 ||
    (event.type === 'user/message' && event.data?.message?.source?.kind === 'user')
  ) {
    pending.delete(session)
    return
  }
  if (!['assistant/message', 'assistant/attempt'].includes(event.type)) return
  task.events.push(counters(event))
  const blocks = event.data.message?.content
  if (!Array.isArray(blocks) || !blocks.some((b) => b.type === 'text' && b.text?.includes(task.id))) return
  pending.delete(session)
  return engine._withLock(task.id, async () => {
    const p = store.pathsFor(task.id),
      path = join(p.dir, 'book.json')
    const book = await readJson(path)
    if (!book?.stats?.started || (book.stats.started < task.start - 1000 && task.role === 'main')) return
    const { stats } = book
    stats[task.role] = meter(task.events, task.start, 0)
    stats.seconds = Math.ceil((Date.now() - Math.min(task.start, stats.started)) / 1000)
    if (stats.worker && stats.main) {
      const sum = (k) => stats.worker[k] + stats.main[k]
      if (Number.isFinite(sum('tokens'))) {
        const usage = {
          inputTokens: sum('input'),
          outputTokens: sum('output'),
          cacheReadTokens: sum('cache'),
          totalTokens: sum('tokens'),
        }
        const source = { model: stats.worker.modelPrice && stats.main.modelPrice ? 'deepseek-flash' : '' }
        const combined = meter(
          [{ type: 'assistant/message', data: { usage, source } }],
          Date.now() - stats.seconds * 1000,
          stats.audio,
        )
        Object.assign(stats, { price: undefined, modelPrice: undefined }, combined, { combined: true })
      }
    }
    await writeJson(path, book)
    await atomicWriteFile(p.summaryHtml, reader(p, await store.readMeta(task.id), book, book.initial || 'L2'))
  })
}
const tasks = new WeakMap()
export function begin(exec) {
  if (exec?.agent) tasks.set(exec.agent, { start: Date.now(), seq: exec.agent.session?.seq || 0 })
}
export function prepared(exec, result) {
  const task = tasks.get(exec?.agent)
  if (task) track(exec.agent.session, result.workId, 'worker', task.start, task.seq)
  if (task) Object.assign(task, { id: result.workId, reused: result.transcriptReused })
}
export async function finish(exec, store, id) {
  const task = tasks.get(exec?.agent)
  if (task?.id !== id) return
  const p = store.pathsFor(id),
    cp = await checkpoint(p),
    t = await store.readTranscript(id)
  const events = exec.agent.session?.snapshotEvents?.(task.seq) || []
  cp.stats = meter(events, task.start, task.reused || t.source === 'subtitle' ? 0 : t.asrSeconds)
  cp.stats.started = task.start
  cp.stats.frames = (await store.readFrames(id)).length
  await writeJson(join(p.dir, 'checkpoint.json'), cp)
}
export function sessionTools(ctx, engine, store) {
  const tool = (name, description, properties, execute) =>
    ctx.tools.register({
      name,
      description,
      parameters: { type: 'object', properties, additionalProperties: false },
      output: { schema: { type: 'object' }, render: (_, v) => [{ type: 'text', text: JSON.stringify(v) }] },
      execute,
    })
  return [
    tool(
      'bili_recap_plan',
      '主代理先检查片源和缓存。裸链接省略 mode，未命中时限时提问。明确要求传 mode。',
      {
        url: { type: 'string' },
        mode: { type: 'string', enum: ['all', 'L1', 'L2', 'L3', 'L4', 'L5', 'question'] },
        refresh: { type: 'boolean' },
      },
      async (args, exec) => {
        const start = Date.now()
        const video = await engine.client.resolveVideo(args.url, exec.signal)
        const hit = !args.refresh && (await cached(store, video, args.mode || 'all'))
        if (hit) return hit
        if (args.mode !== 'question')
          track(
            exec.agent?.session,
            workIdFor(video),
            'main',
            start,
            Math.max(0, (exec.agent?.session?.seq || 0) - 100),
          )
        return { mode: args.mode || (await choose(ctx.get?.('userQuestions') || ctx.userQuestions, exec)) }
      },
    ),
    tool(
      'bili_recap_history',
      '列出 B 站历史，传 workId 查看已有层级、进度和草稿。离线引用时只给时间链接。',
      {
        workId: { type: 'string' },
        includeDraft: { type: 'boolean' },
        level: { type: 'string', enum: ['L1', 'L2', 'L3', 'L4', 'L5'] },
      },
      async ({ workId, level, includeDraft }) => {
        if (!workId)
          return { items: (await history(store)).map(({ id, title, owner }) => ({ id, title, owner })) }
        const p = store.pathsFor(workId),
          book = await readJson(join(p.dir, 'book.json'))
        return {
          meta: await store.readMeta(workId),
          summary: book?.levels[level || 'L2'],
          dir: p.dir,
          progress: await readJson(join(p.dir, 'progress.json')),
          draft: includeDraft ? await readJson(join(p.dir, 'draft.json')) : undefined,
        }
      },
    ),
  ]
}
