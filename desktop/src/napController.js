import {Vector3} from 'three'
import {petPrefs} from './preferences.js'

// The visual state never edits the queue or the agent's real job.
const idle=Object.freeze({phase:'idle',lean:0,elapsed:0,clock:0})
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)}
export function napClock(random=Math.random){
 let active=null,due=0,previous=-1,now=0
 function finish(){
  previous=active?.id??previous;active=null
  due=now+155+145*random()
 }
 function react(how){
  if(active?.phase!=='sleep'||!['wake','nudge'].includes(how))return false
  active.from=active.frame.lean
  active.phase=how==='wake'?'wake':'squeeze'
  active.since=now
  return true
 }
 function step(time,eligible,enabled=true,preview=-1){
  now=time
  if(active&&!eligible.some(a=>a.id===active.id&&a.key===active.key))finish()
  if(!enabled&&active&&!active.demo)finish()
  if(!active){
   if(!eligible.length){due=0;return}
   if(!due)due=now+65+random()*65
   const demo=eligible.find(a=>a.id===preview)
   if(!demo&&(!enabled||now<due))return
   const rest=eligible.filter(a=>a.id!==previous)
   const pool=rest.length?rest:eligible
   const who=demo||pool[Math.floor(random()*pool.length)]
   active={...who,demo:!!demo,phase:'sleep',since:now,duration:demo?65:24+random()*18,frame:idle}
  }
  const a=active
  if(a.phase==='sleep'&&now-a.since>a.duration)react('wake')
  const stages={squeeze:[.62,'flat'],flat:[.55,'tears'],tears:[1.7,'rise'],rise:[.8],wake:[.9]}
  while(stages[a.phase]&&now-a.since>=stages[a.phase][0]){
   const [length,next]=stages[a.phase]
   if(!next){finish();return}
   a.phase=next;a.since+=length
  }
  const elapsed=now-a.since,phase=a.phase
  const lean=phase==='sleep'?smooth(elapsed):phase==='wake'?a.from*(1-smooth(elapsed/.82)):
   phase==='squeeze'?.05+(a.from-.05)*(1-smooth(elapsed/.23)):phase==='rise'?.05*(1-smooth(elapsed/.78)):.05
  a.frame={phase,elapsed,clock:now,lean}
 }
 return {step,react,get active(){return active},frame:id=>active?.id===id?active.frame:idle}
}
export const mayDoze=job=>job&&!job.stage?.startsWith('等待')&&!['遇到错误','需要确认','正在重试'].includes(job.stage)
export function napOverlay({pet=false,look,clock}){
 const panel=document.createElement('section')
 panel.id='napPanel';panel.hidden=true;panel.setAttribute('aria-label','工位打盹')
 panel.innerHTML=`<button id="napZoom" title="看看谁睡着了" aria-label="查看打盹成员"><i>z</i><i>Z</i><i>Z</i></button>
 <div id="napBtns"><button id="wakeUp" title="轻轻叫醒">叫醒</button><button id="hurryUp" title="鞭策一下">鞭策</button></div>
 <span id="napReply"></span>
 <svg id="napSnap" viewBox="0 0 120 90" fill="none" aria-hidden="true">
 <path d="M113 9Q86 1 63 18T39 44Q49 56 68 43T54 34L24 61" stroke="#6f402a" stroke-width="4" stroke-linecap="round"/>
 <path d="M113 8Q86 0 63 17T39 43Q49 55 68 42T54 33L24 60" stroke="#ffbf70" stroke-width="2" stroke-linecap="round"/>
 <path d="M22 59L16 42L13 57L1 52L11 67L4 78L19 73L30 85L28 69L43 65Z" fill="#ffde72" stroke="#a45220" stroke-width="2"/>
 </svg>`
 document.body.append(panel)
 const $=s=>panel.querySelector(s)
 const point=new Vector3()
 const act=how=>{
  if(clock.active&&clock.react(how))look(clock.active.id,true)
 }
 $('#wakeUp').onclick=()=>act('wake')
 $('#hurryUp').onclick=()=>act('nudge')
 $('#napZoom').onclick=()=>{if(clock.active)look(clock.active.id,false)}
 function draw(cam,u,focus){
  const a=clock.active
  if(!a||!u||a.id!==u.i){panel.hidden=true;return}
  const {phase,elapsed}=a.frame
  if(panel.dataset.phase!==phase){
   panel.dataset.phase=phase
   $('#napReply').textContent=({squeeze:'哎呀！',flat:'……',tears:'我醒了嘛…',rise:'开工！',wake:'嗯…醒啦！'})[phase]||''
  }
  const close=pet||focus===u.i
  panel.classList.toggle('near',close)
  const visibleButtons=close&&phase==='sleep'&&elapsed>.36
  $('#napBtns').hidden=!visibleButtons
  $('#napZoom').hidden=phase!=='sleep'
  if(pet){panel.hidden=false;return}
  u.head.getWorldPosition(point)
  point.y+=close?.54:.5
  point.project(cam)
  const x=(point.x+1)*innerWidth/2,y=(1-point.y)*innerHeight/2
  panel.hidden=point.z>1||point.z< -1||x<0||x>innerWidth||y<0||y>innerHeight
  if(panel.hidden)return
  const pad=close?Math.min(innerWidth/2,Math.max(152,Math.min(250,innerWidth*.09+110))):32
  const px=Math.max(pad,Math.min(innerWidth-pad,x)),py=Math.min(innerHeight-50,Math.max(70,y-5))
  panel.style.left=Math.round(px)+'px';panel.style.top=Math.round(py)+'px'
  // Keep controls still under the cursor while the letters follow the breathing motion.
  if(visibleButtons){
   const left=Math.round(Math.min(innerWidth-104,innerWidth/2+Math.max(48,Math.min(128,innerWidth*.09))))
   const top=Math.round(Math.max(93,Math.min(innerHeight-60,innerHeight*.24)))
   $('#napBtns').style.left=left-Math.round(px)+'px'
   $('#napBtns').style.bottom=Math.round(py)-top+'px'
  }
 }
 return {draw,hide(){panel.hidden=true},enabled:()=>petPrefs('deskNap',true)}
}
