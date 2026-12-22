import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// All meshes in a single import use the same index. Release it with the import.
function weightIndex(reference){
 const src=reference.getAttribute('position'),joint=reference.getAttribute('skinIndex'),weight=reference.getAttribute('skinWeight')
 const key=(x,y,z)=>(x+40)*10000+(y+40)*100+(z+40)
 const grid=new Map(),cell=v=>Math.round(v*16)
 for(let i=0;i<src.count;i++){
  const k=key(cell(src.getX(i)),cell(src.getY(i)),cell(src.getZ(i)))
  if(!grid.has(k))grid.set(k,[])
  grid.get(k).push(i)
 }
 return {src,joint,weight,grid,cell,key}
}
function weights({src,joint,weight,grid,cell,key},geometry,neck){
 const p=geometry.getAttribute('position'),ids=new Uint8Array(p.count*4),w=new Uint8Array(p.count*4)
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),ix=cell(x),iy=cell(y),iz=cell(z)
  let best=-1,dist=Infinity
  for(let a=ix-1;a<=ix+1;a++)for(let b=iy-1;b<=iy+1;b++)for(let c=iz-1;c<=iz+1;c++){
   const list=grid.get(key(a,b,c))
   if(!list)continue
   for(const j of list){
    const d=(x-src.getX(j))**2+(y-src.getY(j))**2+(z-src.getZ(j))**2
    if(d<dist){dist=d;best=j}
   }
  }
  if(best<0){
   ids[i*4]=y>neck?2:y<.38?(x<0?7:8):y>.55?1:0
   w[i*4]=255
  }else for(let k=0;k<4;k++){
   ids[i*4+k]=joint.getComponent(best,k)
   w[i*4+k]=weight.array[best*4+k]
  }
 }
 geometry.setAttribute('skinIndex',new T.BufferAttribute(ids,4))
 geometry.setAttribute('skinWeight',new T.BufferAttribute(w,4,true))
}
function release(...trees){
 const materials=new Set(),textures=new Set(),geometries=new Set()
 for(const tree of trees){
  if(!tree)continue
  tree.removeFromParent()
  tree.traverse(o=>{
   if(o.geometry)geometries.add(o.geometry)
   for(const m of [o.material].flat())if(m)materials.add(m)
  })
 }
 for(const g of geometries)g.dispose()
 for(const m of materials){
  for(const v of Object.values(m))if(v?.isTexture)textures.add(v)
  m.dispose()
 }
 for(const texture of textures){texture.dispose();texture.image?.close?.()}
}
export function customAppearance(index,rig,body,reference,neck,detail){
 const lining=rig.getObjectByName('内衬')
 let active=null,epoch=0
 function releaseCustom(){
  epoch++
  release(active);active=null;body.visible=lining.visible=true
 }
 async function refresh(){
  const ticket=++epoch
  const next=new T.Group()
  let scene
  try{
   const data=await window.cabin.wardrobe('read',index)
   if(ticket!==epoch)return
   if(!data){releaseCustom();return false}
   const manager=new T.LoadingManager()
   manager.setURLModifier(url=>{
    if(!url.startsWith('blob:'))throw Error('Only embedded resources are supported')
    return url
   })
   const model=await new GLTFLoader(manager).parseAsync(data,'')
   scene=model.scene
   if(ticket!==epoch){release(scene);return false}
   scene.updateMatrixWorld(true)
   const bounds=new T.Box3().setFromObject(scene)
   const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3())
   if(!Number.isFinite(size.length())||size.y<=0||size.y*2<Math.max(size.x,size.z))throw Error('Invalid bounds')
   const scale=1.8/size.y
   const normalization=new T.Matrix4().makeScale(scale,scale,scale)
   normalization.multiply(new T.Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z))
   const lookup=weightIndex(reference())
   scene.traverse(o=>{
    if(!o.isMesh)return
    const geom=o.geometry.clone()
    geom.morphAttributes={}
    geom.applyMatrix4(new T.Matrix4().multiplyMatrices(normalization,o.matrixWorld))
    if(!geom.getAttribute('normal'))geom.computeVertexNormals()
    weights(lookup,geom,neck)
    const item=new T.SkinnedMesh(geom,o.material)
    item.bind(body.skeleton,body.bindMatrix)
    item.frustumCulled=false;item.castShadow=item.receiveShadow=true
    next.add(item)
   })
   if(!next.children.length)throw Error('Empty model')
   scene.traverse(o=>o.geometry?.dispose())
   detail(false);release(active)
   active=next;rig.add(next);body.visible=lining.visible=false
   return true
  }catch{release(scene,next);return false}
 }
 refresh()
 return {refreshCustom:refresh,releaseCustom,isCustom:()=>!!active}
}
