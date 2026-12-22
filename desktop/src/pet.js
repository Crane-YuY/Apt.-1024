import * as T from 'three'
import {createResident,names,prepareResident} from './cast'
import {napClock,napOverlay,mayDoze} from './napController'
import {nextQuip} from './banter'
import {batch} from './render'
import {personality,recall} from './housemates'
import {box,group,oval,cyl,rod} from './kit'
import {patrol,petPrefs} from './preferences'
import {attend,trackEyes} from './attention'
import {touchLines,busyLines,repeatLines} from './dialogue'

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
 lid.rotation.x=.35;lid.userData.dynamic=true
 box(lid,0x78584c,0,0,0,.51,.271,.031,.02)
 box(lid,0x22313f,0,0,-.017,.48,.255,.015,.012)
 box(lid,0xe7b987,0,0,.015,.498,.261,.018,.014)
 for(const a of [-1,1]){
  const b=box(lid,0xfff1cc,a*.029,.008,.026,.079,.018,.012,.004)
  b.rotation.z=-a*.57
  box(lid,0xfff1cc,a*.039,-.024,.026,.015,.048,.012,.003)
 }
 for(let i=0;i<6;i++)box(lid,i%2?0xb6eadb:0xd89f80,-.13+(i%3)*.012,.071-i*.027,-.027,.12+(i%3)*.051,.008,.006,.002)
 batch(stand)
 stand.userData.lid=lid
 return stand
}
const $=id=>document.getElementById(id)
const host=window.cabin
const send=(cmd,v)=>host.pet(cmd,v)
export async function petScene(view){
 const initial=await host.bootPet()
 if(!initial)throw Error('无法读取桌宠窗口')
 document.documentElement.classList.add('companion')
 document.body.innerHTML=''
 document.body.append(view)
 const wrap=document.createElement('section')
 wrap.id='petControls'
 wrap.innerHTML='<div id="petInfo" title="按住拖动桌宠"><i></i><strong></strong><span></span></div><div id="petActions"></div>'
 document.body.append(wrap)
 const info=$('petInfo'),buttons=$('petActions')
 const talk=+petPrefsForChat()
 function petPrefsForChat(){
  try{return localStorage.getItem('studio.conversation')??2}catch{return 2}
 }
 let quipDue=7,quipTo=0,quip=''
 function btn(id,label,txt,act){
  const b=document.createElement('button')
  b.id=id;b.title=label;b.setAttribute('aria-label',label);b.innerHTML=txt;b.onclick=act
  buttons.append(b);return b
 }
 btn('petHome','回到公寓','<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none"><path d="M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9"/></svg>',()=>send('back'))
 btn('petPrev','上一位','‹',()=>cycle(-1))
 const follow=btn('petAuto','自动跟随工作成员','跟随',()=>{auto=!auto;follow.setAttribute('aria-pressed',auto);patrol('petAuto',auto);due=0})
 btn('petNext','下一位','›',()=>cycle(1))
 const pass=btn('petThrough','开启鼠标穿透，点小房子返回','穿透',()=>send('pass'))
 btn('petSmaller','缩小','−',()=>send('size',-1))
 btn('petBigger','放大','+',()=>send('size',1))
 const scene=new T.Scene()
 const cam=new T.OrthographicCamera(-1,1,1,-1,.1,20)
 const gl=new T.WebGLRenderer({canvas:view,alpha:true,antialias:true,powerPreference:'low-power'})
 gl.setClearColor(0,0)
 const eco=petPrefs('eco',false)
 const sun=new T.DirectionalLight(0xfff6e9,1.98),bounce=new T.DirectionalLight(0xffe6fa,1.04)
 sun.position.set(3,5,4);bounce.position.set(-2,0,-4)
 scene.add(new T.HemisphereLight(0xfff9fc,0xffdfd8,1.77),sun,bounce)
 const table=desk(scene)
 let residents=[],index=-1,character,auto=petPrefs('petAuto',true),through=initial.through
 let now=0,then=performance.now(),lastPat=-9,line='',angle=-.26,first=true
 let jobs=[],due=0,turn=-1,heldTill=0,hover=false,signalUntil=0,signal='',deskAngle=0
 const seats=new Map(initial.seats||[])
 const naps=napClock()
 const snooze=napOverlay({pet:true,clock:naps,look(){heldTill=now+5}})
 const maySleep=snooze.enabled()
 let desired=initial.i
 await prepareResident(desired)
 if(initial.explicit)heldTill=13
 function switchTo(i){
  desired=i
  if(index===i)return
  const wait=prepareResident(i)
  if(wait){
   wait.then(()=>{if(desired===i)switchTo(i)}).catch(()=>{desired=index})
   return
  }
  if(character){character.top.visible=false;character.detail(false)}
  index=i;quipTo=0;quipDue=now+7
  if(!residents[i])residents[i]={...createResident(scene,i),...personality(i),i,name:names[i],sleep:0,seat:0,heading:0,chatWith:null}
  character=residents[i]
  character.top.visible=true;character.detail(!eco,()=>{})
  info.querySelector('strong').textContent=names[i];lastPat=-9;signalUntil=0
  angle=-.26
 }
 function cycle(s){
  auto=false;patrol('petAuto',false);follow.setAttribute('aria-pressed',false)
  switchTo((desired+8+s)%8)
 }
 function passMode(v){
  through=v;document.body.classList.toggle('through',v)
  pass.setAttribute('aria-pressed',v)
 }
 host.onPet('through',passMode);host.onPet('cycle',cycle)
 host.onPet('over',v=>{hover=v;document.body.classList.toggle('petOver',v)})
 follow.setAttribute('aria-pressed',auto)
 passMode(through);switchTo(initial.i)
 function fit(){
  const full=2.07*innerWidth/Math.max(innerHeight-66,120)
  cam.left=-full/2;cam.right=full/2;cam.top=full*innerHeight/innerWidth/2;cam.bottom=-cam.top
  cam.position.set(0,1.99,5);cam.lookAt(0,.94,0);cam.updateProjectionMatrix()
  gl.setPixelRatio(Math.min(devicePixelRatio,eco?1.1:1.85));gl.setSize(innerWidth,innerHeight,false)
 }
 window.addEventListener('resize',fit);fit()
 trackEyes(view,cam,residents,()=>index)
 let firstX=null,prev=0,moved=false
 view.onpointerdown=e=>{if(through)return;firstX=prev=e.clientX;moved=false;view.setPointerCapture(e.pointerId)}
 view.onpointermove=e=>{
  if(firstX==null)return
  if(Math.abs(e.clientX-firstX)>4)moved=true
  if(moved)angle+=(e.clientX-prev)*.018
  prev=e.clientX
 }
 view.onpointercancel=()=>{firstX=null}
 view.onpointerup=e=>{
  firstX=null
  if(through||moved||now-lastPat<.24)return
  if(naps.active){naps.react('wake');heldTill=now+5;return}
  const variant=(character.patKind??index)%3
  character.patKind=(variant+1)%3;character.patAt=now
  character.poke(now,character.patKind,0)
  character.patStreak=now-lastPat<3.75?(character.patStreak||0)+1:0
  if(now-character.lastPatBond>=6){recall(character,'在桌面陪你工作',2);character.lastPatBond=now}
  const choices=character.patStreak>=2?repeatLines[index]:character.working?busyLines[index]:touchLines[index][character.patKind]
  line=choices[Math.floor(Math.random()*choices.length)]
  lastPat=now;heldTill=now+3.4
 }
 view.onwheel=e=>{if(!through)send('size',Math.sign(-e.deltaY))}
 window.addEventListener('keydown',e=>{if(e.key==='Escape')send('back');if(e.key==='ArrowRight')cycle(1);if(e.key==='ArrowLeft')cycle(-1)})
 async function poll(){
  try{
   const data=await host.tasks()
   if(!data?.ready){jobs=[];seats.clear();return}
   const tasks=data.tasks||[]
   const old=jobs.find(a=>a.i===index)
   const end=old&&data.recent?.find(e=>e.key===old.key&&e.time>=old.start)
   if(end&&end.result!=='cancel'){
    signal=end.result==='done'?'完成啦！':'这次没跑通…'
    signalUntil=heldTill=now+2.8
    if(end.result==='done')character.poke(now,4,0)
   }
   for(const k of seats.keys())if(!tasks.some(a=>a.key===k))seats.delete(k)
   const order=[6,1,5,2,3,4,0,7]
   for(const task of tasks){
    const open=order.find(i=>![...seats.values()].includes(i))
    if(!seats.has(task.key)&&open!==undefined)seats.set(task.key,open)
   }
   const attention=tasks.find(a=>a.stage?.startsWith('等待你')&&seats.has(a.key)&&!jobs.some(j=>j.key===a.key&&j.stage===a.stage))
   if(auto&&attention&&now>=heldTill){
    switchTo(seats.get(attention.key));due=now+13
    turn=tasks.indexOf(attention)
   }
   jobs=tasks.filter(a=>seats.has(a.key)).map(a=>({i:seats.get(a.key),stage:a.stage,sourceName:a.sourceName,key:a.key,start:a.start}))
   const next=jobs.find(a=>a.i===index)
   if(next?.stage?.startsWith('等待你')&&old?.stage!==next.stage)character.poke(now,3,0)
  }catch{}finally{setTimeout(poll,950)}
 }
 poll()
 function loop(wall){
  requestAnimationFrame(loop)
  if(!first&&wall-then<(eco?77:32))return
  const dt=Math.min(.1,(wall-then)/1000);then=wall;now+=dt
  if(auto&&!naps.active&&desired===index&&jobs.length&&now>heldTill&&(now>=due||!jobs.some(j=>j.i===index))){
   turn=(turn+1)%jobs.length;switchTo(jobs[turn].i);due=now+13
  }
  const job=jobs.find(j=>j.i===index)
  const u=character
  const work=u.working=!!job
  u.taskCue=job?.stage?.startsWith('等待你')?'wait':job?.stage==='遇到错误'?'error':''
  const type=work?'code':(['files','think','watch','think','read','coffee','coffee','files'][index])
  u.seat+=((+work)-u.seat)*(1-Math.exp(-dt*6))
  naps.step(now,mayDoze(job)&&u.seat>.94?[{id:index,key:job.key}]:[],maySleep)
  const frame=naps.frame(index),lid=table.userData.lid
  u.nap(frame)
  lid.rotation.x=.35+.75*frame.lean
  lid.position.y=.787+.135*Math.cos(lid.rotation.x)
  lid.position.z=.57+.135*Math.sin(lid.rotation.x)
  deskAngle+=((work?(naps.active?.phase==='sleep'?.75:naps.active ? .42:1.09):0)-deskAngle)*(1-Math.exp(-dt*6.5))
  u.top.rotation.y=angle+deskAngle;u.heading=u.top.rotation.y
  table.visible=work;table.rotation.y=u.heading
  const eyes=attend(u,residents,now,dt,type,index)
  u.pose(now,type,0,0,u.seat,0,false)
  if(!naps.active){u.neck.rotation.x+=eyes.nod;u.neck.rotation.y+=eyes.turn-.12*u.seat}
  snooze.draw(cam,u,index)
  info.classList.toggle('working',work)
  if(work||now-lastPat<3.2||now<signalUntil){quipTo=0;quipDue=now+8}
  if(talk&&now>=quipDue){
   quip=nextQuip(index);quipTo=now+5.4;quipDue=now+(talk===1?65:23)+Math.random()*9
   u.say(now,2.3)
  }
  const source=job?.sourceName
  const phrase=now<quipTo
  info.classList.toggle('saying',phrase)
  const tooltip=job?source+' · '+job.stage+' · 按住拖动':'按住拖动桌宠'
  if(info.title!==tooltip)info.title=tooltip
  const status=phrase?quip:now<signalUntil?signal:now-lastPat<3.2?line:job?(source&&source!=='Codex'?source+' · ':'')+job.stage:['查书目','发呆','看电影','想事情','翻书','喝茶','喝咖啡','阅读'][index]
  if(info.lastChild.textContent!==status)info.lastChild.textContent=status
  gl.render(scene,cam)
  if(first){first=false;send('ready');document.body.classList.add('welcome');setTimeout(()=>document.body.classList.remove('welcome'),3700)}
 }
 requestAnimationFrame(loop)
}
