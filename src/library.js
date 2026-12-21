import { checkAnalysis, checkEvidence } from './validation.js'
import { randomUUID } from 'node:crypto'
import { hasTruncatedAsr } from './media-utils.js'
import { mkdir, readdir, readFile, copyFile, stat, lstat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  atomicWriteFile,
  ensureTranscriptText,
  readJson,
  writeJson,
  baseId,
  workIdFor,
} from './work-store.js'
import {
  buildSummaryMarkdown,
  buildSummaryFileLinks,
  formatLocalTime,
  MAX_EMBEDDED_IMAGE_BYTES,
  markdownToStaticHtml,
  recapTitle,
} from './summary-export.js'
import { compose, mergeAnalysis } from './compose.js'
import { hasTimeline, reader } from './reader.js'
import { commitPublication, recoverPublication } from './publication.js'

const file = (p, name) => join(p.dir, name + '.json')
const draftFile = (p, key) => file(p, key ? 'draft-' + key : 'draft')
export const readDraft = (p, key) => readJson(draftFile(p, key))
const revision = (value) => (value ? (value.revision ?? 'legacy') : null)

export async function openDraft(p, job, transcriptRevision) {
  if (!job) return !!(await exists(draftFile(p)))
  let draft = await readDraft(p, job.draftKey)
  if (!draft) {
    const legacy = await readDraft(p)
    if (legacy?.a?.mode === job.mode) {
      draft = legacy
      job.draftKey = undefined
    }
  }
  job.draftRevision = revision(draft)
  job.bookRevision = revision(await readJson(file(p, 'book')))
  job.transcriptRevision = transcriptRevision
  return !!draft && draft.transcriptRevision === transcriptRevision
}
export const checkpoint = (p) => readJson(file(p, 'checkpoint'), { read: [] })
const historicalFinal = new Set(['完成', '视觉版已交付 · 语音未核验'])
function isDelivered(state) {
  return state?.phase ? state.phase === 'delivered' : historicalFinal.has(state?.status)
}
export async function progress(p, status, phase) {
  const path = file(p, 'progress')
  if (phase === 'materials' && isDelivered(await readJson(path))) return
  await writeJson(path, { status, phase, time: Date.now() })
}
async function canClean(p, id, book, state) {
  return Boolean(
    isDelivered(state) &&
    id.includes('__') &&
    book &&
    !book.legacy &&
    !(await readdir(p.dir)).some((name) => /^draft(?:-[a-f0-9]{24})?\.json$/.test(name)),
  )
}
const exists = (path) =>
  stat(path).then(
    (s) => s.isFile() && s.size > 0,
    () => false,
  )
const entries = (dir) => readdir(dir).catch(() => [])
const validImage = (path) => /^images\/frame-[\w-]+\.jpg$/.test(path)

export async function availableFrames(store, id, frames) {
  frames ??= await store.readFrames(id)
  if (!frames.length) return []
  const p = store.pathsFor(id)
  if (!(await lstat(p.images).catch(() => null))?.isDirectory()) return []
  const available = []
  const check = async (frame) => {
    if (!validImage(frame?.file)) return
    const info = await lstat(join(p.dir, frame.file)).catch(() => null)
    if (info?.isFile() && info.size > 0 && info.size <= MAX_EMBEDDED_IMAGE_BYTES) return frame
  }
  const batchSize = 16
  for (let i = 0; i < frames.length; i += batchSize) {
    const batch = await Promise.all(frames.slice(i, i + batchSize).map(check))
    available.push(...batch.filter(Boolean))
  }
  return available
}

// Only load a referenced, local frame. Never contact a cover CDN while browsing
// history or return the full set of embedded images just to show a thumbnail.
export async function previewFrame(p, book) {
  if (!Array.isArray(book?.images) || !book.images.length) return
  if (!(await lstat(p.images).catch(() => null))?.isDirectory()) return
  const focus = book.analysis?.focusAt
  const byFocus = Array.isArray(book.chapters)
    ? book.chapters.filter((c) => typeof c?.figure === 'string')
    : []
  if (Number.isFinite(focus)) byFocus.sort((a, b) => Math.abs(a.at - focus) - Math.abs(b.at - focus))
  const frames = new Set(book.images.filter(validImage))
  const first = byFocus.map((c) => c.figure?.match(/\]\((images\/frame-[\w-]+\.jpg)\)/)?.[1])
  for (const file of new Set([...first.filter((f) => frames.has(f)), ...frames])) {
    const path = join(p.dir, file)
    const info = await lstat(path).catch(() => null)
    if (!info?.isFile() || info.size < 3 || info.size > 384 * 1024) continue
    const bytes = await readFile(path).catch(() => null)
    if (bytes?.[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
      return 'data:image/jpeg;base64,' + bytes.toString('base64')
  }
}

export async function migrate(store, video) {
  const old = baseId(video),
    id = workIdFor(video)
  if (await store.readMeta(id)) return
  const meta = await store.readMeta(old)
  if (!meta || workIdFor(meta) !== id) return
  const t = await store.readTranscript(old)
  if (!t || +t.cid !== +video.cid) return
  const p = store.pathsFor(id),
    src = store.pathsFor(old)
  await store.writeMeta(id, { ...meta, workId: id })
  await store.writeTranscript(id, { ...t, workId: id })
  const frames = []
  for (const f of await store.readFrames(old)) {
    if (!validImage(f.file) || !(await exists(join(src.dir, f.file)))) continue
    await copyFile(join(src.dir, f.file), join(p.dir, f.file))
    frames.push({ ...f, legacy: true })
  }
  await store.writeFrames(id, frames)
  if (await exists(src.summaryMd)) {
    const dir = join(p.dir, 'levels', 'L4')
    await mkdir(dir, { recursive: true })
    const legacy = await readFile(src.summaryMd, 'utf8')
    await atomicWriteFile(join(dir, 'legacy.md'), legacy.replaceAll('](images/', '](../../images/'))
    await copyFile(src.summaryMd, p.summaryMd)
    if (await exists(src.summaryHtml)) await copyFile(src.summaryHtml, p.summaryHtml)
    await writeJson(file(p, 'book'), { legacy: true, levels: { L4: await readFile(src.summaryMd, 'utf8') } })
  }
}

export function previewText(book, level) {
  const text = book?.levels?.[level]
  return book?.visualOnly ? text?.replace(/^>\s+/, '') : text
}

export async function history(store, { sizes = true, forReader = false } = {}) {
  const items = []
  for (const base of await entries(store.root)) {
    if (!/^BV[a-zA-Z0-9]+-p\d+$/.test(base)) continue
    const versions = await entries(join(store.dirFor(base), 'versions'))
    const group = []
    for (const id of [base, ...versions.filter((v) => /^\d+-\d+$/.test(v)).map((v) => base + '__' + v)]) {
      const p = store.pathsFor(id)
      const meta = await store.readMeta(id).catch(() => null)
      if (!meta) continue
      const { owner, watchUrl, createdAt, fetchedAt } = meta
      const book = await readJson(file(p, 'book')).catch(() => null)
      const state = await readJson(file(p, 'progress')).catch(() => null)
      group.push({
        id,
        title: recapTitle(meta),
        owner,
        watchUrl,
        createdAt,
        fetchedAt,
        topic: previewText(book, 'L1')?.slice(0, 160),
        headings: Array.isArray(book?.chapters) ? book.chapters.map((c) => c?.title).join(' ') : undefined,
        ...(forReader && {
          duration: meta.duration,
          hasPreview: !!book?.images?.length,
          chapters: hasTimeline(book) ? book.chapters.map(({ at, title }) => ({ at, title })) : [],
          legacyStarts: book?.legacyStarts,
        }),
        legacy: !id.includes('__') || !!book?.legacy,
        levels: Object.keys(book?.levels || {}),
        readable:
          book?.legacy || !book?.levels
            ? await exists(p.summaryHtml)
            : Object.values(book.levels).some((value) => typeof value === 'string' && value.trim()),
        status: state?.status,
        canClean: await canClean(p, id, book, state),
        bytes: sizes ? await usage(p.dir) : undefined,
      })
    }
    if (group.length > 1) {
      const seen = new Set()
      for (const item of group) {
        const time = formatLocalTime(item.createdAt || item.fetchedAt)
        const source = item.id.split('__')[1]
        item.version = time ? time + ' 收录' : ''
        if (source && (!time || seen.has(time)))
          item.version = [item.version, '片源 ' + source].filter(Boolean).join(' · ')
        seen.add(time)
      }
    }
    items.push(...group)
  }
  return items.sort((a, b) => String(b.fetchedAt).localeCompare(String(a.fetchedAt)))
}
async function usage(dir) {
  let n = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'versions' || entry.isSymbolicLink()) continue
    const path = join(dir, entry.name)
    n += entry.isDirectory()
      ? await usage(path)
      : await stat(path).then(
          (s) => s.size,
          () => 0,
        )
  }
  return n
}
export function reply(p, id, mode = 'L2') {
  const fileLinks = buildSummaryFileLinks(p.summaryMd, p.summaryHtml)
  return {
    workId: id,
    fileLinks,
    chatMarkdown: '```bili-recap\n' + id + ' ' + mode + '\n```\n\n' + fileLinks,
  }
}
export async function cached(store, video, mode) {
  const id = workIdFor(video),
    p = store.pathsFor(id)
  await recoverPublication(p)
  const book = await readJson(file(p, 'book')).catch(() => null)
  if (!book?.levels || book.visualOnly || book.legacy || book.draft || !Array.isArray(book.images)) return
  const keys = Object.keys(book.levels)
  if (keys.some((k) => !/^L[1-5]$/.test(k) || typeof book.levels[k] !== 'string' || !book.levels[k].trim()))
    return
  if (mode === 'all' ? keys.length !== 5 : !keys.includes(mode)) return
  const initial = book.initial || (keys.includes('L2') ? 'L2' : keys[0])
  if (!keys.includes(initial)) return
  const t = await store.readTranscript(id).catch(() => null)
  if (
    !t?.complete ||
    t.revision !== book.transcriptRevision ||
    +t.cid !== +video.cid ||
    !Array.isArray(t.segments) ||
    hasTruncatedAsr(t, video.duration)
  )
    return
  const meta = await store.readMeta(id).catch(() => null)
  if (
    !meta ||
    meta.workId !== id ||
    baseId(meta) !== baseId(video) ||
    +meta.cid !== +video.cid ||
    Math.round(meta.duration * 1000) !== Math.round(video.duration * 1000)
  )
    return
  for (const frame of book.images) if (!validImage(frame) || !(await exists(join(p.dir, frame)))) return
  const current = { title: video.title, cover: video.cover, owner: video.owner }
  if (video.pageTitle) current.pageTitle = video.pageTitle
  if (video.pageCount) current.pageCount = video.pageCount
  if (Object.entries(current).some(([key, value]) => meta[key] !== value)) {
    Object.assign(meta, current)
    await store.writeMeta(id, meta)
  }
  await ensureTranscriptText(p.transcriptText, meta, t)
  await writeMarkdown({ p, meta, t, book, initial })
  await atomicWriteFile(p.summaryHtml, reader(p, meta, book, initial))
  const result = reply(p, id, mode === 'all' ? 'L2' : mode)
  result.chatMarkdown = result.chatMarkdown.replace('\n```', ' cached\n```')
  return result
}

// Only pre-0.4 drafts used user-facing messages as identifiers.
export function isSpeechDraft(draft) {
  return (
    draft?.code === 'AUDIO_UNAVAILABLE' ||
    (!draft?.code && draft?.issues?.length === 1 && draft.issues[0] === '语音处理失败，视觉结果为草稿')
  )
}
function normalizeAnalysis(saved, meta, prior, visualOnly, a, body) {
  if (a.incremental) {
    const draft = saved && Boolean(saved.visualOnly || isSpeechDraft(saved)) === visualOnly ? saved : null
    // The worker may send only the changed fields. Inherit the current
    // draft's mode, never infer one from a previously published book.
    if (a.mode === undefined && draft?.a?.mode) a = { ...a, mode: draft.a.mode }
    a = mergeAnalysis(draft?.a || prior?.analysis, a)
    body = ''
  }
  // Canonicalize model transport variants before validation, drafts and rendering.
  if (Array.isArray(a.limits) && a.limits.every((x) => typeof x === 'string'))
    a = {
      ...a,
      limits: a.limits
        .map((x) => x.trim())
        .filter(Boolean)
        .join('\n\n'),
    }
  if (a.limits != null && typeof a.limits !== 'string')
    return { draft: true, issues: ['limits 只接受文字或文字列表，请修正后重新提交完整内容'] }
  const mode = a.mode || 'L4'
  const link = (at) => meta.watchUrl + (meta.watchUrl.includes('?') ? '&' : '?') + 't=' + Math.floor(at)
  if (a.story?.trim() && !a.chapters?.length) {
    a = {
      ...a,
      chapters: [
        { at: a.focusAt ?? 0, title: '完整讲解', brief: a.L1 || a.L2, detail: a.story, evidence: a.evidence },
      ],
    }
  }
  return { analysis: a, body, link, mode }
}

async function writeMarkdown({ p, meta, t, book, initial, selected, write = atomicWriteFile }) {
  const missingOnly = !selected
  const md = (content) => buildSummaryMarkdown({ meta, transcript: t, body: content })
  for (const [key, value] of Object.entries(selected || book.levels)) {
    const dir = join(p.dir, 'levels', key)
    const path = join(dir, 'summary.md')
    if (missingOnly && (await exists(path))) continue
    await mkdir(dir, { recursive: true })
    await write(path, md(value).replaceAll('](images/', '](../../images/'))
  }
  if (!missingOnly || !(await exists(p.summaryMd)))
    await write(p.summaryMd, md(book.levels.L4 || book.levels[initial]))
}

export async function publish(store, meta, t, body, a = {}, { job, stats } = {}) {
  const id = meta.workId,
    p = store.pathsFor(id),
    cp = await checkpoint(p)
  await recoverPublication(p)
  const old = await readJson(file(p, 'book'))
  const saved = await readDraft(p, job?.draftKey)
  if (
    job &&
    (job.bookRevision !== revision(old) ||
      job.draftRevision !== revision(saved) ||
      job.transcriptRevision !== t.revision)
  )
    throw Error('该视频的成稿或草稿已更新，未覆盖。请重新准备后再继续。')
  const visualOnly = t.source === 'visual' && t.complete === false && !t.segments.length
  const warning = '仅据画面整理，语音处理失败。口述内容未经核验，请回看原片。'
  const prior = !!old?.visualOnly === visualOnly && old?.transcriptRevision === t.revision ? old : null
  const normalized = normalizeAnalysis(
    saved?.transcriptRevision === t.revision ? saved : null,
    meta,
    prior,
    visualOnly,
    a,
    body,
  )
  if (normalized.draft) return normalized
  const { mode, link } = normalized
  if (job && job.mode !== mode) throw Error('保存层级与本次授权范围不符，请按原请求保存。')
  const frames = await availableFrames(store, id)
  a = normalized.analysis
  body = normalized.body
  const composed = compose(meta, a, frames, link)
  const { chapters } = composed
  const issues = []
  if (a.chapters)
    a = {
      ...a,
      chapters: a.chapters.map((c, i) =>
        Array.isArray(c.figures) ? { ...c, figures: chapters[i].figures } : c,
      ),
    }
  if (!body) body = composed.L4
  const structured = checkEvidence({ meta, a, chapters, frames, mode, cp, link, issues })
  await ensureTranscriptText(p.transcriptText, meta, t)
  const all = {
    L1: composed.L1,
    L2: composed.L2,
    L3: structured.join('\n\n'),
    L4: body,
    L5:
      (await readFile(p.transcriptText, 'utf8')) +
      '\n\n' +
      frames.map((f) => '![' + f.atLabel + '](' + f.file + ')').join('\n\n'),
  }
  const selected = mode === 'all' ? all : { [mode]: all[mode] || (['L1', 'L2'].includes(mode) ? body : '') }
  if (!['all', 'L1', 'L2', 'L3', 'L4', 'L5'].includes(mode)) throw Error('无效阅读层级')
  issues.unshift(...checkAnalysis({ a, mode, meta, transcript: t, chapters, selected }))
  if (Object.values(selected).some((s) => !s?.trim())) issues.push('缺少请求层级内容')
  if (mode !== 'L5' && cp.read.length < t.segments.length) issues.push('转写未全部提供，请继续分页读取')
  if (!t.complete && !visualOnly) issues.push('转写不完整')
  if (visualOnly && !frames.length) issues.push('语音处理失败，请提供截图证据')
  if (visualOnly && chapters.some((c) => !c.evidence.some((id) => frames.some((f) => f.id === id))))
    issues.push('视觉版每节都需要有效截图证据')
  if (!frames.length && /(已(?:经)?(?:核验|查看|检查)画面|画面(?:核验|确认)显示|截图显示)/.test(body))
    issues.push('未提供实际画面')
  if (t.source === 'visual' && !frames.length) issues.push('需要先探索画面')
  if ((mode === 'all' || mode === 'L4') && body.length < 20) issues.push('精读正文过短')
  const text = Object.values(selected).join('\n') + '\n' + chapters.map((c) => c.detail).join('\n')
  for (const [, at] of text.matchAll(/[?&]t=(-?[\d.]+)/g))
    if (!(Number(at) >= 0 && Number(at) < meta.duration)) issues.push('链接时间越界')
  const imagePaths = (md) => [...md.matchAll(/!\[[^\]]*\]\(<?([^\s)>]+)/g)].map((m) => m[1])
  const images = imagePaths(text)
  for (const img of images) if (!frames.some((f) => f.file === img)) issues.push('无效截图 ' + img)
  if (markdownToStaticHtml(text, { outputDir: p.dir }).missingImages.length) issues.push('存在不可用图片')
  if (issues.length || a.draft) {
    const next = randomUUID()
    await writeJson(draftFile(p, job?.draftKey), {
      revision: next,
      transcriptRevision: t.revision,
      a,
      body,
      issues,
      visualOnly,
      code: a.draft ? 'IN_PROGRESS' : 'VALIDATION',
    })
    if (job) job.draftRevision = next
    await progress(p, '草稿 · ' + issues.join(' '))
    return {
      draft: true,
      issues,
      next:
        '传 analysis.mode=' +
        mode +
        '、analysis.incremental=true 和需修改的字段（章节按 at 定位），无需重传其他字段或正文。',
    }
  }
  if (visualOnly) {
    for (const key of Object.keys(selected)) selected[key] = '> ' + warning + '\n\n' + selected[key]
    if (a.L2 && !a.L2.startsWith(warning)) a = { ...a, L2: warning + '\n' + a.L2 }
  }
  const levels = mode === 'all' ? selected : { ...prior?.levels, ...selected }
  const keepTimeline = !selected.L4 && prior?.levels?.L4
  const book = {
    revision: randomUUID(),
    transcriptRevision: t.revision,
    levels,
    visualOnly,
    analysis:
      mode === 'all'
        ? a
        : {
            ...a,
            L2: mode === 'L2' ? a.L2 : prior?.analysis?.L2,
            focusAt: mode === 'L2' ? a.focusAt : prior?.analysis?.focusAt,
            limits: keepTimeline ? prior?.analysis?.limits : a.limits,
          },
    chapters: keepTimeline ? prior.chapters : chapters,
    // A pre-upgrade bookmark contains just an index, even if the reader has not reopened it yet.
    legacyStarts: old?.legacyStarts ?? (hasTimeline(old) ? old.chapters.map((c) => c.at) : undefined),
    separateOutline:
      mode !== 'all' &&
      !!levels.L3 &&
      !!levels.L4 &&
      (mode === 'L3' || mode === 'L4' || !!prior?.separateOutline),
    images: [...new Set(Object.values(levels).flatMap(imagePaths))],
    legacy: !!prior?.legacy && !selected.L4,
    stats: stats && { ...stats, frames: frames.length },
  }
  const initial = mode === 'all' ? 'L2' : mode
  book.initial = initial
  await commitPublication(p, book, selected, async (write) => {
    await writeMarkdown({ p, meta, t, book, initial, selected, write })
    await write(p.summaryHtml, reader(p, meta, book, initial))
  })
  await rm(draftFile(p, job?.draftKey), { force: true })
  await progress(p, visualOnly ? '视觉版已交付 · 语音未核验' : '完成', 'delivered')
  return {
    ...reply(p, id, initial),
    kind: 'bili-recap-summary-saved',
    ...(visualOnly && { visualOnly, warning }),
    levels: Object.keys(levels),
    htmlPath: p.summaryHtml,
    mdPath: p.summaryMd,
  }
}

export async function clearExploration(store, id) {
  const p = store.pathsFor(id)
  const state = await readJson(file(p, 'progress'))
  const book = await readJson(file(p, 'book'))
  if (!(await canClean(p, id, book, state))) return 0
  const saved = JSON.stringify(book)
  const frames = await store.readFrames(id)
  const keep = []
  for (const f of frames) {
    if (f.legacy || !validImage(f.file) || saved.includes(f.id) || saved.includes(f.file)) {
      keep.push(f)
    } else {
      await rm(join(p.dir, f.file), { force: true })
    }
  }
  await store.writeFrames(id, keep)
  return frames.length - keep.length
}
