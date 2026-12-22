import {test} from 'node:test'
import assert from 'node:assert/strict'
import {companions,gripPose,pendulum,petCamera,petQuality} from '../desktop/src/petMotion.js'
import {assignSeats,isUrgent} from '../desktop/src/assign.js'

test('pets preserve a pinned resident and prioritize urgent work without reshuffling on a focus change',()=>{
 const tasks=Array.from({length:10},(_,i)=>({key:String(i),start:i,stage:i===9?'等待你确认':'运行测试',source:i===1?'claude':'codex'}))
 const seats=assignSeats(tasks)
 assert.equal(seats.size,8)
 assert(seats.has('9'))
 assert.equal(seats.get('1'),7)
 const jobs=tasks.filter(t=>seats.has(t.key)).map(t=>({i:seats.get(t.key),urgent:isUrgent(t)}))
 const group=companions(4,jobs,true)
 assert.equal(group.length,4)
 assert(group.includes(seats.get('9')))
 assert.deepEqual(companions(group[1],jobs,true,group),group)
 assert.deepEqual(companions(3,jobs,false,group),[3])
 assert.deepEqual(companions(3,[],true,group),[3])
})
test('pet drag follows a damped swing, lands and recovers across frame rates',()=>{
 for(const dt of [1/60,.04,.083]){
  const g=pendulum()
  let pose
  for(let i=0;i<Math.ceil(.5/dt);i++){
   g.pull(800*dt,-400*dt,dt)
   pose=g.step(dt,true)
  }
  assert(pose.lift>.08&&pose.lean<0&&pose.airborne)
  const joint=()=>({rotation:{x:0,z:0}})
  const bones={'arm-1':joint(),foot1:joint()}
  const actor={i:1,hip:{...joint(),position:{y:0}},neck:joint(),body:{skeleton:{getBoneByName:key=>bones[key]}}}
  gripPose(actor,pose,.75,0)
  assert.notEqual(bones['arm-1'].rotation.z,0)
  assert.notEqual(bones.foot1.rotation.x,0)
  let hit=false
  for(let i=0;i<Math.ceil(2/dt);i++){
   pose=g.step(dt,false)
   assert(pose.lift>=0&&Math.abs(pose.lean)<=.26)
   if(pose.impact>.1)hit=true
  }
  assert(hit)
  assert(!pose.airborne&&pose.lift===0&&Math.abs(pose.lean)<.002)
 }
})
test('pet camera fits four people, and shared or battery mode reduces detail',()=>{
 for(const [w,h,n] of [[194,250,1],[856,323,4],[1024,503,4]]){
  const row=petCamera(w,h,n,'still')
  assert(row.gap>=1.7199&&row.guide>0&&row.guide<h)
  const edge=petCamera(w,h,n,'walk')
  assert(edge.y>row.y)
 }
 assert(petQuality('high',false,false,2).detail)
 assert(petQuality('auto',false,false,2).frame>petQuality('high',false,false,2).frame)
 assert(petQuality('auto',false,false,2).detail)
 assert(!petQuality('high',false,true,2).detail)
 assert(!petQuality('medium',true,false,2).detail)
 assert.equal(petQuality('high',true,true,2).ratio,1)
 assert(petQuality('low',false,false,2).frame>petQuality('high',false,false,2).frame)
})
