import { stageTotals } from './timing.js'
import { hasTruncatedAsr } from './media-utils.js'
import { meter, estimate, requiresConfirmation } from './billing.js'
export { meter, estimate, requiresConfirmation }
import { createHash, randomUUID } from 'node:crypto'
import { textFromMessageContent } from './bilibili.js'
import { history, cached, readDraft } from './library.js'
import { reader } from './reader.js'
import { recapTitle } from './summary-export.js'
import { readJson, writeJson, workIdFor, atomicWriteFile } from './work-store.js'
import { join } from 'node:path'

function affirmative(text) {
  return /^(?:继续(?:分析|吧)?|可以(?:继续)?|好(?:的|吧)?|确认(?:继续)?|分析吧|同意|行|yes|ok)[。！!，,]*$/i.test(
    text.trim(),
  )
}

const asking = registry()
async function confirmCost(service, exec, question) {
  if (!service?.ask) return
  const { agent, signal } = exec
  const session = agent.session
  if (asking.has(session)) throw Error('已有费用确认等待回答，请勿重复发起。')
  asking.set(session, { start: Date.now() })
  try {
    const result = await service.ask({
      agent,
      signal,
      questions: [
        {
          id: 'recap-cost',
          question,
          options: [{ label: '继续分析' }, { label: '取消' }],
          multiSelect: false,
        },
      ],
    })
    signal?.throwIfAborted()
    const a = result?.answers?.[0]
    if (result?.answers?.length !== 1 || a?.id !== 'recap-cost' || a.skipped) return false
    return a.custom?.trim()
      ? !a.selected?.length && affirmative(a.custom)
      : a.selected?.length === 1 && a.selected[0] === '继续分析'
  } catch (error) {
    signal?.throwIfAborted()
    // Harness rejects the request when the user closes the question group.
    if (error?.code === 'ASK_CANCELLED') return false
    if (error?.code === 'NO_PROVIDER') return
    throw error
  } finally {
    asking.delete(session)
  }
}

export function resumeQuote(session, text) {
  const q = quotes.get(session)
  if (!q) return
  if (!affirmative(text) || Date.now() >= q.expires) {
    quotes.delete(session)
    return
  }
  return q.args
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
function draftKey(session, mode) {
  // Keep the host session identifier out of file names and shared artifacts.
  return createHash('sha256')
    .update(JSON.stringify([session?.id || randomUUID(), mode]))
    .digest('hex')
    .slice(0, 24)
}
async function quoteCost(store, video, mode = 'all') {
  const id = workIdFor(video)
  const prior = await readJson(join(store.pathsFor(id).dir, 'book.json')).catch(() => null)
  const t = await store.readTranscript(id).catch(() => null)
  const reused = t?.complete && +t.cid === +video.cid && !hasTruncatedAsr(t, video.duration)
  const measured =
    reused &&
    prior?.transcriptRevision === t.revision &&
    !prior?.visualOnly &&
    prior?.stats?.mode === mode &&
    prior.stats.combined
  return estimate(video, measured ? prior.stats : null, reused)
}
export async function authorizePrepare(store, video, permit, session) {
  const access = permits.get(permit)
  if (access?.id === workIdFor(video) && access.expires > Date.now()) {
    permits.delete(permit)
    const amount = await quoteCost(store, video, access.job.mode)
    if (!requiresConfirmation(amount) || amount <= access.amount) return access.job
  }
  if (permit || requiresConfirmation(await quoteCost(store, video)))
    throw Error('未获得本片有效授权，停止并由主会话重新规划。')
  return { mode: 'all', runId: randomUUID(), draftKey: draftKey(session, 'all') }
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
  const link = text
    .trim()
    .replace(/^(?:请)?(?:重新分析这个视频[，,]不复用旧总结|重新分析|分析|总结|回顾)?[。\s：:]*/, '')
  return /^(?:(?:https?:\/\/(?:www\.|m\.)?bilibili\.com\/video\/)?(?:BV[a-zA-Z0-9]{10}|av\d+)|https?:\/\/b23\.tv\/[a-zA-Z0-9]+)\/?(?:\?[a-zA-Z0-9%_.~&=+-]*)?[。\s]*$/i.test(
    link,
  )
}
export async function guardDelivery(exec, next) {
  const stopped = paused(exec, tasks.get(exec.agent)?.id)
  if (stopped) return { kind: 'deny', reason: stopped.next + ' ' + stopped.issues.join(' ') }
  const task = pending.get(exec.agent?.session)
  if (!task?.card || Date.now() - task.start > 86400000) return next()
  return { kind: 'deny', reason: '此视频已保存，当前只交付下方结果。无需执行工具。\n' + task.card }
}
function track(session, id, role, start, seq, job) {
  if (!session?.snapshotEvents) return
  const log = session.snapshotEvents(seq)
  const last = log.findLast((e) => e.type === 'assistant/message')
  const events = log
    .filter(
      (e) => ['assistant/message', 'assistant/attempt'].includes(e.type) && e.data.turn === last?.data.turn,
    )
    .map(counters)
  const users = log.filter(
    (e) => e.type === 'user/message' && (e.data.message ?? e.data).source?.kind === 'user',
  )
  const standalone =
    role === 'main' &&
    users.length === 1 &&
    standaloneRecap(textFromMessageContent((users[0].data.message ?? users[0].data).content))
  pending.set(session, { id, role, start, seq, events, standalone, job })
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
      task.card =
        src.stopReason === 'completed' &&
        worker?.role === 'worker' &&
        worker.id === task.id &&
        (!worker.job || worker.job.runId === task.job?.runId) &&
        worker.start >= task.start &&
        card &&
        message.content?.some?.((block) => block.type === 'text' && block.text?.trim() === card.trim())
          ? card
          : undefined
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
    if (stats.runId && stats.runId !== task.job?.runId) return
    if (task.role === 'worker' && stats.started !== task.start) return
    if (task.bookStart && task.bookStart !== stats.started) return
    task.bookStart = stats.started
    stats[task.role] = meter(captured, task.start, 0, end)
    stats[task.role].stagesMs = session.snapshotEvents
      ? stageTotals(session, session.snapshotEvents(task.seq))
      : ((task.role === 'worker' ? stats.stagesMs : undefined) ?? stageTotals(session, []))
    stats.stagesMs = Object.fromEntries(
      Object.keys(stats[task.role].stagesMs).map((k) => [
        k,
        (stats.worker?.stagesMs?.[k] || 0) + (stats.main?.stagesMs?.[k] || 0),
      ]),
    )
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
const retries = registry()
function revision(exec, id) {
  const session = exec?.agent?.session
  if (!session || !id) return
  const seq = boundary(session).seq
  let row = retries.get(session)
  if (row?.seq !== seq) {
    row = { seq, items: new Map() }
    retries.set(session, row)
  }
  if (!row.items.has(id)) row.items.set(id, { total: 0, consecutive: 0 })
  return row.items.get(id)
}
export function paused(exec, id) {
  return revision(exec, id)?.stop
}
export function reviewSave(exec, id, result) {
  const r = revision(exec, id)
  if (!r || !result.draft || !result.issues?.length) return result
  const key = JSON.stringify([...result.issues].sort())
  r.consecutive = r.key === key ? r.consecutive + 1 : 1
  r.key = key
  if (++r.total < 6 && r.consecutive < 3) return result
  r.stop = {
    workId: id,
    draft: true,
    paused: true,
    issues: result.issues.slice(0, 3).map((x) => String(x).slice(0, 240)),
    next: '本轮反复校验失败，已保留草稿。停止工具调用，向用户说明未通过的检查；下一轮可继续修改。',
  }
  return r.stop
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
  task.delivery = {
    status: '已保存，任务结束。仅在最终回答中原样输出 chatMarkdown，禁止调用任何工具或发消息。',
    ...result,
  }
  return task.delivery
}
export function begin(exec) {
  if (exec?.agent) tasks.set(exec.agent, boundary(exec.agent.session))
}
export function prepared(exec, result, job) {
  const task = tasks.get(exec?.agent)
  if (task) track(exec.agent.session, result.workId, 'worker', task.start, task.seq, job)
  if (task) Object.assign(task, { id: result.workId, reused: result.transcriptReused, job })
}
export async function finish(exec, store, id) {
  const task = tasks.get(exec?.agent)
  if (!task || task.id !== id) throw Error('请先在当前任务准备该视频。')
  const t = await store.readTranscript(id)
  const events = exec.agent.session?.snapshotEvents?.(task.seq) || []
  const stats = meter(events, task.start, task.reused || t.source === 'subtitle' ? 0 : t.asrSeconds)
  stats.stagesMs = stageTotals(exec.agent.session, events)
  stats.started = task.start
  stats.frames = (await store.readFrames(id)).length
  stats.runId = task.job?.runId
  stats.mode = task.job?.mode
  return { job: task.job, stats }
}
export function sessionTools(ctx, engine, store) {
  let questions = ctx.inject ? undefined : ctx.userQuestions
  ctx.inject?.(['userQuestions'], (scope) => {
    questions = scope.userQuestions
    return () => {
      questions = undefined
    }
  })
  const tool = (name, description, properties, execute) =>
    ctx.tools.register({
      name,
      description,
      parameters: { type: 'object', properties, additionalProperties: false },
      output: { schema: { type: 'object' }, render: (_, v) => [{ type: 'text', text: JSON.stringify(v) }] },
      execute: async (...args) =>
        (name === 'bili_recap_history' ? completed(args[1]) : undefined) ??
        JSON.parse(JSON.stringify(await execute(...args))),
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
        const id = workIdFor(video)
        const mode = args.mode || 'all'
        const hit =
          !args.refresh &&
          mode !== 'question' &&
          (await engine._withLock(id, () => cached(store, video, mode)))
        if (hit) {
          quotes.delete(exec.agent?.session)
          return hit
        }
        const amount = await quoteCost(store, video, mode)
        const session = exec.agent?.session
        const key = JSON.stringify([id, args.mode || 'all', !!args.refresh])
        const quote = quotes.get(session)
        const replies = session
          ?.snapshotEvents?.(quote?.seq ?? seq)
          ?.filter(
            (e) => e.type === 'user/message' && (e.data.message?.source ?? e.data.source)?.kind === 'user',
          )
        const reply = replies?.length === 1 ? replies[0].data : undefined
        const content = reply?.message?.content ?? reply?.content
        const approved =
          quote &&
          quote.key === key &&
          quote.amount >= amount &&
          Date.now() < quote.expires &&
          (typeof content === 'string' ||
            (Array.isArray(content) && content.length === 1 && content[0]?.type === 'text')) &&
          affirmative(textFromMessageContent(content))
        if (requiresConfirmation(amount) && !approved) {
          if (!session?.snapshotEvents) throw Error('无法核实费用确认，请停止')
          quotes.delete(session)
          const question =
            (video.title ? '《' + recapTitle(video) + '》' : '这条视频') +
            '预计花费 ¥' +
            amount.toFixed(2) +
            '，实际费用可能更高。继续分析吗？'
          const decision = await confirmCost(questions, exec, question)
          if (decision === false)
            return {
              cancelled: true,
              message: '已取消，本次没有启动视频分析。',
              next: '只回复 message，结束本轮。',
            }
          if (decision === undefined) {
            quotes.set(session, {
              key,
              args: { url: video.watchUrl, mode: args.mode, refresh: args.refresh },
              amount,
              seq: session.seq,
              expires: Date.now() + 86400000,
              start,
              seqStart: seq,
            })
            return {
              needsConfirmation: true,
              message: question + ' 回复「继续」或「取消」即可。',
              next: '只转达 message，结束本轮。不委派、不等待、不重试。用户确认后以原参数重新调用 bili_recap_plan。',
            }
          }
        }
        quotes.delete(session)
        const permit = randomUUID()
        for (const [token, x] of permits) if (x.expires < Date.now()) permits.delete(token)
        const job = { mode, runId: randomUUID(), draftKey: draftKey(session, mode) }
        permits.set(permit, { id, amount, job, expires: Date.now() + 3600000 })
        if (args.mode !== 'question') {
          track(session, id, 'main', start, seq, job)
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
          next: '请把 permit 原样传给子代理的 prepare。成功委派一次 subagent 后只说“视频正在后台分析，结果会发到这里。你可以先做别的。”并结束本轮。不要轮询、查文件、查会话或验收。完成通知直接原样转交 chatMarkdown。',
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
      async ({ workId, level, includeDraft }, exec) => {
        if (!workId)
          return {
            items: (await history(store, { sizes: false })).map(({ id, title, owner, topic, version }) => ({
              id,
              title,
              owner,
              topic,
              version,
            })),
          }
        const p = store.pathsFor(workId),
          book = await readJson(join(p.dir, 'book.json'))
        const task = tasks.get(exec?.agent) ?? pending.get(exec?.agent?.session)
        const key = task?.id === workId ? task.job?.draftKey : draftKey(exec?.agent?.session, level || 'all')
        return {
          meta: await store.readMeta(workId),
          summary: book?.levels[level || 'L2'] ?? null,
          dir: p.dir,
          progress: await readJson(join(p.dir, 'progress.json')),
          draft: includeDraft ? await readDraft(p, key) : null,
        }
      },
    ),
  ]
}
