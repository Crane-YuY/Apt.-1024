import {banter,nextQuip} from '../desktop/src/banter.js'
import {idleLines} from '../desktop/src/dialogue.js'
import assert from 'node:assert/strict'
const names=['Z.ai','DeepSeek','Grok','Qwen','Kimi','Gemini','ChatGPT','Claude']
const saved=new Map()
globalThis.localStorage={setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)}
assert.equal(new Set(banter.flat()).size,192)
for(const [i,n] of names.entries()){
 const pool=banter[i]
 assert.equal(pool.length,24)
 assert(pool.every(l=>l&&!idleLines.flat().includes(l)))
 let prev
 for(let n=0;n<9;n++){
  const cycle=Array.from({length:24},()=>nextQuip(i))
  assert.notEqual(cycle[0],prev)
  assert.equal(new Set(cycle).size,24)
  prev=cycle.at(-1)
 }
 console.log(n,pool.length,'new, total quips',pool.length+idleLines[i].length)
}
console.log('PASS')
