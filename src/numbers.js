// Measurement candidates are coverage hints, not a truth score.
const measurement =
  /([+-]?\d+(?:\.\d+)?)\s*(个百分点|%|％|万元?|亿元?|倍|℃|°C|μm|µm|nm|mm|cm|km|ms|ns|μs|GHz|MHz|kHz|Hz|kW|mW|W|mA|mV|V|GB|MB|TB|FPS|fps|lp\/mm|dB|帧每秒|摄氏度|毫米|微米|纳米|毫秒|瓦)(?![a-zA-Z])/g
const aliases = new Map([
  ['％', '%'],
  ['℃', '°C'],
  ['摄氏度', '°C'],
  ['毫米', 'mm'],
  ['微米', 'μm'],
  ['µm', 'μm'],
  ['纳米', 'nm'],
  ['毫秒', 'ms'],
  ['瓦', 'W'],
  ['FPS', 'fps'],
  ['帧每秒', 'fps'],
])
function quantities(text) {
  const cleaned = text.replace(/[,，](?=\d{3}(?!\d))/g, '').replace(/(\d)\s+(?=\d{3}\s*[亿万])/g, '$1')
  return Array.from(cleaned.matchAll(measurement), ([, digits, unit]) => ({
    value: Number(digits) * (unit.startsWith('亿') ? 10000 : 1),
    unit: /^[亿万]/.test(unit) ? '万' : aliases.get(unit) || unit,
    rounded: !digits.includes('.'),
  }))
}

export function chartChecks(segments, duration) {
  const candidates = []
  for (const [i, line] of segments.entries()) {
    const text = line.text || ''
    const measures = quantities(text)
    if (!measures.length) continue
    const at = Math.min(duration - 0.1, Number(line.start) + 0.8)
    if (!(at >= 0)) continue
    const weight = 6 + Math.min(3, measures.length - 1) + (measures.some((x) => !x.rounded) ? 1 : 0)
    candidates.push({ at, weight, line: i + 1, spoken: text.slice(0, 400) })
  }
  if (candidates.length < 5) return []
  const checks = []
  // Prefer higher information density, then fill the largest temporal gaps.
  while (checks.length < 6) {
    const rank = (c) =>
      c.weight +
      (checks.length ? Math.min(...checks.map((x) => Math.abs(x.at - c.at))) / Math.max(1, duration) : 0)
    const best = candidates
      .filter((c) => checks.every((x) => Math.abs(x.at - c.at) > 12))
      .sort((a, b) => rank(b) - rank(a))[0]
    if (!best) break
    checks.push(best)
  }
  return checks.sort((a, b) => a.at - b.at)
}

export function missingChecks(checks, chapters) {
  return checks.filter((c) => {
    const expected = quantities(c.spoken)
    if (expected.length !== 1) return false
    const [target] = expected
    const start = chapters.filter((x) => x.at <= c.at).sort((a, b) => b.at - a.at)[0]
    const nearby = chapters.filter(
      (x) => x === start || Math.abs(x.at - c.at) < 15 || x.evidence?.includes('line:' + c.line),
    )
    const values = quantities(nearby.map((x) => [x.title, x.brief, x.detail].join(' ')).join('\n'))
    return !values.some(
      (v) =>
        v.unit === target.unit &&
        Math.abs(v.value - target.value) < (target.unit === '%' && target.rounded ? 0.5 : 0.00001),
    )
  })
}
