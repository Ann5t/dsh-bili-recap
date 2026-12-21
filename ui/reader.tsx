let side, layout
let hostScheme
const themeListeners = new Set()
function updateReaderTheme(snapshot) {
  const scheme = snapshot?.active?.colorScheme
  if (scheme !== 'dark' && scheme !== 'light') return
  hostScheme = scheme
  for (const listener of themeListeners) listener(scheme)
}
// Keep navigation scoped to this window, never write search terms or drafts to disk.
const libraryView = { query: '', scroll: 0 }
let navigation = 0
const consumedJumps = new Map()
const icons = {
  open: 'M4 4h16v16H4zM14 4v16',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  chat: 'M6 17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4z',
  back: 'M19 12H5m6 6-6-6 6-6',
  refresh: 'M20 5v5h-5M4 19v-5h5M5 9a7.5 7.5 0 0 1 13-2l2 3M4 14l2 3a7.5 7.5 0 0 0 13-2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
  external: 'M6 18 18 6M7 6h11v11',
  close: 'M6 6l12 12M6 18 18 6',
  video: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm6 4 5 3-5 3z',
  check: 'M5 12l5 5L20 6',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
}
function Icon({ name, size = 16 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  )
}

function Tab({ useTabInfo, inputActions, sessionId }) {
  const { tab } = useTabInfo()
  const k = 'bili-tab:' + sessionId + ':' + tab.id
  const params = tab.navigation.params
  let id = params?.id
  if (!id) {
    try {
      id = localStorage.getItem(k)
    } catch {}
  }
  useEffect(() => {
    try {
      if (id) localStorage.setItem(k, id)
    } catch {}
  }, [id, k])
  return id ? (
    <Reader
      key={id + (params?.fromChat ? ':chat' : '')}
      id={id}
      fromChat={params?.fromChat}
      inputActions={inputActions}
      full
      tabId={tab.id}
      jump={params?.jump}
      chapter={params?.chapter}
    />
  ) : (
    <History />
  )
}

function Reader({ id, inputActions, full = false, tabId, jump, chapter, onBack, fromChat }) {
  const [manual, copy] = useState('')
  const [notice, notify] = useState('')
  const [html, set] = useState('')
  const [error, fail] = useState('')
  const [attempt, retry] = useState(0)
  const frame = useRef(null)
  const loaded = useRef(false)
  const composer = useRef(null)
  const slot = tabId || 'inline'
  const actions = useRef(inputActions)
  actions.current = inputActions
  const key = 'bili:' + id
  const insert = !!inputActions?.insertQuote
  function returnToChat() {
    const editor = composer.current
    side.hide(tabId)
    // A click on the return button takes focus from the editor. Only return
    // focus to the exact editor Harness activated after a successful quote.
    if (editor)
      requestAnimationFrame(() => {
        if (editor.isConnected && editor.getClientRects().length) editor.focus({ preventScroll: true })
      })
  }
  function post(data) {
    frame.current?.contentWindow?.postMessage({ key, ...data }, '*')
  }
  function move() {
    if (!loaded.current || !jump || consumedJumps.get(slot) === jump || !Number.isInteger(chapter)) return
    consumedJumps.set(slot, jump)
    if (consumedJumps.size > 60) consumedJumps.delete(consumedJumps.keys().next().value)
    post({ chapter })
  }
  useEffect(move, [jump, chapter])
  useEffect(() => {
    let active = true
    let title = ''
    let timer
    let last
    async function fetchReader() {
      try {
        const r = await api('/reader', { id })
        if (!active) return
        title = r.title || ''
        if (!r.html) throw Error('未找到图文内容')
        set(r.html)
      } catch (e) {
        if (active) fail(e.message)
      }
    }
    fetchReader()
    function showNotice(text) {
      clearTimeout(timer)
      notify(text)
      timer = setTimeout(() => notify(''), 3600)
    }
    const save = async (e) => {
      if (e.source !== frame.current?.contentWindow || e.data?.key !== key) return
      if (typeof e.data.quote === 'string') {
        const text = quoteText(title, id, e.data.quote)
        if (last?.text === text && Date.now() - last.at < 2500) return
        last = { text, at: Date.now() }
        let added = false
        try {
          added = !!actions.current?.insertQuote?.(text)
        } catch {}
        if (!added) {
          if (actions.current?.insertQuote) {
            notify('')
            copy(text)
            last = null
            return
          }
          try {
            await navigator.clipboard.writeText(text)
          } catch {
            if (active) {
              last = null
              notify('')
              copy(text)
            }
            return
          }
        }
        if (!active) return
        if (added)
          requestAnimationFrame(() => {
            if (active && document.activeElement?.isContentEditable) composer.current = document.activeElement
          })
        copy('')
        const feedback = added ? '已加入会话草稿' : '已复制，可粘贴到会话'
        showNotice(feedback)
        post({ done: e.data.token, feedback: added ? '已引用' : '已复制' })
      } else if (e.data.state) {
        try {
          localStorage.setItem(key, JSON.stringify(e.data.state))
        } catch {}
      }
    }
    window.addEventListener('message', save)
    const setTheme = (scheme) => post({ scheme })
    themeListeners.add(setTheme)
    return () => {
      active = false
      clearTimeout(timer)
      themeListeners.delete(setTheme)
      window.removeEventListener('message', save)
    }
  }, [id, attempt])
  function restore() {
    let state
    try {
      state = JSON.parse(localStorage.getItem(key) || 'null')
    } catch {}
    post({ state: { more: true, ...state }, insert, fromChat, scheme: hostScheme })
    loaded.current = true
    move()
  }
  const back = onBack || (full && layout ? () => layout.selectPanel(PANEL_ID) : null)
  return (
    <div className={'br-ui br-reader' + (full ? ' br-full' : '')}>
      {back && (
        <div className="br-bar">
          <button className="br-link" onClick={back}>
            <Icon name="back" />
            视频资料库
          </button>
          {full && side?.hide && (
            <button className="br-link" onClick={returnToChat}>
              <Icon name="chat" />
              回到会话
            </button>
          )}
        </div>
      )}
      {error ? (
        <div className="br-message" role="alert">
          {error}{' '}
          <button
            className="br-link"
            onClick={() => {
              fail('')
              retry((n) => n + 1)
            }}
          >
            重新加载
          </button>
        </div>
      ) : html ? (
        <iframe
          ref={frame}
          title="视频阅读"
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          onLoad={restore}
          srcDoc={html}
        />
      ) : (
        <p className="br-message" role="status">
          正在打开图文…
        </p>
      )}
      {manual && (
        <div className="br-copy">
          <label>
            {insert ? '暂时无法加入草稿' : '浏览器未允许复制'}，请手动复制到会话
            <textarea autoFocus readOnly onFocus={(e) => e.target.select()} value={manual} />
          </label>
          <button className="br-link" onClick={() => copy('')}>
            关闭
          </button>
        </div>
      )}
      {notice && (
        <div className="br-notice" role="status">
          <Icon name="check" />
          {notice}
          {full && side?.hide && <button onClick={returnToChat}>去追问</button>}
        </div>
      )}
    </div>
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

function Still({ video }) {
  const ref = useRef(null)
  const [url, change] = useState()
  const [broken, hide] = useState(false)
  const src = !broken && (url || video.thumbnail)
  useEffect(() => {
    if (!video.hasPreview || video.thumbnail || url) return
    let live = true
    function load() {
      api('/reader', { id: video.id, thumbnailOnly: true })
        .then((r) => {
          if (live) change(r.thumbnail)
        })
        .catch(() => {})
    }
    let observer
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            observer.disconnect()
            load()
          }
        },
        { rootMargin: '140px' },
      )
      observer.observe(ref.current)
    } else load()
    return () => {
      live = false
      observer?.disconnect()
    }
  }, [video.id, video.hasPreview, video.thumbnail, url])
  return (
    <span ref={ref} className={'br-still' + (src ? '' : ' br-no-still')}>
      {src ? (
        <img src={src} decoding="async" alt="" onError={() => hide(true)} />
      ) : (
        <Icon name="video" size={28} />
      )}
      {video.duration > 0 && <span>{formatTime(video.duration)}</span>}
    </span>
  )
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
        const r = await api('/reader', { id, preview: true, skipThumbnail: n > 0 })
        if (stop) return
        set((prev) => (n === 0 ? r : { ...r, thumbnail: prev?.thumbnail }))
        if (cached || !r.waiting) return
      } catch {
        if (stop) return
        if (n === 0) {
          set({})
          return
        }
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
        side.openTab('biliReading', { params: { id, fromChat: true } })
        return
      }
    } catch {}
    show(!inline)
  }
  const intro = mode !== 'L1' ? info?.intro : null
  const brief = intro?.text || info?.lead || info?.summary || info?.briefs?.[0]
  const s = info?.stats
  if (!info)
    return (
      <div className="br-ui br-message" role="status">
        正在读取视频资料…
      </div>
    )
  return (
    <div className="br-ui br-result">
      <div className="br-recap">
        {info.title && (
          <button className="br-head" onClick={open}>
            {info.thumbnail && <Still video={info} />}
            <span className="br-copyline">
              <strong>{info.title}</strong>
              <span className="br-meta">
                {[info.owner, info.count && info.count + ' 个章节', info.visualOnly && '仅画面，语音未核验']
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
          </button>
        )}
        <p className="br-brief">{brief || '暂时无法读取简述。'}</p>
        <div className="br-actions">
          {!brief && (
            <button
              className="br-link"
              onClick={() => {
                set(null)
                retry((n) => n + 1)
              }}
            >
              重新读取简述
            </button>
          )}
          <button type="button" className="br-main" onClick={open}>
            <Icon name="open" />
            {inline ? '收起图文' : '阅读图文'}
          </button>
          {intro?.url && (
            <a href={intro.url} target="_blank" rel="noreferrer" className="br-link">
              {intro.label.replace(' ↗', '')}
              <Icon name="external" size={14} />
            </a>
          )}
          {cached ? (
            <span className="br-charge">已复用历史资料 · 未重新分析视频</span>
          ) : (
            s && (
              <details className="br-charge">
                <summary>
                  {s.combined ? '' : '子代理小计 · '}
                  {s.seconds} 秒 · {s.price || '费用未知'}
                </summary>
                <div>
                  {s.tokens ?? '未知'} Token · 主会话 {s.main?.tokens ?? '—'} · 子代理{' '}
                  {s.worker?.tokens ?? '—'}
                  <br />
                  ASR {s.audio ?? '—'} 秒 · {s.asrPrice}　模型 {s.modelPrice}（含画面）
                  <br />
                  {s.basis}
                </div>
              </details>
            )
          )}
        </div>
      </div>
      {inline && <Reader id={id} fromChat inputActions={inputActions} />}
    </div>
  )
}

function Highlight({ text, term }) {
  const i = term ? text.toLowerCase().indexOf(term) : -1
  if (i < 0) return text
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + term.length)}</mark>
      {text.slice(i + term.length)}
    </>
  )
}

function readingPoint(video) {
  try {
    const spot = JSON.parse(localStorage.getItem('bili:' + video.id))
    if (Number.isInteger(spot?.anchor) && video.chapters?.length) {
      const { anchor } = readingPosition(
        spot,
        video.chapters.map((c) => c.at),
        video.legacyStarts,
      )
      return video.chapters[anchor]
    }
  } catch {}
}

function History({ inputActions, t } = {}) {
  const [items, set] = useState(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const [query, search] = useState(libraryView.query)
  const [selected, show] = useState(null)
  const [err, fail] = useState('')
  const [notice, notify] = useState('')
  const [busy, loading] = useState(false)
  const request = useRef(0),
    root = useRef(null),
    field = useRef(null)
  const [more, options] = useState('')
  const scroll = useRef(libraryView.scroll)
  const reload = async (manual = false) => {
    const seq = ++request.current
    loading(true)
    try {
      const r = await api('/history')
      if (seq !== request.current) return
      set(r.items.map((r) => ({ ...r, resume: readingPoint(r) })))
      fail('')
      if (manual) notify('已更新视频资料')
    } catch (e) {
      if (seq === request.current) fail('刷新失败，请重试。' + e.message)
    } finally {
      if (seq === request.current) loading(false)
    }
  }
  useEffect(() => {
    reload()
    const refresh = () => {
      if (!document.hidden) reload()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => {
      request.current++
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(''), 3000)
    return () => clearTimeout(timer)
  }, [notice])
  // Restore only on entry, not after filtering or a background refresh.
  React.useLayoutEffect(() => {
    if (!items || selected) return
    const page = root.current?.closest('.bili-recap-page')
    if (!page) return
    page.scrollTop = scroll.current
    const remember = () => {
      scroll.current = libraryView.scroll = page.scrollTop
    }
    page.addEventListener('scroll', remember)
    return () => page.removeEventListener('scroll', remember)
  }, [!!items, selected])
  function change(value) {
    libraryView.query = value
    scroll.current = libraryView.scroll = 0
    const page = root.current?.closest('.bili-recap-page')
    if (page) page.scrollTop = 0
    options('')
    search(value)
  }
  async function cleanup(r) {
    options('')
    if (!window.confirm('仅清理当前版本未被文档或证据引用的探索截图？')) return
    try {
      const result = await api('/cleanup', { id: r.id, confirm: 'unused-frames' })
      notify('已清理 ' + result.count + ' 张未引用截图')
      await reload()
    } catch (e) {
      fail('无法清理截图。' + e.message)
    }
  }
  function open(r, chapter) {
    if (!r.readable) return
    const params = { id: r.id, ...(Number.isInteger(chapter) && { chapter, jump: ++navigation }) }
    if (!side || !layout || r.legacy) {
      show(params)
      return
    }
    try {
      layout.selectPanel(null)
      // The chat must mount before the host can place a reading tab in it.
      const openWhenMounted = (remaining) => {
        try {
          if (!side) throw Error()
          side.openTab('biliReading', { params })
        } catch {
          if (remaining > 0) requestAnimationFrame(() => openWhenMounted(remaining - 1))
          else {
            libraryView.fallback = params
            layout?.selectPanel(PANEL_ID)
          }
        }
      }
      requestAnimationFrame(() => openWhenMounted(12))
    } catch {
      show(params)
    }
  }
  useEffect(() => {
    if (libraryView.fallback) {
      show(libraryView.fallback)
      delete libraryView.fallback
    }
  }, [])
  if (selected) return <Reader {...selected} inputActions={inputActions} onBack={() => show(null)} />
  const term = query.trim().toLowerCase()
  const results = matchVideos(items || [], query)
  const clear = () => {
    change('')
    field.current?.focus()
  }
  return (
    <section
      ref={root}
      className="br-ui br-library"
      onKeyDown={(e) => {
        if (e.key === 'Escape') options('')
      }}
    >
      <div className="br-library-head">
        <h1>视频资料库</h1>
        {!!items?.length && (
          <span className="br-meta" role="status">
            {term ? '找到 ' + results.length + ' 条' : items.length + ' 条记录'}
          </span>
        )}
        <button
          className="br-link br-account-toggle"
          aria-expanded={accountOpen}
          onClick={() => setAccountOpen((open) => !open)}
        >
          B站账号
        </button>
        <button
          className="br-square"
          aria-label="刷新进度"
          title="刷新进度"
          disabled={busy}
          onClick={() => reload(true)}
        >
          <Icon name="refresh" size={18} />
        </button>
      </div>
      {accountOpen && <BiliRecapPage t={t} accountOnly />}
      {(!!items?.length || query) && (
        <div className="br-search-bar">
          <div className="br-search">
            <Icon name="search" size={18} />
            <input
              ref={field}
              type="search"
              aria-label="搜索视频资料"
              aria-keyshortcuts="Enter Escape"
              placeholder="搜索视频、章节、分 P、UP 主或 BV 号"
              value={query}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Escape') {
                  e.preventDefault()
                  clear()
                }
                if (e.key === 'Enter' && term && results[0]?.video.readable)
                  open(results[0].video, results[0].hits[0]?.index)
              }}
            />
            {query && (
              <button className="br-square" aria-label="清空搜索" title="清空搜索" onClick={clear}>
                <Icon name="close" />
              </button>
            )}
          </div>
        </div>
      )}
      {err && (
        <div className="br-message" role="alert">
          {err}{' '}
          <button className="br-link" onClick={() => reload()}>
            重试
          </button>
        </div>
      )}
      {!err && notice && (
        <div className="br-notice" role="status">
          <Icon name="check" />
          {notice}
        </div>
      )}
      {!err && !results.length && (
        <div role="status" className="br-empty">
          {!items ? (
            '正在读取资料…'
          ) : !items.length ? (
            <>
              <Icon name="video" size={38} />
              <h2>还没有视频回顾</h2>
              <p>在会话中发一条 B 站普通投稿链接，生成的图文会保存在这里。公开视频无需登录 B 站。</p>
              <p>
                DeepSeek 会处理字幕、截图等资料，缺少字幕时可能发送音频。按账号计费，预计新增费用超过 ¥1
                才会先询问，实际费用可能更高。
              </p>
              {layout && (
                <button className="br-main" onClick={() => layout.selectPanel(null)}>
                  去会话发链接
                  <Icon name="arrow" />
                </button>
              )}
            </>
          ) : (
            <>
              <h2>没有匹配的视频</h2>
              <p>试试章节里的关键词、UP 主或 BV 号。</p>
              <button className="br-link" onClick={clear}>
                查看全部视频
              </button>
            </>
          )}
        </div>
      )}
      <ul className="br-list">
        {results.map(({ video: r, hits }) => {
          const primary = hits[0]
          const title = r.title || r.id.split('__')[0]
          const meta = [
            r.version,
            r.legacy ? '历史记录' : r.chapters?.length ? r.chapters.length + ' 个章节' : '',
            r.status === '完成' && r.readable ? '' : r.status || (!r.readable ? '暂无成稿' : ''),
          ].filter(Boolean)
          const caption = r.topic || ''
          const contents = (
            <>
              <Still video={r} />
              <span className="br-copyline">
                <strong>
                  <Highlight text={title} term={term} />
                </strong>
                {(r.owner || meta.length > 0) && (
                  <span className="br-meta">
                    {r.owner && (
                      <span className="br-owner" title={r.owner}>
                        {r.owner}
                      </span>
                    )}
                    {r.owner && meta.length > 0 && ' · '}
                    {meta.join(' · ')}
                  </span>
                )}
                {primary ? (
                  <span className="br-hit">
                    <time>{formatTime(primary.at)}</time>
                    <Highlight text={primary.title} term={term} />
                  </span>
                ) : !term && r.resume ? (
                  <span className="br-hit">
                    上次读到 <time>{formatTime(r.resume.at)}</time>
                    {r.resume.title}
                  </span>
                ) : (
                  caption && (
                    <span className="br-caption">
                      <Highlight text={caption} term={term} />
                    </span>
                  )
                )}
              </span>
            </>
          )
          return (
            <li key={r.id} className="br-row">
              {r.readable ? (
                <button type="button" className="br-entry" onClick={() => open(r, primary?.index)}>
                  {contents}
                </button>
              ) : (
                <div className="br-entry">{contents}</div>
              )}
              <div
                className="br-options"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) options('')
                }}
              >
                <button
                  className="br-square"
                  title="资料详情"
                  aria-label={'资料详情 · ' + title}
                  aria-expanded={more === r.id}
                  onClick={() => options(more === r.id ? '' : r.id)}
                >
                  <Icon name="more" size={18} />
                </button>
                {more === r.id && (
                  <div className="br-details">
                    <span>
                      {r.status || '本地资料'} · {formatBytes(r.bytes)}
                    </span>
                    {r.canClean && <button onClick={() => cleanup(r)}>清理未引用截图</button>}
                  </div>
                )}
              </div>
              {hits.length > 1 && (
                <div className="br-matches">
                  {hits.slice(1).map((hit) => (
                    <button key={hit.index} className="br-hit" onClick={() => open(r, hit.index)}>
                      <time>{formatTime(hit.at)}</time>
                      <Highlight text={hit.title} term={term} />
                    </button>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
