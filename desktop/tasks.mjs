// Read short Codex event envelopes locally. Windows can keep the old mtime
// for the entire lifetime of a writer, so use event timestamps and byte offsets.
import {watch} from 'node:fs'
import {open,stat,readdir} from 'node:fs/promises'
import {join,relative,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'

const chunk=96*1024, limit=32768, maxQuiet=45*60*1000
const filename=/^rollout-[\w.:-]+\.jsonl$/i
const idPattern=/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/i
const ended=new Set(['task_complete','task_completed','turn_complete','turn_completed','turn_aborted','task_aborted','turn_cancelled','turn_canceled','task_cancelled','task_canceled','turn_interrupted','turn_failed','task_failed','thread_closed','shutdown_complete'])
const began=new Set(['task_started','turn_started'])
const approvals=new Set(['exec_approval_request','apply_patch_approval_request','approval_request','approval_requested','request_approval','request_permissions','request_permissions_begin','request_permissions_approval','permissions_approval_request','mcp_tool_call_approval_request','command_execution_request_approval','file_change_request_approval','waiting_for_approval'])
const questions=new Set(['request_user_input','request_user_input_async','request_user_input_begin','tool_request_user_input','user_input_requested','waiting_for_input','waiting_for_user_input','elicitation_request'])
const resumed=new Set(['approval_response','approval_resolved','request_permissions_response','exec_approval','exec_approval_response','apply_patch_approval','apply_patch_approval_response','request_user_input_response','request_user_input_end','request_permissions_end','request_user_input_answered','user_input_received','elicitation_response','turn_resumed','task_resumed','recovered','error_recovered'])
const commands=new Set(['command_execution','exec_command','local_shell_call','shell_command','shell'])
const errors=new Set(['error','tool_error','command_failed','exec_command_failed','mcp_tool_call_failed','patch_apply_failed'])
const retries=new Set(['stream_error','stream_retry','retry','retrying','turn_retry','turn_retrying','reconnecting'])
const snake=s=>typeof s==='string'?s.replace(/([a-z0-9])([A-Z])/g,'$1_$2').replace(/[/-]/g,'_').toLowerCase():''
const stageNames={
 file_change:'修改文件',patch_apply:'修改文件',web_search:'查阅资料',web_search_call:'查阅资料',
 image_generation:'生成图片',image_generation_call:'生成图片',image_view:'查看图片',
 sub_agent_activity:'协调子代理',collab_agent_tool_call:'协调子代理',mcp_tool_call:'使用工具',
 dynamic_tool_call:'使用工具',tool_call:'使用工具',plan:'整理计划',context_compaction:'整理上下文',
 reasoning:'正在思考',user_message:'处理请求',agent_message:'更新进度'
}
const stages={
 patch_apply_begin:'修改文件',patch_apply_end:'检查改动',web_search_begin:'查阅资料',web_search_end:'整理资料',
 mcp_tool_call_begin:'使用工具',mcp_tool_call_end:'检查结果',user_message:'处理请求',
 collab_agent_spawn_begin:'分派任务',collab_agent_spawn_end:'协调子代理',
 collab_waiting_begin:'等待子代理',collab_waiting_end:'汇总结果',plan_update:'整理计划',
 agent_reasoning:'正在思考',agent_message:'更新进度',context_compacted:'整理上下文'
}
// Classify only. Never put argv, command text or tool output in a session record.
function isTest(cmd){
 if(Array.isArray(cmd))cmd=cmd.slice(0,64).filter(x=>typeof x==='string').join(' ')
 if(typeof cmd!=='string')return false
 const line=cmd.slice(0,4096).replace(/['"]/g,'').replace(/^.*?\s(?:-command|-[a-z]*c|\/c)\s+/i,'')
 return line.split(/[;&|\n]/).some(part=>{
  const run=part.trim().replace(/^(?:[\w-]+=\S+\s+)*/,'')
   .replace(/^(?:(?:uv|poetry|pipenv)\s+run|npx|pnpm\s+(?:exec|dlx)|bundle\s+exec)\s+/i,'')
   .replace(/^\S*[\\/]/,'').replace(/\.(?:cmd|exe|bat)(?=\s|$)/i,'')
  if(/^(?:pytest|py\.test|tox|unittest|vitest|jest|mocha|jasmine|phpunit|rspec|ctest|cargo-nextest|cypress)(?:\s|$)/i.test(run))return true
  if(/^(?:py|python[\d.]*)\s+(?:-\S+\s+)*-m\s+(?:pytest|unittest)\b/i.test(run))return true
  if(/^(?:npm|pnpm|yarn|bun|cargo|go|dotnet|deno|node|playwright|gradlew?|mvnw?|make|rake|xcodebuild|flutter|dart|ng)\s/i.test(run)
   && /\s(?:--test|test|tests|e2e|nextest|check:test)(?:[:\s-]|$)/i.test(run))return true
  return /^(?:node|python[\d.]*|bun)\s+(?:\S*[\\\/_.-])?(?:smoke|tests?|spec|e2e)(?:[_.-]\S+)(?:\s|$)/i.test(run)
 })
}
// Recognise only a short list of inspection commands. Do not interpret shell
// substitutions or execute anything. Mixed/unknown commands retain the generic label.
export function commandStage(cmd){
 if(isTest(cmd))return '运行测试'
 if(Array.isArray(cmd))cmd=cmd.slice(0,64).filter(x=>typeof x==='string').join(' ')
 if(typeof cmd!=='string'||cmd.length>4096||/[<>]/.test(cmd))return '执行命令'
 const line=cmd.replace(/['"]/g,'').replace(/^.*?\s(?:-command|-[a-z]*c|\/c)\s+/i,'')
 let reading=false
 for(const part of line.split(/[;&|\n]/)){
  const statement=part.trim().replace(/^\S*[\\/]/,'').replace(/\.exe(?=\s|$)/i,'')
  if(!statement||/^(?:cd|pwd|set-location|select-object|sort-object|format-table|format-list|out-string|wc)(?:\s|$)/i.test(statement))continue
  if(!/^(?:get-content|get-item|get-childitem|select-string|cat|head|tail|less|more|rg|grep|ls|dir|git\s+(?:diff|log|show|status|grep|ls-files))(?:\s|$)/i.test(statement))return '执行命令'
  reading=true
 }
 return reading?'读取文件':'执行命令'
}
function clean(raw,n){
 if(typeof raw!=='string')return ''
 let s=raw.slice(0,2600).split(/[\r\n]/).find(x=>x.trim())||''
 s=s.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
  .replace(/\x60[^\x60]*\x60/g,'…').replace(/https?:\/\/\S+|[a-z]:[\\/]\S+|(?:^|\s)\/[\w./-]+/gi,' … ')
  .replace(/\b[A-Za-z0-9_\-+=.]{26,}\b/g,'…').replace(/\*\*/g,'').replace(/\s+/g,' ').trim()
 if(/(?:password|passwd|secret|api[ _-]?key|token|bearer |cookie|authorization|密码|私钥|密钥|口令|验证码|令牌|sk-[\w-]{8,}|\.env\b)/i.test(s))return ''
 if(/^(?:#|<|\{|[$>]\s|PS\s+\S+>|(?:cmd|pwsh|powershell|bash|sh|zsh)(?:\.exe)?\s|(?:get|set|remove|start|invoke|new|test)-\w+\s)/i.test(s))return ''
 if(/(?:^|[\s:：])(?:npm|npx|pnpm|yarn|pip|node|python[\d.]*|py|git|cargo|dotnet|curl|wget|docker|kubectl)(?:\.exe)?\s+[-a-zA-Z0-9_./]/i.test(s)||isTest(s))return ''
 const chars=Array.from(s)
 return chars.length>n?chars.slice(0,n-1).join('')+'…':s
}
async function part(file,offset,size){
 const b=Buffer.allocUnsafe(size)
 const {bytesRead}=await file.read(b,0,size,offset)
 return b.subarray(0,bytesRead)
}
function parse(s){try{return JSON.parse(s)}catch{return null}}
function field(text,name){
 const hit=new RegExp('"'+name+'"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")').exec(text)
 return hit?parse(hit[1]):null
}
async function meta(file,size,loc,small){
 const b=small??await part(file,0,Math.min(size,256*1024)),nl=b.indexOf(10)
 if(nl<0&&size<=b.length)return null
 const head=b.subarray(0,nl<0?b.length:nl).toString()
 if(!/^\s*\{[^]*?"type"\s*:\s*"session_meta"/.test(head.slice(0,512)))return null
 const top=head.split(/"(?:base_instructions|developer_instructions)"\s*:/,1)[0]
 const m=top.slice(top.indexOf('"payload"'))
 const id=field(m,'id')||loc.match(idPattern)?.[1]
 if(!id)return null
 const agent=/"thread_spawn"\s*:/.test(m)
 const sub=/"subagent"\s*:/.test(m)||field(m,'thread_source')==='subagent'
 const parent=field(m,'parent_thread_id')
 if(sub&&!agent&&!parent)return {skip:true}
 const name=clean(field(m,'agent_nickname')||field(m,'agent_path')?.split('/').at(-1),30)
 return {id,kind:agent||parent?'agent':'thread',name,parent,created:Date.parse(field(m,'timestamp'))||0,branch:!!(parent||agent||field(m,'forked_from_id'))}
}
// Older rollouts sometimes persist the call pair without the corresponding
// event_msg. Only known local tools can create a pending entry. A response
// for an unrelated call, including a response containing private text, is ignored.
function toolEvent(h,line,time){
 const type=field(h,'type')
 const p=type==='function_call'&&line.length<limit?parse(line.toString())?.payload:null
 const call=p?.call_id||field(h,'call_id')||field(line.subarray(-512).toString(),'call_id')
 if(!call)return
 if(type==='function_call_output'){
  // Read only the runner's leading exit-status header, never search stdout.
  const header=h.slice(h.indexOf('"output"')).split('"',4)[3]?.slice(0,320).replace(/(?:\\r)?\\n/g,'\n')
  const info=typeof header==='string'&&/^(?:Chunk ID:[^\n]*\n)?(?:Wall time:[^\n]*\n)?Process (exited with code (-?\d+)|running with session ID)/i.exec(header)
  return {call,time,reply:true,failed:!!info?.[2]&&Number(info[2])!==0,running:!!info&&!info[2]}
 }
 if(type!=='function_call')return
 const name=snake((p?.name||field(h,'name'))?.split?.(/__|\./).at(-1))
 let stage=''
 if(commands.has(name)){
  const args=typeof p?.arguments==='string'?parse(p.arguments):p?.arguments
  stage=commandStage(args?.cmd??args?.command)
  if(args?.sandbox_permissions==='require_escalated')return {call,time,track:true,stage:'等待你确认',afterApproval:stage}
 }else if(['read_file','list_directory','list_files','search_files'].includes(name))stage='读取文件'
 else if(questions.has(name))stage='等待你输入'
 else if(approvals.has(name))stage='等待你确认'
 else if(name==='write_stdin')return {call,time,resumeProcess:true}
 if(stage)return {call,time,stage,track:true}
}
function envelopeOf(line){
 const head=line.subarray(0,1500).toString()
 if(!/^\s*\{/.test(head))return
 const ix=head.indexOf('"payload"')
 if(ix<0)return
 const envelope=head.slice(0,ix),kind=field(envelope,'type'),h=head.slice(ix)
 if(kind!=='event_msg'&&kind!=='response_item')return
 const type=snake(field(h,'type'))
 if(!type)return
 const time=Date.parse(field(envelope,'timestamp'))||0
 return {kind,type,time,h}
}
function readEvent(line){
 const info=envelopeOf(line)
 if(!info)return
 const {kind,type,time,h}=info
 if(kind==='response_item'){
  if(type!=='function_call'&&type!=='function_call_output')return
  return toolEvent(h,line,time)
 }
 const item=type==='item_completed'||type==='item_started'
 const isEnd=ended.has(type)
 const command=/^(?:exec_command|command_execution)_(?:begin|started|end|completed)$/.test(type)
 // Most rows (token counts, reasoning and deltas) only update the activity clock.
 const needed=item||command||isEnd||began.has(type)||type==='agent_message'||type==='mcp_tool_call_begin'||/_end$|_status_changed$/.test(type)
 const p=needed&&line.length<limit?parse(line.toString())?.payload:null
 const data=p?.item??p?.turn??p
 const suffix=needed&&line.length>=limit?line.subarray(-1400).toString():''
 const id=p?.turn_id||p?.turnId||p?.turn?.id||field(h,'turn_id')||field(h,'turnId')||(suffix&&field(suffix,'turn_id'))
 const status=snake(data?.status?.type||data?.status||p?.status||(suffix&&field(suffix,'status')))
 const exit=data?.exit_code??data?.exitCode??p?.exit_code??p?.exitCode??(suffix.match(/"exit(?:_code|Code)"\s*:\s*(-?\d+)/)?.[1])
 const failed=!!(data?.error||data?.result?.Err||data?.success===false||data?.is_error||p?.error||
  (exit!=null&&Number(exit)!==0)||/^(?:error|failed|failure|declined|denied|timed_out)$/.test(status))
 if(isEnd){
  const shutdown=type==='thread_closed'||type==='shutdown_complete'
  const cancel=shutdown||/aborted|cancell?ed|interrupted/.test(type+' '+status)
  const result=type.endsWith('_failed')?'error':cancel?'cancel':failed?'error':'done'
  return {end:true,time,id,result,shutdown}
 }
 if(began.has(type))return {start:true,time,id}
 let stage=stages[type],progress=''
 const itemType=item?snake(data?.type||field(h.slice(h.indexOf('"item"')),'type')):''
 if(item)stage=stageNames[itemType]||''
 const name=itemType||type
 const call=data?.call_id||data?.callId||(item&&data?.id)||field(h,'call_id')||''
 const e={time,id,item}
 const tool=snake(data?.tool||data?.tool_name||data?.invocation?.tool)
 if(failed)stage='遇到错误'
 else if((type==='item_completed'||type==='mcp_tool_call_end')&&(approvals.has(name)||questions.has(name)||approvals.has(tool)||questions.has(tool)))stage='继续处理'
 else if(approvals.has(name)||approvals.has(tool)||approvals.has(status)||status==='pending_approval')stage='等待你确认'
 else if(questions.has(name)||questions.has(tool)||questions.has(status))stage='等待你输入'
 else if(resumed.has(name))stage='继续处理'
 else if(retries.has(name))stage='正在重试'
 else if(errors.has(name))stage='遇到错误'
 else if(command||commands.has(itemType)){
  const activity=commandStage(data?.command??data?.cmd??data?.argv)
  const complete=type==='item_completed'||/_(?:end|completed)$/.test(type)
  if(complete){
   e.commandEnd=true
   stage=activity==='运行测试'?'检查测试结果':activity==='读取文件'?'整理资料':(command||exit!=null||status)?'检查结果':'执行命令'
  }else{
   stage=activity
   e.track=true
  }
 }
 if(e.track||e.commandEnd||failed)e.call=call
 if(failed)e.failed=true
 if(name==='agent_message'){
  if(data?.phase==='commentary'){
   progress=clean(data.message||data.content?.find?.(c=>c.type==='Text'||c.type==='text')?.text,116)
  }else if(data?.phase==='final_answer')stage='整理答复'
 }
 e.stage=typeof stage==='string'?stage:''
 if(progress)e.progress=progress
 return e
}
function finish(s,e,time){
 if(!time||s.finished>time||s.branch&&time<s.created)return
 s.finished=time
 s.result=e.result
 s.finishedTurn=e.id
}
function advance(task,e){
 let stage=e.stage
 const prior=task.calls.get(e.call)
 if(e.reply||e.resumeProcess){
  if(e.resumeProcess){
   if(!task.process)return
   stage=task.process
  }else{
   if(!prior)return
   task.calls.delete(e.call)
   if(e.running){task.process=prior;return}
   if(prior===task.process)task.process=null
   stage=e.failed?'遇到错误':prior==='运行测试'?'检查测试结果':prior==='读取文件'?'整理资料':prior==='执行命令'?'检查结果':'继续处理'
  }
 }
 if(e.track||e.resumeProcess){
  if(task.calls.size>=32)task.calls.delete(task.calls.keys().next().value)
  task.calls.set(e.call,e.afterApproval||stage)
 }else if(e.commandEnd||e.failed){
  if(e.commandEnd&&prior==='运行测试')stage='检查测试结果'
  else if(e.commandEnd&&prior==='读取文件')stage='整理资料'
  else if(e.commandEnd&&prior==='执行命令'&&stage==='执行命令')stage='检查结果'
  task.calls.delete(e.call)
 }
 if(e.time)task.last=Math.max(task.last,e.time)
 if(stage)task.stage=stage
 if(e.progress)task.progress=e.progress
}
function update(s,e){
 if(!e||s.branch&&e.time&&e.time<s.created)return
 if(e.start){
  s.task={turn:e.id,start:e.time||Date.now(),last:e.time||Date.now(),stage:'开始处理',progress:'',calls:new Map()}
 }else if(e.end){
  if(e.shutdown&&!s.task)return
  if(!s.task||!s.task.turn||!e.id||s.task.turn===e.id){
   s.task=null
   finish(s,e,e.time||Date.now())
  }
 }else if(s.task&&(!e.id||!s.task.turn||e.id===s.task.turn)){
  advance(s.task,e)
 }
}
// The full backward scan stops at its first dated event if it is stale.
// Prove the same thing from a small tail before loading large session headers.
// Never infer inactivity from mtime: Windows can defer it until writer close.
async function coldTail(file,size){
 const tail=await part(file,size-4096,4096)
 if(tail.length!==4096)return false
 for(let end=tail.lastIndexOf(10);end>0;){
  const j=tail.lastIndexOf(10,end-1)
  if(j<0)break
  // No tool arguments or message text are parsed before checking session
  // metadata. Let the full reader judge ambiguous tool-response boundaries.
  const event=envelopeOf(tail.subarray(j+1,end))
  if(event?.kind==='response_item'){
   if(event.type==='function_call'||event.type==='function_call_output')return false
  }else if(event?.time)return Date.now()-event.time>maxQuiet
  end=j
 }
 return false
}
// Scan backwards to the most recent lifecycle boundary, skipping large output lines.
async function snapshot(file,s,size,small){
 let pos=size,rest=Buffer.alloc(0),pending=[],recent=0,complete=false,shutdown=null
 s.task=null;s.finished=0;s.result=null;s.finishedTurn=null
 const closed=new Set()
 s.pos=0
 while(pos>0&&size-pos<64*1024*1024){
  let n=Math.min(chunk,pos);pos-=n
  const data=small??await part(file,pos,n)
  const block=rest.length?Buffer.concat([data,rest]):data
  let end=block.length
  if(end===0)break
  if(!complete){
   const last=block.lastIndexOf(10)
   if(last<0){rest=block.subarray(0,1300);continue}
   complete=true
   s.pos=pos+last+1;end=last
  }
  for(;end>0;){
   const j=block.lastIndexOf(10,end-1)
   if(j<0&&pos>0)break
   const e=readEvent(block.subarray(j+1,end))
   end=j
   if(!e)continue
   if(!recent&&e.time){
    recent=e.time
    if(Date.now()-recent>maxQuiet)return
   }
   if(e.end){
    if(e.shutdown){shutdown=e;continue}
    finish(s,e,e.time)
    if(!e.id)return
    closed.add(e.id);continue
   }
   if(closed.has(e.id)){
    if(e.start||(!pending.length&&e.item))return
    continue
   }
   if(e.start){
    if(shutdown){finish(s,shutdown,shutdown.time);return}
    update(s,e)
    if(!s.task)return
    for(let i=pending.length-1;i>=0;i--)update(s,pending[i])
    s.task.last=Math.max(s.task.last,recent)
    return
   }
   if((e.stage||e.progress||e.reply||e.resumeProcess)&&pending.length<500)pending.push(e)
  }
  // Preserve the status trailer of a long command row, discarding its output.
  rest=end>limit?Buffer.concat([block.subarray(0,limit-1500),block.subarray(end-1500,end)]):block.subarray(0,Math.max(end,0))
 }
 if(pos>0&&recent&&pending.some(e=>e.item&&e.id)){
  update(s,{start:true,id:pending.find(e=>e.id).id,time:pending.at(-1)?.time||recent})
  for(const e of pending.reverse())update(s,e)
 }
}
async function appended(file,s,size){
 const n=size-s.pos
 if(n>2*1024*1024||n<0)return snapshot(file,s,size)
 if(n===0)return
 const b=await part(file,s.pos,n)
 let start=0
 for(let j=b.indexOf(10);j!==-1;j=b.indexOf(10,start)){
  update(s,readEvent(b.subarray(start,j)))
  start=j+1
 }
 s.pos+=start
}

export function monitorTasks(home){
 const root=resolve(home,'sessions'),index=join(home,'session_index.jsonl')
 const records=new Map(),tokens=new Map(),titles=new Map(),changed=new Set(),warm=new Set()
 // Keep the frequent IPC / heartbeat path independent of archived thread count.
 const relevant=new Map()
 // Writer locks outlive transient truncation or atomic file replacement.
 function forget(loc){records.delete(loc);relevant.delete(loc)}
 let stopped=false,watcher,ready=false,running=false,sweep,nextScan=0,lastIndex=-1
 function valid(loc){
  return /^(?:\d{4}[\\/]\d{2}[\\/]\d{2}[\\/])?rollout-[\w.-]+\.jsonl$/i.test(relative(root,loc))
 }
 async function discover(){
  let locks=new Set()
  try{locks=new Set((await readdir(join(home,'thread-writer-locks'))).map(f=>f.split('.')[0]))}catch{}
  const found=[]
  async function visit(path,depth=0){
   for(const dirent of await readdir(path,{withFileTypes:true})){
    const loc=join(path,dirent.name)
    if(dirent.isDirectory()&&depth<3&&/^\d+$/.test(dirent.name)){
     await visit(loc,depth+1).catch(()=>{})
    }else if(dirent.isFile()&&filename.test(dirent.name)&&valid(loc)){
     found.push(loc)
    }
   }
  }
  await visit(root)
  ready=true
  const known=new Set(found)
  for(const loc of records.keys())if(!known.has(loc))forget(loc)
  warm.clear()
  const fresh=[]
  for(const loc of found){
   const id=loc.match(idPattern)?.[1]
   if(locks.has(id))warm.add(loc)
   else if(!records.has(loc))fresh.push(loc)
  }
  for(const loc of warm)changed.add(loc)
  for(const loc of fresh.sort().reverse())changed.add(loc)
  if(!watcher&&!stopped)try{
   watcher=watch(root,{recursive:true},(_,name)=>{
    if(!name)return
    const loc=resolve(root,String(name))
    if(valid(loc))changed.add(loc)
   })
   watcher.on('error',()=>{watcher?.close();watcher=null;nextScan=0;sweep=null})
  }catch{}
 }
 async function readIndex(){
  const {size,mtimeMs}=await stat(index)
  const version=size+'-'+mtimeMs
  if(version===lastIndex)return
  const f=await open(index,'r')
  try{
   const start=Math.max(0,size-4*1024*1024)
   const rows=(await part(f,start,size-start)).toString().split('\n')
   if(start)rows.shift()
   titles.clear()
   for(const row of rows){
    const v=parse(row)
    if(v?.id&&v.thread_name)titles.set(v.id,clean(v.thread_name,52))
   }
   lastIndex=version
  }finally{await f.close()}
 }
 async function probe(loc){
  let s=records.get(loc)||{}
  if(s.skip)return
  let file
  try{
   const size=(await stat(loc)).size
   if(size===s.size)return
   if(size===0){forget(loc);return}
   file=await open(loc,'r')
   if(!s.id||s.size>size){
    if(s.size>size)forget(loc)
    // A cold file only needs its size. Rehydrate on append, including
    // resumed sessions whose timestamps on disk still look old.
    if(size>16384&&await coldTail(file,size)){
     records.set(loc,{size});relevant.delete(loc);return
    }
    const small=size<=chunk?await part(file,0,size):null
    const m=await meta(file,size,loc,small)
    if(!m)return
    s=m
    if(!s.skip)await snapshot(file,s,size,small)
   }else await appended(file,s,size)
   s.size=size
   records.set(loc,s)
   if(s.task||s.finished)relevant.set(loc,s)
   else relevant.delete(loc)
  }catch(err){if(err.code==='ENOENT')forget(loc)}
  finally{await file?.close()}
 }
 async function refresh(){
  if(running||stopped)return
  running=true
  try{
   if(Date.now()>=nextScan){
    await discover().catch(()=>{ready=false;records.clear();relevant.clear();warm.clear();sweep=null;changed.clear()})
    nextScan=Date.now()+(ready?30000:3000)
   }
   await readIndex().catch(()=>{})
   // Poll open writers even between turns. Some Windows file systems emit a
   // notification only when the writer closes, including for a resumed chat.
   const now=Date.now()
   for(const loc of warm)changed.add(loc)
   for(const [loc,s] of relevant){
    if(now-(s.task?.last??s.finished)>maxQuiet)relevant.delete(loc)
    else if(s.task)changed.add(loc)
   }
   // Spread the missed-watch safety check over the same 20 ticks (4 if
   // there is no watcher) instead of blocking live logs behind one burst.
   if(records.size){
    if(!sweep?.ticks)sweep={keys:records.keys(),left:records.size,ticks:watcher?20:4}
    const budget=Math.floor(sweep.left/sweep.ticks--)
    sweep.left-=budget
    for(let i=0;i<budget;i++){
     const entry=sweep.keys.next()
     if(entry.done){sweep=null;break}
     changed.add(entry.value)
    }
   }
   const queue=Array.from(changed)
   changed.clear()
   for(let j=0;!stopped&&j<queue.length;j+=6)await Promise.all(queue.slice(j,j+6).map(probe))
  }finally{running=false}
 }
 function token(id){
  if(!tokens.has(id))tokens.set(id,randomUUID().slice(0,12))
  return tokens.get(id)
 }
 function state(now){
  const live=new Map(),done=new Map()
  for(const s of relevant.values()){
   if(s.task||!s.finished)continue
   if((done.get(s.id)?.finished??0)<s.finished)done.set(s.id,s)
  }
  for(const s of relevant.values()){
   if(!s.task||now-s.task.last>maxQuiet||done.get(s.id)?.finished>=s.task.last)continue
   if(!live.has(s.id)||s.task.last>live.get(s.id).task.last)live.set(s.id,s)
  }
  for(const [id,s] of live)if(s.parent&&s.task.turn&&live.get(s.parent)?.task.turn===s.task.turn)live.delete(id)
  return {live,done}
 }
 function recent(now=Date.now(),{live,done}=state(now)){
  const events=[]
  for(const [id,s] of done){
   if(live.has(id)||now-s.finished>=8000||s.finished>now)continue
   if(s.parent&&s.finishedTurn&&(live.get(s.parent)?.task.turn===s.finishedTurn||done.get(s.parent)?.finishedTurn===s.finishedTurn))continue
   events.push({key:token(id),result:s.result,time:s.finished})
  }
  return events.sort((a,b)=>b.time-a.time)
 }
 function list({live}=state(Date.now())){
  return [...live.values()].sort((a,b)=>a.task.start-b.task.start||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id)).map(s=>{
   const key=token(s.id),{start,stage,progress}=s.task
   const title=s.kind==='thread'?titles.get(s.id)||'Codex 对话':s.name||titles.get(s.id)||'子代理'
   return {key,kind:s.kind,title,stage,progress,start,parent:s.parent?token(s.parent):null}
  })
 }
 function read(){
  const now=Date.now(),current=state(now)
  return {tasks:list(current),recent:recent(now,current)}
 }
 const timer=setInterval(()=>refresh().catch(()=>{}),650)
 refresh().catch(()=>{})
 function locate(handle){
  const {live}=state(Date.now())
  for(const [id,s] of live)if(token(id)===handle){
   // A child agent has no independent desktop tab. Return to its parent.
   const target=s.parent||id
   return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(target)?target:null
  }
  return null
 }
 return {read,list,recent,locate,get ready(){return ready},close(){stopped=true;watcher?.close();clearInterval(timer)}}
}
