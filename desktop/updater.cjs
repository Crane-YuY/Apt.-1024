'use strict'
const fs=require('node:fs')
const fsp=fs.promises
const path=require('node:path')
const {createHash,randomBytes}=require('node:crypto')
const {spawn}=require('node:child_process')
const core=require('./update-core.cjs')
const {join}=path
const sha=data=>createHash('sha256').update(data).digest('hex')
const prefix='resources/app/'
const table=prefix+'banter.json'
const transient=new Set([prefix+'Updater.exe',prefix+'package.json'])
const viewFiles=new Set(['index.html','style.css','renderer.js','toolbar.png','apartment.png','scene/garden-floor.png','scene/surfaces.png',...Array.from({length:8},(_,i)=>'avatars/'+i+'.png')].map(f=>prefix+f))
function classify(changed){
 const paths=changed.filter(p=>!transient.has(p))
 if(paths.length===1&&paths[0]===table)return 'text'
 return paths.some(p=>viewFiles.has(p))&&paths.every(p=>p===table||viewFiles.has(p))?'view':'restart'
}
function readLines(input){
 const rows=JSON.parse(input)
 if(!Array.isArray(rows)||rows.length!==8||!rows.every(row=>Array.isArray(row)&&row.length>=2&&row.length<=1000&&
  row.every(line=>typeof line==='string'&&line.trim()&&line.length<=256)))throw Error('无效的台词文件')
 return rows
}
// The helper accepts only the first successful room render, never a load event.
function confirmation(installed,argv){
 const arg=argv.find(v=>/^--apt-confirm=[0-9a-f]{32}$/.test(v))
 if(!arg||path.basename(installed)!=='应用')return null
 const id=arg.split('=')[1],dir=join(path.dirname(installed),'.apt-update-'+id)
 try{
  if(!fs.lstatSync(dir).isDirectory()||!fs.lstatSync(join(dir,'previous')).isDirectory())return null
  return {probe:argv.includes('--apt-probe'),ack(){
   fs.writeFileSync(join(dir,'ready'),id,{flag:'wx'})
  }}
 }catch{return null}
}
function safeDataPath(installed,data){
 try{
  const rel=path.relative(fs.realpathSync(installed),fs.realpathSync(data))
  return path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep)
 }catch{return false}
}
function createUpdater({installed,version,portable,data,latestTag,newer,preview,quit,changed,
 transport=core,launch=spawn}){
 const base=path.dirname(installed)
 let manifest,transaction,phase='idle',message='',latest='',kind='',progress,closing=false
 const status=()=>({phase,message,latest,kind,progress,portable})
 function say(next,text=''){
  phase=next;message=text
  if(next!=='preparing')progress=undefined
  changed?.(status())
 }
 async function check(){
  if(transaction||phase==='checking'||phase==='preparing'||closing)return
  say('checking')
  latest='';manifest=null
  try{
   const publicKey=await fsp.readFile(join(__dirname,'update-public.txt'),'utf8')
   manifest=await transport.check({version,publicKey})
   if(!manifest){say('current');return}
   latest=manifest.version
   if(portable&&data&&!safeDataPath(installed,data)){
    say('manual','请先把数据目录迁出「应用」文件夹，避免更新时移动个人资料。')
    return
   }
   say(portable?'available':'manual',portable?'':'源码环境请使用发布页的便携版。')
  }catch(e){
   if(e.code==='UNSIGNED'){
    latest=await latestTag().catch(()=>'')
    if(latest&&!newer(version,latest)){say('current');return}
    say('manual','此版本未提供签名更新包，请打开发布页。')
   }else say('error','未能连接更新源或验证签名。请稍后重试。')
  }
 }
 async function prepare(){
  if(!portable||!manifest||!['available','retry'].includes(phase)||transaction||closing)return
  say('preparing')
  const dir=join(base,'.apt-update-'+randomBytes(16).toString('hex'))
  const stage=join(dir,'candidate')
  let owned=false
  try{
   if((data&&!safeDataPath(installed,data))||!(await fsp.lstat(installed)).isDirectory()||!(await fsp.lstat(base)).isDirectory())throw Error()
   await fsp.mkdir(dir);owned=true
   let lastUpdate=0
   const paths=await transport.prepare({manifest,installed,stage,cache:join(base,'.apt-cache'),
    onProgress:({received,total})=>{
     if(received===total||Date.now()-lastUpdate>=120){lastUpdate=Date.now();progress={received,total};changed?.(status())}
    }})
   const index=JSON.stringify(manifest.files.map(({path,sha256})=>({path,sha256})))
   await fsp.writeFile(join(dir,'index.json'),index,{flag:'wx'})
   // Always use the currently installed, trusted helper for the hand-off.
   const helper=await fsp.readFile(join(installed,prefix,'Updater.exe'))
   if(closing)throw Error()
   transaction={dir,stage,digest:sha(index),helper}
   kind=classify(paths)
   say('ready')
  }catch(e){
   if(owned)discard(dir)
   say('retry',e.code==='ENOSPC'?'磁盘空间不足，请清理后重试。':'下载或校验未完成。检查网络、磁盘和目录写入权限后可重试。')
  }
 }
 function discard(dir){
  // Only fresh, owned download stages. Never sweep old installs or user files.
  try{
   if(path.dirname(dir)===base&&/^\.apt-update-[a-f0-9]{32}$/.test(path.basename(dir))&&
     fs.lstatSync(dir).isDirectory()&&!fs.existsSync(join(dir,'previous')))
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:2})
  }catch{}
 }
 async function apply(){
  if(phase!=='ready'||kind==='restart'||closing)return
  say('applying')
  try{
   // Verify again after the user has had time to decide. Only these signed
   // renderer resources can become live before the full directory switch.
   let rows
   const view=kind==='view'?new Map():null
   for(const file of [table,...(view?viewFiles:[])]){
    const entry=manifest.files.find(f=>f.path===file)
    if(!entry||entry.size>32*1024**2)throw Error()
    const bytes=await fsp.readFile(join(transaction.stage,file))
    if(sha(bytes)!==entry.sha256)throw Error()
    if(file===table)rows=readLines(bytes)
    else view.set(file.slice(prefix.length),bytes)
   }
   await preview(rows,view)
   say('live','已生效。完全退出时将完成安装。')
  }catch{
   const dir=transaction.dir
   transaction=null;kind=''
   discard(dir)
   say('retry','新版界面未通过验证，已保留原版本。')
  }
 }
 function handoff(onExit,before){
  if(data&&!safeDataPath(installed,data))throw Error()
  const {dir,digest,helper}=transaction
  if(!fs.lstatSync(dir).isDirectory()||fs.realpathSync(dir).toUpperCase()!==dir.toUpperCase())throw Error()
  fs.writeFileSync(join(dir,'Updater.exe'),helper,{flag:'wx'})
  const args=[String(process.pid),digest]
  if(onExit)args.push('on-exit')
  let child
  try{child=launch(join(dir,'Updater.exe'),args,{cwd:dir,detached:true,stdio:'ignore',windowsHide:true})}
  catch(error){
   try{fs.unlinkSync(join(dir,'Updater.exe'))}catch{}
   throw error
  }
  child.once('error',()=>{
   if(onExit)return
   try{fs.unlinkSync(join(dir,'Updater.exe'))}catch{}
   say(before,'无法启动更新助手，请检查权限或手动下载。')
  })
  child.once('spawn',()=>{child.unref();if(!onExit)quit()})
 }
 function close(){
  if(closing)return
  closing=true
  if(!transaction)return
  if(['live','queued'].includes(phase)){
   try{handoff(true)}catch{}
  }else if(phase==='ready')discard(transaction.dir)
 }
 async function action(name){
  if(closing)return
  if(name==='check')await check()
  else if(name==='prepare')await prepare()
  else if(name==='apply')await apply()
  else if(name==='onExit'&&phase==='ready')say('queued','将在完全退出后安装。')
  else if(name==='defer'&&phase==='queued')say('ready')
  else if(name==='restart'&&['ready','queued','live'].includes(phase)){
   const before=phase
   say('restarting')
   try{handoff(false,before)}catch{say(before,'无法启动更新助手。')}
  }
 }
 return {status,action,close}
}
module.exports={createUpdater,confirmation,classify,readLines,safeDataPath}
