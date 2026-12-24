import {banter} from './banter'
import {configureStudio} from './settings'
import {furnishing} from './furnish'
import {petPrefs} from './preferences'
import {napClock,napOverlay,mayDoze} from './napController'
import {addons} from './addons'
import {signals} from './signals'
import {comfort} from './comfort'
import {ambience} from './ambience'
import {petScene} from './pet'
import {trackEyes} from './attention.js'
import {desktop,compact} from './desktop'
import {texturesReady} from './textures.js'
import * as T from 'three'
import {studio,batch} from './render'
import {frameDelay} from './budget'
import {releaseTemplates} from './kit'
import {createHouse} from './house'
import {createLife} from './life'
import {names,loaded} from './cast'
import {activityUI,includeTaskText} from './tasks'
import {leisure} from './leisure'
const $=id=>document.getElementById(id)
const icons={
 moon:'M20.7 13.4A8.8 8.8 0 0 1 10.6 3.3a8.8 8.8 0 1 0 10.1 10.1Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
 tag:'M3 11l9.4 9.4a2 2 0 0 0 2.8 0l5.2-5.2a2 2 0 0 0 0-2.8L11 3H5a2 2 0 0 0-2 2ZM8 6.8a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 1 1 0-2.4Z',
 help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9.5 9a2.6 2.6 0 1 1 4.2 2.2c-.8.7-1.7 1-1.7 2.3m0 3v.1',
 expand:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5',
 shrink:'M8 4v5H3m18 0h-5V4m0 16v-5h5M3 15h5v5',
 up:'M5 15l7-7 7 7',close:'M6 6l12 12M18 6 6 18',next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',
 plus:'M12 5v14M5 12h14',minus:'M5 12h14',home:'M3 9V6q0-3 3-3h3m6 0h3q3 0 3 3v3m0 6v3q0 3-3 3h-3m-6 0H6q-3 0-3-3v-3M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 sync:'M21 10a9 9 0 0 0-16-3l-2 3m0-6v6h6m-6 4a9 9 0 0 0 16 3l2-3m0 6v-6h-6',
 laptop:'M4.5 16V6a1.5 1.5 0 0 1 1.5-1.5h12A1.5 1.5 0 0 1 19.5 6v10M2 16h20l-1.5 3H3.5zM9 9l-2 2 2 2m6-4 2 2-2 2',
 coffee:'M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 10h2a3 3 0 0 1 0 6h-2M6 3v2m4-2v2m4-2v2'
}
function icon(el,key){el.innerHTML='<svg viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="'+icons[key]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(e=>icon(e,e.dataset.icon))
const modeButtons=[...document.querySelectorAll('[data-mode]')]
let mode='auto',bridge=false,activity={},typingUntil=0,toastTimer
let suspended=false,pollTimer,polling=false
function toast(text){
 $('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>$('toast').hidden=true,3400)
}
function setMode(m,notify=true){
 mode=m
 modeButtons.forEach(b=>b.setAttribute('aria-pressed',String(m===b.dataset.mode)))
 if(notify&&m==='auto')toast(bridge?'已开启本机活动联动':'暂无活动来源，可在工作动态里选择')
}
modeButtons.forEach(b=>b.onclick=()=>setMode(b.dataset.mode))
setMode('auto',false)
let petAway=false,refreshAddons
function setActivity(next){
 if(!next||(next.version||0)<(activity.version||0))return
 activity=next;bridge=!!next.ready
 if(next.tasks?.length)typingUntil=0
 refreshAddons?.(next)
}
async function poll(){
 clearTimeout(pollTimer)
 if(polling||suspended||petAway)return
 polling=true
 try{
  setActivity(await window.cabin.tasks(includeTaskText()))
 }catch{bridge=false}
 finally{
  const selected=activity.sources?.filter(a=>a.enabled).map(a=>a.label)||[]
  const label=selected.length?'已选来源 · '+selected.join('、'):'没有选中的任务来源。'
  if($('connection').textContent!==label)$('connection').textContent=label
  if($('autoText').textContent!=='自动联动')$('autoText').textContent='自动联动'
  polling=false
  if(!suspended&&!petAway)pollTimer=setTimeout(poll,800)
 }
}
if(location.hash!=='#pet')poll()
function avatar(i){
 const el=document.createElement('span')
 el.className='avatar'
 el.style.backgroundImage='url("./avatars/'+i+'.png")'
 return el
}
if(location.hash!=='#pet')for(let i of [7,5,6])$('stack').append(avatar(i))
const clamp=T.MathUtils.clamp, mix=T.MathUtils.lerp
const vw=()=>innerWidth,vh=()=>innerHeight,ratio=()=>vw()/vh()
const view=$('view')
function start(){
 const {room,actors,cam,resize,render,lighting,invalidate,suspend}=studio(view)
 const env=new T.Group();room.add(env)
 const house=createHouse(env,actors)
 const decor=furnishing(env,()=>{dirty=true;invalidate()})
 batch(env);releaseTemplates()
 const life=createLife(actors),people=life.people
 const defaults=()=>{
  if(compact()){
   const aspect=vw()/Math.max(140,vh()-78)
   const portrait=aspect<.9
   return {az:portrait?-Math.PI/2+.015:-.024,pitch:portrait?1.21:1.015,x:0,y:.82,z:0,w:portrait?Math.max(17.3,aspect*27.7):Math.max(27.15,aspect*16.65)}
  }
  return ratio()<.8?({az:-Math.PI/2+.03,pitch:1.22,x:0,y:.48,z:.02,w:Math.max(17.62,ratio()*32.8)}):({az:-.085,pitch:.942,x:0,y:.59,z:0,w:Math.max(28.9,ratio()*19.85)})
 }
 const followWidth=()=>compact()?Math.max(2.55,2.37*vw()/(vh()-74)):Math.max(3.05,3.38*ratio())
 let pose=defaults(),goal={...pose},dirty=true,focus=-1,hover=-1,isNight=false,labelsOn=false,autoFit=true
 const position=new T.Vector3(),center=new T.Vector3()
 const dots=[],rows=[]
 const board=activityUI(people,avatar,select,dismiss)
 window.cabin.onPet('workboard',()=>{if($('taskPanel').hidden)$('tasksButton').click();$('wbLive')?.click()})
 window.cabin.onPet('notice',toast)
 const chatter=leisure(people,avatar,select,dismiss,board)
 trackEyes(view,cam,people,()=>focus)
 const hud=desktop({people,board,select,reset,dismiss,avatar,getFocus:()=>focus})
 const fx=ambience({room,actors,people,cam,lighting})
 const prefs=comfort({fx,people,board,chatter,avatar,select,watchStory,getFocus:()=>focus,dismiss,toast,resize:fit})
 refreshAddons=addons({people,avatar,select,dismiss,toast,chatter,getFocus:()=>focus,getActivity:()=>activity,onUpdate:setActivity})
 let quality=petPrefs('quality','auto'),strained=false
 const low=()=>quality==='low'||prefs.eco()
 configureStudio({people,avatar,toast,dismiss,decor,quality,setQuality(value){
  quality=value;strained=false;fit()
 },see(i){select(i)}})
 const response=signals(people,board,toast)
 const naps=napClock()
 let preview=-1,restore=null,until=0
 const snooze=napOverlay({clock:naps,look(i){if(i!==focus)select(i);else prefs.manual()}})
 $('napTry').onclick=()=>{
  if(naps.active){select(naps.active.id);return}
  const order=board.busy.size?people.filter(u=>u.here.type==='code'||u.to.type==='code').map(u=>u.i):[6,1,5,2]
  if(order.includes(focus))order.unshift(focus)
  preview=order.find(i=>board.busy.has(i)&&mayDoze(board.assignment(i)))??-1
  if(preview<0){
   if(activity.tasks?.length||mode==='work'){toast('等电脑前的成员处理完提醒后再试');return}
   preview=order[0];restore=mode;setMode('work',false)
  }
  until=clock+30;select(preview)
  if(people[preview].here.type!=='code')toast('等 '+names[preview]+' 坐到电脑前…')
 }
 function stepNaps(){
  if(restore&&(mode!=='work'||activity.tasks?.length||clock>=until)){
   if(mode==='work')setMode(restore,false)
   preview=-1;restore=null
  }
  if(preview!==-1&&clock>until)preview=-1
  const candidates=[]
  for(const id of board.busy){
   const u=people[id],job=board.assignment(id)
   if(u.working&&!u.trip&&u.here.type==='code'&&u.seat>.94&&mayDoze(job))candidates.push({id,key:job.key})
  }
  const wasNap=naps.active,wasDemo=wasNap?.demo
  naps.step(clock,candidates,prefs.naps(),preview)
  if(!wasNap&&naps.active&&!naps.active.demo)window.cabin.work?.('nap',naps.active.id)
  if(naps.active?.demo){preview=-1;until=Infinity}
  if(wasDemo&&!naps.active&&restore){setMode(restore,false);restore=null}
 }
 let frozen=false,nativeHidden=false,napCamera=false,frameId=0
 function freeze(){
  const stop=petAway||nativeHidden||document.hidden
  if(stop===frozen)return
  frozen=suspended=stop
  clearTimeout(snoozed)
  fx.suspend(stop)
  if(stop){
   snooze.hide()
   clearTimeout(pollTimer)
   cancelAnimationFrame(frameId);frameId=0
   // Short task switches should not cause large resource reallocations.
   snoozed=setTimeout(async()=>{
    // A queued hide from startup can reach us after Windows has shown
    // the window. Confirm native visibility before shrinking the canvas.
    if(!frozen)return
    if(!petAway&&!document.hidden){
     const state=await window.cabin.state().catch(()=>null)
     if(!frozen)return
     if(state&&!state.suspended){nativeHidden=false;freeze();return}
    }
    releaseNear();suspend()
   },5500)
  }else{
   last=performance.now()
   fit()
   if(show&&!low())for(const u of show.members)u.detail(true,()=>{dirty=true})
   poll()
   frameId=requestAnimationFrame(frame)
  }
 }
 window.cabin.onPet('suspended',v=>{nativeHidden=v;freeze()})
 window.cabin.onPet('companion',v=>{
  petAway=v;fx.setPet(v);freeze();$('toast').hidden=true
 })
 function dismiss(){
  if($('comfort'))$('comfort').hidden=true
  if($('studioSettings'))$('studioSettings').hidden=true
  $('lifePrefs').setAttribute('aria-expanded','false')
  $('miniOptions').hidden=true
  for(const id of ['roster','guide','taskPanel','chatPanel','sourcePanel','fanShelf'])$(id).hidden=true
  for(const id of ['tasksButton','members','chatButton'])$(id).setAttribute('aria-expanded','false')
 }
 function picker(id){const was=$(id).hidden;dismiss();if(id==='roster')for(const u of people)rows[u.i].textContent=u.state;$(id).hidden=!was;$('members').setAttribute('aria-expanded',!$('roster').hidden)}
 $('members').onclick=()=>picker('roster');$('help').onclick=()=>picker('guide')
 document.querySelectorAll('.close').forEach(el=>el.onclick=dismiss)
 let orbitLock=false,station=null
 function faceResident(u){
  station=u.here
  const desk=u.here.type==='code',archive=u.room==='档案室'&&u.here.type==='note'&&u.here.seat
  goal.az=u.here.angle+(desk?(u.top.position.x>0?1.29:-1.29):u.i===5?-.12:archive?-.975:-.47)
  goal.pitch=u.sleep>.5||u.here.type==='sleep'?1.235:desk?.546:archive?.602:.433
  if(u.here.title.startsWith('思考室')&&u.top.position.x>9){
    goal.az=u.here.type==='think'?-2.536:.274;goal.pitch=.545
  }
  if(u.room==='档案室'&&u.top.position.x>-6){goal.az=u.here.type==='search'?-.34:-.06;goal.pitch=.682}
  if(u.i===6&&u.room==='餐厅'&&u.top.position.x>-6.25)goal.az=-.796
  if(u.here.type==='cook'){goal.az=1.013;goal.pitch=.518}
 }
 let show=null
 const sceneLabel=document.createElement('button')
 sceneLabel.id='sceneLabel';sceneLabel.hidden=true;document.body.append(sceneLabel)
 sceneLabel.onclick=()=>reset()
 function endShow(){
  if(!show)return
  for(const u of show.members)u.detail(false)
  sceneLabel.hidden=true;show=null
 }
 function watchStory(event){
  select(-1)
  show=event
  if(!low())for(const u of show.members)u.detail(true,()=>{dirty=true})
  sceneLabel.hidden=false
  sceneLabel.textContent=event.title+' · 集合中  ×'
  sceneLabel.title='退出小剧场镜头'
 }
 function frameShow(){
  if(show.ended){reset();return}
  const points=show.members.map(u=>u.to.points.at(-1))
  const first=show.members[0].to.room
  const pitch=first==='卧室'?.82:first==='客厅'?.465:.61
  const az=({客厅:1.22,卧室:-1.01,厨房:.34,餐厅:.59,思考室:.34,档案室:.13})[first]??.22
  const cs=Math.cos(az),sn=Math.sin(az)
  const xs=points.map(([x,z])=>cs*x-sn*z),zs=points.map(([x,z])=>sn*x+cs*z)
  const mid=a=>(Math.max(...a)+Math.min(...a))*.5
  const span=a=>Math.max(...a)-Math.min(...a)
  const height=2.85+Math.sin(pitch)*span(zs)
  Object.assign(goal,{az,pitch,x:cs*mid(xs)+sn*mid(zs),z:-sn*mid(xs)+cs*mid(zs),y:1.1,
   w:Math.max(2.28+span(xs),height*ratio()*vh()/Math.max(140,vh()-(compact()?74:119)))})
  const title=show.title+(show.ready?'':' · 集合中')+'  ×'
  if(sceneLabel.textContent!==title)sceneLabel.textContent=title
 }
 function select(index,auto=false){
  endShow()
  if(!auto)prefs.manual()
  if(focus>=0&&focus!==index)people[focus].detail(false)
  dismiss();focus=index;hover=-1;autoFit=false;napCamera=false
  $('follow').hidden=focus<0
  if(focus>=0){
   let u=people[focus]
   u.detail(!low(),()=>{dirty=true})
   $('person').textContent=u.name;$('portrait').replaceChildren(avatar(focus))
   orbitLock=false;faceResident(u);dirty=true
   goal.w=followWidth()
  }
 }
 function reset(auto){
  select(-1,auto===true);goal=defaults();autoFit=true
 }
 $('home').onclick=reset;$('leave').onclick=reset
 function pat(i){
  const u=people[i]
  if(focus!==i)select(i)
  if(naps.active?.id===i){naps.react('wake');return}
  if(!orbitLock&&(u.trip||u.chatWith!=null)&&!u.working){
   goal.az=u.top.rotation.y-.32;goal.pitch=.485
  }
  chatter.tap(u,clock,goal.az)
 }
 $('pat').onclick=()=>{if(focus>=0)pat(focus)}
 $('prev').onclick=()=>select((focus+people.length-1)%people.length)
 $('next').onclick=()=>select((focus+1)%people.length)
 for(let u of people){
  let d=document.createElement('div');d.className='flag';d.textContent=u.name;$('labels').append(d);dots.push(d)
  const b=document.createElement('button');b.innerHTML='<strong>'+u.name+'</strong><small></small>'
  b.prepend(avatar(u.i));b.onclick=()=>select(u.i);$('list').append(b);rows.push(b.lastChild)
 }
 function changeTitle(el,a){el.title=a;el.setAttribute('aria-label',a)}
 $('names').onclick=()=>{labelsOn=!labelsOn;$('names').setAttribute('aria-pressed',labelsOn);changeTitle($('names'),labelsOn?'隐藏名字':'显示名字')}
 $('moon').onclick=()=>prefs.setLight(isNight?'day':'night')
 $('expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('此窗口不支持全屏，请在浏览器中打开。')}}
 document.addEventListener('fullscreenchange',()=>{icon($('expand'),document.fullscreenElement?'shrink':'expand');changeTitle($('expand'),document.fullscreenElement?'退出全屏':'全屏')})
 function flat(x,y,o=pose){
  const d=(x/vw()-.5)*o.w,b=(y/vh()-.5)*o.w/(ratio()*Math.sin(o.pitch))
  return [Math.cos(o.az)*d+Math.sin(o.az)*b,Math.cos(o.az)*b-Math.sin(o.az)*d]
 }
 function zoom(k,x=vw()/2,y=vh()/2){
  endShow();prefs.manual()
  const w=goal.w
  goal.w=clamp(w*k,Math.max(2.3,2.1*ratio()),defaults().w*1.22)
  if(focus<0){const [a,b]=flat(x,y,goal);goal.x+=a*(w/goal.w-1);goal.z+=b*(w/goal.w-1)}
  autoFit=false
 }
 $('out').onclick=()=>zoom(1.26);$('in').onclick=()=>zoom(.79)
 function turn(dx,dy){endShow();prefs.manual();orbitLock=true;goal.az-=dx*.0067;goal.pitch=clamp(goal.pitch+dy*.005,.26,1.548);autoFit=false}
 function pick(x,y){
  let best=-1,dist=1e3
  for(let u of people){
   for(let part of [u.head,u.neck,u.hip]){
    part.getWorldPosition(position).project(cam)
    let d=Math.hypot((position.x+1)*vw()*.5-x,(1-position.y)*vh()*.5-y)
    if(d<dist&&d<Math.max(compact()?10:19,.45*vw()/pose.w)){dist=d;best=u.i}
   }
  }
  return best
 }
 view.onwheel=e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY,-160,160)*.00145),e.clientX,e.clientY)}
 const fingers=new Map()
 view.oncontextmenu=e=>e.preventDefault()
 let drag=false
 const gap=()=>{const [a,b]=fingers.values();return Math.hypot(a.x-b.x,a.y-b.y)}
 view.onpointerdown=e=>{
  dismiss();view.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,b:e.button,px:e.clientX,py:e.clientY})
  drag=fingers.size>1;hover=-1
 }
 view.onpointermove=e=>{
  const f=fingers.get(e.pointerId),x=e.clientX,y=e.clientY
  if(!f){hover=pick(x,y);view.style.cursor=hover<0?'grab':'pointer';return}
  const dx=x-f.x,dy=y-f.y
  if(Math.hypot(x-f.px,y-f.py)>4)drag=true
  const d=fingers.size===2?gap():0
  f.x=x;f.y=y
  if(d){zoom(d/Math.max(1,gap()),x,y);return}
  if(!drag)return
  if(f.b===2||e.shiftKey){
   if(focus>=0||show)select(-1)
   const [u,v]=flat(vw()*.5+dx,vh()*.5+dy,goal);goal.x-=u;goal.z-=v;autoFit=false
  }else turn(dx,dy)
 }
 view.onpointercancel=e=>{fingers.delete(e.pointerId);drag=true}
 view.onpointerup=e=>{
  fingers.delete(e.pointerId)
  if(!drag&&e.button===0){
   const i=pick(e.clientX,e.clientY)
   if(i>=0)pat(i)
   else if(focus>=0)reset()
  }
 }
 view.onpointerleave=()=>hover=-1
 view.ondblclick=e=>{
  if(pick(e.clientX,e.clientY)>=0)return
  const [x,z]=flat(e.clientX,e.clientY)
  select(-1);goal.x=pose.x+x;goal.z=pose.z+z;goal.w=Math.max(8.7,ratio()*7.9);goal.pitch=.96
 }
 let lastInput=-1e4
 window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('studioSettings').hidden){dismiss();return}
  if(e.target.closest?.('input,textarea,select'))return
  if(e.altKey||e.ctrlKey||e.metaKey)return
  if(e.key==='Escape'){if(!$('sourcePanel').hidden||!$('fanShelf').hidden||!$('comfort').hidden||!$('miniOptions').hidden||!$('roster').hidden||!$('guide').hidden||!$('taskPanel').hidden||!$('chatPanel').hidden)dismiss();else reset()}
  else if(e.key==='ArrowLeft')turn(-14,0)
  else if(e.key==='ArrowRight')turn(14,0)
  else if(e.key==='ArrowUp')turn(0,14)
  else if(e.key==='ArrowDown')turn(0,-14)
  else if(e.key==='='||e.key==='+')zoom(.9)
  else if(e.key==='-')zoom(1.1)
  else if(e.key.length===1||e.key==='Process'||e.key==='Backspace'){
   if(performance.now()-lastInput<1600)typingUntil=performance.now()+12000
   lastInput=performance.now()
  }
 })
 let previousWidth=vw(),previousSmall=compact(),prevFollow=followWidth()
 function fit(){
  if(frozen)return
  resize(low()?'low':quality,compact(),strained)
  if(focus>=0){
   people[focus].detail(!low(),()=>{dirty=true})
   goal.w=followWidth()*clamp(goal.w/prevFollow,.68,2)
   pose.w=goal.w
  }else if(autoFit||previousSmall!==compact()){
   autoFit=true;goal=defaults();pose={...goal}
  }else{
   goal.w=clamp(goal.w*vw()/previousWidth,Math.max(2.3,2.1*ratio()),defaults().w*1.22)
   pose.w=goal.w
  }
  previousWidth=vw();previousSmall=compact();prevFollow=followWidth()
  dirty=true
 }
 let cost=0,sample=0,lean=0,settled=0,snoozed=null
 function releaseNear(){
  for(const u of people)u.detail(false)
 }
 let last=performance.now(),clock=0,was=false,nextScreen=0,lastCut=null,first=true,nextClock=0
 document.addEventListener('visibilitychange',freeze)
 window.addEventListener('resize',fit);fit()
 function frame(now){
  if(frozen)return
  frameId=requestAnimationFrame(frame)
  const target=frameDelay(quality,low(),compact(),document.hasFocus(),strained)
  if(!first&&now-last<target)return
  if(!first&&document.hasFocus()&&!low()&&(quality==='high'||quality==='auto')&&now-last<300){
   cost+=now-last
   if(++sample===72){
    const mean=cost/sample
    lean=mean>62?lean+1:0
    settled=mean<55?settled+1:0
    const next=lean>=2?true:settled>=6?false:strained
    if(strained!==next){strained=next;fit();settled=lean=0}
    sample=cost=0
   }
  }
  const dt=clamp((now-last)/1000,.001,1.25)
  last=now
  clock+=dt
  board.sync(activity,!!activity.active||(!activity.codexOnly&&now<typingUntil),mode)
  const busy=board.busy,label=board.status
  response.tick(clock,activity,mode,goal.az)
  if(!show)prefs.tick(now,reset,clock)
  const shade=prefs.shade()
  if(first||isNight!==(shade>=.5)){
   isNight=shade>=.5;icon($('moon'),isNight?'sun':'moon');changeTitle($('moon'),isNight?'切换日景':'切换夜景')
   document.body.classList.toggle('night',isNight)
  }
  if(was!==busy){document.body.classList.toggle('work',!!busy.size);nextScreen=0;was=busy}
  if($('status').textContent!==label)$('status').textContent=label
  if(now>=nextClock){
   nextClock=now+1000
   const time=new Date().toTimeString().slice(0,5)
   if($('clock').textContent!==time)$('clock').textContent=time
  }
  stepNaps()
  const steps=Math.max(1,Math.ceil(dt/.035)),sub=dt/steps
  for(let n=steps-1;n>=0;n--)life.tick(clock-n*sub,sub,busy,focus,naps,board,n===0)
  chatter.tick(clock,focus)
  if(show)frameShow()
  if(focus>=0){
   const u=people[focus]
   if(!orbitLock){
    if(u.trip){station=null;goal.pitch=u.idlePause>0?.485:.93}
    else if(u.here!==station)faceResident(u)
    if(u.dozing){
     station=null
     goal.az=u.here.angle+(u.top.position.x>0?.34:-.34)
     goal.pitch=naps.active?.phase==='sleep'?.185:.21
     goal.w=followWidth()*.62;napCamera=true
    }else if(napCamera){
     napCamera=false;goal.w=followWidth()
    }
   }
   const v=u.top.position
   goal.x=v.x;goal.z=v.z;goal.y=u.sleep>.5?.75:u.seat>.5?.956:u.here.type==='cook'?1.07:.94
   if(napCamera&&u.dozing&&!orbitLock){goal.z-=.2;goal.y=1.24}
   if($('task').textContent!==u.state)$('task').textContent=u.state
  }
  const damp=1-Math.exp(-dt*9)
  goal.x=clamp(goal.x,-12,12);goal.z=clamp(goal.z,-7,7)
  goal.az=pose.az+Math.atan2(Math.sin(goal.az-pose.az),Math.cos(goal.az-pose.az))
  let moving=false
  for(let key of Object.keys(pose)){
   const d=goal[key]-pose[key]
   if(Math.abs(d)>.0005){pose[key]+=d*damp;dirty=moving=true}
   else if(d!==0){pose[key]=goal[key];dirty=true}
  }
  document.body.classList.toggle('closeup',pose.w<defaults().w*.92||Math.abs(Math.atan2(Math.sin(pose.az-defaults().az),Math.cos(pose.az-defaults().az)))>.09)
  if(dirty){
   const {w,az,pitch,x,y,z}=pose
   const h=w/ratio()
   cam.left=-w*.5;cam.right=w*.5;cam.top=h*.5;cam.bottom=-h*.5
   center.set(x,y,z)
   cam.position.setFromSphericalCoords(38,Math.PI/2-pitch,az).add(center);cam.lookAt(center);cam.updateMatrixWorld();cam.updateProjectionMatrix()
  }
  if(fx.tick(clock,dt,shade,busy))dirty=true
  if(dirty)house.environment(clock,shade,pose,focus>=0||!!show)
  const cut=focus>=0&&people[focus].dozing&&Math.cos(pose.az)<-.56?people[focus].top.position.z-.615:null
  if(clock>=nextScreen||cut!==lastCut){
   lastCut=cut;nextScreen=clock+(focus<0?.95:.34)
   house.screens(clock,busy,people,cut)
  }
  document.body.classList.toggle('napClose',cut!==null)
  const foreground=cut===null?[]:people.filter(u=>u.i!==focus&&u.top.visible&&u.top.position.z<cut)
  for(const u of foreground)u.top.visible=false
  render(dirty,cut,moving);dirty=false
  for(const u of foreground)u.top.visible=true
  hud(clock,focus)
  board.draw(cam,focus);response.draw(cam,clock)
  snooze.draw(cam,people[naps.active?.id],focus)
  if(!compact())chatter.draw(cam,focus)
  for(let u of people){
   if(!$('roster').hidden&&rows[u.i].textContent!==u.state)rows[u.i].textContent=u.state
   const d=dots[u.i]
   d.hidden=(!labelsOn&&u.i!==hover)||u.i===focus||board.has(u.i)||chatter.has(u.i)
   if(d.hidden)continue
   u.head.getWorldPosition(position);position.y+=.49;position.project(cam)
   d.style.transform='translate(-50%,-100%) translate('+Math.round((1+position.x)*vw()/2)+'px,'+Math.round((1-position.y)*vh()/2-7)+'px)'
  }
  if(first){first=false;$('load').hidden=true;window.cabin.command('rendered')}
 }
 frameId=requestAnimationFrame(frame)
 if(document.hidden)freeze()
}
const setBanter=rows=>banter.splice(0,banter.length,...rows)
window.cabin.onBanter(setBanter)
Promise.all([texturesReady,loaded,window.cabin.banter().then(setBanter)]).then(()=>location.hash==='#pet'?petScene(view):start()).catch(error=>{if(location.hash==='#pet'){console.error(error);window.cabin.pet('back');return}$('loading').textContent='无法加载 3D 场景，点击这里重试。';$('loading').onclick=()=>location.reload();console.error(error)})
