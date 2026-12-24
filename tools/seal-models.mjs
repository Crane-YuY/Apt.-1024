import {mkdir,readFile,realpath,rename,writeFile} from 'node:fs/promises'
import {isAbsolute,join,relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import models from '../desktop/models.cjs'
import ids from '../desktop/residents.json' with {type:'json'}

if(process.argv.length!==3)throw Error('用法：node tools/seal-models.mjs <仓库外的原始素材目录>')
const root=fileURLToPath(new URL('../',import.meta.url))
const source=await realpath(process.argv[2])
const path=relative(await realpath(root),source)
if(!isAbsolute(path)&&!/^\.\.(?:[\\/]|$)/.test(path))throw Error('请将原始素材保存在仓库之外')

// Keep unchanged ciphertext stable for Git and differential downloads. A new
// salt and nonce are used for every changed asset. Never modify the originals.
let count=0
for(const id of ids){
 if(typeof id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(id))throw Error('无效的成员标识')
 const dir=join(root,'assets',id)
 await mkdir(dir,{recursive:true})
 for(const leaf of models.leaves){
  const plain=await readFile(join(source,id,leaf))
  const target=join(dir,leaf+'.enc')
  const existing=await readFile(target).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(existing&&plain.equals(Buffer.from(await models.unseal(id,leaf,existing))))continue
  const temp=target+'.tmp'
  await writeFile(temp,await models.seal(id,leaf,plain),{flag:'wx'})
  const verified=await models.unseal(id,leaf,await readFile(temp))
  if(!plain.equals(Buffer.from(verified)))throw Error('模型校验失败：'+id+'/'+leaf)
  await rename(temp,target)
  count++
 }
}
console.log('已校验 '+ids.length*models.leaves.length+' 份素材，更新 '+count+' 份密文。')
