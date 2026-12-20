/**
 * Bilibili link detection and time formatting helpers.
 *
 * The input is usually a chat message: a bare link, a Bilibili share blob, or
 * a sentence containing one. Only Bilibili video links are accepted. Short
 * links are returned as references for the async resolver in bilibili.js.
 */

const URL_IN_TEXT_RE = /(?:(?:https?:)?\/\/)[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+/gi
const TRAILING_PUNCTUATION_RE = /[.,;:!?，。；：！？)\]}）】》」』]+$/u
const BVID_PATTERN = /^BV[0-9A-Za-z]{10}$/

/** @param {string} host */
function isBilibiliHost(host) {
  const normalized = host.toLowerCase()
  return normalized === 'bilibili.com' || normalized.endsWith('.bilibili.com')
}

/**
 * @param {string | null | undefined} value
 * @returns {number | undefined}
 */
function parsePageNumber(value) {
  if (value === null || value === undefined) return undefined
  if (!/^\d+$/.test(String(value))) return undefined
  const page = Number(value)
  return Number.isSafeInteger(page) && page >= 1 ? page : undefined
}

/**
 * Extract the first Bilibili video reference in text.
 *
 * @param {unknown} input
 * @returns {{kind:'video', bvid?:string, aid?:number, page?:number, pageInvalid?:boolean} | {kind:'short', url:string, page?:number, pageInvalid?:boolean} | null}
 */
export function extractBilibiliReference(input) {
  const text = String(input ?? '')
  const urls = text.match(URL_IN_TEXT_RE) ?? []

  for (const raw of urls) {
    const cleaned = raw.replace(TRAILING_PUNCTUATION_RE, '')
    let url
    try {
      url = new URL(cleaned.startsWith('//') ? `https:${cleaned}` : cleaned)
    } catch {
      continue
    }
    const host = url.hostname.toLowerCase()
    const pageParameter = url.searchParams.get('p')
    const page = parsePageNumber(pageParameter)
    const pageInvalid = pageParameter !== null && page === undefined
    const pageFields = pageInvalid ? { pageInvalid: true } : page === undefined ? {} : { page }

    if (host === 'b23.tv' || host === 'bili2233.cn') {
      return { kind: 'short', url: url.href, ...pageFields }
    }
    if (!isBilibiliHost(host)) continue

    const match = url.pathname.match(/^\/video\/(BV[0-9A-Za-z]{10}|av\d+)(?:\/|$)/i)
    if (match === null) continue
    const id = match[1]
    if (id.toLowerCase().startsWith('bv')) {
      if (!BVID_PATTERN.test(id)) continue
      return { kind: 'video', bvid: id, ...pageFields }
    }
    return { kind: 'video', aid: Number(id.slice(2)), ...pageFields }
  }

  // A user may paste a bare BV id or an `av` id without a URL.
  // Don't treat a BV id inside an artifact path (…\work\BV1…-p1\summary.md)
  // or a work-directory name as a fresh summary request.
  const bv = text.match(new RegExp('(?<![0-9A-Za-z_/\\\\-])BV[0-9A-Za-z]{10}(?![0-9A-Za-z_/-])'))
  if (bv !== null) return { kind: 'video', bvid: bv[0] }
  const av = text.match(/(?<![0-9A-Za-z])av(\d+)(?!\d)/i)
  if (av !== null) {
    const aid = Number(av[1])
    if (Number.isSafeInteger(aid) && aid > 0) return { kind: 'video', aid }
  }
  return null
}

/**
 * Parse a canonical Bilibili video URL, returning null for anything else.
 *
 * @param {string} value
 */
export function parseBilibiliVideoUrl(value) {
  const ref = extractBilibiliReference(value)
  return ref?.kind === 'video' ? ref : null
}

/** @param {unknown} value */
export function isValidWorkId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value)
}

/**
 * Format seconds as a compact timestamp. Hours are only shown when needed.
 *
 * @param {number} seconds
 */
export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/**
 * Parse `mm:ss`, `h:mm:ss`, or a numeric string into seconds.
 * Returns null when the text is not a valid timestamp.
 *
 * @param {unknown} value
 * @returns {number | null}
 */
export function parseTimestamp(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null
  }
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (text === '') return null
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const numeric = Number(text)
    return Number.isFinite(numeric) && numeric >= 0 ? numeric : null
  }
  const parts = text.split(':')
  if (parts.length < 2 || parts.length > 3) return null
  if (!parts.every((part) => /^\d+(?:\.\d+)?$/.test(part))) return null
  const numbers = parts.map(Number)
  const [hours, minutes, seconds] = parts.length === 3 ? numbers : [0, numbers[0], numbers[1]]
  if (minutes >= 60 || seconds >= 60) return null
  return hours * 3600 + minutes * 60 + seconds
}

/** @param {number} seconds */
export function timeSlug(seconds) {
  return formatTime(seconds).replaceAll(':', 'm') + 's'
}

// Only change the copy delegated to the worker, never the user's original message.
export function cleanShareLinks(text) {
  return String(text ?? '').replace(URL_IN_TEXT_RE, (raw) => {
    const link = raw.replace(TRAILING_PUNCTUATION_RE, '')
    if (!link.includes('?') || extractBilibiliReference(link) === null) return raw
    const url = new URL(link.startsWith('//') ? 'https:' + link : link)
    for (const k of [...url.searchParams.keys()])
      if (
        /^(?:share_.*|buvid|from_spmid|is_story_h5|mid|plat_id|spmid|timestamp|unique_k|up_id|vd_source|spm_id_from)$/i.test(
          k,
        )
      )
        url.searchParams.delete(k)
    return url.href + raw.slice(link.length)
  })
}
