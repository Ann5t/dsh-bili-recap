window.__ModuleLoader__.load({
  id: 'dsh-bili-recap',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    /* reader */
    const NS = 'bili-recap'
    const PANEL_ID = 'bili-recap-settings'
    const API_BASE = '/api/bili-recap'

    const zh = {
      nav: 'B站视频',
      title: 'B站视频设置',
      subtitle: '在会话里发送一条 B 站普通投稿链接，回顾卡片会显示在原会话。看公开视频可以先不登录 B 站。',
      billing:
        '默认分析整条视频。字幕、截图等材料会交给 DeepSeek，缺少字幕时还可能发送音频。按账号用量计费，预计新增费用超过 ¥1 才会先询问，实际扣费可能更高。',
      loading: '正在读取插件状态…',
      loadFailed: '无法读取插件状态。',
      retryLoad: '重新读取',
      cookieTitle: 'B 站账号（可选）',
      cookieDesc: '如需观看登录可见的投稿，或获取更高画质和账号可用的字幕，再配置 B 站账号。',
      loginChecking: '正在核验',
      loginValid: '已登录',
      loginExpired: '登录已失效',
      loginUnknown: '暂时无法核验',
      loginRetry: '重新核验',
      loginExpiredDesc: 'B 站未识别已保存的登录凭据。请在浏览器重新登录，再点“更换 Cookie”。',
      loginUnknownDesc: '未能确认 B 站登录状态。请稍后重新核验，暂时无需更换 Cookie。',
      notConfigured: '未配置',
      cookieConfiguredDesc: '已配置 B 站 Cookie。插件会用它访问你有权限的内容，已保存的值不会显示在界面上。',
      cookieGuideIntro: '只需 SESSDATA 的值，插件会将它保存在本机 Harness 凭据库中。',
      cookieStep1: '在浏览器打开 bilibili.com 并登录。',
      cookieStep2: '按 F12 打开开发者工具，切到“应用”（Application）→ Cookies → https://www.bilibili.com。',
      cookieStep3: '找到 SESSDATA，复制它的“值”（Value）。',
      cookieStep4: '把值粘贴到下面这一行：不用写 SESSDATA=，也不用带分号。',
      cookieSessdataLabel: 'SESSDATA（B 站登录凭证）',
      cookieSessdataDesc: '请勿把登录凭证发到聊天或反馈里。保存后不会在这里显示。',
      cookieSessdataPlaceholder: '粘贴 SESSDATA 的值',
      cookieSave: '保存 Cookie',
      cookieReplace: '更换 Cookie',
      cookieCancel: '取消',
      cookieClear: '清除 Cookie',
      cookieSkip: '暂不配置，仅使用公开访问',
      cookieSetup: '配置 B 站账号',
      cookieEmptyError: '请先填写 SESSDATA 的值。',
      cookieSaved: 'B 站 Cookie 已保存。',
      cookieCleared: 'B 站 Cookie 已清除。',
      cookieClearConfirm: '清除已保存的 B 站 Cookie？清除后将按公开访问处理。',
      ffmpegTitle: 'FFmpeg 运行时',
      ffmpegDesc: '用于提取音频和截图。显示“可用”后，无需再填路径。',
      ffmpegManualHelp: '请先安装 FFmpeg，加入系统 PATH 后重新检测，或在下方填写可执行文件的完整路径。',
      ffmpegManualFix: '请修改路径并保存，或清除手动路径以恢复自动检测。',
      ffmpegChangePath: '更改 FFmpeg 路径',
      ffmpegStatusOk: '可用',
      ffmpegStatusMissing: '未找到',
      ffmpegStatusDownloading: '下载中',
      ffmpegStatusExtracting: '校验并解压中',
      ffmpegStatusError: '不可用',
      ffmpegStatusUnchecked: '未检测',
      ffmpegVersion: '版本',
      ffmpegPathLabel: '路径',
      ffmpegSourceLabel: '来源',
      ffmpegSourceManual: '手动设置',
      ffmpegSourcePath: '系统 PATH',
      ffmpegSourceManaged: '插件托管',
      ffmpegDownloadingText: '正在下载 FFmpeg（约 119 MB，来自 gyan.dev 或其 GitHub 镜像）…',
      ffmpegExtractingText: '下载完成，正在校验 SHA-256 并解压…',
      ffmpegMissingText: '未找到 FFmpeg。会自动下载约 119 MB 的便携版，校验后放进 DSH 缓存目录。',
      ffmpegRetryDownload: '重试下载',
      ffmpegDownload: '下载 FFmpeg',
      ffmpegRedetect: '重新检测',
      ffmpegManualLabel: '手动指定 ffmpeg 路径（可选）',
      ffmpegManualPlaceholder: '例如 C:\\ffmpeg\\bin\\ffmpeg.exe',
      ffmpegSavePath: '保存路径',
      ffmpegClearPath: '清除手动路径',
      ffmpegPathSaved: '已保存 FFmpeg 路径并重新检测。',
      ffmpegPathCleared: '已清除手动路径。',
      ffmpegRedetected: '已重新检测 FFmpeg。',
      ffmpegPathEmptyError: '请先填写 ffmpeg 执行文件路径。',
      ffmpegManualNotUsed: '已保存的手动路径当前未被使用，正在使用自动检测到的版本。',
      dataTitle: '输出与数据',
      dataDesc:
        '每个视频会生成一个本地文件夹：summary.md、images/ 和自动导出的单文件 summary.html。完整转写也会保存在同目录的 transcript.txt，不进入主对话上下文。',
      dataDirLabel: '数据目录',
      versionLabel: '版本',
    }

    const en = {
      nav: 'Bilibili videos',
      title: 'Bilibili video settings',
      subtitle:
        'Send a regular Bilibili video link in a chat. The recap appears in the same chat. Try public videos without signing in to Bilibili.',
      billing:
        'By default the plugin analyzes the full video. DeepSeek processes captions, screenshots and, when captions are missing, audio. Usage is billed to your account. Only estimates above ¥1 prompt for approval. Actual charges may be higher.',
      loading: 'Reading plugin state…',
      loadFailed: 'Could not read plugin state.',
      retryLoad: 'Try again',
      cookieTitle: 'Bilibili account (optional)',
      cookieDesc:
        'Configure it to access login-only videos, higher quality, or uploads your account can view. Public videos work without it.',
      loginChecking: 'Checking sign-in',
      loginValid: 'Signed in',
      loginExpired: 'Sign-in expired',
      loginUnknown: 'Unable to verify',
      loginRetry: 'Check again',
      loginExpiredDesc:
        'Bilibili did not accept the saved session. Sign in again in your browser, then select Replace Cookie.',
      loginUnknownDesc: 'Sign-in could not be verified. Check again later before replacing the Cookie.',
      notConfigured: 'Not configured',
      cookieConfiguredDesc:
        'A Bilibili Cookie is stored. The plugin uses it for content your account can access; the saved value is never shown here.',
      cookieGuideIntro:
        'Only the SESSDATA value is needed. Harness stores it locally in its credential store.',
      cookieStep1: 'Open bilibili.com in your browser and sign in.',
      cookieStep2:
        'Press F12 to open DevTools, then choose Application → Cookies → https://www.bilibili.com.',
      cookieStep3: 'Find SESSDATA and copy its Value.',
      cookieStep4: 'Paste the value into the single field below. No cookie name or semicolon is needed.',
      cookieSessdataLabel: 'SESSDATA (Bilibili session credential)',
      cookieSessdataDesc:
        'Keep this value out of chats and issue reports. It stays hidden after you save it.',
      cookieSessdataPlaceholder: 'Paste the SESSDATA Value',
      cookieSave: 'Save Cookie',
      cookieReplace: 'Replace Cookie',
      cookieCancel: 'Cancel',
      cookieClear: 'Clear Cookie',
      cookieSkip: 'Use public access',
      cookieSetup: 'Set up Bilibili account',
      cookieEmptyError: 'Enter the SESSDATA value first.',
      cookieSaved: 'Bilibili Cookie saved.',
      cookieCleared: 'Bilibili Cookie cleared.',
      cookieClearConfirm: 'Clear the saved Bilibili Cookie? Public access will be used afterwards.',
      ffmpegTitle: 'FFmpeg runtime',
      ffmpegDesc: 'Extracts audio and video frames. If the status is Available, no setup is needed.',
      ffmpegManualHelp:
        'Install FFmpeg, add it to PATH and check again, or enter the full path to the executable below.',
      ffmpegManualFix:
        'Correct the path and save it, or clear the manual path to resume automatic detection.',
      ffmpegChangePath: 'Change FFmpeg path',
      ffmpegStatusOk: 'Available',
      ffmpegStatusMissing: 'Not found',
      ffmpegStatusDownloading: 'Downloading',
      ffmpegStatusExtracting: 'Verifying and extracting',
      ffmpegStatusError: 'Unavailable',
      ffmpegStatusUnchecked: 'Not checked',
      ffmpegVersion: 'Version',
      ffmpegPathLabel: 'Path',
      ffmpegSourceLabel: 'Source',
      ffmpegSourceManual: 'Manual path',
      ffmpegSourcePath: 'System PATH',
      ffmpegSourceManaged: 'Managed by plugin',
      ffmpegDownloadingText: 'Downloading FFmpeg from gyan.dev or its GitHub mirror (about 119 MB)…',
      ffmpegExtractingText: 'Download finished. Verifying SHA-256 and extracting…',
      ffmpegMissingText:
        'FFmpeg was not found. The plugin will download the portable build (about 119 MB), verify it, and place it in the DSH cache.',
      ffmpegRetryDownload: 'Retry download',
      ffmpegDownload: 'Download FFmpeg',
      ffmpegRedetect: 'Check again',
      ffmpegManualLabel: 'Manual ffmpeg path (optional)',
      ffmpegManualPlaceholder: 'for example C:\\ffmpeg\\bin\\ffmpeg.exe',
      ffmpegSavePath: 'Save path',
      ffmpegClearPath: 'Clear manual path',
      ffmpegPathSaved: 'FFmpeg path saved and checked.',
      ffmpegPathCleared: 'Manual path cleared.',
      ffmpegRedetected: 'FFmpeg checked again.',
      ffmpegPathEmptyError: 'Enter the ffmpeg executable path first.',
      ffmpegManualNotUsed:
        'The saved manual path is not currently used; the automatically detected version is active.',
      dataTitle: 'Output and data',
      dataDesc:
        'Each video gets a local folder with summary.md, images/, and an automatically exported single-file summary.html. The full transcript is saved next to them as transcript.txt and stays out of the main conversation context.',
      dataDirLabel: 'Data directory',
      versionLabel: 'Version',
    }

    const CSS = `
.bili-recap-page{
  --bili-success:color-mix(in srgb,var(--dsw-alias-state-success-primary) 46%,var(--dsw-alias-label-primary));
  --bili-warn:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 46%,var(--dsw-alias-label-primary));
  --bili-error:color-mix(in srgb,var(--dsw-alias-state-error-primary) 56%,var(--dsw-alias-label-primary));
  box-sizing:border-box;height:100%;overflow-y:auto;padding:24px 28px 44px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;line-height:20px}
.bili-recap-inner{max-width:780px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.bili-recap-title{margin:4px 0 0;font-size:20px;line-height:28px;font-weight:600}
.bili-recap-subtitle{margin:6px 0 0;color:var(--dsw-alias-label-secondary)}
.bili-recap-card{box-sizing:border-box;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:10px}
.bili-recap-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.bili-recap-h2{margin:0;font-size:15px;line-height:22px;font-weight:600}
.bili-recap-desc{margin:0;color:var(--dsw-alias-label-secondary)}
.bili-recap-muted{color:var(--dsw-alias-label-secondary);margin:0}
.bili-recap-card,.bili-recap-subtitle{overflow-wrap:anywhere}
.bili-recap-card summary{cursor:pointer;color:var(--dsw-alias-label-primary);padding:4px 0}
.bili-recap-card details[open] summary{margin-bottom:8px}
.bili-recap-card summary:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.bili-recap-warn{color:var(--bili-warn)}
.bili-recap-error{color:var(--bili-error)}
.bili-recap-badge{display:inline-flex;align-items:center;box-sizing:border-box;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);font-size:12px;line-height:16px;white-space:nowrap;color:var(--dsw-alias-label-secondary)}
.bili-recap-badge--ok{color:var(--bili-success);border-color:var(--bili-success)}
.bili-recap-badge--warn{color:var(--bili-warn);border-color:var(--bili-warn)}
.bili-recap-badge--error{color:var(--bili-error);border-color:var(--bili-error)}
.bili-recap-badge--idle{color:var(--dsw-alias-label-secondary)}
.bili-recap-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.bili-recap-btn{box-sizing:border-box;padding:5px 11px;border-radius:8px;cursor:pointer;font:inherit;line-height:20px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2)}
.bili-recap-btn:hover{border-color:var(--dsw-alias-brand-primary)}
.bili-recap-btn--primary{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);font-weight:600}
.bili-recap-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.bili-recap-btn:disabled{color:var(--dsw-alias-state-idle-primary);border-color:var(--dsw-alias-border-l1);cursor:default;font-weight:400}
.bili-recap-steps{margin:0;padding-left:22px;color:var(--dsw-alias-label-secondary)}
.bili-recap-steps li{margin:3px 0}
.bili-recap-label{display:block;font-weight:600;margin:2px 0 0}
.bili-recap-cookie-field{margin-top:10px}
.bili-recap-cookie-hint{margin:4px 0 0;font-size:12px}
.bili-recap-field{display:flex;flex-direction:column;gap:6px}
.bili-recap-field-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.bili-recap-input{box-sizing:border-box;min-width:0;flex:none;width:100%;padding:7px 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;resize:vertical}
.bili-recap-field-row .bili-recap-input{flex:1 1 320px}
.bili-recap-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:1}
.bili-recap-input:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.bili-recap-kv{margin:0;display:flex;flex-direction:column;gap:4px}
.bili-recap-kv-row{display:flex;gap:10px;align-items:flex-start}
.bili-recap-kv dt{flex:0 0 48px;color:var(--dsw-alias-label-secondary)}
.bili-recap-kv dd{margin:0;min-width:0;word-break:break-word}
.bili-recap-path{font-family:Consolas,"SFMono-Regular",Menlo,monospace;font-size:12px;word-break:break-all}
.bili-recap-progress{height:8px;border-radius:4px;overflow:hidden;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}
.bili-recap-progress-bar{height:100%;background:var(--dsw-alias-brand-primary);transition:width .3s ease}
.bili-recap-progress-bar--indeterminate{width:35%;animation:bili-recap-indeterminate 1.4s ease-in-out infinite}
@keyframes bili-recap-indeterminate{0%{transform:translateX(-120%)}100%{transform:translateX(320%)}}
@media (prefers-reduced-motion:reduce){.bili-recap-progress-bar--indeterminate{animation:none;width:100%}}
.bili-recap-notice{border:1px solid var(--dsw-alias-state-success-primary);border-radius:10px;padding:8px 12px;color:var(--bili-success);background:var(--dsw-alias-bg-layer-1)}
.bili-recap-error-box{border:1px solid var(--dsw-alias-state-error-primary);border-radius:10px;padding:8px 12px;color:var(--bili-error);background:var(--dsw-alias-bg-layer-1);white-space:pre-wrap;word-break:break-word}
.bili-recap-footer{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;color:var(--dsw-alias-label-secondary);font-size:12px;padding-top:2px}
@media (max-width:640px){.bili-recap-page{padding:16px 14px 30px}}
`.trim()

    async function api(path, payload) {
      const init = { method: payload === undefined ? 'GET' : 'POST', credentials: 'same-origin' }
      if (payload !== undefined) {
        init.headers = { 'content-type': 'application/json' }
        init.body = JSON.stringify(payload)
      }
      let response
      try {
        response = await fetch(API_BASE + path, init)
      } catch (error) {
        throw new Error(String(error?.message ?? error))
      }
      let data = null
      try {
        data = await response.json()
      } catch {
        /* not JSON */
      }
      if (!response.ok || data?.ok === false) {
        throw new Error(String(data?.error || `HTTP ${response.status}`))
      }
      return data || {}
    }

    function formatBytes(value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number < 0) return ''
      return `${(number / 1048576).toFixed(1)} MB`
    }

    function BiliRecapIcon({ size = 18, active = false }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block', opacity: active ? 1 : 0.82 },
        },
        h('rect', { x: 2.8, y: 5.2, width: 18.4, height: 13.6, rx: 3 }),
        h('path', { d: 'M9.8 9.1l4.7 3.3-4.7 3.3z', fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M6.3 2.9l2 2.3M17.7 2.9l-2 2.3' }),
      )
    }

    // Settings and the library can mount independently while a write is in flight.
    const cookieListeners = new Set()
    const loginChecks = new WeakMap()
    let writingCookie = false
    function notifyCookie(writing, cookie) {
      writingCookie = writing
      for (const sync of cookieListeners) sync(cookie)
    }

    function BiliRecapPage({ t, accountOnly = false }) {
      const tr = (key) => {
        try {
          const translated = typeof t === 'function' ? t(key) : ''
          if (typeof translated === 'string' && translated !== '' && translated !== key) return translated
        } catch {
          /* fall through */
        }
        return zh[key] ?? en[key] ?? key
      }

      const [state, setState] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [progressError, setProgressError] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [busy, setBusy] = useState('')
      const [sessdataDraft, setSessdataDraft] = useState('')
      const [showCookieForm, setShowCookieForm] = useState(false)
      const [pathDraft, setPathDraft] = useState('')
      const [pathInitialized, setPathInitialized] = useState(false)
      const autoAttempted = useRef(false)
      const [cookie, setCookie] = useState(null)
      const [cookieBusy, setCookieBusy] = useState(writingCookie)
      const login = cookie?.login ?? (cookie?.configured ? 'checking' : 'none')

      useEffect(() => {
        if (cookieBusy || login !== 'checking') return
        let active = true
        const update = (next) => {
          if (active) setCookie((prev) => (prev === cookie ? next : prev))
        }
        // A save delivers the same snapshot to every open card. A retry creates a new one.
        if (!loginChecks.has(cookie)) loginChecks.set(cookie, api('/cookie/check', {}))
        loginChecks
          .get(cookie)
          .then((data) => update(data.cookie))
          .catch(() => update({ ...cookie, login: 'unknown' }))
        return () => {
          active = false
        }
      }, [cookie, login, cookieBusy])

      function loadState({ cookie, ...settings }) {
        setState(settings)
        // A save or clear may already have delivered newer account state.
        setCookie((current) => current ?? cookie)
      }

      useEffect(() => {
        let alive = true
        const sync = (next) => {
          setCookieBusy(writingCookie)
          if (next) setCookie(next)
        }
        cookieListeners.add(sync)
        sync()
        api('/state')
          .then((data) => {
            if (!alive) return
            loadState(data)
            setLoadError('')
          })
          .catch((reason) => {
            if (alive) setLoadError(String(reason?.message ?? reason))
          })
        return () => {
          alive = false
          cookieListeners.delete(sync)
        }
      }, [])

      useEffect(() => {
        if (state && !pathInitialized) {
          setPathDraft(state.manualFfmpegPath || '')
          setPathInitialized(true)
        }
      }, [state, pathInitialized])

      const ffmpegStatus = accountOnly ? undefined : state?.ffmpeg?.status
      const canDownload = state?.ffmpeg?.canDownload === true && !state.manualFfmpegPath
      useEffect(() => {
        if (ffmpegStatus !== 'downloading' && ffmpegStatus !== 'extracting') return undefined
        let alive = true
        let checking = false
        const timer = window.setInterval(async () => {
          if (checking) return
          checking = true
          try {
            const data = await api('/state')
            if (!alive) return
            setProgressError('')
            // A progress response can predate a change to the Bilibili account.
            setState((previous) => ({ ...previous, ffmpeg: data.ffmpeg }))
          } catch (reason) {
            if (alive) setProgressError(String(reason?.message ?? reason))
          } finally {
            checking = false
          }
        }, 1000)
        return () => {
          alive = false
          window.clearInterval(timer)
        }
      }, [ffmpegStatus])

      useEffect(() => {
        if (canDownload && ffmpegStatus === 'missing' && !autoAttempted.current) {
          autoAttempted.current = true
          api('/ffmpeg/download', {})
            .then((data) => {
              if (data?.ffmpeg)
                setState((previous) => (previous ? { ...previous, ffmpeg: data.ffmpeg } : previous))
            })
            .catch((reason) => {
              setError(String(reason?.message ?? reason))
            })
        }
      }, [canDownload, ffmpegStatus])

      async function run(action, task) {
        if (busy !== '') return
        setBusy(action)
        setError('')
        setNotice('')
        try {
          await task()
        } catch (reason) {
          setError(String(reason?.message ?? reason))
        } finally {
          setBusy('')
        }
      }

      function mergeFfmpegResult(data) {
        setState((previous) =>
          previous
            ? {
                ...previous,
                ffmpeg: data.ffmpeg ?? previous.ffmpeg,
                manualFfmpegPath: data.manualFfmpegPath ?? previous.manualFfmpegPath,
              }
            : previous,
        )
      }

      function saveCookie() {
        if (sessdataDraft.trim() === '') {
          setError(tr('cookieEmptyError'))
          return
        }
        writeCookie('/cookie', { sessdata: sessdataDraft.trim() }, 'cookieSaved')
      }

      function clearCookie() {
        if (!window.confirm(tr('cookieClearConfirm'))) return
        writeCookie('/cookie/clear', {}, 'cookieCleared')
      }

      function writeCookie(path, payload, notice) {
        if (writingCookie) return
        run('cookie', async () => {
          notifyCookie(true)
          let next
          try {
            const { configured, writable, login } = (await api(path, payload)).cookie
            next = { configured, writable, login }
            setSessdataDraft('')
            setShowCookieForm(false)
            setNotice(tr(notice))
          } finally {
            notifyCookie(false, next)
          }
        })
      }

      function closeCookie() {
        setShowCookieForm(false)
        setSessdataDraft('')
        setError('')
      }

      function downloadFfmpeg() {
        run('download', async () => {
          const result = await api('/ffmpeg/download', {})
          mergeFfmpegResult(result)
        })
      }

      function redetectFfmpeg() {
        run('redetect', async () => {
          const result = await api('/ffmpeg/redetect', {})
          mergeFfmpegResult(result)
          if (result.ffmpeg?.status === 'ok') setNotice(tr('ffmpegRedetected'))
        })
      }

      function savePath() {
        const value = pathDraft.trim()
        if (value === '') {
          setError(tr('ffmpegPathEmptyError'))
          return
        }
        run('save-path', async () => {
          const result = await api('/ffmpeg/path', { path: value })
          mergeFfmpegResult(result)
          setPathDraft(result.manualFfmpegPath ?? value)
          if (result.ffmpeg?.status === 'ok') setNotice(tr('ffmpegPathSaved'))
        })
      }

      function clearPath() {
        run('clear-path', async () => {
          const result = await api('/ffmpeg/path', { path: '' })
          mergeFfmpegResult(result)
          setPathDraft('')
          setNotice(tr('ffmpegPathCleared'))
        })
      }

      const disabled = busy !== ''

      function button(label, onClick, options = {}) {
        return h(
          'button',
          {
            type: 'button',
            className: `bili-recap-btn${options.primary ? ' bili-recap-btn--primary' : ''}`,
            onClick,
            disabled: disabled || options.disabled === true,
            ...(options.title ? { title: options.title } : {}),
          },
          label,
        )
      }

      function cookieCard() {
        const configured = cookie?.configured === true
        const writable = cookie?.writable && !cookieBusy
        const [label, tone, description = 'cookieDesc'] = {
          none: ['notConfigured', 'idle'],
          checking: ['loginChecking', 'idle'],
          valid: ['loginValid', 'ok'],
          expired: ['loginExpired', 'warn', 'loginExpiredDesc'],
          unknown: ['loginUnknown', 'idle', 'loginUnknownDesc'],
        }[login]
        const children = [
          h(
            'div',
            { className: 'bili-recap-card-head' },
            h('h2', { className: 'bili-recap-h2' }, tr('cookieTitle')),
            h(
              'span',
              {
                className: `bili-recap-badge bili-recap-badge--${tone}`,
                role: 'status',
              },
              tr(label),
            ),
          ),
          h('p', { className: 'bili-recap-desc' }, tr(description)),
        ]

        if (login !== 'none') {
          if (configured && login === 'valid')
            children.push(h('p', { className: 'bili-recap-muted' }, tr('cookieConfiguredDesc')))
          if (!showCookieForm) {
            children.push(
              h(
                'div',
                { className: 'bili-recap-actions' },
                button(tr('loginRetry'), () => setCookie((prev) => ({ ...prev, login: 'checking' })), {
                  disabled: cookieBusy || login === 'checking',
                }),
                button(tr('cookieReplace'), () => setShowCookieForm(true), {
                  disabled: !writable,
                  primary: login === 'expired',
                }),
                button(tr('cookieClear'), clearCookie, { disabled: !writable }),
              ),
            )
          }
        } else if (!showCookieForm) {
          children.push(
            h(
              'div',
              { className: 'bili-recap-actions' },
              button(tr('cookieSetup'), () => setShowCookieForm(true), { disabled: !writable }),
            ),
          )
        }

        if (showCookieForm) {
          if (!configured) {
            children.push(h('p', { className: 'bili-recap-muted' }, tr('cookieGuideIntro')))
            children.push(
              h(
                'ol',
                { className: 'bili-recap-steps' },
                h('li', null, tr('cookieStep1')),
                h('li', null, tr('cookieStep2')),
                h('li', null, tr('cookieStep3')),
                h('li', null, tr('cookieStep4')),
              ),
            )
          }
          children.push(
            h(
              'div',
              { className: 'bili-recap-cookie-field' },
              h(
                'label',
                { className: 'bili-recap-label', htmlFor: 'bili-recap-sessdata' },
                tr('cookieSessdataLabel'),
              ),
              h('input', {
                id: 'bili-recap-sessdata',
                className: 'bili-recap-input',
                type: 'password',
                value: sessdataDraft,
                placeholder: tr('cookieSessdataPlaceholder'),
                spellCheck: false,
                autoComplete: 'off',
                onChange: (event) => setSessdataDraft(event.target.value),
              }),
              h('p', { className: 'bili-recap-muted bili-recap-cookie-hint' }, tr('cookieSessdataDesc')),
            ),
          )
          children.push(
            h(
              'div',
              { className: 'bili-recap-actions' },
              button(tr('cookieSave'), saveCookie, { primary: true, disabled: !writable }),
              button(tr(configured ? 'cookieCancel' : 'cookieSkip'), closeCookie),
            ),
          )
        }

        return h('section', { className: 'bili-recap-card' }, ...children)
      }

      function sourceLabel(source) {
        if (source === 'manual') return tr('ffmpegSourceManual')
        if (source === 'path') return tr('ffmpegSourcePath')
        if (source === 'managed') return tr('ffmpegSourceManaged')
        return '—'
      }

      function ffmpegBadge(ff) {
        const status = ff?.status || 'unchecked'
        const groups = {
          ok: ['ffmpegStatusOk', 'bili-recap-badge--ok'],
          missing: ['ffmpegStatusMissing', 'bili-recap-badge--warn'],
          downloading: ['ffmpegStatusDownloading', 'bili-recap-badge--warn'],
          extracting: ['ffmpegStatusExtracting', 'bili-recap-badge--warn'],
          error: ['ffmpegStatusError', 'bili-recap-badge--error'],
        }
        const group = groups[status] || ['ffmpegStatusUnchecked', 'bili-recap-badge--idle']
        return h('span', { className: `bili-recap-badge ${group[1]}` }, tr(group[0]))
      }

      function ffmpegCard() {
        const ff = state?.ffmpeg || { status: 'unchecked' }
        const status = ff.status || 'unchecked'
        const children = [
          h(
            'div',
            { className: 'bili-recap-card-head' },
            h('h2', { className: 'bili-recap-h2' }, tr('ffmpegTitle')),
            ffmpegBadge(ff),
          ),
          h('p', { className: 'bili-recap-desc' }, tr('ffmpegDesc')),
        ]

        if (progressError)
          children.push(
            h('p', { className: 'bili-recap-error', role: 'alert' }, tr('loadFailed') + ' ' + progressError),
          )

        if (status === 'ok') {
          children.push(
            h(
              'dl',
              { className: 'bili-recap-kv' },
              h(
                'div',
                { className: 'bili-recap-kv-row' },
                h('dt', null, tr('ffmpegVersion')),
                h('dd', null, ff.version || '—'),
              ),
              h(
                'div',
                { className: 'bili-recap-kv-row' },
                h('dt', null, tr('ffmpegSourceLabel')),
                h('dd', null, sourceLabel(ff.source)),
              ),
              h(
                'div',
                { className: 'bili-recap-kv-row' },
                h('dt', null, tr('ffmpegPathLabel')),
                h('dd', null, h('code', { className: 'bili-recap-path' }, ff.path || '—')),
              ),
            ),
          )
          if (state.manualFfmpegPath && ff.source !== 'manual')
            children.push(h('p', { className: 'bili-recap-warn' }, tr('ffmpegManualNotUsed')))
        } else if (status === 'downloading') {
          children.push(h('p', { className: 'bili-recap-warn' }, tr('ffmpegDownloadingText')))
          const progress = ff.progress || {}
          const received = Number(progress.received) || 0
          const total = Number(progress.total) || 0
          const percent = total > 0 ? Math.max(0, Math.min(100, Math.round((received / total) * 100))) : null
          children.push(
            h(
              'div',
              {
                className: 'bili-recap-progress',
                role: 'progressbar',
                'aria-label': tr('ffmpegStatusDownloading'),
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                ...(percent === null ? {} : { 'aria-valuenow': percent }),
              },
              h('div', {
                className: `bili-recap-progress-bar${percent === null ? ' bili-recap-progress-bar--indeterminate' : ''}`,
                ...(percent === null ? {} : { style: { width: `${percent}%` } }),
              }),
            ),
          )
          children.push(
            h(
              'p',
              { className: 'bili-recap-muted' },
              total > 0
                ? `${formatBytes(received)} / ${formatBytes(total)} · ${percent}%`
                : formatBytes(received),
            ),
          )
        } else if (status === 'extracting') {
          children.push(h('p', { className: 'bili-recap-warn' }, tr('ffmpegExtractingText')))
          children.push(
            h(
              'div',
              {
                className: 'bili-recap-progress',
                role: 'progressbar',
                'aria-label': tr('ffmpegStatusExtracting'),
              },
              h('div', { className: 'bili-recap-progress-bar bili-recap-progress-bar--indeterminate' }),
            ),
          )
        } else if (status === 'missing') {
          children.push(
            h(
              'p',
              { className: 'bili-recap-warn' },
              tr(canDownload ? 'ffmpegMissingText' : 'ffmpegManualHelp'),
            ),
          )
          children.push(
            h(
              'div',
              { className: 'bili-recap-actions' },
              canDownload && button(tr('ffmpegDownload'), downloadFfmpeg, { primary: true }),
              button(tr('ffmpegRedetect'), redetectFfmpeg),
            ),
          )
        } else if (status === 'error') {
          children.push(
            h('p', { className: 'bili-recap-error', role: 'alert' }, ff.error || tr('ffmpegStatusError')),
          )
          if (state.manualFfmpegPath)
            children.push(h('p', { className: 'bili-recap-desc' }, tr('ffmpegManualFix')))
          children.push(
            h(
              'div',
              { className: 'bili-recap-actions' },
              canDownload && button(tr('ffmpegRetryDownload'), downloadFfmpeg, { primary: true }),
              button(tr('ffmpegRedetect'), redetectFfmpeg),
            ),
          )
        } else {
          children.push(h('p', { className: 'bili-recap-muted' }, tr('loading')))
        }

        const pathField = h(
          'div',
          { className: 'bili-recap-field' },
          h(
            'label',
            { className: 'bili-recap-label', htmlFor: 'bili-recap-ffmpeg-path' },
            tr('ffmpegManualLabel'),
          ),
          h(
            'div',
            { className: 'bili-recap-field-row' },
            h('input', {
              id: 'bili-recap-ffmpeg-path',
              className: 'bili-recap-input',
              type: 'text',
              value: pathDraft,
              placeholder: tr('ffmpegManualPlaceholder'),
              spellCheck: false,
              onChange: (event) => setPathDraft(event.target.value),
            }),
            button(tr('ffmpegSavePath'), savePath, { disabled: pathDraft.trim() === '' }),
            button(tr('ffmpegClearPath'), clearPath, {
              disabled: pathDraft.trim() === '' && !state.manualFfmpegPath,
            }),
          ),
        )
        if (status !== 'downloading' && status !== 'extracting') {
          children.push(
            status === 'ok' && !state.manualFfmpegPath
              ? h('details', null, h('summary', null, tr('ffmpegChangePath')), pathField)
              : pathField,
          )
        }

        return h('section', { className: 'bili-recap-card' }, ...children)
      }

      function dataCard() {
        return h(
          'section',
          { className: 'bili-recap-card' },
          h('h2', { className: 'bili-recap-h2' }, tr('dataTitle')),
          h('p', { className: 'bili-recap-desc' }, tr('dataDesc')),
          h('p', { className: 'bili-recap-muted' }, `${tr('dataDirLabel')}：`),
          h('code', { className: 'bili-recap-path' }, state?.dataDir || '—'),
        )
      }

      const header = h(
        'header',
        null,
        h('h1', { className: 'bili-recap-title' }, tr('title')),
        h('p', { className: 'bili-recap-subtitle' }, tr('subtitle')),
        h('p', { className: 'bili-recap-subtitle' }, tr('billing')),
      )

      let content
      if (!state) {
        content = h(
          'div',
          { className: 'bili-recap-card' },
          h(
            'p',
            { className: loadError ? 'bili-recap-error' : 'bili-recap-muted' },
            loadError ? `${tr('loadFailed')} ${loadError}` : tr('loading'),
          ),
          loadError
            ? h(
                'div',
                { className: 'bili-recap-actions' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'bili-recap-btn',
                    onClick: () => {
                      setLoadError('')
                      api('/state')
                        .then(loadState)
                        .catch((reason) => setLoadError(String(reason?.message ?? reason)))
                    },
                  },
                  tr('retryLoad'),
                ),
              )
            : null,
        )
      } else {
        content = [
          error ? h('div', { className: 'bili-recap-error-box', role: 'alert' }, error) : null,
          notice ? h('div', { className: 'bili-recap-notice', role: 'status' }, notice) : null,
          !accountOnly && ffmpegCard(),
          cookieCard(),
          !accountOnly && dataCard(),
        ]
      }

      if (accountOnly) return h('div', { className: 'bili-recap-inner br-account' }, content)

      return h(
        React.Fragment,
        null,
        h('style', null, CSS),
        h(
          'section',
          { className: 'bili-recap-page' },
          h(
            'div',
            { className: 'bili-recap-inner' },
            header,
            ...(Array.isArray(content) ? content : [content]),
            h(
              'div',
              { className: 'bili-recap-footer' },
              h('span', null, `${tr('versionLabel')} ${state?.version ? `v${state.version}` : ''}`),
              h('span', null, 'dsh-bili-recap'),
            ),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }))
        ctx.effect(() => {
          const style = document.createElement('style')
          style.textContent = recapCss
          document.head.appendChild(style)
          return () => style.remove()
        })
        const t = ctx.locale.bind(NS)
        ctx.inject(['theme'], (c) => {
          updateReaderTheme(c.theme?.getTheme?.())
          c.on('theme/change', updateReaderTheme)
          c.on('dispose', () => {
            hostScheme = undefined
          })
        })
        ctx.inject(['sidebarRightTabs', 'sidebarRight', 'layout'], (c) => {
          const id = 'dsh-bili-recap/article'
          c.effect(() =>
            c.sidebarRightTabs.register({
              id,
              kind: 'biliReading',
              priority: 'builtin',
              title: () => '视频阅读',
            }),
          )
          c.slots.inject('sidebar.right.pane.tab', () =>
            c.slots.register({ name: 'sidebar.right.pane.tab', key: id }, Tab),
          )
          layout = c.layout
          side = c.sidebarRight
          c.on('dispose', () => {
            side = layout = undefined
          })
        })
        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register(
            { name: 'plugins.bundle.config', key: 'dsh-bili-recap', locale: NS },
            BiliRecapPage,
          ),
        )
        ctx.slots.inject('conversation.chat.markdown.fence', () =>
          ctx.slots.register(
            { name: 'conversation.chat.markdown.fence', key: 'bili-recap', id: 'dsh-bili-recap/reader' },
            Card,
          ),
        )
        ctx.slots.inject('conversation.chat.turnTail', () =>
          ctx.slots.register(
            {
              name: 'conversation.chat.turnTail',
              id: 'dsh-bili-recap/turn-recovery',
              order: 60,
            },
            RecapTail,
          ),
        )
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 30,
              label: () => t('nav'),
            },
            BiliRecapIcon,
          ),
        )
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
            },
            (props) =>
              h(
                'div',
                { className: 'bili-recap-page', style: { height: '100%', overflow: 'auto' } },
                h('style', null, CSS),
                h(History, { ...props, t }),
              ),
          ),
        )
      },
    }
  },
})
