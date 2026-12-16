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
