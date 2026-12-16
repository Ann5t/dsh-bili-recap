let side, layout
function Tab({ useTabInfo, inputActions, sessionId }) {
  const { tab } = useTabInfo()
  const k = 'bili-tab:' + sessionId + ':' + tab.id
  const id = tab.navigation.params?.id || localStorage.getItem(k)
  useEffect(() => {
    if (id) localStorage.setItem(k, id)
  }, [id])
  return id ? <Reader key={id} id={id} inputActions={inputActions} full /> : <History />
}
function Reader({ id, inputActions, full = false }) {
  const [manual, copy] = useState('')
  const [html, set] = useState('')
  const [error, fail] = useState('')
  const frame = useRef(null)
  const key = 'bili:' + id
  useEffect(() => {
    let active = true
    let title = ''
    const fetchReader = async () => {
      try {
        const r = await api('/reader', { id })
        if (!active) return
        title = r.title || ''
        if (r.html) set(r.html)
      } catch (e) {
        if (active) fail(e.message)
      }
    }
    fetchReader()
    const save = (e) => {
      if (e.source !== frame.current?.contentWindow || e.data?.key !== key) return
      if (typeof e.data.quote === 'string') {
        const text = (title || 'B站视频资料') + ' · ' + e.data.quote + ' [' + id + ']'
        if (!inputActions?.insertQuote?.(text)) copy(text)
        return
      }
      if (e.data.state) localStorage.setItem(key, JSON.stringify(e.data.state))
    }
    window.addEventListener('message', save)
    return () => {
      active = false

      window.removeEventListener('message', save)
    }
  }, [id, inputActions])
  function restore() {
    const state = JSON.parse(localStorage.getItem(key) || 'null')
    frame.current?.contentWindow?.postMessage({ key, state: { ...state, more: true } }, '*')
  }
  return error ? (
    <p>{error}</p>
  ) : html ? (
    <div style={{ height: full ? '100%' : '72vh', display: 'flex', flexDirection: 'column' }}>
      {manual && (
        <div>
          复制到需要的会话
          <input readOnly onFocus={(e) => e.target.select()} value={manual} />
          <button onClick={() => copy('')}>关闭</button>
        </div>
      )}
      <iframe
        ref={frame}
        title="视频阅读"
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        onLoad={restore}
        srcDoc={html}
        style={{ width: '100%', flex: 1, minHeight: 0, border: 0, borderRadius: 12 }}
      />
    </div>
  ) : (
    <p>载入阅读记录…</p>
  )
}
// Read only the completed turn's own notices. A model may omit the fence
// or drop the entire card. Return a stable scalar for the host selector.
function recapForTurn(snapshot, turn) {
  if (!turn?.end) return ''
  const closing = turn.data?.get?.('turn-tail')?.closing
  const text = (closing?.blocks || []).filter(b => b.kind === 'text').map(b => b.text).join('\n')
  const token = '(BV[a-zA-Z0-9]{10}-p\\d+__\\d+-\\d+)\\s+(L[1-5])(?:\\s+(cached))?'
  const fence = new RegExp('^\x60\x60\x60bili-recap\\s+' + token + '\\s*\x60\x60\x60', 'm')
  if (fence.test(text)) return ''
  const found = new Set<string>()
  for (const key of snapshot?.locations?.getTurn?.(turn.turn) || []) {
    const node = snapshot.nodes.get(key)
    if (!['context','turn-trigger'].includes(node?.kind)) continue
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
    ? raw[1] + ' ' + raw[2] + (raw[3] ? ' cached' : '') : ''
}

function RecapTail({ turn, useChat, inputActions }) {
  const code = useChat(snapshot => recapForTurn(snapshot, turn))
  return code ? <Card code={code} streaming={false} inputActions={inputActions} /> : null
}

function Card({ code, streaming, children, inputActions }) {
  const [id, mode, reuse] = String(code).trim().split(/\s+/)
  if (streaming || !/^BV\w+-p\d+__\d+-\d+$/.test(id)) return children
  return <Preview key={id} id={id} cached={reuse === 'cached'} mode={mode} inputActions={inputActions} />
}
const link = {
  color: '#4776db',
  background: 'transparent',
  cursor: 'pointer',
  border: 0,
  padding: '6px 0',
  font: 'inherit',
}
function Preview({ id, cached, mode, inputActions }) {
  const [info, set] = useState(null),
    [inline, show] = useState(false)
  useEffect(() => {
    let stop = false,
      timer
    async function load(n = 0) {
      try {
        const r = await api('/reader', { id, preview: true })
        if (stop) return
        set(r)
        if (!cached && r.waiting && n < 12) timer = setTimeout(() => load(n + 1), 2500)
      } catch {
        if (!stop) set({})
      }
    }
    load()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [id, cached])
  function open() {
    try {
      if (side) {
        side.openTab('biliReading', { params: { id } })
        return
      }
    } catch {}
    show(!inline)
  }
  const b = info?.briefs || [],
    s = info?.stats
  return (
    <div style={{ lineHeight: 1.85, overflowWrap: 'anywhere' }}>
      {info ? (
        <>
          {mode !== 'L1' && info.intro?.text ? (
            <>
              <p style={{ whiteSpace: 'pre-line' }}>{info.intro.text}</p>
              {info.intro.url && <a href={info.intro.url} target="_blank" rel="noreferrer">{info.intro.label}</a>}
            </>
          ) : (
            <p>{info.lead || info.summary || b[0]}</p>
          )}
        </>
      ) : (
        '正在读取视频资料…'
      )}
      <button style={link} onClick={open}>
        {inline ? '收起图文' : '查看完整图文 ↗'}
      </button>
      {cached ? (
        <div>
          <small>已复用历史资料 · 未重新分析视频</small>
        </div>
      ) : (
        s && (
          <details style={{ fontSize: 13, opacity: 0.78 }}>
            <summary style={{ cursor: 'pointer' }}>
              {s.combined ? '' : '子代理小计 · '}
              {s.seconds} 秒 · {s.price || '费用未知'}
            </summary>
            {s.tokens ?? '未知'} Token · 主会话 {s.main?.tokens ?? '—'} · 子代理 {s.worker?.tokens ?? '—'}
            <br />
            ASR {s.audio ?? '—'} 秒 · {s.asrPrice}　模型 {s.modelPrice}（含画面）
            <br />
            {s.basis}
          </details>
        )
      )}
      {inline && <Reader id={id} inputActions={inputActions} />}
    </div>
  )
}
function History({ inputActions } = {}) {
  const [items, set] = useState([])
  const [query, search] = useState('')
  const [selected, show] = useState('')
  const [err, fail] = useState('')
  const reload = () =>
    api('/history')
      .then((r) => set(r.items))
      .catch((e) => fail(e.message))
  useEffect(() => {
    reload()
    const refresh = () => { if (!document.hidden) reload() }
    document.addEventListener('visibilitychange',refresh)
    return () => document.removeEventListener('visibilitychange',refresh)
  }, [])
  async function cleanup(r) {
    if (!window.confirm('仅清理当前版本未被文档或证据引用的探索截图？')) return
    try {
      const result = await api('/cleanup', { id: r.id, confirm: 'unused-frames' })
      fail('已清理 ' + result.count + ' 张未引用截图')
      await reload()
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <section className="bili-recap-card">
      <h2>视频资料</h2>
      <input placeholder="标题、主题、UP 主或 BV 号" value={query} onChange={(e) => search(e.target.value)} />
      <button className="bili-recap-btn" onClick={reload}>
        刷新进度
      </button>
      <p>{err}</p>
      {items
        .filter((r) =>
          [r.id, r.title, r.owner, r.topic, r.headings].join(' ').toLowerCase().includes(query.toLowerCase()),
        )
        .map((r) => (
          <div key={r.id} style={{ padding: '10px 0' }}>
            <button className="bili-recap-btn" onClick={() => show(selected === r.id ? '' : r.id)}>
              {r.title}
            </button>
            <div>
              {r.owner} · {r.legacy ? '历史记录' : '图文资料'} · {r.status} · {formatBytes(r.bytes)}
            </div>
            {r.topic && <p>{r.topic}</p>}
            {!r.legacy && side && layout && (
              <button
                style={link}
                onClick={() => {
                  try {
                    layout.selectPanel(null)
                    // The right surface mounts only after the conversation is visible.
                    const openWhenMounted = (remaining) => {
                      if (!side) return
                      try {
                        side.openTab('biliReading', { params: { id: r.id } })
                      } catch {
                        if (remaining > 0) requestAnimationFrame(() => openWhenMounted(remaining - 1))
                        else layout?.selectPanel(PANEL_ID)
                      }
                    }
                    requestAnimationFrame(() => openWhenMounted(12))
                  } catch {
                    show(r.id)
                    fail('请在会话中打开侧栏，当前已展开正文')
                  }
                }}
              >
                在当前会话阅读 ↗
              </button>
            )}
            {selected === r.id && r.canClean && (
              <button className="bili-recap-btn" onClick={() => cleanup(r)}>
                清理未引用截图
              </button>
            )}
            {selected === r.id ? <Reader id={r.id} inputActions={inputActions} /> : null}
          </div>
        ))}
    </section>
  )
}
