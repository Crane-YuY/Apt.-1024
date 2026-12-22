import {Vector3,MathUtils,Group,Mesh,MeshBasicMaterial,CylinderGeometry,BoxGeometry,DoubleSide,SphereGeometry} from 'three'
const {clamp,smoothstep}=MathUtils
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const hit=new Vector3()
const pointer={until:-1,x:0,y:0,u:-1}
// The paddle moves with the wrist, independent of HUD scale or bubble visibility.
function requestPaddle(hip){
 const root=new Group()
 function part(geometry,color,x,y,z,a=0){
  const o=new Mesh(geometry,new MeshBasicMaterial({color,side:DoubleSide}))
  o.position.set(x,y,z);o.rotation.z=a;root.add(o)
 }
 part(new CylinderGeometry(.012,.014,.38,10),0xbb8656,0,.135,0)
 for(const [r,z,c] of [[.173,.02,0xf9e6b5],[.148,.026,0xcf6133]]){
  const g=new CylinderGeometry(r,r,z,32);g.rotateX(Math.PI/2);part(g,c,0,.342,0)
 }
 for(const z of [-.016,.016]){
  part(new BoxGeometry(.036,.118,.009),0xfffcf4,0,.378,z)
  part(new BoxGeometry(.038,.038,.009),0xfffcf4,0,.275,z,Math.PI/4)
 }
 root.name='请确认';root.visible=false;hip.add(root)
 return root
}
function worryDrop(head){
 const geom=new SphereGeometry(1,12,10)
 const p=geom.attributes.position
 for(let i=0;i<p.count;i++){
  const y=p.getY(i),pinch=1-.67*y
  p.setXYZ(i,p.getX(i)*pinch,y+.33*y*y,p.getZ(i)*pinch)
 }
 geom.computeVertexNormals()
 const bead=new Mesh(geom,new MeshBasicMaterial({color:0x76cef5,opacity:.86,transparent:true,depthWrite:false}))
 const shine=new Mesh(new SphereGeometry(.22,8,6),new MeshBasicMaterial({color:0xfcffff}))
 shine.position.set(-.37,.33,.79);bead.add(shine)
 bead.name='冷汗';head.add(bead)
 return bead
}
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
 if(u.workAction==='test'){x=.46*Math.sin(t*2.8);y=.16;widen=.29;brow=.2}
 if(u.workAction==='browse'){x=.5*Math.sin(t*1.86);y=.2-.38*((t*.5)%1);nod=.016*Math.sin(t*2.7)}
 if(u.taskCue==='wait'){
  y=.71;x=.2;turn=.13;nod=-.108;brow=.74;widen=.67
  if(!u.trip&&!a.sign)a.sign=requestPaddle(u.hip)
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
 if(a.sign&&(!a.wait||u.trip))a.sign.visible=false
 const worried=u.taskCue==='error'&&(u.working||t<u.cueUntil)
 if(worried&&!a.drop)a.drop=worryDrop(u.head)
 if(a.drop){
  const f=((t-(u.errorAt??0))%1.95)/1.95
  a.drop.visible=worried&&f<.86
  if(a.drop.visible){
   const size=smoothstep(f,0,.13)*(1-smoothstep(f,.56,.86))
   a.drop.position.set(.454+.035*f,.125-.46*f*f,.282)
   a.drop.rotation.z=-.21
   a.drop.scale.set(.044*size,.074*size,.04*size)
  }
 }
 const awake=1-sleeping
 const eyes=1-Math.exp(-dt*18),head=1-Math.exp(-dt*6.4)
 a.x+=(x*awake-a.x)*eyes;a.y+=(y*awake-a.y)*eyes
 a.turn+=(turn*awake-a.turn)*head;a.nod+=(nod*awake-a.nod)*head
 a.brow+=(brow*awake-a.brow)*head;a.widen+=(widen*awake-a.widen)*head
 a.smile+=(smile*awake-a.smile)*head;a.heat+=(heat*awake-a.heat)*head
 a.rest=sleeping*(1-smoothstep(tapAge,0,.38)*(1-smoothstep(tapAge,1.9,2.52)))
 return a
}
