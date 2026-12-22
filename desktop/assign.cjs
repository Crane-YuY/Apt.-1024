'use strict'
// Shared by the main process, the apartment and the desk pets.
const order=Object.freeze([6,1,5,2,3,4,0,7])
const sourceLabels=Object.freeze({
 codex:'Codex',claude:'Claude Code',antigravity:'Antigravity',
 dsh:'DSH',workbuddy:'WorkBuddy',zcode:'ZCode',custom:'自定义'
})
const defaultBindings=Object.freeze({codex:6,claude:7})
const isUrgent=task=>task?.stage?.startsWith('等待你')||task?.stage==='遇到错误'

function assignSeats(tasks,previous=new Map(),bindings=defaultBindings,members=null){
 const seats=new Map(),free=new Set(order)
 function seat(key,i){
  if(!free.delete(i))return
  seats.set(key,i)
 }
 // The main process is authoritative even after switching between the two windows.
 if(members){
  for(const {key} of tasks)if(Object.hasOwn(members,key))seat(key,members[key])
  if(seats.size===Math.min(tasks.length,order.length))return seats
  seats.clear();for(const i of order)free.add(i)
 }
 // A pending approval can temporarily displace a running task. Don't reassign
 // the other workers when the stage of one task changes.
 const queue=tasks.slice().sort((a,b)=>Number(isUrgent(b))-Number(isUrgent(a))||
  Number(previous.has(b.key))-Number(previous.has(a.key))||a.start-b.start).slice(0,order.length)
 // Reserve each preferred resident for a single task, preferring its incumbent
 // and then a main thread. Multiple sources can share a preference.
 for(const i of order){
  const pool=queue.filter(t=>Object.hasOwn(bindings,t.source)&&bindings[t.source]===i)
  const first=pool.find(t=>previous.get(t.key)===i)||pool.find(t=>t.kind==='thread')||pool[0]
  if(first)seat(first.key,i)
 }
 for(const {key} of queue)if(!seats.has(key))seat(key,previous.get(key))
 for(const {key} of queue)if(!seats.has(key))seat(key,free.values().next().value)
 return seats
}
module.exports={assignSeats,order,isUrgent,sourceLabels,defaultBindings}
