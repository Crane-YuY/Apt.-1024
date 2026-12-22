// Run after npm run build. Only the test instance sees these synthetic task sources.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {seed,temporaryHome} from './fake-agents.mjs'
const require=createRequire(import.meta.url)
const {_electron}=require('playwright-core')
const tmp=temporaryHome()
const profile=join(tmp.path,'profile')
const env={AI_APARTMENT_TEST:'1',AI_APARTMENT_PROFILE:profile,CODEX_HOME:join(profile,'.codex'),
 AI_APARTMENT_HOME:join(tmp.path,'state'),APPDATA:join(tmp.path,'Roaming'),LOCALAPPDATA:join(tmp.path,'Local')}
for(const d of [env.APPDATA,env.LOCALAPPDATA])mkdirSync(d,{recursive:true})
for(const key of ['SystemRoot','WINDIR','ComSpec','DISPLAY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','ProgramData','PATH','USERPROFILE','HOME']){
 if(process.env[key])env[key]=process.env[key]
}
let app
try{
 const fixtures=await seed(profile)
 const dir=resolve('dist/app')
 const portable=process.argv.includes('--portable')
 const executablePath=portable?resolve('dist/AI公寓/应用/AI公寓.exe'):require('electron')
 const args=portable?['--noerrdialogs']:[dir,'--noerrdialogs']
 const scale=process.argv.find(arg=>arg.startsWith('--force-device-scale-factor='))
 if(scale)args.push(scale)
 app=await _electron.launch({executablePath,args,cwd:dir,env,timeout:45000})
 const errors=[]
 const watch=page=>{
  page.setDefaultTimeout(40000)
  page.on('pageerror',e=>errors.push(e.message))
  return page
 }
 const home=watch(await app.firstWindow())
 await home.waitForFunction(()=>document.querySelector('#load')?.hidden)
 await home.evaluate(()=>window.cabin.setSources(['antigravity','dsh','workbuddy','zcode','claude']))
 await home.waitForFunction(()=>Number(document.querySelector('#tasksCount').textContent)>=5)
 // Stub the pointer only inside this isolated Electron main process. The real
 // Windows pointer remains wherever the user left it throughout this test.
 await app.evaluate(({screen,app})=>{
  const area=screen.getPrimaryDisplay().workArea
  globalThis.testPointer={x:area.x+2,y:area.y+2}
  screen.getCursorScreenPoint=()=>globalThis.testPointer
  app.on('browser-window-created',(_event,w)=>{
   const original=w.setIgnoreMouseEvents.bind(w)
   globalThis.hitWindow=w
   w.setIgnoreMouseEvents=(ignore,options)=>{
    original(ignore,options)
    w.ignored=ignore
   }
  })
 })
 const open=async()=>{
  const [pet]=await Promise.all([app.waitForEvent('window',{timeout:45000}),home.locator('#petMode').evaluate(b=>b.click())])
  watch(pet)
  await pet.locator('#petInfo.working').waitFor()
  return pet
 }
 const pet=await open()
 const savedThrough=()=>JSON.parse(readFileSync(join(env.AI_APARTMENT_HOME,'窗口.json'),'utf8')).through
 async function moveTo(p,selector,ignored){
  const b=await p.locator(selector).boundingBox()
  assert(b)
  const pt={x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}
  await app.evaluate((_,pt)=>{
   const b=globalThis.hitWindow.getContentBounds()
   globalThis.testPointer={x:b.x+pt.x,y:b.y+pt.y}
  },pt)
  await p.mouse.move(pt.x,pt.y)
  await p.waitForTimeout(200)
  assert.equal(await app.evaluate(()=>globalThis.hitWindow.ignored),ignored,selector)
 }
 async function checkThrough(p,label){
  const exit=p.getByRole('button',{name:'关闭穿透',exact:true})
  await exit.waitFor()
  await moveTo(p,'#view',true)
  await moveTo(p,'#petHome',false)
  await moveTo(p,'#view',true)
  await moveTo(p,'#petExitThrough',false)
  assert(await p.evaluate(()=>{
   const b=document.getElementById('petExitThrough').getBoundingClientRect()
   return b.right<=innerWidth&&b.width>=80&&b.top>=0&&
    Array.from(document.querySelectorAll('.petBadge')).every(el=>{
     const name=el.querySelector('strong')
     return el.getBoundingClientRect().right<=b.left&&el.offsetHeight<=34&&name.scrollWidth<=name.clientWidth
    })
  }))
  if(process.env.STUDIO_SHOTS)await p.screenshot({scale:'css',path:join(process.env.STUDIO_SHOTS,'through-'+label+'.png')})
  await exit.click()
  await exit.waitFor({state:'hidden'})
  await moveTo(p,'#view',false)
  assert.equal(savedThrough(),false)
 }
 const hit=selector=>pet.locator(selector).evaluate(b=>b.click())
 const rect=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#pet')).getBounds())
 const start=await rect()
 assert.equal(await pet.locator('.petBadge').count(),1)
 // Cycle away and back to a released model, including superseded requests.
 const first=await pet.locator('#petInfo').getAttribute('data-member')
 await pet.evaluate(()=>{for(let i=0;i<3;i++)document.getElementById('petNext').click()})
 await pet.waitForFunction(id=>Number(document.querySelector('#petInfo').dataset.member)===(Number(id)+3)%8,first)
 await pet.evaluate(()=>{for(let i=0;i<3;i++)document.getElementById('petPrev').click()})
 await pet.waitForFunction(id=>document.querySelector('#petInfo').dataset.member===id,first)
 await pet.locator('#petInfo.working').waitFor()
 await hit('#petSmaller')
 await pet.waitForFunction(width=>innerWidth<width,start.width)
 await hit('#petThrough')
 await checkThrough(pet,'small')
 await hit('#petBigger')
 await pet.waitForFunction(width=>innerWidth>=width-2,start.width)
 await hit('#petMore');await hit('#petGroup')
 await pet.waitForFunction(()=>document.querySelectorAll('.petBadge.working').length===4)
 await pet.waitForFunction(width=>innerWidth>width,start.width)
 const grouped=await rect()
 assert(grouped.width>start.width)
 assert.equal(await pet.locator('.petBadge[data-member]').count(),4)
 assert(!await pet.evaluate(()=>document.body.textContent.includes('fixture-only-DO-NOT-DISPLAY')))
 await app.evaluate(({screen})=>{
  const area=screen.getPrimaryDisplay().workArea
  globalThis.testPointer={x:area.x+1,y:area.y+1}
 })
 await pet.waitForFunction(()=>!document.body.classList.contains('petOver'))
 await hit('[data-route="walk"]')
 const walking=await rect()
 await pet.waitForTimeout(700)
 const next=await rect()
 const area=await app.evaluate(({screen},b)=>screen.getDisplayMatching(b).workArea,next)
 assert(Math.abs(next.y+next.height-(area.y+area.height))<3)
 if(next.width+10<area.width)assert.notEqual(next.x,walking.x)
 await hit('#petThrough')
 await pet.locator('#petExitThrough').waitFor()
 await moveTo(pet,'#view',true)
 await moveTo(pet,'#petExitThrough',false)
 const stopped=await rect()
 await pet.waitForTimeout(350)
 assert.equal((await rect()).x,stopped.x)
 await pet.locator('#petExitThrough').click()
 await pet.locator('#petExitThrough').waitFor({state:'hidden'})
 await hit('#petMore');await hit('[data-route="sit"]')
 await pet.waitForFunction(()=>document.body.dataset.route==='sit')
 const before=await rect()
 const name=await pet.locator('#petInfo').boundingBox()
 const x=Math.round(name.x+name.width/2),y=Math.round(name.y+name.height/2)
 const pointer=dy=>app.evaluate((_,p)=>{globalThis.testPointer=p},{x:before.x+x,y:before.y+y+dy})
 await pointer(0)
 await pet.mouse.move(x,y);await pet.mouse.down()
 await pet.waitForFunction(()=>document.body.classList.contains('petHeld'))
 await pointer(-80)
 await pet.waitForTimeout(320)
 const moved=await rect()
 await pet.mouse.up()
 await pet.waitForFunction(()=>!document.body.classList.contains('petHeld'))
 if(before.y>area.y+80)assert(moved.y<before.y-45)
 await hit('#petThrough');await pet.waitForFunction(()=>document.body.classList.contains('through'))
 await checkThrough(pet,'group')
 await hit('#petThrough');await pet.locator('#petExitThrough').waitFor()
 await moveTo(pet,'#petHome',false)
 await Promise.all([pet.waitForEvent('close'),pet.locator('#petHome').click()])
 assert.equal(savedThrough(),true)
 const again=await open()
 await checkThrough(again,'reopen')
 await again.locator('#petThrough').evaluate(b=>b.click())
 await again.locator('#petExitThrough').waitFor()
 await again.keyboard.press('Escape')
 await again.locator('#petExitThrough').waitFor({state:'hidden'})
 assert.equal(savedThrough(),false)
 await Promise.all([again.waitForEvent('close'),again.locator('#petNotice').evaluate(b=>b.click())])
 await home.waitForFunction(()=>!document.querySelector('#taskPanel').hidden)
 await fixtures.end()
 assert.deepEqual(errors,[])
 console.log('Pet desktop test passed: simultaneous workers, overflow, walk, sit, drag, click-through and return.')
}finally{
 if(app)await app.close()
 tmp.remove()
}
