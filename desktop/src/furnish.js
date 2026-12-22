import * as T from 'three'
import {box,cyl,oval,group,soft,glow} from './kit.js'
import {batch} from './render.js'
import {petPrefs,patrol} from './preferences.js'
import {anchors,layouts,readPack} from './layout-pack.js'

function furniture(id,p,pieces){
 const g=group(p)
 soft(g,0,.008,0,.98,.83,.45)
 const feet=(y,w=.22,d=.16)=>{
  for(const x of [-w,w])for(const z of [-d,d])cyl(g,'darkwood',x,y/2,z,.025,.02,y,10)
 }
 if(id==='shelf'){
  feet(.115)
  for(const s of [-1,1])box(g,'wood',s*.303,.677,0,.04,1.16,.364,.01)
  box(g,'darkwood',0,.675,-.165,.59,1.12,.022)
  for(let r=0;r<4;r++){
   const y=.119+r*.38
   box(g,'wood',0,y,0,.65,.045,.37,.011)
   if(r===3)break
   for(let i=0;i<7;i++){
    const c=[0x587074,0xd1b689,0xb36649,0x644439,0xf5dfba][(r*3+i)%5]
    const h=.209+.023*((i+r)%4),x=-.224+i*.072
    box(g,c,x,y+.022+h/2,.01,.061,h,.228,.005)
    box(g,'brass',x,y+.063,.126,.05,.008,.004)
   }
  }
  cyl(g,'brass',0,1.306,0,.147,.165,.036)
  oval(g,0x829794,0,1.43,0,.125,.115,.125)
 }else if(id==='light'){
  cyl(g,'black',0,.042,0,.218,.234,.07,28)
  cyl(g,'brass',0,.793,0,.021,.021,1.47)
  cyl(g,'light',0,1.36,0,.183,.289,.384,32)
  for(const s of [1,-1])cyl(g,'brass',0,1.36+s*.19,0,s===1?.187:.29,s===1?.187:.29,.016,32)
  glow(g,0,1.235,0,1.66,.45)
 }else if(id==='stool'){
  feet(.23,.17,.17)
  cyl(g,'wood',0,.218,0,.29,.26,.102,24)
  cyl(g,0x628279,0,.337,0,.314,.318,.161,32)
  oval(g,0x799989,0,.42,0,.314,.058,.314)
 }else if(id==='vinyl'){
  feet(.18)
  box(g,'darkwood',0,.4,0,.69,.476,.45,.03)
  for(let i=-1;i<=1;i++)box(g,'wood',i*.215,.418,.224,.19,.39,.04,.012)
  box(g,0x322f2a,0,.676,0,.612,.087,.408,.025)
  cyl(g,0x171919,-.055,.736,0,.192,.192,.03,36)
  cyl(g,0xd07b5b,-.055,.756,0,.066,.066,.01,26)
  const arm=box(g,'brass',.18,.77,0,.019,.019,.269)
  arm.rotation.y=-.38
 }else if(id==='vase'){
  feet(.76,.14,.14)
  cyl(g,'wood',0,.764,0,.303,.29,.057,32)
  oval(g,0x7ea3a0,0,.95,0,.17,.19,.17)
  cyl(g,0x8aafac,0,1.124,0,.082,.092,.131,20)
  for(let i=-2;i<=2;i++){
   const stem=cyl(g,'leaf',i*.045,1.294,0,.006,.006,.43,7)
   stem.rotation.z=-.241*i
   for(let j=0;j<5;j++)oval(g,[0xffeee0,0xe49a60][i&1],i*.09+.051*Math.cos(j*1.26),1.495-i*i*.01,.053*Math.sin(j*1.26),.046,.048,.046)
  }
 }else if(id==='custom'){
  const materials=new Map()
  for(const [shape,x,y,z,w,h,d,color] of pieces){
   if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.78}))
   const mat=materials.get(color)
   if(shape==='box')box(g,mat,x,y,z,w,h,d)
   else if(shape==='ball')oval(g,mat,x,y,z,w/2,h/2,d/2)
   else cyl(g,mat,x,y,z,w/2,w/2,h,24).scale.z=d/2
  }
  g.userData.discard=()=>{for(const m of materials.values())m.dispose()}
  return g
 }
 return batch(g)
}
export function furnishing(env,invalidate){
 let pack
 try{pack=readPack(petPrefs('decor',null))}catch{pack={schema:1,slots:layouts.原木.slice(),pieces:[]}}
 const sites=new Map()
 env.traverse(o=>{
  if(!o.userData.plantSite)return
  const i=anchors.findIndex(([, ,x,z])=>x===o.position.x&&z===o.position.z)
  if(i!==-1)sites.set(i,o)
 })
 const points=anchors.map(([, ,x,z,yaw],i)=>{
  const original=sites.get(i)
  if(!original)throw Error('家具位置缺失 '+i)
  const socket=group(original.parent,x,original.position.y,z,yaw)
  socket.userData.dynamic=true
  batch(original);original.userData.dynamic=true
  return {socket,cache:new Map([['plant',original]])}
 })
 function show(){
  for(const [i,{socket,cache}] of points.entries()){
   const id=pack.slots[i]
   for(const [key,item] of cache){
    item.visible=key===id
    if(key==='custom'){item.userData.discard();item.removeFromParent();cache.delete(key)}
   }
   if(id!=='clear'&&!cache.has(id))cache.set(id,furniture(id,socket,pack.pieces))
  }
 }
 show()
 return {get:()=>pack,apply(next){pack=readPack(next);patrol('decor',pack);show();invalidate()}}
}
