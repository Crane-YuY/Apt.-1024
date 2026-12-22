// Move just the isolated transparent app window, never the system pointer.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {temporaryHome} from './fake-agents.mjs'
const require=createRequire(import.meta.url)
const {_electron}=require('playwright-core')
const tmp=temporaryHome(),profile=join(tmp.path,'profile')
const env={AI_APARTMENT_TEST:'1',AI_APARTMENT_PROFILE:profile,CODEX_HOME:join(profile,'.codex'),
 AI_APARTMENT_HOME:join(tmp.path,'state'),APPDATA:join(tmp.path,'Roaming'),LOCALAPPDATA:join(tmp.path,'Local')}
for(const d of [env.APPDATA,env.LOCALAPPDATA,profile])mkdirSync(d,{recursive:true})
for(const k of ['SystemRoot','WINDIR','ComSpec','DISPLAY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','ProgramData','PATH','USERPROFILE','HOME']){
 if(process.env[k])env[k]=process.env[k]
}
const scale=Number(process.argv[2]||1.25)
const args=['--noerrdialogs','--force-device-scale-factor='+scale]
let exe=require('electron')
if(process.argv.includes('--portable'))exe=resolve('dist/AI公寓/应用/AI公寓.exe')
else args.unshift(resolve('dist/app'))
const errors=[]
let app
try{
 app=await _electron.launch({env,executablePath:exe,args,timeout:45000})
 const p=await app.firstWindow()
 p.setDefaultTimeout(45000)
 await p.waitForFunction(()=>document.querySelector('#load')?.hidden)
 await app.evaluate(({screen})=>{
  globalThis.pos={x:0,y:0}
  screen.getCursorScreenPoint=()=>globalThis.pos
 })
 const [pet]=await Promise.all([app.waitForEvent('window',{timeout:45000}),p.evaluate(()=>document.querySelector('#petMode').click())])
 pet.on('pageerror',e=>errors.push(e.message))
 await pet.waitForSelector('#petInfo')
 await pet.waitForTimeout(1200)
 await app.evaluate(({BrowserWindow})=>{
  globalThis.child=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#pet'))
  globalThis.child.center()
 })
 await pet.waitForTimeout(240)
 const box=await app.evaluate(()=>{
  const w=globalThis.child
  globalThis.resizes=0;w.on('resize',()=>globalThis.resizes++)
  return w.getBounds()
 })
 const badge=await pet.locator('#petInfo').boundingBox()
 const x=Math.round(badge.x+badge.width/2),y=Math.round(badge.y+badge.height/2)
 await app.evaluate((_,point)=>{globalThis.pos=point},{x:box.x+x,y:box.y+y})
 await pet.mouse.move(x,y)
 await pet.evaluate(()=>{
  const el=document.querySelector('#view')
  globalThis.stats={events:0,resets:0,scale:devicePixelRatio}
  addEventListener('resize',()=>stats.events++)
  new MutationObserver(list=>stats.resets+=list.length).observe(el,{attributes:true,attributeFilter:['width','height']})
 })
 await pet.mouse.down()
 await pet.waitForFunction(()=>document.body.classList.contains('petHeld'))
 const stats=await app.evaluate(async(_,{box,x,y})=>{
  const child=globalThis.child
  let drift=0,empty=0,captures=0,travelX=0,travelY=0
  for(let n=1;n<=54;n++){
   const k=n<=36?n:72-n
   globalThis.pos={x:box.x+x-3*k,y:box.y+y-2*k}
   await new Promise(r=>setTimeout(r,22))
   const b=child.getBounds()
   travelX=Math.max(travelX,Math.abs(b.x-box.x))
   travelY=Math.max(travelY,Math.abs(b.y-box.y))
   drift=Math.max(drift,Math.abs(b.width-box.width),Math.abs(b.height-box.height))
   if(n%3===0){
    const image=await child.webContents.capturePage()
    const bytes=image.toBitmap()
    let solid=0
    for(let j=(bytes.length>>4)*4+3;j<bytes.length*.7;j+=16)if(bytes[j]>110)solid++
    if(solid<bytes.length*.001)empty++
    captures++
   }
  }
  return {travelX,travelY,drift,captures,empty,nativeResizes:globalThis.resizes}
 },{box,x,y})
 Object.assign(stats,await pet.evaluate(()=>({...globalThis.stats,held:document.body.classList.contains('petHeld')})))
 console.log('Drag metrics '+JSON.stringify(stats))
 await pet.mouse.up()
 await pet.waitForFunction(()=>!document.body.classList.contains('petHeld'))
 await pet.waitForTimeout(220)
 const w=await pet.evaluate(()=>document.querySelector('#view').width)
 await pet.evaluate(()=>document.querySelector('#petBigger').click())
 await pet.waitForFunction(w=>document.querySelector('#view').width>w+5,w)
 assert.equal(stats.held,true)
 assert.ok(stats.travelX>75&&stats.travelY>50)
 assert.equal(stats.resets,0)
 assert.ok(stats.drift<=1)
 assert.equal(stats.empty,0)
 assert.deepEqual(errors,[])
 console.log('Continuous drag, frame coverage and resize after drop passed.')
}finally{
 await app?.close()
 tmp.remove()
}
