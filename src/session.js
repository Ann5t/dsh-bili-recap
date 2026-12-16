import { randomUUID } from 'node:crypto'
import { textFromMessageContent } from './bilibili.js'
import { history, cached, checkpoint } from './library.js'
import { reader } from './reader.js'
import { readJson, writeJson, workIdFor, atomicWriteFile } from './work-store.js'
import { join } from 'node:path'

function isOffPeak(start, end) {
  // A holiday can only make a peak interval cheaper. Quote a range when
  // any part of the job could overlap a peak period.
  const cnStart = new Date(start + 8 * 3600000),
    cnEnd = new Date(end + 8 * 3600000)
  const h = cnStart.getUTCHours(),
    h2 = cnEnd.getUTCHours()
  return (
    cnStart.toISOString().slice(0, 10) === cnEnd.toISOString().slice(0, 10) &&
    ([0, 6].includes(cnStart.getUTCDay()) || h >= 18 || h2 < 9 || (h >= 12 && h2 < 14))
  )
}
// Use the last measured run when available. Otherwise scale the measured
// 297 s sample by duration; this is a warning estimate, not a billing cap.
export function estimate(video, prior, reused) {
  const seconds = Math.max(0, Number(video.duration) || 0)
  const model =
    prior?.input >= 0 && prior?.output >= 0
      ? (prior.input + (prior.cache || 0) * 0.02 + prior.output * 4) / 1e6
      : (seconds * 0.1799) / 297
  const audio = reused ? 0 : (seconds * 0.39) / 3600
  const now = Date.now()
  return (model + audio) * (isOffPeak(now, now) ? 1 : 2)
}
export function requiresConfirmation(amount) {
  return amount > 1
}
export function resumeQuote(session, text) {
  const q = quotes.get(session)
  if (!q) return
  if (text.trim() !== q.reply || Date.now() >= q.expires) {
    quotes.delete(session)
    return
  }
  return q.args
}
export function meter(events, start, audio, end = Date.now()) {
  const messages = events.filter((e) => e.type === 'assistant/message')
  const stats = {
    seconds: Math.ceil((end - start) / 1000),
    audio,
    basis: '2026-12-15 DeepSeek Flash 公开价区间，非实付',
  }
  const offPeak = isOffPeak(start, end)
  if (offPeak) stats.basis = '2026-12-15 DeepSeek Flash 空闲时段公开价估算，非实付'
  const money = (n) => '约 ¥' + n.toFixed(4) + (offPeak || n === 0 ? '' : '–' + (2 * n).toFixed(4))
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
// DSH may reconstruct a Session after session/end-seed. Retain counters
// (not the session transcript) by stable ID, bounded even for abandoned jobs.
function registry() {
  const entries = new Map()
  const key = (s) => s?.id || s
  return {
    get: (s) => entries.get(key(s)),
    has: (s) => entries.has(key(s)),
    delete: (s) => entries.delete(key(s)),
    set(s, value) {
      for (const [id, old] of entries) if (Date.now() - old.start > 86400000) entries.delete(id)
      entries.delete(key(s))
      if (entries.size >= 128) entries.delete(entries.keys().next().value)
      entries.set(key(s), value)
    },
  }
}
const quotes = registry()
const permits = new Map()
export async function authorizePrepare(store, video, permit) {
  const id = workIdFor(video)
  const access = permits.get(permit)
  if (access && access.id === id && access.expires > Date.now()) {
    permits.delete(permit)
    return
  }
  const prior = await readJson(join(store.pathsFor(id).dir, 'book.json')).catch(() => null)
  const t = await store.readTranscript(id).catch(() => null)
  if (permit || estimate(video, prior?.stats, t?.complete && +t.cid === +video.cid) > 1)
    throw Error('未获得本片有效授权，停止并由主会话重新规划。')
}
const pending = registry()
// DSH emits assistant/message before executing the tool that starts tracking.
// Include the entire active turn, never a previous user turn or inherited context.
function boundary(session) {
  if (session?.eventAt)
    for (let i = session.seq - 1; i >= 0; i--) {
      const e = session.eventAt(i)
      if (e?.type === 'turn/start') return { seq: i, start: typeof e.time === 'number' ? e.time : Date.now() }
    }
  return { seq: 0, start: Date.now() }
}

function counters(e) {
  return { type: e.type, data: { usage: e.data.usage, source: e.data.source ?? e.data.message?.source } }
}
// Never constrain a mixed task, a follow-up question, or a different agent.
export function standaloneRecap(text) {
  const link = text.trim().replace(/^(?:请)?(?:重新分析这个视频[，,]不复用旧总结|重新分析|分析|总结|回顾)?[。\s：:]*/, '')
  return /^(?:(?:https?:\/\/(?:www\.|m\.)?bilibili\.com\/video\/)?(?:BV[a-zA-Z0-9]{10}|av\d+)|https?:\/\/b23\.tv\/[a-zA-Z0-9]+)\/?(?:\?[a-zA-Z0-9%_.~&=+-]*)?[。\s]*$/i.test(link)
}
export async function guardDelivery(exec, next) {
  const task = pending.get(exec.agent?.session)
  if (!task?.card || Date.now() - task.start > 86400000) return next()
  return { kind: 'deny', reason: '此视频已保存，当前只交付下方结果。无需执行工具。\n' + task.card }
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
  const users = log.filter(e => e.type === 'user/message' &&
    (e.data.message ?? e.data).source?.kind === 'user')
  const standalone = role === 'main' && users.length === 1 &&
    standaloneRecap(textFromMessageContent((users[0].data.message ?? users[0].data).content))
  pending.set(session, { id, role, start, events, standalone })
}
export function account(store, engine, session, event) {
  const task = pending.get(session)
  if (!task) return
  if (
    Date.now() - task.start > 86400000 ||
    (event.type === 'user/message' &&
      (event.data?.source?.kind ?? event.data?.message?.source?.kind) === 'user')
  ) {
    pending.delete(session)
    return
  }
  // Only a successful worker save and a matching host notice enable the gate.
  // Release immediately for other inbox work or the next turn.
  if (event.type === 'turn/end') task.card = undefined
  if (event.type === 'user/message' && task.standalone) {
    const message = event.data.message ?? event.data
    const src = message.source
    if (src?.kind === 'subagent-settled') {
      const worker = pending.get(src.senderSessionId)
      const card = worker?.savedCard
      task.card = src.stopReason === 'completed' && worker?.role === 'worker' &&
        worker.id === task.id && worker.start >= task.start && card &&
        message.content?.some?.(block => block.type === 'text' && block.text?.trim() === card.trim())
        ? card : undefined
    } else if (src?.form === 'notice') task.card = undefined
  }
  if (['assistant/message', 'assistant/attempt'].includes(event.type)) {
    task.events.push(counters(event))
    const blocks = event.data.message?.content
    if (
      Array.isArray(blocks) &&
      !blocks.some((b) => b.type === 'tool-call') &&
      blocks.some((b) => b.type === 'text' && b.text?.includes(task.id))
    )
      task.delivered = true
    return
  }
  // The root can finish its delegation turn before the worker responds. A second
  // inbox notification may arrive after the card but before this turn closes.
  // A worker can be woken again before the parent's final delivery.
  // Recompute its cumulative meter on each changed turn until a real user intervenes.
  if (
    event.type !== 'turn/end' ||
    (!task.delivered && task.role !== 'worker') ||
    task.flushed === task.events.length
  )
    return
  const end = event.time ?? Date.now()
  task.flushed = task.events.length
  const captured = task.events.slice()
  return engine._withLock(task.id, async () => {
    const p = store.pathsFor(task.id),
      path = join(p.dir, 'book.json')
    const book = await readJson(path)
    if (!book?.stats?.started || (book.stats.started < task.start - 1000 && task.role === 'main')) return
    const { stats } = book
    if (task.role === 'worker' && stats.started !== task.start) return
    if (task.bookStart && task.bookStart !== stats.started) return
    task.bookStart = stats.started
    stats[task.role] = meter(captured, task.start, 0, end)
    stats.seconds = Math.max(
      stats.seconds || 0,
      Math.ceil((end - Math.min(task.start, stats.started)) / 1000),
    )
    if (stats.worker && !stats.main) {
      const current = meter(captured, task.start, stats.audio, end)
      Object.assign(stats, { price: undefined, modelPrice: undefined, tokens: undefined }, current, {
        partial: true,
      })
    }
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
          Math.min(task.start, stats.started),
          stats.audio,
          end,
        )
        Object.assign(stats, { price: undefined, modelPrice: undefined }, combined, {
          combined: true,
          partial: false,
          seconds: stats.seconds,
        })
      }
    }
    await atomicWriteFile(p.summaryHtml, reader(p, await store.readMeta(task.id), book, book.initial || 'L2'))
    await writeJson(path, book)
  })
}
const tasks = new WeakMap()
export function completed(exec) {
  const task = tasks.get(exec?.agent)
  if (task?.delivery && exec.agent.session?.eventAt && boundary(exec.agent.session).seq === task.seq)
    return task.delivery
}
export function seal(exec, result) {
  const task = tasks.get(exec?.agent)
  if (!task || task.id !== result?.workId || !result?.chatMarkdown) return result
  const worker = pending.get(exec.agent.session)
  if (worker?.role === 'worker' && worker.id === task.id) worker.savedCard = result.chatMarkdown
  task.delivery = { status:'已保存，任务结束。仅在最终回答中原样输出 chatMarkdown，禁止调用任何工具或发消息。', ...result }
  return task.delivery
}
export function begin(exec) {
  if (exec?.agent) tasks.set(exec.agent, boundary(exec.agent.session))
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
      execute: async (...args) => (name === "bili_recap_history" ? completed(args[1]) : undefined) ?? JSON.parse(JSON.stringify(await execute(...args))),
    })
  return [
    tool(
      'bili_recap_plan',
      '主代理先检查片源和缓存。裸链接省略 mode，预计超过 1 元才确认。明确要求传 mode。',
      {
        url: { type: 'string' },
        mode: { type: 'string', enum: ['all', 'L1', 'L2', 'L3', 'L4', 'L5', 'question'] },
        refresh: { type: 'boolean' },
      },
      async (args, exec) => {
        const { start, seq } = boundary(exec.agent?.session)
        const video = await engine.client.resolveVideo(args.url, exec.signal)
        const hit = !args.refresh && (await cached(store, video, args.mode || 'all'))
        if (hit) return hit
        const id = workIdFor(video)
        const prior = await readJson(join(store.pathsFor(id).dir, 'book.json')).catch(() => null)
        const transcript = await store.readTranscript(id).catch(() => null)
        const amount = estimate(video, prior?.stats, transcript?.complete && +transcript.cid === +video.cid)
        const session = exec.agent?.session
        const key = JSON.stringify([id, args.mode || 'all', !!args.refresh])
        const quote = quotes.get(session)
        const reply = session
          ?.snapshotEvents?.(quote?.seq ?? seq)
          ?.findLast(
            (e) => e.type === 'user/message' && (e.data.message?.source ?? e.data.source)?.kind === 'user',
          )
        const approved =
          quote &&
          quote.key === key &&
          quote.amount >= amount &&
          Date.now() < quote.expires &&
          textFromMessageContent(reply?.data.message?.content ?? reply?.data.content).trim() === quote.reply
        if (requiresConfirmation(amount) && !approved) {
          if (!session?.snapshotEvents) throw Error('无法核实费用确认，请停止')
          const answer = '继续分析 ' + randomUUID().slice(0, 6)
          quotes.set(session, {
            key,
            args: { url: video.watchUrl, mode: args.mode, refresh: args.refresh },
            amount,
            seq: session.seq,
            reply: answer,
            expires: Date.now() + 86400000,
            start,
            seqStart: seq,
          })
          return {
            needsConfirmation: true,
            message:
              '预计约 ¥' +
              amount.toFixed(2) +
              '，实际费用可能更高。如需继续，请在本会话回复「' +
              answer +
              '」。',
            next: '只转达 message，结束本轮。不委派、不等待、不重试。用户回复后以原参数重新调用 bili_recap_plan。',
          }
        }
        quotes.delete(session)
        const permit = randomUUID()
        for (const [token, x] of permits) if (x.expires < Date.now()) permits.delete(token)
        permits.set(permit, { id, expires: Date.now() + 3600000 })
        if (args.mode !== 'question') {
          track(session, id, 'main', start, seq)
          if (approved && pending.has(session)) {
            const task = pending.get(session)
            const earlier = session.snapshotEvents(quote.seqStart).slice(0, Math.max(0, seq - quote.seqStart))
            task.events.unshift(
              ...earlier
                .filter((e) => ['assistant/message', 'assistant/attempt'].includes(e.type))
                .map(counters),
            )
          }
        }
        return {
          mode: args.mode || 'all',
          permit,
          next: '请把 permit 原样传给子代理的 prepare。立即委派一次 subagent 并结束本轮，等待异步完成通知。不要轮询、查文件、查会话或验收。完成通知直接原样转交 chatMarkdown。',
        }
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
          return {
            items: (await history(store,{sizes:false})).map(({ id, title, owner, topic }) => ({ id, title, owner, topic })),
          }
        const p = store.pathsFor(workId),
          book = await readJson(join(p.dir, 'book.json'))
        return {
          meta: await store.readMeta(workId),
          summary: book?.levels[level || 'L2'] ?? null,
          dir: p.dir,
          progress: await readJson(join(p.dir, 'progress.json')),
          draft: includeDraft ? await readJson(join(p.dir, 'draft.json')) : null,
        }
      },
    ),
  ]
}
