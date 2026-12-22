'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const limit=32*1024*1024
function validate(buf){
 const reject=message=>{throw Error(message)}
 if(buf.length<32||buf.length>limit||buf.readUInt32LE(0)!==0x46546c67||buf.readUInt32LE(4)!==2||
  buf.readUInt32LE(8)!==buf.length||buf.readUInt32LE(16)!==0x4e4f534a)reject('请选择 32 MB 以内的 GLB 2.0 模型')
 const end=20+buf.readUInt32LE(12)
 if(end>4*1024*1024||end+8>buf.length||buf.readUInt32LE(end+4)!==0x004e4942||buf.readUInt32LE(end)+end+8!==buf.length)reject('请使用内嵌资源的 GLB')
 const j=JSON.parse(buf.toString('utf8',20,end),(key,v)=>{
  if(['uri','url','__proto__','constructor','prototype'].includes(key))reject('不接受外部资源，请将纹理内嵌到 GLB 中')
  return v
 })
 if(j.asset?.version!=='2.0'||j.buffers?.length!==1||!j.meshes?.length||
  j.meshes.length>120||j.nodes?.length>600||!j.scenes?.length||j.extensionsRequired?.length)reject('请使用未压缩的标准 GLB 2.0')
 const bin=buf.length-end-8
 for(const v of j.bufferViews||[]){
  const start=v.byteOffset??0
  if(v.buffer!==0||!Number.isSafeInteger(start)||!Number.isSafeInteger(v.byteLength)||start<0||v.byteLength<0||start+v.byteLength>bin)reject('无效的模型数据区')
 }
 let total=0
 for(const a of j.accessors||[]){
  if(!Number.isSafeInteger(a.count)||a.count<1||!j.bufferViews?.[a.bufferView]||a.sparse)reject('不支持稀疏或无效数据')
  total+=a.count
 }
 if(total>3500000)reject('模型过大，请先简化网格')
 let count=0,faces=0
 const seen=new Set()
 function walk(n,depth){
  if(depth>64||seen.has(n)||!j.nodes?.[n])reject('无效的节点树')
  seen.add(n)
  const node=j.nodes[n]
  if(node.mesh!=null)for(const p of j.meshes[node.mesh].primitives){
   const pos=j.accessors[p.attributes.POSITION]
   if(!pos||pos.type!=='VEC3'||(p.mode??4)!==4||p.extensions?.KHR_draco_mesh_compression)reject('需要三角面模型')
   count+=pos.count;faces+=(p.indices==null?pos:j.accessors[p.indices]).count/3
  }
  for(const child of node.children||[])walk(child,depth+1)
 }
 for(const n of j.scenes[j.scene??0].nodes)walk(n,0)
 if(!count||count>180000||faces>250000)reject('请使用 18 万顶点、25 万三角面以内的角色')
 if((j.images?.length||0)>12||j.images?.some(i=>!['image/jpeg','image/png'].includes(i.mimeType)||!j.bufferViews?.[i.bufferView]))reject('仅支持最多 12 张内嵌 PNG 或 JPEG 贴图')
 return true
}
async function read(file){
 const stat=await fs.lstat(file)
 if(!stat.isFile()||stat.size>limit)throw Error('请使用 32 MB 以内的普通文件')
 const buf=await fs.readFile(file)
 validate(buf)
 return buf
}
function wardrobe(data,win){
 const dir=path.join(data,'住户模型')
 const file=i=>path.join(dir,String(i)+'.glb')
 let busy=false
 return async(action,i)=>{
  if(!Number.isInteger(i)||i<0||i>=8)return null
  const target=file(i)
  if(action==='read'){
   try{const buf=await read(target);return buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)}catch{return null}
  }
  if(busy)return {error:'请等待上一个模型导入完成'}
  busy=true
  try{
   if(action==='reset'){
    await fs.rm(target,{force:true});return {reset:true}
   }
   if(action!=='choose')return null
   const dialog=require('electron').dialog
   const choice=await dialog.showOpenDialog(win,{title:'选择自己的角色模型',properties:['openFile'],filters:[{name:'自包含 GLB 2.0',extensions:['glb']}]})
   if(choice.canceled)return null
   const buf=await read(choice.filePaths[0])
   await fs.mkdir(dir,{recursive:true})
   await fs.writeFile(target+'.new',buf)
   await fs.rename(target+'.new',target)
   return {ok:true}
  }catch(e){return {error:/^(请选择|请使用|不接受|需要|无效|请先|仅支持|模型过大|不支持)/.test(e.message)?e.message:'模型导入失败，请检查文件格式与权限'}}
  finally{busy=false}
 }
}
module.exports={validate,wardrobe}
