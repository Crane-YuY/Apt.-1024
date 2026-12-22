import {patrol,petPrefs} from './preferences'
const $=id=>document.getElementById(id)
const host=window.cabin
const send=(command,v)=>host.pet(command,v)
const put=(node,key,text)=>{if(node[key]!==text)node[key]=text}
const routes=['still','walk','sit']
export function petControls({initial,names,onChange,cycle}){
 const wrap=document.createElement('section')
 wrap.id='petControls'
 wrap.innerHTML=`
  <div id="petBadges"></div>
  <button id="petExitThrough" title="关闭鼠标穿透，恢复桌宠互动" hidden>
   <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9"><path d="M3 2.5 5.5 16l4-4 4.5 5 2.5-2.5-4.5-5 5-2Z"/></svg>
   关闭穿透
  </button>
  <div id="petGuide" aria-hidden="true"></div>
  <button id="petNotice" hidden title="回公寓查看工作动态"></button>
  <section id="petOptions" aria-label="桌宠设置" hidden>
   <button id="petGroup">多人同屏 <span>最多 4 人</span></button>
   <div id="petRoutes">
    <button data-route="still">原地</button>
    <button data-route="walk">散步</button>
    <button data-route="sit">靠窗坐</button>
   </div>
   <p></p>
  </section>
  <div id="petActions"></div>`
 document.body.append(wrap)
 const buttons=$('petActions'),panel=$('petOptions'),group=$('petGroup'),notice=$('petNotice')
 const state={
  through:!!initial.through,auto:!!petPrefs('petAuto',true),group:!!petPrefs('petGroup',false),
  route:petPrefs('petRoute','still'),hover:false
 }
 if(!routes.includes(state.route))state.route='still'
 function btn(id,label,txt,act){
  const b=document.createElement('button')
  b.id=id;b.title=label;b.setAttribute('aria-label',label);b.innerHTML=txt;b.onclick=act
  buttons.append(b);return b
 }
 btn('petHome','回到公寓','<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none"><path d="M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9"/></svg>',()=>send('back'))
 btn('petPrev','上一位','‹',()=>cycle(-1))
 const follow=btn('petAuto','自动跟随工作成员','跟随',()=>setFollow(!state.auto))
 btn('petNext','下一位','›',()=>cycle(1))
 const pass=btn('petThrough','开启鼠标穿透，点头顶的「关闭穿透」恢复互动','穿透',()=>send('pass',true))
 const exitThrough=$('petExitThrough')
 exitThrough.onclick=()=>send('pass',false)
 // Forwarded mouse moves can reach the button before the next cursor poll.
 for(const control of [exitThrough,$('petHome')]){
  for(const type of ['mouseenter','mouseleave']){
   control.addEventListener(type,()=>{if(state.through)send('hot')})
  }
 }
 btn('petSmaller','缩小','−',()=>send('size',-1))
 btn('petBigger','放大','+',()=>send('size',1))
 const more=btn('petMore','多人同屏、散步与靠窗坐','•••',()=>options(panel.hidden))
 more.setAttribute('aria-controls','petOptions')
 function options(open){
  panel.hidden=!open;more.setAttribute('aria-expanded',String(open))
  send('hold',open)
 }
 function setFollow(v){
  state.auto=v;follow.setAttribute('aria-pressed',String(v))
  patrol('petAuto',v);onChange('auto')
 }
 function refresh(){
  const {route}=state
  document.body.dataset.route=route
  group.setAttribute('aria-pressed',String(state.group))
  for(const b of $('petRoutes').children)b.setAttribute('aria-pressed',String(route===b.dataset.route))
  panel.querySelector('p').textContent={
   still:'有伙伴开工会自动加入同屏。横拖转身，拖名字移动。',walk:'沿桌面底边散步。鼠标移近时停步，拖动后回到原地。',sit:'拖动名字，把虚线对准窗口上沿，松手坐下。'
  }[route]
 }
 group.onclick=()=>{
  state.group=!state.group
  patrol('petGroup',state.group);refresh();onChange('group')
 }
 function routeTo(route){
  state.route=route;patrol('petRoute',route);refresh();onChange('route')
 }
 for(const b of $('petRoutes').children)b.onclick=()=>{routeTo(b.dataset.route);options(false)}
 function passMode(v){
  options(false)
  state.through=v;document.body.classList.toggle('through',v)
  exitThrough.hidden=!v
  pass.setAttribute('aria-pressed',String(v))
 }
 host.onPet('through',passMode);host.onPet('cycle',cycle)
 host.onPet('over',v=>{state.hover=v;document.body.classList.toggle('petOver',v)})
 follow.setAttribute('aria-pressed',String(state.auto))
 refresh();passMode(state.through)
 notice.onclick=()=>send('workboard')
 function counts(tasks,assigned,visible){
  const waiting=tasks.filter(a=>a.stage?.startsWith('等待你')).length
  const errors=tasks.filter(a=>a.stage==='遇到错误').length
  const extra=tasks.length-assigned
  const hidden=Math.max(0,assigned-visible)
  const parts=[waiting&&waiting+' 待处理',errors&&errors+' 报错',extra&&extra+' 待分配']
  if(!parts.some(Boolean)&&state.group&&hidden)parts.push('另有 '+hidden+' 人工作')
  put(notice,'textContent',parts.filter(Boolean).join(' · '))
  notice.hidden=!notice.textContent
  notice.classList.toggle('urgent',!!(waiting||errors))
 }
 const badges=[]
 function badge(i){
  const b=badges[i]=document.createElement('div')
  b.className='petBadge';b.dataset.member=String(i)
  b.innerHTML='<i></i><strong></strong><span></span>'
  b.children[1].textContent=names[i]
  return b
 }
 function layout(ids,lead){
  const bar=$('petBadges')
  for(const b of badges)if(b)b.removeAttribute('id')
  for(const i of ids){
   const b=badges[i]||badge(i)
   if(i===lead)b.id='petInfo'
   b.classList.toggle('activePet',ids.length>1&&i===lead)
   b.style.left=(ids.indexOf(i)+.5)/ids.length*100+'%'
  }
  bar.replaceChildren(...ids.map(i=>badges[i]))
  document.body.classList.toggle('petGroup',ids.length>1)
  document.body.style.setProperty('--lane',(100/ids.length)+'vw')
 }
 function status(i,job,text,phrase){
  const b=badges[i]
  b.classList.toggle('working',!!job)
  b.classList.toggle('saying',phrase)
  b.classList.toggle('urgent',!!job?.urgent)
  put(b,'title',(job?.sourceName?job.sourceName+' · '+job.stage+' · ':'')+'拖动名字移动桌宠')
  put(b.lastChild,'textContent',text)
 }
 window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
   if(e.repeat)return
   if(state.through)send('pass',false)
   else if(panel.hidden)send('back')
   else options(false)
  }
  if(e.key==='ArrowRight')cycle(1)
  if(e.key==='ArrowLeft')cycle(-1)
 })
 return {state,routeTo,layout,status,counts,setFollow,options,bar:$('petBadges'),guide:$('petGuide')}
}
