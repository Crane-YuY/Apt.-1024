// Synthetic fixtures only. Each user of seed() must supply a fresh QA home.
// Use the same raw thread ID across products on purpose to detect collisions.
import {DatabaseSync} from 'node:sqlite'
import {zstdCompressSync} from 'node:zlib'
import {randomUUID} from 'node:crypto'
import {homedir,tmpdir} from 'node:os'
import {appendFileSync,mkdirSync,mkdtempSync,rmSync,realpathSync,existsSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname,basename} from 'node:path'

export function temporaryHome(){
 const root=realpathSync(tmpdir())
 const path=mkdtempSync(join(root,'ai-apartment-'))
 function remove(){
  const target=realpathSync(path)
  if(target!==path || dirname(target)!==root || !/^ai-apartment-[a-zA-Z0-9_-]{6}$/.test(basename(target))){
   throw Error('Unexpected temporary home')
  }
  rmSync(target,{recursive:true,maxRetries:3,retryDelay:90})
 }
 return {path,remove}
}

const names=['antigravity','dsh','workbuddy','zcode','claude']
const marker='fixture-only-DO-NOT-DISPLAY'
const line=item=>JSON.stringify(item)+'\n'
const iso=time=>new Date(time).toISOString()
const agStamp=time=>iso(time).replace('T',' ').replace('Z','0000+00:00')
function sqlite(path,fn){
 const db=new DatabaseSync(path,{timeout:300})
 try{ fn(db) }finally{ db.close() }
}

export async function seed(home) {
 if(!home)throw Error('Pass a disposable QA home')
 mkdirSync(home,{recursive:true})
 const root=realpathSync(resolve(home))
 if(root===realpathSync(homedir())||dirname(root)===root)throw Error('Refusing to seed an actual user home or filesystem root')
 const dirs=['.gemini','.dsh','.workbuddy','.zcode','.claude'].map(d=>join(root,d))
 if(dirs.some(d=>existsSync(d)))throw Error('Expected new, empty agent folders in QA home')
 for(const dir of dirs)mkdirSync(dir)
 const threadId=randomUUID(),childId=randomUUID()
 const started=Date.now()-6500
 const ag=join(root,'.gemini','antigravity','conversation_summaries.db')
 const dsh=join(root,'.dsh','sessions','fixture','session-'+threadId,'session.v4.jsonl.zstd')
 const buddy=join(root,'.workbuddy','workbuddy.db')
 const zcode=join(root,'.zcode','cli','db','db.sqlite')
 const claude=join(root,'.claude','projects','fixture',threadId+'.jsonl')
 const agent=join(dirname(claude),threadId,'subagents','agent-'+childId.replaceAll('-','').slice(0,15)+'.jsonl')
 for(const file of [ag,dsh,zcode,claude,agent])mkdirSync(dirname(file),{recursive:true})
 sqlite(ag,db=>{
  db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,status TEXT,last_modified_time DATETIME,last_user_input_time DATETIME,killed INTEGER,nesting_depth INTEGER,parent_conversation_id TEXT,title TEXT)')
  db.prepare('INSERT INTO conversation_summaries VALUES(?,?,?,?,?,?,?,?)').run(threadId,'CASCADE_RUN_STATUS_RUNNING',agStamp(started),agStamp(started),0,0,null,marker)
 })
 const frame=(type,data={},extra={})=>zstdCompressSync(line({type,data,time:started+550,...extra}))
 writeFileSync(dsh,Buffer.concat([
  frame('session',{}, {id:'session-'+threadId,version:4,delegationDepth:0}),
  frame('session/end-seed'),
  frame('turn/start',{turn:1}),
  frame('tool/call',{turn:1,name:'web_fetch',arguments:marker})
 ]))
 sqlite(buddy,db=>{
  db.exec('CREATE TABLE sessions(id TEXT PRIMARY KEY,status TEXT,updated_at INTEGER,last_activity_at INTEGER,deleted_at INTEGER,title TEXT)')
  db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(threadId,'waiting_for_approval',started+1250,started+1250,null,marker)
 })
 sqlite(zcode,db=>{
  db.exec(`
   CREATE TABLE session(id TEXT PRIMARY KEY,parent_id TEXT,task_type TEXT,last_outcome TEXT,time_updated INTEGER,time_archived INTEGER,time_deleted INTEGER,title TEXT);
   CREATE TABLE turn_usage(session_id TEXT,status TEXT,started_at INTEGER,completed_at INTEGER);
   CREATE TABLE message(id TEXT PRIMARY KEY,session_id TEXT,sequence INTEGER,time_created INTEGER,time_updated INTEGER,data TEXT);
   CREATE TABLE part(id TEXT PRIMARY KEY,session_id TEXT,message_id TEXT,sequence INTEGER,time_created INTEGER,time_updated INTEGER,data TEXT);
  `)
  db.prepare('INSERT INTO session VALUES(?,?,?,?,?,?,?,?)').run(threadId,null,'interactive',null,started+1800,null,null,marker)
  db.prepare('INSERT INTO turn_usage VALUES(?,?,?,?)').run(threadId,'running',started+1800,null)
 })
 const msg=(type,message,at)=>line({type,message,timestamp:iso(at)})
 for(const [f,name,time] of [[claude,'Agent',started+2250],[agent,'Read',started+2350]]){
  writeFileSync(f,msg('user',{role:'user',content:marker},time)+msg('assistant',{role:'assistant',stop_reason:'tool_use',content:[{type:'tool_use',name,input:marker}]},time+10))
 }

 const ended=new Set()
 async function end(source='all',result='done'){
  if(!['done','cancel','error'].includes(result))throw Error('Invalid result')
  const status={done:'completed',cancel:'cancelled',error:'error'}[result]
  const now=Date.now()
  for(const id of (source==='all'?names:[source])){
   if(!names.includes(id))throw Error('Invalid fixture source')
   if(ended.has(id))continue
   if(id==='antigravity')sqlite(ag,db=>{
    const phase={done:'IDLE',cancel:'CANCELED',error:'FAILED'}[result]
    db.prepare('UPDATE conversation_summaries SET status=?,last_modified_time=?').run('CASCADE_RUN_STATUS_'+phase,agStamp(now))
   })
   if(id==='workbuddy')sqlite(buddy,db=>{
    db.prepare('UPDATE sessions SET status=?,updated_at=?,last_activity_at=?').run(status,now,now)
   })
   if(id==='zcode')sqlite(zcode,db=>{
    db.prepare('UPDATE turn_usage SET status=?,completed_at=?').run(status,now)
    db.prepare('UPDATE session SET time_updated=?').run(now)
   })
   if(id==='dsh')appendFileSync(dsh,frame('turn/end',{turn:1,reason:{kind:result==='cancel'?'aborted':status}},{time:now}))
   if(id==='claude'){
    const record=result==='cancel'
     ?msg('user',{role:'user',content:[{type:'text',text:'[Request interrupted by user]'}]},now)
     :msg('assistant',{role:'assistant',content:[],stop_reason:result==='error'?'error':'end_turn'},now)
    appendFileSync(agent,record)
    appendFileSync(claude,record)
   }
   ended.add(id)
  }
 }
 return {threadId,childId,end}
}
