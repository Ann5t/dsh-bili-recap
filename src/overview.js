export function senderIssue(analysis, mode, meta, transcript) {
  const levels = mode === 'all' ? ['L1', 'L2'] : [mode]
  const sender = /(?:朋友|好友)(?:刚刚?|刚才|给我|私信|又){0,2}(?:发来|发给|发了|转发|分享给)/
  const affected = levels.filter((level) => {
    const match = sender.exec(analysis[level])
    return match && /^\s*(?:我(?:的)?|有)?(?:一?[个位]|好|老)?$/.test(match.input.slice(0, match.index))
  })
  if (!affected.length) return
  if ([meta.title, meta.pageTitle, meta.description].some((text) => sender.test(text))) return
  if (transcript.segments.some((s) => sender.test(s.text))) return
  if (analysis.chapters?.some((c) => c.evidence?.some((ref) => /^frame/.test(ref)) && sender.test(c.detail)))
    return
  return (
    affected.join('、') +
    ' 中的转发情节缺少原片依据。请直接写视频内容，若来自画面请在精读中说明并引用对应截图。'
  )
}

// Narrow check for a completion claim contradicted by the author's own caveat.
export function completionIssue(text, limits) {
  if (!text || !limits) return
  for (const action of ['导出', '保存', '下载', '上传', '安装', '部署', '支付', '提交', '生成']) {
    if (
      !limits
        .split(/[。；\n]/)
        .some(
          (part) =>
            part.includes(action) &&
            /未(?:能|经)?(?:展示|显示|出现|见|确认|验证|核实)|没有(?:展示|出现|显示)|无法确认|是否成功|仅展示/.test(
              part,
            ),
        )
    )
      continue
    for (const part of text.split(/[，。；！？\n]/)) {
      if (/未|没有|不确定|能否|是否|据称|自述|声称|作者说|设置|选项|配置|尝试/.test(part)) continue
      if (
        (part.includes(action) && /成功|完成|已经|已将|了(?:文件|结果|成品)|完毕/.test(part)) ||
        (/导出|保存|下载/.test(action) && /打包.{0,6}(?:存|带|发送|分享)/.test(part))
      )
        return '简述中的“' + part + '”比 limits 更肯定。只写实际展示的步骤，或明确归属，勿断言操作完成。'
    }
  }
}
