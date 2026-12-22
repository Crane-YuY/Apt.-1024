import fs from 'node:fs'
import {join,dirname} from 'node:path'
import {after} from 'node:test'
import {temporaryHome} from './fake-agents.mjs'
import {zstdCompressSync} from 'node:zlib'
import {strict as assert} from 'node:assert'
import {scanDsh,scanClaude} from '../desktop/dsh-claude.mjs'

const {path:dir,remove}=temporaryHome()
after(remove)
const home=join(dir,'warm')
const d=join(home,'.dsh','sessions','dir')
const c=join(home,'.claude','projects','dir')
const p='11111111-1111-1111-1111-111111111111'
const child='22222222-2222-2222-2222-222222222222'
const dsh=join(d,'session-'+p,'session.v4.jsonl.zstd')
const agent=join(d,child,'session.v4.jsonl.zstd')
const claude=join(c,p+'.jsonl')
const sub=join(c,p,'subagents','agent-abcdef1234.jsonl')
const fake=Date.now
let now=fake()
Date.now=()=>now
const check=async (fn,stages,ends=[])=>{
 const a=await fn(home)
 assert(a.ready)
 assert.deepEqual(a.tasks.map(t=>t.stage),stages)
 assert.deepEqual(a.recent.map(t=>t.result).sort(),[...ends].sort())
 assert(!JSON.stringify(a).includes('no-secret-text'))
 return a
}
const dshCheck=(...args)=>check(scanDsh,...args)
const claudeCheck=(...args)=>check(scanClaude,...args)
const add=(f,data)=>{fs.mkdirSync(dirname(f),{recursive:true});fs.appendFileSync(f,data)}
const make=(type,data={},extra={})=>JSON.stringify({type,data,time:now,...extra})+'\n'
const z=(type,data,extra)=>zstdCompressSync(make(type,data,extra))
const msg=(file,type,message,extra={})=>add(file,make(type,{}, {message,timestamp:new Date(now).toISOString(),...extra}))
assert(!(await scanDsh(home)).ready)
assert(!(await scanClaude(home)).ready)
add(dsh,z('session',{}, {id:'session-'+p,version:4,delegationDepth:0}))
add(dsh,z('session/end-seed'))
await dshCheck([])
add(dsh,z('turn/start',{turn:0}));await dshCheck(['开始处理'])
now+=1000
add(dsh,z('tool/call',{turn:0,name:'pwsh',arguments:'no-secret-text'}))
await dshCheck(['执行命令'])
add(dsh,z('tool/result',{turn:0,error:'no-secret-text'}));await dshCheck(['遇到错误'])
add(dsh,z('turn/end',{turn:80,reason:{kind:'completed'}}));await dshCheck(['遇到错误'])
const raw=z('llm/retry',{turn:0})
add(dsh,raw.subarray(0,-4));await dshCheck(['遇到错误'])
add(dsh,raw.subarray(-4));await dshCheck(['正在重试'])
now+=3000
add(agent,z('session',{}, {id:child,version:4,delegationDepth:1,parentSession:'session-'+p}))
add(agent,z('turn/start',{turn:1}));add(agent,z('tool/call',{turn:1,name:'web_fetch'}))
const ds=await dshCheck(['正在重试','查阅资料'])
assert.equal(ds.tasks[1].kind,'agent');assert.equal(ds.tasks[1].parent,ds.tasks[0].id)
add(agent,z('turn/end',{turn:1,reason:{kind:'completed'}}))
await dshCheck(['正在重试'],['done'])
add(dsh,z('turn/end',{turn:0,reason:{kind:'aborted'}}));await dshCheck([],['done','cancel'])
now+=8000
await dshCheck([])
add(dsh,z('turn/start',{turn:2}));add(dsh,z('turn/end',{turn:2,reason:{kind:'error'}}))
await dshCheck([],['error'])
add(dsh,z('turn/start',{turn:3}))
const start=(await dshCheck(['开始处理'])).tasks[0].start
now+=11*60_000
await dshCheck([])
add(dsh,z('tool/result',{turn:2}));await dshCheck([])
now+=1000
add(dsh,z('tool/result',{turn:3}))
const resumed=await dshCheck(['检查结果'])
assert.equal(resumed.tasks[0].start,start)
add(dsh,z('turn/end',{turn:3,reason:{kind:'completed'}}))
await dshCheck([],['done'])
add(dsh,z('tool/result',{turn:3}));await dshCheck([],['done'])
console.log('DSH incremental, subagents, split Zstd, expiry and same-turn recovery OK')
now=fake()
msg(claude,'user',{role:'user',content:'no-secret-text'})
await claudeCheck(['处理请求'])
now+=4000
msg(claude,'assistant',{content:[{type:'tool_use',name:'Agent',input:'no-secret-text'}],stop_reason:'tool_use'})
msg(sub,'user',{role:'user',content:'no-secret-text'})
msg(sub,'assistant',{content:[{type:'tool_use',name:'Read'}],stop_reason:'tool_use'})
const cc=await claudeCheck(['协调子代理','查看文件'])
assert.equal(cc.tasks[1].kind,'agent');assert.equal(cc.tasks[1].parent,cc.tasks[0].id)
msg(sub,'assistant',{stop_reason:'end_turn',content:[{text:'no-secret-text',type:'text'}]})
await claudeCheck(['协调子代理'],['done'])
now+=8000
msg(claude,'user',{content:[{type:'tool_result'}]});await claudeCheck(['检查结果'])
msg(claude,'system',undefined,{subtype:'api_error',retryInMs:100});await claudeCheck(['正在重试'])
msg(claude,'assistant',{content:[],stop_reason:'end_turn'});await claudeCheck([],['done'])
msg(claude,'last-prompt',undefined,{lastPrompt:'no-secret-text'});await claudeCheck([],['done'])
msg(claude,'user',{role:'user',content:'next'});await claudeCheck(['处理请求'])
msg(claude,'user',{role:'user',content:[{type:'text',text:'[Request interrupted by user]'}]});await claudeCheck([],['cancel'])
msg(claude,'assistant',{stop_reason:'stop_sequence'},{isApiErrorMessage:true});await claudeCheck([],['error'])
const prefix=make('user',{}, {message:{role:'user',content:'no-secret-text'},timestamp:new Date(now).toISOString()})
add(claude,prefix.slice(0,-2));await claudeCheck([],['error'])
add(claude,prefix.slice(-2));await claudeCheck(['处理请求'])
msg(sub,'user',{role:'user',content:'again'});await claudeCheck(['处理请求','处理请求'])
msg(claude,'assistant',{stop_reason:'end_turn'});await claudeCheck([],['done'])
now+=12000
msg(claude,'user',{role:'user',content:'stale'})
await claudeCheck(['处理请求'])
now+=5*60_000
await claudeCheck([])
console.log('Claude Code lifecycle, sidechains, fragments, stale expiry and privacy OK')
Date.now=fake


// Cold start with a long old history, a compressed frame holding several
// events, an old unclosed child and a fresh child. No historical relaunch.
const cold=join(dir,'cold')
now=fake()
const hist=join(cold,'.dsh','sessions','other','session-'+p,'session.v4.jsonl.zstd')
const arc=join(cold,'.dsh','sessions','other',child,'session.v4.jsonl.zstd')
const thread=join(cold,'.claude','projects','other',p+'.jsonl')
const stale=join(cold,'.claude','projects','other',p,'subagents','agent-cold.jsonl')
add(hist,z('session',{}, {id:'session-'+p,version:4,delegationDepth:0}))
for(let i=0;i<160;i++)add(hist,z('session/title'))
add(hist,zstdCompressSync(make('turn/start',{turn:8})+make('step/start',{turn:8})))
add(arc,z('session',{}, {id:child,parentSession:'session-'+p,delegationDepth:1}))
add(arc,z('turn/start',{turn:1},{time:now-60*60*1000}))
msg(stale,'user',{role:'user',content:'x'},{timestamp:new Date(now-30*60*1000).toISOString()})
msg(thread,'api-request-blob',{content:'x'.repeat(2*1024*1024)})
msg(thread,'user',{role:'user',content:'x'})
const [d1,d2,c1,c2]=await Promise.all([scanDsh(cold),scanDsh(cold),scanClaude(cold),scanClaude(cold)])
assert.deepEqual(d1,d2);assert.deepEqual(c1,c2)
assert.deepEqual(d1.tasks.map(t=>t.stage),['正在思考'])
assert.deepEqual(c1.tasks.map(t=>t.stage),['处理请求'])
add(hist,z('turn/end',{turn:8,reason:{kind:'completed'}}))
msg(thread,'assistant',{stop_reason:'end_turn'})
for(const scan of [scanDsh,scanClaude]){
 const a=await scan(cold)
 assert.deepEqual(a.tasks,[])
 assert.deepEqual(a.recent.map(t=>t.result),['done'])
}
console.log('Cold tail bounds, parallel scans, stale records and batch decoding OK')
