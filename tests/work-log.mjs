import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import createLog from '../desktop/work-log.cjs'
import {assignSeats,isUrgent} from '../desktop/src/assign.js'

const entry=(key,source,start=1)=>({key,source,start,kind:'thread',stage:'正在处理'})

test('绑定来源优先，主窗与桌宠共用同一张座位表，超员时优先分配提醒',()=>{
 const tasks=[
  entry('first','dsh'),entry('second','codex'),entry('third','claude'),
  ...Array.from({length:5},(_,i)=>entry('thread-'+i,'codex'))
 ]
 const first=assignSeats(tasks)
 assert.equal(first.get('second'),6)
 assert.equal(first.get('third'),7)
 assert.equal(new Set(first.values()).size,8)
 const last=entry('new','claude',2)
 tasks.push(last)
 assert(!assignSeats(tasks,first).has(last.key))
 last.stage='等待你确认'
 assert(isUrgent(last))
 const seats=assignSeats(tasks,first)
 assert(seats.has(last.key))
 assert.equal(seats.get('first'),first.get('first'))
 assert.deepEqual(assignSeats(tasks,new Map(),undefined,Object.fromEntries(seats)),seats)
 const reassigned=assignSeats(tasks,seats,{codex:1,claude:1})
 assert.equal(new Set(reassigned.values()).size,8)
 assert.equal(reassigned.size,8)
 assert.equal(assignSeats([entry('a','custom')],new Map(),{custom:4}).get('a'),4)
})

function harness(t){
 const data=mkdtempSync(join(tmpdir(),'apt-log-test-'))
 const state={tasks:[],recent:[],time:new Date(2026,2,8,23,59,58).getTime()}
 const monitor={snapshot(includeText){assert.equal(includeText,false);return {tasks:state.tasks,recent:state.recent}}}
 const create=()=>createLog({data,monitor,now:()=>state.time})
 let log=create()
 t.after(()=>{log.close();rmSync(data,{recursive:true,force:true})})
 return {state,refresh:()=>log.attach(monitor.snapshot(false)),request:(...args)=>log.request(...args),
  report:()=>log.request('report'),restart:()=>{log.close();log=create()},
  read:()=>readFileSync(join(data,'工作统计.json'),'utf8')}
}

test('匿名日报不保存任务、来源自定义名或标题。仅统计真实任务，重复完成事件只算一次',t=>{
 const ctx=harness(t),{state,request,refresh,report}=ctx
 const key='custom-sensitive-key'
 state.tasks=[{...entry(key,'custom',state.time),title:'private-title',progress:'private-progress',sourceName:'sensitive-name'}]
 const initial=refresh()
 assert.equal(initial.members[key],6)
 assert.equal(request('nap',3),false)
 assert.equal(request('nap',6),true)
 assert.equal(request('nap',6),false)
 state.time+=1200
 state.tasks=[]
 state.recent=[{key,result:'done',time:state.time}]
 refresh();refresh()
 const a=report()
 assert.equal(a.daily.activeMs,1200)
 assert.equal(a.daily.lateMs,1200)
 assert.equal(a.daily.done,1)
 assert.equal(a.daily.naps,1)
 assert.equal(a.daily.residents[6].done,1)
 assert.equal(a.recent.length,1)
 assert.doesNotMatch(ctx.read(),/sensitive|private/)
 assert.doesNotMatch(JSON.stringify(a),/sensitive|private/)
 state.time+=1
 ctx.restart()
 assert.equal(report().daily.done,1)
 assert.equal(request('bind',{source:'codex',member:1}).bindings.codex,1)
 assert.equal(request('bind',{source:'claude',member:9}),null)
 assert.equal(request('bind',{source:'other',member:1}),null)
 ctx.restart()
 assert.equal(report().bindings.codex,1)
 const empty=request('clear')
 assert.equal(empty.recent.length,0)
 assert.equal(empty.daily.done,0)
 assert.equal(empty.bindings.codex,1)
 assert.equal(request('defaults').bindings.codex,6)
})

test('周一零点跨周分割、并发时间去重，电脑休眠期间不计时',t=>{
 const {state,refresh,report}=harness(t)
 state.tasks=[entry('a','codex',state.time),entry('b','claude',state.time)]
 refresh()
 state.time+=3300
 const r=report()
 assert.equal(r.daily.activeMs,1300)
 assert.equal(r.daily.active,2)
 assert.equal(r.weekly.start,'2026-03-09')
 assert.equal(r.past.end,'2026-03-08')
 assert.equal(r.past.activeMs,2000)
 assert.equal(r.weekly.activeMs,1300)
 assert.equal(r.weekly.residents[6].activeMs,1300)
 assert.equal(r.weekly.residents[7].lateMs,1300)
 state.time+=61000
 assert.equal(report().weekly.activeMs,1300)
})

test('保留最近 20 条结果，未看到明确结束时不猜成功或失败',t=>{
 const {state,refresh,report}=harness(t)
 state.tasks=[entry('missing','codex')]
 refresh();state.tasks=[];refresh()
 assert.equal(report().recent.length,0)
 for(let i=0;i<22;i++){
  state.time+=100
  state.recent=[{key:'codex-short'+i,time:state.time,result:i<20?'done':i===20?'cancel':'error'}]
  refresh()
 }
 const {recent,weekly,past}=report()
 assert.equal(recent.length,20)
 assert.equal(recent[0].result,'error')
 assert.equal(weekly.done+past.done,20)
 assert.equal(weekly.cancel,1)
 assert.equal(weekly.error,1)
 state.time+=15*86400000
 assert.equal(report().past.done,0)
})
