import { completionIssue } from './overview.js'
import { chartChecks, missingChecks } from './numbers.js'
import { formatTime } from './url.js'
export function checkAnalysis(meta, a, t, mode) {
  const issues = []
  if (a.structured && ['all', 'L1', 'L2'].includes(mode)) {
    const conflict = completionIssue([a.L1, a.L2].join('。'), a.limits)
    if (conflict) issues.push(conflict)
  }
  if (a.structured && ['all', 'L2'].includes(mode) && Array.from(a.L2?.trim() || '').length > 135)
    issues.push('L2 超过135字。仅改写为最有价值的一个发现和一个例子，保留必要限定，不要截断句子。')
  if (a.structured && ['all', 'L4'].includes(mode) && a.chapters?.length && !a.draft) {
    const gaps = missingChecks(chartChecks(t.segments, meta.duration), a.chapters)
    if (gaps.length && !a.reviewedFigures) {
      issues.push(
        '精读核对遗漏。逐项回看下列原片；可信则按章节 at 补充 detail 和 evidence，注明主体、时期、单位、比较基准。误转写、动画中间值或无法核实时不要照抄，在 limits 解释。核对后传 reviewedFigures:true。' +
          JSON.stringify(gaps.map(({ at, line, spoken }) => ({ at, line, spoken }))),
      )
    }
  }
  return issues
}
export function checkEvidence({ meta, a, chapters, frames, mode, cp, link, issues }) {
  if (a.structured && mode === 'all' && !a.L2?.trim()) issues.push('请补充独立讲解 L2')
  if (a.focusAt != null && (!Number.isFinite(a.focusAt) || a.focusAt < 0 || a.focusAt >= meta.duration))
    issues.push('focusAt 应在视频时间范围内')
  for (const c of chapters) {
    if (a.structured && !c.evidence.length) issues.push('每条要点需引用具体字幕或截图 ' + c.at)
    const claim = [c.brief, c.detail].join(' ')
    const times = c.evidence.map((ref) => frames.find((f) => f.id === ref)?.at).filter(Number.isFinite)
    if (
      a.structured &&
      /(?:画面|镜头|尾声|全片|全程).{0,16}(?:只在|始终|从未|一直没有|只有)/.test(claim) &&
      (new Set(times).size < 3 ||
        (Math.max(...times) - Math.min(...times) > 2 &&
          !times.some((t) => t > Math.min(...times) && t < Math.max(...times))))
    )
      issues.push('区间断言需首中尾三处截图或改写为所见时刻 ' + c.at)
    if (a.structured && /(?:屏幕|画面|界面).{0,15}(?:显示|可见|已完成)/.test(claim) && !times.length)
      issues.push('画面描述需截图支持 ' + c.at)

    if (!c.title?.trim() || !c.brief?.trim()) issues.push('章节缺少标题或简介 ' + c.at)
    if (a.structured && ['all', 'L4'].includes(mode) && !c.detail?.trim()) issues.push('章节缺少精读 ' + c.at)
  }
  if (a.structured && ['all', 'L4'].includes(mode) && !chapters.length)
    issues.push('请提供至少一条有依据的内容，可用单段讲解、步骤或对照')
  if (a.structured && ['all', 'L4'].includes(mode) && frames.length && !chapters.some((c) => c.figure))
    issues.push('请在章节 evidence 引用有效截图')

  const structured = chapters.map((c) => {
    if (!Number.isFinite(c.at) || c.at < 0 || c.at >= meta.duration) issues.push('章节时间越界')
    if (
      c.figures.length > 2 ||
      c.figures.some((id) => !c.evidence.includes(id) || !frames.some((f) => f.id === id))
    )
      issues.push('章节 ' + c.at + ' 的 figures 必须选自本节 evidence，最多两张有效截图')
    for (const ref of c.evidence || []) {
      if (
        !frames.some((f) => f.id === ref) &&
        !(/^line:\d+$/.test(ref) && cp.read.includes(Number(ref.slice(5)) - 1))
      )
        issues.push('无有效证据 ' + ref)
    }
    return '### [' + formatTime(c.at) + '](' + link(c.at) + ') ' + c.title + '\n\n' + c.brief
  })
  return structured
}
