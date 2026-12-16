// Select chart checks from the whole transcript, including page boundaries.
export function chartChecks(segments, duration) {
  const candidates = []
  for (const [i, line] of segments.entries()) {
    const text = line.text || ''
    if (!/\d+(?:\.\d+)?\s*(?:[%％]|亿|万|倍|个百分点)/.test(text)) continue
    const context = segments.slice(Math.max(0,i-2),i+2).map(s=>s.text).join(' ')
    const weight = (/产能|利用率|满产|负荷/.test(context) && /[%％]/.test(text) ? 6 : 0)
      + (/挣|赚|利润|亏损|扭亏/.test(context) && /万|亿/.test(text) ? 6 : 0)
      + (/同比|环比|增幅|下降|收入|存货/.test(context) ? 2 : 0)
      + (/\d\.\d/.test(text) ? 1 : 0)
    const at = Math.min(duration-0.1,Number(line.start)+(/[%％]/.test(text)?2:0.8))
    if (at>=0) candidates.push({at, weight, line:i+1, spoken:text.slice(0,100)})
  }
  if (candidates.length<5) return []
  const checks=[]
  for(const c of candidates.sort((a,b)=>b.weight-a.weight)){
    if(checks.every(x=>Math.abs(x.at-c.at)>12)) checks.push(c)
    if(checks.length===6) break
  }
  return checks.sort((a,b)=>a.at-b.at)
}

// Coverage only, never infer that a model's number is correct from a match.
function quantities(text) {
  const cleaned = text.replace(/[,，](?=\d{3}(?!\d))/g, '').replace(/(\d)\s+(?=\d{3}\s*[亿万])/g,'$1')
  return Array.from(cleaned.matchAll(/(\d+(?:\.\d+)?)\s*([亿万%％])/g), ([,digits,unit])=>({
    value: Number(digits) * (unit==='亿'?10000:1),
    percent: /[%％]/.test(unit), rounded: !digits.includes('.')
  }))
}
export function missingChecks(checks, chapters) {
  return checks.filter(c=>{
    if(c.weight<6) return false
    const start=chapters.filter(x=>x.at<=c.at).sort((a,b)=>b.at-a.at)[0]
    const nearby=chapters.filter(x=>x===start||Math.abs(x.at-c.at)<15||x.evidence?.includes('line:'+c.line))
    const values=quantities(nearby.map(x=>[x.title,x.brief,x.detail].join(' ')).join('\n'))
    const expected=quantities(c.spoken)
    return expected.length===1 && !values.some(v=>v.percent===expected[0].percent &&
      Math.abs(v.value-expected[0].value)<(v.percent&&expected[0].rounded?0.5:0.00001))
  })
}
