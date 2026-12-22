import {garden} from './garden.js'
import {floorMap} from './textures.js'
import * as T from 'three'
import {group,box,mesh,material,random,mats,glow,plant,rug,soft,rod,canvas} from './kit'
import {createOffice} from './office'
import {createArchive} from './archive'
import {createRest} from './rest'
import {calendar} from './routine.js'

const r=random(1713),j=()=>r()-.5,PI=Math.PI
const trim=0x4f463d, plaster=0xe8ddcc, windowFrame=0x3a3836
function surface(){
 const f=material(0xfff9f5,{map:floorMap,bumpMap:floorMap,bumpScale:.004,roughness:.62})
 return f
}
function perimeter(house){
 const walls=[]
 const strings=[]
 let festive=false,nextCalendar=0
 function celebrate(){
  const day=calendar(new Date()),today=!!day.festival||day.birthday>=0
  if(festive===today)return
  festive=today
  for(const entry of strings){
   const {frame,height,width,mid,z}=entry
   if(!entry.lights){
    const root=entry.lights=group(frame,mid,height-.105,z-Math.sign(z)*.077)
    const span=width*.487
    const lights=[0xe98568,0xffdf9b,0xa7dbca,0xffba91].map(color=>new T.MeshBasicMaterial({color}))
    const led=new T.SphereGeometry(.058,8,6)
    let previous
    for(let j=0;j<=16;j++){
     const x=span*(j/8-1),y=-.24*Math.sin(PI*j/16)**2
     const p=[x,y,0]
     if(previous)rod(root,0x54483a,previous,p,.009,6)
     previous=p
     if(j>0&&j<16){
      mesh(root,led,lights[j%4],x,y-.046,0)
      if(j%4===0){
       rod(root,0x9d7347,p,[x,y-.17,0],.008,5)
       const star=mesh(root,new T.OctahedronGeometry(.128),lights[1],x,y-.265,0)
       star.scale.set(.68,1,.5)
      }
     }
    }
   }
   entry.lights.visible=festive
  }
 }
 // Keep the walls in front of a followed resident low enough to see past.
 function section(g,x1,z1,x2,z2,h){
  if(h<1.3)return
  g.userData.dynamic=true
  walls.push({g,x1,z1,x2,z2,h})
 }
 box(house,'stone',0,-.235,0,25.9,.29,15.95,.035)
 box(house,'darkwood',0,-.089,0,23.74,.16,13.55)
 mesh(house,new T.PlaneGeometry(23.59,13.52),surface(),0,0,0).rotation.x=-PI/2
 function wall(x1,z1,x2,z2,h=2.35){
  const len=Math.hypot(x2-x1,z2-z1),g=group(house,(x2+x1)/2,0,(z1+z2)/2,x1===x2?PI/2:0)
  section(g,x1,z1,x2,z2,h)
  box(g,plaster,0,h/2,0,len,h,.135)
  box(g,trim,0,h,0,len+.006,.036,.153,.006)
  box(g,0x97704f,0,.057,0,len,.114,.16)
  for(let s of [-.125,.125])soft(g,0,.006,s,len*1.35,.58,.22)
 }
 const glass=material(0xb6dcf1,{transparent:true,opacity:.11,side:T.DoubleSide,depthWrite:false,roughness:.22})
 function win(x1,x2,z,h,n){
  const w=x2-x1,x=(x1+x2)*.5
  const g=group(house);section(g,x1,z,x2,z,h)
  if(h>2)strings.push({frame:g,height:h,width:w,mid:x,z})
  box(g,windowFrame,x,.052,z,w,.105,.11)
  box(g,windowFrame,x,h,z,w,.051,.07)
  for(let i=0;i<=n;i++)box(g,windowFrame,x1+w*i/n,h*.5,z,.044,h,.07)
  const o=mesh(g,new T.PlaneGeometry(w,h),glass,x,h*.5,z);o.castShadow=false
 }
 for(const x of [-11.79,11.79])wall(x,-6.81,x,6.81,2.48)
 for(const x of [-4,3.5])wall(x,-6.8,x,-.99)
 for(const x of [-4.4,4.4])wall(x,1,x,6.8)
 for(const [a,b] of [[-11.75,-3.4],[2.7,4.2],[10.4,11.75]])wall(a,-6.74,b,-6.74,2.65)
 win(-3.4,2.7,-6.74,2.65,4);win(4.2,10.4,-6.74,2.65,4)
 for(const [a,b] of [[-11.75,-10.9],[-5.45,-3.9],[3.9,5.3],[10.7,11.75]])wall(a,6.74,b,6.74,1.35)
 for(const [a,b] of [[-10.9,-5.45],[-3.9,3.9],[5.3,10.7]])win(a,b,6.74,1.35,Math.round((b-a)/1.45))
 // Section cuts along the shared circulation space keep all six rooms visible.
 for(const [z,breaks] of [[-1,[[-11.73,-10.72],[-9.28,-5.92],[-4.48,-.8],[.8,6.83],[8.37,11.73]]],[1,[[-11.73,-7.76],[-6.24,-4.32],[-2.95,2.95],[4.32,4.61],[6.09,11.73]]]]){
  for(const [a,b] of breaks){
    let w=b-a
    if(w<2)wall(a,z,b,z,1.1)
    else{
     wall(a,z,b,z,.74)
     for(let x of [a+.065,b-.065])box(house,trim,x,.95,z,.13,.41,.14)
     win(a+.07,b-.07,z,1.15,1)
    }
  }
 }
 for (const x of [-4.27,3.82,-11.5,11.5]){
  const z=-.87
  box(house,'black',x,.33,z,.217,.66,.17,.012)
  box(house,'light',x,.36,z+.02,.19,.505,.183)
  box(house,'brass',x,.65,z,.22,.046,.2)
  glow(house,x,.39,z+.15,1.3,.53)
 }
 for(const x of [-3.38,3.08])plant(house,x,.003,-.62,1.16)
 for(const [x,w] of [[-7.75,3.1],[0,3.6],[8.1,4.1]])rug(house,x,0,w,1.03,0xcaba96)
 return (p,follow,t)=>{
  if(t>=nextCalendar){nextCalendar=t+30;celebrate()}
  const {x,z,az,pitch,w}=p,dx=Math.sin(az),dz=Math.cos(az)
  const blend=follow?1-T.MathUtils.smoothstep(w,7,12):0
  for(const {g,x1,z1,x2,z2,h} of walls){
   g.scale.y=1
   if(!blend)continue
   const vertical=x1===x2
   const t=vertical?(x1-x)/dx:(z1-z)/dz
   if(!(t>0)||t>9)continue
   const edge=vertical?Math.max(z1-z-dz*t,z+dz*t-z2):Math.max(x1-x-dx*t,x+dx*t-x2)
   const weight=blend*(1-T.MathUtils.smoothstep(edge,0,1.06))*(1-T.MathUtils.smoothstep(t*Math.tan(pitch),h-.23,h+.48))
   g.scale.y=1-weight*(1-.17/h)
  }
 }
}
export function createHouse(parent,actors){
 const sightLines=perimeter(parent);garden(parent);createArchive(parent)
 const office=createOffice(parent,actors),rest=createRest(parent)
 return {
  screens:office.update,
  environment(t,night,pose,follow){sightLines(pose,follow,t);rest.update(t,night)}
 }
}
