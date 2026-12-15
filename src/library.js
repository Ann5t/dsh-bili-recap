import { mkdir, readdir, readFile, copyFile, stat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteFile, readJson, writeJson, baseId, workIdFor } from './work-store.js'
import { buildSummaryMarkdown, buildSummaryFileLinks, markdownToStaticHtml } from './summary-export.js'
import { formatTime } from './url.js'
import { compose, mergeAnalysis } from './compose.js'
import { reader } from './reader.js'

const file = (p, name) => join(p.dir, name + '.json')
export const checkpoint = (p) => readJson(file(p, 'checkpoint'), { read: [] })
export const progress = (p, status) => writeJson(file(p, 'progress'), { status, time: Date.now() })
const exists = (path) =>
  stat(path).then(
    (s) => s.size > 0,
    () => false,
  )
const entries = (dir) => readdir(dir).catch(() => [])
const validImage = (path) => /^images\/frame-[\w-]+\.jpg$/.test(path)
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

export async function history(store) {
  const items = []
  for (const base of await entries(store.root)) {
    if (!/^BV[a-zA-Z0-9]+-p\d+$/.test(base)) continue
    const versions = await entries(join(store.dirFor(base), 'versions'))
    for (const id of [base, ...versions.filter((v) => /^\d+-\d+$/.test(v)).map((v) => base + '__' + v)]) {
      const p = store.pathsFor(id)
      const meta = await store.readMeta(id).catch(() => null)
      if (!meta) continue
      const { title, owner, watchUrl, fetchedAt } = meta
      const book = await readJson(file(p, 'book')).catch(() => null)
      items.push({
        id,
        title,
        owner,
        watchUrl,
        fetchedAt,
        topic: book?.levels?.L1?.slice(0, 160),
        headings: book?.chapters?.map((c) => c.title).join(' '),
        legacy: !id.includes('__') || !!book?.legacy,
        levels: Object.keys(book?.levels || {}),
        status: (await readJson(file(p, 'progress')))?.status,
        bytes: await usage(p.dir),
      })
    }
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
  const book = await readJson(file(p, 'book')).catch(() => null)
  if (!book || book.legacy || book.draft || !(await exists(p.summaryHtml)) || !(await exists(p.summaryMd)))
    return
  if (!(mode === 'all' ? Object.keys(book.levels).length === 5 : book.levels[mode])) return
  const t = await store.readTranscript(id).catch(() => null)
  if (!t?.complete || +t.cid !== +video.cid || !Array.isArray(t.segments)) return
  const meta = await store.readMeta(id).catch(() => null)
  if (!meta) return
  if (meta.title !== video.title || meta.cover !== video.cover || meta.owner !== video.owner) {
    Object.assign(meta, { title: video.title, cover: video.cover, owner: video.owner })
    await store.writeMeta(id, meta)
  }
  for (const k of Object.keys(book.levels)) {
    if (!/^L[1-5]$/.test(k) || !(await exists(join(p.dir, 'levels', k, 'summary.md')))) return
  }
  for (const frame of book.images || []) if (!validImage(frame) || !(await exists(join(p.dir, frame)))) return
  await atomicWriteFile(p.summaryHtml, reader(p, meta, book, book.initial || 'L2'))
  const result = reply(p, id, mode === 'all' ? 'L2' : mode)
  result.chatMarkdown = result.chatMarkdown.replace('\n```', ' cached\n```')
  return result
}

export async function publish(store, meta, t, body, a = {}) {
  const id = meta.workId,
    p = store.pathsFor(id),
    cp = await checkpoint(p)
  const frames = await store.readFrames(id)
  const old = await readJson(file(p, 'book')).catch(() => null)
  if (a.incremental) {
    const draft = await readJson(file(p, 'draft'))
    a = mergeAnalysis(draft?.a || old?.analysis, a)
    body = ''
  }
  const mode = a.mode || 'L4'
  const link = (at) => meta.watchUrl + (meta.watchUrl.includes('?') ? '&' : '?') + 't=' + Math.floor(at)
  const composed = compose(meta, a, frames, link)
  const { chapters } = composed
  if (!body) body = composed.L4
  const issues = []
  if (a.structured && mode === 'all' && !a.L2?.trim()) issues.push('请补充独立讲解 L2')
  if (a.focusAt != null && (!Number.isFinite(a.focusAt) || a.focusAt < 0 || a.focusAt >= meta.duration))
    issues.push('focusAt 应在视频时间范围内')
  for (const c of chapters) {
    if (!c.title?.trim() || !c.brief?.trim()) issues.push('章节缺少标题或简介 ' + c.at)
    if (a.structured && ['all', 'L4'].includes(mode) && !c.detail?.trim()) issues.push('章节缺少精读 ' + c.at)
  }
  if (a.structured && ['all', 'L4'].includes(mode) && !chapters.length) issues.push('需要章节')
  if (a.structured && ['all', 'L4'].includes(mode) && frames.length && !chapters.some((c) => c.figure))
    issues.push('请在章节 evidence 引用有效截图')

  const structured = chapters.map((c) => {
    if (!Number.isFinite(c.at) || c.at < 0 || c.at >= meta.duration) issues.push('章节时间越界')
    for (const ref of c.evidence || []) {
      if (
        !frames.some((f) => f.id === ref) &&
        !(/^line:\d+$/.test(ref) && cp.read.includes(Number(ref.slice(5)) - 1))
      )
        issues.push('无有效证据 ' + ref)
    }
    return '### [' + formatTime(c.at) + '](' + link(c.at) + ') ' + c.title + '\n\n' + c.brief
  })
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
  if (Object.values(selected).some((s) => !s?.trim())) issues.push('缺少请求层级内容')
  if (mode !== 'L5' && cp.read.length < t.segments.length) issues.push('转写未全部提供，请继续分页读取')
  if (!t.complete) issues.push('语音处理失败，视觉结果为草稿')
  if (!frames.length && /(已(?:经)?(?:核验|查看|检查)画面|画面(?:核验|确认)显示|截图显示)/.test(body))
    issues.push('未提供实际画面')
  if (t.source === 'visual' && !frames.length) issues.push('需要先探索画面')
  if ((mode === 'all' || mode === 'L4') && body.length < 20) issues.push('精读正文过短')
  const text = Object.values(selected).join('\n') + '\n' + chapters.map((c) => c.detail).join('\n')
  for (const [, at] of text.matchAll(/[?&]t=(-?[\d.]+)/g))
    if (!(Number(at) >= 0 && Number(at) < meta.duration)) issues.push('链接时间越界')
  const images = [...text.matchAll(/!\[[^\]]*\]\(<?([^\s)>]+)/g)].map((m) => m[1])
  for (const img of images)
    if (!validImage(img) || !frames.some((f) => f.file === img) || !(await exists(join(p.dir, img))))
      issues.push('无效截图 ' + img)
  if (markdownToStaticHtml(text, { outputDir: p.dir }).missingImages.length) issues.push('存在不可用图片')
  if (issues.length || a.draft) {
    await writeJson(file(p, 'draft'), { a, body, issues })
    await progress(p, '草稿 · ' + issues.join(' '))
    return {
      draft: true,
      issues,
      next: '只提交 analysis.incremental=true 和需修改的字段（章节按 at 定位），无需重传其他字段或正文。',
    }
  }
  const levels = mode === 'all' ? selected : { ...old?.levels, ...selected }
  const book = {
    levels,
    analysis: mode === 'all' ? a : {
      ...a,
      L2: mode === 'L2' ? a.L2 : old?.analysis?.L2,
      focusAt: mode === 'L2' ? a.focusAt : old?.analysis?.focusAt,
      limits: a.limits ?? old?.analysis?.limits,
    },
    chapters: chapters.length ? chapters : old?.chapters || [],
    images: [...new Set([...(mode === 'all' ? [] : old?.images || []), ...images])],
    legacy: !!old?.legacy && !selected.L4,
    stats: cp.stats,
  }
  const md = (content) => buildSummaryMarkdown({ meta, transcript: t, body: content })
  for (const [key, value] of Object.entries(selected)) {
    const dir = join(p.dir, 'levels', key)
    await mkdir(dir, { recursive: true })
    await atomicWriteFile(join(dir, 'summary.md'), md(value).replaceAll('](images/', '](../../images/'))
  }
  const initial = mode === 'all' ? 'L2' : mode
  book.initial = initial
  if (old && !old.draft && (await exists(p.summaryHtml)) && (await exists(p.summaryMd))) {
    const prev = join(p.dir, 'previous')
    await mkdir(prev, { recursive: true })
    for (const name of ['summary.html', 'summary.md', 'book.json'])
      await copyFile(join(p.dir, name), join(prev, name))
  }
  await atomicWriteFile(p.summaryMd, md(levels.L4 || selected[initial]))
  await atomicWriteFile(p.summaryHtml, reader(p, meta, book, initial))
  await writeJson(file(p, 'book'), book)
  await rm(file(p, 'draft'), { force: true })
  await progress(p, '完成')
  return {
    ...reply(p, id, initial),
    kind: 'bili-recap-summary-saved',
    levels: Object.keys(levels),
    htmlPath: p.summaryHtml,
    mdPath: p.summaryMd,
  }
}

export async function clearExploration(store, id) {
  const p = store.pathsFor(id)
  if (!id.includes('__') || (await readJson(file(p, 'progress')))?.status !== '完成') return 0
  const book = await readJson(file(p, 'book'))
  if (!book || book.legacy || (await exists(file(p, 'draft')))) return 0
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
