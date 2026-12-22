import {Vector3,MathUtils} from 'three'
const {clamp,smoothstep}=MathUtils
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const hit=new Vector3()
const pointer={until:-1,x:0,y:0,u:-1}
export function trackEyes(view,camera,people,getFocus){
 const reset=()=>{pointer.u=-1}
 view.addEventListener('pointerleave',reset)
 view.addEventListener('pointerdown',reset)
 view.addEventListener('pointermove',e=>{
  if(e.buttons||e.pointerType==='touch'){reset();return}
  const id=getFocus()
  if(id<0)return
  const u=people[id],az=Math.atan2(camera.position.x-u.top.position.x,camera.position.z-u.top.position.z)
  if(Math.abs(wrap(az-u.heading))>1.42){reset();return}
  u.head.getWorldPosition(hit).project(camera)
  const x=e.clientX-(1+hit.x)*innerWidth*.5
  const y=(1-hit.y)*innerHeight*.5-e.clientY
  const radius=Math.max(58,innerWidth/(camera.right-camera.left)*.69)
  pointer.x=clamp(x/radius,-1,1)
  pointer.y=clamp(y/radius,-1,1)
  pointer.u=id
  pointer.until=performance.now()+1780
 },{passive:true})
}
export function attend(u,people,t,dt,type,focus){
 const info=u.body.userData
 const a=info.attention??={x:0,y:0,brow:0,widen:0,smile:0,heat:0,rest:0,turn:0,nod:0,side:0}
 const friend=people[u.chatWith]
 const tapAge=t-(u.patAt??-30)
 const paused=tapAge<2.55
 const sleeping=smoothstep(u.sleep,.18,.84)
 const shy=paused&&u.patKind===0
 const cross=paused&&u.patStreak>=2
 const active=focus===u.i&&u.i===pointer.u&&pointer.until>performance.now()&&!paused
 const drift=t*(.89+.03*u.i)+u.i*3.14
 const scan=.5+.5*Math.sin(drift*.62)
 let x=.19*Math.sin(drift),y=.075*Math.cos(1.5*drift),turn=0,nod=0
 let brow=0,widen=0,heat=0,smile=0
 if(type==='read'||type==='files'||type==='note'){
  const row=(t*.84+u.i*.083)%1
  x=.55*(smoothstep(row,0,.84)-.5)-.55*smoothstep(row,.84,1)
  y=-.68+.14*Math.cos(drift*.76)
  brow=-.18
 }else if(type==='code'){
  const keys=scan<.16
  x=.32*Math.sin(.72*drift)+.08*Math.sin(drift*5)
  y=keys?-.78:.18
  nod=keys?.062:-.019
  brow=keys?-.29:-.07
 }else if(type==='think'||type==='search'){
  x=.53*Math.sin(.67*drift);y=type==='think'?.54:.23*Math.cos(drift)
  brow=.33;widen=.24
 }else if(type==='cook'){
  y=-.63;x=.27*Math.sin(t*3.5)
 }else if(type==='coffee'){
  y=-.31;smile=.34
 }
 if(friend){
  const dx=friend.top.position.x-u.top.position.x,dz=friend.top.position.z-u.top.position.z
  const angle=wrap(Math.atan2(dx,dz)-u.heading)
  x=clamp(angle*1.45,-.83,.83)
  y=clamp((u.seat-friend.seat)*.16,-.28,.28)
  turn=clamp(angle*.56,-.21,.21)
  nod=-y*.12
  smile=.57;heat=.17
 }
 if(u.taskCue==='wait'){
  y=.71;x=.2;turn=.13;nod=-.108;brow=.74;widen=.67
 }else if(u.taskCue==='error'&&(u.working||t<u.cueUntil)){
  brow=-.84;nod=.091;turn=Math.cos(t*6)*.092;y=-.23;smile=-.45
 }
 if(active){
  x=pointer.x*.83;y=pointer.y*.78
  turn=x*.155;nod=-y*.115
  widen=.34;brow=.28;smile=.4
 }else if(paused){
  x=shy?-.58:.1;y=shy?-.44:.35
  brow=cross?-.96:shy?.55:u.patKind===2?.92:.18
  widen=u.patKind===2?.82:0
  heat=cross?.74:.21
  smile=cross?-.29:0
 }
 a.wait=u.taskCue==='wait'
 const awake=1-sleeping
 const eyes=1-Math.exp(-dt*18),head=1-Math.exp(-dt*6.4)
 a.x+=(x*awake-a.x)*eyes;a.y+=(y*awake-a.y)*eyes
 a.turn+=(turn*awake-a.turn)*head;a.nod+=(nod*awake-a.nod)*head
 a.brow+=(brow*awake-a.brow)*head;a.widen+=(widen*awake-a.widen)*head
 a.smile+=(smile*awake-a.smile)*head;a.heat+=(heat*awake-a.heat)*head
 a.rest=sleeping*(1-smoothstep(tapAge,0,.38)*(1-smoothstep(tapAge,1.9,2.52)))
 return a
}
