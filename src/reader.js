import { randomBytes } from 'node:crypto'
import { escapeHtml as esc, markdownToStaticHtml, recapTitle } from './summary-export.js'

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
      '从 ' +
      String(Math.floor(t / 60)).padStart(2, '0') +
      ':' +
      String(t % 60).padStart(2, '0') +
      ' 看原片 ↗',
  }
}

export function reader(p, meta, book, initial) {
  const title = esc(recapTitle(meta))
  const start = intro(meta, book)
  const lead = start.text
    ? start.text
        .split(/\n+/)
        .map((s) => '<p>' + esc(s) + '</p>')
        .join('') +
      (start.url
        ? '<p><a target="_blank" rel="noreferrer" href="' + esc(start.url) + '">' + start.label + '</a></p>'
        : '')
    : ''
  const nonce = randomBytes(18).toString('base64')
  const names = { L1: '一句话', L2: '总览', L3: '结构', L4: '精读', L5: '原始材料' }
  const html = (md) => markdownToStaticHtml(md, { outputDir: p.dir }).html
  const keys = Object.keys(names).filter((k) => book.levels[k])
  const chapters = (book.chapters || [])
    .map(
      (c, i) =>
        '<section data-index="' +
        i +
        '"><h2>' +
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
        '</a></h2>' +
        html(c.brief || '') +
        '<details data-index="' +
        i +
        '"><summary>演示细节</summary>' +
        html([c.detail, c.figure].filter(Boolean).join('\n\n')) +
        '</details><button class="quote">引用本节</button></section>',
    )
    .join('')

  const rich = chapters && book.levels.L4 && book.chapters.some((c) => c.detail || c.figure)
  const overview = lead || html(book.levels.L1 || '')
  const details = rich
    ? [
        '<details id="more"><summary>继续看完整图文 · ' + book.chapters.length + ' 项</summary>',
        '<button id="expand">展开全部</button>',
        chapters,
        book.analysis?.limits ? html('## 未确认的内容\n\n' + book.analysis.limits) : '',
        '</details>',
      ].join('')
    : ''
  const fullText = book.levels.L4
  const extra =
    !rich && fullText && initial !== 'L4' && fullText !== book.levels[initial]
      ? '<details id="more"><summary>继续看完整图文</summary>' + html(fullText) + '</details>'
      : ''
  const fallback = book.levels.L4?.match(/!\[[^\]]*\]\(images\/[^)]+\)/)?.[0]
  const content = (k) =>
    k === 'L2' && fallback && !book.levels.L2?.includes('![')
      ? fallback + '\n\n' + book.levels.L2
      : book.levels[k]

  return `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'">
<title>${title}</title><style>
*{box-sizing:border-box}
:root{color-scheme:light dark;--bg:white;--ink:#242930;--accent:#2658a0;--line:#dfe4eb}
@media screen and (prefers-color-scheme:dark){:root{--bg:#191c21;--ink:#e6ebf2;--accent:#98bffd;--line:#3a414a}}
body{max-width:48rem;margin:auto;padding:clamp(12px,4vw,28px);color:var(--ink);background:var(--bg);font:1rem/1.8 system-ui;overflow-wrap:anywhere}
h1,h2{line-height:1.45;text-wrap:pretty}h1{font-size:1.42em}h2{font-size:1.14em}
button,a,summary{color:var(--accent);cursor:pointer;text-underline-offset:.18em}
button,summary{font:600 .92rem/1.6 system-ui;padding:6px 0}button{border:none;background:none}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
details,section{border-top:1px solid var(--line);padding:12px 0}
section details{border:none}summary{width:fit-content}
pre,table{display:block;overflow:auto}td,th{border-bottom:1px solid var(--line);padding:4px}
blockquote{border-left:3px solid var(--line);padding-left:1em;margin-left:0}
img{max-width:100%;border-radius:9px;cursor:zoom-in}dialog{border:0;padding:3px}dialog img{max-height:88vh;cursor:zoom-out}dialog::backdrop{background:#000a}
body:not(.embedded) .quote{display:none}#pick{position:fixed;background:#2351a0;color:white;padding:6px;border-radius:6px}
@media print{button,#more>summary,section summary{display:none!important}section{break-inside:avoid}}
</style><small>${esc(meta.owner)} · <a target="_blank" rel="noreferrer" href="https://www.bilibili.com/video/${esc(meta.bvid)}?p=${Number(meta.page) || 1}">原视频 ↗</a></small><h1>${title}</h1>
<article id="L2">${rich ? overview + details : html(content(initial) || book.levels[keys[0]] || '') + extra}</article>
${book.levels.L5 && (initial !== 'L5' || book.levels.L4) ? '<details id="raw"><summary>原始材料</summary>' + html(book.levels.L5) + '</details>' : ''}
<dialog aria-label="放大画面"><img alt=""></dialog><button class="quote" id="pick" hidden>引用选文</button>
<script nonce="${nonce}">
const key='bili:'+${JSON.stringify(meta.workId).replaceAll('<', '\\u003c')},rows=[...document.querySelectorAll('details[data-index]')]
const more=document.querySelector('#more'),raw=document.querySelector('#raw')
const sections=[...document.querySelectorAll('section[data-index]')]
let timer,prev
const all=document.querySelector('#expand'),sel=document.querySelector('#pick'),zoom=document.querySelector('dialog')
function label(){if(all)all.textContent=rows.every(r=>r.open)?'收起全部':'展开全部'}
if(all)all.onclick=()=>{const open=!rows.every(r=>r.open);rows.forEach(r=>r.open=open);label()}
onbeforeprint=()=>{
 if(prev)return
 clearTimeout(timer)
 prev=[more,...rows].filter(Boolean).map(el=>[el,el.open])
 prev.forEach(([el])=>el.open=true)
}
onafterprint=()=>{
 prev?.forEach(([el,open])=>el.open=open)
 prev=null
}
function quote(node,text,frameUrl){
 const a=node.closest('section')?.querySelector('h2 a')
 parent.postMessage({key,quote:frameUrl ? text+' '+frameUrl : [a?.textContent,a?.href,text].filter(Boolean).join(' ')},'*')
 sel.hidden=true
}
document.querySelectorAll('article img,#raw img').forEach(img=>{
 img.tabIndex=0;img.setAttribute('role','button');img.setAttribute('aria-label','放大画面 '+img.alt)
 img.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();img.click()}}
 img.onclick=()=>{zoom.firstChild.src=img.src;zoom.firstChild.alt=img.alt;zoom.showModal()}
 if(parent!==window){
   const b=document.createElement('button')
   b.textContent='引用画面';b.className='quote'
   const stamp=img.alt.match(/^(?:(\\d+):)?(\\d+):(\\d+)(?:\\s|$)/)
   const url=new URL('https://www.bilibili.com/video/'+${JSON.stringify(meta.bvid).replaceAll('<', '\\u003c')})
   url.searchParams.set('p',String(${Number(meta.page) || 1}))
   if(stamp)url.searchParams.set('t',String(Number(stamp[1]||0)*3600+Number(stamp[2])*60+Number(stamp[3])))
   b.onclick=()=>quote(img,'画面定位 · '+img.alt,stamp?url.href:null)
   img.after(b)
 }
})
zoom.onclick=()=>zoom.close()
if(parent!==window){
 document.body.className='embedded'
 document.querySelectorAll('section>button').forEach(b=>b.onclick=()=>quote(b,'摘录 · '+b.closest('section').querySelector('h2').textContent+' '+(b.closest('section').querySelector('p')?.textContent||'')))
 document.onmouseup=e=>{
 if(e.target===sel)return
 const g=getSelection(),v=g.toString().trim()
 sel.hidden=!v
 if(!v)return
 const a=g.anchorNode.parentElement,r=g.getRangeAt(0).getBoundingClientRect()
 sel.style.left=Math.min(innerWidth-90,r.left)+'px';sel.style.top=Math.max(0,r.top-42)+'px'
 sel.onclick=()=>quote(a,(a.closest('#raw')?'原始材料':'总结')+' · '+v)
 }
}
function persist(){
 if(prev)return
 timer=undefined
 const anchor=[...sections,raw].findLast(el=>el?.getClientRects().length && el.getBoundingClientRect().top<=24)
 const state={more:more?.open,raw:raw?.open,scroll:scrollY,open:rows.map(r=>r.open)}
 if(anchor){
   state.anchor=anchor===raw?'raw':sections.indexOf(anchor)
   state.offset=anchor.getBoundingClientRect().top
 }
 try{localStorage.setItem(key,JSON.stringify(state))}catch{}
 if(parent!==window)parent.postMessage({key,state},'*')
}
function save(){
 clearTimeout(timer)
 if(!prev)timer=setTimeout(persist,150)
}
function restore(s){
 if(more)more.open=s?.more??!!s?.open?.some(Boolean)
 if(raw)raw.open=!!s?.raw
 rows.forEach((r,i)=>r.open=!!s?.open?.[i])
 label()
 requestAnimationFrame(()=>{
   const anchor=s?.anchor==='raw'?raw:Number.isInteger(s?.anchor)?sections[s.anchor]:null
   const y=anchor?.getClientRects().length&&Number.isFinite(s.offset)
     ?scrollY+anchor.getBoundingClientRect().top-s.offset:s?.scroll||0
   scrollTo(0,y)
 })
}
if(parent===window)try{
 const saved=JSON.parse(localStorage.getItem(key))
 if(saved&&window.history)history.scrollRestoration='manual'
 restore(saved)
}catch{}
addEventListener('message',e=>{if(e.source===parent&&e.data?.key===key)restore(e.data.state)})
if(more)more.ontoggle=save
if(raw)raw.ontoggle=save
addEventListener('pagehide',()=>{if(timer!==undefined)persist()})
addEventListener('scroll',save)
rows.forEach(r=>r.ontoggle=()=>{label();save()})
</script></html>`
}
