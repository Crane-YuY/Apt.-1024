import {customAppearance} from './wardrobe.js'
import {secondaryMotion} from './dynamics.js'
import {bindingFix} from './bindingFix.js'
import * as T from 'three'
import {armSolver,keyboardTarget,leaf,workRhythm,sleeveContact} from './reach.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {mesh,group,box,cyl,soft,material,oval,rod} from './kit'
import {linenMap} from './textures'
import {batch} from './render'
import {embrace} from './embrace'
import {reactionFace} from './reactionFace.js'
import {deskNap} from './deskNap.js'
export const names=['Z.ai','DeepSeek','Grok','Qwen','Kimi','Gemini','ChatGPT','Claude']
const single=globalThis.location?.hash==='#pet'
const loader=new GLTFLoader()
async function decode(i,level){
 const [data,motion]=await window.cabin.mesh(i,level)
 const file=await loader.parseAsync(data,'')
 const {geometry,material}=file.scene.children[0]
 const rig=new Uint8Array(motion)
 if(rig.length!==geometry.attributes.position.count*8)throw new Error('Incompatible skeleton')
 const buf=new T.InterleavedBuffer(rig,8)
 geometry.setAttribute('skinIndex',new T.InterleavedBufferAttribute(buf,4,0,false))
 geometry.setAttribute('skinWeight',new T.InterleavedBufferAttribute(buf,4,4,true))
 bindingFix(geometry,i)
 material.map.anisotropy=4
 return {geometry,material}
}
const assets=[],loading=[]
export function prepareResident(i){
 if(assets[i])return null
 if(!loading[i]){
  loading[i]=decode(i,'room').then(m=>{assets[i]=m}).finally(()=>{loading[i]=null})
 }
 return loading[i]
}
// Two simultaneous loads cap the decoding peak. The pet only loads its chosen resident.
export const loaded=(async()=>{
 if(single)return
 for(let i=0;i<names.length;i+=2)await Promise.all([prepareResident(i),prepareResident(i+1)])
})()
// A cancelled pet line-up can finish decoding after its replacement. Never
// evict a model still displayed or awaited by the latest request.
export function prunePetModels(current,next){
 if(!single)return
 for(let i=0;i<assets.length;i++){
  if(!assets[i]||current.includes(i)||next.includes(i))continue
  dispose(assets[i]);assets[i]=null
 }
}
function dispose({geometry,material}){
 geometry.dispose()
 for(const t of new Set([material.map,material.normalMap,material.metalnessMap,material.roughnessMap])){
  t?.dispose();t?.image?.close?.()
 }
 material.dispose()
}
function quilt(p){
 const root=group(p)
 const cover=linenMap.clone();cover.repeat.set(3,3)
 const shade=material(0xe8dfd3,{map:cover,bumpMap:cover,bumpScale:.0015,side:T.DoubleSide})
 const blanket=material(0xada785,{map:cover,bumpMap:cover,bumpScale:.001,side:T.DoubleSide})
 function layer(start,end,color,extra){
  const V=[],U=[],ix=[]
  for(let j=0;j<=26;j++)for(let k=0;k<=40;k++){
   const u=k/40,v=j/26,x=(u-.5)*1.56,z=start+(end-start)*v
   const drape=1-T.MathUtils.smoothstep(z,.78,1.12)
   const bulge=(.633-.079*z)*Math.exp(-Math.pow(Math.abs(x)/.606,3.47))*drape
   let y=.645+extra+bulge+.02*Math.cos(x*26+z*1.44)+.014*Math.cos(x*18-3*z)+.006*Math.sin(z*21+x*9)
   V.push(x,y,z+.035*Math.cos(x*7));U.push(u,v)
   let a=j*41+k
   if(j*k)ix.push(a-42,a-1,a,a-42,a,a-41)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(V,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2))
  g.setIndex(ix);g.computeVertexNormals();mesh(root,g,color)
 }
 layer(-.118,1.065,shade,.008);layer(.285,.948,blanket,.023)
 layer(-.148,-.019,shade,.034);layer(.32,.34,shade,.031);layer(.89,.91,shade,.031)
 return root
}
const specs=[
 // neck, rest hand coordinates and crown eye height, relative to the centred soles
 [.945,.276,.547,.042,1.138],[.835,.337,.506,.027,.999],
 [.835,.306,.464,.044,1.048],[.928,.308,.516,.021,1.129],
 [.917,.274,.473,.035,1.125],[.892,.302,.467,.019,1.071],
 [.808,.291,.455,.115,1.030],[.940,.335,.542,.038,1.147]
]
const pi=Math.PI, {sin,cos,pow}=Math
function bone(parent,name,x=0,y=0,z=0){
 const b=new T.Bone();b.name=name;b.position.set(x,y,z);parent.add(b);return b
}
function props(hip,neck,i){
 const book=group(hip)
 for(const s of [-1,1]){
  const board=group(book,s*.100,0,.006,-s*.34)
  box(board,i===7?0x9d412c:0x253455,0,0,0,.211,.239,.021,.008)
  box(board,0xfff3da,0,0,-.019,.198,.226,.024,.005)
  box(board,'brass',0,.012,.012,.093,.052,.003)
  for(let k=0;k<4;k++)box(board,0x765545,0,.072-.03*k,-.0315,.152,.005,.002)
 }
 batch(book)
 const cup=group(hip)
 cyl(cup,0xfdf2e4,0,0,0,.059,.042,.124,26)
 cyl(cup,0x603527,0,.062,0,.051,.051,.003,26)
 mesh(cup,new T.TorusGeometry(.038,.009,8,18),0xfdf2e4,.062,.002,0)
 const pencil=group(hip)
 rod(pencil,0xb5783c,[0,-.069,.056],[0,.086,-.083],.009,10)
 rod(pencil,0x333235,[0,-.069,.056],[0,-.079,.066],.005,8)
 const pin=group(hip)
 rod(pin,0x884c2d,[-.216,0,0],[.216,0,0],.014,12)
 rod(pin,0xd79353,[-.124,0,0],[.124,0,0],.044,24)
 const mask=group(neck,0,.209,.301)
 if(i===4){
  for(let s of [-1,1]){
   const l=group(mask,.11*s,0,-.01,-s*.32)
   oval(l,0xc3bedf,0,0,0,.16,.11,.055)
   oval(l,0x33305e,0,0,.008,.145,.091,.057)
   for(const q of [-1,1])rod(l,0xe8dcab,[q*.035,0,.064],[0,-.012,.064],.004)
   rod(mask,0x47406a,[s*.235,0,-.063],[s*.30,.005,-.183],.017)
  }
  batch(mask)
 }
 const duvet=!single&&i===4?quilt(hip.parent.parent):null
 return {book,cup,pencil,mask,duvet,pin}
}
export function createResident(parent,i){
 const top=group(parent),rig=group(top)
 top.name=names[i]
 const [ny,hx,hy,hz,eye]=specs[i]
 const shadow=soft(top,0,.041,0,1.24,1,.64)
 const heel=soft(top,0,.04,.03,.59,.42,.58)
 const sel=mesh(top,new T.RingGeometry(.436,.45,72),new T.MeshBasicMaterial({color:0xffe8a7,transparent:true,opacity:.86,side:2}),0,.043,0)
 sel.rotation.x=-pi/2
 const hip=bone(rig,'hips',0,.54),torso=bone(hip,'chest',0,.098),neck=bone(torso,'head',0,ny-.638,-.048)
 const head=group(neck,0,eye-ny+.112,-.016)
 const arms=[-1,1].map(s=>{
  const upper=bone(torso,'arm'+s,s*.154,ny-.736,.005)
  const lower=bone(upper,'elbow'+s,s*(hx-.154)*.55,(hy-ny+.098)*.48,hz*.36)
  return {s,upper,lower,rest:lower.position.clone()}
 })
 const feet=[-1,1].map(s=>bone(hip,'foot'+s,.087*s,-.229,0))
 const skirt=bone(hip,'skirt',0,-.032,0),hair=bone(torso,'hair',0,ny-.638,-.207),tail=bone(hip,'tail',0,-.03,-.224)
 const joints=[hip,torso,neck,...arms.flatMap(a=>[a.upper,a.lower]),...feet,skirt,hair,tail]
 const body=new T.SkinnedMesh(assets[i].geometry,assets[i].material)
 body.name=names[i]+' · GLB';body.frustumCulled=false
 rig.add(body);top.updateMatrixWorld(true)
 body.bind(new T.Skeleton(joints))
 const {book,cup,pencil,mask,duvet,pin}=props(hip,neck,i)
 const express=reactionFace(body,i)
 const doze=deskNap(i,neck,ny)
 const gesture={start:-100,variant:0,az:0}
 // Keep the pose at the last rendered frame. A second tap can arrive during
 // any part of a blink or the return from a hug.
 const active=new Float32Array(10),from=new Float32Array(10)
 function poke(t,variant,az){
  from.set(active)
  gesture.start=t;gesture.variant=variant;gesture.az=az
 }
 let began=-10,duration=0
 function say(t,seconds){began=t;duration=seconds}
 const wave=(t,a,b,c,d)=>T.MathUtils.smoothstep(t,a,b)*(1-T.MathUtils.smoothstep(t,c,d))
 const {hold,fit}=embrace(torso,neck,i,ny,eye,body)
 const secondary=secondaryMotion(body,i,top)
 let detailed=null,queued=false,wanted=false,timer
 function swap(asset){
  body.geometry=asset.geometry;body.material=asset.material
  body.boundingBox=body.boundingSphere=null
  fit()
 }
 function detail(enable,redraw){
  if(!body.visible)enable=false
  wanted=enable;clearTimeout(timer)
  if(!enable){
   if(detailed){swap(assets[i]);dispose(detailed);detailed=null}
   return
  }
  if(detailed||queued)return
  timer=setTimeout(async()=>{
   queued=true
   try{
    const asset=await decode(i,'close')
    if(wanted){swap(asset);detailed=asset;redraw()}
    else dispose(asset)
   }catch(err){console.warn('近景资源载入失败，保留全景模型',err)}
   finally{queued=false}
  },160)
 }
 const hand=new T.Vector3()
 const solve=armSolver(arms,torso,i,hx,hy,hz)
 const contact=sleeveContact(body,torso,hip)
 const flip=leaf(book)
 let waking=0,lastTime=-10,gait=0,leanAmount=0,previous='',entryTime=-10
 function pose(t,type,pace,step,seat,sleep,focus){
  const still=type==='model',w=still?0:1
  const nap=doze.sample(still,t)
  const dt=Math.max(0,t-lastTime)
  const reset=still||!previous||previous==='model'||dt>.48
  if(type!==previous)entryTime=reset?t-1:t
  const settle=T.MathUtils.smoothstep(t-entryTime,.07,.36)
  const follow=reset?1:1-Math.exp(-dt*16)
  gait+=((still?0:pace)-gait)*follow
  if(gait<.0001)gait=0
  pace=gait;previous=type;lastTime=t
  const rhythm=workRhythm(i,t),m=body.userData.attention
  const shift=m?.work??(m?.wait?'wait':'')
  if(m?.wait||shift==='test'||shift==='trouble'){rhythm.review=1;rhythm.pointer=0}
  else if(shift==='browse'){rhythm.pointer=.98;rhythm.review=0}
  else if(shift==='type'){rhythm.speed*=1.28;rhythm.pointer*=.24;rhythm.review*=.24}
  rhythm.desk=m?.desk

  const age=t-gesture.start,variant=gesture.variant
  const relax=T.MathUtils.smoothstep(age,0,.24)
  const blend=(key,v)=>active[key]=w*(from[key]*(1-relax)+relax*v)
  const raised=blend(0,wave(age,.035,.4,1.89,2.47))*(1-(nap?.closed||0))
  const stretch=wave(m?.stretch??100,.06,.87,1.74,2.9)*(1-raised)
  const greet=wave(m?.greet??100,.02,.32,1.04,1.55)*(1-raised)
  const paddle=shift==='wait'?settle*(1-raised):0
  if(m?.sign)m.sign.visible=paddle>.05
  const surprise=variant===2||variant===3,shy=variant===0
  const phase=age*(1+(.025*cos(i*2.9)))
  const reflex=surprise?wave(phase,.03,.137,.17,.34):
   shy?Math.max(wave(phase,.04,.185,.62,.885),wave(phase,1.13,1.23,1.27,1.46)):
   wave(phase,.088,.31,1.32,1.65)
  // Stagger the residents' quiet blinks. No extra blink during a reaction.
  const local=t+i*2.804,interval=4.61+.56*cos(2.29*i)
  const blinkAt=local%interval-.56*sin(Math.floor(local/interval)*2.398+i)-2.85
  const blink=age>2.65&&sleep<.18?wave(blinkAt,0,.114,.149,.322):0
  const lids=active[1]=w*T.MathUtils.lerp(from[1],Math.max(blink,reflex),T.MathUtils.smoothstep(age,0,.117))
  const curve=blend(2,surprise?.04:shy?.135+.31*wave(phase,.44,.86,1.88,2.14):wave(phase,0,.24,1.69,2.04))
  const blush=blend(3,wave(age,.12,.53,1.67,2.52)*(surprise?.64:.95))
  const glow=blend(4,wave(phase,surprise?.21:.59,surprise?.46:1.06,1.73,2.28)*(surprise?.94:.47))
  const smile=blend(5,wave(phase,.09,.44,1.46,2.15)*(shy?.28:surprise?.12:.91))
  const syllable=dt=>(.5+.5*sin(dt*17+i+.67*sin(5*dt)))*(.66+.34*cos(8*dt))
  const lips=blend(6,wave(phase,.09,.3,1.46,1.98)*(.06+.37*syllable(phase)+(surprise?.22:0)))
  const voice=wave(t-began,0,.09,duration-.17,duration)*(.63*syllable(t-began)-.18)
  express(lids,curve,blush,glow,smile,(lips+w*voice*(1-raised))*(i===2?.47:1),nap)
  const talk=sin(1.98*t+i*1.2)*w,turn=cos(1.38*t+i*1.1)*w
  const read=type==='read'||type==='files',typeKeys=type==='code',plan=type==='note'
  const think=type==='think',coffee=type==='coffee',search=type==='search',cook=type==='cook'
  const beat=sin(step)*pace,awake=1-sleep
  const sip=coffee?pow(Math.max(0,sin(.98*t+i+.44)),3):0
  const check=typeKeys?rhythm.review:0
  const atDesk=typeKeys||plan
  const leanGoal=atDesk?.073-.052*check:read?.042+.02*rhythm.turn:0
  leanAmount+=(leanGoal-leanAmount)*follow
  const lean=leanAmount
  const swing=cos(step)*pace
  const settling=seat*(1-seat)*4

  const lift=atDesk?.081:read?.125:coffee?.119:.142
  const seatedHead=typeKeys?.054:0
  hip.position.set(.019*beat,.54+.025*w+.022*beat*beat-.028*settling+(.343+.006*talk)*sleep+seat*lift+(cook?.202:0),.259*sleep+(type==='watch'?.195:think?.147:atDesk?.026:.067)*seat)
  hip.rotation.set(-sleep*1.533,0,0)
  torso.rotation.set(.013*talk+pace*.051+lean*awake+.081*settling,.033*turn*(1+Number(search))+.071*beat,.022*beat+.009*turn)
  const wakeTarget=i===4&&sleep>.8&&(body.userData.attention?.rest??1)<.2?1:0
  waking=still?0:T.MathUtils.lerp(waking,wakeTarget,1-Math.exp(-dt*5))
  torso.rotation.x+=sleep*waking*.33
  torso.scale.y=1+.005*talk
  if(stretch>0){
   torso.rotation.x-=.115*stretch
   torso.rotation.z+=.049*stretch*sin(m.stretch*2.8)
   neck.rotation.x-=.09*stretch
  }
  const deskSide=m?.desk==null?(i===2||i===5?1:-1):m.desk%3===2?1:-1
  neck.rotation.set(.027*turn+Number(read)*(.131+.027*rhythm.turn)+seatedHead-.062*check-.079*sip-(focus&& !still?.071*awake:0),(.096+Number(think)*.235)*sin(.82*t+i)*w+.13*sleep+.081*check+(focus&&typeKeys?deskSide*(.197+.074*turn):0),.038*talk+.023*beat)
  neck.rotation.y+=read?.056*sin(t*2.18+i):typeKeys?-.082*rhythm.pointer:0
  neck.rotation.z-=.015*beat
  neck.rotation.x+=sleep*waking*.16
  neck.rotation.y+=sleep*waking*.19
  if(t-began<duration&&!still&&sleep<.2&&!typeKeys&&!pace){
   const nod=wave(t-began,0,.24,duration-.35,duration)
   neck.rotation.x+=nod*(.04*sin(8.2*(t-began))-.046)
   neck.rotation.z+=nod*.048*sin(3.8*(t-began)+i)
   torso.rotation.y+=nod*.046*sin(4*(t-began))
  }
  if(raised){
   const look=gesture.az-top.rotation.y
   const turnTo=T.MathUtils.clamp(Math.atan2(sin(look),cos(look)),-.36,.36)*awake
   const bounce=blend(7,sin(6.1*age)*Math.exp(-age*1.11))
   hip.position.y+=raised*(.063*bounce-.014)*awake
   torso.rotation.x-=raised*(lean+.065)*awake
   torso.rotation.y+=turnTo*raised*.48
   neck.rotation.x+=raised*(-.072+.16*bounce+.163*sleep-neck.rotation.x)
   neck.rotation.y+=raised*(blend(8,turnTo*.61+.054*sin(6*age)*Math.exp(-age*.55))-neck.rotation.y)
   neck.rotation.z+=raised*(blend(9,(variant===1?.127:surprise?-.104:.058)+.052*sin(6.8*age+.3*i)*Math.exp(-age*.65))-neck.rotation.z)
  }
  if(nap)doze.settle(hip,torso)
  hair.rotation.set(.024*talk+.072*pace+sleep*.105,neck.rotation.y*.52,.064*beat+.015*turn)
  tail.rotation.y=.102*talk+.095*beat
  tail.rotation.x=-.081*turn-.074*pace
  if(i===6){
   // Keep the free loop behind the hem as the dress swings forward to sit.
   tail.rotation.x=.068*seat-.028*turn+.018*pace
   tail.rotation.y=.042*talk+.036*beat-.026*seat
   tail.rotation.z=-.022*talk-.036*beat-.078*seat
  }
  skirt.rotation.set(-.50*seat,.055*beat,.031*beat)
  skirt.scale.set(1-.025*seat,1-.21*seat,1-.125*seat)
  skirt.position.z=.025*seat
  for(let k=0;k<2;k++){
   const leg=feet[k],s=k*2-1
   const knee=Math.max(0,s*swing)
   leg.rotation.set(-.38*beat*s-.28*seat+.23*knee,0,.023*beat)
   leg.position.set(.087*s,-.229+.072*knee+.032*seat,(type==='watch'?.369:think?.31:.236)*seat+.048*beat*s)
  }
  mask.visible=i===4&&sleep>.42&&raised<.46&&(body.userData.attention?.rest??1)>.35
  if(mask.visible)mask.position.y=.209+.224*raised
  if(duvet){duvet.visible=sleep>.79;const fold=Math.max(raised,.72*waking);duvet.scale.z=1-.29*fold;duvet.position.z=.31*fold}
  shadow.visible=!still&&sleep<.16;heel.visible=shadow.visible&&seat<.2
  sel.visible=focus&&!still&&sleep<.21
  const propScale=settle*(1-T.MathUtils.smoothstep(Math.max(raised,paddle,greet,stretch),0,.36))
  book.visible=read&&propScale>.015
  book.scale.setScalar(propScale)
  book.position.set(0,.213+.009*talk+.029*seat,.364)
  book.rotation.set(-.58+.04*turn,.022*talk-.032*rhythm.turn,-.04*talk)
  flip(rhythm.page,rhythm.turn)
  cup.visible=coffee&&propScale>.015;pencil.visible=plan&&propScale>.015
  cup.scale.setScalar(propScale);pencil.scale.setScalar(propScale)
  const roll=.536+.056*sin(t*2.73)
  pin.visible=cook
  pin.position.set(0,.254,roll);pin.rotation.x=roll/.044
  if(cook&&raised){
   pin.position.set(0,.254-raised*.01,roll+raised*(.587-roll))
  }
  if(i===1&&!still){
   const dz=top.position.z-4.43,dx=top.position.x+9.94
   const pad=1-T.MathUtils.smoothstep(Math.hypot(dz,dx),.31,.57)
   shadow.position.y=heel.position.y=sel.position.y=.041+.201*pad
   if(!cook)hip.position.y+=.201*pad
  }
  for(const a of arms){
   const {s}=a
   let action=true
   // Hand targets are expressed in the pelvis frame. World-anchored objects
   // use the real surface height after root bounce and chair compression.
   if(typeKeys){
    keyboardTarget(hand,s,i,t,rhythm,hip)
    if(nap)doze.hands(hand,s,hip)
   }
   else if(read){
    const touch=s===-1?rhythm.turn:0
    hand.set(.196*s+.075*touch,-.043+.112*touch,.014-.055*touch)
      .applyQuaternion(book.quaternion).add(book.position)
   }else if(plan){
    const stroke=sin(t*4.8+i)
    const x=s===1?.113+.038*stroke+.021*sin(2.7*t):-.147
    const z=s===1?.44+.018*sin(t*9)+.013*turn:.393
    const surface=(m?.sketch??i===3)?.866-(.74-z)*.23:.778
    const y=surface+(s===1?.068+.008*Math.max(0,sin(t*6)):.042)
    hand.set(x,y,z).sub(hip.position)
    if(s===1){
     pencil.position.copy(hand);pencil.position.z+=.001
     pencil.rotation.set(.016*sin(t*5),.078*stroke,-.095+.09*stroke)
    }
   }else if(search&&s===1)hand.set(.203,.303+.092*talk,.317+.04*turn)
   else if(cook)hand.set(.163*s,.266,roll)
   else if(coffee&&s===1){
    hand.set(.204-.059*sip,.148+.111*sip,.285+.081*sip)
    cup.position.set(hand.x-.087,hand.y+.010,hand.z+.019)
    cup.rotation.x=-.34*sip
   }else if(think&&s===1)hand.set(.167,.297+.026*talk,.23)
   else action=false
   const liftHand=Math.max(stretch,s===1?Math.max(greet,paddle):0)
   if(liftHand>.001){
    if(!action)hand.set(hx*s,hy-.54,hz)
    action=true
    if(greet&&m.palmGoal&&s===1){
     const x=hand.x,y=hand.y,z=hand.z
     hip.worldToLocal(hand.copy(m.palmGoal))
     hand.x=x+(hand.x-x)*liftHand;hand.y=y+(hand.y-y)*liftHand;hand.z=z+(hand.z-z)*liftHand
    }else{
     const x=stretch>0?.43*s:.429+.043*sin(t*8)
     const y=stretch>0?.594:.448+.032*sin(t*7)
     hand.x+=(x-hand.x)*liftHand;hand.y+=(y-hand.y)*liftHand
     hand.z+=((stretch>0?.061:.292)-hand.z)*liftHand
    }
    if(s===1&&m?.sign?.visible){
     m.sign.position.copy(hand);m.sign.rotation.z=-.37+.084*sin(t*6)
     m.sign.scale.setScalar(paddle)
    }
   }
   solve(a,t,type,action?hand:null,pace,beat,turn)
  }
  hold(arms,age,raised,variant)
  if(body.visible)contact(typeKeys?T.MathUtils.smoothstep(seat,.04,.39):0,false)
  secondary(t,type,pace,seat,sleep,raised,beat)
 }
 const wardrobe=customAppearance(i,rig,body,()=>assets[i].geometry,ny,detail)
 // Retain the small rig, props and interaction state when cycling desktop pets.
 // Rebind the matching sleeve patch before fitting a custom outfit.
 function petVisible(on){
  if(!single||top.visible===on)return
  top.visible=on
  if(on){
   swap(assets[i])
   wardrobe.refreshCustom()
  }else{
   detail(false)
   wardrobe.releaseCustom()
   body.geometry=body.material=null
   rig.getObjectByName('内衬').geometry=null
   body.skeleton.dispose()
  }
 }
 return {top,hip,neck,head,body,detail,pose,poke,say,petVisible,nap:doze.nap,...wardrobe}
}
