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
// 17 completed runs (Dec 2026): median model cost 0.000923 CNY/s.
// Round up for first use. Short jobs have fixed orchestration costs.
const rates = { asrHour: 0.39, cache: 0.02, output: 4, minimum: 0.18, perSecond: 0.001 }
const modelCost = (input, cache, output) => (input + cache * rates.cache + output * rates.output) / 1e6
export function estimate(video, prior, reused) {
  const seconds = Math.max(0, Number(video.duration) || 0)
  const fallback = Math.max(rates.minimum, seconds * rates.perSecond)
  const measured =
    prior?.input > 0 && prior?.output > 0 && !prior.partial
      ? modelCost(prior.input, prior.cache || 0, prior.output)
      : 0
  const model = Math.max(measured || fallback, rates.minimum)
  const audio = reused ? 0 : (seconds * rates.asrHour) / 3600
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
  const asr = (audio * rates.asrHour) / 3600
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
    const cost = modelCost(input, cache, output)
    stats.modelPrice = money(cost)
    if (Number.isFinite(asr)) stats.price = money(cost + asr)
  }
  return stats
}
