const sender =
  /(?:朋友|好友)(?:刚刚?|刚才|给我|私信|又){0,2}(?:把(?:链接|视频))?(?:发来|发给|发了|转发|分享给)/g
const sentObject = /^(?:[一两几\d]?[个条段道张份封]|链接|视频|信息|消息|私信|题|图片|截图|照片|语音|文件)/

function mentionsSender(text, atStart = false) {
  if (typeof text !== 'string') return false
  for (const match of text.matchAll(sender)) {
    const before = text.slice(0, match.index)
    if (atStart && !/^\s*(?:我(?:的)?|有)?(?:一?[个位]|好|老)?$/.test(before)) return false
    if (match[0].endsWith('发了') && !sentObject.test(text.slice(match.index + match[0].length))) continue
    if (/(?:没有|并非|不是)(?:任何|一[个位])?$/.test(before)) continue
    if (/(?:不要|别|勿)(?:随便|轻易)?(?:点开|打开|点击)$/.test(before)) continue
    return true
  }
  return false
}

export function senderIssue({ selected, meta, transcript, chapters }) {
  const affected = ['L1', 'L2'].filter((level) => mentionsSender(selected[level], true))
  if (!affected.length) return
  if ([meta.title, meta.pageTitle, meta.description].some((text) => mentionsSender(text))) return
  if (chapters.some((c) => c.figure && mentionsSender(c.detail))) return
  // Preserve punctuation and break the sentence after a pause longer than one second.
  const subtitles = transcript.segments
    .map(({ start, text }, i, lines) => {
      if (typeof text !== 'string') return '\n'
      return (i && start - lines[i - 1].end <= 1 ? '' : '\n') + text.trim()
    })
    .join('')
  if (mentionsSender(subtitles)) return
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
