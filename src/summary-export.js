/**
 * Summary artifacts: a portable Markdown source of truth and a self-contained
 * HTML reading copy generated from that same Markdown.
 */

import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { basename, extname, resolve, sep } from 'node:path'
import { Marked } from 'marked'
import { formatTime } from './url.js'

export const MAX_EMBEDDED_IMAGE_BYTES = 25 * 1024 * 1024

/** @param {string} value */
export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function recapTitle(meta) {
  const title = String(meta?.title ?? '').trim()
  if (!(meta?.pageCount > 1 || meta?.page > 1)) return title
  const part = String(meta.pageTitle ?? '').trim()
  return title + ' · P' + (Number(meta.page) || 1) + (part && part !== title ? ' ' + part : '')
}

/** @param {unknown} value */
export function formatLocalTime(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`
}

export function transcriptSourceLabel(transcript) {
  if (!transcript) return '未知'
  if (transcript.source === 'visual') return '视觉分析 · ' + transcript.reason
  if (transcript.source === 'subtitle') {
    return `站方字幕${transcript.languageLabel ? `（${transcript.languageLabel}）` : ''}`
  }
  if (transcript.source === 'asr') {
    return `DeepSeek ASR（按约 ${Math.round(Number(transcript.chunkSeconds) || 60)} 秒分片；时间戳为分片起点）`
  }
  return transcript.sourceLabel || '未知'
}

/**
 * Compose the standalone Markdown document. `body` is the subagent's summary
 * and must already include the visual verification and uncertainty sections.
 *
 * @param {{meta: any, transcript: any, body: string, generatedAt?: Date | string}} options
 */
export function buildSummaryMarkdown({ meta, transcript, body, generatedAt = new Date() }) {
  const title = String(meta?.title ?? 'B 站视频回顾').trim()
  const owner = String(meta?.owner ?? '').trim() || '未知 UP 主'
  const duration = formatTime(Number(meta?.duration) || 0)
  const pageSuffix =
    Number(meta?.pageCount) > 1
      ? ` · P${meta.page}/${meta.pageCount}${meta.pageTitle ? ` ${meta.pageTitle}` : ''}`
      : ''
  const stamp = formatLocalTime(generatedAt)
  const source = transcriptSourceLabel(transcript)
  const bodyText = String(body ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
  const header = [
    `# ${title}`,
    '',
    `> UP 主：${owner} · 时长：${duration}${pageSuffix}  `,
    `> [在 B 站打开原视频](${meta.watchUrl})  `,
    `> 摘要来源：${source}${stamp ? ` · 生成时间：${stamp}` : ''}`,
    '',
  ].join('\n')
  return `${header}\n${bodyText}\n`
}

/**
 * Report missing default sections without refusing to save the user's text.
 *
 * @param {string} body
 */
export function inspectSummarySections(body) {
  const text = String(body ?? '')
  const missing = []
  if (!/(?:^|\n)#{1,4}\s*[^\n]*(?:视觉核验|核验记录|画面核验)/.test(text)) missing.push('视觉核验记录')
  if (!/(?:^|\n)#{1,4}\s*[^\n]*(?:不确定|未覆盖|局限|待核实)/.test(text)) missing.push('不确定或未覆盖项')
  return { missing }
}

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

/**
 * @param {string} href
 * @returns {string}
 */
function safeDecodeHref(href) {
  try {
    return decodeURIComponent(href)
  } catch {
    return href
  }
}

/**
 * @param {string} href
 * @param {string} outputDir
 */
function readLocalImage(href, outputDir) {
  const decoded = safeDecodeHref(String(href ?? '').trim())
  if (
    decoded === '' ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded) ||
    decoded.startsWith('/') ||
    decoded.startsWith('\\')
  ) {
    return null
  }
  const full = resolve(outputDir, decoded)
  const root = resolve(outputDir)
  if (full !== root && !full.startsWith(root + sep)) return null
  const extension = extname(full).toLowerCase()
  const mime = MIME_BY_EXT[extension]
  if (!mime) return null
  try {
    const bytes = readFileSync(full)
    if (bytes.length === 0 || bytes.length > MAX_EMBEDDED_IMAGE_BYTES) return null
    return { dataUrl: `data:${mime};base64,${bytes.toString('base64')}`, path: full }
  } catch {
    return null
  }
}

/**
 * Render Markdown to static HTML. Raw HTML in the Markdown is shown as text,
 * remote images are not fetched, relative local images are embedded as data
 * URLs, and only safe link protocols stay clickable.
 *
 * @param {string} markdown
 * @param {{outputDir: string}} options
 */
export function markdownToStaticHtml(markdown, { outputDir }) {
  const instance = new Marked({ gfm: true, breaks: false })
  const missingImages = []
  instance.use({
    renderer: {
      html(token) {
        return escapeHtml(token.text ?? token.raw ?? '')
      },
      image(token) {
        const alt = token.text ?? ''
        const local = readLocalImage(token.href, outputDir)
        if (local !== null) {
          return `<img src="${local.dataUrl}" alt="${escapeHtml(alt)}"${token.title ? ` title="${escapeHtml(token.title)}"` : ''} loading="lazy">`
        }
        missingImages.push(String(token.href ?? ''))
        return `<span class="missing-image">[图片不可用：${escapeHtml(alt || basename(String(token.href ?? '图片')))}]</span>`
      },
      link(token) {
        const href = String(token.href ?? '')
        const safe = /^(https?:|mailto:|#)/i.test(href)
        const inner = this.parser.parseInline(token.tokens)
        if (!safe) return `<span class="unsafe-link">${inner}</span>`
        const external = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
        return `<a href="${escapeHtml(href)}"${token.title ? ` title="${escapeHtml(token.title)}"` : ''}${external}>${inner}</a>`
      },
    },
  })
  const html = instance.parse(markdown)
  return { html: typeof html === 'string' ? html : String(html), missingImages: [...new Set(missingImages)] }
}

const IMAGE_MD_RE = /!\[([^\]]*)\]\(\s*(<[^>\n]+>|[^\s)]+)(?:\s+("[^"\n]*"|'[^'\n]*'))?\s*\)/g

/**
 * Convert relative image links in a summary into absolute paths for the DSH
 * chat viewer. DSH resolves chat-image paths against the session workspace,
 * not against summary.md; a relative `images/...` link there becomes a broken
 * preview even though the HTML export is correct. Absolute paths are served
 * through DSH's authenticated /api/file route.
 *
 * The caller may display the returned Markdown verbatim; relative links are
 * never emitted for local files. Missing local images become plain text so a
 * dead image placeholder does not appear.
 *
 * @param {string} markdown
 * @param {string} outputDir
 */
export function buildChatMarkdown(markdown, outputDir) {
  const root = resolve(outputDir)
  return String(markdown).replace(IMAGE_MD_RE, (match, alt, rawTarget, title) => {
    let target = String(rawTarget).trim()
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1)
    // Remote/data/other URI schemes are already directly usable by a browser.
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) return match
    const decoded = safeDecodeHref(target)
    const absolute = resolve(root, decoded)
    if (absolute !== root && !absolute.startsWith(root + sep)) return match
    if (!existsSync(absolute)) return `（图片缺失：${alt || basename(decoded)}）`
    const destination = absolute.replaceAll('\\', '/')
    return `![${alt}](<${destination}>${title ? ` ${title}` : ''})`
  })
}

/**
 * The two clickable links appended to every chat summary. DSH resolves
 * absolute file links in Markdown, so the user can open the illustrated HTML
 * or the editable Markdown without copying a path.
 *
 * @param {string} mdPath
 * @param {string} htmlPath
 */
export function buildSummaryFileLinks(mdPath, htmlPath) {
  const md = String(mdPath).replaceAll('\\', '/')
  const html = String(htmlPath).replaceAll('\\', '/')
  return [`[打开图文版 summary.html](<${html}>)`, `[查看 Markdown 原稿 summary.md](<${md}>)`].join('\n')
}

const PAGE_CSS = `
:root{color-scheme:light dark;--bg:#f3f1ed;--paper:#fffefa;--ink:#222327;--muted:#63666d;--line:#e2ded7;--accent:#c8406c;--soft:#f7eaf0;--code:#f1ede7}
@media (prefers-color-scheme:dark){:root{--bg:#15171a;--paper:#1e2126;--ink:#e9e7e3;--muted:#a5a8b0;--line:#343842;--accent:#ff87a9;--soft:#33212b;--code:#16181d}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;font-size:16px;line-height:1.78}
.recap{max-width:880px;margin:0 auto;padding:36px 18px 48px}
.paper{background:var(--paper);border:1px solid var(--line);border-radius:18px;padding:38px 48px 44px;box-shadow:0 14px 45px rgba(30,25,20,.07)}
.markdown-body>:first-child{margin-top:0}
.markdown-body h1{font-size:1.85em;line-height:1.3;letter-spacing:-.02em;margin:0 0 .6em}
.markdown-body h2{font-size:1.36em;line-height:1.4;margin:1.7em 0 .55em;padding-bottom:.28em;border-bottom:1px solid var(--line)}
.markdown-body h3{font-size:1.12em;margin:1.35em 0 .45em}
.markdown-body p{margin:.8em 0}
.markdown-body a{color:var(--accent);text-decoration:none;border-bottom:1px solid color-mix(in srgb,var(--accent) 40%,transparent)}
.markdown-body a:hover{text-decoration:underline}
.markdown-body blockquote{margin:1em 0;padding:.65em 1em;border-left:4px solid var(--accent);background:var(--soft);border-radius:0 8px 8px 0;color:var(--muted)}
.markdown-body blockquote p{margin:.35em 0}
.markdown-body ul,.markdown-body ol{padding-left:1.5em;margin:.65em 0}
.markdown-body li{margin:.28em 0}
.markdown-body li>p{margin:.3em 0}
.markdown-body img{display:block;max-width:100%;height:auto;margin:1.1em auto .7em;border-radius:10px;border:1px solid var(--line)}
.markdown-body code{font-family:"SFMono-Regular",Consolas,"Liberation Mono",Menlo,monospace;font-size:.9em;background:var(--code);padding:.15em .4em;border-radius:5px}
.markdown-body pre{background:var(--code);padding:14px 16px;border-radius:10px;overflow:auto;line-height:1.55}
.markdown-body pre code{background:none;padding:0}
.markdown-body table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse;margin:1em 0}
.markdown-body th,.markdown-body td{border:1px solid var(--line);padding:7px 11px;text-align:left;vertical-align:top}
.markdown-body th{background:var(--code)}
.markdown-body hr{border:none;border-top:1px solid var(--line);margin:1.7em 0}
.markdown-body .missing-image{display:inline-block;border:1px dashed var(--line);border-radius:6px;padding:.2em .5em;color:var(--muted)}
.markdown-body .unsafe-link{color:var(--muted)}
.recap-footer{margin:18px auto 0;max-width:700px;text-align:center;color:var(--muted);font-size:12px}
@media (max-width:640px){.recap{padding:16px 10px 30px}.paper{padding:24px 20px 30px;border-radius:13px}.markdown-body h1{font-size:1.5em}}
@media print{body{background:white}.recap{padding:0;max-width:none}.paper{border:none;box-shadow:none;padding:0}.recap-footer{display:none}a{color:inherit}}
`.trim()

/**
 * @param {{markdown: string, outputDir: string, title: string}} options
 */
export function buildSummaryHtml({ markdown, outputDir, title }) {
  const { html, missingImages } = markdownToStaticHtml(markdown, { outputDir })
  const document = [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="generator" content="dsh-bili-recap">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:">',
    `<title>${escapeHtml(title)} · Bili Recap</title>`,
    `<style>${PAGE_CSS}</style>`,
    '</head>',
    '<body>',
    '<div class="recap">',
    `<main class="paper"><article class="markdown-body">${html}</article></main>`,
    '<footer class="recap-footer">由 dsh-bili-recap 生成 · 图片与时间戳来自原视频 · 内容以原视频为准</footer>',
    '</div>',
    '</body>',
    '</html>',
    '',
  ].join('\n')
  return { html: document, missingImages }
}

/**
 * Write `summary.md` and `summary.html` atomically inside `outputDir`.
 *
 * @param {{outputDir: string, markdown: string, title: string}} options
 */
export async function writeSummaryArtifacts({ outputDir, markdown, title }) {
  await mkdir(outputDir, { recursive: true })
  const built = buildSummaryHtml({ markdown, outputDir, title })
  const mdPath = resolve(outputDir, 'summary.md')
  const htmlPath = resolve(outputDir, 'summary.html')
  const mdTmp = `${mdPath}.tmp-${process.pid}-${Date.now()}`
  const htmlTmp = `${htmlPath}.tmp-${process.pid}-${Date.now()}`
  await writeFile(mdTmp, markdown, 'utf8')
  await writeFile(htmlTmp, built.html, 'utf8')
  await rename(mdTmp, mdPath)
  await rename(htmlTmp, htmlPath)
  return { mdPath, htmlPath, missingImages: built.missingImages }
}
