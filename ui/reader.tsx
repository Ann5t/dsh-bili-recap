function Reader({id,mode}:{id:string,mode?:string}){
 const [html,set]=useState('')
 const [error,fail]=useState('')
 const frame=useRef(null)
 const key='bili:'+id
 useEffect(()=>{
   let active=true
   api('/reader',{id}).then(r=>{if(active)set(r.html)}).catch(e=>fail(e.message))
   const save=e=>{
     if(e.source===frame.current?.contentWindow&&e.data?.key===key)
       localStorage.setItem(key,JSON.stringify(e.data.state))
   }
   window.addEventListener('message',save)
   return ()=>{active=false;window.removeEventListener('message',save)}
 },[id])
 function restore(){
   const state=JSON.parse(localStorage.getItem(key)||'null')
   frame.current?.contentWindow?.postMessage({key,state:mode&&mode!=='L2'?{level:mode}:state},'*')
 }
 return error?<p>{error}</p>:html?<iframe ref={frame} title="视频阅读" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" onLoad={restore} srcDoc={html} style={{width:'100%',height:'min(70vh,720px)',border:0,borderRadius:12}}/>:<p>载入阅读记录…</p>
}
function Card({code,streaming,children}){
 const [id,mode]=String(code).trim().split(/\s+/)
 if(streaming||!/^BV\w+-p\d+__\d+-\d+$/.test(id))return children
 return <Reader key={id} id={id} mode={mode}/>
}
function History(){
 const [items,set]=useState([])
 const [query,search]=useState('')
 const [selected,show]=useState('')
 const [err,fail]=useState('')
 const reload=()=>api('/history').then(r=>set(r.items)).catch(e=>fail(e.message))
 useEffect(()=>{reload()},[])
 return <section className="bili-recap-card">
   <h2>阅读记录</h2>
   <input placeholder="标题、UP 主或 BV 号" value={query} onChange={e=>search(e.target.value)}/>
   <button className="bili-recap-btn" onClick={reload}>刷新进度</button>
   <p>{err}</p>
   {items.filter(r=>[r.id,r.title,r.owner].join(' ').toLowerCase().includes(query.toLowerCase())).map(r=>
   <div key={r.id} style={{padding:'10px 0'}}>
    <button className="bili-recap-btn" onClick={()=>show(selected===r.id?'':r.id)}>{r.title}</button>
    <div>{r.owner} · {r.legacy?'历史记录':r.levels.join(' ')} · {r.status} · {formatBytes(r.bytes)} · {r.id}</div>
    {selected===r.id?<Reader id={r.id}/>:null}
   </div>)}
 </section>
}
