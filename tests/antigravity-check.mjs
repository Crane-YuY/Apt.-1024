// Run with node --test tests/antigravity-check.mjs. Only synthetic records are used.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdirSync,mkdtempSync,unlinkSync,rmdirSync,readFileSync} from 'node:fs'
import {scanAntigravity} from '../desktop/antigravity.mjs'

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(),'ai-apartment-ag-'))
  const dir = join(home,'.gemini','antigravity')
  mkdirSync(dir, {recursive:true})
  const file = join(dir,'conversation_summaries.db')
  const db = new DatabaseSync(file)
  t.after(() => {
    db.close()
    unlinkSync(file)
    rmdirSync(dir)
    rmdirSync(join(home,'.gemini'))
    rmdirSync(home)
  })
  return {db,home,file}
}
function define(db) {
  db.exec(`CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY, status TEXT,
    killed INTEGER DEFAULT 0, not_fully_idle INTEGER, nesting_depth INTEGER DEFAULT 0,
    parent_conversation_id TEXT, last_modified_time DATETIME, last_user_input_time DATETIME,
    title TEXT, preview TEXT, raw_summary BLOB);
    CREATE INDEX idx_conversation_summaries_last_modified_time ON conversation_summaries(last_modified_time)`)
  const put = db.prepare(`INSERT OR REPLACE INTO conversation_summaries VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
  const ts = when => new Date(when).toISOString().replace('T',' ').replace('Z','0785+00:00')
  return (id,status,when,extra={}) => put.run(id, 'CASCADE_RUN_STATUS_'+status,extra.killed??0,1,extra.depth??0,
    extra.parent??null,ts(when),extra.input?ts(extra.input):'0001-01-01 00:00:00+00:00',
    'sensitive_title','sensitive_text',Buffer.from('sensitive_raw'))
}
test('missing or incompatible database',async t=>{
  const {db,home}=fixture(t)
  assert.equal((await scanAntigravity(join(home,'empty'))).ready,false)
  db.exec('CREATE TABLE conversation_summaries (conversation_id TEXT, title TEXT)')
  assert.equal((await scanAntigravity(home)).ready,false)
})
test('known states only, no historical replay or conversation payloads; waiting, finish, failure, restart',async t=>{
  const {db,home,file}=fixture(t)
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const put=define(db)
  put('cold','IDLE',now)
  put('unknown','SOMETHING_NEW',now)
  put('yesterday','RUNNING',now-86400000)
  put('parent','RUNNING',now-2500,{input:now-6200})
  put('agent','RUNNING',now-1000,{parent:'parent',depth:1})
  put('orphan','WAITING_FOR_USER_INPUT',now-2000,{depth:1})
  put('alreadyKilled','RUNNING',now-500,{killed:1})
  const before=readFileSync(file)
  const first=await scanAntigravity(home)
  assert(first.ready)
  assert.equal(first.recent.length,0)
  assert.deepEqual(first.tasks,[
    {id:'parent',kind:'thread',start:now-6200,stage:'正在处理'},
    {id:'orphan',kind:'agent',start:now-2000,stage:'等待你输入'},
    {id:'agent',kind:'agent',parent:'parent',start:now-1000,stage:'正在处理'}
  ])
  assert(!JSON.stringify(first).includes('sensitive'))
  assert.deepEqual(before,readFileSync(file))
  now+=2000
  put('parent','WAITING_FOR_APPROVAL',now)
  put('orphan','FAILED',now)
  put('agent','IDLE',now,{killed:1})
  const second=await scanAntigravity(home)
  assert.equal(second.tasks[0].stage,'等待你确认')
  assert.equal(second.tasks[0].start,first.tasks[0].start)
  assert.deepEqual(Object.fromEntries(second.recent.map(x=>[x.id,x.result])),{orphan:'error',agent:'cancel'})
  now+=2000
  put('parent','IDLE',now)
  const third=await scanAntigravity(home)
  assert.equal(third.tasks.length,0)
  assert.equal(third.recent[0].result,'done')
  now+=4600
  put('parent','RUNNING',now)
  const resumed=await scanAntigravity(home)
  assert.equal(resumed.tasks[0].start,now)
  assert.equal(resumed.recent.length,2)
  now+=1400
  assert.equal((await scanAntigravity(home)).recent.length,0)
})
test('minimal schema, WAL writer, and no infinite active status',async t=>{
  const {db,home}=fixture(t)
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  db.exec("PRAGMA journal_mode=WAL; CREATE TABLE conversation_summaries(conversation_id TEXT, status TEXT, last_modified_time INTEGER)")
  db.prepare("INSERT INTO conversation_summaries VALUES(?, ?, ?)").run('a','RUNNING',now)
  assert.equal((await scanAntigravity(home)).tasks.length,1)
  now+=46*60*1000
  const old=await scanAntigravity(home)
  assert.equal(old.tasks.length,0)
  assert.equal(old.recent.length,0)
})
