import assert from 'node:assert/strict'
import {execFile,spawn} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {copyFile,link,mkdir,mkdtemp,open,readFile,readdir,rename,rm,symlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import test from 'node:test'
import {setTimeout as sleep} from 'node:timers/promises'
import {promisify} from 'node:util'
import {buildUpdater} from '../tools/build-updater.mjs'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const read=file=>readFile(file,'utf8')
async function waitFor(file,prefix=''){
 for(let i=0;i<200;i++){
  const text=await read(file).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(text?.startsWith(prefix))return text
  await sleep(25)
 }
 assert.fail('Timed out waiting for '+file+' '+prefix)
}

// No window, no Electron profile and no access to an installed copy.
const mock=String.raw`using System;
using System.IO;

class Mock {
    static int Main(string[] args) {
        string app = AppDomain.CurrentDomain.BaseDirectory;
        string root = Directory.GetParent(Path.GetDirectoryName(app)).FullName;
        string version = File.ReadAllText(Path.Combine(app, "version"));
        File.WriteAllText(Path.Combine(root, version + ".started"), string.Join(" ", args));
        if (version == "blocked") {
            for (int i = 0; i < 250 && !File.Exists(Path.Combine(root, "locked")); i++)
                System.Threading.Thread.Sleep(20);
            return 1;
        }
        if (version == "old" || version == "crash") return 1;
        string token = args[0].Substring("--apt-confirm=".Length);
        string folder = Path.Combine(root, ".apt-update-" + token);
        File.WriteAllText(Path.Combine(folder, "ready"), version == "wrong" ? "bad" : token);
        return 0;
    }
}`

test('Windows 便携更新助手',{skip:process.platform!=='win32'},async t=>{
 const sandbox=await mkdtemp(join(tmpdir(),'apt-helper-'))
 t.after(async()=>{
  assert.equal(dirname(sandbox),tmpdir())
  await rm(sandbox,{recursive:true,force:true,maxRetries:8})
 })
 const compiler=join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
 const updater=join(sandbox,'Updater.exe'),mockExe=join(sandbox,'mock.exe')
 await buildUpdater(updater)
 await writeFile(join(sandbox,'mock.cs'),mock)
 await promisify(execFile)(compiler,['/nologo','/target:winexe','/out:'+mockExe,join(sandbox,'mock.cs')],{windowsHide:true})

 async function fixture(version='new'){
  const root=await mkdtemp(join(sandbox,'便携 版-'))
  const id=randomBytes(16).toString('hex')
  const dir=join(root,'.apt-update-'+id),app=join(root,'应用'),candidate=join(dir,'candidate')
  const previous=join(dir,'previous'),data=join(root,'数据')
  await mkdir(data)
  await writeFile(join(data,'custom'),'keep')
  for(const [folder,label] of [[app,'old'],[candidate,version]]){
   await mkdir(join(folder,'resources','app'),{recursive:true})
   await copyFile(mockExe,join(folder,'AI公寓.exe'))
   await writeFile(join(folder,'version'),label)
   await writeFile(join(folder,'resources','app','台词.json'),JSON.stringify({label}))
  }
  await copyFile(updater,join(dir,'Updater.exe'))
  const entries=await Promise.all(['AI公寓.exe','version','resources/app/台词.json'].map(async path=>({
   path,sha256:sha(await readFile(join(candidate,path))),
  })))
  const index=JSON.stringify(entries)
  await writeFile(join(dir,'index.json'),index)
  // Use an actual, already exited parent for the short-lived PID race.
  const parent=spawn(process.execPath,['-e',''],{windowsHide:true,stdio:'ignore'})
  await once(parent,'exit')
  const status=join(dir,'status.txt')
  async function run({pid=parent.pid,digest=sha(index),probe=false,interrupt=false}={}){
   const args=[String(pid),digest,...(probe?['on-exit']:[])]
   const helper=spawn(join(dir,'Updater.exe'),args,{cwd:dir,windowsHide:true,stdio:'ignore',timeout:20000})
   const done=once(helper,'exit')
   if(interrupt){
    // This isolated helper cannot finish the second rename because the test holds a lock.
    await waitFor(join(previous,'version'),'old')
    helper.kill()
   }
   const [code]=await done
   assert.deepEqual(await readdir(data),['custom'])
   assert.equal(await read(join(data,'custom')),'keep')
   return [code,(await read(status)).split(/\r?\n/)[0]]
  }
  return {root,id,dir,app,candidate,previous,data,status,entries,run}
 }

 await t.test('主进程仍在运行时等待，释放文件锁后切换并确认，保留原版',async()=>{
  const f=await fixture()
  const parent=spawn(process.execPath,['-e','process.stdin.resume()'],{windowsHide:true,stdio:['pipe','ignore','ignore']})
  const lock=await open(join(f.app,'version'),'r')
  const result=f.run({pid:parent.pid})
  try{
   await waitFor(f.status,'waiting')
   await sleep(150)
   assert.equal(await read(join(f.app,'version')),'old')
   parent.stdin.end()
   await waitFor(f.status,'installing')
   await sleep(250)
   assert.equal(await read(join(f.app,'version')),'old')
  }finally{
   parent.stdin.end()
   await lock.close()
  }
  assert.deepEqual(await result,[0,'confirmed'])
  assert.equal(await read(join(f.app,'version')),'new')
  assert.equal(await read(join(f.previous,'version')),'old')
  assert.equal(await read(join(f.root,'new.started')),'--apt-confirm='+f.id)
 })

 await t.test('退出时以隐藏探测参数启动，接受写入确认后立即退出',async()=>{
  const f=await fixture()
  assert.deepEqual(await f.run({probe:true}),[0,'confirmed'])
  assert.equal(await read(join(f.root,'new.started')),'--apt-confirm='+f.id+' --apt-probe')
 })

 for(const [version,probe] of [['crash',false],['wrong',true]]){
  await t.test(probe?'错误确认回滚，退出模式不重启原版':'启动失败回滚并重启原版',async()=>{
   const f=await fixture(version)
   assert.deepEqual(await f.run({probe}),[2,'rolled-back'])
   assert.equal(await read(join(f.app,'version')),'old')
   assert.equal(await read(join(f.candidate,'version')),version)
   if(probe)await assert.rejects(read(join(f.root,'old.started')),{code:'ENOENT'})
   else assert.equal(await waitFor(join(f.root,'old.started')),'')
  })
 }

 await t.test('断电后应用目录缺失时，可按说明移回 previous，无需重新执行助手',async()=>{
  const f=await fixture()
  const lock=await open(join(f.candidate,'version'),'r')
  try{await f.run({interrupt:true})}finally{await lock.close()}
  assert.match(await read(f.status),/installing[\s\S]*previous.*应用/)
  await rename(f.previous,f.app)
  const restored=spawn(join(f.app,'AI公寓.exe'),[],{cwd:f.app,windowsHide:true,stdio:'ignore'})
  await once(restored,'exit')
  assert.equal(await waitFor(join(f.root,'old.started')),'')
  assert.equal(await read(join(f.app,'version')),'old')
  assert.equal(await read(join(f.data,'custom')),'keep')
  assert.equal(await read(join(f.candidate,'version')),'new')
 })

 await t.test('候选目录持续被占用时将已移走的旧版还原',async()=>{
  const f=await fixture()
  const lock=await open(join(f.candidate,'version'),'r')
  try{assert.deepEqual(await f.run(),[2,'rolled-back'])}
  finally{await lock.close()}
  assert.equal(await read(join(f.app,'version')),'old')
  assert.equal(await waitFor(join(f.root,'old.started')),'')
 })

 await t.test('外部进程阻止回退时保留两版并写明手动恢复步骤',async()=>{
  const f=await fixture('blocked')
  const result=f.run()
  await waitFor(join(f.root,'blocked.started'))
  const lock=await open(join(f.app,'version'),'r')
  try{
   await writeFile(join(f.root,'locked'),'')
   assert.deepEqual(await result,[3,'recovery-required'])
   assert.match(await read(f.status),/previous.*应用/)
   assert.equal(await read(join(f.previous,'version')),'old')
   assert.equal(await read(join(f.app,'version')),'blocked')
   await assert.rejects(read(join(f.root,'old.started')),{code:'ENOENT'})
  }finally{await lock.close()}
 })

 for(const [label,tamper] of [
  ['清单摘要错误',async()=>({digest:'0'.repeat(64)})],
  ['内容被篡改',f=>writeFile(join(f.candidate,'version'),'broken')],
  ['额外文件',f=>writeFile(join(f.candidate,'extra.dll'),'extra')],
  ['路径越界',async f=>{
   const index=JSON.stringify([...f.entries,{path:'../../数据/custom',sha256:sha('keep')}])
   await writeFile(join(f.dir,'index.json'),index)
   return {digest:sha(index)}
  }],
  ['目录联接',f=>symlink(f.data,join(f.candidate,'linked'),'junction')],
  ['文件硬链接',f=>link(join(f.candidate,'version'),join(f.root,'other'))],
  ['已有确认标记',f=>writeFile(join(f.dir,'ready'),f.id)],
 ]){
  await t.test('拒绝'+label,async()=>{
   const f=await fixture()
   assert.deepEqual(await f.run(await tamper(f)),[1,'failed'])
   assert.equal(await read(join(f.app,'version')),'old')
   await assert.rejects(read(join(f.root,'new.started')),{code:'ENOENT'})
   assert.equal(await waitFor(join(f.root,'old.started')),'')
  })
 }
})
