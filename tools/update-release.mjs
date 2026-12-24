import {createHash,sign} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {open,unlink,writeFile} from 'node:fs/promises'
import {join,resolve,sep} from 'node:path'
import core from '../desktop/update-core.cjs'

const {target,versionParts,maxJSON,validate,checkReparse,directory,inventory,checkPackage}=core.release
const privateData=/(^|\/)(数据|任务接入|node_modules|窗口\.json|任务来源\.json)(\/|$)|\.(log|db|jsonl|sqlite|pem|pfx|key|lnk|tmp|glb)$|\/assets\/.*\.bin$/i

// A single uncompressed release asset permits byte-range reads of each file.
// Never replace an existing artifact for a version that may already be in use.
export async function createRelease({installed,version,output,privateKey,expectedFiles}){
 if(privateKey?.type!=='private'||privateKey.asymmetricKeyType!=='ed25519')throw Error('需要 Ed25519 发布密钥。')
 versionParts(version)
 await checkReparse([resolve(installed)],[resolve(output)])
 installed=await directory(installed)
 output=await directory(output,true)
 if((output.toUpperCase()+sep).startsWith(installed.toUpperCase()+sep))throw Error('更新输出目录不能位于应用内。')
 const paths=await inventory(installed)
 await checkPackage(installed,paths,version)
 if(expectedFiles&&(Object.keys(expectedFiles).length!==paths.size||[...paths.keys()].some(p=>!Object.hasOwn(expectedFiles,p)))){
  throw Error('应用目录与打包清单不符。请重新打包。')
 }
 const manifest={...target,version,size:0,files:[]}
 const binary=join(output,'update.bin')
 const fd=await open(binary,'wx')
 try{
  try{
   for(const path of [...paths.keys()].sort()){
    if(privateData.test(path))throw Error('更新包中存在非发行文件。')
    const hash=createHash('sha256'),offset=manifest.size
    for await(const chunk of createReadStream(join(installed,path),{highWaterMark:512*1024})){
     if(manifest.size+chunk.length>offset+paths.get(path))throw Error('打包期间文件已变化。')
     await fd.writeFile(chunk)
     hash.update(chunk)
     manifest.size+=chunk.length
    }
    const size=manifest.size-offset
    if(size!==paths.get(path))throw Error('打包期间文件已变化。')
    manifest.files.push({path,size,offset,sha256:hash.digest('hex')})
   }
  }finally{await fd.close()}
  validate(manifest)
  if(expectedFiles&&manifest.files.some(f=>expectedFiles[f.path]!==f.sha256))throw Error('发布文件已改变，请重新打包。')
  const signature=sign(null,Buffer.from(JSON.stringify(manifest)),privateKey).toString('base64')
  const json=JSON.stringify({manifest,signature})+'\n'
  if(Buffer.byteLength(json)>maxJSON)throw Error('更新清单过大。')
  await writeFile(join(output,'update.json'),json,{flag:'wx'})
  return manifest
 }catch(error){
  await unlink(binary)
  throw error
 }
}
