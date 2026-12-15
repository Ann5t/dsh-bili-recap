import {history,cached,checkpoint} from './library.js'
import {readJson,writeJson} from './work-store.js'
import {join} from 'node:path'

export async function choose(service,exec,ms=5000){
  if(!service?.ask)return 'all'
  const timer=AbortSignal.timeout(ms)
  const signal=exec.signal?AbortSignal.any([exec.signal,timer]):timer
  const options=['全部生成','快速总览','章节结构','图文精读','仅原始材料']
  try{
    const r=await service.ask({agent:exec.agent,signal,questions:[{id:'mode',question:'如何阅读？5 秒后自动生成全部层级',multiSelect:false,options:options.map(label=>({label}))}]})
    const label=r.answers[0]?.selected[0]
    if(!options.includes(label))throw Error('未选择有效层级，请按用户要求继续或停止')
    return ['all','L2','L3','L4','L5'][options.indexOf(label)]
  }catch(e){
    exec.signal?.throwIfAborted()
    if(timer.aborted)return 'all'
    throw e
  }
}
export function meter(events,start,audio){
  const messages=events.filter(e=>e.type==='assistant/message')
  const stats={seconds:Math.ceil((Date.now()-start)/1000),audio,basis:'2026-12-15 DeepSeek Flash 公开价区间，非实付'}
  const money=n=>'约 ¥'+n.toFixed(4)+'–'+(2*n).toFixed(4)
  const asr=audio*.39/3600
  if(Number.isFinite(asr))stats.asrPrice=money(asr)
  if(!messages.length||events.some(e=>e.type==='assistant/attempt')||messages.some(e=>!e.data.usage))return stats
  const sum=k=>messages.reduce((n,e)=>n+e.data.usage[k],0)
  const input=sum('inputTokens'),output=sum('outputTokens'),cache=sum('cacheReadTokens')
  stats.input=input;stats.output=output
  if(Number.isFinite(cache))stats.cache=cache
  const total=messages.reduce((n,{data:{usage:u}})=>n+(u.totalTokens??(u.inputTokens+u.outputTokens+(u.cacheReadTokens||0)+(u.cacheWriteTokens||0))),0)
  if(Number.isFinite(total))stats.tokens=total
  if(total===input+output+cache&&messages.every(e=>/deepseek.*flash/i.test(e.data.source?.model||e.data.message?.source?.model||''))){
    const cost=(input+cache*.02+output*4)/1e6
    stats.modelPrice=money(cost)
    if(Number.isFinite(asr))stats.price=money(cost+asr)
  }
  return stats
}
const tasks=new WeakMap()
export function begin(exec){if(exec?.agent)tasks.set(exec.agent,{start:Date.now(),seq:exec.agent.session?.seq||0})}
export function prepared(exec,result){
  const task=tasks.get(exec?.agent)
  if(task)Object.assign(task,{id:result.workId,reused:result.transcriptReused})
}
export async function finish(exec,store,id){
  const task=tasks.get(exec?.agent)
  if(task?.id!==id)return
  const p=store.pathsFor(id),cp=await checkpoint(p),t=await store.readTranscript(id)
  const events=exec.agent.session?.snapshotEvents?.(task.seq)||[]
  cp.stats=meter(events,task.start,task.reused||t.source==='subtitle'?0:t.asrSeconds)
  await writeJson(join(p.dir,'checkpoint.json'),cp)
}
export function sessionTools(ctx,engine,store){
  const tool=(name,description,properties,execute)=>ctx.tools.register({name,description,parameters:{type:'object',properties,additionalProperties:false},output:{schema:{type:'object'},render:(_,v)=>[{type:'text',text:JSON.stringify(v)}]},execute})
  return [
    tool('bili_recap_plan','主代理先检查片源和缓存。裸链接省略 mode，未命中时限时提问。明确要求传 mode。',{url:{type:'string'},mode:{type:'string',enum:['all','L1','L2','L3','L4','L5','question']},refresh:{type:'boolean'}},async(args,exec)=>{
      const video=await engine.client.resolveVideo(args.url,exec.signal)
      const hit=!args.refresh&&await cached(store,video,args.mode||'all')
      if(hit)return hit
      return {mode:args.mode||await choose(ctx.get?.('userQuestions')||ctx.userQuestions,exec)}
    }),
    tool('bili_recap_history','列出 B 站历史，传 workId 查看已有层级、进度和草稿。离线引用时只给时间链接。',{workId:{type:'string'},level:{type:'string',enum:['L1','L2','L3','L4','L5']}},async({workId,level})=>{
      if(!workId)return {items:await history(store)}
      const p=store.pathsFor(workId),book=await readJson(join(p.dir,'book.json'))
      return {meta:await store.readMeta(workId),summary:book?.levels[level||'L2'],dir:p.dir,progress:await readJson(join(p.dir,'progress.json')),draft:await readJson(join(p.dir,'draft.json'))}
    })
  ]
}
