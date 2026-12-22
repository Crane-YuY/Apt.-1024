// Run with Node 24: node --test tests/hub-check.mjs
// Every file, including the Codex session root, lives in a new temporary home.
import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {randomUUID} from 'node:crypto'
import {mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync, utimesSync} from 'node:fs'
import {join} from 'node:path'
import {createHub} from '../desktop/source-hub.mjs'
import {seed,temporaryHome} from './fake-agents.mjs'

const sources=['codex','antigravity','dsh','workbuddy','zcode','claude']
const selected=s=>s.sources.filter(r=>r.enabled).map(r=>r.id)
const one=(s,source,kind='thread')=>s.tasks.find(t=>t.source===source&&t.kind===kind)
function sandbox(t) {
 const {path:home,remove}=temporaryHome()
 const codexHome=join(home,'.codex'),data=join(home,'data')
 mkdirSync(data)
 t.after(async()=>{
  // Let outstanding async directory handles drain after closing the monitor.
  await delay(90)
  remove()
 })
 return {home,codexHome,data}
}
function codex(home,id) {
 const turn_id=randomUUID()
 const iso=()=>new Date().toISOString()
 const d=iso().slice(0,10),root=join(home,'sessions',...d.split('-'))
 mkdirSync(root,{recursive:true})
 const file=join(root,'rollout-'+d+'T10-00-00-'+id+'.jsonl')
 const line=(type,payload)=>JSON.stringify({timestamp:iso(),type,payload})+'\n'
 const event=type=>line('event_msg',{turn_id,type})
 writeFileSync(join(home,'session_index.jsonl'),JSON.stringify({id,thread_name:'合成演示项目'})+'\n')
 const progress=line('event_msg',{turn_id,type:'agent_message',phase:'commentary',message:'正在整理合成资料'})
 writeFileSync(file,line('session_meta',{id,source:'cli',timestamp:iso()})+event('task_started')+progress+event('patch_apply_begin'))
 return ()=>appendFileSync(file,event('task_complete'))
}
async function until(hub,match,timeout=7200){
 const end=Date.now()+timeout
 do{
  const current=hub.snapshot()
  if(match(current))return current
  await delay(60)
 }while(Date.now()<end)
 const s=hub.snapshot()
 assert.fail('Timed out. Source counters: '+JSON.stringify(s.sources.map(r=>[r.id,r.enabled,r.ready,r.count]))+' ended: '+s.recent.length)
}
test('source hub on synthetic records only',async t=>{
 const options=sandbox(t),{home,data,codexHome}=options
 const fake=await seed(home)
 const stopCodex=codex(codexHome,fake.threadId)
 const config=join(data,'任务来源.json')
 let hub=createHub(options)
 try{
  await t.test('Codex is the only default, other local clients stay disabled',async()=>{
   assert(!existsSync(config))
   const first=await until(hub,s=>s.tasks.length===1)
   assert.deepEqual(selected(first),['codex'])
   assert(first.codexReady&&first.active)
   assert.equal(one(first,'codex').stage,'修改文件')
   for(const source of first.sources.slice(1)){
    assert.equal(source.ready,false)
    assert.equal(source.count,0)
   }
  })
  await t.test('titles and progress require explicit per-request opt-in',()=>{
   const check=(s,details)=>{
    const job=one(s,'codex')
    assert.equal(job.title,details?'合成演示项目':'Codex 对话')
    assert.equal(job.progress,details?'正在整理合成资料':'')
    assert.equal(job.stage,'修改文件')
   }
   check(hub.snapshot(),false)
   check(hub.snapshot('true'),false)
   check(hub.snapshot(true),true)
   check(hub.snapshot(),false)
   check(hub.configure(['codex'],true),true)
   check(hub.configure(['codex']),false)
  })
  await t.test('toggle selection, deduplicate, reject invalid values without partial updates',async()=>{
   const old=one(hub.snapshot(),'codex')
   hub.configure(['dsh','codex','claude','dsh'])
   const s=await until(hub,v=>v.tasks.length===4)
   assert.deepEqual(selected(s),['codex','dsh','claude'])
   assert.equal(one(s,'codex').key,old.key)
   const invalid=[null,'codex',['codex','missing'],['__proto__'],Array(9).fill('codex')]
   for(const bad of invalid)assert.throws(()=>hub.configure(bad))
   assert.deepEqual(selected(hub.snapshot()),selected(s))
   assert.deepEqual(JSON.parse(readFileSync(config,'utf8')),{enabled:selected(s)})
   const next=hub.configure(['claude'])
   assert.equal(next.codexReady,false)
   assert.equal(next.tasks.length,2)
   assert.equal(one(next,'claude').key,one(s,'claude').key)
   assert.equal(one(next,'claude','agent').parent,one(next,'claude').key)
  })
  await t.test('all six sources, seven workers, no identity or private data leakage',async()=>{
   hub.configure(sources)
   const s=await until(hub,x=>x.tasks.length===7)
   assert.deepEqual(selected(s),sources)
   assert.deepEqual(s.sources.map(r=>r.count),[1,1,1,1,1,2,0])
   assert.equal(s.tasks.filter(x=>x.kind==='agent').length,1)
   assert.equal(new Set(s.tasks.map(x=>x.key)).size,7)
   for(const id of sources){
    const row=one(s,id)
    assert(row.key.startsWith(id+'-'))
    assert.equal(row.sourceName,s.sources.find(v=>v.id===id).label)
    assert.equal(row.parent,null)
    assert.equal(row.key,one(hub.snapshot(),id).key)
   }
   const child=one(s,'claude','agent')
   assert.equal(child.parent,one(s,'claude').key)
   assert.equal(child.stage,'查看文件')
   assert.equal(one(s,'workbuddy').stage,'等待你确认')
   for(const hidden of [fake.threadId,fake.childId,'fixture-only-DO-NOT-DISPLAY'])assert(!JSON.stringify(s).includes(hidden))
   // The same raw thread ID is shared by five local clients. A state
   // transition on one client must not end any other task.
   await fake.end('dsh','cancel')
   const ended=await until(hub,v=>v.tasks.length===6&&v.recent.length===1)
   assert.equal(ended.recent[0].key,one(s,'dsh').key)
   assert.equal(ended.recent[0].result,'cancel')
   for(const item of ended.tasks)assert.equal(item.key,one(s,item.source,item.kind).key)
   assert.equal(hub.configure(sources.filter(id=>id!=='dsh')).recent.length,0)
  })
  await t.test('selection survives restart, terminal records retain namespaced identities',async()=>{
   hub.close()
   assert.equal(hub.snapshot().tasks.length,0)
   hub=createHub(options)
   const up=await until(hub,v=>v.tasks.length===6)
   assert.deepEqual(selected(up),sources.filter(id=>id!=='dsh'))
   assert.equal(up.recent.length,0)
   stopCodex()
   await fake.end('workbuddy','error')
   await fake.end()
   const down=await until(hub,v=>!v.active&&v.recent.length===6)
   assert.equal(down.source,'none')
   assert.equal(down.tasks.length,0)
   assert.deepEqual(new Set(down.recent.map(e=>e.key)),new Set(up.tasks.map(x=>x.key)))
   for(const r of down.recent)assert.equal(r.result,r.key===one(up,'workbuddy').key?'error':'done')
  })
  await t.test('zero enabled sources and in-flight unsubscription stay inactive', async()=>{
   hub.configure(sources)
   hub.configure([])
   await delay(160)
   assert.deepEqual(selected(hub.snapshot()),[])
   assert.deepEqual(hub.snapshot().recent,[])
   hub.close()
   hub=createHub(options)
   assert.deepEqual(selected(hub.snapshot()),[])
   assert(!hub.snapshot().ready&&!hub.snapshot().active)
  })
  await t.test('custom adapter rejects invalid or stale entries, isolates files, and can be disabled', async()=>{
   assert(!existsSync(join(data,'任务接入')))
   hub.configure(['custom'])
   const time=Date.now()
   const local=(filename,tasks)=>writeFileSync(join(data,'任务接入',filename),JSON.stringify({name:'QA',tasks}))
   const task={id:fake.threadId,status:'testing',updatedAt:time,title:'fixture-only-DO-NOT-DISPLAY'}
   local('alpha.json',[task,task,{...task,id:'child',parent:task.id},{...task,id:'old',updatedAt:time-100000}])
   local('beta.json',[task,{...task,id:'unknown',status:'unknown'}])
   local('ignored.js',[task])
   const up=await until(hub,v=>v.tasks.length===3)
   assert.equal(new Set(up.tasks.map(x=>x.key)).size,3)
   assert(up.tasks.every(x=>x.source==='custom'&&x.sourceName==='QA'&&x.stage==='运行测试'))
   assert(up.tasks.some(x=>x.key===one(up,'custom','agent').parent))
   assert(!JSON.stringify(up).includes(fake.threadId))
   assert(!JSON.stringify(up).includes('fixture-only-DO-NOT-DISPLAY'))
   const off=hub.configure([])
   assert.equal(off.tasks.length,0)
  })
  await t.test('invalid persisted settings fall back to Codex only',async()=>{
   hub.close()
   writeFileSync(config,JSON.stringify({enabled:['unknown']}))
   hub=createHub(options)
   assert.deepEqual(selected(hub.snapshot()),['codex'])
  })
 }finally{hub.close()}
})
test('only current anonymous handles can resolve to a local Codex thread',async t=>{
 const options=sandbox(t),id=randomUUID()
 const finish=codex(options.codexHome,id)
 const hub=createHub({...options,links:true})
 try{
  const s=await until(hub,data=>data.tasks.length===1)
  assert.equal(s.tasks[0].canOpen,true)
  assert.ok(!JSON.stringify(s).includes(id))
  assert.equal(hub.locate(s.tasks[0].key),id)
  assert.equal(hub.locate(id),null)
  finish()
  await until(hub,data=>!data.tasks.length)
  assert.equal(hub.locate(s.tasks[0].key),null)
 }finally{hub.close()}
})

test('cold Codex tails resume, long rows and delayed Windows timestamps stay visible',async t=>{
 const options=sandbox(t)
 const root=join(options.codexHome,'sessions')
 const locks=join(options.codexHome,'thread-writer-locks')
 mkdirSync(root,{recursive:true})
 mkdirSync(locks)
 const old=new Date(Date.now()-86400000)
 const row=(type,payload,date=new Date())=>JSON.stringify({timestamp:date.toISOString(),type,payload})+'\n'
 const header=id=>row('session_meta',{id,base_instructions:'x'.repeat(290000)},old)
 const cold=randomUUID(),live=randomUUID()
 const history=join(root,'rollout-'+cold+'.jsonl')
 const other=join(root,'rollout-'+live+'.jsonl')
 writeFileSync(join(locks,cold+'.lock'),'')
 writeFileSync(history,header(cold)+row('event_msg',{type:'task_complete'},old))
 writeFileSync(other,header(live)+row('event_msg',{type:'task_started'})+
  row('event_msg',{type:'agent_message',phase:'commentary',message:'x'.repeat(6400)}))
 utimesSync(other,old,old)
 const hub=createHub({...options,links:true})
 try{
  const up=await until(hub,s=>s.tasks.length===1)
  assert.equal(hub.locate(up.tasks[0].key),live)
  assert.equal(up.recent.length,0)
  appendFileSync(history,row('event_msg',{type:'task_started'})+
   row('event_msg',{type:'patch_apply_begin'}))
  utimesSync(history,old,old)
  const resumed=await until(hub,s=>s.tasks.length===2)
  const active=resumed.tasks.find(task=>hub.locate(task.key)===cold)
  assert.equal(active.stage,'修改文件')
  appendFileSync(history,row('event_msg',{type:'task_complete'}))
  const finished=await until(hub,s=>s.tasks.length===1&&s.recent.length===1)
  assert.equal(finished.recent[0].key,active.key)
  assert.equal(hub.locate(active.key),null)
 }finally{hub.close()}
})
