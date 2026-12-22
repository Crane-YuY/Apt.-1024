import {oakMap, linenMap, stoneMap, rugMap} from './textures.js'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
export function random(seed=1){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
const rng=random(241), roll=()=>rng()-.5
export function canvas(w,h,draw){
  const c=document.createElement('canvas');c.width=w;c.height=h
  draw(c.getContext('2d'),w,h)
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  return tex
}
const grain=oakMap,weave=linenMap,rock=stoneMap
const mcache=new Map()
export const material=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.8,...extra})
export const mats={
 wood:material(0xffefda,{map:grain,bumpMap:grain,bumpScale:.0025}),darkwood:material(0xaf8974,{map:grain}),
 brass:material(0xc0985d,{metalness:.33,roughness:.36}),
 black:material(0x27292a,{roughness:.58}),
 fabric:material(0xaca781,{map:weave}),
 stone:material(0xfff8f0,{map:rock,bumpMap:rock,bumpScale:.001}),
 leather:material(0x96694c,{map:weave}),
 paper:material(0xfff8e8),white:material(0xf7f2e9),leaf:material(0x5f763c),
 light:new T.MeshBasicMaterial({color:0xffebbb})
}
export function mat(c){if(c?.isMaterial)return c
 if(mats[c])return mats[c]
 if(!mcache.has(c))mcache.set(c,material(c))
 return mcache.get(c)
}
export function add(p,o,x=0,y=0,z=0){p.add(o);o.position.set(x,y,z);return o}
export const mesh=(p,g,c,...pos)=>{const o=add(p,new T.Mesh(g,mat(c)),...pos);o.receiveShadow=o.castShadow=!o.material.transparent&&!o.material.isMeshBasicMaterial;return o}
export function group(p,x=0,y=0,z=0,yaw=0){const g=add(p,new T.Group(),x,y,z);g.rotation.y=yaw;return g}
const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,12,9),cache=new Map()
// The room batch now owns the merged buffers. Dynamic nodes still own any
// geometry they kept, so only drop references from the construction cache.
export function releaseTemplates(){
 for(const [key,value] of cache)if(value.isBufferGeometry)cache.delete(key)
}
function cached(key,create){ if(!cache.has(key))cache.set(key,create());return cache.get(key)}
export function box(p,c,x,y,z,w,h,d,r=0){
 if(r>0)return mesh(p,cached([w,h,d,r].join(),()=>new RoundedBoxGeometry(w,h,d,1,Math.min(r,w/2,h/2,d/2))),c,x,y,z)
 const b=mesh(p,cube,c,x,y,z);b.scale.set(w,h,d);return b
}
export function cyl(p,c,x,y,z,a,b,h,n=16){
 const obj=mesh(p,cached('c'+[a/b,n].join(),()=>new T.CylinderGeometry(a/(Math.max(b,.00001)),1,1,n)),c,x,y,z)
 obj.scale.set(Math.max(.00001,b),h,Math.max(.00001,b));return obj
}
export function oval(p,c,x,y,z,a,b,d){const o=mesh(p,sphere,c,x,y,z);o.scale.set(a,b,d);return o}
const up=new T.Vector3(0,1,0)
export function rod(p,c,a,b,r,n=10){
 const A=new T.Vector3(...a),B=new T.Vector3(...b),D=B.clone().sub(A)
 const o=cyl(p,c,...A.lerp(B,.5).toArray(),r,r,D.length(),n)
 o.quaternion.setFromUnitVectors(up,D.normalize());return o
}
const contact=canvas(128,128,ctx=>{
 const g=ctx.createRadialGradient(64,64,0,64,64,64)
 for(const [a,b] of [[0,1],[.4,.82],[.65,.41],[.86,.07],[1,0]])g.addColorStop(a,'rgba(255,255,255,'+b+')')
 ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
})
const plane=new T.PlaneGeometry()
export function soft(p,x,y,z,w,d,opacity=.48){
 const mat=cached('sh'+opacity,()=>new T.MeshBasicMaterial({color:0x362115,map:contact,transparent:true,depthWrite:false,opacity,polygonOffset:true,polygonOffsetFactor:-1}))
 const o=mesh(p,plane,mat,x,y,z);o.scale.set(w,d,1);o.rotation.x=-Math.PI/2;o.renderOrder=2;return o
}
export function glow(p,x,y,z,w=1,strength=.4){
 const m=cached('g'+strength,()=>new T.SpriteMaterial({map:contact,color:0xffb650,transparent:true,opacity:strength,blending:T.AdditiveBlending,depthWrite:false}))
 const o=add(p,new T.Sprite(m),x,y,z);o.scale.set(w,w,1);return o
}
export function rug(p,x,z,w,d,c=0xbda991){
 const map=rugMap.clone()
 map.repeat.set(w*1.12,d*1.12)
 const tint=new T.Color(c).lerp(new T.Color(0xfffefa),.76)
 const m=material(tint,{map,bumpMap:map,bumpScale:.0015,roughness:1})
 const g=group(p,x,.013,z)
 box(g,m,0,0,0,w,.025,d,.012)
 for(let i of [-1,1]){
  for(let e of [.05,.08]){
   box(g,mats.paper,i*(w/2-e),.013,0,.008,.002,d-.1)
   box(g,mats.paper,0,.013,i*(d/2-e),w-.1,.002,.008)
  }
 }
 return g
}
// Thin, folded leaves arranged radially on branches.
export function leafShape(){
 const a=[],uv=[]
 for(let i=0;i<5;i++){const x=i/4;for(let j=-1;j<2;j++){
  a.push(j*Math.sin(x*Math.PI),x,(.6*x-x*x)*.62+Math.abs(j)*.055)
  uv.push((j+1)*.5,x)
 }}
 const ix=[]
 for(let i=0;i<4;i++)for(let j=0;j<2;j++){const k=i*3+j;ix.push(k,k+1,k+3,k+3,k+1,k+4)}
 const g=new T.BufferGeometry();g.setIndex(ix);g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('position',new T.Float32BufferAttribute(a,3));g.computeVertexNormals();return g
}
const leaf=leafShape(), greens=[0x536426,0x889441,0x43511c,0x809139,0x425d2d].map(c=>material(c,{side:T.DoubleSide}))
export function plant(p,x,y,z,h=1.15){
 const g=group(p,x,y,z);g.scale.setScalar(h)
 if(y<.05)g.userData.plantSite=true
 const r=.126+rng()*.04
 soft(g,0,.007,0,r*3.8,r*3.8)
 cyl(g,rng()<.6?'stone':0x706258,0,.13,0,r,r*.74,.26,24)
 cyl(g,0x403325,0,.259,0,r*.92,r*.92,.009)
 for(let i=0;i<7;i++){
  let a=i*2.4, end=[Math.cos(a)*.17*rng(),.56+.3*rng(),Math.sin(a)*.15*rng()]
  rod(g,0x584324,[0,.24,0],end,.005,5)
  for(let j=0;j<8;j++){
   let k=.55+j*.065
   const l=mesh(g,leaf,greens[~~(rng()*5)],end[0]*k,.24+(end[1]-.24)*k,end[2]*k)
   l.rotation.order='YXZ';l.rotation.y=a+j*2.42;l.rotation.x=.3+rng()*1.4;l.rotation.z=roll()*.8;l.scale.set(.031+rng()*.016,.13+rng()*.13,.16)
  }
 }return g
}
