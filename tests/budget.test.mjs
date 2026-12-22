import assert from 'node:assert/strict'
import test from 'node:test'
import {frameDelay,renderPlan} from '../desktop/src/budget.js'

const view={width:1200,height:798,dpr:2,quality:'auto',software:false,small:false,limited:false}
test('自动画质给高分屏设像素预算，保留显式高画质',()=>{
 const auto=renderPlan(view)
 assert.ok(auto.ratio**2*view.width*view.height<=2020001)
 assert.equal(auto.shadow,2048)
 const high=renderPlan({...view,quality:'high'})
 assert.ok(high.ratio>auto.ratio)
 assert.equal(high.shadow,4096)
 assert.equal(high.samples,4)
 assert.equal(renderPlan({...view,dpr:1}).ratio,1)
})
test('小窗、持续掉帧和省电各自限制开销',()=>{
 const small=renderPlan({...view,width:470,height:338,small:true})
 assert.equal(small.shadow,1024)
 assert.ok(small.ratio<=1.45)
 const slow=renderPlan({...view,limited:true})
 const eco=renderPlan({...view,quality:'low'})
 assert.deepEqual(eco,slow)
 assert.ok(eco.ratio<=1)
 assert.equal(eco.samples,0)
 assert.ok(frameDelay('auto',false,true,false,false)>frameDelay('auto',false,true,true,false))
 assert.ok(frameDelay('high',true,false,true,false)>frameDelay('high',false,false,true,false))
})
