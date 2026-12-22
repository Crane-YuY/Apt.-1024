import {Vector3} from 'three'
import {assignSeats,isUrgent,order} from './assign.js'
import {setupWorkTabs} from './work-tabs.js'

const $=id=>document.getElementById(id)
const put=(el,value)=>{if(el.textContent!==value)el.textContent=value}
const make=(tag,css='',text='')=>{
 const el=document.createElement(tag);el.className=css;el.textContent=text;return el
}
function setting(key,next){
 try{
  if(next==null)return localStorage.getItem('studio.'+key)==='true'
  localStorage.setItem('studio.'+key,String(next))
 }catch{}
 return false
}
// Fail closed on a new installation, unavailable storage or a malformed preference.
export function includeTaskText(){
 try{return localStorage.getItem('studio.covered')==='false'}catch{return false}
}
const demo=['查找索引','检索资料','运行测试','画流程图','梳理方案','检查界面','编写代码','核对文档']
const origins={terminal:'终端',files:'项目',editor:'编辑器',codex:'Codex',page:'本页'}
const dotPath='M6 6h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3ZM12 6V3M9 11v3m6-3v3'
const codePath='m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18'
const role=task=>task.kind==='agent'?'子代理':task.kind==='thread'?'对话':task.kind==='manual'?'演示':'输入'
const compact=(s,n)=>{const chars=Array.from(s);return chars.length>n?chars.slice(0,n).join('')+'…':s}

export function activityUI(people,avatar,select,dismiss){
 const panel=$('taskPanel'),btn=$('tasksButton'),list=$('activityList')
 let covered=!includeTaskText(),muted=setting('muted'),selected='',current=[],last='',status='',mode='',lastInput,lastSecond=0,info={}
 const workers=new Map(),point=new Vector3()
 const tabs=setupWorkTabs(people,avatar)
 let memory=new Map()
 let busy=new Set(),assigned=[],byKey=new Map(),measure=[]
 const nodes=people.map((u,i)=>{
  const b=make('button','taskBubble')
  b.hidden=true;b.dataset.member=String(i)
  b.innerHTML='<span class="bubbleType"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path/></svg><span></span></span><strong></strong>'
  b.onclick=()=>open(b.dataset.key)
  $('bubbles').append(b)
  return b
 })
 function prefs(){
  $('showBubbles').setAttribute('aria-pressed',String(!muted))
  $('hideText').setAttribute('aria-pressed',String(covered))
  $('bubbles').hidden=muted
 }
 prefs()
 $('showBubbles').onclick=()=>{muted=!muted;setting('muted',muted);prefs();last=''}
 $('hideText').onclick=()=>{covered=!covered;setting('covered',covered);prefs();last=''}
 btn.onclick=()=>panel.hidden?open(current.find(isUrgent)?.key||''):dismiss()
 function open(key){
  dismiss()
  selected=key;panel.hidden=false;btn.setAttribute('aria-expanded','true')
  tabs.live()
  paint()
  const el=list.querySelector('.highlight')
  list.scrollTop=el?Math.max(0,el.offsetTop-list.offsetTop-10):0
 }
 function title(task){
  if(covered||!task.title)return task.sourceName?task.sourceName+' '+role(task):role(task)
  return task.title
 }
 function times(){
  for(const el of list.querySelectorAll('time')){
   const sec=Math.floor(Math.max(0,Date.now()-Number(el.dataset.start))/1000)
   const minutes=Math.floor(sec/60)
   put(el,minutes+':'+String(sec%60).padStart(2,'0'))
  }
 }
 function paint(){
  const sub=current.filter(j=>j.kind==='agent').length
  const summary=$('taskSummary')
  const enabled=(info.sources||[]).filter(s=>s.enabled)
  let line=!enabled.length?'联动已暂停':enabled.length===1?enabled[0].label+' · '+(enabled[0].ready?'已连接本机记录':'等待本机记录'):'已选 '+enabled.length+' 个来源 · '+enabled.filter(s=>s.ready).length+' 个可读取'
  if(current.length){
   if(current[0].kind==='manual')line='全员工作演示'
   else if(current[0].kind==='input')line='输入联动 · 1 人工作'
   else line=(current.length-sub)+' 个对话 · '+sub+' 个子代理'
   if(mode==='idle')line+=' · 手动休息'
   else if(current.length>people.length)line+=' · '+(current.length-people.length)+' 个待分配'
   else if(mode==='work'&&current[0].kind!=='manual')line+=' · 全员工作'
  }
  put(summary,line)
  const scroll=list.scrollTop
  list.replaceChildren()
  if(current.length===0){
   list.append(make('strong','noTasks',mode==='idle'?'大家正在休息':'暂时没有工作'))
   list.append(make('p','taskHint',!enabled.length?'点「任务来源」勾选要联动的工具。':info.ready?'在已选工具里发起任务，住户就会去工作。每个对话或子代理分配一人。':'暂时没有可读取的本地记录。点「任务来源」查看各工具状态。'))
  }
  const attention=current.filter(isUrgent)
  const queued=mode==='idle'?[]:current.filter(a=>!workers.has(a.key))
  const deferred=queued.filter(a=>!isUrgent(a))
  const normal=current.filter(a=>!isUrgent(a)&&(mode==='idle'||workers.has(a.key)))
  function drawGroup(items,label,style){
   if(items.length&&label)list.append(make('h3','wbGroup '+style,label+' · '+items.length))
   items.forEach(drawTask)
  }
  drawGroup(attention,'需要你处理','alert')
  drawGroup(deferred,'待办白板','queue')
  drawGroup(normal,attention.length||deferred.length?(mode==='idle'?'休息中':'正在值班'):'','')
  function drawTask(task){
   const i=workers.get(task.key),who=people[i]
   const card=make('div','taskItem'+(selected===task.key?' highlight':''))
   if(isUrgent(task))card.classList.add('wbUrgent')
   if(mode!=='idle'&&!who)card.classList.add('wbQueued')
   const row=make('div','taskWho')
   const group=task.kind==='agent'
   const par=group?byKey.get(task.parent):null
   if(who){
    row.append(avatar(i),make('strong','',who.name))
   }else row.append(make('strong','',mode==='idle'?'休息中':'待分配'))
   row.append(make('span',group?'agentTag':'threadTag',role(task)))
   if(task.start){
    const time=make('time');time.dataset.start=String(task.start);row.append(time)
   }
   if(who){
    const go=make('button','trace','跟随')
    go.setAttribute('aria-label','跟随 '+who.name)
    go.onclick=()=>select(i);row.append(go)
   }
   const text=make('div','taskText')
   text.append(make('strong','',title(task)),make('span','',task.stage))
   card.append(row,text)
   if(task.sourceName)row.querySelector('.threadTag,.agentTag').title=task.sourceName+' · '+role(task)
   if(task.source==='codex'&&!covered)text.firstChild.prepend('Codex · ')
   if(par)card.append(make('div','parentLine','来自 '+(people[workers.get(par.key)]?.name||'主对话')+(covered?'':' · '+title(par))))
   if(!covered&&task.progress)card.append(make('p','taskProgress',task.progress))
   if(task.canOpen&&window.cabin.openTask){
    const jump=make('button','wbJump','打开原会话 ↗')
    jump.onclick=async()=>{
     jump.disabled=true
     try{
      if(!await window.cabin.openTask(task.key))throw Error()
     }catch{jump.textContent='未能打开，请在原工具查看'}
     finally{jump.disabled=false}
    }
    card.append(jump)
   }
   list.append(card)
  }
  times();list.scrollTop=scroll
 }
 function sync(data,input,manual){
  // A fresh immutable snapshot arrives on the IPC poll, not on each frame.
  const key=data===info&&last?last:JSON.stringify(data)
  info=data
  if(key===last&&input===lastInput&&manual===mode){
   if(!panel.hidden&&Date.now()-lastSecond>950){times();lastSecond=Date.now()}
   return
  }
  last=key;lastInput=input;mode=manual
  const tasks=data.tasks||[]
  current=tasks.slice()
  if(!current.length&&manual==='work')current=order.map(i=>({kind:'manual',key:'demo'+i,title:people[i].name,stage:demo[i]}))
  if(!current.length&&input&&manual==='auto'){
   const name=origins[data.active?data.source:'page']||'本页'
   current.push({kind:'input',key:'typing',title:name+'联动',stage:'编写代码'})
  }
  byKey=new Map(current.map(j=>[j.key,j]))
  memory=assignSeats(current,memory,data.bindings,data.members)
  workers.clear()
  if(manual!=='idle')for(const [k,i] of memory)workers.set(k,i)
  assigned=people.map(()=>null)
  for(const [k,i] of workers)assigned[i]=byKey.get(k)
  if(manual==='work')for(const i of order)assigned[i]??={kind:'manual',key:'extra'+i,title:people[i].name,stage:demo[i]}
  const onDuty=order.filter(i=>assigned[i])
  if(busy.size!==onDuty.length||onDuty.some(i=>!busy.has(i)))busy=new Set(onDuty)
  status=manual==='work'?'工作中':!busy.size?'休闲中':tasks.length?(new Set(tasks.map(t=>t.source)).size===1?(tasks[0].sourceName||'Codex')+' · ':'')+busy.size+' 人工作':current[0].title.replace('联动',' 联动中')
  put($('tasksCount'),String(current.length))
  btn.classList.toggle('hasTasks',!!current.length)
  const attention=tasks.filter(isUrgent)
  const failed=attention.filter(a=>a.stage==='遇到错误').length
  const pending=attention.length-failed
  const badge=[pending&&pending+' 待处理',failed&&failed+' 出错'].filter(Boolean).join(' · ')
  const mini=$('miniStatus')
  btn.title=badge|| (tasks.length?'工作动态 · '+tasks.length+' 个本机任务':'工作动态')
  btn.classList.toggle('needsAction',!!badge)
  btn.setAttribute('aria-label',badge?'查看工作动态，'+badge:'查看工作动态')
  if(mini){
   mini.title=badge||'打开工作动态'
   if(badge)mini.dataset.attention=attention.length+' 项待处理'
   else delete mini.dataset.attention
   mini.setAttribute('aria-label',btn.getAttribute('aria-label'))
  }
  nodes.forEach((b,i)=>{
   const t=assigned[i]
   b.hidden=!t||muted
   if(!t){delete b.dataset.key;b.title='';b.removeAttribute('aria-label');put(b.querySelector('.bubbleType span'),'');return}
   b.dataset.key=t.key;b.dataset.kind=t.kind;b.dataset.alert=t.stage?.startsWith('等待你')?'wait':t.stage==='遇到错误'?'error':''
   const kind=t.kind==='agent'
   b.querySelector('path').setAttribute('d',kind?dotPath:codePath)
   put(b.querySelector('.bubbleType span'),t.source&&t.source!=='codex'?compact(t.sourceName,12):compact(title(t),9))
   put(b.querySelector('strong'),t.stage)
   b.title=people[i].name+' · '+(t.source==='codex'?'Codex · ':'')+role(t)+' · '+title(t)+' · '+t.stage
   b.setAttribute('aria-label',b.title)
  })
  measure=[]
  if(!panel.hidden)paint()
 }
 window.addEventListener('resize',()=>{measure=[]})
 // Anchor in world space and move overlapping bubbles into separate rows.
 let areas=[]
 function draw(cam,focus){
  areas=[]
  if(muted||!busy.size)return
  const w=innerWidth,h=innerHeight,units=w/(cam.right-cam.left)
  if(document.body.classList.contains('compact')){
   for(const i of busy){
    const u=people[i],b=nodes[i]
    u.head.getWorldPosition(point)
    point.y+=.67
    point.project(cam)
    const x=Math.round((1+point.x)*w/2),y=Math.round((1-point.y)*h/2)
    b.hidden=u.dozing||focus>=0||x<8||x>w-8||y<40||y>h-48
    if(!b.hidden){b.style.left=x-6+'px';b.style.top=y-10+'px'}
   }
   return
  }
  const rects=[],compact=w<690||h<490
  const placed=areas,anchors=[]
  for(const i of busy){
   const person=people[i]
   person.head.getWorldPosition(point)
   point.y+=person.sleep>.4?.12:.50+Math.max(0,Math.min(.16,(units-70)*.0014))
   point.project(cam)
   const x=Math.round((1+point.x)*w/2),y=Math.round((1-point.y)*h/2)
   const b=nodes[i]
   b.hidden=person.dozing||x<0||x>w||y>h||y<0&&i!==focus
   if(!b.hidden){
    anchors.push({i,x,y,b})
    const r=Math.max(7,Math.min(units*.42,60))
    rects.push([x-r,y+2,x+r,y+r*1.84])
   }
  }
  for(const {i,b} of anchors)if(!measure[i])measure[i]=[b.offsetWidth,b.offsetHeight]
  const top=41,base=h-78
  for(const id of ['tools','follow']){
   const e=$(id)
   if(!e.hidden){const r=e.getBoundingClientRect();rects.push([r.left,r.top,r.right,r.bottom])}
  }
  anchors.sort((a,b)=>a.y-b.y)
  for(const {i,x,y,b} of anchors){
   const [bw,bh]=measure[i]
   const fitX=v=>Math.round(Math.max(6,Math.min(w-bw-6,v-bw/2)))
   const ox=fitX(x)
   const oy=Math.max(top,Math.min(base-bh,y-bh-(compact?5:10)))
   let left=ox,up=oy,best=1e8
   const penalty=(arr,l,u)=>arr.reduce((v,[x1,y1,x2,y2])=>v+Math.max(0,Math.min(l+bw+3,x2)-Math.max(l-3,x1))*Math.max(0,Math.min(u+bh+4,y2)-Math.max(u-4,y1)),0)
   for(const delta of [0,-1,1,-2,2,-3,3,-4]){
    const u=oy+delta*(bh+6)
    if(u<top||u+bh>base)continue
    for(const f of [0,-.34,.34,-.71,.71,-1,1,-1.4,1.4]){
     const l=fitX(x+bw*f)
     const distance=Math.hypot(l-ox,(u-oy)*1.28)+(delta>0?20:0)
     if(distance>=best)continue
     const cost=distance+penalty(placed,l,u)*8+penalty(rects,l,u)*.5
     if(cost<best){left=l;up=u;best=cost}
    }
    if(best<.1)break
   }
   placed.push([left,up,left+bw,up+bh])
   const edge=Math.min(bw-12,Math.max(12,x-left))
   const flip=up>=y
   const dy=y-up-(flip?0:bh),dx=x-left-edge
   b.style.left=left+'px';b.style.top=up+'px'
   b.style.setProperty('--point',edge+'px')
   b.classList.toggle('flip',flip)
   b.style.setProperty('--angle',Math.atan2(-dx,dy)+'rad')
   b.style.setProperty('--length',Math.min(Math.hypot(dx,dy),144)+'px')
  }
 }
 return {sync,draw,open,assignment:i=>assigned[i],seats:()=>[...workers].filter(([k])=>['agent','thread'].includes(byKey.get(k)?.kind)),stage:i=>assigned[i]?.stage,get areas(){return areas},get busy(){return busy},get status(){return status},has:i=>busy.has(i)&&!muted}
}
