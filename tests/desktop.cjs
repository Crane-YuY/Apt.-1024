// npm run test:desktop. Requires a graphical desktop and WebGL.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')
const {once}=require('node:events')
const {_electron}=require('playwright-core')
const electron=require('electron')

const title='合成演示项目', progress='正在核对合成资料'
const sources=['codex','antigravity','dsh','workbuddy','zcode','claude']
let step='prepare isolated fixtures'

function isolatedEnv(root,profile){
 // Keep Windows known folders resolvable. Use only fixture paths for task readers.
 const env={}
 for(const key of ['SystemRoot','WINDIR','ComSpec','DISPLAY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','ProgramData','PATH','USERPROFILE','HOME']){
  if(process.env[key])env[key]=process.env[key]
 }
 Object.assign(env,{
  AI_APARTMENT_TEST:'1',AI_APARTMENT_PROFILE:profile,CODEX_HOME:join(profile,'.codex'),
  APPDATA:join(root,'Roaming'),LOCALAPPDATA:join(root,'Local')
 })
 for(const dir of [env.APPDATA,env.LOCALAPPDATA])fs.mkdirSync(dir,{recursive:true})
 return env
}

async function checkApartment(page){
 assert.equal(await page.title(),'AI公寓 · AI Apartment')
 assert.equal(await page.locator('#inspect,#comparison').count(),0)
 assert.equal(await page.getByText(/模型对照|原图|三视图/).count(),0)
 const obsolete=await page.evaluate(()=>[...document.querySelectorAll('[title],[aria-label],[alt]')]
  .some(el=>['title','aria-label','alt'].some(k=>/模型对照|原图|三视图/.test(el.getAttribute(k)||''))))
 assert.equal(obsolete,false,'reference-image controls must not be present')
}

async function checkAvatars(page){
 const faces=page.locator('#fanFaces button .avatar')
 assert.equal(await faces.count(),8)
 const loaded=await faces.evaluateAll(elements=>Promise.all(elements.map(async(el,i)=>{
  const bg=getComputedStyle(el).backgroundImage
  const match=/^url\("([^"]+)"\)$/.exec(bg)
  if(!match||match[1]!==new URL('avatars/'+i+'.png',document.baseURI).href)return false
  const image=new Image()
  image.src=match[1]
  await image.decode()
  return image.naturalWidth>0&&image.naturalHeight>0
 })))
 assert.deepEqual(loaded,Array(8).fill(true))
}

function seedCodex(home,id){
 const turn_id=randomUUID(), timestamp=new Date().toISOString()
 const dir=join(home,'sessions',...timestamp.slice(0,10).split('-'))
 fs.mkdirSync(dir,{recursive:true})
 const file=join(dir,'rollout-fixture-'+id+'.jsonl')
 const line=(type,payload)=>JSON.stringify({timestamp:new Date().toISOString(),type,payload})+'\n'
 const event=(type,data)=>line('event_msg',{turn_id,type,...data})
 fs.writeFileSync(join(home,'session_index.jsonl'),JSON.stringify({id,thread_name:title})+'\n')
 fs.writeFileSync(file,line('session_meta',{id,timestamp,source:'cli'})+event('task_started')+
  event('agent_message',{phase:'commentary',message:progress})+event('patch_apply_begin'))
 return ()=>fs.appendFileSync(file,event('task_complete'))
}

async function close(app){
 if(!app)return
 const child=app.process()
 const running=()=>child.exitCode===null&&child.signalCode===null
 const timer=setTimeout(()=>{if(running())child.kill()},12000)
 try{await app.close()}finally{
  clearTimeout(timer)
  if(running()){
   const exited=once(child,'exit')
   child.kill()
   await exited
  }
 }
}

async function run(){
 const {seed,temporaryHome}=await import('./fake-agents.mjs')
 const temp=temporaryHome()
 let app
 try{
  const profile=join(temp.path,'profile')
  const env=isolatedEnv(temp.path,profile)
  const fixture=await seed(profile)
  const finish=seedCodex(env.CODEX_HOME,fixture.threadId)
  const dir=join(__dirname,'..','dist','app')
  step='launch desktop'
  app=await _electron.launch({executablePath:electron,args:[dir,'--noerrdialogs'],cwd:dir,env,timeout:45000})
  const errors=[]
  const observe=page=>page.on('pageerror',error=>errors.push(error.name))
  const page=await app.firstWindow({timeout:45000})
  observe(page)
  page.on('pageerror',e=>console.error(String(e).slice(0,240)))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,200))})
  page.setDefaultTimeout(45000)
  assert.equal(await app.evaluate(({app})=>app.getPath('userData')),join(env.APPDATA,'AI Apartment','偏好'))
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(960,660))
  await page.waitForFunction(()=>document.querySelector('#load')?.hidden)
  step='AI Apartment title and simplified controls'
  await checkApartment(page)
  const count=n=>page.waitForFunction(n=>Number(document.querySelector('#tasksCount').textContent)===n,n)
  const click=id=>page.locator('#'+id).click()
  const snapshot=()=>page.evaluate(()=>window.cabin.tasks())
  const enabled=s=>s.sources.filter(row=>row.enabled).map(row=>row.id)

  step='default sources and privacy preferences'
  await count(1)
  const initial=await snapshot()
  assert.deepEqual(enabled(initial),['codex'])
  assert.equal(initial.tasks[0].progress,'')
  assert.equal(initial.tasks[0].title,'Codex 对话')
  await click('tasksButton')
  assert.equal(await page.locator('#hideText').getAttribute('aria-pressed'),'true')
  const visible=show=>page.waitForFunction(({show,title,progress})=>{
   const text=document.querySelector('#activityList').textContent
   return text.includes(title)===show&&text.includes(progress)===show
  },{show,title,progress})
  await visible(false)
  await click('hideText');await visible(true)
  await click('hideText');await visible(false)

  step='six task sources and a linked child agent'
  await click('sourceButton')
  for(const id of sources.slice(1)){
   const row='#sourceRows [data-source="'+id+'"]'
   await page.locator(row).click()
   await page.locator('#sourcePanel:not([aria-busy]) '+row+'[aria-checked="true"]').waitFor()
  }
  await count(7)
  const data=await snapshot()
  assert.deepEqual(enabled(data),sources)
  assert.deepEqual(data.sources.filter(row=>row.enabled).map(row=>row.count),[1,1,1,1,1,2])
  assert.equal(new Set(data.tasks.map(t=>t.key)).size,7)
  const claude=data.tasks.filter(t=>t.source==='claude')
  assert.equal(claude.find(t=>t.kind==='agent').parent,claude.find(t=>t.kind==='thread').key)
  assert(!JSON.stringify(data).includes('fixture-only-DO-NOT-DISPLAY'))
  await click('backTasks')
  await page.locator('#activityList .parentLine').waitFor()
  assert.equal(await page.locator('#activityList .trace').count(),7)
  await fixture.end()
  await count(1)
  await page.locator('#taskPanel .close').click()

  step='switch to the pinned desktop pet and return'
  const [pet]=await Promise.all([app.waitForEvent('window',{timeout:45000}),click('petMode')])
  observe(pet)
  pet.setDefaultTimeout(45000)
  await pet.locator('#petInfo.working').waitFor()
  // A rendered pet frame can precede the native showInactive() transition.
  assert(await app.evaluate(async({BrowserWindow})=>{
   const limit=Date.now()+20000
   while(Date.now()<limit){
    const visible=BrowserWindow.getAllWindows().filter(w=>w.isVisible())
    if(visible.length===1&&visible[0].webContents.getURL().endsWith('#pet')&&visible[0].isAlwaysOnTop())return true
    await new Promise(resolve=>setTimeout(resolve,100))
   }
   return false
  }))
  const job=await pet.evaluate(async()=>(await window.cabin.tasks(true)).tasks[0])
  assert.equal(job.title,'Codex 对话')
  assert.equal(job.progress,'')
  finish()
  await pet.locator('#petInfo:not(.working)').waitFor()
  await Promise.all([pet.waitForEvent('close'),pet.locator('#petHome').evaluate(b=>b.click())])
  await count(0)
  assert.equal(app.windows().length,1)

  step='browse the quote book and speak a line'
  await click('chatButton');await click('openFan')
  assert.equal(await page.locator('#fanFaces button').count(),8)
  step='decode all eight apartment avatars'
  await checkAvatars(page)
  step='speak a line and follow the resident'
  await page.locator('#fanFaces button').nth(1).click()
  const lines=page.locator('#fanLines button')
  assert.equal(await lines.count(),24)
  const text=await lines.first().evaluate(b=>b.lastChild.textContent)
  await lines.first().click()
  await page.waitForFunction(text=>document.querySelector('#speech [data-member="1"] span')?.textContent===text,text)
  await checkApartment(page)
  assert.deepEqual(errors,[])
 }finally{
  try{await close(app)}finally{temp.remove()}
 }
}
run().then(()=>console.log('Desktop smoke test passed.')).catch(error=>{
 console.error(error.message?.split('\n')[0]?.slice(0,240))
 console.error('Desktop smoke test failed during '+step+' ('+error.name+').')
 process.exitCode=1
})
