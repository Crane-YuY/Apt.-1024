'use strict'
const {BrowserWindow,ipcMain,screen,Tray,Menu,nativeImage,app}=require('electron')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
module.exports=function companion(win,config,file,save,throttle){
 let pet,tray,hotTimer,timeout,start,pending=false,pass=false,inside=false,closing=false
 let route='still',count=1,lowPower=false,mover=null,grab=null,direction=-1,walking=0,held=false
 let edgeX=0,lastStep=0,extent=null
 const notify=()=>{if(!win.isDestroyed())win.webContents.send('cabin:companion',!!pet&&pet.isVisible())}
 function matches(e){
  return !!pet&&!pet.isDestroyed()&&pet.webContents===e.sender&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url===pathToFileURL(file).href+'#pet'
 }
 function returnHome(){
  if(!pet)return
  store()
  const old=pet
  pet=null
  if(!old.isDestroyed())old.destroy()
  finish()
 }
 function finish(){
  pending=false;clearTimeout(hotTimer);clearTimeout(timeout);clearInterval(mover)
  grab=null;held=false;walking=0;count=1;route='still'
  screen.removeListener('display-removed',reflow)
  screen.removeListener('display-metrics-changed',reflow)
  if(tray){tray.destroy();tray=null}
  if(closing||win.isDestroyed())return
  win.show();throttle();notify();save()
 }
 function mouse(){
  clearTimeout(hotTimer)
  if(!pet||!pet.isVisible()||grab)return
  const c=screen.getCursorScreenPoint(),b=pet.getContentBounds()
  const x=c.x-b.x,y=c.y-b.y
  const over=x>=0&&x<b.width&&y>=0&&y<b.height
  // Coordinates and the CSS buttons are both in DIPs. Leave a few pixels of
  // tolerance around #petExitThrough (86 x 30, inset 4) and the house.
  const control=over&&((x>=b.width-94&&y<38)||(x<44&&y>=b.height-45))
  const intercept=pass&&!control
  if(intercept!==inside){
   inside=intercept
   pet.setIgnoreMouseEvents(intercept,intercept?{forward:true}:{})
  }
  if(over!==pet._over){pet._over=over;pet.webContents.send('cabin:over',over)}
  const near=pass&&x>=-48&&x<b.width+48&&y>=-48&&y<b.height+48
  hotTimer=setTimeout(mouse,near?24:100)
 }
 function rebuildTray(){
  tray.setContextMenu(Menu.buildFromTemplate([
   {label:'回到公寓',click:returnHome},
   {label:'鼠标穿透',type:'checkbox',checked:pass,click:()=>toggle()},
   {label:'下一位成员',click:()=>pet?.webContents.send('cabin:cycle',1)},
   {type:'separator'},{label:'退出AI公寓',click:()=>app.quit()}
  ]))
 }
 function toggle(enabled=!pass){
  if(pass===enabled)return
  pass=enabled;config.through=pass
  pet.webContents.send('cabin:through',pass)
  mouse();rebuildTray();save()
 }
 function geometry(size,anchor){
  const base=[194,250,316,390][size]||250
  const display=screen.getDisplayMatching(anchor),a=display.workArea
  // Align the outer extent to the four-DIP pixel grid. Chromium rounds the
  // far edge of a transparent Windows window outwards at 125% and 150%.
  const inset=process.platform==='win32'&&[1.25,1.5].includes(display.scaleFactor)?1:0
  const extentFor=(value,limit)=>Math.min(4*Math.floor(limit/4),4*Math.round(value/4))-inset
  const w=extentFor(base*(1+.81*(count-1)),a.width)
  const h=extentFor(base*1.29,a.height)
  const x=anchor.x+Math.round((anchor.width-w)/2)
  const y=route==='walk'?a.y+a.height-h:anchor.y+anchor.height-h
  return {x:Math.max(a.x,Math.min(x,a.x+a.width-w)),y:Math.max(a.y,Math.min(y,a.y+a.height-h)),width:w,height:h}
 }
 function store(){
  if(!pet||pet.isDestroyed()||!pet.isVisible())return
  config.petRect=pet.getBounds();save()
 }
 // setPosition() round-trips the current physical size through integer
 // DIPs. On fractional Windows scales that rounding can grow the window on
 // every move. Always use the requested extent, never a measured size.
 function move(x,y){
  pet.setBounds({x,y,...extent},false)
 }
 // Work-area coordinates are Electron DIPs. No window titles, pixels or other applications are read.
 function speed(v){
  if(walking===v)return
  walking=v;pet?.webContents.send('cabin:motion',v)
 }
 function step(){
  if(!pet||!pet.isVisible())return
  const now=Date.now(),dt=Math.max(0,Math.min(100,now-lastStep))*.001
  lastStep=now
  if(grab){
   if(now-grab.began>60000){drop();return}
   const p=screen.getCursorScreenPoint()
   const a=screen.getDisplayNearestPoint(p).workArea
   const x=Math.max(a.x,Math.min(a.x+a.width-grab.w,p.x-grab.dx))
   const y=Math.max(a.y,Math.min(a.y+a.height-grab.h,p.y-grab.dy))
   if(x!==grab.x||y!==grab.y){
    move(x,y)
    grab.x=x;grab.y=y
   }
   return
  }
  if(route!=='walk'||held||pet._over&&!inside){speed(0);return}
  const b=pet.getBounds(),a=screen.getDisplayMatching(b).workArea
  const end=a.x+a.width-extent.width
  if(end<=a.x){speed(0);return}
  const stride=Math.max(38,b.height*.189)
  edgeX+=direction*dt*stride
  if(edgeX<=a.x||edgeX>=end){
   direction=edgeX<=a.x?1:-1;edgeX=Math.max(a.x,Math.min(end,edgeX))
  }
  speed(direction)
  const x=Math.round(edgeX)
  if(x!==b.x)move(x,a.y+a.height-extent.height)
 }
 function motionTimer(){
  clearInterval(mover)
  if(grab||route==='walk')mover=setInterval(step,grab?16:lowPower?66:34)
  if(!grab&&route!=='walk')speed(0)
 }
 function drop(){
  if(!grab)return
  const {w,h}=grab
  grab=null
  const b=pet.getBounds()
  const target=geometry(config.petSize??1,b)
  if(target.width!==w||target.height!==h||route==='walk')reflow()
  else{edgeX=b.x;lastStep=Date.now();motionTimer()}
  store();mouse()
 }
 function reflow(){
  if(!pet||pet.isDestroyed()||grab)return
  const pos=geometry(config.petSize??1,pet.getBounds())
  const b=pet.getBounds()
  const changed=extent.width!==pos.width||extent.height!==pos.height
  extent={width:pos.width,height:pos.height}
  if(changed||Math.abs(pos.x-b.x)>1||Math.abs(pos.y-b.y)>1)pet.setBounds(pos,false)
  edgeX=pos.x;lastStep=Date.now();motionTimer()
  pet.webContents.send('cabin:layout',{count,route})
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
  extent={width:pos.width,height:pos.height}
  const child=pet=new BrowserWindow({
   title:'AI公寓 · 桌宠',...pos,show:false,frame:false,transparent:true,backgroundColor:'#00000000',
   hasShadow:false,resizable:false,maximizable:false,minimizable:false,fullscreenable:false,skipTaskbar:true,
   alwaysOnTop:true,icon:path.join(__dirname,'apartment.ico'),webPreferences:{
    preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,
    backgroundThrottling:false,webgl:true,webSecurity:true,spellcheck:false}
  })
  child.setMenu(null)
  child.setMinimumSize(1,1);child.setMaximumSize(8192,8192);child.setBounds(pos,false)
  child.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  child.webContents.on('will-navigate',e=>e.preventDefault())
  child.webContents.on('will-attach-webview',e=>e.preventDefault())
  child.on('blur',drop)
  screen.on('display-removed',reflow)
  screen.on('display-metrics-changed',reflow)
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
  if(command==='back'||command==='workboard'){
   returnHome()
   if(command==='workboard'&&!win.isDestroyed())win.webContents.send('cabin:workboard')
   return
  }
  if(command==='layout'&&Number.isInteger(value?.count)&&value.count>0&&value.count<=4&&['walk','sit','still'].includes(value.route)){
   route=value.route;count=value.count;lowPower=value.lowPower===true
   reflow();return
  }
  if(command==='hold'){held=!!value;return}
  if(command==='grab'&&!grab&&!pass&&pet.isVisible()){
   const b=pet.getBounds()
   const dx=value?.x,dy=value?.y
   if(!Number.isFinite(dx)||!Number.isFinite(dy)||dx<0||dy<0||dx>b.width||dy>b.height)return
   grab={w:extent.width,h:extent.height,x:b.x,y:b.y,dx:Math.round(dx),dy:Math.round(dy),began:Date.now()}
   speed(0);motionTimer();step();return
  }
  if(command==='drop'){if(grab)step();return drop()}
  if(command==='size'&&!grab&&(value===1||value===-1)){
   const size=Math.max(0,Math.min(3,(config.petSize??1)+value))
   if(size===(config.petSize??1))return
   config.petSize=size
   reflow();store();return
  }
  if(command==='pass'&&tray&&typeof value==='boolean')return toggle(value)
  if(command==='hot'&&tray&&pass)return mouse()
  if(command==='ready'&&pending){
   pending=false;clearTimeout(timeout)
   tray=new Tray(nativeImage.createFromPath(path.join(__dirname,'apartment.ico')))
   tray.setToolTip('AI公寓 · 点击回到公寓');tray.on('click',returnHome);rebuildTray()
   pet.showInactive()
   win.hide();throttle();notify()
   mouse()
  }
 })
 win.on('close',event=>{if(!event.defaultPrevented){closing=true;returnHome()}})
 app.on('before-quit',()=>{closing=true;returnHome()})
 return {matches,returnHome,
  updateBanter(rows){if(pet&&!pet.isDestroyed())pet.webContents.send('cabin:banter',rows)}
 }
}
