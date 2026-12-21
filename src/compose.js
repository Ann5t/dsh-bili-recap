import { formatTime } from './url.js'

function normalize(ref) {
  return String(ref).replace(/^frame[:_-]?(\d+)$/i, (_, n) => 'frame-' + n.padStart(3, '0'))
}

// Patch by chapter start, including evidence-only edits. Leave other fields untouched.
export function mergeAnalysis(saved, incoming) {
  const { incremental, ...change } = incoming
  if (!incremental) return change
  if (!saved || saved.mode !== change.mode) throw Error('增量保存需要同一模式的草稿或成品')
  const merged = { ...saved, ...change, draft: !!change.draft }
  const byTime = new Map((saved.chapters || []).map((c) => [c.at, c]))
  // Refresh the story's default brief before applying explicit chapter edits.
  const story = byTime.get(saved.focusAt ?? 0)
  if (saved.story && story?.title === '完整讲解' && story.brief === (saved.L1 || saved.L2))
    byTime.set(story.at, { ...story, brief: merged.L1 || merged.L2 })
  for (const c of change.chapters || []) byTime.set(c.at, { ...byTime.get(c.at), ...c })
  return { ...merged, chapters: [...byTime.values()].sort((a, b) => a.at - b.at) }
}

export function compose(meta, a, frames, link) {
  const lookup = new Map(frames.map((f) => [f.id, f]))
  const chapters = (a.chapters || []).map((c) => {
    const evidence = [...new Set((c.evidence || []).map(normalize))]
    const candidates = evidence.map((id) => lookup.get(id)).filter(Boolean)
    // Prefer explicit proof frames. For older chapters use timestamps in the narrative.
    const supplied = Array.isArray(c.figures) ? [...new Set(c.figures.map(normalize))] : []
    // Never discard an invalid reference to make a chapter pass validation.
    // Keep deliberate pairs in model order. For longer sequences show both endpoints.
    const valid = supplied.every((id) => evidence.includes(id) && lookup.has(id))
    const ordered =
      valid && supplied.length > 2
        ? [...supplied].sort((x, y) => lookup.get(x).at - lookup.get(y).at)
        : supplied
    const requested = valid && ordered.length > 2 ? [ordered[0], ordered.at(-1)] : ordered
    const mentioned = candidates
      .filter((f) => f.atLabel && c.detail?.includes(f.atLabel))
      .sort((x, y) => x.at - y.at)
    const chosen = requested.length
      ? requested.map((id) => candidates.find((f) => f.id === id)).filter(Boolean)
      : mentioned.length
        ? [...new Set([mentioned[0], mentioned.at(-1)])]
        : [candidates.find((f) => !f.crop) || candidates[0]].filter(Boolean)
    return {
      ...c,
      evidence,
      figures: requested,
      figure: chosen
        .map(
          (f) =>
            '![' +
            f.atLabel +
            ' ' +
            String(c.title).replace(/[\[\]\n]/g, '') +
            '](' +
            f.file +
            ')\n\n[查看画面 · ' +
            f.atLabel +
            '](' +
            link(f.at) +
            ')',
        )
        .join('\n\n'),
    }
  })
  const L1 = a.L1?.trim() || ''
  const key = chapters.find((c) => c.figure)
  const talk = a.L2?.trim()
  const overview = talk || [L1, ...chapters.map((c) => '- ' + c.brief)].join('\n\n')
  const L2 =
    !key || overview.includes('![')
      ? overview
      : (talk ? [talk, key.figure] : [L1, key.figure, overview.slice(L1.length).trim()])
          .filter(Boolean)
          .join('\n\n')
  const sections = chapters.map((c) =>
    ['### [' + formatTime(c.at) + '](' + link(c.at) + ') ' + c.title, c.brief, c.detail, c.figure]
      .filter(Boolean)
      .join('\n\n'),
  )
  const L4 = sections.length
    ? [talk || L1, ...sections, a.limits ? '## 未确认的内容\n\n' + a.limits : ''].filter(Boolean).join('\n\n')
    : ''
  return { chapters, L1, L2, L4 }
}
