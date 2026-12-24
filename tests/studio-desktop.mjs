import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {temporaryHome} from './fake-agents.mjs'
import {sampleGlb} from './model-fixture.mjs'
const require=createRequire(import.meta.url)
const {_electron}=require('playwright-core')
const tmp=temporaryHome()
const profile=join(tmp.path,'profile')
const env={AI_APARTMENT_TEST:'1',AI_APARTMENT_PROFILE:profile,CODEX_HOME:join(profile,'.codex'),
 AI_APARTMENT_HOME:join(tmp.path,'state'),APPDATA:join(tmp.path,'Roaming'),LOCALAPPDATA:join(tmp.path,'Local')}
for(const d of [env.APPDATA,env.LOCALAPPDATA,profile])mkdirSync(d,{recursive:true})
for(const key of ['SystemRoot','WINDIR','ComSpec','DISPLAY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','ProgramData','PATH','USERPROFILE','HOME']){
 if(process.env[key])env[key]=process.env[key]
}
const args=['--noerrdialogs']
let exe=require('electron')
if(process.argv.includes('--portable'))exe=resolve('dist/AI公寓/应用/AI公寓.exe')
else args.unshift(resolve('dist/app'))
let app
try{
 app=await _electron.launch({env,executablePath:exe,args})
 const p=await app.firstWindow(),errors=[]
 p.on('pageerror',err=>errors.push(err.name+': '+err.message.slice(0,110)))
 p.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,160))})
 p.setDefaultTimeout(30000)
 const snap=async name=>{if(process.env.STUDIO_SHOTS)await p.screenshot({scale:'css',path:join(process.env.STUDIO_SHOTS,name+'.png')})}
 const resize=(width,height)=>app.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setContentSize(w,h),[width,height])
 const click=selector=>p.locator(selector).click()
 await resize(1200,798)
 await p.waitForFunction(()=>document.querySelector('#load').hidden)
 await click('#lifePrefs')
 await click('#sunlight [data-val="day"]')
 for(const choice of ['rain','snow','wind','sun']){
  await click('#weather [data-val="'+choice+'"]')
  await p.waitForFunction(kind=>document.body.dataset.weather===kind,choice)
 }
 await click('#openStudio')
 assert.equal(await p.locator('#visualQuality [aria-pressed=true]').getAttribute('data-value'),'auto')
 for(const q of ['low','medium','high','auto']){
  await click('#visualQuality [data-value="'+q+'"]')
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('forest.quality'))),q)
 }
 await snap('system')
 await click('#flag-closeToTray')
 await p.waitForSelector('#flag-closeToTray[aria-checked=true]')
 const visibleCanvas=()=>p.waitForFunction(()=>!document.hidden&&document.querySelector('#view').width>1,null,{polling:200})
 for(let n=0;n<(process.argv.includes('--repeat-tray')?3:1);n++){
  // A minimized or hidden window handles close differently. Start each
  // cycle with the app visible and rendering a full-size canvas.
  await app.evaluate(({BrowserWindow})=>{
   const w=BrowserWindow.getAllWindows()[0]
   if(w.isMinimized())w.restore()
   if(!w.isVisible())w.showInactive()
  })
  await visibleCanvas()
  const didClose=await app.evaluate(({BrowserWindow})=>{
   const w=BrowserWindow.getAllWindows()[0]
   if(!w.isVisible()||w.isMinimized())return false
   w.close()
   return true
  })
  assert.ok(didClose,'Window must be visible to exercise close to tray')
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isVisible()),false)
  await p.waitForFunction(()=>document.querySelector('#view').width===1,null,{polling:300})
  await app.evaluate(({app})=>app.emit('second-instance'))
  await visibleCanvas()
  console.log('Tray suspend and restore passed',n+1)
 }
 await click('#flag-closeToTray')
 await click('button[data-value="homePane"]')
 await click('#layouts button:nth-child(2)')
 await p.selectOption('#fixture','vinyl')
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('forest.decor')).slots[6]),'vinyl')
 await p.setInputFiles('#layoutFile',resolve('docs/example-layout.json'))
 await p.waitForFunction(()=>document.querySelector('#studioFeedback').textContent.includes('已导入'))
 await snap('layout')
 await click('button[data-value="modelPane"]')
 const model=join(tmp.path,'sample.glb')
 writeFileSync(model,sampleGlb())
 await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({filePaths:[file],canceled:false})},model)
 await click('#addModel')
 await p.waitForFunction(()=>!document.querySelector('#addModel').disabled)
 assert.equal(await p.locator('#modelState').textContent(),'本机造型')
 assert.ok(existsSync(join(env.AI_APARTMENT_HOME,'住户模型','6.glb')))
 await snap('model')
 await click('#visitModel');await p.waitForTimeout(1250)
 await snap('custom')
 await click('#lifePrefs');await click('#openStudio');await click('button[data-value="modelPane"]')
 await click('#resetModel')
 await p.waitForFunction(()=>document.querySelector('#modelState').textContent==='内置造型')
 assert.equal(existsSync(join(env.AI_APARTMENT_HOME,'住户模型','6.glb')),false)
 await click('#exitStudio');await click('#leave')
 await click('#tasksButton')
 await click('#wbBinding')
 await p.locator('.wbBind select[data-source="codex"]').selectOption('4')
 await p.waitForFunction(async()=> (await window.cabin.work('report')).bindings.codex===4)
 await click('#wbWeekly')
 await p.waitForSelector('#wbDownload')
 await snap('week')
 await resize(420,310)
 await snap('weekSmall')
 await p.keyboard.press('Escape')
 await p.locator('#lifePrefs').evaluate(b=>b.click())
 await click('#openStudio')
 assert.ok(await p.locator('#studioSettings').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
 await snap('small')
 assert.deepEqual(errors,[])
 assert.ok(!readFileSync(join(env.AI_APARTMENT_HOME,'工作统计.json'),'utf8').includes(profile))
 console.log('Studio OK: quality, local weather, tray, layout pack, GLB import/reset, binding, weekly card and mini UI.')
}finally{
 if(app)await app.close()
 tmp.remove()
}
