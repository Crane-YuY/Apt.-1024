import * as T from 'three'
import atlas from './design/surfaces.png'
import outside from './design/garden-floor.png'
const pet=globalThis.location?.hash==='#pet'
let bitmap,outsideBitmap
function load(b,src){return new Promise((res,rej)=>{b.onload=()=>res();b.onerror=rej;b.src=src})}
const ready=pet?Promise.resolve():Promise.all([load(bitmap=new Image(),atlas),load(outsideBitmap=new Image(),outside)])
function tile(x,y,ext=false){
 if(pet)return new T.Texture()
 const c=document.createElement('canvas');c.width=ext?1220:610;c.height=610
 const t=new T.CanvasTexture(c)
 t.wrapS=t.wrapT=T.MirroredRepeatWrapping
 t.anisotropy=4;t.colorSpace=T.SRGBColorSpace
 ready.then(()=>{
  const image=ext?outsideBitmap:bitmap,w=image.width/2
  c.getContext('2d').drawImage(image,w*x+7,w*y+7,w*(ext?2:1)-14,w-14,0,0,c.width,c.height)
  t.needsUpdate=true
 })
 return t
}
export const oakMap=tile(0,0), linenMap=tile(1,0),rugMap=tile(0,1),stoneMap=tile(1,1)
export const gravelMap=tile(0,1,true),floorMap=tile(0,0,true)
gravelMap.repeat.set(1,1);floorMap.repeat.set(3.7,4.15)
// Each tile now owns its pixels. Do not pin decoded source atlases in memory.
export const texturesReady=ready.then(()=>{
 if(!pet){
  for(const image of [bitmap,outsideBitmap]){
   image.onload=image.onerror=null
   image.removeAttribute('src')
  }
  bitmap=outsideBitmap=null
 }
})
