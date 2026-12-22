// Optional, read-only adapters. No persistent watchers or shell commands.
// Keep only event times, source IDs and fixed stage labels between scans.
import {open, readdir, stat} from 'node:fs/promises'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {promisify} from 'node:util'
import * as zlib from 'node:zlib'

const unpack = zlib.zstdDecompress && promisify(zlib.zstdDecompress)
const marker = Buffer.from([0x28,0xb5,0x2f,0xfd])
const maxTail = 1024 * 1024
const recentMs = 8000
const stores = new Map()
const parseTime = v => typeof v === 'number' ? (v < 1e11 ? v*1000 : v) : Date.parse(v)
const busyStage = name => {
 switch(String(name || '').toLowerCase()){
  case 'web_search': case 'web_fetch': case 'websearch': case 'webfetch': return '查阅资料'
  case 'win_bash': case 'bash': case 'pwsh': case 'powershell': case 'shell': return '执行命令'
  case 'edit': case 'write': case 'multiedit': case 'notebookedit': return '修改文件'
  case 'read': case 'read_image': case 'grep': case 'glob': return '查看文件'
  case 'agent': case 'task': case 'spawn_agent': case 'subagent': return '协调子代理'
  case 'askuserquestion': case 'ask_user_question': return '等待你输入'
  case 'todo_write': case 'todowrite': case 'taskcreate': case 'taskupdate': return '整理计划'
  default: return '使用工具'
 }
}
function running(s,time,stage,newTurn=false){
 if(!s.active || newTurn)s.start=time
 s.last=time
 s.stage=stage
 s.active=true
}
function end(s,time,result){
 s.last=time
 s.finish=time
 s.active=false
 s.result=result
}
function dshEvent(s,e,now){
 if(e.type==='session'){
  if(typeof e.parentSession==='string' && /^[\w-]{1,128}$/.test(e.parentSession))s.parent=e.parentSession
  s.agent=!!s.parent || e.delegationDepth>0
  return
 }
 const t=parseTime(e.time), data=e.data || {}
 if(!(t>0 && t<=now+2000))return
 if(e.type==='turn/start'){
  s.turn=data.turn
  running(s,t,'开始处理',true)
  return
 }
 if(data.turn!=null && s.turn!=null && data.turn!==s.turn)return
 if(e.type==='turn/end'){
  const why=data.reason?.kind ?? data.reason
  const result=why==='completed'?'done':why==='error'||why==='failed'?'error':'cancel'
  end(s,t,result)
  s.turn=null
  return
 }
 let stage=''
 switch(e.type){
  case 'step/start': case 'request/header': stage='正在思考';break
  case 'tool/call': stage=busyStage(data.name);break
  case 'tool/result': stage=data.error?'遇到错误':'检查结果';break
  case 'assistant/message': stage='更新进度';break
  case 'user/message': stage='处理请求';break
  case 'web/deepseek-search-llm-request':stage='查阅资料';break
  case 'todo/write': stage='整理计划';break
  case 'llm/retry':case 'llm/retry-started': stage='正在重试';break
  case 'approval/request':stage='等待你确认';break
  case 'approval/response':stage='继续处理';break
 }
 // Expiry releases the worker without closing the turn. Continue the
 // same turn after a long tool call, but never reopen it after turn/end.
 const resumed=data.turn!=null && s.turn===data.turn
 const coldTail=!s.finish && data.turn!=null && s.truncated
 if(stage && (s.active || resumed || coldTail)){
  if(s.turn==null)s.turn=data.turn
  if(resumed)s.active=true
  running(s,t,stage)
 }
}
const interrupted = v => typeof v==='string' && /^\[Request interrupted by user(?: for tool use)?\]/.test(v)
function claudeEvent(s,e,now){
 const t=parseTime(e.timestamp)
 if(!(t>0 && t<=now+2000))return
 const msg=e.message, content=msg?.content
 const parts=Array.isArray(content)?content:[]
 if(e.type==='user'){
  if(interrupted(content)||parts.some(p=>interrupted(p.text)||interrupted(p.content))){
   end(s,t,'cancel')
  }else if(parts.some(p=>p.type==='tool_result')){
   running(s,t,parts.some(p=>p.is_error)?'遇到错误':'检查结果')
  }else if(!e.isMeta && !e.isCompactSummary && msg?.role==='user'){
   running(s,t,'处理请求',true)
  }
 }else if(e.type==='assistant'){
  const stop=msg?.stop_reason
  if(e.isApiErrorMessage||e.error||stop==='error'||stop==='refusal'||stop==='max_tokens'){
   end(s,t,'error')
  }else if(stop==='end_turn'||stop==='stop_sequence'){
   end(s,t,'done')
  }else if(stop==='cancelled'||stop==='interrupted'){
   end(s,t,'cancel')
  }else{
   const tool=parts.find(p=>p.type==='tool_use')
   running(s,t,tool?busyStage(tool.name):parts.some(p=>p.type==='thinking')?'正在思考':'更新进度')
  }
 }else if(e.type==='system' && s.active){
  if(e.subtype==='api_error')running(s,t,e.retryInMs!=null?'正在重试':'遇到错误')
  else if(e.subtype==='turn_duration'||e.subtype==='turn_complete')end(s,t,'done')
  else if(e.subtype==='turn_aborted')end(s,t,'cancel')
 }else if(s.active && (e.type==='progress'||e.type==='api-request')){
  running(s,t,e.type==='progress'?s.stage:'正在思考')
 }
}

// Consume complete JSONL records only. An incomplete UTF-8 line is read
// again on the next pass. Never store message, tool input or tool output.
function consume(s,buf,now){
 for(const line of buf.toString('utf8').split('\n')){
  if(!line || line.length>maxTail)continue
  if(!s.dsh && /^\{"type":"(?:api-request-blob|cost-state|last-prompt|custom-title|file-history-)/.test(line))continue
  try{
   const event=JSON.parse(line)
   if(s.dsh)dshEvent(s,event,now)
   else claudeEvent(s,event,now)
  }catch{}
 }
}
async function slice(file,start,size){
 const buf=Buffer.allocUnsafe(size)
 const {bytesRead}=await file.read(buf,0,size,start)
 return buf.subarray(0,bytesRead)
}
async function decodeFrame(b){
 if(!unpack)return null
 try{return await unpack(b,{maxOutputLength:2*maxTail})}catch{return null}
}
async function compressed(s,b,offset,now,cold){
 // DSH appends independent Zstandard frames, sometimes batching events.
 // At startup only decode the tail back to the last lifecycle boundary.
 const frames=[]
 let done=offset,rawSize=0
 for(let high=b.length, n=0; high>=4 && n<128; ++n){
  const low=b.lastIndexOf(marker,high-4)
  if(low<0)break
  const frame=await decodeFrame(b.subarray(low,high))
  // zlib can return a decoded prefix even if a frame is unfinished.
  if(frame?.at(-1)===10){
   if(!frames.length)done=offset+high
   frames.push(frame)
   rawSize+=frame.length
   if(rawSize>4*maxTail){s.truncated=true;break}
   if(cold && (frame.includes('"turn/start"')||frame.includes('"turn/end"')))break
  }
  high=low
 }
 if(frames.length===128)s.truncated=true
 for(let i=frames.length-1;i>=0;i--)consume(s,frames[i],now)
 s.pos=done
}

async function refresh(s,now,ttl){
 if(s.next>now && !s.active)return
 let file
 try{
  const st=await stat(s.path)
  const changed=st.size!==s.size || st.mtimeMs!==s.mtime || st.ino!==s.ino
  if(!changed)return
  const reset=s.size==null || st.size<=s.size || s.ino!==st.ino
  const cold=reset || st.size-s.pos>maxTail
  const first=s.size==null
  // A long-held writer on Windows may not update mtime until close.
  // After a byte change keep polling for the rest of a split event.
  if(!first)s.changedAt=now
  if(reset){
   s.active=false;s.pos=0;s.finish=0;s.last=0;s.turn=null
   s.header=false
  }
  s.size=st.size;s.mtime=st.mtimeMs;s.ino=st.ino
  // Windows may retain the old mtime of an open writer. A later byte
  // count increase is still a signal to resume checking this session.
  if(!st.isFile() || !st.size || (first && st.mtimeMs<now-ttl))return
  file=await open(s.path,'r')
  const offset=cold?Math.max(0,st.size-maxTail):s.pos
  const b=await slice(file,offset,st.size-offset)
  if(s.dsh && !s.header){
   const head=offset?await slice(file,0,Math.min(16384,st.size)):b
   const n=s.zstd?head.indexOf(marker,4):head.indexOf(10)
   const first=n<0?head:head.subarray(0,n)
   const frame=s.zstd?await decodeFrame(first):first
   if(frame){
    try{
     const h=JSON.parse(frame.toString('utf8').split('\n')[0])
     if(h.type==='session'){dshEvent(s,h,now);s.header=true}
    }catch{}
   }
  }
  s.truncated=cold&&offset>0
  if(s.zstd)await compressed(s,b,offset,now,cold)
  else{
   const last=b.lastIndexOf(10)
   const start=s.truncated?b.indexOf(10)+1:0
   if(last>=start)consume(s,b.subarray(start,last),now)
   s.pos=offset+last+1
  }
 }catch(e){
  s.size=null;s.active=false;s.finish=0
  if(e.code!=='ENOENT')throw e
 }finally{
  await file?.close()
  s.next=s.active || Math.max(s.last||0,s.mtime||0,s.changedAt||0)>now-ttl ? 0 : now+13000
 }
}

async function batch(items,fn){
 for(let i=0;i<items.length;i+=6)await Promise.all(items.slice(i,i+6).map(fn))
}
async function dir(path){
 try{return (await readdir(path,{withFileTypes:true})).filter(x=>!x.isSymbolicLink())}
 catch(e){if(e.code==='ENOENT')return [];throw e}
}
async function discover(store,root,dsh,now){
 const projects=(await readdir(root,{withFileTypes:true})).filter(d=>d.isDirectory()&&!d.isSymbolicLink())
 const fresh=new Map(), folders=[]
 await batch(projects,async project=>{
  const path=join(root,project.name)
  for(const ent of await dir(path)){
   if(ent.isDirectory()){
    if(dsh ? /^[\w-]{1,128}$/.test(ent.name) : /^[a-f0-9-]{36}$/i.test(ent.name))folders.push({path:join(path,ent.name),id:ent.name})
   }else if(!dsh && ent.isFile() && /^[\w-]+\.jsonl$/.test(ent.name)){
    record(join(path,ent.name),ent.name.slice(0,-6))
   }
  }
 })
 function record(path,id,parent){
  fresh.set(path,store.files.get(path)||{path,dsh,id,parent,agent:!!parent,zstd:path.endsWith('.zstd')})
 }
 await batch(folders,async ({path,id})=>{
  if(dsh){
   // An existing v4 log can coexist with old migration copies. Prefer
   // the newest format and never count an archived version as another job.
   const known=store.dirs.get(path)
   let file=known?.file
   if(!file||known.next<=now){
    const files=(await dir(path)).filter(x=>x.isFile() && /^session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/.test(x.name))
    file=files.map(f=>f.name).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0]
    if(file)store.dirs.set(path,{file,next:now+30000})
   }
   if(file)record(join(path,file),id)
  }else{
   const sub=join(path,'subagents')
   const parent=store.files.get(path+'.jsonl')
   let cached=store.dirs.get(path)
   if(!cached || cached.next<=now || parent?.active){
    cached={entries:await dir(sub),next:now+15000}
    store.dirs.set(path,cached)
   }
   for(const f of cached.entries){
    if(!f.isFile() || !/^agent-[\w-]+\.jsonl$/.test(f.name))continue
    record(join(sub,f.name),id+':'+f.name.slice(6,-6),id)
   }
  }
 })
 const current=new Set(folders.map(f=>f.path))
 for(const path of store.dirs.keys())if(!current.has(path))store.dirs.delete(path)
 store.files=fresh
 store.next=now+2850
}

async function scan(home,dsh){
 const root=dsh?join(home,'.dsh','sessions'):join(home,'.claude','projects')
 const name=dsh?'DSH':'Claude Code'
 let store=stores.get(dsh)
 if(!store || store.root!==root){
  store={files:new Map(),dirs:new Map(),next:0,root}
  stores.set(dsh,store)
 }
 if(store.pending)return store.pending
 const pending=collect(store,root,dsh,name)
 store.pending=pending
 try{return await pending}finally{store.pending=null}
}
async function collect(store,root,dsh,name){
 const empty=note=>({ready:false,note,tasks:[],recent:[]})
 const now=Date.now(),ttl=dsh?10*60000:4*60000
 try{
  if(now>=store.next || !store.files.size)await discover(store,root,dsh,now)
 }catch(e){
  return empty(e.code==='ENOENT'?'未找到 '+name+' 会话目录':'无法读取 '+name+' 会话目录')
 }
 const records=[...store.files.values()]
 if(!records.length)return empty('尚无 '+name+' 会话记录')
 if(dsh && !unpack && records.some(r=>r.zstd))return empty('运行环境不支持 DSH 压缩记录')
 let errors=0
 // Do not create a promise chain for every sleeping record every tick.
 await batch(records.filter(s=>s.active||!(s.next>now)),async s=>{
  try{await refresh(s,now,ttl)}catch{errors++}
 })
 if(errors===records.length)return empty('无法读取会话状态')
 const tasks=[],recent=[],latest=new Map()
 // One resumed transcript may appear under multiple project roots.
 for(const s of records){
  const prior=latest.get(s.id)
  if(!prior || s.last>prior.last || (s.last===prior.last && s.finish))latest.set(s.id,s)
 }
 for(const s of latest.values()){
  if(s.active && now-s.last>ttl)s.active=false
  if(s.active){
   // Claude tool-result sidechains can remain open after the parent has
   // ended. A newer child (e.g. a background task) is independently valid.
   if(!dsh && s.agent){
    const parent=latest.get(s.parent)
    if(parent?.finish>=s.last && !(parent.active && parent.start<=s.last))continue
   }
   const task={id:s.id,kind:s.agent?'agent':'thread',start:s.start,stage:s.stage}
   if(s.parent)task.parent=s.parent
   tasks.push(task)
  }else if(s.finish>now-recentMs && s.finish<=now)recent.push({id:s.id,result:s.result,time:s.finish})
 }
 tasks.sort((a,b)=>a.start-b.start||Number(a.kind==='agent')-Number(b.kind==='agent'))
 return {ready:true,tasks,recent,...(errors?{note:'部分会话暂时无法读取'}:{})}
}
export const scanDsh=(home=homedir())=>scan(home,true)
export const scanClaude=(home=homedir())=>scan(home,false)
