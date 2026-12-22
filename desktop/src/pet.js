import * as T from 'three'
import {createResident,names,prepareResident,prunePetModels} from './cast'
import {napClock,napOverlay,mayDoze} from './napController'
import {nextQuip} from './banter'
import {batch} from './render'
import {personality,recall} from './housemates'
import {box,group,oval,cyl,rod} from './kit'
import {petPrefs} from './preferences'
import {attend,trackEyes} from './attention'
import {touchLines,busyLines,repeatLines} from './dialogue'

import {assignSeats,isUrgent} from './assign.js'
import {companions,gripPose,pendulum,petCamera,petQuality} from './petMotion.js'
import {petControls} from './petControls.js'

function desk(parent){
 const stand=group(parent)
 box(stand,0xc98e61,0,.747,.438,1.04,.052,.47,.024)
 box(stand,0x514248,0,.709,.44,.94,.034,.36,.012)
 for(const x of [-.39,.39])for(const z of [.304,.586])box(stand,0x684a39,x,.347,z,.041,.697,.044,.014)
 box(stand,0x6b5c60,.023,.784,.45,.47,.02,.146,.009)
 for(let x=0;x<10;x++)for(let j=0;j<3;j++)box(stand,x===9?0xeab46f:0xffefda,-.17+x*.043,.799,.41+j*.039,.038,.013,.031,.003)
 box(stand,0xf5eade,-.343,.794,.426,.072,.035,.12,.017)
 const seat=group(stand,0,0,-.055)
 box(seat,0x5b6651,0,.373,0,.59,.091,.46,.042)
 box(seat,0x885335,0,.308,0,.51,.054,.402,.021)
 for(const x of [-.21,.21])for(const z of [-.152,.152])rod(seat,0x8a5e47,[x,.304,z],[x*1.14,.018,z*1.2],.023)
 for(const x of [-.48,.48])rod(stand,0xf0b06f,[x,.717,.226],[x,.717,.64],.009)
 const mug=group(stand,.401,.777,.529)
 cyl(mug,0xead0a2,0,.007,0,.078,.078,.013)
 cyl(mug,0xfff1d5,0,.067,0,.056,.047,.102,24)
 cyl(mug,0x834729,0,.118,0,.048,.048,.004,24)
 oval(mug,0xf4d4a3,0,.121,0,.023,.002,.015)
 for(let j=0;j<9;j++){
  const h=t=>[.048+.038*Math.sin(t),.069+.031*Math.cos(t),0]
  rod(mug,0xffedcc,h(j*Math.PI/9),h((j+1)*Math.PI/9),.007)
 }
 const lid=group(stand,.03,.914,.616)
 lid.rotation.x=.35
 box(lid,0x78584c,0,0,0,.51,.271,.031,.02)
 box(lid,0x22313f,0,0,-.017,.48,.255,.015,.012)
 box(lid,0xe7b987,0,0,.015,.498,.261,.018,.014)
 for(const a of [-1,1]){
  const b=box(lid,0xfff1cc,a*.029,.008,.026,.079,.018,.012,.004)
  b.rotation.z=-a*.57
  box(lid,0xfff1cc,a*.039,-.024,.026,.015,.048,.012,.003)
 }
 for(let i=0;i<6;i++)box(lid,i%2?0xb6eadb:0xd89f80,-.13+(i%3)*.012,.071-i*.027,-.027,.12+(i%3)*.051,.008,.006,.002)
 batch(lid);lid.userData.dynamic=true
 batch(stand)
 stand.userData.lid=lid
 return stand
}
const host=window.cabin
const send=(cmd,v)=>host.pet(cmd,v)
export async function petScene(view){
 const initial=await host.bootPet()
 if(!initial)throw Error('无法读取桌宠窗口')
 document.documentElement.classList.add('companion')
 document.body.innerHTML=''
 document.body.append(view)
 const scene=new T.Scene()
 const cam=new T.OrthographicCamera(-1,1,1,-1,.1,20)
 const eco=petPrefs('eco',false),quality=petPrefs('quality','auto')
 const lowPower=!!eco||quality==='low'
 const gl=new T.WebGLRenderer({canvas:view,alpha:true,antialias:!lowPower,powerPreference:'low-power'})
 gl.setClearColor(0,0)
 const sun=new T.DirectionalLight(0xfff6e9,1.98),bounce=new T.DirectionalLight(0xffe6fa,1.04)
 sun.position.set(3,5,4);bounce.position.set(-2,0,-4)
 scene.add(new T.HemisphereLight(0xfff9fc,0xffdfd8,1.77),sun,bounce)
 const desks=[],residents=[],grip=pendulum()
 let index=initial.i,desired=index,now=0,then=performance.now(),first=true
 let jobs=[],tasks=[],seats=new Map(initial.seats||[]),due=0,turn=-1,heldTill=initial.explicit?13:0
 let lineup=[],planned='',layout='',generation=0,gap=2,speed=0,gesture=null
 let optics=petQuality(quality,eco,false,devicePixelRatio),talk=2
 try{talk=Number(localStorage.getItem('studio.conversation')??2)}catch{}
 const controls=petControls({initial,names,cycle,onChange(type){
  if(type==='auto')due=0
  if(type==='route'){speed=0;resize()}
  if(type==='group')refresh()
 }})
 const {state}=controls
 const naps=napClock(),snooze=napOverlay({pet:true,clock:naps,look(){heldTill=now+5}})
 const maySleep=snooze.enabled()
 // Resizing clears the WebGL backbuffer. Commit a size change only together
 // with a draw, never between presented frames or while moving the window.
 let fitPending=true,fitAfter=0,lastWidth=0,lastHeight=0,lastRatio=0
 function queueFit(){
  fitPending=true
 }
 function fit(){
  fitPending=false
  lastWidth=innerWidth;lastHeight=innerHeight;lastRatio=devicePixelRatio
  const box=petCamera(innerWidth,innerHeight,lineup.length||1,state.route)
  gap=box.gap
  cam.left=-box.halfW;cam.right=box.halfW;cam.top=box.halfH;cam.bottom=-box.halfH
  cam.position.set(0,box.y+1.05,5);cam.lookAt(0,box.y,0);cam.updateProjectionMatrix()
  controls.guide.style.top=box.guide+'px'
  optics=petQuality(quality,eco,lineup.length>1,devicePixelRatio)
  if(view.width!==Math.floor(innerWidth*optics.ratio)||view.height!==Math.floor(innerHeight*optics.ratio))
   gl.setDrawingBufferSize(innerWidth,innerHeight,optics.ratio)
 }
 function resize(){
  const count=lineup.length||1
  if(count+state.route!==layout){
   layout=count+state.route
   send('layout',{count,route:state.route,lowPower})
  }
  queueFit()
 }
 host.onPet('motion',v=>{speed=v})
 host.onPet('layout',queueFit)
 window.addEventListener('resize',()=>{
  if(Math.abs(lastWidth-innerWidth)>1||Math.abs(lastHeight-innerHeight)>1||lastRatio!==devicePixelRatio)queueFit()
 })
 function counts(){
  controls.counts(tasks,seats.size,jobs.filter(j=>lineup.includes(j.i)).length)
 }
 function show(ids,lead){
  index=lead
  for(const i of lineup)if(!ids.includes(i)){
   const u=residents[i]
   u.petVisible(false)
  }
  lineup=ids
  optics=petQuality(quality,eco,ids.length>1,devicePixelRatio)
  resize()
  for(const i of ids){
   const u=residents[i]??={...createResident(scene,i),...personality(i),
    i,name:names[i],sleep:0,seat:0,heading:0,chatWith:null,angle:-.26,step:0,
    quipDue:now+7,quipTo:0,signalUntil:0,lastPat:-9}
   u.petVisible(true)
   u.detail(optics.detail&&!u.isCustom?.(),()=>{})
  }
  controls.layout(ids,lead);counts()
 }
 // The next line-up can arrive before a GLB finishes decoding. Keep showing the
 // old row until all the characters we still want are ready, even on slow disks.
 let pending=[]
 async function refresh(){
  const lead=desired,ids=companions(lead,jobs,state.group,lineup)
  const key=lead+':'+ids.join(',')
  if(planned===key)return
  planned=key;pending=ids
  const ticket=++generation
  try{
   for(const i of ids){
    if(residents[i]?.top.visible)continue
    await prepareResident(i)
    if(ticket!==generation)return
   }
   show(ids,lead)
  }catch(error){
   if(ticket!==generation)return
   planned='';desired=index
   if(!lineup.length)throw error
   console.warn('桌宠成员载入失败，保留当前成员。')
  }finally{
   if(ticket===generation)pending=[]
   prunePetModels(lineup,pending)
  }
 }
 function switchTo(i){
  desired=i
  refresh()
 }
 function cycle(step){
  controls.setFollow(false)
  switchTo((desired+names.length+step)%names.length)
 }
 await refresh()
 trackEyes(view,cam,residents,()=>index)
 const forSlot=e=>lineup[Math.min(lineup.length-1,Math.max(0,Math.floor(e.clientX/innerWidth*lineup.length)))]
 const dragging=()=>gesture?.mode==='drag'
 function startDrag(g){
  if(g.mode||gesture!==g)return
  g.mode='drag'
  document.body.classList.add('petHeld')
  send('grab',{x:g.x,y:g.y})
  if(state.route==='walk')controls.routeTo('still')
 }
 function press(e){
  if(gesture||state.through||e.button!==0)return
  controls.options(false)
  const handle=e.target.closest('.petBadge')
  const g=gesture={i:handle?Number(handle.dataset.member):forSlot(e),pointer:e.pointerId,
   handle:!!handle,x:e.clientX,y:e.clientY,px:e.screenX,py:e.screenY,at:e.timeStamp,mode:null}
  e.currentTarget.setPointerCapture(g.pointer)
  if(handle)startDrag(g)
  else g.timer=setTimeout(()=>startDrag(g),220)
 }
 function move(e){
  const g=gesture
  if(!g||g.pointer!==e.pointerId)return
  const dx=e.screenX-g.px,dy=e.screenY-g.py
  if(!g.mode){
   const x=Math.abs(e.clientX-g.x),y=Math.abs(e.clientY-g.y)
   if(Math.max(x,y)<5)return
   if(x>y*1.3&&!e.shiftKey)g.mode='rotate'
   else startDrag(g)
  }
  if(dragging())grip.pull(dx,dy,(e.timeStamp-g.at)/1000)
  else residents[g.i].angle+=dx*.018
  g.px=e.screenX;g.py=e.screenY;g.at=e.timeStamp
 }
 function release(e){
  const g=gesture
  if(!g||e.pointerId!=null&&g.pointer!==e.pointerId)return
  clearTimeout(g.timer);gesture=null
  document.body.classList.remove('petHeld')
  if(g.mode==='drag'){
   send('drop');heldTill=now+3;fitAfter=performance.now()+90
   queueFit();return
  }
  if(e.type!=='pointerup'||state.through||g.mode||g.handle)return
  const u=residents[g.i]
  if(!u||now-u.lastPat<.24)return
  if(naps.active?.id===g.i){naps.react('wake');heldTill=now+5;return}
  const variant=(u.patKind??g.i)%3
  u.patKind=(variant+1)%3;u.patAt=now
  u.poke(now,u.patKind,0)
  u.patStreak=now-u.lastPat<3.75?(u.patStreak||0)+1:0
  if(now-u.lastPatBond>=6){recall(u,'在桌面陪你工作',2);u.lastPatBond=now}
  const choices=u.patStreak>=2?repeatLines[g.i]:u.working?busyLines[g.i]:touchLines[g.i][u.patKind]
  u.line=choices[Math.floor(Math.random()*choices.length)]
  u.lastPat=now;heldTill=now+3.4
 }
 for(const surface of [view,controls.bar]){
  surface.onpointerdown=press;surface.onpointermove=move
  surface.onpointerup=surface.onpointercancel=surface.onlostpointercapture=release
 }
 window.addEventListener('blur',release)
 view.onwheel=e=>{if(!state.through&&!gesture)send('size',Math.sign(-e.deltaY))}
 async function poll(){
  try{
   const data=await host.tasks()
   if(!data)return
   tasks=data.tasks||[]
   for(const old of jobs){
    if(!lineup.includes(old.i))continue
    const end=data.recent?.find(e=>e.key===old.key&&e.time>=old.start)
    if(!end||end.result==='cancel')continue
    const u=residents[old.i]
    u.signal=end.result==='done'?'完成啦！':'这次没跑通…'
    u.signalUntil=now+2.8;heldTill=Math.max(heldTill,u.signalUntil)
    if(end.result==='done')u.poke(now,4,0)
   }
   seats=assignSeats(tasks,seats,data.bindings,data.members)
   const alert=tasks.find(a=>isUrgent(a)&&seats.has(a.key)&&!jobs.some(j=>j.key===a.key&&j.stage===a.stage))
   jobs=tasks.filter(a=>seats.has(a.key)).map(a=>({i:seats.get(a.key),stage:a.stage,
    sourceName:a.sourceName,key:a.key,start:a.start,urgent:isUrgent(a)}))
   if(alert){
    const i=seats.get(alert.key)
    if(state.auto&&now>=heldTill&&!gesture){
     desired=i;due=now+13;turn=jobs.findIndex(j=>j.i===i)
    }
    residents[i]?.poke(now,3,0)
   }
   if(!gesture)refresh()
   counts()
  }catch{ /* Retry on the next poll if a reader is restarting. */ }
  finally{setTimeout(poll,950)}
 }
 poll()
 const idleLabels=['查书目','发呆','看电影','想事情','翻书','喝茶','喝咖啡','阅读']
 const idleActions=['files','think','watch','think','read','coffee','coffee','files']
 let previousNap=null
 function speak(u,job,route){
  if(job||route!=='still'||now-u.lastPat<3.2||now<u.signalUntil||u.i!==index){
   u.quipTo=0;u.quipDue=now+8
  }
  if(talk&&now>=u.quipDue){
   u.quip=nextQuip(u.i);u.quipTo=now+5.4
   u.quipDue=now+(talk===1?65:23)+Math.random()*9
   u.say(now,2.3)
  }
  const phrase=now<u.quipTo,source=job?.sourceName
  const standby=route==='walk'?speed?'散步':'等你一起走':route==='sit'?'靠窗小坐':idleLabels[u.i]
  const status=phrase?u.quip:now<u.signalUntil&&!job?.urgent?u.signal:now-u.lastPat<3.2&&!job?.urgent?u.line:
   job?(source&&source!=='Codex'?source+' · ':'')+job.stage:standby
  controls.status(u.i,job,status,phrase)
 }
 function pose(u,slot,frame,dt){
  const route=state.route,walking=route==='walk',sit=route==='sit'
  const job=jobs.find(j=>j.i===u.i)
  u.working=!!job
  u.taskCue=job?.stage?.startsWith('等待你')?'wait':job?.stage==='遇到错误'?'error':''
  const work=!!job&&route==='still'&&!frame.airborne
  const seated=work||sit&&!frame.airborne
  const type=frame.airborne||walking?'walk':sit?'watch':work?'code':idleActions[u.i]
  u.seat+=(Number(seated)-u.seat)*(1-Math.exp(-dt*10))
  const nap=naps.frame(u.i)
  u.nap(nap)
  const dest=walking?(speed?speed*1.23:0):work?(nap.phase==='sleep'?.75:nap.phase!=='idle'?.42:1.09):0
  const rotation=u.angle+(walking?.26:0)+dest-u.heading
  u.heading+=Math.atan2(Math.sin(rotation),Math.cos(rotation))*(1-Math.exp(-dt*10))
  u.top.rotation.y=u.heading
  u.top.position.x=(slot-(lineup.length-1)/2)*gap
  if(work){
   const table=desks[slot]??=desk(scene)
   const lid=table.userData.lid
   table.visible=true;table.position.x=u.top.position.x;table.rotation.y=u.heading
   lid.rotation.x=.35+.75*nap.lean
   lid.position.y=.787+.135*Math.cos(lid.rotation.x)
   lid.position.z=.57+.135*Math.sin(lid.rotation.x)
  }
  const gaze=attend(u,residents,now,dt,type,index)
  const pace=walking&&speed&&!frame.airborne?.82:0
  u.step+=dt*8.4*pace
  u.pose(now,type,pace,u.step,u.seat,0,false)
  if(nap.phase==='idle'){
   u.neck.rotation.x+=gaze.nod;u.neck.rotation.y+=gaze.turn-.12*u.seat
   gripPose(u,frame,now,sit?u.seat:0)
  }
  if(sit||frame.airborne){
   for(const o of u.top.children)if(o.isMesh&&o.material?.polygonOffset)o.visible=false
  }
  speak(u,job,route)
 }
 function loop(wall){
  requestAnimationFrame(loop)
  if(document.hidden&&!first)return
  const fitNow=fitPending&&!dragging()&&wall>=fitAfter
  if(!first&&!fitNow&&wall-then<(gesture?22:optics.frame))return
  if(fitNow)fit()
  const dt=Math.min(.1,Math.max(0,(wall-then)/1000));then=wall;now+=dt
  if(state.auto&&!gesture&&!naps.active&&desired===index&&jobs.length&&now>heldTill&&(now>=due||!jobs.some(j=>j.i===index))){
   turn=(turn+1)%jobs.length;switchTo(jobs[turn].i);due=now+13
  }
  const frame=grip.step(dt,dragging())
  const candidates=state.route==='still'&&!frame.airborne?
   jobs.filter(j=>lineup.includes(j.i)&&mayDoze(j)&&residents[j.i].seat>.94).map(j=>({id:j.i,key:j.key})):[]
  naps.step(now,candidates,maySleep)
  const nap=naps.active
  if(nap&&nap!==previousNap)host.work?.('nap',nap.id)
  previousNap=nap
  for(const table of desks)if(table)table.visible=false
  for(let i=0;i<lineup.length;i++)pose(residents[lineup[i]],i,frame,dt)
  if(nap){
   const slot=lineup.indexOf(nap.id)
   snooze.draw(cam,residents[nap.id],nap.id)
   const panel=document.getElementById('napPanel')
   panel.style.left=(slot+.5)/lineup.length*100+'%'
  }else snooze.hide()
  gl.render(scene,cam)
  if(first){
   first=false;send('ready');document.body.classList.add('welcome')
   setTimeout(()=>document.body.classList.remove('welcome'),3700)
  }
 }
 requestAnimationFrame(loop)
}
