import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {monitorTasks} from './tasks.mjs'
import {scanAntigravity} from './antigravity.mjs'
import {scanBuddy,scanZcode} from './buddy-zcode.mjs'
import {scanDsh,scanClaude} from './dsh-claude.mjs'
import {customReader} from './custom.mjs'

const names={codex:'Codex',antigravity:'Antigravity',dsh:'DSH',workbuddy:'WorkBuddy',zcode:'ZCode',claude:'Claude Code',custom:'自定义'}
const ids=Object.keys(names)
function normalize(a){
 if(!Array.isArray(a)||a.length>ids.length||a.some(k=>!ids.includes(k)))throw Error('未知的任务来源')
 return ids.filter(k=>a.includes(k))
}
const empty=note=>({ready:false,note,tasks:[],recent:[]})
export function createHub({home,codexHome,data,links=false}){
 const file=join(data,'任务来源.json'),custom=join(data,'任务接入')
 const scanners={antigravity:scanAntigravity,dsh:scanDsh,workbuddy:scanBuddy,zcode:scanZcode,claude:scanClaude,custom:customReader(custom)}
 const readers=new Map()
 let enabled=['codex'],version=0
 try{enabled=normalize(JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')).enabled)}catch{}
 function refresh(id,reader){
  if(id==='codex'||reader.busy)return
  reader.busy=true
  Promise.resolve().then(()=>scanners[id](home)).then(payload=>{
   reader.payload=payload
  }).catch(()=>{reader.payload=empty('暂时无法读取')}).finally(()=>{reader.busy=false})
 }
 function activate(next){
  enabled=next;version++
  for(const [id,r] of readers)if(!next.includes(id)){
   readers.delete(id);r.codex?.close()
  }
  for(const id of next){
   if(readers.has(id))continue
   const reader={tokens:new Map(),payload:empty('正在检查')}
   if(id==='codex')reader.codex=monitorTasks(codexHome)
   readers.set(id,reader);refresh(id,reader)
  }
 }
 function snapshot(includeText=false){
  const sources=[],tasks=[],recent=[]
  for(const id of ids){
   const r=readers.get(id),label=names[id]
   if(!r){sources.push({id,label,enabled:false,ready:false,count:0,note:''});continue}
   const a=r.codex?{ready:r.codex.ready,tasks:r.codex.list(),recent:r.codex.recent(),note:r.codex.ready?'':'等待本机会话目录'}:r.payload
   const count=tasks.length,keep=new Set()
   // Only the main window can opt in to display Codex names and summaries.
   const details=id==='codex'&&includeText===true
   // Only anonymous, per-source handles cross the IPC boundary. Namespace
   // the parent handle too, including when the parent is no longer active.
   const token=value=>{
    if(!value)return null
    keep.add(value)
    if(!r.tokens.has(value))r.tokens.set(value,id+'-'+randomUUID().slice(0,12))
    return r.tokens.get(value)
   }
   for(const t of a.tasks){
    const kind=t.kind==='agent'?'agent':'thread'
    const sourceName=id==='custom'?t.sourceName:label
    const key=token(t.key??t.id)
    if(!key)continue
    const title=details?t.title:sourceName+(kind==='agent'?' 子代理':' 对话')
    tasks.push({key,kind,title,progress:details?t.progress:'',stage:t.stage||'正在处理',
     start:t.start,parent:token(t.parent),source:id,sourceName,...(links&&id==='codex'?{canOpen:true}:{})})
   }
   const now=Date.now()
   for(const e of a.recent||[])if(now-e.time<8000&&e.time<=now)recent.push({key:token(e.id??e.key),time:e.time,result:e.result})
   for(const k of r.tokens.keys())if(!keep.has(k))r.tokens.delete(k)
   sources.push({id,label,enabled:true,ready:!!a.ready,count:tasks.length-count,note:a.note||''})
  }
  tasks.sort((a,b)=>a.start-b.start)
  return {ready:sources.some(s=>s.ready),codexReady:sources[0].ready,codexOnly:true,version,active:!!tasks.length,
   source:tasks[0]?.source||'none',tasks,recent,sources}
 }
 function configure(value,includeText=false){
  const next=normalize(value)
  // Persist before changing the live subscriptions.
  if(next.includes('custom'))mkdirSync(custom,{recursive:true})
  writeFileSync(file+'.new',JSON.stringify({enabled:next},null,2)+'\n','utf8')
  renameSync(file+'.new',file)
  activate(next)
  return snapshot(includeText)
 }
 activate(enabled)
 const timer=setInterval(()=>{for(const [id,r] of readers)refresh(id,r)},1600)
 timer.unref()
 function locate(handle){
  if(!links||typeof handle!=='string'||!handle.startsWith('codex-'))return null
  const reader=readers.get('codex')
  if(reader)for(const [raw,alias] of reader.tokens)if(alias===handle)return reader.codex.locate(raw)
  return null
 }
 return {snapshot,configure,locate,close(){clearInterval(timer);activate([])}}
}
