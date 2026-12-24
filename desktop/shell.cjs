'use strict'
const {app, BrowserWindow, Menu, ipcMain, screen, session}=require('electron')
const path=require('node:path')
const fs=require('node:fs')
const {pathToFileURL}=require('node:url')
const here=path.dirname(process.execPath)
const root=path.dirname(here)
// Keep existing portable installs in place. Source builds must survive npm ci.
const oldData=path.join(root,'数据')
const {homedir}=require('node:os')
const storage={userData:'偏好',sessionData:'缓存',crashDumps:'故障',logs:'日志'}
function* dataRoots(){
 const requested=process.env.AI_APARTMENT_HOME
 // Explicit and portable paths take priority, even without a Windows profile.
 if(requested&&path.isAbsolute(requested)){yield requested;return}
 if(app.isPackaged&&path.basename(here)==='应用'&&fs.existsSync(oldData))yield oldData
 for(const base of [process.env.APPDATA,process.env.XDG_CONFIG_HOME]){
  if(base&&path.isAbsolute(base))yield path.join(base,'AI Apartment')
 }
 // Some Windows profiles do not expose a Roaming known folder.
 try{yield path.join(app.getPath('appData'),'AI Apartment')}catch{}
 if(process.env.LOCALAPPDATA&&path.isAbsolute(process.env.LOCALAPPDATA))yield path.join(process.env.LOCALAPPDATA,'AI Apartment')
 try{const h=homedir();if(h&&path.isAbsolute(h))yield path.join(h,'.ai-apartment')}catch{}
}
function dataRoot(){
 for(const candidate of dataRoots()){
  try{
   for(const d of Object.values(storage)){
    const target=path.join(candidate,d)
    fs.mkdirSync(target,{recursive:true})
    fs.accessSync(target,fs.constants.W_OK)
   }
   return candidate
  }catch{}
 }
}
const data=dataRoot()
try{
 if(!data)throw Error('未能找到可写的本机数据目录')
 for(const [key,sub] of Object.entries(storage))app.setPath(key,path.join(data,sub))
}catch(e){
 console.error('AI公寓启动失败',e.message)
 if(!process.env.AI_APARTMENT_TEST)require('electron').dialog.showErrorBox('AI公寓无法启动','偏好目录不可用。请将 AI_APARTMENT_HOME 设为可写的绝对路径后再打开。')
 app.exit(1)
 return
}
app.setAppUserModelId('AIApartment.Desktop')
const prefs=path.join(data,'窗口.json')
const minW=320,minH=224
const isSmall=b=>b.width<740||b.height<535
let config={pinned:false,normal:null,mini:null,compact:false,maximized:false}
try{Object.assign(config,JSON.parse(fs.readFileSync(prefs,'utf8')))}catch{}
let buddy,win,monitor,log,services,saveTimer,changing=false,rendered=false
const page=path.join(__dirname,'index.html')
const url=pathToFileURL(page).href
const {readLines,confirmation}=require('./updater.cjs')
let startup=app.isPackaged?confirmation(here,process.argv):null
const probe=!!startup?.probe
let lines=readLines(fs.readFileSync(path.join(__dirname,'banter.json'),'utf8')),firstFrame
function onRender(){
 rendered=true;updateThrottle();reportVisibility(win.isMinimized())
 if(startup){
  try{startup.ack()}catch{app.quit();return}
  startup=null
  if(probe)app.quit()
 }
 firstFrame?.()
}
async function preview(rows,view){
 const old=lines
 lines=rows
 if(!view){
  win.webContents.send('cabin:banter',rows);buddy.updateBanter(rows)
  return
 }
 // Both the main window and future pet windows load only the same verified
 // in-memory snapshot. Never run a script reopened from the staging directory.
 const protocol=session.defaultSession.protocol
 const resources=new Map()
 const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png'}
 for(const [name,bytes] of view)resources.set(new URL(name,url).href,{bytes,mime:types[path.extname(name)]})
 let timer,registered=false
 try{
  buddy.returnHome()
  protocol.handle('file',request=>{
   const resource=resources.get(request.url.split('#')[0])
   if(!resource)return new Response(null,{status:404})
   return new Response(resource.bytes,{headers:{'Content-Type':resource.mime,'Cache-Control':'no-store'}})
  })
  registered=true
  rendered=false;updateThrottle()
  const paint=new Promise((resolve,reject)=>{
   firstFrame=resolve
   timer=setTimeout(()=>reject(Error('界面加载超时')),45000)
  })
  await Promise.all([win.loadFile(page),paint])
  win.webContents.send('cabin:notice','新版界面已生效，完全退出时完成安装。')
 }catch(error){
  lines=old
  if(registered)protocol.unhandle('file')
  if(win&&!win.isDestroyed())await win.loadFile(page)
  throw error
 }finally{clearTimeout(timer);firstFrame=null}
}
function frame(){
 const {x,y}=win.getBounds()
 const [width,height]=win.getContentSize()
 return {x,y,width,height}
}
function state(){return {suspended:win.isMinimized()||!win.isVisible(),pinned:win.isAlwaysOnTop(),compact:isSmall(frame())&&!win.isMaximized()&&!win.isFullScreen(),maximized:win.isMaximized(),fullscreen:win.isFullScreen()}}
function sync(){if(win&&!win.isDestroyed())win.webContents.send('cabin:state',state())}
function save(){
 clearTimeout(saveTimer)
 if(!win||win.isDestroyed()||win.isMinimized()||win.isFullScreen())return
 const max=win.isMaximized()
 const b=frame()
 config.maximized=max
 config.pinned=win.isAlwaysOnTop()
 config.compact=!max&&isSmall(b)
 if(!max&&b.width>=minW-2&&b.height>=minH-2){
  const key=isSmall(b)?'mini':'normal'
  // Preserve DIP sizes across fractional display scaling and native frame rounding.
  for(const k of ['width','height','x','y'])if(Math.abs(b[k]-config[key]?.[k])<=2)b[k]=config[key][k]
  config[key]=b
 }
 try{fs.writeFileSync(prefs,JSON.stringify(config,null,2))}catch{}
}
function bounds(saved,small,display){
 const valid=saved&&['x','y','width','height'].every(k=>Number.isFinite(saved[k])&&Math.abs(saved[k])<50000)&&isSmall(saved)===small
 const a=(display|| (valid?screen.getDisplayMatching(saved):screen.getPrimaryDisplay())).workArea
 const width=Math.round(Math.min(a.width,Math.max(minW,valid?saved.width:small?470:Math.min(1440,a.width*.86))))
 const height=Math.round(Math.min(a.height,Math.max(minH,valid?saved.height:small?338:Math.min(950,a.height*.85))))
 const x=valid?saved.x:a.x+(a.width-width)*(small?1:.5)-(small?18:0)
 const y=valid?saved.y:a.y+(a.height-height)*(small?1:.5)-(small?18:0)
 return {x:Math.round(Math.max(a.x,Math.min(a.x+a.width-width,x))),y:Math.round(Math.max(a.y,Math.min(a.y+a.height-height,y))),width,height}
}
function toggleMini(){
 if(changing)return
 if(win.isFullScreen()){win.once('leave-full-screen',()=>setTimeout(toggleMini,40));win.setFullScreen(false);return}
 const small=state().compact
 const current=screen.getDisplayMatching(win.getBounds())
 save()
 if(!small)config.backToMax=win.isMaximized()
 changing=true
 if(win.isMaximized())win.unmaximize()
 const apply=()=>{
  const key=small?'normal':'mini'
  const target=bounds(config[key],!small,current)
  config[key]=target
  win.setBounds(target)
  if(small&&config.backToMax)win.maximize()
  changing=false;sync();save()
 }
 setTimeout(apply,50)
}
function reportVisibility(paused){
 if(win&&!win.isDestroyed())win.webContents.send('cabin:suspended',paused)
}
function updateThrottle(){
 if(!win||win.isDestroyed())return
 const limit=!win.isVisible()||win.isMinimized()||(rendered&&!win.isAlwaysOnTop())
 if(win.webContents.getBackgroundThrottling()!==limit)win.webContents.setBackgroundThrottling(limit)
}
function pin(){win.setAlwaysOnTop(!win.isAlwaysOnTop(),'floating');updateThrottle();save();sync()}
const controls={
 rendered:onRender,
 pin,small:toggleMini,close:()=>win.close(),minimize:()=>win.minimize(),
 maximize:()=>win.isFullScreen()?win.setFullScreen(false):win.isMaximized()?win.unmaximize():win.maximize()
}
function trusted(e){return win&&!win.isDestroyed()&&e.sender===win.webContents&&e.senderFrame===win.webContents.mainFrame&&e.senderFrame.url===url}
function restore(){
 if(!win||win.isDestroyed())return
 buddy?.returnHome()
 if(win.isMinimized())win.restore()
 win.show();win.focus()
}
async function ready(){
 Menu.setApplicationMenu(null)
 const {createHub}=await import('./source-hub.mjs')
 const home=process.env.AI_APARTMENT_TEST==='1'&&path.isAbsolute(process.env.AI_APARTMENT_PROFILE||'')?process.env.AI_APARTMENT_PROFILE:homedir()
 const testing=probe||process.env.AI_APARTMENT_TEST==='1'
 const {shell}=require('electron')
 let links=false
 if(process.platform==='win32'&&!testing){
  // Microsoft Store protocol handlers can report a generic Windows launcher name.
  try{links=!!app.getApplicationNameForProtocol('codex://')}catch{}
 }
 monitor=createHub({data,home,links,codexHome:process.env.CODEX_HOME||path.join(home,'.codex')})
 log=require('./work-log.cjs')({monitor,data})
 session.defaultSession.setPermissionRequestHandler((_wc,_permission,answer)=>answer(false))
 session.defaultSession.setPermissionCheckHandler(()=>false)
 const startSmall=!!config.compact
 const key=startSmall?'mini':'normal'
 const initial=bounds(config[key],startSmall)
 config[key]=initial
 win=new BrowserWindow({
  title:'AI公寓',frame:false,show:false,skipTaskbar:probe,opacity:probe?0:1,backgroundColor:'#f2e7d8',icon:path.join(__dirname,'apartment.ico'),
  ...initial,minWidth:minW,minHeight:minH,
  resizable:true,maximizable:true,fullscreenable:true,alwaysOnTop:Boolean(config.pinned),
  webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,
    nodeIntegration:false,webSecurity:true,webgl:true,backgroundThrottling:false,spellcheck:false}
 })
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 win.webContents.on('will-attach-webview',e=>e.preventDefault())
 buddy=require('./companion.cjs')(win,config,page,save,updateThrottle)
 services=require('./services.cjs').desktopServices({win,data,restore,monitor,updateThrottle,save,testing,preview})
 ipcMain.handle('cabin:banter',e=>trusted(e)||buddy.matches(e)?lines:null)
 const wardrobe=require('./custom-model.cjs').wardrobe(data,win)
 ipcMain.handle('cabin:options',(e,a,v)=>trusted(e)?services.options(a,v):null)
 ipcMain.handle('cabin:wardrobe',(e,a,i)=>{
  if(!trusted(e)&&!(a==='read'&&buddy.matches(e)))return null
  return wardrobe(a,i)
 })
 ipcMain.handle('cabin:work',(e,a,v)=>{
  if(!trusted(e)&&!(a==='nap'&&buddy.matches(e)))return null
  return log.request(a,v)
 })
 ipcMain.handle('cabin:open-task',async(e,key)=>{
  if(!trusted(e)||!links)return false
  const id=monitor.locate(key)
  if(!id)return false
  try{await shell.openExternal('codex://threads/'+id);return true}catch{return false}
 })
 const {readMesh}=require('./models.cjs')
 ipcMain.handle('cabin:mesh',async(e,index,level)=>{
  if(!trusted(e)&&!buddy.matches(e))return null
  return readMesh(path.join(__dirname,'assets'),index,level)
 })
 ipcMain.handle('cabin:tasks',(e,includeText)=>{
  if(!trusted(e)&&!buddy.matches(e))return null
  return log.attach(monitor.snapshot(trusted(e)&&includeText===true))
 })
 ipcMain.handle('cabin:sources',(e,ids,includeText)=>{
  if(!trusted(e))return null
  try{return log.attach(monitor.configure(ids,includeText===true))}catch{return null}
 })
 ipcMain.handle('cabin:inbox',async e=>{
  if(!trusted(e))return false
  try{
   const dir=path.join(data,'任务接入')
   fs.mkdirSync(dir,{recursive:true})
   try{fs.copyFileSync(path.join(__dirname,'任务接入.md'),path.join(dir,'接入说明.md'),fs.constants.COPYFILE_EXCL)}catch{}
   return !(await require('electron').shell.openPath(dir))
  }catch{return false}
 })
 ipcMain.handle('cabin:state',e=>trusted(e)?state():null)
 ipcMain.on('cabin:control',(e,cmd)=>{
  if(trusted(e)&&typeof cmd==='string'&&Object.hasOwn(controls,cmd))controls[cmd]()
 })
 for(const ev of ['resize','move','maximize','unmaximize','restore','enter-full-screen','leave-full-screen','always-on-top-changed']){
  win.on(ev,()=>{
   if(changing||win.isMinimized())return
   if(ev!=='move')sync()
   clearTimeout(saveTimer);saveTimer=setTimeout(save,240)
  })
 }
 // Windows can keep document.hidden false for minimized frameless windows.
 win.on('minimize',()=>{clearTimeout(saveTimer);reportVisibility(true);updateThrottle()})
 win.on('hide',()=>reportVisibility(true))
 win.on('show',()=>reportVisibility(win.isMinimized()))
 win.on('focus',()=>{if(!win.isMinimized())reportVisibility(false)})
 win.on('restore',()=>{reportVisibility(false);updateThrottle()})
 if(!probe)win.on('close',save)
 win.on('closed',()=>{clearTimeout(saveTimer);win=null})
 win.once('ready-to-show',()=>{win.setBounds(initial);if(config.maximized)win.maximize();win.showInactive();reportVisibility(win.isMinimized());sync()})
 await win.loadFile(page)
}
if(!app.requestSingleInstanceLock()){app.quit()}else{
 app.on('second-instance',restore)
 app.on('window-all-closed',()=>app.quit())
 app.on('before-quit',()=>{services?.close();log?.close();monitor?.close()})
 app.whenReady().then(ready).catch(err=>{
  fs.writeFileSync(path.join(data,'启动错误.txt'),String(err?.stack||err));app.quit()
 })
}
