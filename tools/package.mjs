import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {buildUpdater} from './build-updater.mjs'
import {execFileSync} from 'node:child_process'
import models from '../desktop/models.cjs'
import {copyFile,lstat,mkdir,mkdtemp,open,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'

if(process.platform!=='win32'||process.arch!=='x64'){
 throw Error('仅支持在 Windows x64 上使用 x64 版 Node.js 打包。')
}

const root=fileURLToPath(new URL('../',import.meta.url))
const dist=join(root,'dist'),built=join(dist,'app')
// Electron 44 can fetch the runtime lazily on first import after npm ci.
const {default:binary}=await import('electron')
const electron=dirname(binary)
const name='AI公寓',output=join(dist,name)
const json=async file=>JSON.parse(await readFile(file,'utf8'))
const pkg=await json(join(root,'package.json'))
const release=await json(join(built,'package.json'))
if(release.name!==pkg.name||release.productName!==name||release.version!==pkg.version||release.main!=='shell.cjs'){
 throw Error('应用信息与源码不一致，请先运行 npm run build。')
}
if((await readFile(join(electron,'version'),'utf8')).trim()!==pkg.devDependencies.electron){
 throw Error('Electron 版本不匹配，请运行 npm ci。')
}
const exe=await open(join(electron,'electron.exe'),'r')
try{
 const header=Buffer.alloc(4096)
 await exe.read(header)
 const pe=header.readUInt32LE(60)
 if(header.toString('ascii',0,2)!=='MZ'||header.readUInt32LE(pe)!==0x4550||header.readUInt16LE(pe+4)!==0x8664){
  throw Error('需要 Windows x64 版本的 Electron。')
 }
}finally{await exe.close()}

// Copy only runtime inputs. Old esbuild outputs, development files and local
// preferences must never become part of a distributable.
const runtime=[
 'chrome_100_percent.pak','chrome_200_percent.pak','d3dcompiler_47.dll',
 'dxcompiler.dll','dxil.dll','ffmpeg.dll','icudtl.dat','LICENSE','LICENSES.chromium.html',
 'resources.pak','snapshot_blob.bin','v8_context_snapshot.bin','version',
 'vk_swiftshader_icd.json','vk_swiftshader.dll','vulkan-1.dll',
]
for(const file of await readdir(join(electron,'locales'))){
 if(/^[a-zA-Z0-9_-]+\.pak$/.test(file))runtime.push(join('locales',file))
}
const app=[
 'package.json','index.html','style.css','renderer.js','scene/surfaces.png','scene/garden-floor.png',
 'preload.cjs','shell.cjs','companion.cjs','services.cjs','updater.cjs','update-core.cjs','update-public.txt','Updater.exe','banter.json','custom-model.cjs','work-log.cjs','assign.cjs','apartment.ico','apartment.png','toolbar.png','tasks.mjs',
 'source-hub.mjs','antigravity.mjs','buddy-zcode.mjs','dsh-claude.mjs','custom.mjs',
 '任务接入.md','同人梗出处.md','residents.json','models.cjs','LICENSE','ASSETS-LICENSE.md',
 'THIRD_PARTY_NOTICES.md','THREE-LICENSE.txt',
]
await buildUpdater(join(built,'Updater.exe'))
const ids=await json(join(built,'residents.json'))
for(const [i,id] of ids.entries()){
 app.push(join('avatars',i+'.png'))
 if(typeof id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(id))throw Error('成员标识无效。')
 for(const leaf of models.leaves){
  const file=join('assets',id,leaf+'.enc')
  await models.unseal(id,leaf,await readFile(join(built,file)))
  app.push(file)
 }
}

const files=new Map([[join('应用',name+'.exe'),join(electron,'electron.exe')]])
for(const file of runtime)files.set(join('应用',file),join(electron,file))
for(const file of app)files.set(join('应用','resources','app',file),join(built,file))

// Rebuild in a sibling directory. Never let a failed copy or icon patch
// invalidate the previous build. Preserve any unrecognized files separately.
const dirs=new Set(['.'])
for(const file of files.keys()){
 for(let d=dirname(file);d!=='.';d=dirname(d))dirs.add(d)
}
async function generatedOnly(relative='.'){
 for(const e of await readdir(join(output,relative),{withFileTypes:true})){
  const key=join(relative,e.name)
  if(e.isDirectory()&&dirs.has(key)){
   if(!await generatedOnly(key))return false
  }else if(!e.isFile()||!files.has(key))return false
 }
 return true
}
for(const dir of [dist,built,electron]){
 if(!(await lstat(dir)).isDirectory())throw Error('需要普通构建目录：'+dir)
}
const stage=await mkdtemp(join(dist,'.package-'))
const previous=stage+'-previous'
try{
 const bin=join(stage,'应用')
 for(const [file,source] of files){
  if(!(await lstat(source)).isFile())throw Error('需要普通文件：'+source)
  const target=join(stage,file)
  await mkdir(dirname(target),{recursive:true})
  await copyFile(source,target)
 }
 const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 execFileSync(powershell,[
  '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',join(root,'tools','patch-icon.ps1'),
  '-Exe',join(bin,name+'.exe'),'-Icon',join(bin,'resources','app','apartment.ico'),
  '-ProductName',name,'-Version',pkg.devDependencies.electron,'-CompanyName','AI Apartment',
 ],{stdio:'inherit',windowsHide:true})

 // Keep the 235 MiB launcher stable across app-only releases. The application
 // version lives in resources/app/package.json, the PE version tracks Electron.
 const expected={}
 for(const file of files.keys()){
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(join(stage,file)))hash.update(chunk)
  expected[file.split(/[\\/]/).slice(1).join('/')]=hash.digest('hex')
 }
 await writeFile(join(dist,'portable-files.json'),JSON.stringify(expected,null,2)+'\n')
 const prior=await lstat(output).catch(e=>{if(e.code!=='ENOENT')throw e})
 if(prior&&!prior.isDirectory())throw Error('输出路径不是普通目录。')
 const disposable=prior&&await generatedOnly()
 if(prior)await rename(output,previous)
 try{await rename(stage,output)}
 catch(error){
  if(prior)await rename(previous,output)
  throw error
 }
 if(disposable)await rm(previous,{recursive:true,maxRetries:3})
 else if(prior)console.warn('旧版含额外文件，已完整保留在 '+previous)
 console.log('打包完成 '+name+' '+pkg.version+' · '+output)
}catch(error){
 await rm(stage,{recursive:true,force:true,maxRetries:3})
 throw error
}
