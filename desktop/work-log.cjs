'use strict'
const fs=require('node:fs')
const {join}=require('node:path')
const {order,assignSeats,sourceLabels,defaultBindings}=require('./assign.cjs')

const pad=n=>String(n).padStart(2,'0')
const localDay=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
function offset(date,n){
 const d=new Date(date)
 d.setDate(d.getDate()+n)
 return localDay(d)
}
const validSource=s=>typeof s==='string'&&Object.hasOwn(sourceLabels,s)
const validMember=i=>Number.isInteger(i)&&i>=0&&i<order.length
const outcomes=['done','error','cancel']
const number=x=>Number.isSafeInteger(x)&&x>=0&&x<1e10?x:0
function row(o){
 return {done:number(o?.done),error:number(o?.error),cancel:number(o?.cancel),
  activeMs:number(o?.activeMs),lateMs:number(o?.lateMs),naps:number(o?.naps)}
}
function day(o){
 return {...row(o),residents:Array.from({length:order.length},(_,i)=>row(o?.residents?.[i]))}
}
function bindingsFor(o){
 const out={}
 for(const source of Object.keys(sourceLabels)){
  const id=o?.[source]??defaultBindings[source]
  out[source]=validMember(id)?id:-1
 }
 return out
}
function cleanResult(e){
 if(!e||!outcomes.includes(e.result)||!validSource(e.source)||!Number.isSafeInteger(e.time)||e.time<=0)return null
 return {source:e.source,time:e.time,result:e.result,member:validMember(e.member)?e.member:-1,kind:e.kind==='agent'?'agent':'thread'}
}
function daysInPeriod(days,start,end){
 const out=day()
 function add(dst,src){for(const field of Object.keys(row()))dst[field]+=src[field]}
 for(const [key,d] of Object.entries(days)){
  if(key<start||key>end)continue
  add(out,d)
  d.residents.forEach((r,i)=>add(out.residents[i],r))
 }
 return {...out,start,end}
}

// Only aggregate counters and 20 allowlisted outcomes are persisted. Keys,
// parent handles, custom tool names, titles and summaries stay out of the file.
module.exports=function createWorkLog({data,monitor,now=Date.now}){
 const file=join(data,'工作统计.json')
 let days={},recent=[],bindings=bindingsFor(),dirty=false,saveFailed=false
 let startup=now(),last=startup,lastSave=last
 let previous=new Map(),seats=new Map()
 const seen=new Map(),lastNap=new Map()
 function prune(t){
  const floor=offset(t,-13),ceiling=offset(t,0)
  for(const key of Object.keys(days))if(key<floor||key>ceiling){delete days[key];dirty=true}
 }
 try{
  const raw=JSON.parse(fs.readFileSync(file,'utf8'))
  if(raw?.version===1){
   bindings=bindingsFor(raw.bindings)
   if(Array.isArray(raw.recent))recent=raw.recent.map(cleanResult).filter(Boolean).slice(0,20)
   for(const [key,d] of Object.entries(raw.days||{})){
    if(/^\d{4}-\d{2}-\d{2}$/.test(key))days[key]=day(d)
   }
   prune(last)
  }
 }catch{}
 function save(){
  if(!dirty)return
  lastSave=now()
  try{
   fs.writeFileSync(file+'.new',JSON.stringify({version:1,bindings,days,recent}))
   fs.renameSync(file+'.new',file)
   dirty=saveFailed=false
  }catch{saveFailed=true}
 }
 const bucket=t=>days[offset(t,0)]??=day()
 // Avoid counting system sleep as work. Split local midnight and overtime
 // boundaries even if a heartbeat arrives a little late.
 function accrue(t){
  if(previous.size&&t>last&&t-last<=15000){
   let start=last
   while(start<t){
    const d=new Date(start),hour=d.getHours(),late=hour<6||hour>=22
    const boundary=d.setHours(hour<6?6:hour<22?22:24,0,0,0)
    const end=boundary>start?Math.min(t,boundary):t
    const delta=end-start,current=bucket(start)
    const increase=r=>{r.activeMs+=delta;if(late)r.lateMs+=delta}
    increase(current)
    for(const member of seats.values())increase(current.residents[member])
    dirty=true;start=end
   }
  }
  if(offset(t,0)!==offset(last,0))prune(t)
  last=t
 }
 function attach(snapshot){
  const t=now()
  accrue(t)
  for(const [k,expiry] of seen)if(expiry<=t)seen.delete(k)
  const tasks=(snapshot.tasks||[]).filter(a=>validSource(a.source)&&a.key)
  const current=new Map(tasks.map(a=>[a.key,{source:a.source,kind:a.kind,start:a.start}]))
  let finished=false
  const inFrame=new Set(),ordinal=new Map()
  for(const event of snapshot.recent||[]){
   const {key,time,result}=event
   if(!key||time<startup||time>t||t-time>=8000||!outcomes.includes(result))continue
   const id=key+'@'+time
   if(inFrame.has(id))continue
   inFrame.add(id)
   const task=previous.get(key)
   // If a reader provides a finish for a task shorter than one heartbeat,
   // the anonymous handle's prefix identifies the supported source only.
   const source=task?.source||String(key).split('-')[0]
   if((task&&task.start>time)||(current.get(key)?.start<=time))continue
   const entry=cleanResult({time,result,source,member:seats.get(key),kind:task?.kind})
   if(!entry)continue
   // Source toggles can issue a different handle for the same recent event.
   // Count simultaneous sibling completions individually in each snapshot.
   const fingerprint=source+'@'+time+'@'+result
   const position=(ordinal.get(fingerprint)||0)+1
   ordinal.set(fingerprint,position)
   const marker=fingerprint+'@'+position
   if(seen.has(marker))continue
   seen.set(marker,t+16000)
   const d=bucket(time)
   d[result]++
   if(entry.member!==-1)d.residents[entry.member][result]++
   recent.push(entry)
   finished=dirty=true
  }
  if(finished)recent.sort((a,b)=>b.time-a.time).splice(20)
  previous=current
  seats=assignSeats(tasks,seats,bindings)
  if(finished||t-lastSave>=30000)save()
  return {...snapshot,members:Object.fromEntries(seats),bindings:{...bindings}}
 }
 function heartbeat(){return attach(monitor.snapshot(false))}
 function report(){
  const t=now(),d=new Date(t),monday=-(d.getDay()+6)%7
  const today=localDay(d),start=offset(t,monday)
  const daily=daysInPeriod(days,today,today),weekly=daysInPeriod(days,start,today)
  const past=daysInPeriod(days,offset(t,monday-7),offset(t,monday-1))
  daily.active=weekly.active=previous.size
  past.active=0
  return {daily,weekly,past,recent:recent.map(e=>({...e})),bindings:{...bindings},saveFailed}
 }
 function request(action,arg){
  if(action==='nap'){
   const t=now()
   if(!validMember(arg)||![...seats.values()].includes(arg)||t-(lastNap.get(arg)??-Infinity)<10000)return false
   lastNap.set(arg,t)
   const d=bucket(t)
   d.naps++;d.residents[arg].naps++
   dirty=true;save()
   return true
  }
  if(action==='report'){heartbeat();return report()}
  if(action==='bind'){
   if(!validSource(arg?.source)||!(validMember(arg.member)||arg.member===-1))return null
   bindings[arg.source]=arg.member
  }else if(action==='defaults'){
   bindings=bindingsFor()
  }else if(action==='clear'){
   last=now();startup=last+1
   days={};recent=[];seen.clear();lastNap.clear()
  }else return null
  dirty=true;heartbeat();save()
  return report()
 }
 const timer=setInterval(heartbeat,1000)
 timer.unref()
 return {attach,request,close(){clearInterval(timer);accrue(now());save()}}
}
