// Read only the completed turn's own notices. A model may omit the fence
// or drop the entire card. Return a stable scalar for the host selector.
export function recapForTurn(snapshot, turn) {
  if (!turn?.end) return ''
  const closing = turn.data?.get?.('turn-tail')?.closing
  const text = (closing?.blocks || [])
    .filter((b) => b.kind === 'text')
    .map((b) => b.text)
    .join('\n')
  const token = '(BV[a-zA-Z0-9]{10}-p\\d+__\\d+-\\d+)\\s+(L[1-5])(?:\\s+(cached))?'
  const fence = new RegExp('^\x60\x60\x60bili-recap\\s+' + token + '\\s*\x60\x60\x60', 'm')
  if (fence.test(text)) return ''
  const found = new Set()
  for (const key of snapshot?.locations?.getTurn?.(turn.turn) || []) {
    const node = snapshot.nodes.get(key)
    if (!['context', 'turn-trigger'].includes(node?.kind)) continue
    const { source, content } = node.data
    if (source?.kind !== 'subagent-settled' || source.stopReason !== 'completed') continue
    for (const block of content || []) {
      const m = block.type === 'text' && block.text?.match(fence)
      if (m) found.add(m[1] + ' ' + m[2] + (m[3] ? ' cached' : ''))
    }
  }
  if (found.size) return found.size === 1 ? [...found][0] : ''
  // Older history may retain only the bare card line and artifact links.
  const raw = text.trim().match(new RegExp('^' + token + '[ \\t]*(?:\\r?\\n|$)'))
  if (!raw || !text.includes('summary.html')) return ''
  const [base, version] = raw[1].split('__')
  return text.includes('/' + base + '/versions/' + version + '/summary.html')
    ? raw[1] + ' ' + raw[2] + (raw[3] ? ' cached' : '')
    : ''
}
