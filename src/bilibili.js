import { measure } from './timing.js'
/**
 * Bilibili metadata, subtitle, and play-info client.
 *
 * This file has no DSH imports, which keeps the parsing and API logic easy to
 * test with Node's built-in test runner. All outbound requests pass through
 * one PoliteQueue: one at a time, with a configurable quiet interval.
 */

import { cleanShareLinks, extractBilibiliReference, parseBilibiliVideoUrl } from './url.js'
import { PoliteQueue, sleep } from './polite.js'
import { isMediaTooShort } from './media-utils.js'
import { mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'

export const BILI_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
export const BILI_REFERER = 'https://www.bilibili.com/'
const COOKIE_VALUE_RE = /^[A-Za-z0-9%._~+/*-]+$/
const API_ORIGIN = 'https://api.bilibili.com'
const TRUSTED_SUFFIXES = [
  'bilibili.com',
  'b23.tv',
  'bili2233.cn',
  'hdslb.com',
  'bilivideo.com',
  'bilivideo.cn',
  'biliapi.net',
]

const RISK_API_CODES = new Set([-352, -412, -799])
const RISK_HTTP = new Set([412, 429])
const RETRYABLE_API_CODES = new Set([-509])
const RETRYABLE_HTTP = new Set([408, 425, 500, 502, 503, 504])

export class BiliApiError extends Error {
  /**
   * @param {string} message
   * @param {{code?: number, status?: number, path?: string}} [info]
   */
  constructor(message, info = {}) {
    super(message)
    this.name = 'BiliApiError'
    this.code = info.code
    this.status = info.status
    this.path = info.path
  }
}

export class IncompleteMediaError extends BiliApiError {}

export class BiliInputError extends Error {
  constructor(message, code) {
    super(message)
    this.name = 'BiliInputError'
    if (code) this.code = code
  }
}

/** @param {string} host */
function trustedMediaUrl(url) {
  if (typeof url !== 'string' || !URL.canParse(url)) return false
  const u = new URL(url)
  return /^https?:$/.test(u.protocol) && !u.username && !u.password && isTrustedHost(u.hostname)
}

function isTrustedHost(host) {
  const normalized = host.toLowerCase()
  return TRUSTED_SUFFIXES.some((suffix) => normalized === suffix || normalized.endsWith(`.${suffix}`))
}

/** @param {string} raw */
function toHttpsUrl(raw) {
  const value = String(raw ?? '').trim()
  if (value === '') return ''
  if (value.startsWith('//')) return `https:${value}`
  return value
}

/**
 * Clean a pasted browser Cookie header. The stored record is a full Cookie
 * string; the service's own cookie record is never logged or sent elsewhere.
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function cleanCookie(raw) {
  let text = String(raw ?? '').trim()
  if (
    text.length >= 2 &&
    ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'")))
  ) {
    text = text.slice(1, -1).trim()
  }
  return text
    .replace(/^cookie\s*[:：]\s*/i, '')
    .replace(/\r?\n+/g, '; ')
    .split(';')
    .map((part) => {
      const entry = part.trim()
      if (entry === '') return ''
      const equals = entry.indexOf('=')
      if (equals < 0) return entry
      return `${entry.slice(0, equals).trim()}=${entry.slice(equals + 1).trim()}`
    })
    .filter(Boolean)
    .join('; ')
}

/** @param {unknown} raw @param {string} name */
function cleanCookieField(raw, name) {
  let value = String(raw ?? '').trim()
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim()
  }
  value = value.replace(new RegExp(`^${name}\\s*=\\s*`, 'i'), '').trim()
  return value.replace(/;+\s*$/, '').trim()
}

/**
 * Build a Cookie header from the settings-page SESSDATA field. This is the
 * normal UI path: users paste a plain value rather than a raw Cookie header.
 * The value may still include its leading `SESSDATA=` by accident.
 *
 * @param {{sessdata?: unknown}} input
 */
export function cookieFromFields(input) {
  const sessdata = cleanCookieField(input?.sessdata, 'SESSDATA')
  if (sessdata === '') {
    return { ok: false, error: '请填写 SESSDATA 的值（粘贴 Cookie 里的 Value，不需要写 SESSDATA=）。' }
  }
  if (sessdata.length < 16 || !COOKIE_VALUE_RE.test(sessdata)) {
    return { ok: false, error: 'SESSDATA 的值格式不对。请只粘贴值本身，不要带空格、分号或整段 Cookie。' }
  }
  return validateCookie(`SESSDATA=${sessdata}`)
}

/**
 * @param {unknown} raw
 * @returns {{ok: true, cookie: string} | {ok: false, error: string}}
 */
export function validateCookie(raw) {
  let cookie = cleanCookie(raw)
  if (cookie === '') return { ok: false, error: 'Cookie 不能为空。' }
  // A common copy is the SESSDATA value alone from the browser's Cookie
  // table. Accept it and add the cookie name instead of rejecting a value
  // that the user cannot easily tell apart from a Cookie header.
  if (!cookie.includes('=')) {
    const value = cookie.replace(/[\s;]+/g, '')
    if (value.length < 16 || !COOKIE_VALUE_RE.test(value)) {
      return {
        ok: false,
        error: '未能识别 Cookie。请粘贴包含 SESSDATA 的 Cookie 字符串，或只粘贴 SESSDATA 的值。',
      }
    }
    cookie = `SESSDATA=${value}`
  }
  const parts = cookie
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
  const sessdataIndex = parts.findIndex((part) => /^sessdata\s*=/i.test(part))
  if (sessdataIndex < 0) {
    return {
      ok: false,
      error: 'Cookie 中缺少 SESSDATA。请粘贴包含 SESSDATA 的 Cookie 字符串，或只粘贴 SESSDATA 的值。',
    }
  }
  const sessdataValue = parts[sessdataIndex].slice(parts[sessdataIndex].indexOf('=') + 1).trim()
  if (sessdataValue === '') return { ok: false, error: 'SESSDATA 的值为空。请重新复制 B 站 Cookie。' }
  parts[sessdataIndex] = `SESSDATA=${sessdataValue}`
  cookie = parts.join('; ')
  if (cookie.length > 32768)
    return { ok: false, error: 'Cookie 太长（超过 32 KiB），请只复制请求头里的 Cookie 值。' }
  return { ok: true, cookie }
}

/** @param {string} text */
export function textFromMessageContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((block) =>
      block && typeof block === 'object' && block.type === 'text' ? String(block.text ?? '') : '',
    )
    .join('\n')
}

/**
 * @param {string} url
 * @returns {string}
 */
function normalizedSubtitleUrl(url) {
  return toHttpsUrl(url)
}

/**
 * Pick the most useful subtitle track. Human Chinese first, then AI Chinese,
 * then human English, then AI English, then anything else.
 *
 * @param {any[]} subtitles
 */
export function orderSubtitleTracks(subtitles) {
  const score = (track) => {
    const lan = String(track?.lan ?? '').toLowerCase()
    let value = 10
    if (['zh-cn', 'zh-hans', 'zh', 'zh-sg'].includes(lan)) value = 100
    else if (['zh-tw', 'zh-hant', 'zh-hk', 'zh-mo'].includes(lan)) value = 85
    else if (lan === 'ai-zh' || lan.startsWith('ai-zh-')) value = 75
    else if (lan.startsWith('en') && !lan.startsWith('ai-')) value = 65
    else if (lan.startsWith('ai-en')) value = 55
    if (track?.type === 0 && value < 100) value += 1
    if (track?.is_lock === true) value -= 4
    return value
  }
  return [...subtitles].sort((a, b) => score(b) - score(a))
}

/**
 * @param {any[]} body
 */
export function subtitleBodyToSegments(body) {
  if (!Array.isArray(body)) return []
  const segments = []
  for (const item of body) {
    if (!item || typeof item !== 'object') continue
    const text = String(item.content ?? '').trim()
    const start = Number(item.from)
    const end = Number(item.to)
    if (text === '' || !Number.isFinite(start) || !Number.isFinite(end)) continue
    segments.push({
      start: Math.max(0, start),
      end: Math.max(start, end),
      text,
    })
  }
  segments.sort((a, b) => a.start - b.start)
  return segments
}

/**
 * @param {string | null} retryAfter
 */
function retryAfterMs(retryAfter) {
  if (retryAfter !== null && retryAfter !== undefined) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
    const date = Date.parse(retryAfter)
    if (Number.isFinite(date)) return Math.max(0, date - Date.now())
  }
}

function retryDelay(attempt, retryAfter) {
  return Math.min(60_000, retryAfterMs(retryAfter) ?? 2500 * 2 ** attempt)
}

export class BiliClient {
  /**
   * @param {{getCookie?: () => Promise<string | undefined | null>, minIntervalMs?: number,
   *   maxRetries?: number, fetchImpl?: typeof fetch}} [options]
   */
  constructor({
    getCookie = async () => undefined,
    minIntervalMs = 1500,
    maxRetries = 2,
    fetchImpl = globalThis.fetch,
  } = {}) {
    this.getCookie = getCookie
    this.maxRetries = maxRetries
    this.fetchImpl = fetchImpl
    this.cooldownUntil = 0
    this.queue = new PoliteQueue({ minIntervalMs, beforeStart: () => this._checkCooldown() })
  }

  _checkCooldown() {
    const remaining = this.cooldownUntil - Date.now()
    if (remaining > 0)
      throw new BiliApiError(
        `B 站请求正在冷却中，请约 ${Math.ceil(remaining / 1000)} 秒后再试。这期间不会发起新的请求。`,
      )
  }

  _rejectRisk(response, payload, path) {
    const code = payload?.code
    const message =
      (typeof payload?.message === 'string' && payload.message.trim()) || `HTTP ${response.status}`
    const waitMs = Math.max(60_000, retryAfterMs(response.headers.get('retry-after')) ?? 0)
    this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + waitMs)
    throw new BiliApiError(
      `B 站接口限流/风控（code ${code ?? '未知'}）：${message}。插件已暂停后续 B 站请求约 ${Math.ceil(waitMs / 1000)} 秒，请稍候再试，不要连续重试。`,
      { code: Number.isFinite(Number(code)) ? Number(code) : undefined, status: response.status, path },
    )
  }

  /**
   * @param {string} url
   * @param {{auth?: boolean|'required'}} [options]
   */
  async _headers(url, { auth = true } = {}) {
    const host = new URL(url).hostname.toLowerCase()
    if (!isTrustedHost(host)) throw new BiliInputError(`拒绝访问非 B 站域名：${host}`)
    const headers = {
      'User-Agent': BILI_UA,
      Referer: BILI_REFERER,
      Origin: 'https://www.bilibili.com',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      Accept: 'application/json, text/plain, */*',
    }
    // SESSDATA only ever goes to the API host. Media and subtitle CDN URLs
    // are signed by the API response; credentials must not travel to them.
    if (auth && host === 'api.bilibili.com') {
      let cookie = ''
      try {
        cookie = cleanCookie(await this.getCookie())
      } catch {
        cookie = ''
      }
      if (!cookie && auth === 'required') throw new BiliInputError('无法读取 B 站登录凭据')
      if (cookie !== '') headers.Cookie = cookie
    }
    return headers
  }

  /**
   *
   * @param {string} url
   * @param {{auth?: boolean|'required', json?: boolean, method?: string, redirect?: RequestRedirect, extraHeaders?: Record<string,string>, signal?: AbortSignal}} [options]
   */
  async _request(url, options = {}) {
    const {
      auth = true,
      json = false,
      method = 'GET',
      redirect = 'follow',
      extraHeaders,
      signal,
    } = /** @type {any} */ (options)
    return this.queue.run(async () => {
      const response = await this.fetchTrusted(url, { method, auth, signal, extraHeaders, redirect })
      const { status, headers } = response
      if (!json) return { status, headers, body: Buffer.from(await response.arrayBuffer()) }
      let payload
      try {
        payload = await response.json()
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
        payload = null
      }
      if (RISK_API_CODES.has(Number(payload?.code)))
        this._rejectRisk(response, payload, new URL(url).pathname)
      return { status, headers, payload }
    }, signal)
  }

  async fetchTrusted(url, { method = 'GET', auth = false, signal, extraHeaders, redirect = 'follow' } = {}) {
    for (let hop = 0; hop <= 5; hop++) {
      if (!trustedMediaUrl(url)) throw new BiliInputError('请求域名不在允许范围', 'MEDIA_HOST')
      const headers = await this._headers(url, { auth: hop === 0 && auth })
      if (hop === 0 && extraHeaders) Object.assign(headers, extraHeaders)
      const response = await this.fetchImpl(url, { method, headers, signal, redirect: 'manual' })
      if (RISK_HTTP.has(response.status)) {
        const target = new URL(url)
        const api = target.origin === API_ORIGIN
        let payload
        if (api) payload = await response.json().catch(() => null)
        else await response.body?.cancel().catch(() => {})
        this._rejectRisk(response, payload, api ? target.pathname : undefined)
      }
      if (redirect === 'manual' || ![301, 302, 303, 307, 308].includes(response.status)) return response
      await response.body?.cancel()
      const target = response.headers.get('location')
      if (!target || redirect === 'error') throw new BiliInputError('无效跳转')
      const next = new URL(target, url)
      if (new URL(url).protocol === 'https:' && next.protocol !== 'https:')
        throw new BiliInputError('拒绝降级跳转', 'MEDIA_HOST')
      url = next.href
    }
    throw new BiliInputError('跳转次数过多')
  }

  async checkLogin() {
    const signal = AbortSignal.timeout(8000)
    // A queued request sees the abort only when the preceding download releases its slot.
    const deadline = new Promise((resolve) => {
      signal.onabort = () => resolve({})
    })
    try {
      const request = this._request(API_ORIGIN + '/x/web-interface/nav', {
        auth: 'required',
        json: true,
        redirect: 'error',
        signal,
      })
      const { status, payload } = await Promise.race([request, deadline])
      if (status === 200) {
        if (payload?.code === -101) return 'expired'
        if (payload?.code === 0 && typeof payload.data?.isLogin === 'boolean')
          return payload.data.isLogin ? 'valid' : 'expired'
      }
    } catch {
      return 'unknown'
    } finally {
      signal.onabort = null
    }
    return 'unknown'
  }

  /**
   * @param {string} path
   * @param {Record<string, string | number>} params
   * @param {{signal?: AbortSignal, auth?: boolean}} [options]
   */
  async _getJson(path, params = {}, { signal, auth = true } = {}) {
    const url = new URL(path, API_ORIGIN)
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value))
    let lastFailure
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      signal?.throwIfAborted?.()
      let response
      try {
        response = await this._request(url.href, { auth, signal, json: true })
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error
        if (error?.name === 'BiliInputError' || error instanceof BiliApiError) throw error
        lastFailure = error
        if (attempt >= this.maxRetries) break
        await sleep(retryDelay(attempt, null), signal)
        continue
      }
      const { payload } = response
      const code = payload && typeof payload === 'object' ? payload.code : undefined
      if (response.status >= 200 && response.status < 300 && payload && code === 0) return payload.data
      const message =
        (payload && typeof payload.message === 'string' && payload.message.trim()) ||
        `HTTP ${response.status}`
      const retryable = RETRYABLE_HTTP.has(response.status) || RETRYABLE_API_CODES.has(Number(code))
      if (retryable && attempt < this.maxRetries) {
        await sleep(retryDelay(attempt, response.headers.get('retry-after')), signal)
        continue
      }
      let friendly = `B 站接口返回错误（${path}，code ${code ?? '未知'}）：${message}`
      if (code === -101) {
        friendly += '。B 站账号未登录，可能需要在“B站视频设置”中重新粘贴 Cookie。'
      }
      throw new BiliApiError(friendly, {
        code: Number.isFinite(Number(code)) ? Number(code) : undefined,
        status: response.status,
        path,
      })
    }
    if (lastFailure) throw lastFailure
    throw new BiliApiError(`B 站接口请求失败：${path}`)
  }

  /**
   * Follow b23.tv redirects to a Bilibili video URL.
   *
   * @param {string} shortUrl
   * @param {AbortSignal=} signal
   */
  async resolveShortLink(shortUrl, signal) {
    let current = toHttpsUrl(shortUrl)
    for (let hop = 0; hop < 6; hop += 1) {
      const response = await this._request(current, { auth: false, redirect: 'manual', signal })
      const location = response.headers.get('location')
      if ([301, 302, 303, 307, 308].includes(response.status) && location) {
        current = new URL(location, current).href
        continue
      }
      break
    }
    // A non-redirect 200 (for example b23.tv's JSON "-404") is invalid; do not
    // mine arbitrary page text for a link.
    const direct = parseBilibiliVideoUrl(current)
    if (direct === null) {
      throw new BiliInputError(
        '这个 b23 短链没有指向受支持的 B 站普通视频投稿（可能是番剧、专栏或已失效链接）。',
      )
    }
    return { url: current, ref: direct }
  }

  /**
   * Resolve any supported user input (URL, share blob, BV/av id) to a video
   * view and one concrete page.
   *
   * @param {string} input
   * @param {AbortSignal=} signal
   */
  async resolveVideo(input, signal) {
    let ref = extractBilibiliReference(input)
    if (ref === null)
      throw new BiliInputError('没有找到 B 站视频链接。请发送一个 bilibili.com/video/BV… 或 b23.tv 链接。')
    if (ref.kind === 'short' && !ref.pageInvalid) {
      const resolved = await this.resolveShortLink(cleanShareLinks(ref.url), signal)
      ref = { ...resolved.ref, page: ref.page ?? resolved.ref.page }
    }
    if (ref.pageInvalid === true) throw new BiliInputError('分 P 参数 p 无效，请使用正整数（例如 ?p=2）。')
    const view = await this.getView(ref, signal)
    if (view && typeof view.redirect_url === 'string' && view.redirect_url !== '') {
      throw new BiliInputError('这个链接指向番剧/影视等非普通投稿内容，v0.1 暂不支持。')
    }
    if (view?.premiere !== null && view?.premiere !== undefined) {
      throw new BiliInputError('这是首映/预约类内容，v0.1 暂不支持。')
    }
    if (Number.isFinite(Number(view?.state)) && Number(view.state) < 0) {
      throw new BiliInputError(`这个视频当前不可访问（B 站状态 ${view.state}）。`)
    }
    if (view?.rights?.is_stein_gate === 1) {
      throw new BiliInputError('这是互动视频，v0.1 暂不作线性总结。')
    }
    if (
      (view?.is_upower_exclusive === true || view?.is_upower_exclusive_with_qa === true) &&
      view?.is_upower_play !== true
    ) {
      throw new BiliInputError(
        '这是充电专属视频，当前账号没有观看整片的权限。请在“B站视频设置”中配置有权限的 B 站 Cookie 后再试；不会拿试看片段冒充完整视频。',
      )
    }
    const bvid = String(view?.bvid ?? ref.bvid ?? '')
    if (!/^BV[0-9A-Za-z]{10}$/.test(bvid)) throw new BiliInputError('B 站接口没有返回有效的 BV 号。')

    const pages = Array.isArray(view.pages) && view.pages.length > 0 ? view.pages : null
    const pageNo = ref.page ?? 1
    if (pages !== null) {
      if (!Number.isInteger(pageNo) || pageNo < 1 || pageNo > pages.length) {
        throw new BiliInputError(`视频只有 ${pages.length} 个分 P，找不到第 ${pageNo} P。`)
      }
    } else if (pageNo !== 1) {
      throw new BiliInputError('这个视频没有分 P 信息，无法选择指定的分 P。')
    }
    const page =
      pages === null
        ? { cid: view.cid, duration: view.duration, part: view.title, page: 1 }
        : (pages.find((item) => Number(item.page) === pageNo) ?? pages[pageNo - 1])
    if (!Number.isFinite(Number(page?.cid)))
      throw new BiliInputError('B 站接口没有返回有效的 cid，视频可能不可访问。')
    const duration = Number(page.duration ?? view.duration ?? 0)
    if (!(duration > 0)) throw new BiliInputError('视频时长无效，无法处理。')

    const title = String(view.title ?? '').trim() || bvid
    const pageTitle = String(page.part ?? '').trim() || title
    const pageCount = pages?.length ?? 1
    return {
      bvid,
      aid: view.aid,
      cid: Number(page.cid),
      page: pageNo,
      pageCount,
      title,
      pageTitle,
      owner: String(view.owner?.name ?? ''),
      ownerMid: view.owner?.mid,
      duration,
      description: String(view.desc ?? '').slice(0, 1000),
      cover: typeof view.pic === 'string' ? toHttpsUrl(view.pic) : undefined,
      watchUrl: `https://www.bilibili.com/video/${bvid}${pageNo > 1 ? `?p=${pageNo}` : ''}`,
      timeLinkTemplate: `https://www.bilibili.com/video/${bvid}?p=${pageNo}&t={seconds}`,
      raw: view,
    }
  }

  /** @param {{bvid?: string, aid?: number}} ref @param {AbortSignal=} signal */
  async getView(ref, signal) {
    const params = ref.bvid ? { bvid: ref.bvid } : { aid: ref.aid }
    const view = await this._getJson('/x/web-interface/view', params, { signal })
    if (!view || typeof view !== 'object') throw new BiliApiError('B 站没有返回视频信息。')
    return view
  }

  /**
   * Fetch player metadata (subtitle list lives there) for one page.
   *
   * @param {string} bvid
   * @param {number} cid
   * @param {AbortSignal=} signal
   */
  async getPlayer(bvid, cid, signal) {
    let firstError
    for (const path of ['/x/player/wbi/v2', '/x/player/v2']) {
      try {
        const player = await this._getJson(path, { bvid, cid }, { signal })
        if (player && typeof player === 'object') return { player, error: undefined }
      } catch (error) {
        firstError ??= error
        if (signal?.aborted) throw signal.reason ?? error
      }
    }
    return { player: null, error: firstError }
  }

  /**
   * Try every available subtitle track in preference order. A missing or
   * locked track is not fatal; the caller falls back to DeepSeek ASR.
   *
   * @param {string} bvid
   * @param {number} cid
   * @param {AbortSignal=} signal
   */
  async getSubtitles(bvid, cid, signal) {
    const { player, error } = await this.getPlayer(bvid, cid, signal)
    if (player === null) {
      return {
        status: 'error',
        language: null,
        languageLabel: null,
        segments: null,
        warning: `字幕列表不可用，已转用 ASR：${error?.message ?? '未知错误'}`,
      }
    }
    const tracks = Array.isArray(player?.subtitle?.subtitles) ? player.subtitle.subtitles : []
    if (tracks.length === 0) {
      return {
        status: 'none',
        language: null,
        languageLabel: null,
        segments: null,
        warning:
          player.login_mid === 0
            ? '本次播放未登录，未获取到字幕，已转用 DeepSeek ASR。可在“B站视频 → B站账号”核验登录。'
            : 'B 站没有返回可用的字幕，已转用 DeepSeek ASR。',
      }
    }
    const attempts = []
    for (const track of orderSubtitleTracks(tracks)) {
      const subtitleUrl = normalizedSubtitleUrl(track?.subtitle_url)
      if (subtitleUrl === '') continue
      try {
        const response = await this._request(subtitleUrl, { auth: false, signal, json: true })
        if (response.status < 200 || response.status >= 300) throw new Error(`HTTP ${response.status}`)
        const segments = subtitleBodyToSegments(response.payload?.body)
        if (segments.length === 0) {
          attempts.push(`${track.lan_doc || track.lan || '字幕'}为空`)
          continue
        }
        return {
          status: 'ok',
          language: String(track.lan ?? ''),
          languageLabel: String(track.lan_doc ?? track.lan ?? ''),
          segments,
          warning: undefined,
        }
      } catch (error2) {
        attempts.push(`${track.lan_doc || track.lan || '字幕'}：${error2?.message ?? error2}`)
      }
    }
    return {
      status: 'error',
      language: null,
      languageLabel: null,
      segments: null,
      warning: `字幕轨道无法读取（${attempts.join('；')}），已转用 DeepSeek ASR。`,
    }
  }

  /**
   * Fetch a playable DASH stream for one page. Audio and video are chosen for
   * speech recognition and still-frame capture, not for downloading a movie.
   *
   * @param {string} bvid
   * @param {number} cid
   * @param {AbortSignal=} signal
   */
  async getPlayInfo(bvid, cid, signal, height = 1080, expectedSeconds) {
    const data = await this._getJson(
      '/x/player/playurl',
      {
        bvid,
        cid,
        qn: 80,
        fnval: 4048,
        fnver: 0,
        fourk: 1,
        try_look: 0,
        platform: 'pc',
      },
      { signal },
    )
    const seconds = Number(data?.timelength) / 1000
    if (Number(data?.is_preview) === 1) throw new IncompleteMediaError('仅返回试看片段，停止分析。')
    if (isMediaTooShort(seconds, expectedSeconds))
      throw new IncompleteMediaError('媒体时长与原片不符，停止分析。')
    const dash = data?.dash
    if (dash && typeof dash === 'object') {
      const audioList = Array.isArray(dash.audio) ? dash.audio : []
      const videoList = Array.isArray(dash.video) ? dash.video : []
      const playableAudio = audioList.filter((item) => pickUrl(item) !== '')
      const aacAudio = playableAudio.filter(
        (item) =>
          /^audio\/mp4/i.test(String(item.mimeType ?? '')) && /^mp4a\./i.test(String(item.codecs ?? '')),
      )
      const audio = [...(aacAudio.length > 0 ? aacAudio : playableAudio)].sort(
        (a, b) => (Number(a.bandwidth) || 0) - (Number(b.bandwidth) || 0),
      )[0]
      const videoPool = videoList.filter((item) => videoSource(item) !== '')
      const avc = videoPool.filter(
        (item) => Number(item.codecid) === 7 || /(?:^|[.\s])avc1/i.test(String(item.codecs ?? '')),
      )
      const preferred = avc.length > 0 ? avc : videoPool
      const under1080 = preferred.filter((item) => !Number(item.height) || Number(item.height) <= height)
      const chosenPool =
        under1080.length > 0 ? under1080 : [...preferred].sort((a, b) => a.height - b.height).slice(0, 1)
      const video = [...chosenPool].sort((a, b) => {
        const byHeight = (Number(b.height) || 0) - (Number(a.height) || 0)
        return byHeight !== 0 ? byHeight : (Number(b.bandwidth) || 0) - (Number(a.bandwidth) || 0)
      })[0]
      if (!audio && !video)
        throw new BiliApiError('这个视频没有可用的音视频流（可能需要登录、会员权限，或视频不可访问）。')
      return {
        audioUrl: audio ? pickUrl(audio) : '',
        audioBackups: trustedBackups(audio),
        audioCodecs: String(audio?.codecs ?? ''),
        audioBandwidth: Number(audio?.bandwidth) || 0,
        videoUrl: video ? videoSource(video) : '',
        videoCodecs: String(video?.codecs ?? ''),
        videoWidth: Number(video?.width) || 0,
        videoHeight: Number(video?.height) || 0,
        videoBandwidth: Number(video?.bandwidth) || 0,
        muxed: false,
      }
    }
    const parts = Array.isArray(data?.durl) ? data.durl : []
    if (parts.length > 1) throw new IncompleteMediaError('暂不支持分段播放流，无法核验全片，停止分析。')
    const url = videoSource(parts[0])
    if (url) {
      return {
        audioUrl: '',
        audioBackups: trustedBackups(parts[0]),
        audioCodecs: '',
        audioBandwidth: 0,
        videoUrl: url,
        videoCodecs: '',
        videoWidth: 0,
        videoHeight: 0,
        videoBandwidth: 0,
        muxed: true,
      }
    }
    throw new BiliApiError('这个视频没有可用的播放流（可能需要登录、会员权限，或视频不可访问）。')
  }

  /**
   * Download a Bilibili CDN resource into a local file, staying in the same
   * rate-limited queue as the JSON calls. The audio files used by ASR are
   * typically only a few to tens of MiB; the cap is just a runaway guard.
   *
   * @param {string} url
   * @param {string} destination
   * @param {{signal?: AbortSignal, maxBytes?: number, onProgress?: (received: number, total: number | null) => void}} [options]
   */
  async downloadToFile(url, destination, { signal, maxBytes = 1024 * 1024 * 1024, onProgress } = {}) {
    await mkdir(dirname(destination), { recursive: true })
    return this.queue.run(
      () =>
        measure('download', async () => {
          // CDN URLs are signed by the API; never attach the account Cookie here.
          const response = await this.fetchTrusted(url, { signal })
          if (!response.ok || response.body === null) {
            await response.body?.cancel().catch(() => {})
            throw new BiliApiError(`下载 B 站媒体失败：HTTP ${response.status}`, { status: response.status })
          }
          const headerLength = Number(response.headers.get('content-length'))
          const total = Number.isFinite(headerLength) && headerLength >= 0 ? headerLength : null
          if (total !== null && total > maxBytes) {
            await response.body.cancel().catch(() => {})
            throw new BiliApiError(`媒体文件过大（${total} 字节），已停止下载。`)
          }
          const handle = await open(destination, 'w')
          let received = 0
          try {
            const reader = response.body.getReader()
            while (true) {
              signal?.throwIfAborted?.()
              const { done, value } = await reader.read()
              if (done) break
              if (value === undefined) continue
              received += value.byteLength
              if (received > maxBytes) {
                try {
                  await reader.cancel()
                } catch {
                  /* ignore */
                }
                throw new BiliApiError(`媒体文件超过 ${maxBytes} 字节的安全上限，已停止下载。`)
              }
              await handle.writeFile(value)
              onProgress?.(received, total)
            }
          } finally {
            await handle.close()
          }
          return { bytes: received, total }
        }),
      signal,
    )
  }
}

/** @param {any} stream */
function pickUrl(stream) {
  const value = stream?.baseUrl ?? stream?.base_url ?? stream?.url ?? ''
  return typeof value === 'string' ? value : ''
}

function trustedBackups(stream) {
  const backups = stream?.backupUrl ?? stream?.backup_url
  return Array.isArray(backups) ? backups.filter(trustedMediaUrl) : []
}

function videoSource(stream) {
  const url = pickUrl(stream)
  return trustedMediaUrl(url) ? url : trustedBackups(stream)[0] || ''
}
