// Optional local monitors. No app is launched and no task text is returned.
// Keep filesystem work outside SQLite read transactions. Never hold an open
// data source between polls, including when the reader is deselected.
import {open,readdir,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {homedir} from 'node:os'

const QUIET=45*60*1000, RECENT=8000
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(id)
const timestamp=t=>typeof t==='number'?t:Date.parse(t)||0
const state=v=>String(v||'').toLowerCase().replaceAll('-','_')
const failed=new Set(['error','errored','failed','failure'])
const cancelled=new Set(['terminated','stopped','aborted','interrupted','canceled','cancelled'])
const finished=new Set(['completed','complete','done','stop','success','finished','succeeded'])
const began=new Set(['running','working','processing','in_progress','streaming','generating','thinking','busy','executing'])
const outcome=s=>finished.has(s)?'done':cancelled.has(s)?'cancel':failed.has(s)?'error':null
function label(s){
 if(['awaiting_input','waiting_for_input','waiting_for_user','waiting_for_user_input'].includes(s))return '等待你输入'
 if(['awaiting_approval','waiting_for_approval','approval_required','waiting_for_permission'].includes(s))return '等待你确认'
 if(s==='retrying')return '正在重试'
 return began.has(s)?'正在思考':null
}
// Only dispatch on fixed tool identifiers. Ignore arguments and output.
function toolStage(name){
 switch(state(name)){
  case 'bash':case 'powershell':case 'shell':return '执行命令'
  case 'read':case 'glob':case 'grep':return '查看文件'
  case 'edit':case 'write':case 'multiedit':return '修改文件'
  case 'agent':case 'task':case 'subagent':return '协调子代理'
  case 'webfetch':case 'websearch':return '查阅资料'
  case 'askuserquestion':case 'ask_user_question':return '等待你输入'
  case 'todowrite':case 'todo_write':return '整理计划'
  default:return '使用工具'
 }
}
const unavailable=note=>({ready:false,tasks:[],recent:[],note})
function scanner(relative,scan){
 let previous
 return async function(home=homedir()){
  const now=Date.now()
  if(!previous||previous.home!==home)previous={home,start:new Map(),paths:new Map(),tails:new Map(),last:0}
  const cache=previous
  if(cache.pending)return cache.pending
  if(cache.result&&now>=cache.last&&now-cache.last<900)return cache.result
  cache.pending=(async()=>{
   const file=join(home,...relative)
   try{
    const base=await stat(file)
    if(!base.isFile())return unavailable('未找到本机会话库')
    // An idle SQLite adapter need not reopen the database for each tick.
    // Include the WAL, and periodically read even without a timestamp change
    // because Windows can defer it for the lifetime of a database writer.
    let stamp
    if(!cache.result?.tasks.length&&!cache.result?.recent.length){
     const wal=await stat(file+'-wal').catch(()=>null)
     stamp=[base.ino,base.size,base.mtimeMs,wal?.ino,wal?.size,wal?.mtimeMs].join('/')
     if(cache.result?.ready&&!cache.result.note&&cache.stamp===stamp&&
        now>=cache.checked&&now-cache.checked<4300)return cache.result
    }
    const {DatabaseSync}=await import('node:sqlite')
    const read=fn=>{
     const conn=new DatabaseSync(file,{readOnly:true,allowExtension:false,timeout:35})
     try{
      conn.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN')
      return fn((sql,...params)=>conn.prepare(sql).all(...params))
     }finally{conn.close()}
    }
    const result=await scan(home,now,read,cache)
    const tasks=[],recent=[],start=new Map()
    for(const [id,row] of result){
     if(!valid(id)||row.time>now+3000||!Number.isFinite(row.time))continue
     if(row.result){
      if(now-row.time<RECENT)recent.push({id,result:row.result,time:row.time})
      continue
     }
     if(now-row.time>QUIET||!row.stage)continue
     const at=row.start||cache.start.get(id)||row.time
     start.set(id,at)
     const agent=valid(row.parent)&&row.parent!==id
     tasks.push({id,kind:agent?'agent':'thread',...(agent?{parent:row.parent}:{}),start:at,stage:row.stage})
    }
    cache.start=start
    tasks.sort((a,b)=>a.start-b.start||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id))
    recent.sort((a,b)=>b.time-a.time)
    cache.checked=now
    cache.stamp=stamp
    return {ready:true,tasks,recent}
   }catch(e){
    if(e.code==='ENOENT'||e.code==='ENOTDIR')return unavailable('未找到本机会话库')
    if(e.code==='ERR_UNKNOWN_BUILTIN_MODULE')return unavailable('本机运行环境缺少 SQLite')
    if((e.errcode===5||e.errcode===6)&&cache.result?.ready&&now-cache.success<6000)
     return {...cache.result,recent:[],note:'会话库繁忙，稍后刷新'}
    return unavailable(e.errcode===1?'本机会话库格式不兼容':'会话库暂时不可读')
   }
  })()
  try{
   cache.result=await cache.pending;cache.last=now
   if(cache.result.ready&&!cache.result.note)cache.success=now
   return cache.result
  }finally{cache.pending=null}
 }
}

async function entries(dir){
 try{return await readdir(dir,{withFileTypes:true})}catch{return []}
}
async function tail(path,limit,cut){
 let file
 try{
  file=await open(path,'r')
  const {size}=await file.stat()
  if(!cut&&size>limit)return ''
  const length=Math.min(size,limit)
  const buffer=Buffer.alloc(length)
  const {bytesRead}=await file.read(buffer,0,length,size-length)
  const value=buffer.toString('utf8',0,bytesRead)
  if(size>length){const n=value.indexOf('\n');return n===-1?'':value.slice(n+1)}
  return value
 }catch{return ''}
 finally{await file?.close().catch(()=>{})}
}

async function buddyPaths(root,ids,cache,now){
 if(cache.checked&&now-cache.checked<(ids.every(id=>cache.paths.has(id))?30000:4200))return
 const paths=new Map()
 // Session folders are unknown in advance. Only enumerate project roots.
 for(const d of await entries(root)){
  if(!d.isDirectory())continue
  const dir=join(root,d.name)
  for(const f of await entries(dir)){
   if(f.isFile()&&f.name.endsWith('.jsonl')){
    const id=f.name.slice(0,-6)
    if(valid(id))paths.set(id,dir)
   }else if(f.isDirectory()&&valid(f.name))paths.set(f.name,dir)
  }
 }
 cache.paths=paths;cache.checked=now
}
async function buddyTail(file,cache,info){
 info??=await stat(file).catch(()=>null)
 if(!info)return
 const signature=info.size+'-'+info.mtimeMs
 const old=cache.tails.get(file)
 if(old?.signature===signature)return old.current
 const lines=(await tail(file,128*1024,true)).split('\n')
 let current
 for(let i=lines.length-1;i>=0;i--){
  if(!lines[i])continue
  let row
  try{row=JSON.parse(lines[i])}catch{continue}
  const time=timestamp(row?.timestamp)
  if(!time)continue
  if(row.type==='message'&&row.role==='user'){
   current??={time,stage:'处理请求'}
   current.start=time
   break
  }
  if(current)continue
  if(row.type==='message'&&row.role==='assistant'){
   current={time,stage:'整理答复',result:outcome(state(row.status))||(row.status==='incomplete'?'cancel':null)}
  }else if(row.type==='function_call')current={time,stage:toolStage(row.name)}
  else if(row.type==='function_call_result')current={time,stage:'检查结果'}
  else if(row.type==='reasoning')current={time,stage:'正在思考'}
 }
 if(cache.tails.size>=250)cache.tails.delete(cache.tails.keys().next().value)
 // No record bodies are retained, only the latest time and fixed state.
 if(current)cache.tails.set(file,{signature,current})
 return current
}
async function buddy(home,now,read,cache){
 const rows=read(query=>query(
  'SELECT id,status,coalesce(last_activity_at,updated_at) AS t FROM sessions '+
  'WHERE coalesce(deleted_at,0)=0 AND coalesce(last_activity_at,updated_at)>=? ORDER BY t DESC LIMIT 256',now-QUIET))
 const result=new Map(),active=[]
 for(const row of rows){
  const status=state(row.status),stage=label(status)
  if(!valid(row.id)||(!stage&&!outcome(status)))continue
  const item={time:row.t,stage,result:outcome(status)}
  result.set(row.id,item)
  if(stage)active.push(row.id)
 }
 if(!active.length)return result
 await buddyPaths(join(home,'.workbuddy','projects'),active,cache,now)
 for(const id of active){
  const dir=cache.paths.get(id)
  if(!dir)continue
  const item=result.get(id)
  const last=await buddyTail(join(dir,id+'.jsonl'),cache)
  if(last&&last.time<=now+3000&&last.time>=now-QUIET){
   if(last.start)item.start=last.start
   if(item.stage==='正在思考'&&last.time>=item.time-3000)item.stage=last.stage
  }
  // A child's transcript is eligible only while its owning session is active.
  const children=join(dir,id,'subagents')
  const files=(await entries(children)).filter(f=>f.isFile()&&/^agent-[\w-]+\.jsonl$/.test(f.name))
  for(const f of files.slice(-96)){
   const file=join(children,f.name)
   const info=await stat(file).catch(()=>null)
   if(!info||info.mtimeMs<now-QUIET)continue
   const event=await buddyTail(file,cache,info)
   if(!event||event.time<Math.max(now-QUIET,(item.start||0)-1000))continue
   result.set(id+'_'+f.name.slice(0,-6),{...event,parent:id})
  }
 }
 return result
}
export const scanBuddy=scanner(['.workbuddy','workbuddy.db'],buddy)


function zRows(query,now){
 const recent=now-QUIET
 // Some versions write turn_usage only on completion. The last message's
 // envelope and final part bridge the current turn without exporting text.
 const rows=query(
  "SELECT s.id,s.task_type,s.parent_id,s.last_outcome,s.time_updated AS changed,"+
  "m.time_created AS created,m.time_updated AS stamp,"+
  "json_extract(m.data,'$.role') AS role,json_extract(m.data,'$.semantics.kind') AS origin,"+
  "json_extract(m.data,'$.finish') AS finish,json_extract(m.data,'$.time.completed') AS ended,"+
  "json_type(m.data,'$.error') AS error,"+
  "json_extract(p.data,'$.type') AS part,json_extract(p.data,'$.state.status') AS tool,json_extract(p.data,'$.tool') AS tool_name,p.time_updated AS event "+
  "FROM session s LEFT JOIN message m ON m.id=(SELECT id FROM message WHERE session_id=s.id "+
  "ORDER BY sequence DESC,time_created DESC,id DESC LIMIT 1) "+
  "LEFT JOIN part p ON p.id=(SELECT id FROM part WHERE session_id=s.id AND message_id=m.id "+
  "ORDER BY sequence DESC,time_created DESC,id DESC LIMIT 1) "+
  "WHERE coalesce(s.time_deleted,0)=0 AND coalesce(s.time_archived,0)=0 AND s.time_updated>=? "+
  "ORDER BY s.time_updated DESC LIMIT 256",recent)
 const turns=new Map()
 for(const turn of query('SELECT session_id,status,started_at,completed_at FROM turn_usage WHERE started_at>=? ORDER BY started_at DESC LIMIT 1000',now-24*3600*1000)){
  if(!turns.has(turn.session_id))turns.set(turn.session_id,turn)
 }
 const result=new Map(),parents=new Set()
 for(const r of rows){
  if(!valid(r.id))continue
  const parent=r.task_type==='subagent_child'&&valid(r.parent_id)?r.parent_id:null
  const turn=turns.get(r.id)
  const time=Math.max(r.event||0,r.stamp||0,r.created||0)
  const end=turn?.completed_at||0
  const status=state(turn?.status)
  const closed=outcome(status)
  const active=!end&&label(status)
  const done=state(r.finish)
  const role=state(r.role)
  const user=role==='user'&&(!r.origin||r.origin==='user_prompt')
  const assistant=role==='assistant'
  const error=!!r.error&&r.error!=='null'
  // A new user message wins even if a previous turn ended a millisecond ago.
  if(closed&&Math.max(end,turn.started_at)>=r.created&&!(user&&r.created>end)){
   result.set(r.id,{time:end||turn.started_at,result:closed,parent})
   continue
  }
  if(assistant&&(!active||r.created>=turn.started_at)&&(error||outcome(done)||r.ended&&done!=='tool_calls')){
   const resultCode=error?'error':outcome(done)||outcome(state(r.last_outcome))
   if(resultCode)result.set(r.id,{time:timestamp(r.ended)||r.stamp,result:resultCode,parent})
   continue
  }
  if(!active&&!user&&!assistant)continue
  if(!active&&outcome(state(r.last_outcome))&&!turn&&r.ended)continue
  const heartbeat=Math.max(time,active?turn.started_at:0)
  if(heartbeat<recent||heartbeat>now+3000)continue
  let stage=active||'正在思考'
  if(!active||active==='正在思考'){
   const tool=state(r.tool)
   if(user)stage='处理请求'
   else if(r.part==='tool'&&tool==='pending')stage='准备使用工具'
   else if(r.part==='tool')stage=outcome(tool)==='error'?'遇到错误':outcome(tool)?'检查结果':toolStage(r.tool_name)
   else if(r.part==='text')stage='整理答复'
   else if(done==='tool_calls')stage='使用工具'
  }
  const start=active?turn.started_at:user?r.created:undefined
  result.set(r.id,{parent,time:heartbeat,stage,start})
  parents.add(parent||r.id)
 }
 return {result,parents}
}
async function zcode(home,now,read){
 const {result,parents}=read(query=>zRows(query,now))
 for(const parent of parents){
  const root=join(home,'.zcode','cli','agents',parent)
  const children=(await entries(root)).filter(f=>f.isDirectory()&&valid(f.name))
  for(const d of children.slice(-96)){
   const file=join(root,d.name,'metadata.json')
   const info=await stat(file).catch(()=>null)
   if(!info||info.mtimeMs<now-QUIET)continue
   let entry
   try{entry=JSON.parse(await tail(file,192*1024,false))}catch{continue}
   const id=entry?.childSessionId
   if(entry?.parentSessionId!==parent||!valid(id)||id===parent)continue
   const stateName=state(entry.status)
   const stage=label(stateName),code=outcome(stateName)
   const start=timestamp(entry.createdAt)
   const time=timestamp(entry.completedAt)||timestamp(entry.updatedAt)||start
   if(!time||(!stage&&!code)||(!code&&entry.completedAt))continue
   const previous=result.get(id)
   if(previous&&(previous.time>time||(!code&&previous.result)))continue
   result.set(id,{time,start,stage,parent,result:code})
  }
 }
 return result
}
export const scanZcode=scanner(['.zcode','cli','db','db.sqlite'],zcode)
