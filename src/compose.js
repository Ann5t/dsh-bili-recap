import { formatTime } from './url.js'

function normalize(ref) {
  return String(ref).replace(/^frame[:_-]?(\d+)$/i, (_, n) => 'frame-' + n.padStart(3, '0'))
}

// Patch by chapter start, including evidence-only edits. Leave other fields untouched.
export function mergeAnalysis(saved, incoming) {
  const { incremental, ...change } = incoming
  if (!incremental) return change
  if (!saved || saved.mode !== change.mode) throw Error('增量保存需要同一模式的草稿或成品')
  const byTime = new Map((saved.chapters||[]).map((c) => [c.at, c]))
  for (const c of change.chapters || []) byTime.set(c.at, { ...byTime.get(c.at), ...c })
  return {
    ...saved,
    ...change,
    draft: !!change.draft,
    chapters: [...byTime.values()].sort((a, b) => a.at - b.at),
  }
}

export function compose(meta, a, frames, link) {
  const lookup = new Map(frames.map((f) => [f.id, f]))
  const chapters = (a.chapters || []).map((c) => {
    const evidence = [...new Set((c.evidence || []).map(normalize))]
    const candidates = evidence.map((id) => lookup.get(id)).filter(Boolean)
    const f = candidates.find((f) => !f.crop) || candidates[0]
    return {
      ...c,
      evidence,
      figure: f
        ? '![' +
          f.atLabel +
          ' ' +
          String(c.title).replace(/[\[\]\n]/g, '') +
          '](' +
          f.file +
          ')\n\n[查看画面 · ' +
          f.atLabel +
          '](' +
          link(f.at) +
          ')'
        : '',
    }
  })
  const L1 = a.L1?.trim() || ''
  const key = chapters.find((c) => c.figure)
  const talk = a.L2?.trim()
  const overview = talk || [L1, ...chapters.map((c) => '- ' + c.brief)].join('\n\n')
  const L2 = !key || overview.includes('![') ? overview
    : (talk ? [talk, key.figure] : [L1, key.figure, overview.slice(L1.length).trim()])
      .filter(Boolean).join('\n\n')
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
