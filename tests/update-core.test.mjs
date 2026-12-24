import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {link,lstat,mkdir,mkdtemp,readFile,readdir,rm,symlink,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {after,before,test} from 'node:test'
import core from '../desktop/update-core.cjs'
import {createRelease} from '../tools/update-release.mjs'

const {privateKey,publicKey:key}=generateKeyPairSync('ed25519')
const publicKey=key.export({type:'spki',format:'pem'})
const version='2.10.0',current={version:'2.9.9',publicKey}
const base='https://github.com/Crane-YuY/Apt.-1024/releases/'
const latest=base+'latest/download/update.json',tag=base+'download/v'+version+'/'
const cdn='https://release-assets.githubusercontent.com/github-production-release-asset/123'
const index='resources/app/index.html',exe='AI公寓.exe',pkg='resources/app/package.json'
const files={
 [exe]:Buffer.alloc(550001,7),
 [index]:'更新后的页面',
 [pkg]:JSON.stringify({name:'ai-apartment',version}),
 'resources/app/Updater.exe':'helper',
 'resources/app/shell.cjs':'shell',
 'resources/app/updater.cjs':'updater',
 'resources/app/update-core.cjs':'core',
 'resources/app/update-public.txt':publicKey,
 'resources/app/banter.json':'[]',
 'resources/app/renderer.js':'renderer',
 'resources/app/preload.cjs':'preload',
 'resources/app/models.cjs':'models',
 'resources/app/empty':'',
}
let root,installed,output,manifest,json,binary,html
async function populate(folder,entries){
 for(const [name,value] of Object.entries(entries)){
  const path=join(folder,name)
  await mkdir(dirname(path),{recursive:true})
  await writeFile(path,value)
 }
}
before(async()=>{
 root=await mkdtemp(join(tmpdir(),'apartment-update-'))
 installed=join(root,'应用')
 output=join(root,'发布')
 await populate(installed,files)
 manifest=await createRelease({installed,version,output,privateKey})
 html=manifest.files.find(f=>f.path===index)
 json=await readFile(join(output,'update.json'),'utf8')
 binary=await readFile(join(output,'update.bin'))
})
after(async()=>{if(root)await rm(root,{recursive:true,force:true,maxRetries:3})})

function resign(change){
 const copy=structuredClone(manifest)
 change(copy)
 const signature=sign(null,Buffer.from(JSON.stringify(copy)),privateKey).toString('base64')
 return JSON.stringify({manifest:copy,signature})
}
function mockNetwork(t,handler){
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(options.redirect,'manual')
  assert.equal(options.credentials,'omit')
  assert.ok(options.signal instanceof AbortSignal)
  assert.equal(options.headers['Accept-Encoding'],'identity')
  assert.ok(!('Authorization' in options.headers||'Cookie' in options.headers))
  return handler(String(url),options.headers.Range)
 })
}
async function dirs(name){
 const folder=join(root,name),live=join(folder,'应用')
 await populate(live,{...files,[index]:'旧页面','obsolete.dll':'old'})
 return {installed:live,stage:join(folder,'候选'),cache:join(folder,'缓存')}
}
const range=(start=0)=>(html.offset+start)+'-'+(html.offset+html.size-1)
function partial(body,start=0){
 return new Response(body,{status:206,headers:{'Content-Range':'bytes '+range(start)+'/'+binary.length}})
}

test('签名只接受打包时登记的文件与内容',async()=>{
 const expectedFiles=Object.fromEntries(manifest.files.map(f=>[f.path,f.sha256]))
 const dest=join(root,'check-build')
 const clean=join(root,'publish')
 await populate(clean,files)
 await populate(clean,{'unused.zip':'extra'})
 await assert.rejects(createRelease({installed:clean,version,output:dest,privateKey,expectedFiles}),/清单/)
 await rm(join(clean,'unused.zip'))
 await populate(clean,{[index]:'changed'})
 await assert.rejects(createRelease({installed:clean,version,output:dest,privateKey,expectedFiles}),/改变/)
})

test('签名清单绑定应用、平台和正式版本；拒绝篡改、旧版和伪造的候选清单',async t=>{
 let body=json
 mockNetwork(t,url=>{assert.equal(url,latest);return new Response(body)})
 const verified=await core.check(current)
 assert.deepEqual(verified,manifest)
 assert.ok(Object.isFrozen(verified)&&Object.isFrozen(verified.files)&&Object.isFrozen(verified.files[0]))
 await assert.rejects(core.prepare({manifest:structuredClone(verified)}),/已验证/)
 for(const version of ['2.10.0','2.10.1','3.0.0'])assert.equal(await core.check({version,publicKey}),null)
 const wrong=generateKeyPairSync('ed25519').publicKey
 await assert.rejects(core.check({...current,publicKey:wrong}),/签名/)
 body=json.replace(version,'2.10.1')
 await assert.rejects(core.check(current),/签名/)
 for(const change of [
  m=>m.app='wrong',m=>m.platform='linux',m=>m.schema=0,m=>m.size++,
  m=>m.files[0].offset++,m=>m.files[0].size=-1,m=>m.files[1].sha256='0',
  m=>m.files[0].path='other.exe',
  ...['v2.10.0','2.11.0-beta','3.1','03.0.0','2.10.1+1','3.0.0\n'].map(v=>m=>m.version=v)
 ]){
  body=resign(change)
  await assert.rejects(core.check(current))
 }
})

test('签名清单不能遗漏必需文件，也不能用空文件替代',async t=>{
 let body
 mockNetwork(t,()=>new Response(body))
 for(const path of Object.keys(files).filter(p=>files[p].length)){
  body=resign(m=>m.files.find(f=>f.path===path).path='replacement')
  await assert.rejects(core.check(current),/不完整/,path)
  body=resign(m=>{
   m.files.find(f=>f.path===path).path='replacement'
   m.files.find(f=>f.size===0).path=path
  })
  await assert.rejects(core.check(current),/不完整/,path)
 }
})

test('发布时缺少 package.json 或更新助手为空均不生成发行文件',async()=>{
 const installed=join(root,'incomplete'),output=join(root,'rejected')
 const entries={...files}
 delete entries[pkg]
 await populate(installed,entries)
 await assert.rejects(createRelease({installed,version,output,privateKey}),/不完整/)
 await populate(installed,{[pkg]:files[pkg],'resources/app/Updater.exe':''})
 await assert.rejects(createRelease({installed,version,output,privateKey}),/不完整/)
 assert.deepEqual(await readdir(output),[])
})

test('即便签名有效也拒绝路径穿越、设备名、短文件名、大小写碰撞和文件目录冲突',async t=>{
 let body
 mockNetwork(t,()=>new Response(body))
 for(const name of ['../evil','foo/../x','D:/evil','/abs','\\\\host\\file','a\\b','a:b',
  'NUL.txt','a/COM1','lpt².dat','CON .txt','name.','a /b','ABCDEF~1','a//b',
  'a'.repeat(101),'a/'.repeat(13)+'b','ai公寓.EXE','Resources/app/theme',
  'resources/app','AI公寓.exe/file',index]){
  body=resign(m=>m.files.find(f=>f.path===pkg).path=name)
  await assert.rejects(core.check(current),/路径/,name)
 }
})

test('仅允许指定的 GitHub 跳转，区分缺少签名发布、响应超限和服务故障',async t=>{
 let response
 mockNetwork(t,()=>response())
 for(const location of [
  'http://release-assets.githubusercontent.com/a','https://release-assets.githubusercontent.com.bad.example/a',
  'https://user@objects.githubusercontent.com/a','https://github.com/other/release','file:///tmp/test'
 ]){
  response=()=>new Response(null,{status:302,headers:{location}})
  await assert.rejects(core.check(current),/来源/)
 }
 response=()=>Response.redirect(cdn)
 await assert.rejects(core.check(current),/重定向/)
 response=()=>new Response(null,{status:404})
 await assert.rejects(core.check(current),{code:'UNSIGNED'})
 response=()=>new Response('server',{status:503})
 await assert.rejects(core.check(current),/服务器/)
 response=()=>new Response(json,{headers:{'content-length':3*1024**2}})
 await assert.rejects(core.check(current),/服务器/)
 response=()=>new Response(Buffer.alloc(2*1024**2+1))
 await assert.rejects(core.check(current),/超出限制/)
})

test('单一发布文件按偏移拼接；只下载变化文件，中断后续传，复制未变文件并报告删除',async t=>{
 assert.equal(binary.length,manifest.size)
 for(const file of manifest.files){
  assert.deepEqual(binary.subarray(file.offset,file.offset+file.size),Buffer.from(files[file.path]))
 }
 const paths=await dirs('resume'),ranges=[],progress=[]
 const unrelated='0'.repeat(64)+'.part'
 await populate(paths.cache,{[unrelated]:'keep'})
 mockNetwork(t,(url,header)=>{
  if(url===latest)return Response.redirect(tag+'update.json')
  if(url===tag+'update.json')return Response.redirect(cdn+'/meta')
  if(url===cdn+'/meta')return new Response(json)
  if(url===tag+'update.bin')return Response.redirect(cdn+'/bytes')
  assert.equal(url,cdn+'/bytes')
  ranges.push(header)
  const data=Buffer.from(files[index])
  return ranges.length===1?partial(data.subarray(0,5)):partial(data.subarray(5),5)
 })
 const opts={...paths,manifest:await core.check(current),onProgress:p=>progress.push(p)}
 await assert.rejects(core.prepare(opts),/中断/)
 assert.deepEqual(await readdir(paths.stage),[])
 assert.equal((await lstat(join(paths.cache,html.sha256+'.part'))).size,5)
 assert.deepEqual(await core.prepare(opts),[index,'obsolete.dll'])
 assert.deepEqual(await readdir(paths.cache),[unrelated])
 assert.equal(await readFile(join(paths.cache,unrelated),'utf8'),'keep')
 assert.deepEqual(ranges,['bytes='+range(),'bytes='+range(5)])
 assert.deepEqual(progress.at(-1),{received:html.size,total:html.size})
 assert.equal(await readFile(join(paths.installed,index),'utf8'),'旧页面')
 assert.equal(await readFile(join(paths.installed,'obsolete.dll'),'utf8'),'old')
 await assert.rejects(lstat(join(paths.stage,'obsolete.dll')),{code:'ENOENT'})
 for(const [path,value] of Object.entries(files))assert.deepEqual(await readFile(join(paths.stage,path)),Buffer.from(value))
 assert.equal((await lstat(join(paths.stage,exe))).nlink,1)
})

test('拒绝忽略范围的服务器、错误范围和篡改的内容，保持原版不动',async t=>{
 const paths=await dirs('tamper')
 let response
 mockNetwork(t,url=>url===latest?new Response(json):response())
 const opts={...paths,manifest:await core.check(current)}
 response=()=>new Response(binary)
 await assert.rejects(core.prepare(opts),/服务器/)
 response=()=>partial(Buffer.from(files[index]),1)
 await assert.rejects(core.prepare(opts),/服务器/)
 response=()=>partial(Buffer.alloc(html.size))
 await assert.rejects(core.prepare(opts),/校验失败/)
 assert.deepEqual(await readdir(paths.cache),[])
 assert.deepEqual(await readdir(paths.stage),[])
 assert.equal(await readFile(join(paths.installed,index),'utf8'),'旧页面')
})

test('最终检查发现复用文件已损坏时保留已下载的数据',async t=>{
 const paths=await dirs('modified')
 mockNetwork(t,url=>url===latest?new Response(json):partial(Buffer.from(files[index])))
 const opts={...paths,manifest:await core.check(current),onProgress({received,total}){
  if(received===total)writeFileSync(join(paths.installed,exe),'modified during download')
 }}
 await assert.rejects(core.prepare(opts),/校验失败/)
 assert.equal(await readFile(join(paths.cache,html.sha256+'.part'),'utf8'),files[index])
})

test('拒绝目录重叠、重解析点和缓存硬链接，禁止覆盖既有发布文件',async t=>{
 await assert.rejects(createRelease({installed,version,output,privateKey}),{code:'EEXIST'})
 assert.deepEqual(await readFile(join(output,'update.bin')),binary)
 const paths=await dirs('unsafe')
 mockNetwork(t,url=>{assert.equal(url,latest);return new Response(json)})
 const opts={...paths,manifest:await core.check(current)}
 const nested=join(paths.installed,'candidate')
 await assert.rejects(core.prepare({...opts,stage:nested}),/重叠/)
 await assert.rejects(lstat(nested),{code:'ENOENT'})
 await symlink(installed,paths.stage,'junction')
 await assert.rejects(core.prepare(opts),/重解析点|普通更新目录/)
 paths.stage=join(root,'unsafe','new')
 await mkdir(paths.cache)
 await link(join(installed,index),join(paths.cache,html.sha256+'.part'))
 await assert.rejects(core.prepare({...opts,stage:paths.stage}),/链接/)
})
