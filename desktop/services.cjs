'use strict'
const fs=require('node:fs')
const path=require('node:path')
const releases='https://github.com/Crane-YuY/Apt.-1024/releases/latest'
function newer(version,other){
 const parse=s=>/^\d+\.\d+\.\d+$/.test(s)?s.split('.').map(Number):null
 const a=parse(version),b=parse(other)
 if(!a||!b)return false
 for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]<b[i]
 return false
}
const attention=stage=>stage?.startsWith('等待你')?'wait':stage==='遇到错误'?'error':''
function events(){
 let previous=new Map()
 const seen=new Set()
 return snapshot=>{
  const notes=[],live=new Map()
  for(const job of snapshot.tasks){
   const tag=attention(job.stage)
   if(tag&&previous.get(job.key)!==tag)notes.push(tag)
   live.set(job.key,tag)
  }
  const fresh=new Set()
  for(const e of snapshot.recent||[]){
   const mark=e.key+'-'+e.time
   fresh.add(mark)
   if(!seen.has(mark)&&previous.has(e.key)&&!live.has(e.key)){
    if(e.result==='done')notes.push('done')
    if(e.result==='error'&&previous.get(e.key)!=='error')notes.push('error')
   }
  }
  previous=live;seen.clear()
  for(const mark of fresh)seen.add(mark)
  return notes
 }
}
function releaseVersion(location){
 try{
  const dest=new URL(location,releases)
  if(dest.origin!=='https://github.com')return ''
  return dest.pathname.match(/^\/Crane-YuY\/Apt\.-1024\/releases\/tag\/v(\d+\.\d+\.\d+)$/i)?.[1]||''
 }catch{return ''}
}
function latestTag(net){
 return new Promise(resolve=>{
  // Electron's fetch Response can lack a final URL. Read the redirect without
  // following it or sending credentials to a redirected host.
  const request=net.request({url:releases,method:'HEAD',redirect:'manual',credentials:'omit',useSessionCookies:false})
  let done=false
  const finish=location=>{
   if(done)return
   done=true;clearTimeout(timer)
   resolve(releaseVersion(location))
   request.abort()
  }
  const timer=setTimeout(()=>finish(''),12500)
  request.once('redirect',(_status,_method,location)=>finish(location))
  request.once('response',r=>finish(r.headers.location||''))
  request.once('error',()=>finish(''))
  request.setHeader('Cache-Control','no-cache')
  request.end()
 })
}
function desktopServices({win,data,restore,monitor,updateThrottle,save,testing,preview}){
 const {app,Menu,Tray,Notification,net,shell}=require('electron')
 const file=path.join(data,'桌面选项.json')
 const settings={notify:false,autoUpdate:false,closeToTray:false}
 try{
  const saved=JSON.parse(fs.readFileSync(file,'utf8'))
  for(const k of Object.keys(settings))settings[k]=saved[k]===true
 }catch{}
 const login=app.isPackaged&&process.platform==='win32'&&!testing
 const icon=path.join(__dirname,'apartment.ico')
 let tray,quitting=false,timer,initial=true
 const installed=path.dirname(process.execPath)
 const portable=login&&path.basename(installed)==='应用'&&path.basename(process.execPath)==='AI公寓.exe'
 const updater=require('./updater.cjs').createUpdater({
  installed,data,version:app.getVersion(),portable,latestTag:()=>latestTag(net),newer,preview,
  quit:()=>app.quit(),changed:status=>{
   if(!quitting&&!win.isDestroyed())win.webContents.send('cabin:update',status)
  }
 })
 const hints=new Set()
 function notify(title,body,activate){
  if(testing||!Notification.isSupported())return
  try{
   const hint=new Notification({title,body,icon,silent:true})
   hints.add(hint)
   hint.once('click',()=>{if(!quitting)activate()})
   hint.once('close',()=>hints.delete(hint))
   hint.once('failed',()=>hints.delete(hint))
   hint.show()
  }catch{}
 }
 function toggleTray(ev){
  if(quitting||ev.defaultPrevented||!settings.closeToTray||!win.isVisible())return
  try{
   if(!tray){
    tray=new Tray(icon)
    tray.setToolTip('AI公寓 · 点击返回')
    tray.on('click',restore)
    tray.setContextMenu(Menu.buildFromTemplate([
     {label:'打开 AI公寓',click:restore},{type:'separator'},{label:'退出 AI公寓',click:()=>app.quit()}
    ]))
   }
   ev.preventDefault()
   save();win.hide();updateThrottle()
  }catch{clearTray()}
 }
 function clearTray(){
  if(tray){tray.destroy();tray=null}
 }
 win.on('show',()=>{clearTray();updateThrottle()})
 win.prependListener('close',toggleTray)
 const changes=events()
 function remind(){
  const notes=changes(monitor.snapshot(false))
  if(!settings.notify||!notes.length)return
  const labels={wait:'待确认或输入',error:'遇到错误',done:'已完成'}
  const summary=Object.keys(labels).flatMap(k=>{
   const n=notes.filter(t=>t===k).length
   return n?[n+' 项'+labels[k]]:[]
  })
  notify('AI公寓 · 工作动态',summary.join('，'),()=>{
   restore();win.webContents.send('cabin:workboard')
  })
 }
 const interval=setInterval(remind,1200)
 interval.unref()
 const snapshot=()=>({...settings,loginAvailable:login,
  launch:login&&app.getLoginItemSettings().openAtLogin,
  version:app.getVersion(),update:updater.status(),latest:updater.status().latest,available:newer(app.getVersion(),updater.status().latest)})
 function schedule(){
  clearTimeout(timer)
  if(!settings.autoUpdate||testing||quitting)return
  timer=setTimeout(async()=>{
   await updater.action('check')
   const s=snapshot()
   if(s?.available&&!quitting&&settings.autoUpdate){
    win.webContents.send('cabin:notice','新版本 '+s.latest+' 已发布，可在公寓设置中下载')
    if(settings.notify)notify('AI公寓有新版本','点击查看 '+s.latest,()=>shell.openExternal(releases).catch(()=>{}))
   }
   schedule()
  },initial?12000:86400000)
  initial=false
 }
 schedule()
 async function options(action,value){
  try{
   if(['check','prepare','apply','onExit','defer','restart'].includes(action)&&!testing){
    await updater.action(action);return snapshot()
   }
   if(action==='download'&&!testing){await shell.openExternal(releases);return snapshot()}
   if(action==='launch'&&login&&typeof value==='boolean'){
    app.setLoginItemSettings({openAtLogin:value})
   }else if(Object.hasOwn(settings,action)&&typeof value==='boolean'){
    const updated={...settings,[action]:value}
    fs.writeFileSync(file+'.new',JSON.stringify(updated,null,2))
    fs.renameSync(file+'.new',file)
    Object.assign(settings,updated)
    if(action==='autoUpdate')schedule()
   }else if(action!=='get')return null
   return snapshot()
  }catch{return null}
 }
 function close(){
  quitting=true;updater.close();clearInterval(interval);clearTimeout(timer);clearTray()
  for(const note of hints)note.close()
  hints.clear()
 }
 return {options,close}
}
module.exports={desktopServices,events,newer,releaseVersion}
