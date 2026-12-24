'use strict'
const {createHash,createPublicKey,verify}=require('node:crypto')
const {createReadStream,constants}=require('node:fs')
const {copyFile,lstat,mkdir,open,readFile,readdir,realpath,unlink}=require('node:fs/promises')
const {dirname,join,resolve,sep}=require('node:path')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')

const releases='https://github.com/Crane-YuY/Apt.-1024/releases/'
const cdn=new Set(['https://release-assets.githubusercontent.com','https://objects.githubusercontent.com'])
const maxJSON=2*1024**2,maxFile=512*1024**2,maxTotal=1024**3,maxFiles=4096
const target=Object.freeze({schema:1,app:'ai-apartment',platform:'win32-x64'})
const checked=new WeakSet()

function requireValid(ok,message='更新清单无效。'){
 if(!ok)throw Error(message)
}
function versionParts(version){
 requireValid(typeof version==='string'&&/^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/.test(version),'无效的正式版本号。')
 return version.split('.').map(Number)
}
function newer(candidate,current){
 const a=versionParts(candidate),b=versionParts(current)
 return (a[0]-b[0]||a[1]-b[1]||a[2]-b[2])>0
}

// Reject ambiguous paths even when the release is built on a case-sensitive disk.
function registerPath(seen,path){
 const problem='不安全或重复的更新路径。'
 requireValid(typeof path==='string'&&path.length<=180&&path.normalize('NFC')===path,problem)
 const parts=path.split('/')
 requireValid(parts.length<=12,problem)
 let prefix=''
 for(const [i,name] of parts.entries()){
  requireValid(/^[\p{L}\p{N}_().+ -]{1,100}$/u.test(name)&&!/^[ .]|[ .]$/.test(name)&&
   !/^(?:con|prn|aux|nul|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/i.test(name),problem)
  prefix+=name
  const key=prefix.toUpperCase(),dir=i<parts.length-1
  requireValid(!seen.has(key)||(dir&&seen.get(key)===prefix+'/'),problem)
  seen.set(key,dir?prefix+'/':prefix)
  prefix+='/'
 }
}

function requireRuntime(paths){
 const runtime=['index.html','package.json','Updater.exe','shell.cjs','updater.cjs','update-core.cjs',
  'update-public.txt','banter.json','renderer.js','preload.cjs','models.cjs']
 for(const path of ['AI公寓.exe',...runtime.map(name=>'resources/app/'+name)]){
  requireValid(paths.get(path)>0,'更新包不完整。')
 }
}

function validate(manifest){
 requireValid(manifest&&Object.keys(target).every(k=>manifest[k]===target[k]))
 versionParts(manifest.version)
 const {files}=manifest
 requireValid(Array.isArray(files)&&files.length>0&&files.length<=maxFiles)
 const seen=new Map()
 let total=0
 for(const file of files){
  requireValid(file&&Number.isSafeInteger(file.size)&&file.size>=0&&file.size<=maxFile&&file.offset===total)
  requireValid(typeof file.sha256==='string'&&/^[a-f0-9]{64}$/.test(file.sha256))
  registerPath(seen,file.path)
  total+=file.size
 }
 requireValid(manifest.size===total&&total<=maxTotal)
 requireRuntime(new Map(files.map(file=>[file.path,file.size])))
 return manifest
}

// The only GitHub-to-GitHub hop is latest -> the tagged manifest.
// A CDN query can contain a temporary signature. Never log URLs or forward cookies.
async function request(url,signal,range){
 const headers={'Accept-Encoding':'identity'}
 if(range)headers.Range='bytes='+range
 for(let redirects=0;redirects<=4;redirects++){
  const response=await fetch(url,{credentials:'omit',redirect:'manual',referrerPolicy:'no-referrer',headers,signal})
  if(![301,302,303,307,308].includes(response.status))return response
  await response.body?.cancel()
  const location=response.headers.get('location')
  requireValid(location,'更新地址无效。')
  const next=new URL(location,url)
  const tagged=!range&&redirects===0&&next.href.startsWith(releases)&&
   /^download\/v\d+\.\d+\.\d+\/update\.json$/.test(next.href.slice(releases.length))
  requireValid(!next.username&&!next.password&&!next.hash&&next.protocol==='https:'&&
   (tagged||cdn.has(next.origin)),'更新来源不受信任。')
  url=next.href
 }
 throw Error('更新重定向次数过多。')
}

async function receive(response,limit,consume,range){
 const {headers,status,body}=response
 const length=headers.get('content-length')
 const valid=range?status===206&&headers.get('content-range')==='bytes '+range:status===200
 if(!valid||!body||(headers.get('content-encoding')||'identity')!=='identity'||
  (length!==null&&(!/^\d+$/.test(length)||Number(length)>limit||(range&&Number(length)!==limit)))){
  await body?.cancel()
  if(!range&&status===404)throw Object.assign(Error('暂无签名更新。'),{code:'UNSIGNED'})
  throw Error('更新服务器响应无效。')
 }
 let size=0
 for await(const chunk of body){
  size+=chunk.length
  requireValid(size<=limit,'更新数据超出限制。')
  await consume(chunk)
 }
 requireValid((length===null||size===Number(length))&&(!range||size===limit),'更新下载中断。')
}

async function check({version,publicKey}){
 versionParts(version)
 const key=publicKey?.type==='public'?publicKey:createPublicKey(publicKey)
 requireValid(key.asymmetricKeyType==='ed25519','更新公钥无效。')
 const response=await request(releases+'latest/download/update.json',AbortSignal.timeout(20000))
 const chunks=[]
 await receive(response,maxJSON,chunk=>chunks.push(chunk))
 const {manifest,signature}=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
 const raw=typeof signature==='string'&&signature.length===88?Buffer.from(signature,'base64'):null
 requireValid(manifest&&raw?.length===64&&raw.toString('base64')===signature&&
  verify(null,Buffer.from(JSON.stringify(manifest)),key,raw),'更新签名验证失败。')
 validate(manifest)
 if(!newer(manifest.version,version))return null
 for(const file of manifest.files)Object.freeze(file)
 Object.freeze(manifest.files)
 checked.add(Object.freeze(manifest))
 return manifest
}

// lstat detects junctions and symlinks. On Windows also check non-link reparse
// tags that Node does not expose. Paths are data, never PowerShell source.
async function checkReparse(trees,parents=[]){
 if(process.platform!=='win32')return
 const script=String.raw`
 $ErrorActionPreference='Stop'
 $paths=ConvertFrom-Json -InputObject $env:APT_UPDATE_PATHS
 function Check-PathAttributes($p) {
  if ([IO.File]::GetAttributes($p) -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse point' }
 }
 foreach($p in @($paths.trees)+@($paths.parents)) {
  while($p) {
   if([IO.Directory]::Exists($p)) { Check-PathAttributes $p }
   $p=[IO.Path]::GetDirectoryName($p)
  }
 }
 $todo=New-Object 'System.Collections.Generic.Stack[string]'
 foreach($p in $paths.trees) { if([IO.Directory]::Exists($p)) { $todo.Push($p) } }
 $count=0
 while($todo.Count) {
  foreach($p in [IO.Directory]::EnumerateFileSystemEntries($todo.Pop())) {
   if((++$count) -gt 16384) { throw 'Too many entries' }
   Check-PathAttributes $p
   if([IO.Directory]::Exists($p)) { $todo.Push($p) }
  }
 }`
 const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 try{
  await promisify(execFile)(ps,['-NoProfile','-NonInteractive','-Command',script],{
   windowsHide:true,timeout:20000,env:{...process.env,APT_UPDATE_PATHS:JSON.stringify({trees,parents})}
  })
 }catch{throw Error('更新目录检查失败，请确认目录不含重解析点。')}
}

async function statIfPresent(path){
 try{return await lstat(path)}catch(error){if(error.code!=='ENOENT')throw error}
}
async function directory(path,create=false){
 path=resolve(path)
 const parent=dirname(path)
 if(parent!==path)await directory(parent,create)
 if(create&&!await statIfPresent(path))await mkdir(path)
 requireValid((await lstat(path)).isDirectory(),'需要普通更新目录。')
 return realpath(path)
}
function distinctRoots(...paths){
 const roots=paths.map(path=>resolve(path).toUpperCase()+sep)
 for(const root of roots)requireValid(roots.filter(p=>p.startsWith(root)).length===1,'更新目录重叠。')
}
async function inventory(root){
 const paths=new Map(),seen=new Map()
 let total=0,count=0
 async function visit(prefix){
  for(const name of await readdir(join(root,prefix))){
   const path=prefix+name
   requireValid(path.length<=180&&++count<=maxFiles*2)
   const stat=await lstat(join(root,path))
   if(stat.isDirectory()){await visit(path+'/');continue}
   requireValid(stat.isFile()&&stat.nlink===1,'更新目录中存在链接或特殊文件。')
   registerPath(seen,path)
   total+=stat.size
   requireValid(paths.size<maxFiles&&stat.size<=maxFile&&total<=maxTotal,'更新包超出大小限制。')
   paths.set(path,stat.size)
  }
 }
 await visit('')
 return paths
}
async function checkPackage(root,paths,version){
 requireRuntime(paths)
 const file='resources/app/package.json'
 requireValid(paths.get(file)<=65536)
 const pkg=JSON.parse(await readFile(join(root,file),'utf8'))
 requireValid(pkg.name===target.app&&pkg.version===version,'更新包版本或应用名称不匹配。')
}
async function digest(path){
 const hash=createHash('sha256')
 for await(const chunk of createReadStream(path))hash.update(chunk)
 return hash.digest('hex')
}

async function download(manifest,file,part,progress,deadline){
 let prior=await statIfPresent(part)
 if(prior){
  requireValid(prior.isFile()&&prior.nlink===1,'更新缓存中存在链接或特殊文件。')
  if(prior.size>file.size||(prior.size===file.size&&await digest(part)!==file.sha256)){
   await unlink(part)
   prior=null
  }
 }
 const start=prior?.size||0
 progress(start)
 if(prior&&start===file.size)return
 const fd=await open(part,prior?'r+':'wx')
 try{
  if(prior){
   const stat=await fd.stat()
   requireValid(stat.nlink===1&&stat.ino===prior.ino&&stat.dev===prior.dev&&stat.size===start,'更新缓存已变化。')
  }
  if(file.size){
   const range=(file.offset+start)+'-'+(file.offset+file.size-1)
   const signal=AbortSignal.any([deadline,AbortSignal.timeout(300000)])
   const response=await request(releases+'download/v'+manifest.version+'/update.bin',signal,range)
   let position=start
   await receive(response,file.size-start,async chunk=>{
    const {bytesWritten}=await fd.write(chunk,0,chunk.length,position)
    requireValid(bytesWritten===chunk.length,'更新缓存写入中断。')
    position+=bytesWritten
    progress(bytesWritten)
   },range+'/'+manifest.size)
  }
 }finally{await fd.close()}
 if(await digest(part)!==file.sha256){
  await unlink(part)
  throw Error('更新文件校验失败。')
 }
}

async function prepare({manifest,installed,stage,cache,onProgress=()=>{}}){
 requireValid(checked.has(manifest),'需要已验证的更新清单。')
 distinctRoots(installed,stage,cache)
 await checkReparse([resolve(installed),resolve(stage),resolve(cache)])
 installed=await directory(installed)
 stage=await directory(stage,true)
 cache=await directory(cache,true)
 distinctRoots(installed,stage,cache)
 requireValid((await readdir(stage)).length===0,'更新暂存目录必须为空。')

 const old=await inventory(installed),changed=[],sources=new Map(),pending=new Map()
 let received=0,total=0
 for(const file of manifest.files){
  const source=join(installed,file.path)
  if(old.get(file.path)===file.size&&await digest(source)===file.sha256){
   sources.set(file.path,source)
  }else{
   changed.push(file.path)
   const part=join(cache,file.sha256+'.part')
   sources.set(file.path,part)
   if(!pending.has(part)){pending.set(part,file);total+=file.size}
  }
  old.delete(file.path)
 }
 changed.push(...old.keys())
 const progress=bytes=>{received+=bytes;onProgress({received,total})}
 progress(0)
 const deadline=AbortSignal.timeout(30*60*1000)
 for(const [part,file] of pending)await download(manifest,file,part,progress,deadline)

 // Keep the candidate empty on a network failure. Never hard-link the live tree.
 requireValid(await directory(stage)===stage&&(await readdir(stage)).length===0,'更新暂存目录已变化。')
 const dirs=new Set()
 for(const [path,source] of sources){
  let dir=stage
  const parts=path.split('/'),name=parts.pop()
  for(const part of parts){
   dir=join(dir,part)
   if(!dirs.has(dir)){await mkdir(dir);dirs.add(dir)}
  }
  await copyFile(source,join(dir,name),constants.COPYFILE_EXCL)
 }
 const candidate=await inventory(stage)
 requireValid(candidate.size===manifest.files.length,'更新文件数量不符。')
 for(const file of manifest.files){
  requireValid(candidate.get(file.path)===file.size&&await digest(join(stage,file.path))===file.sha256,'更新文件校验失败。')
 }
 await checkPackage(stage,candidate,manifest.version)
 // Leave unrelated cache entries alone, including interrupted downloads.
 for(const part of pending.keys())await unlink(part).catch(()=>{})
 return changed
}

module.exports={check,prepare,release:{target,maxJSON,validate,versionParts,checkReparse,directory,inventory,checkPackage}}
