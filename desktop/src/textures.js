import * as T from 'three'
import atlas from './design/surfaces.png'
import outside from './design/garden-floor.png'
const bitmap=new Image(),outsideBitmap=new Image()
function load(b,src){return new Promise((res,rej)=>{b.onload=res;b.onerror=rej;b.src=src})}
export const texturesReady=Promise.all([load(bitmap,atlas),load(outsideBitmap,outside)])
function tile(x,y,ext=false){
 const c=document.createElement('canvas');c.width=ext?1220:610;c.height=610
 const t=new T.CanvasTexture(c)
 t.wrapS=t.wrapT=T.MirroredRepeatWrapping
 t.anisotropy=4;t.colorSpace=T.SRGBColorSpace
 texturesReady.then(()=>{
  const image=ext?outsideBitmap:bitmap,w=image.width/2
  c.getContext('2d').drawImage(image,w*x+7,w*y+7,w*(ext?2:1)-14,w-14,0,0,c.width,c.height)
  t.needsUpdate=true
 })
 return t
}
export const oakMap=tile(0,0), linenMap=tile(1,0),rugMap=tile(0,1),stoneMap=tile(1,1)
export const gravelMap=tile(0,1,true),floorMap=tile(0,0,true)
gravelMap.repeat.set(1,1);floorMap.repeat.set(3.7,4.15)
