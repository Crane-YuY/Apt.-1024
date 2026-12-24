// Run after npm run package. Exercise real IPC, view reload and the Windows
// helper against isolated portable copies. Only the GitHub responses are local.
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {cp,mkdir,readFile,writeFile,readdir} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {_electron} from 'playwright-core'
import {createRelease} from '../tools/update-release.mjs'
import {temporaryHome} from './fake-agents.mjs'

const tmp=temporaryHome()
const base=tmp.path,installed=join(base,'应用'),appDir=join(installed,'resources/app')
const output=join(base,'fixture'),data=join(base,'数据'),profile=join(base,'profile')
const env={USERPROFILE:profile,HOME:profile,APPDATA:join(profile,'AppData/Roaming'),
 LOCALAPPDATA:join(profile,'AppData/Local'),CODEX_HOME:join(profile,'.codex'),AI_APARTMENT_HOME:data}
for(const k of ['SystemRoot','WINDIR','ComSpec','ProgramData','PATH','TEMP','TMP'])if(process.env[k])env[k]=process.env[k]
let app
try{
 for(const d of [data,env.APPDATA,env.LOCALAPPDATA])await mkdir(d,{recursive:true})
 await writeFile(join(data,'preserve.txt'),'retained')
 await cp(resolve('dist/AI公寓/应用'),installed,{recursive:true})
 const {privateKey,publicKey}=generateKeyPairSync('ed25519')
 await writeFile(join(appDir,'update-public.txt'),publicKey.export({format:'pem',type:'spki'}))
 const pkg=JSON.parse(await readFile(join(appDir,'package.json'),'utf8'))
 const {version}=pkg
 await createRelease({installed,version,output,privateKey})
 pkg.version='0.1.0'
 await writeFile(join(appDir,'package.json'),JSON.stringify(pkg))
 const rows=JSON.parse(await readFile(join(appDir,'banter.json'),'utf8'))
 rows[0][0]='OLD'
 await writeFile(join(appDir,'banter.json'),JSON.stringify(rows))
 const view=process.argv.includes('--view')
 if(view)await writeFile(join(appDir,'style.css'),'\n:root{--old-fixture:1}\n',{flag:'a'})
 app=await _electron.launch({env,executablePath:join(installed,'AI公寓.exe'),args:['--noerrdialogs']})
 const p=await app.firstWindow()
 p.setDefaultTimeout(45000)
 await app.evaluate((_,out)=>{
  const fs=process.getBuiltinModule('fs'),path=process.getBuiltinModule('path')
  globalThis.fetch=async(url,opts)=>{
   if(url.endsWith('/update.json'))return new Response(fs.readFileSync(path.join(out,'update.json')))
   if(!url.endsWith('/update.bin'))throw Error('unexpected url')
   const [a,b]=opts.headers.Range.slice(6).split('-').map(Number)
   if(b-a>1024*1024)throw Error('unchanged large asset requested')
   const fd=fs.openSync(path.join(out,'update.bin'),'r'),bytes=Buffer.alloc(b-a+1)
   try{
    fs.readSync(fd,bytes,0,bytes.length,a)
    return new Response(bytes,{status:206,headers:{'Content-Range':'bytes '+a+'-'+b+'/'+fs.fstatSync(fd).size}})
   }finally{fs.closeSync(fd)}
  }
 },output)
 await p.waitForFunction(()=>document.querySelector('#load').hidden)
 p.on('pageerror',e=>console.log(e.message))
 p.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,100))})
 const state=()=>p.evaluate(async()=>(await window.cabin.options('get')).update)
 assert.equal((await state()).portable,true)
 await p.locator('#lifePrefs').click()
 await p.locator('#openStudio').click()
 await p.locator('#queryVersion').click()
 await p.waitForFunction(()=>!document.querySelector('#queryVersion').disabled)
 assert.equal((await state()).phase,'available')
 await p.locator('#prepareUpdate').click()
 await p.waitForFunction(()=>!document.querySelector('#applyUpdate').hidden||!document.querySelector('#prepareUpdate').hidden)
 assert.equal((await state()).phase,'ready')
 assert.equal((await state()).kind,view?'view':'text')
 if(view)assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--old-fixture')),'1')
 if(await p.locator('#studioSettings').isHidden()){
  await p.locator('#lifePrefs').click()
  await p.locator('#openStudio').click()
 }
 await p.locator('#applyUpdate').click()
 if(view)await p.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue('--old-fixture')!=='1')
 for(let i=0;i<200&&(await state()).phase!=='live';i++)await delay(150)
 assert.equal((await state()).phase,'live')
 assert.notEqual((await p.evaluate(()=>window.cabin.banter()))[0][0],'OLD')
 if(view){
  assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--old-fixture')),'')
  await p.waitForFunction(()=>document.querySelector('#desktopBar img')?.naturalWidth>0)
  const [pet]=await Promise.all([app.waitForEvent('window'),p.locator('#petMode').click()])
  await pet.locator('#petInfo').waitFor({state:'attached',timeout:25000})
  assert.equal(await pet.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--old-fixture')),'')
  await pet.evaluate(()=>window.cabin.pet('back'))
 }
 console.log('Live '+(view?'view':'text')+' update passed')
 await app.close();app=null
 const txn=(await readdir(base)).find(d=>d.startsWith('.apt-update-'))
 assert.ok(txn)
 let result=''
 for(let n=0;n<160;n++){
  result=await readFile(join(base,txn,'status.txt'),'utf8').catch(()=>'')
  if(/^(confirmed|rolled-back|recovery-required|failed)/.test(result))break
  await delay(500)
 }
 assert.match(result,/^confirmed/)
 assert.equal(JSON.parse(await readFile(join(appDir,'package.json'),'utf8')).version,version)
 assert.equal(await readFile(join(data,'preserve.txt'),'utf8'),'retained')
 console.log('Installed and confirmed by real first frame, profile intact')
}finally{
 if(app)await app.close().catch(()=>{})
 await delay(1800)
 tmp.remove()
}
