import { randomBytes } from 'node:crypto'
import { escapeHtml as esc, markdownToStaticHtml } from './summary-export.js'

export function reader(p, meta, book, initial) {
  const nonce = randomBytes(18).toString('base64')
  const names = { L1: '一句话', L2: '总览', L3: '结构', L4: '精读', L5: '原始材料' }
  const html = (md) => markdownToStaticHtml(md, { outputDir: p.dir }).html
  const keys = Object.keys(names).filter((k) => book.levels[k])
  const chapters = book.chapters
    .map(
      (c, i) =>
        '<details data-index="' +
        i +
        '"><summary>' +
        esc(c.title) +
        ' · <a target="_blank" rel="noreferrer" href="https://www.bilibili.com/video/' +
        esc(meta.bvid) +
        '?p=' +
        Number(meta.page) +
        '&t=' +
        Math.floor(c.at) +
        '">' +
        Math.floor(c.at / 60) +
        ':' +
        String(Math.floor(c.at % 60)).padStart(2, '0') +
        '</a></summary>' +
        html(c.brief + '\n\n' + (c.detail || '')) +
        '</details>',
    )
    .join('')
  const stats = book.stats || {}
  return `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'">
<title>${esc(meta.title)}</title><style>
*{box-sizing:border-box}body{max-width:840px;margin:auto;padding:20px;color:#193537;background:#fafbf9;font:16px/1.8 system-ui;overflow-wrap:anywhere}
h1{font-size:1.45em;line-height:1.4}h2{font-size:1.22em}small,summary{color:#326762}nav{position:sticky;top:0;background:#fafbf9;padding:10px 0;display:flex;gap:4px;flex-wrap:wrap}
button{font:inherit;font-size:14px;cursor:pointer;color:#235652;padding:5px 12px;border:0;border-radius:8px;background:#e7efeb}button[aria-pressed=true]{background:#125f57;color:white}
img{max-width:100%;border-radius:9px}a{color:#10716c}details{border-top:1px solid #d5e4dd;padding:12px 0}summary{cursor:pointer;font-weight:600}
pre,table{display:block;overflow:auto}td,th{border-bottom:1px solid #ddd;padding:4px}blockquote{border-left:3px solid #7aa;padding-left:1em;margin-left:0}
</style><small>BILI RECAP　/　${esc(meta.owner)} · P${Number(meta.page)}</small><h1>${esc(meta.title)}</h1>
<nav>${keys.map((k) => '<button data-key="' + k + '">' + names[k] + '</button>').join('')}</nav>
${keys.map((k) => '<article id="' + k + '" ' + (k === initial ? '' : 'hidden') + '>' + html(book.levels[k]) + '</article>').join('')}
<section>${chapters}</section>
<details><summary>${stats.combined ? '分析用量' : '子代理小计'} · ${stats.seconds ?? '—'} 秒 · ${stats.tokens ?? '未知'} tokens · ${stats.price ?? '费用未知'}</summary>
画面输入已计入，无法独立拆账。<br>子代理 ${stats.worker?.tokens ?? stats.tokens ?? '未知'} tokens · ${stats.worker?.modelPrice ?? '费用未知'}<br>主代理 ${stats.main?.tokens ?? '未知'} tokens · ${stats.main?.modelPrice ?? '费用未知'}<br>本版累计截图 ${stats.frames ?? '未知'} 张<br>输入 ${stats.input ?? '未知'} · 输出 ${stats.output ?? '未知'} · 缓存命中 ${stats.cache ?? '未知'}<br>ASR ${stats.audio ?? '未知'} 秒 · ${stats.asrPrice ?? '费用未知'}<br>模型 ${stats.modelPrice ?? '费用未知'} · 单价依据 ${esc(stats.basis || '未提供')}</details>
<script nonce="${nonce}">
const key='bili:'+${JSON.stringify(meta.workId).replaceAll('<', '\\u003c')},buttons=[...document.querySelectorAll('button')],rows=[...document.querySelectorAll('details[data-index]')]
let level='${initial}',timer
function show(k){
 if(!buttons.some(b=>b.dataset.key===k))return
 level=k
 buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.key===level))
 document.querySelectorAll('article').forEach(a=>a.hidden=a.id!==level)
 document.querySelector('section').hidden=!['L2','L3'].includes(level)
}
function save(){
 clearTimeout(timer)
 timer=setTimeout(()=>{
 const state={level,scroll:scrollY,open:rows.map(r=>r.open)}
 try{localStorage.setItem(key,JSON.stringify(state))}catch{}
 if(parent!==window)parent.postMessage({key,state},'*')
 },150)
}
function restore(s){show(level);show(s?.level||level);rows.forEach((r,i)=>r.open=!!s?.open?.[i]);requestAnimationFrame(()=>scrollTo(0,s?.scroll||0))}
buttons.forEach(b=>b.onclick=()=>{show(b.dataset.key);scrollTo(0,0);save()})
try{restore(JSON.parse(localStorage.getItem(key)))}catch{show(level)}
addEventListener('message',e=>{if(e.source===parent&&e.data?.key===key)restore(e.data.state)})
addEventListener('scroll',save)
rows.forEach(r=>r.ontoggle=save)
</script></html>`
}
