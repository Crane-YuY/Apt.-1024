import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readPack,anchors} from '../desktop/src/layout-pack.js'
import model from '../desktop/custom-model.cjs'
import {sampleGlb} from './model-fixture.mjs'
import services from '../desktop/services.cjs'

test('declarative furniture fits in the ten safe spots',()=>{
 const pack=readPack(JSON.parse(readFileSync('docs/example-layout.json')))
 assert.equal(new Set(anchors.map(s=>s[0])).size,6)
 assert.equal(pack.slots.length,10)
 assert.throws(()=>readPack({...pack,slots:['shelf']}))
 assert.throws(()=>readPack({...pack,pieces:[]}))
 assert.throws(()=>readPack({...pack,pieces:[['box',0,0,0,7,8,10,'#ff00cc']]}))
 assert.throws(()=>readPack({...pack,pieces:[['script',0,.5,0,.2,.2,.1,'#abcdef']]}))
})
test('GLB import accepts an embedded model and rejects invalid or external resources',()=>{
 const input=sampleGlb()
 assert.ok(model.validate(input))
 assert.throws(()=>model.validate(input.subarray(0,70)))
 const buf=Buffer.from(input)
 const index=buf.indexOf('"name"')
 assert.ok(index>0)
 buf.write('"uri" ',index)
 assert.throws(()=>model.validate(buf),/外部/)
})
test('task alerts deduplicate successive samples and exclude private details',()=>{
 const tick=services.events(),job={key:'synthetic',stage:'等待你输入',title:'DO NOT INCLUDE'}
 assert.deepEqual(tick({tasks:[job]}),['wait'])
 assert.deepEqual(tick({tasks:[job]}),[])
 const ended={tasks:[],recent:[{key:job.key,time:1000,result:'done'}]}
 assert.deepEqual(tick(ended),['done'])
 assert.deepEqual(tick(ended),[])
 assert.deepEqual(tick({tasks:[{...job,stage:'遇到错误'}]}),['error'])
})
test('semantic update checks compare full numbers and reject unexpected tags',()=>{
 assert.equal(services.newer('2.2.1','2.10.0'),true)
 assert.equal(services.newer('2.2.1','2.0.0'),false)
 assert.equal(services.newer('2.2.1','2.2.1'),false)
 assert.equal(services.newer('2.2.1','9.0.0/?'),false)
})
test('only the official release redirect is accepted',()=>{
 const path='/Crane-YuY/Apt.-1024/releases/tag/v2.0.0'
 assert.equal(services.releaseVersion('https://github.com'+path),'2.0.0')
 assert.equal(services.releaseVersion(path),'2.0.0')
 assert.equal(services.releaseVersion('https://example.invalid'+path),'')
 assert.equal(services.releaseVersion(path+'-preview'),'')
})
