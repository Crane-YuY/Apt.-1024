import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks} from 'node:module'
import {Object3D} from 'three'
import {stageAction,workZone,planMove,calendar,localWeather} from '../desktop/src/routine.js'
import {befriend,familiarity,personality,recall} from '../desktop/src/housemates.js'
import {commandStage} from '../desktop/tasks.mjs'

// Exercise the actual movement code without WebGL, a running Electron app or any user files.
const mock='data:text/javascript,'+encodeURIComponent(`
 export const names=Array.from({length:8},(_,i)=>'住户'+i)
 export function createResident(make){return make()}
`)
const hooks=registerHooks({
 resolve(specifier,context,next){
  if(specifier==='./cast'&&context.parentURL.endsWith('/life.js'))return {url:mock,shortCircuit:true}
  return next(specifier,context)
 }
})
const {createLife}=await import('../desktop/src/life.js')
hooks.deregister()
const fixture=()=>{
 const life=createLife(()=>({
  top:new Object3D(),body:new Object3D(),hip:new Object3D(),neck:new Object3D(),nap(){},pose(){}
 }))
 let clock=0
 const run=(seconds,assignments)=>{
  const active=new Set(assignments.flatMap((a,i)=>a?[i]:[]))
  const board={assignment:i=>assignments[i]}
  const nap={frame:()=>({phase:'idle'})}
  for(let i=0;i<seconds*30;i++){
   clock+=1/30
   life.tick(clock,1/30,active,-1,nap,board)
  }
 }
 return {run,people:life.people}
}

test('file inspection commands yield a generic action only, even with private filenames',()=>{
 for(const input of [
  'Get-Content -LiteralPath "private title.txt" | Select-Object -First 2',
  ['pwsh.exe','-Command','Set-Location docs; Select-String -Path README.md -Pattern private'],
  ['/bin/bash','-lc','cat ./private/sample.txt | head -n 1'],
  'git diff --stat','rg --files'
 ])assert.equal(commandStage(input),'读取文件')
 for(const input of ['echo Get-Content','cat a > b','ls; npm install',undefined])assert.equal(commandStage(input),'执行命令')
 assert.equal(commandStage('ls; npm test'),'运行测试')
})

test('stage actions change promptly while travel is debounced and task names are ignored',()=>{
 const s={}
 const next=(stage,t)=>planMove(s,{key:'1',title:'等待你确认',stage},t)
 assert.equal(next('修改文件',0),'desk')
 Object.assign(s,{zone:'desk',movedAt:0})
 assert.equal(next('整理计划',3),null)
 assert.equal(next('运行测试',4),null)
 assert.equal(s.workAction,'test')
 assert.equal(next('正在思考',6),null)
 assert.equal(next('正在思考',9),null)
 assert.equal(next('正在思考',11),'ideas')
 assert.equal(next('等待你确认',12),null)
 assert.equal(next('等待你确认',13),'wait')
 assert.equal(workZone(stageAction('读取文档')),'archive')
 assert.equal(stageAction('查阅资料'),'browse')
 assert.equal(stageAction('分派任务'),'team')
 assert.equal(stageAction('遇到错误'),'trouble')
})

test('full shifts use distinct places, issue a paddle, move between rooms and clear alerts',()=>{
 const {run,people}=fixture()
 const jobs=['读取文档','查阅资料','运行测试','生成图片','正在思考','检查改动','修改文件','整理资料']
  .map((stage,i)=>({stage,key:'t'+i}))
 run(18,jobs)
 for(const u of people)assert.equal(u.trip,null)
 assert.equal(people[1].here.type,'code')
 assert.equal(people[4].room,'思考室')
 assert.equal(people[7].room,'档案室')
 const distinct=()=>new Set(people.map(u=>u.to.points.at(-1).join(','))).size
 assert.equal(distinct(),8)
 jobs[6].stage='等待你确认'
 people[6].taskCue='wait'
 run(18,jobs)
 assert.equal(people[6].workAction,'wait')
 assert.equal(people[6].body.userData.attention.sign.name,'请确认')
 jobs[6].stage='执行命令'
 people[6].taskCue=''
 run(18,jobs)
 assert.equal(people[6].here.type,'code')
 assert.equal(people[6].body.userData.attention.sign.visible,false)
 assert.equal(distinct(),8)
 for(const j of jobs)j.stage='运行测试'
 run(20,jobs)
 assert.equal(distinct(),8)
 assert.equal(people.filter(p=>p.here.type==='code').length,6)
 run(8,[])
 assert.ok(people.every(p=>!p.working))
})

test('a change while walking keeps positions finite and a full demo keeps its desk seats',()=>{
 const {run,people}=fixture()
 for(let cycle=0;cycle<12;cycle++){
  const jobs=people.map((_,i)=>(i+cycle)%3?{stage:['修改文件','读取文档','正在思考'][cycle%3],key:cycle+'-'+i}:null)
  run(1.4,jobs)
  for(const u of people){
   assert(Number.isFinite(u.top.position.x+u.top.position.z+u.heading))
   assert(Math.abs(u.top.position.x)<11.8&&Math.abs(u.top.position.z)<6.8)
  }
 }
 run(21,people.map((_,i)=>({key:'m'+i,kind:'manual'})))
 assert(people.every(u=>!u.trip))
 for(const i of [6,1,5,2])assert.equal(people[i].here.type,'code')
})

test('overtime triggers a stretch and a coffee break without dropping the task',()=>{
 const {run,people}=fixture()
 const job=[{key:'long',stage:'执行命令'}]
 run(126,job)
 assert.equal(people[0].state,'工作间 · 伸懒腰')
 run(126,job)
 assert.equal(people[0].state,'工作间 · 喝口咖啡')
 assert.equal(people[0].shiftKey,'long')
 assert(people[0].working)
})

test('local calendar, simulated weather and bounded social memory use no job data',()=>{
 const when=(h,m)=>new Date(2026,9,24,h,m)
 assert.equal(calendar(when(8,30)).meal,'早餐')
 assert.equal(calendar(when(13,0)).nap,'午睡')
 assert.equal(calendar(when(23,10)).nap,'夜休')
 assert.equal(calendar(when(2,20)).late,true)
 assert.equal(calendar(when(10,10)).festival,'程序员节')
 assert.equal(calendar(new Date(2026,3,14)).birthday,1)
 const days=Array.from({length:100},(_,i)=>localWeather(new Date(2026,0,1,i)))
 assert.deepEqual([...new Set(days)].sort(),['rain','snow','sun','wind'])
 const saved=new Map()
 const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}})
 try{
  const a={...personality(0),i:0,name:'甲',stage:'private-stage'}
  const b={...personality(1),i:1,name:'乙'}
  for(let k=0;k<6;k++)recall(a,'记事'+k)
  befriend(a,b)
  const again=personality(0)
  assert.equal(familiarity(again,b),1)
  assert.equal(again.memories.length,4)
  assert(!Array.from(saved.values()).join('').includes('private-stage'))
 }finally{
  if(prior)Object.defineProperty(globalThis,'localStorage',prior)
  else delete globalThis.localStorage
 }
})
