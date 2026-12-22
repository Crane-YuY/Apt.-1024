import assert from 'node:assert/strict'
import {readFileSync as read,readdirSync as list} from 'node:fs'
import {join} from 'node:path'
import {test} from 'node:test'
import vm from 'node:vm'
import {createRequire} from 'node:module'
import {napClock,mayDoze} from '../desktop/src/napController.js'

const ids=JSON.parse(read('desktop/residents.json'))

test('AI Apartment ships only the two mesh tiers and their matching weight streams',()=>{
 assert.equal(ids.length,8)
 assert.equal(new Set(ids).size,8)
 assert.deepEqual(list('assets').sort(),[...ids].sort())
 for(const id of ids){
  const dir=join('assets',id)
  assert.deepEqual(list(dir).sort(),['close.bin','close.glb','room.bin','room.glb'],id)
  for(const tier of ['room','close']){
   const bin=read(join(dir,tier+'.glb'))
   assert.equal(bin.toString('ascii',0,4),'glTF')
   assert.equal(bin.readUInt32LE(8),bin.length)
   const gltf=JSON.parse(bin.toString('utf8',20,20+bin.readUInt32LE(12)))
   assert.equal(gltf.meshes.length,1)
   assert(!gltf.images.some(image=>image.uri))
   const vertices=gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION].count
   assert.equal(read(join(dir,tier+'.bin')).length,vertices*8,id+' '+tier)
  }
 }
})

test('each member has a dedicated transparent PNG avatar',()=>{
 const directory=join('desktop','avatars')
 assert.deepEqual(list(directory).sort(),ids.map((_,i)=>i+'.png'))
 for(const [i,id] of ids.entries()){
  const png=read(join(directory,i+'.png'))
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a',id)
  assert.equal(png.toString('ascii',12,16),'IHDR',id)
  assert(png.readUInt32BE(16)>0&&png.readUInt32BE(20)>0,id)
  assert([4,6].includes(png[25])||png.includes('tRNS'),id+' needs transparency')
 }
})

test('startup supports a Windows profile with no appData known folder',()=>{
 const require=createRequire(import.meta.url),path=require('node:path')
 const source=read('desktop/shell.cjs','utf8').split('app.setAppUserModelId')[0]
 const root=path.resolve('synthetic'), custom=join(root,'chosen')
 for(const env of [{AI_APARTMENT_HOME:custom,APPDATA:root},{APPDATA:root},{}]){
  let calls=0
  const app={setPath(){},getPath(){calls++;throw Error('appData unavailable')},exit(){throw Error('unexpected quit')}}
  const mock={'electron':{app},'node:os':{homedir:()=>root},'node:fs':{mkdirSync(){},accessSync(){},constants:{W_OK:2}}}
  const result=vm.runInNewContext('(function(){'+source+';return data})()',{
   process:{env,execPath:process.execPath},require:key=>mock[key]??require(key),console
  })
  assert.equal(calls,env.AI_APARTMENT_HOME||env.APPDATA?0:1)
  assert.equal(result,env.AI_APARTMENT_HOME||join(root,env.APPDATA?'AI Apartment':'.ai-apartment'))
 }
})
test('desk nap, wake, nudge and cancellation leave the queue alone',()=>{
 const clock=napClock(()=>0)
 const jobs=[Object.freeze({id:6,key:'local'})]
 const step=t=>clock.step(t,jobs)
 const phase=()=>clock.frame(6).phase
 step(1);assert.equal(phase(),'idle')
 step(67);step(69);assert.equal(phase(),'sleep')
 assert.equal(clock.frame(6).lean,1)
 assert(clock.react('nudge'));assert(!clock.react('wake'))
 for(const [t,state] of [[69.3,'squeeze'],[69.8,'flat'],[70.5,'tears'],[72,'rise'],[73,'idle']]){
  step(t);assert.equal(phase(),state)
 }
 clock.step(75,jobs,false,6);assert(clock.react('wake'))
 clock.step(75.3,jobs,false);assert.equal(phase(),'wake')
 step(77);assert.equal(phase(),'idle')
 clock.step(78,jobs,true,6);clock.step(78.5,[{id:6,key:'another-task'}]);assert.equal(phase(),'idle')
 clock.step(79,jobs,true,6);clock.step(80,[]);assert.equal(phase(),'idle')
 clock.step(82,jobs,false);clock.step(900,jobs,false);assert.equal(phase(),'idle')
 assert(!mayDoze({stage:'等待你确认'}));assert(!mayDoze({stage:'遇到错误'}))
 assert.equal(jobs[0].key,'local')
})
