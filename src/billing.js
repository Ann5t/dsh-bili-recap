function isOffPeak(start, end) {
  // A holiday can only make a peak interval cheaper. Quote a range when
  // any part of the job could overlap a peak period.
  const cnStart = new Date(start + 8 * 3600000),
    cnEnd = new Date(end + 8 * 3600000)
  const h = cnStart.getUTCHours(),
    h2 = cnEnd.getUTCHours()
  return (
    cnStart.toISOString().slice(0, 10) === cnEnd.toISOString().slice(0, 10) &&
    ([0, 6].includes(cnStart.getUTCDay()) || h >= 18 || h2 < 9 || (h >= 12 && h2 < 14))
  )
}
// Use the last measured run when available. Otherwise scale the measured
// 297 s sample by duration; this is a warning estimate, not a billing cap.
export function estimate(video, prior, reused) {
  const seconds = Math.max(0, Number(video.duration) || 0)
  const model =
    prior?.input >= 0 && prior?.output >= 0
      ? (prior.input + (prior.cache || 0) * 0.02 + prior.output * 4) / 1e6
      : (seconds * 0.1799) / 297
  const audio = reused ? 0 : (seconds * 0.39) / 3600
  const now = Date.now()
  return (model + audio) * (isOffPeak(now, now) ? 1 : 2)
}
export function requiresConfirmation(amount) {
  return amount > 1
}
export function meter(events, start, audio, end = Date.now()) {
  const messages = events.filter((e) => e.type === 'assistant/message')
  const stats = {
    seconds: Math.ceil((end - start) / 1000),
    audio,
    basis: '2026-12-15 DeepSeek Flash 公开价区间，非实付',
  }
  const offPeak = isOffPeak(start, end)
  if (offPeak) stats.basis = '2026-12-15 DeepSeek Flash 空闲时段公开价估算，非实付'
  const money = (n) => '约 ¥' + n.toFixed(4) + (offPeak || n === 0 ? '' : '–' + (2 * n).toFixed(4))
  const asr = (audio * 0.39) / 3600
  if (Number.isFinite(asr)) stats.asrPrice = money(asr)
  if (
    !messages.length ||
    events.some((e) => e.type === 'assistant/attempt') ||
    messages.some((e) => !e.data.usage)
  )
    return stats
  const sum = (k) => messages.reduce((n, e) => n + e.data.usage[k], 0)
  const input = sum('inputTokens'),
    output = sum('outputTokens'),
    cache = sum('cacheReadTokens')
  stats.input = input
  stats.output = output
  if (Number.isFinite(cache)) stats.cache = cache
  const total = messages.reduce(
    (n, { data: { usage: u } }) =>
      n +
      (u.totalTokens ??
        u.inputTokens + u.outputTokens + (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0)),
    0,
  )
  if (Number.isFinite(total)) stats.tokens = total
  if (
    total === input + output + cache &&
    messages.every((e) =>
      /deepseek.*flash/i.test(e.data.source?.model || e.data.message?.source?.model || ''),
    )
  ) {
    const cost = (input + cache * 0.02 + output * 4) / 1e6
    stats.modelPrice = money(cost)
    if (Number.isFinite(asr)) stats.price = money(cost + asr)
  }
  return stats
}
