import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {mkdtempSync,realpathSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import updater from '../desktop/updater.cjs'

const {confirmation,classify,createUpdater,readLines}=updater
const digest=data=>createHash('sha256').update(data).digest('hex')
const rows=Array.from({length:8},()=>['一','二'])
function temp(t){
 const base=realpathSync(mkdtempSync(join(tmpdir(),'apartment-update-')))
 t.after(()=>rmSync(base,{recursive:true,force:true}))
 return base
}
function fixture(t){
 const base=temp(t),installed=join(base,'应用')
 mkdirSync(join(installed,'resources/app'),{recursive:true})
 writeFileSync(join(installed,'resources/app/Updater.exe'),'trusted')
 const input=JSON.stringify(rows)
 const manifest={version:'3.0.0',files:[{path:'resources/app/banter.json',sha256:digest(input)}]}
 const log={base,calls:0,handoffs:[],previews:[],quit:false}
 const transport={
  async check(){return manifest},
  async prepare({stage,onProgress}){
   log.calls++;log.stage=stage
   mkdirSync(join(stage,'resources/app'),{recursive:true})
   writeFileSync(join(stage,manifest.files[0].path),input)
   onProgress({received:10,total:10})
   return ['resources/app/package.json',manifest.files[0].path]
  }
 }
 const options={installed,version:'2.0.4',portable:true,transport,
  preview:(...args)=>log.previews.push(args),quit:()=>log.quit=true,
  launch:(exe,args,opts)=>{
   const child=new EventEmitter()
   child.unref=()=>{}
   log.handoffs.push({exe,args,opts})
   queueMicrotask(()=>child.emit('spawn'))
   return child
  }}
 return {log,options,manifest,transport,api:createUpdater(options)}
}
test('preview only signed display files, never an unknown or main-process change',()=>{
 const pkg=['resources/app/package.json','resources/app/Updater.exe']
 assert.equal(classify(pkg),'restart')
 assert.equal(classify(['AI公寓.exe','resources/app/style.css']),'restart')
 assert.equal(classify([...pkg,'resources/app/banter.json']),'text')
 assert.equal(classify([...pkg,'resources/app/banter.json','resources/app/style.css']),'view')
 for(const f of ['shell.cjs','preload.cjs','assets/id/room.glb.enc','new.dat']){
  assert.equal(classify([...pkg,'resources/app/style.css','resources/app/'+f]),'restart')
 }
 assert.deepEqual(readLines(JSON.stringify(rows)),rows)
 for(const bad of [[],rows.slice(1),[[],...rows.slice(1)]])assert.throws(()=>readLines(JSON.stringify(bad)))
})
test('one trusted handoff after explicit approval, only verified dialogue goes live',async t=>{
 const {api,log}=fixture(t)
 await api.action('restart')
 await api.action('check')
 await Promise.all([api.action('prepare'),api.action('prepare')])
 assert.equal(log.calls,1)
 assert.equal(api.status().phase,'ready')
 assert.equal(log.handoffs.length,0)
 await api.action('apply')
 assert.deepEqual(log.previews,[[rows,null]])
 assert.equal(api.status().phase,'live')
 api.close();api.close()
 assert.equal(log.handoffs.length,1)
 const {exe,args,opts}=log.handoffs[0]
 assert.equal(args[0],String(process.pid))
 assert.equal(args[1],digest(readFileSync(join(opts.cwd,'index.json'))))
 assert.equal(args[2],'on-exit')
 assert.equal(readFileSync(exe,'utf8'),'trusted')
 assert.equal(dirname(log.stage),opts.cwd)
})
test('tampering between staging and approval aborts preview and install',async t=>{
 const {api,log,manifest}=fixture(t)
 await api.action('check');await api.action('prepare')
 writeFileSync(join(log.stage,manifest.files[0].path),'[]')
 await api.action('apply')
 assert.equal(api.status().phase,'retry')
 api.close()
 assert.equal(log.previews.length+log.handoffs.length,0)
})
test('deferring a queued update preserves the old installation',async t=>{
 const {api,log}=fixture(t)
 for(const action of ['check','prepare','onExit','defer'])await api.action(action)
 api.close()
 assert.equal(log.handoffs.length,0)
 assert.equal(existsSync(dirname(log.stage)),false)
 assert.equal(existsSync(join(log.base,'应用')),true)
})
test('restart cannot double-spawn the helper',async t=>{
 const {api,log}=fixture(t)
 for(const action of ['check','prepare','restart','restart'])await api.action(action)
 api.close()
 assert.equal(log.quit,true)
 assert.equal(log.handoffs.length,1)
 assert.equal(log.handoffs[0].args.length,2)
})
test('no install for unsigned releases, bad signatures, or development builds',async t=>{
 for(const code of ['UNSIGNED','INVALID','DEV']){
  const {options,log,transport}=fixture(t)
  if(code==='DEV')options.portable=false
  else transport.check=async()=>{throw Object.assign(Error(),{code})}
  const api=createUpdater({...options,latestTag:async()=>'3.0.0',newer:()=>true})
  for(const action of ['check','prepare','restart'])await api.action(action)
  assert.equal(api.status().phase,code==='INVALID'?'error':'manual')
  assert.equal(log.calls+log.handoffs.length,0)
 }
})
test('startup confirmation is single-use and only within an existing transaction',t=>{
 const base=temp(t),dir=join(base,'应用'),id='ab'.repeat(16),txn=join(base,'.apt-update-'+id)
 const args=['--apt-confirm='+id,'--apt-probe']
 assert.equal(confirmation(dir,args),null)
 mkdirSync(join(txn,'previous'),{recursive:true})
 assert.equal(confirmation(dir,['--apt-confirm=../']),null)
 const current=confirmation(dir,args)
 assert.equal(current.probe,true)
 current.ack()
 assert.equal(readFileSync(join(txn,'ready'),'utf8'),id)
 assert.throws(()=>current.ack())
})
test('profiles under the application tree block staging, including through junctions',async t=>{
 const {log,options}=fixture(t)
 const nested=join(options.installed,'个人资料')
 mkdirSync(nested)
 for(const location of [options.installed,nested]){
  const api=createUpdater({...options,data:location})
  await api.action('check');await api.action('prepare')
  assert.equal(api.status().phase,'manual')
  assert.match(api.status().message,/迁出/)
 }
 assert.equal(log.calls,0)
 const user=join(log.base,'数据')
 mkdirSync(user)
 assert.equal(updater.safeDataPath(options.installed,user),true)
 const link=join(log.base,'alias')
 const {symlinkSync}=await import('node:fs')
 symlinkSync(nested,link,process.platform==='win32'?'junction':'dir')
 assert.equal(updater.safeDataPath(options.installed,link),false)
})
test('failed restart preserves approved install-on-exit state',async t=>{
 for(const [action,phase,sync] of [['apply','live'],['onExit','queued'],['onExit','queued',true]]){
  const {log,options}=fixture(t)
  let first=true
  const api=createUpdater({...options,launch(...args){
   if(!first)return options.launch(...args)
   first=false
   if(sync)throw Error('no helper')
   const child=new EventEmitter()
   queueMicrotask(()=>child.emit('error',Error('locked')))
   return child
  }})
  for(const a of ['check','prepare',action,'restart'])await api.action(a)
  assert.equal(api.status().phase,phase)
  api.close()
  assert.equal(log.handoffs[0].args[2],'on-exit')
 }
})
