import { randomBytes } from 'node:crypto'
import { escapeHtml as esc, markdownToStaticHtml } from './summary-export.js'

export function intro(meta, book) {
  const a = book?.analysis
  const text = typeof a?.L2 === 'string' ? a.L2.trim() : ''
  const t = Math.floor(a?.focusAt)
  if (!text || !Number.isFinite(a.focusAt) || t < 0 || t >= meta.duration || !/^BV[a-zA-Z0-9]+$/.test(meta.bvid)) return {text}
  return {text, url: 'https://www.bilibili.com/video/'+meta.bvid+'?p='+Number(meta.page)+'&t='+t,
    label: '从 '+String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')+' 看原片 ↗'}
}

export function reader(p, meta, book, initial) {
  const start = intro(meta, book)
  const lead = start.text ? start.text.split(/\n+/).map(s=>'<p>'+esc(s)+'</p>').join('') +
    (start.url ? '<p><a target="_blank" rel="noreferrer" href="'+esc(start.url)+'">'+start.label+'</a></p>' : '') : ''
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
  const details = rich ? [
    '<details id="more"><summary>继续看完整图文 · ' + book.chapters.length + ' 项</summary>',
    '<button id="expand">展开全部</button>', chapters,
    book.analysis?.limits ? html('## 未确认的内容\n\n' + book.analysis.limits) : '',
    '</details>',
  ].join('') : ''
  const fallback = book.levels.L4?.match(/!\[[^\]]*\]\(images\/[^)]+\)/)?.[0]
  const content = (k) =>
    k === 'L2' && fallback && !book.levels.L2?.includes('![')
      ? fallback + '\n\n' + book.levels.L2
      : book.levels[k]

  return `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'">
<title>${esc(meta.title)}</title><style>
*{box-sizing:border-box}body{max-width:840px;margin:auto;padding:20px;color:#193537;background:#fafbf9;font:16px/1.8 system-ui;overflow-wrap:anywhere}
h1{font-size:1.45em;line-height:1.4}h2{font-size:1.22em}small,summary{color:#326762}nav{position:sticky;top:0;background:#fafbf9;padding:10px 0;display:flex;gap:4px;flex-wrap:wrap}
button{font:inherit;font-size:14px;cursor:pointer;color:#235652;padding:5px 12px;border:0;border-radius:8px;background:#e7efeb}button[aria-pressed=true]{background:#125f57;color:white}
img{max-width:100%;border-radius:9px}a{color:#10716c}details{border-top:1px solid #d5e4dd;padding:12px 0}summary{cursor:pointer;font-weight:600}
pre,table{display:block;overflow:auto}td,th{border-bottom:1px solid #ddd;padding:4px}blockquote{border-left:3px solid #7aa;padding-left:1em;margin-left:0}
body{background:white;color:#242930;font-size:15px}h2{font-size:1.14em}button,a,summary{color:#3560ac}button{background:none}section{padding:14px 0;border-top:1px solid #eee}section details{display:inline;border:none}section details[open]{display:block}summary{display:inline-block;font-size:14px}summary:before{content:"＋ "}details[open]>summary:before{content:"− "}img{cursor:zoom-in}dialog{border:0;padding:3px}dialog img{max-height:88vh;cursor:zoom-out}dialog::backdrop{background:#000a}body:not(.embedded) .quote{display:none}#pick{position:fixed;background:#2351a0;color:white}
@media print{button,#more>summary,section summary{display:none!important}section{break-inside:avoid}}
</style><small>${esc(meta.owner)} · P${Number(meta.page)} · <a target="_blank" rel="noreferrer" href="https://www.bilibili.com/video/${esc(meta.bvid)}?p=${Number(meta.page)}">原视频 ↗</a></small><h1>${esc(meta.title)}</h1>
<article id="L2">${rich ? overview + details : html(content(initial) || book.levels[keys[0]] || '')}</article>
${book.levels.L5 && (initial !== 'L5' || book.levels.L4) ? '<details id="raw"><summary>原始材料</summary>' + html(book.levels.L5) + '</details>' : ''}
<dialog><img></dialog><button class="quote" id="pick" hidden>引用选文</button>
<script nonce="${nonce}">
const key='bili:'+${JSON.stringify(meta.workId).replaceAll('<', '\\u003c')},rows=[...document.querySelectorAll('details[data-index]')]
const more=document.querySelector('#more')
let timer,prev,wasOpen
const all=document.querySelector('#expand'),sel=document.querySelector('#pick'),zoom=document.querySelector('dialog')
function label(){if(all)all.textContent=rows.every(r=>r.open)?'收起全部':'展开全部'}
if(all)all.onclick=()=>{const open=!rows.every(r=>r.open);rows.forEach(r=>r.open=open);label()}
onbeforeprint=()=>{if(more){wasOpen=more.open;more.open=true}prev=rows.map(r=>r.open);rows.forEach(r=>r.open=true)}
onafterprint=()=>{rows.forEach((r,i)=>r.open=prev[i]);if(more)more.open=wasOpen}
function quote(node,text,frameUrl){
 const a=node.closest('section')?.querySelector('h2 a')
 parent.postMessage({key,quote:frameUrl ? text+' '+frameUrl : [a?.textContent,a?.href,text].filter(Boolean).join(' ')},'*')
 sel.hidden=true
}
document.querySelectorAll('article img,#raw img').forEach(img=>{
 img.onclick=()=>{zoom.firstChild.src=img.src;zoom.showModal()}
 if(parent!==window){
   const b=document.createElement('button')
   b.textContent='引用画面';b.className='quote'
   const stamp=img.alt.match(/^(?:(\\d+):)?(\\d+):(\\d+)(?:\\s|$)/)
   const url=new URL('https://www.bilibili.com/video/'+${JSON.stringify(meta.bvid).replaceAll('<', '\\u003c')})
   url.searchParams.set('p',String(${Number(meta.page)||1}))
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
function save(){
 clearTimeout(timer)
 timer=setTimeout(()=>{
 const state={more:more?.open,scroll:scrollY,open:rows.map(r=>r.open)}
 try{localStorage.setItem(key,JSON.stringify(state))}catch{}
 if(parent!==window)parent.postMessage({key,state},'*')
 },150)
}
function restore(s){if(more)more.open=s?.more??!!s?.open?.some(Boolean);rows.forEach((r,i)=>r.open=!!s?.open?.[i]);requestAnimationFrame(()=>scrollTo(0,s?.scroll||0))}
try{restore(JSON.parse(localStorage.getItem(key)))}catch{}
addEventListener('message',e=>{if(e.source===parent&&e.data?.key===key)restore(e.data.state)})
if(more)more.ontoggle=save
addEventListener('scroll',save)
rows.forEach(r=>r.ontoggle=()=>{label();save()})
</script></html>`
}
