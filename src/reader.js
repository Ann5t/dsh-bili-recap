import { readFileSync } from 'node:fs'
import { initReader, readingPosition } from './reader-controls.js'
import { formatTime } from './url.js'
import { randomBytes } from 'node:crypto'
import { escapeHtml as esc, markdownToStaticHtml, recapTitle } from './summary-export.js'

const styles = readFileSync(new URL('./reader.css', import.meta.url), 'utf8')
const external =
  '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18 18 6M7 6h11v11"/></svg>'

export function hasTimeline(book) {
  return !!(
    book?.levels?.L4 &&
    Array.isArray(book.chapters) &&
    book.chapters.every((c) => typeof c?.title === 'string' && Number.isFinite(c.at)) &&
    book.chapters.some((c) => c.detail)
  )
}

export function intro(meta, book) {
  const a = book?.analysis
  const text = typeof a?.L2 === 'string' ? a.L2.trim() : ''
  const t = Math.floor(a?.focusAt)
  if (
    !text ||
    !Number.isFinite(a.focusAt) ||
    t < 0 ||
    t >= meta.duration ||
    !/^BV[a-zA-Z0-9]+$/.test(meta.bvid)
  )
    return { text }
  return {
    text,
    url: 'https://www.bilibili.com/video/' + meta.bvid + '?p=' + Number(meta.page) + '&t=' + t,
    label:
      '从 ' + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') + ' 看原片',
  }
}

export function reader(p, meta, book, initial, { example = false } = {}) {
  const title = esc(recapTitle(meta))
  const start = intro(meta, book)
  const lead = start.text
    ? start.text
        .split(/\n+/)
        .map((s) => '<p>' + esc(s) + '</p>')
        .join('') +
      (start.url
        ? '<p class="focus"><a target="_blank" rel="noreferrer" href="' +
          esc(start.url) +
          '">' +
          start.label +
          external +
          '</a></p>'
        : '')
    : ''
  const nonce = randomBytes(18).toString('base64')
  const names = { L1: '一句话', L2: '总览', L3: '结构', L4: '精读', L5: '原始材料' }
  const html = (md) => markdownToStaticHtml(md, { outputDir: p.dir }).html
  const keys = Object.keys(names).filter((k) => book.levels[k])
  const rich = hasTimeline(book)
  const source = 'https://www.bilibili.com/video/' + esc(meta.bvid) + '?p=' + (Number(meta.page) || 1)
  const overview = lead || html(book.levels.L1 || '')
  const body = rich ? timeline(book, html, source) : ''
  const fullText = book.levels.L4
  const active = initial || keys[0]
  const extra = keys
    .filter((k) =>
      rich
        ? (k === 'L3' && book.separateOutline) || (k === 'L1' && active === 'L1' && lead)
        : k !== 'L5' && k !== active && book.levels[k] !== book.levels[active],
    )
    .map((k) =>
      k === 'L4'
        ? '<details id="more"><summary>阅读完整图文</summary>' + html(fullText) + '</details>'
        : '<details class="level"' +
          (k === active ? ' open' : '') +
          '><summary>' +
          names[k] +
          '</summary>' +
          html(book.levels[k]) +
          '</details>',
    )
    .join('')
  const fallback =
    active === 'L2' && !book.levels.L2?.includes('![') && fullText?.match(/!\[[^\]]*\]\(images\/[^)]+\)/)?.[0]
  const content = rich
    ? (overview ? '<details id="overview" open><summary>视频简介</summary>' + overview + '</details>' : '') +
      extra +
      body
    : html([fallback, book.levels[active] || book.levels[keys[0]]].filter(Boolean).join('\n\n')) + extra
  const raw =
    book.levels.L5 && (active !== 'L5' || rich)
      ? '<details id="raw"><summary>原始材料</summary>' + html(book.levels.L5) + '</details>'
      : ''
  const metaLine = [
    esc(meta.owner || ''),
    meta.duration > 0 ? formatTime(meta.duration) : '',
    book.visualOnly ? '仅画面，语音未核验' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const sample = example
    ? '<aside>这是已生成的回顾示例，浏览无需付费。要生成自己的回顾，请安装插件、登录 DeepSeek，在 Harness 会话中发送 B 站视频链接。分析可能产生费用。</aside>'
    : ''
  const starts = rich ? book.chapters.map((c) => c.at) : []
  const args = JSON.stringify(['bili:' + meta.workId, starts, book.legacyStarts]).replaceAll('<', '\\u003c')
  return `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'">
<title>${title}</title><style>${styles}</style>
<body>${sample}<header><h1>${title}</h1><div class="byline"><span>${metaLine}</span><a id="source" target="_blank" rel="noreferrer" href="${source}">原视频${external}</a></div></header>
<article id="L2">${content}</article>${raw}
<dialog aria-label="放大画面"><img alt=""><div class="zoom-tools"><button id="scale">放大</button><button id="dismiss">关闭</button></div></dialog><button class="quote" id="pick" hidden>引用选文</button>
<script nonce="${nonce}">(${initReader.toString()})(...${args},${readingPosition.toString()})</script></body></html>`
}

function timeline(book, html, source) {
  const chapters = book.chapters
  const options = chapters
    .map((c, i) => '<option value="' + i + '">' + formatTime(c.at) + '　' + esc(c.title) + '</option>')
    .join('')
  const nav =
    '<nav><label><span id="jump-label">章节目录 · ' +
    chapters.length +
    '</span><i></i><small hidden>Enter 跳转</small><select id="jump" aria-label="跳转到章节"><option value="" disabled selected>选择章节</option><option value="top">回到开头</option>' +
    options +
    '</select></label>' +
    (chapters.some((c) => c.detail) ? '<button id="expand">展开全部讲解</button>' : '') +
    '</nav>'
  const rows = chapters
    .map((c, i) => {
      const time = formatTime(c.at)
      const figures = c.figure ? '<div class="shots">' + frames(c.figure, html, source) + '</div>' : ''
      return (
        '<section data-index="' +
        i +
        '" tabindex="-1" aria-labelledby="chapter-' +
        i +
        '">' +
        '<h2 id="chapter-' +
        i +
        '"><a target="_blank" rel="noreferrer" href="' +
        source +
        '&amp;t=' +
        Math.floor(c.at) +
        '" aria-label="从 ' +
        time +
        ' 看原片">' +
        time +
        '</a><span>' +
        esc(c.title) +
        '</span></h2>' +
        '<div class="brief">' +
        html(c.brief || '') +
        '</div>' +
        figures +
        '<div class="tools"><details data-index="' +
        i +
        '"' +
        (!c.detail ? ' hidden' : '') +
        '><summary><span>展开讲解</span><span>收起讲解</span></summary>' +
        html(c.detail || '') +
        '</details>' +
        '<button class="quote chapter-quote" aria-describedby="chapter-' +
        i +
        '">引用本节</button></div></section>'
      )
    })
    .join('')
  return (
    '<div id="more">' +
    nav +
    rows +
    (book.analysis?.limits
      ? '<div class="limits">' + html('## 未确认的内容\n\n' + book.analysis.limits) + '</div>'
      : '') +
    '</div>'
  )
}

// Figures produced by compose have an exact frame link. Keep other Markdown
// intact, including unavailable-image notices in migrated or incomplete books.
function frames(markdown, html, source) {
  return markdown
    .split(/\n\n(?=!\[)/)
    .map((pair) => {
      const parts = pair.match(
        /^(!\[([^\]]*)\]\(images\/frame-[\w-]+\.jpg\))\n\n\[查看画面 · ([\d:]+)\]\(https:\/\/www\.bilibili\.com\/video\/[^)]+[?&]t=(\d+)\)$/,
      )
      if (!parts) return html(pair)
      const [, image, , stamp, seconds] = parts
      return (
        '<figure>' +
        html(image) +
        '<figcaption><a href="' +
        source +
        '&amp;t=' +
        seconds +
        '" target="_blank" rel="noreferrer">' +
        stamp +
        ' 原片' +
        external +
        '</a></figcaption></figure>'
      )
    })
    .join('')
}
