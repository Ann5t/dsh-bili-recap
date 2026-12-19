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
    let state
    try {
      state = JSON.parse(localStorage.getItem(key) || 'null')
    } catch {}
    frame.current?.contentWindow?.postMessage({ key, state: { more: true, ...state } }, '*')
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
function RecapTail({ turn, useChat, inputActions }) {
  const code = useChat((snapshot) => recapForTurn(snapshot, turn))
  return code ? <Card code={code} streaming={false} inputActions={inputActions} /> : null
}

function Card({ code, streaming, children, inputActions }) {
  const [id, mode, reuse] = String(code).trim().split(/\s+/)
  if (streaming || !/^BV\w+-p\d+__\d+-\d+$/.test(id)) return children
  return <Preview key={id} id={id} cached={reuse === 'cached'} mode={mode} inputActions={inputActions} />
}
const link = {
  color: 'color-mix(in srgb, #4776db 68%, var(--dsw-alias-label-primary, currentColor))',
  background: 'transparent',
  cursor: 'pointer',
  border: 0,
  margin: 0,
  padding: '6px 0',
  font: 'inherit',
}
function Preview({ id, cached, mode, inputActions }) {
  const [info, set] = useState(null),
    [inline, show] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let stop = false,
      timer
    async function load(n = 0) {
      try {
        const r = await api('/reader', { id, preview: true })
        if (stop) return
        set(r)
        if (cached || !r.waiting) return
      } catch {
        if (stop) return
        if (n === 0) {
          set({})
          return
        }
        // Keep the readable recap and retry a transient usage refresh on the same schedule.
      }
      if (n < 12) timer = setTimeout(() => load(n + 1), 2500)
    }
    load()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [id, cached, attempt])
  function open() {
    try {
      if (side) {
        side.openTab('biliReading', { params: { id } })
        return
      }
    } catch {}
    show(!inline)
  }
  const intro = mode !== 'L1' ? info?.intro : null
  const brief = intro?.text || info?.lead || info?.summary || info?.briefs?.[0]
  const s = info?.stats
  return (
    <div style={{ lineHeight: 1.85, overflowWrap: 'anywhere' }}>
      <p style={{ whiteSpace: 'pre-line', marginBottom: 4 }}>
        {!info ? '正在读取视频资料…' : brief || '暂时无法读取简述。'}
      </p>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 20px' }}>
        {info && !brief && (
          <button
            type="button"
            style={link}
            onClick={() => {
              set(null)
              retry((n) => n + 1)
            }}
          >
            重新读取简述
          </button>
        )}
        {intro?.url && (
          <a href={intro.url} target="_blank" rel="noreferrer" style={link}>
            {intro.label}
          </a>
        )}
        <button type="button" style={link} onClick={open}>
          {inline ? '收起图文' : '查看完整图文 ↗'}
        </button>
      </div>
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
  const [items, set] = useState(null)
  const [query, search] = useState('')
  const [selected, show] = useState('')
  const [err, fail] = useState('')
  const [notice, notify] = useState('')
  const request = useRef(0)
  const reload = async () => {
    const seq = ++request.current
    try {
      const r = await api('/history')
      if (seq !== request.current) return
      set(r.items)
      fail('')
    } catch (e) {
      if (seq === request.current) fail(e.message)
    }
  }
  useEffect(() => {
    reload()
    const refresh = () => {
      if (!document.hidden) reload()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])
  async function cleanup(r) {
    if (!window.confirm('仅清理当前版本未被文档或证据引用的探索截图？')) return
    try {
      const result = await api('/cleanup', { id: r.id, confirm: 'unused-frames' })
      notify('已清理 ' + result.count + ' 张未引用截图')
      await reload()
    } catch (e) {
      fail(e.message)
    }
  }
  const term = query.trim().toLowerCase()
  const results = (items || []).filter((r) =>
    [r.id, r.title, r.owner, r.topic, r.headings, r.version].join(' ').toLowerCase().includes(term),
  )
  return (
    <section className="bili-recap-card">
      <div className="bili-recap-card-head">
        <h2 className="bili-recap-h2">视频资料</h2>
        <button
          className="bili-recap-btn"
          onClick={() => {
            notify('')
            reload()
          }}
        >
          刷新进度
        </button>
      </div>
      {(items?.length > 0 || query) && (
        <input
          className="bili-recap-input"
          type="search"
          aria-label="搜索视频资料"
          placeholder="标题、分 P、主题、UP 主或 BV 号"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {err && <p role="alert">刷新失败，请重试。{err}</p>}
      {!err && notice && <div role="status">{notice}</div>}
      {!err && !results.length && (
        <div role="status" className="bili-recap-desc">
          {!items ? (
            '正在读取资料…'
          ) : !items.length ? (
            <>
              <p>还没有视频资料。把一条 B 站普通投稿链接发到会话里，回顾会出现在这里。</p>
              <p>
                公开视频无需填写 B 站凭据。DeepSeek 会处理字幕、截图或音频，可能产生费用。预计新增费用超过 ¥1
                时会先询问。
              </p>
              {layout && (
                <button className="bili-recap-btn" onClick={() => layout.selectPanel(null)}>
                  返回会话
                </button>
              )}
            </>
          ) : (
            <>
              没有匹配的视频。
              <button style={link} onClick={() => search('')}>
                清空搜索
              </button>
            </>
          )}
        </div>
      )}
      {results.map((r) => (
        <div key={r.id} style={{ padding: '10px 0', overflowWrap: 'anywhere' }}>
          {r.readable ? (
            <button
              className="bili-recap-btn"
              style={{ maxWidth: '100%', whiteSpace: 'normal', textAlign: 'left' }}
              aria-label={r.version ? r.title + ' · ' + r.version : undefined}
              aria-expanded={selected === r.id}
              onClick={() => show(selected === r.id ? '' : r.id)}
            >
              {r.title}
            </button>
          ) : (
            <strong>{r.title}</strong>
          )}
          <div className="bili-recap-desc">
            {[
              r.owner,
              r.version,
              r.legacy ? '历史记录' : r.readable ? '图文资料' : '暂无成稿',
              r.status,
              formatBytes(r.bytes),
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
          {r.topic && <p>{r.topic}</p>}
          {r.readable && !r.legacy && side && layout && (
            <button
              style={link}
              aria-label={['在当前会话阅读', r.title, r.version].filter(Boolean).join(' · ')}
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
                  notify('请在会话中打开侧栏，当前已展开正文')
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
          {r.readable && selected === r.id ? <Reader id={r.id} inputActions={inputActions} /> : null}
        </div>
      ))}
    </section>
  )
}
