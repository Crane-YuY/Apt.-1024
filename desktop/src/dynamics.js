import * as T from 'three'

// The attachments live in bind space, downstream of the arm split. UV seams
// and the lining use the same position/weight function, including at LOD swaps.
const {sin,cos,abs,atan2}=Math
const {clamp}=T.MathUtils
function sm(a,b,x){const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)}
const prepared=new WeakSet()
//              hair root    shoulder    spread   lower    pliancy
const locks=[
 [.96,.35,.265,.42,.87], [.85,.37,.284,.39,.96],
 [1.10,.47,.257,.19,1.14],[.96,.34,.269,.345,.85],
 [.96,.36,.278,.30,.92], [.93,.38,.323,.34,.99],
 [.83,.31,.265,.35,.70], [1.01,.38,.331,.265,1.0]
]
// Tip root and outward direction. Only the free end of each tail moves.
const tips=[
 [.234,.35,-.37,1], [.391,.24,-.26,1], null, null,null,
 [-.32,.18,-.60,-1],[-.393,.15,-.34,-1],null
]

function partition(g,i,base){
 if(prepared.has(g))return
 const {position,skinIndex,skinWeight}=g.attributes
 const ids=skinIndex.array,wt=skinWeight.array,pos=position.array
 const [crown,,,low]=locks[i],tip=tips[i]
 for(let k=0;k<position.count;k++){
  const a=4*k,x=pos[3*k],y=pos[3*k+1],z=pos[3*k+2],u=abs(x),s=Number(x>0)
  let pinned=false,hair=0,skirt=0,tail=0
  for(let j=a;j<a+4;j++){
   if(ids[j]>=12)pinned=true
   if(ids[j]===10)hair=wt[j]/255
   if(ids[j]===9)skirt=wt[j]/255
   if(ids[j]===11)tail=wt[j]/255
  }
  if(pinned)continue
  let joint=-1,weight=0
  // Use a single new influence. Existing torso/arm weights are retained
  // in the transition zone. No vertex will need a second attribute set.
  if(tip){
   const distal=sm(.20,i===1?.56:.49,x*tip[3])
   const tailZone=tail
   weight=distal*tailZone
   joint=base+4
  }
  if(weight<.005){
   // Dragon wings at the shoulder, bat wings on the twin tails, cat ears
   // and whale fins on the head. Avoid the eyes and the face texture.
   let wing=0
   if(i===6)wing=sm(.372,.55,u)*sm(.89,.742,y)*sm(.37,.525,y)*sm(-.395,-.258,z)
   if(i===2)wing=sm(.536,.688,u)*sm(.995,1.127,y)*sm(1.491,1.341,y)
   if(i===0)wing=sm(.424,.57,u)*sm(1.26,1.423,y)
   if(i===1)wing=sm(.50,.64,u)*sm(.776,.89,y)*sm(1.095,.986,y)
   if(i===5)wing=sm(1.41,1.618,y)*sm(.098,.269,u)
   if(wing>.001){
    joint=base+5+s;weight=wing
   }else{
    // The lower locks extend well below the baked hair domain. Include
    // them via the lateral contour while keeping inner shoulder seams fixed.
    let outside=sm(i===2?.39:.32,i===2?.51:.488,u)*sm(.026,-.117,z)*sm(low-.05,low+.092,y)
    if(i===6)outside*=sm(.63,.46,u)*sm(.44,.54,y)
    if(i===1&&x>0)outside*=sm(.66,.49,x)
    if(i===0&&x>0)outside*=sm(.411,.548,y)
    const freeHair=Math.max(hair*.93,outside)*sm(.084,.26,u)*sm(crown+.01,crown-.187,y)
    const hem=skirt*sm(.48,.244,y)*sm(.015,.175,u)*(1-.96*tail)
    if(freeHair>hem){joint=base+s;weight=freeHair}
    else {joint=base+2+s;weight=hem}
   }
  }
  const add=Math.round(255*weight)
  if(add<3)continue
  const order=[a,a+1,a+2,a+3].sort((a,b)=>wt[b]-wt[a])
  const spare=order[3],total=255-wt[spare]
  let remainder=255-add
  for(let j=2;j>=1;j--){
   const v=order[j]
   wt[v]=Math.round(wt[v]*(255-add)/total);remainder-=wt[v]
  }
  wt[order[0]]=remainder;ids[spare]=joint;wt[spare]=add
 }
 skinIndex.needsUpdate=skinWeight.needsUpdate=true
 prepared.add(g)
}

export function secondaryMotion(body,i,top){
 const old=body.skeleton,bones=old.bones.slice(),inverse=old.boneInverses.slice(),base=bones.length
 const [ny,xh,zh,,flex]=locks[i],tail=tips[i]
 const lining=body.parent.children.find(m=>m.isSkinnedMesh&&m!==body&&m.skeleton===old)
 const add=(parent,name,x,y,z)=>{
  const bone=new T.Bone()
  bone.name=name
  bone.position.set(x,y,z).applyMatrix4(body.bindMatrix).applyMatrix4(inverse[parent])
  bones[parent].add(bone);bones.push(bone)
  inverse.push(new T.Matrix4().makeTranslation(-bone.position.x,-bone.position.y,-bone.position.z).multiply(inverse[parent]))
  return bone
 }
 const sides=[-1,1]
 const locksLR=sides.map(s=>add(10,'locks'+s,xh*s,ny,-zh))
 const hemLR=sides.map(s=>add(9,'hem'+s,.122*s,.45,-.04))
 const end=add(11,'tailEnd',...(tail?tail.slice(0,3):[0,.51,-.224]))
 const root=i===6?[.36,.78,-.16]:i===2?[.475,1.211,-.27]:i===5?[.249,1.42,-.17]:i===1?[.415,1.01,-.118]:[.39,1.36,-.11]
 const fins=sides.map(s=>add(i===6?1:2,'fin'+s,s*root[0],root[1],root[2]))
 const rig=new T.Skeleton(bones,inverse)
 body.bind(rig,body.bindMatrix)
 if(lining)lining.bind(rig,lining.bindMatrix)
 old.dispose()
 let current=null,last=-1,yaw=0,nod=0,lean=0,lift=0,touch=0,lastStep=0
 const state=new Float64Array(18),speed=new Float64Array(18)
 // Bounded damped torsion. The limits are in radians and the integration
 // interval stays below 1/100 s even when the compositor drops frames.
 let dt=0
 function spring(j,target,rate,max){
  let v=speed[j],p=state[j]
  target=clamp(target,-max,max)
  const n=Math.ceil(dt*100)
  for(let k=0;k<n;k++){
   const h=dt/n
   v+=((target-p)*rate*rate-v*rate*1.18)*h
   p+=v*h
   if(abs(p)>max){p=clamp(p,-max,max);v=0}
  }
  speed[j]=v;state[j]=p
  return p
 }
 return (t,type,pace,seat,sleep,raised,beat)=>{
  if(body.geometry!==current){
   current=body.geometry
   partition(current,i,base)
   if(lining)partition(lining.geometry,i,base)
  }
  const head=bones[2].rotation
  const heading=top.rotation.y+bones[1].rotation.y+.5*head.y
  const tilt=head.x+bones[1].rotation.x
  const y=bones[0].position.y
  const still=type==='model'
  const reset=last<0||t<last||t-last>.22||still
  dt=reset?0:t-last
  if(reset){state.fill(0);speed.fill(0)}
  const delta=heading-yaw
  const angular=dt?clamp(atan2(sin(delta),cos(delta))/dt,-5,5):0
  const pitch=dt?clamp((tilt-nod)/dt,-3,3):0
  const start=dt?clamp((pace-lean)/dt,-8,8):0
  const up=dt?clamp((y-lift)/dt,-1,1):0
  const pat=dt?clamp((raised-touch)/dt,-4,4):0
  const stride=dt?clamp((beat-lastStep)/dt,-9,9):0
  last=t;yaw=heading;nod=tilt;lean=pace;lift=y;touch=raised;lastStep=beat
  const awake=still?0:1-sleep
  const swish=sin(t*1.846+i*2.1)
  const turn=spring(14,angular,15,4.5)
  const bounce=spring(15,up+.11*pat,20,1)
  const flutter=spring(16,start*.057+pitch*.12,14,.4)
  for(let j=0;j<2;j++){
   const s=j?1:-1,rate=(i===2?9.2:11.2)+s*.87
   const gust=sin(t*(1.63+.11*j)+i*2.37+s*.7)
   // Outward bias when the arms rise. Hair is kept behind the shoulders
   // and the second swing axis is clamped more tightly near a chair.
   const drift=(.05*turn+.018*gust-.03*beat+s*(.034*raised+.063*bounce+.011*pace))*flex
   const roll=spring(j,drift,rate,.129)
   const back=spring(j+2,.024*gust+.024*pace+.021*raised-.041*bounce+.19*flutter-.014*s*turn,rate+.9,.107)
   const sweep=spring(j+4,-.036*turn+.012*s*stride+.015*gust,rate+.5,.11)
   locksLR[j].rotation.set(awake*clamp(back,-.044+.029*raised,.115),awake*sweep,awake*clamp(roll*s,-.062+.054*raised,.119)*s)
   const weight=awake*(1-.75*seat)
   const swing=spring(j+6,-.05*turn-.048*beat+.014*gust,14,.11)
   const flare=spring(j+8,.011+.015*gust+.043*pace+.046*bounce+.014*raised+.01*s*stride,17,.107)
   // The hem lifts outwards rather than dropping through the floor.
   hemLR[j].rotation.set(0,weight*swing,s*weight*Math.max(0,flare))
   const open=spring(j+10,.035*swish+.075*raised+.016*stride-.035*s*turn+.061*bounce,18,.16)
   fins[j].rotation.set(0,awake*s*open,awake*s*(.48*open+.02*gust))
  }
  if(tail){
   const k=i===6?.48:1,side=tail[3]
   const twist=spring(12,-.077*turn+.12*swish+.041*beat+.16*side*raised,9,.235)
   const flick=spring(13,.041+.054*sin(2.75*t+i)+.077*bounce+.081*raised+.007*stride,12,.153)
   end.rotation.set(0,k*awake*twist,k*awake*side*Math.max(-.017,flick))
  }
 }
}
