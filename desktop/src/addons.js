import {banter} from './banter'
import {includeTaskText} from './tasks'
const $=id=>document.getElementById(id)
const put=(e,v)=>{if(e.textContent!==v)e.textContent=v}
const host=window.cabin
const label={codex:'Codex 会话事件',antigravity:'本地会话摘要',dsh:'本机会话事件',workbuddy:'工作会话与子代理',zcode:'会话与代理记录',claude:'项目会话和子代理',custom:'本地 JSON 文件'}
export function addons({people,avatar,select,dismiss,toast,chatter,getFocus,getActivity,onUpdate}){
 const sources=$('sourcePanel'),shelf=$('fanShelf')
 let busy=false,current=1
 const rows=new Map()
 function show(box){
  dismiss();box.hidden=false
 }
 function fill(data){
  const all=data.sources??[]
  if(!all.length)return
  const n=all.filter(a=>a.enabled).length
  put($('sourceTally'),'已选 '+n+' 项 · '+(n?'仅在本机读取':'联动已暂停'))
  put($('fromComfort'),'任务来源 · '+n)
  for(const a of all){
   if(!rows.has(a.id)){
    const btn=document.createElement('button')
    btn.className='sourceRow';btn.dataset.source=a.id
    btn.setAttribute('role','switch');btn.setAttribute('aria-label',a.label)
    btn.innerHTML='<i></i><span><strong></strong><small></small></span><b></b><em></em>'
    btn.querySelector('strong').textContent=a.label
    btn.onclick=()=>{
     const ids=getActivity().sources.filter(s=>s.id===a.id?!s.enabled:s.enabled).map(s=>s.id)
     save(ids)
    }
    $('sourceRows').append(btn);rows.set(a.id,btn)
   }
   const row=rows.get(a.id)
   row.setAttribute('aria-checked',String(a.enabled))
   row.dataset.ready=String(a.ready)
   put(row.querySelector('small'),(a.enabled&&a.note)||label[a.id])
   put(row.querySelector('b'),!a.enabled?'关闭':!a.ready?'等待中':a.count?a.count+' 个任务':'暂无任务')
  }
 }
 async function save(ids){
  if(busy)return
  busy=true;sources.setAttribute('aria-busy','true')
  try{
   const next=await host.setSources(ids,includeTaskText())
   if(!next)throw Error()
   onUpdate(next);fill(next)
  }catch{toast('未能保存任务来源，已保留原选择')}
  finally{busy=false;sources.removeAttribute('aria-busy')}
 }
 function openSources(){
  show(sources);fill(getActivity());$('sourceScroll').scrollTop=0
 }
 $('sourceButton').onclick=$('fromComfort').onclick=openSources
 $('onlyCodex').onclick=()=>save(['codex'])
 $('customFolder').onclick=async()=>{
  if(!await host.inbox().catch(()=>false))toast('未能打开本地任务目录')
 }
 $('backTasks').onclick=()=>{dismiss();$('tasksButton').click()}
 const avatars=people.map(u=>{
  const b=document.createElement('button')
  b.title=u.name;b.setAttribute('aria-label',u.name);b.append(avatar(u.i))
  b.onclick=()=>view(u.i);$('fanFaces').append(b)
  return b
 })
 function view(i){
  current=i
  avatars.forEach((b,j)=>b.setAttribute('aria-pressed',j===i))
  const lines=banter[i]
  put($('fanName'),people[i].name+' · '+lines.length+' 句')
  const list=$('fanLines')
  list.replaceChildren()
  for(const [n,text] of lines.entries()){
   const row=document.createElement('button'),num=document.createElement('span')
   num.textContent=String(n+1).padStart(2,'0')
   row.append(num,text)
   row.onclick=()=>{
    select(i);chatter.quote(people[i],text)
   }
   list.append(row)
  }
  list.scrollTop=0
 }
 $('openFan').onclick=()=>{
  show(shelf);const i=getFocus()
  view(i>=0?i:current)
 }
 $('backChat').onclick=()=>{dismiss();$('chatButton').click()}
 fill(getActivity())
 return fill
}
