import {sourceLabels} from './assign.js'
import {duration,weekCard,downloadCard} from './work-card.js'

const $=id=>document.getElementById(id)
const el=(tag,cls,text)=>{
 const node=document.createElement(tag)
 node.className=cls
 if(text!=null)node.textContent=text
 return node
}
const button=(id,label,onClick)=>{
 const b=el('button','wbAction',label);b.id=id;b.onclick=onClick
 return b
}
const pad=n=>String(n).padStart(2,'0')
const dateLabel=time=>{
 const d=new Date(time)
 return pad(d.getMonth()+1)+'/'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())
}
const outcome={done:'完成',error:'失败',cancel:'取消'}
const note=s=>el('p','wbNote',s)
const warning=s=>el('p','wbWarning',s)

function history(avatar,names,report){
 const block=el('div','wbHistory')
 block.append(note(report.recent.length?'最近 20 条结果，仅保存在本机。':'还没有完成记录。任务结束后，在这里查看结果。'))
 for(const {member,source,result,kind,time} of report.recent){
  const row=el('div','wbResult')
  const copy=el('div','')
  copy.append(el('strong','',names[member]||'未分配'),el('small','',sourceLabels[source]+' · '+(kind==='agent'?'子代理':'对话')))
  row.append(member===-1?el('div','wbEmpty','—'):avatar(member),copy,el('small','',dateLabel(time)),el('b','wbTag '+result,outcome[result]))
  block.append(row)
 }
 return block
}

function daily(avatar,names,period){
 const block=el('div','wbDaily')
 const grid=el('div','wbStats')
 for(const [label,value] of [
  ['完成',period.done],['失败',period.error],['取消',period.cancel],
  ['进行中',period.active],['工作时长',duration(period.activeMs)],['打盹',period.naps]
 ]){
  const box=el('div','')
  box.append(el('strong','',value),el('small','',label));grid.append(box)
 }
 block.append(grid)
 const ranks=period.residents.map((r,i)=>({...r,i})).filter(r=>r.activeMs||r.done||r.error||r.cancel||r.naps).sort((a,b)=>b.activeMs-a.activeMs)
 if(ranks.length){
  block.append(el('h3','','值班成员'))
  for(const {i,done,error,cancel,activeMs,lateMs,naps} of ranks){
   const row=el('div','wbDuty'),who=el('div',''),counts=el('small','',done+' 完成 · '+error+' 失败 · '+cancel+' 取消 · '+naps+' 打盹')
   who.append(avatar(i),el('strong','',names[i]),el('span','',duration(activeMs)))
   row.append(who,counts)
   if(lateMs)row.append(el('small','','夜班 '+duration(lateMs)))
   block.append(row)
  }
 }
 block.append(note('仅统计联动期间观察到的任务。工作时长按本机有任务的时间计算，同时运行不重复累加。成员按各自值班时间计算，演示任务不计入。'))
 return block
}

export function setupWorkTabs(people,avatar){
 const labels=$('taskSummary'),names=people.map(u=>u.name)
 const tabs=el('div','wbTabs'),pane=el('div','wbPane')
 pane.id='wbPane';pane.hidden=true
 tabs.setAttribute('role','group');tabs.setAttribute('aria-label','工作动态视图')
 labels.before(tabs);$('activityList').after(pane)
 let view='Live',past=false,generation=0
 const buttons={}
 for(const [id,label] of [['Live','实时'],['History','最近'],['Daily','日报'],['Weekly','周报'],['Binding','指派']]){
  const buttonView=button('wb'+id,label,()=>show(id))
  buttons[id]=buttonView;tabs.append(buttonView)
 }
 function show(id){
  view=id
  for(const k in buttons)buttons[k].setAttribute('aria-pressed',String(k===id))
  const live=view==='Live'
  labels.hidden=$('activityList').hidden=$('taskPrefs').hidden=!live
  pane.hidden=live
  pane.replaceChildren()
  pane.scrollTop=0
  past=false;generation++
  if(!live)refresh()
 }
 function bindingControls(report){
  const block=el('div','wbBinds')
  block.append(note('为每种工具指定优先住户。她忙时由其他人接替，等待确认或出错的任务优先。'))
  const message=el('span','wbNote','保存后自动生效')
  message.setAttribute('role','status')
  for(const [source,label] of Object.entries(sourceLabels)){
   const row=el('label','wbBind')
   const select=el('select','')
   select.setAttribute('aria-label',label+' 的优先住户')
   select.dataset.source=source
   select.add(new Option('自动安排','-1'))
   names.forEach((name,i)=>select.add(new Option(name,String(i))))
   select.value=String(report.bindings[source])
   select.onkeydown=e=>e.stopPropagation()
   const face=el('span','wbBindFace')
   function update(i){
    select.value=String(i)
    face.replaceChildren(i===-1?el('span','wbEmpty','—'):avatar(i))
   }
   update(report.bindings[source])
   select.onchange=async()=>{
    select.disabled=true
    try{
     const member=Number(select.value)
     const next=await window.cabin.work('bind',{source,member})
     if(!next)throw Error()
     report.bindings[source]=next.bindings[source]
     update(report.bindings[source])
     message.textContent=next.saveFailed?'本次生效，未能写入磁盘':'已保存'
    }catch{
     update(report.bindings[source])
     message.textContent='未能更新，请重试'
    }finally{select.disabled=false}
   }
   row.append(el('strong','',label),face,select)
   block.append(row)
  }
  const bar=el('div','wbFooter')
  bar.append(button('wbReset','恢复默认',()=>refresh('defaults')),message)
  block.append(bar)
  return block
 }
 function clearButton(){
  const bar=el('div','wbFooter')
  bar.append(button('wbClear','清空本机统计',()=>{
   bar.replaceChildren(warning('清空最近记录、日报和周报？不会更改角色指派。'),
    button('wbConfirm','确认清空',()=>refresh('clear')),
    button('wbCancel','保留',()=>bar.replaceWith(clearButton())))
   bar.scrollIntoView({block:'nearest'})
  }),el('small','','不保存对话内容'))
  return bar
 }
 async function refresh(action='report'){
  const token=++generation
  const current=view
  if(!pane.hasChildNodes())pane.append(note('正在读取本机记录…'))
  try{
   const report=await window.cabin.work(action)
   if(token!==generation)return
   if(!report)throw Error()
   const head=el('div','wbHeading')
   const title={Daily:'今日工作',History:'任务结果',Weekly:'赛博牛马周报',Binding:'优先住户'}
   head.append(el('h3','',title[current]))
   const content=document.createDocumentFragment()
   content.append(head)
   if(report.saveFailed)content.append(warning('无法写入本机记录，请检查数据目录是否可写。'))
   if(current!=='Binding')head.append(button('wbRefresh','刷新',()=>refresh()))
   if(current==='History')content.append(history(avatar,names,report))
   else if(current==='Daily')content.append(daily(avatar,names,report.daily))
   else if(current==='Binding')content.append(bindingControls(report))
   else if(current==='Weekly'){
    const period=past?report.past:report.weekly
    const change=button('wbPeriod',past?'看本周':'看上周',()=>{past=!past;refresh()})
    head.firstChild.after(change)
    const canvas=await weekCard(period,names)
    if(token!==generation)return
    const download=button('wbDownload','保存周报图片',async()=>{
     download.disabled=true
     try{await downloadCard(canvas,period)}
     catch{download.textContent='无法保存，请重试'}
     finally{download.disabled=false}
    })
    content.append(canvas,download,note('每周一开始新的一周。图片只包含日期、角色与汇总数据，不含对话和个人信息。'))
   }
   if(current==='History'||current==='Daily')content.append(clearButton())
   pane.replaceChildren(content)
   pane.scrollTop=0
  }catch{
   if(token===generation)pane.replaceChildren(warning('未能读取工作统计。'),button('wbReload','重试',()=>refresh()))
  }
 }
 show('Live')
 return {live:()=>show('Live')}
}
