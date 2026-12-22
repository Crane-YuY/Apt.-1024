// Run after build on an unlocked Windows desktop. Synthetic tasks, separate profile.
// An optional directory lets the same harness measure a previous unpacked app.
import {mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {setTimeout as sleep} from 'node:timers/promises'
import {seed,temporaryHome} from './fake-agents.mjs'
const require=createRequire(import.meta.url)
const {_electron}=require('playwright-core')
const home=temporaryHome(),profile=join(home.path,'profile')
const env={AI_APARTMENT_TEST:'1',AI_APARTMENT_PROFILE:profile,CODEX_HOME:join(profile,'.codex'),
 AI_APARTMENT_HOME:join(home.path,'state'),APPDATA:join(home.path,'Roaming'),LOCALAPPDATA:join(home.path,'Local')}
for(const d of [env.APPDATA,env.LOCALAPPDATA])mkdirSync(d,{recursive:true})
for(const k of ['SystemRoot','WINDIR','ComSpec','DISPLAY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','ProgramData','PATH','USERPROFILE','HOME']){
 if(process.env[k])env[k]=process.env[k]
}
const dir=resolve(process.argv[2]||'dist/app')
let app
const errors=[]
const watch=page=>{
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,480))})
 page.setDefaultTimeout(45000)
 return page
}
async function counters(p){
 await p.evaluate(()=>{
  const canvas=document.querySelector('#view'),gl=canvas.getContext('webgl2')
  if(!gl)throw Error('WebGL 2 unavailable')
  const count=globalThis.counters={frames:0,draws:0,triangles:0}
  // The default framebuffer is cleared once per presented frame. Offscreen
  // passes (shadow maps and scene caches) are counted as draws only.
  let offscreen=false
  const bind=gl.bindFramebuffer,clear=gl.clear
  gl.bindFramebuffer=function(target,fb){
   if(target!==gl.READ_FRAMEBUFFER)offscreen=!!fb
   return bind.apply(this,arguments)
  }
  gl.clear=function(mask){
   if(!offscreen&&(mask&gl.COLOR_BUFFER_BIT))count.frames++
   return clear.apply(this,arguments)
  }
  for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
   const orig=gl[key]
   gl[key]=function(mode,...args){
    count.draws++
    if(mode===gl.TRIANGLES)count.triangles+=(args[key.includes('Elements')?0:1]/3)*(key.endsWith('Instanced')?args.at(-1):1)
    return orig.call(this,mode,...args)
   }
  }
 })
}
const metrics=async p=>{
 const handles=await app.evaluate(({app})=>{
  const rows=app.getAppMetrics()
  return {cpu:rows.reduce((n,r)=>n+r.cpu.cumulativeCPUUsage,0),
   memory:rows.reduce((n,r)=>n+(r.memory.privateBytes??0),0),time:performance.now()}
 })
 return {...handles,...await p.evaluate(()=>({...globalThis.counters,hidden:document.hidden,focus:document.hasFocus(),
  pixels:document.getElementById('view').width*document.getElementById('view').height}))}
}
async function sample(name,p,warmup=3300){
 await sleep(warmup)
 if(process.env.STUDIO_SHOTS&&name!=='minimized')await p.screenshot({scale:'css',path:join(process.env.STUDIO_SHOTS,name+'.png')})
 const a=await metrics(p)
 await sleep(6000)
 const b=await metrics(p),s=(b.time-a.time)/1000,n=b.frames-a.frames
 const round=x=>Math.round(x*10)/10
 console.log(JSON.stringify({name,hidden:b.hidden,focus:b.focus,pixels:b.pixels,fps:round(n/s),
  cpuCores:Number(((b.cpu-a.cpu)/s).toFixed(3)),privateMiB:Math.round((a.memory+b.memory)/2048),
  drawsPerFrame:n?round((b.draws-a.draws)/n):0,trianglesPerFrame:n?Math.round((b.triangles-a.triangles)/n):0}))
 if(name!=='minimized'&&!b.hidden&&!n)throw Error('Visible scene stalled')
 if(name==='minimized'&&!process.argv[2]&&(n||b.pixels!==1))throw Error('Minimized view did not suspend')
 if(b.hidden&&n&&!process.argv[2])throw Error('Hidden scene still rendering')
 if(errors.length)throw Error(errors[0])
}
try{
 await seed(profile)
 app=await _electron.launch({executablePath:require('electron'),args:[dir,'--noerrdialogs'],cwd:dir,env,timeout:45000})
 const p=watch(await app.firstWindow())
 const control=(action,...args)=>app.evaluate(({BrowserWindow},[action,args])=>{
  BrowserWindow.getAllWindows().find(w=>!w.webContents.getURL().endsWith('#pet'))[action](...args)
 },[action,args])
 await p.waitForFunction(()=>document.querySelector('#load').hidden)
 // ready-to-show sets the initial bounds. Resize only after that event,
 // otherwise the native window can overwrite our requested content size.
 await app.evaluate(async({BrowserWindow})=>{
  const w=BrowserWindow.getAllWindows()[0]
  if(!w.isVisible())await new Promise((ok,fail)=>{
   const id=setTimeout(()=>fail(Error('No visible apartment window')),10000)
   w.once('show',()=>{clearTimeout(id);ok()})
  })
  if(w.isMinimized())w.restore()
  w.focus()
 })
 await control('setContentSize',1200,798)
 await p.waitForFunction(()=>Math.abs(innerWidth-1200)<3&&Math.abs(innerHeight-798)<3)
 await p.evaluate(()=>{
  for(const sel of ['#lifePrefs','#sunlight [data-val="day"]','#weather [data-val="sun"]','#closeComfort'])document.querySelector(sel).click()
  const nap=document.querySelector('#napAuto')
  if(nap.getAttribute('aria-pressed')==='true')nap.click()
  return window.cabin.setSources(['antigravity','dsh','workbuddy','zcode','claude'])
 })
 await p.waitForFunction(()=>Number(document.querySelector('#tasksCount').textContent)>=5)
 await counters(p)
 await sample('room',p,12500)
 await control('setContentSize',470,338)
 await sample('mini',p,6500)
 await control('minimize')
 await sample('minimized',p,8500)
 await control('restore')
 await p.waitForFunction(()=>!document.hidden&&document.querySelector('#view').width>1)
 await control('setContentSize',1200,798)
 await p.waitForFunction(()=>Math.abs(innerWidth-1200)<3&&Math.abs(innerHeight-798)<3)
 await sample('restore',p,6500)
 const [pet]=await Promise.all([app.waitForEvent('window',{timeout:45000}),p.evaluate(()=>document.querySelector('#petMode').click())])
 watch(pet)
 await pet.waitForSelector('#petInfo.working')
 await counters(pet)
 await sample('pet',pet,8500)
 await pet.evaluate(()=>{for(const id of ['petMore','petGroup'])document.getElementById(id).click()})
 await pet.waitForFunction(()=>document.querySelectorAll('.petBadge.working').length===4)
 await sample('fourPets',pet)
 await pet.evaluate(()=>document.getElementById('petHome').click())
 await p.waitForFunction(()=>!document.hidden)
 await sample('return',p,6500)
}finally{
 await app?.close()
 home.remove()
}
