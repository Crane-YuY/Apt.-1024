'use strict'
const {BrowserWindow,ipcMain,screen,Tray,Menu,nativeImage,app}=require('electron')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
module.exports=function companion(win,config,file,save,throttle){
 let pet,tray,hotTimer,timeout,start,pending=false,pass=false,inside=false,closing=false
 const notify=()=>{if(!win.isDestroyed())win.webContents.send('cabin:companion',!!pet&&pet.isVisible())}
 function matches(e){
  return !!pet&&!pet.isDestroyed()&&pet.webContents===e.sender&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url===pathToFileURL(file).href+'#pet'
 }
 function returnHome(){
  if(!pet)return
  const old=pet
  pet=null
  if(!old.isDestroyed())old.destroy()
  finish()
 }
 function finish(){
  pending=false;clearInterval(hotTimer);clearTimeout(timeout)
  if(tray){tray.destroy();tray=null}
  if(closing||win.isDestroyed())return
  win.show();throttle();notify();save()
 }
 function mouse(){
  if(!pet||!pet.isVisible())return
  const c=screen.getCursorScreenPoint(),b=pet.getBounds()
  const x=c.x-b.x,y=c.y-b.y
  const over=x>=0&&x<b.width&&y>=0&&y<b.height
  // Leave the small house handle interactive even when all character pixels are click-through.
  const intercept=pass&&!(x>=0&&x<44&&y>=b.height-45&&y<=b.height)
  if(intercept!==inside){
   inside=intercept
   pet.setIgnoreMouseEvents(intercept,intercept?{forward:true}:{})
  }
  if(over!==pet._over){pet._over=over;pet.webContents.send('cabin:over',over)}
 }
 function rebuildTray(){
  tray.setContextMenu(Menu.buildFromTemplate([
   {label:'回到公寓',click:returnHome},
   {label:'鼠标穿透',type:'checkbox',checked:pass,click:()=>toggle()},
   {label:'下一位成员',click:()=>pet?.webContents.send('cabin:cycle',1)},
   {type:'separator'},{label:'退出AI公寓',click:()=>app.quit()}
  ]))
 }
 function toggle(){
  pass=!pass;config.through=pass
  pet.webContents.send('cabin:through',pass)
  mouse();rebuildTray();save()
 }
 function geometry(size,anchor){
  const w=[194,250,316,390][size],h=Math.round(w*1.29)
  const a=screen.getDisplayMatching(anchor).workArea
  const x=anchor.x+Math.round((anchor.width-w)/2),y=anchor.y+anchor.height-h
  return {x:Math.max(a.x,Math.min(x,a.x+a.width-w)),y:Math.max(a.y,Math.min(y,a.y+a.height-h)),width:w,height:h}
 }
 function store(){
  if(!pet||pet.isDestroyed()||!pet.isVisible())return
  config.petRect=pet.getBounds();save()
 }
 function open(input){
  if(pet)return
  save()
  pending=true;inside=false;pass=!!config.through
  start={i:Number.isInteger(input?.i)&&input.i>=0&&input.i<8?input.i:1,through:pass,explicit:!!input?.explicit,seats:Array.isArray(input?.seats)?input.seats.slice(0,8):[]}
  const a=screen.getDisplayMatching(win.getBounds()).workArea
  const last=config.petRect
  const anchor=last&&['x','y','width','height'].every(k=>Number.isFinite(last[k]))?last:{x:a.x+a.width-260,y:a.y+a.height-345,width:238,height:323}
  const pos=geometry(config.petSize??1,anchor)
  const child=pet=new BrowserWindow({
   title:'AI公寓 · 桌宠',...pos,show:false,frame:false,transparent:true,backgroundColor:'#00000000',
   hasShadow:false,resizable:false,maximizable:false,minimizable:false,fullscreenable:false,skipTaskbar:true,
   alwaysOnTop:true,icon:path.join(__dirname,'apartment.ico'),webPreferences:{
    preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,
    backgroundThrottling:false,webgl:true,webSecurity:true,spellcheck:false}
  })
  child.setMenu(null);child.setBounds(pos)
  child.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  child.webContents.on('will-navigate',e=>e.preventDefault())
  child.webContents.on('will-attach-webview',e=>e.preventDefault())
  child.on('moved',store)
  child.on('closed',()=>{if(pet===child){pet=null;finish()}})
  child.webContents.on('render-process-gone',()=>{if(pet===child)returnHome()})
  timeout=setTimeout(()=>{if(pending&&pet===child)returnHome()},40000)
  child.loadFile(file,{hash:'pet'}).catch(()=>{if(pet===child)returnHome()})
 }
 ipcMain.handle('cabin:pet:boot',e=>matches(e)?start:null)
 ipcMain.on('cabin:pet',(e,command,value)=>{
  if(e.sender===win.webContents&&e.senderFrame===win.webContents.mainFrame&&e.senderFrame.url===pathToFileURL(file).href&&command==='open'){
   open(value);return
  }
  if(!matches(e))return
  if(command==='back')return returnHome()
  if(command==='size'&&(value===1||value===-1)){
   const size=Math.max(0,Math.min(3,(config.petSize??1)+value))
   if(size===(config.petSize??1))return
   config.petSize=size
   const pos=geometry(size,pet.getBounds())
   pet.setMinimumSize(1,1);pet.setMaximumSize(2000,2000);pet.setBounds(pos)
   store();return
  }
  if(command==='pass'&&tray)return toggle()
  if(command==='ready'&&pending){
   pending=false;clearTimeout(timeout)
   tray=new Tray(nativeImage.createFromPath(path.join(__dirname,'apartment.ico')))
   tray.setToolTip('AI公寓 · 点击回到公寓');tray.on('click',returnHome);rebuildTray()
   pet.showInactive()
   win.hide();throttle();notify()
   hotTimer=setInterval(mouse,100);mouse()
  }
 })
 win.on('close',()=>{closing=true;returnHome()})
 app.on('before-quit',()=>{closing=true;returnHome()})
 return {matches,returnHome}
}
