import {readdir,open} from 'node:fs/promises'
import {join} from 'node:path'
const labels=new Map(Object.entries({
 running:'正在处理',thinking:'正在思考',editing:'修改文件',testing:'运行测试',
 command:'执行命令',reading:'查阅资料',approval:'等待你确认',input:'等待你输入',retry:'正在重试'
}))
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(v)
function stamp(t){return typeof t==='number'?t:Date.parse(t)}
async function readOne(file){
 const f=await open(file,'r')
 try{
  const st=await f.stat()
  if(!st.isFile()||st.size>65536)throw Error('size')
  const buf=Buffer.alloc(st.size)
  const {bytesRead}=await f.read(buf,0,buf.length,0)
  if(bytesRead!==st.size)throw Error('short read')
  return JSON.parse(buf.toString('utf8').replace(/^\uFEFF/,''))
 }finally{await f.close()}
}
// One atomic JSON snapshot per client, with explicit heartbeats. Read only
// known status fields, never load commands, scripts or external resources.
export function customReader(folder){
 let started=new Map()
 return async function scan(){
  const tasks=[],recent=[],next=new Map(),now=Date.now()
  let failures=0,count=0
  try{
   const entries=(await readdir(folder,{withFileTypes:true})).filter(f=>f.isFile()&&/^[A-Za-z0-9_-]{1,40}\.json$/i.test(f.name)).slice(0,32)
   for(const {name} of entries){
    try{
     const doc=await readOne(join(folder,name))
     if(!Array.isArray(doc?.tasks)||doc.tasks.length>64)throw Error('schema')
     count++
     const sourceName=typeof doc.name==='string'&&/^[\p{L}\d _.-]{1,18}$/u.test(doc.name)?doc.name.trim()||'自定义':'自定义'
     const seen=new Set()
     for(const t of doc.tasks){
      if(!token(t?.id)||seen.has(t.id)){failures++;continue}
      const id=name+'/'+t.id,time=stamp(t.updatedAt)
      if(!Number.isFinite(time)||time>now+3000){failures++;continue}
      if(now-time>90000)continue
      seen.add(t.id)
      if(['done','cancel','error'].includes(t.status)){
       if(now-time<8000)recent.push({id,time,result:t.status})
       continue
      }
      if(!labels.has(t.status)){failures++;continue}
      const parent=token(t.parent)&&t.parent!==t.id?name+'/'+t.parent:null
      const start=stamp(t.start)
      const item={id,sourceName,kind:parent||t.kind==='agent'?'agent':'thread',parent,stage:labels.get(t.status),
       start:start>0&&start<=time?start:started.get(id)||time}
      tasks.push(item);next.set(id,item.start)
     }
    }catch{failures++}
   }
  }catch{return {ready:false,note:'未找到任务接入目录',tasks,recent}}
  started=next
  return {ready:count>0,note:failures?'有记录格式不符':count?'':'等待 JSON 状态文件',tasks,recent}
 }
}
