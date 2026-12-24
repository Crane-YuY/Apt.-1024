import assert from 'node:assert/strict'
import {readFileSync as read,readdirSync as list} from 'node:fs'
import {join} from 'node:path'
import {test} from 'node:test'
import vm from 'node:vm'
import {Bone,BufferGeometry,Float32BufferAttribute,Group,Skeleton,SkinnedMesh,Uint8BufferAttribute} from 'three'
import {sleeveContact} from '../desktop/src/reach.js'
import {createRequire} from 'node:module'
import {napClock,mayDoze} from '../desktop/src/napController.js'
import models from '../desktop/models.cjs'

const ids=JSON.parse(read('desktop/residents.json'))

test('AI Apartment ships only authenticated meshes and their matching weight streams',async()=>{
 assert.equal(ids.length,8)
 assert.equal(new Set(ids).size,8)
 assert.deepEqual(list('assets').sort(),[...ids].sort())
 for(const [index,id] of ids.entries()){
  const dir=join('assets',id)
  assert.deepEqual(list(dir).sort(),['close.bin.enc','close.glb.enc','room.bin.enc','room.glb.enc'],id)
  for(const tier of ['room','close']){
   const [mesh,weights]=await models.readMesh('assets',index,tier)
   assert(mesh instanceof ArrayBuffer&&weights instanceof ArrayBuffer)
   const bin=Buffer.from(mesh)
   assert.equal(bin.toString('ascii',0,4),'glTF')
   assert.equal(bin.readUInt32LE(8),bin.length)
   const gltf=JSON.parse(bin.toString('utf8',20,20+bin.readUInt32LE(12)))
   assert.equal(gltf.meshes.length,1)
   assert(!gltf.images.some(image=>image.uri))
   const vertices=gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION].count
   assert.equal(weights.byteLength,vertices*8,id+' '+tier)
  }
 }
})

test('model encryption generates fresh salts and nonces and authenticates the full path and data',async()=>{
 const input=Buffer.from('synthetic model sample')
 const first=await models.seal(ids[0],'room.glb',input)
 const second=await models.seal(ids[0],'room.glb',input)
 assert.deepEqual(Buffer.from(await models.unseal(ids[0],'room.glb',first)),input)
 assert.equal(first.length,input.length+48)
 assert(!first.includes(input))
 assert.notDeepEqual(first.subarray(4,20),second.subarray(4,20))
 assert.notDeepEqual(first.subarray(20,32),second.subarray(20,32))
 for(const offset of [0,4,20,32,first.length-1]){
  const modified=Buffer.from(first)
  modified[offset]^=1
  await assert.rejects(models.unseal(ids[0],'room.glb',modified))
 }
 for(const invalid of [input,first.subarray(0,48),first.subarray(0,-1)]){
  await assert.rejects(models.unseal(ids[0],'room.glb',invalid))
 }
 for(const [id,leaf] of [[ids[1],'room.glb'],[ids[0],'close.glb'],[ids[0],'room.bin']]){
  await assert.rejects(models.unseal(id,leaf,first))
 }
})

test('mesh requests accept only a resident index and a known tier',async()=>{
 for(const index of [-1,ids.length,0.5,NaN,null,'0','../Claude',[]]){
  assert.equal(await models.readMesh('assets',index,'room'),null)
 }
 for(const level of ['../room','room.glb','..\\room','room\0','C:\\room',['close'],null]){
  assert.equal(await models.readMesh('assets',0,level),null)
 }
})

test('desk contacts upload only dirty cuff vertices and restore the bind pose',()=>{
 const geom=new BufferGeometry()
 const pos=new Float32BufferAttribute([0,.1,.3, 0,.6,.4, 0,.3,.1, 0,.95,.4],3)
 const rest=pos.array.slice()
 geom.setAttribute('position',pos)
 geom.setAttribute('skinIndex',new Uint8BufferAttribute([1,0,0,0, 18,0,0,0, 17,0,0,0, 16,0,0,0],4))
 geom.setAttribute('skinWeight',new Uint8BufferAttribute(Array.from({length:16},(_,i)=>i%4?0:255),4,true))
 const body=new SkinnedMesh(geom)
 new Group().add(body)
 body.bind(new Skeleton(Array.from({length:38},()=>new Bone())))
 const touch=sleeveContact(body,new Bone(),new Bone())
 touch(1,false)
 assert(pos.getY(1)>.78)
 assert.deepEqual(pos.updateRanges,[{start:3,count:3}])
 const version=pos.version
 touch(1,false)
 assert.equal(pos.version,version)
 // Simulate several poses between draws. Both restored and newly moved
 // vertices have to reach the GPU on the next upload.
 body.skeleton.bones[16].position.y=-.4
 touch(1,false)
 assert.deepEqual(pos.updateRanges,[{start:3,count:9}])
 pos.clearUpdateRanges()
 touch(0,false)
 assert.deepEqual(pos.array,rest)
 assert.deepEqual(pos.updateRanges,[{start:3,count:9}])
 pos.clearUpdateRanges()
 touch(0,false)
 assert.deepEqual(pos.updateRanges,[])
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
