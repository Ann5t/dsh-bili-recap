// Only flag gameplay readouts in a gaming context. Dates, durations and
// percentages in an ordinary lecture are not a scorecard.
export function overviewIssue(text, title = '') {
  if (typeof text !== 'string') return
  const topic = title + ' ' + text
  if (!/游戏|音游|节奏模式|手动演奏|自动演奏|连击|打歌|闯关|关卡|玩家|街机|谱面/.test(topic)) return
  if (
    /破(?:了)?纪录|世界纪录|打破纪录|逆转夺冠|决胜|比分|冲榜|刷分攻略|计分规则|满分挑战|世界排名|得分机制|刷新纪录/.test(
      topic,
    )
  )
    return
  const stat =
    /(?:得分|评分|分数|准确率|命中率|连击|手动成绩|成绩)[^，。！？\n]{0,8}\d|\d[\d,.，]*\s*(?:分(?!钟|秒|之|辨率|段|屏|支|类)|连击|combo)/i
  if (stat.test(text))
    return '总览出现游戏读数。把分数、准确率、连击和模式切换细节留给精读，L2 只讲创意、转折和有趣之处。若成绩直接决定胜负或本就是主题，请注明关键性并传 scoreIsCentral:true。'
}

// Require attribution only when the title itself makes AI recreation central.
// The title is a creator claim, not evidence about how a scene was produced.
export function narrativeIssues(text, title = '') {
  if (typeof text !== 'string' || !text.trim()) return []
  const issues = []
  const ai = /\b(?:gpt|chatgpt|deepseek|gemini|claude|sora)[\d.-]*|(?<![a-z])AI(?![a-z])|人工智能|大模型/i
  const remake = /复刻|还原|重现|重建|重制|再现|复现|重做/
  if (
    ai.test(title) &&
    remake.test(title) &&
    !(ai.test(text) && (remake.test(text) || /搭|做|生成|造|搬进|拼出/.test(text)))
  ) {
    issues.push(
      '标题里 AI 复刻本身是创作背景。用“作者说他用 AI…”之类的短语交代复刻对象，再接现场趣事，勿当成独立验证。',
    )
  }
  if (
    /^(?:最值得(?:转述|看|关注|一提)的是|本视频主要|这支视频主要|论据链是|全片约)|从.{1,12}到.{1,12}的闭环/.test(
      text.trim(),
    )
  )
    issues.push('删掉点评套话，直接从片中一个人做了什么、遇到了什么说起。只改 L2，保留背景和具体结果。')
  return issues
}
