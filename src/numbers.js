// Measurement candidates are coverage hints, not a truth score.
const measurement =
  /([+-]?\d+(?:[,，]\d{3})*(?:\.\d+)?)\s*(个百分点|%|％|万元?|亿元?|倍|℃|°C|μm|µm|nm|mm|cm|km|ms|ns|μs|GHz|MHz|kHz|Hz|kW|mW|W|mA|mV|V|GB|MB|TB|FPS|fps|lp\/mm|dB|帧每秒|摄氏度|毫米|微米|纳米|毫秒|瓦)(?![a-zA-Z])/g
export function chartChecks(segments, duration) {
  const candidates = []
  for (const [i, line] of segments.entries()) {
    const text = line.text || ''
    const measures = text.match(measurement)
    if (!measures) continue
    const at = Number(line.start)
    if (at >= 0 && at < duration) candidates.push({ at, line: i + 1, measures })
  }
  return candidates
}
