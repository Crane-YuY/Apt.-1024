// Only inspect the status columns of Antigravity's local conversation index.
// The message databases and the FTS tables are deliberately out of scope.
import {stat} from 'node:fs/promises'
import {join} from 'node:path'

const quiet = 45 * 60_000
const terminalTTL = 8_000
const running = new Map([
  ['RUNNING', '正在处理'],
  ['STREAMING', '生成答复'],
  ['EXECUTING', '执行任务'],
  ['WAITING_FOR_INPUT', '等待你输入'],
  ['WAITING_FOR_USER_INPUT', '等待你输入'],
  ['WAITING_FOR_APPROVAL', '等待你确认'],
  ['WAITING_FOR_USER_APPROVAL', '等待你确认'],
  ['AWAITING_USER_INPUT', '等待你输入'],
  ['AWAITING_USER_APPROVAL', '等待你确认']
])
const ended = new Map([
  ['IDLE','done'], ['COMPLETED','done'], ['SUCCEEDED','done'],
  ['CANCELLED','cancel'], ['CANCELED','cancel'], ['ABORTED','cancel'],
  ['KILLED','cancel'], ['FAILED','error'], ['ERROR','error']
])
const key = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v) ? v : ''
const millis = v => {
  if (typeof v === 'number') return v < 1e11 ? v * 1000 : v
  if (typeof v !== 'string') return NaN
  // A Go DATETIME may use a space and seven or more fractional digits.
  return Date.parse(v.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1'))
}
const unavailable = note => ({ready:false, note, tasks:[], recent:[]})

async function readRows(file) {
  const {DatabaseSync} = await import('node:sqlite')
  const db = new DatabaseSync(file, {readOnly:true, allowExtension:false, timeout:45})
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF')
    const columns = new Set(db.prepare('PRAGMA table_info(conversation_summaries)').all().map(c => c.name))
    const optional = (name, fallback) => columns.has(name) ? name : fallback + ' AS ' + name
    // Indexed on last_modified_time. Never deserialize title, preview, raw_summary
    // or workspace fields. Bound the window even on a very large profile.
    return db.prepare(`
      SELECT conversation_id, status, last_modified_time,
             ${optional('killed','0')}, ${optional('nesting_depth','0')},
             ${optional('parent_conversation_id','NULL')}, ${optional('last_user_input_time','NULL')}
      FROM conversation_summaries
      ORDER BY last_modified_time DESC LIMIT 128
    `).all()
  } finally {
    db.close()
  }
}

function summarize(cache, rows, now) {
  const active = new Map()
  let unsupported = false
  for (const row of rows) {
    const id = key(row.conversation_id)
    const updated = millis(row.last_modified_time)
    if (!id || !Number.isFinite(updated) || updated > now + 30_000 || updated < now - quiet) continue
    const status = String(row.status || '').toUpperCase().replace(/^CASCADE_RUN_STATUS_/, '')
    const result = Number(row.killed) === 1 ? 'cancel' : ended.get(status)
    const previous = cache.active.get(id)
    if (result) {
      // An idle snapshot alone is not a completion notification. Require a
      // transition we saw locally, so initial load or re-enabling stays quiet.
      if (previous && updated >= previous.updated && now - cache.checked < terminalTTL) {
        cache.recent.set(id, {id, result, time:now})
      }
      continue
    }
    const stage = running.get(status)
    if (!stage) { unsupported = true; continue }
    const input = millis(row.last_user_input_time)
    const start = previous?.start ?? (input > 0 && input <= updated ? input : Math.min(updated, now))
    const parent = key(row.parent_conversation_id)
    const kind = (parent || row.nesting_depth > 0) ? 'agent' : 'thread'
    active.set(id, {id, kind, ...(parent && parent !== id ? {parent} : {}), start, stage, updated})
    cache.recent.delete(id)
  }
  cache.active = active
  cache.note = unsupported ? '已忽略未知状态' : '本机会话摘要'
}

function snapshot(cache, now) {
  const tasks = []
  for (const [id, value] of cache.active) {
    const {updated, ...task} = value
    if (updated < now - quiet) cache.active.delete(id)
    else tasks.push(task)
  }
  for (const [id, event] of cache.recent) {
    if (now - event.time >= terminalTTL || now < event.time) cache.recent.delete(id)
  }
  return {ready:true, note:cache.note, tasks:tasks.sort((a,b) => a.start-b.start),
          recent:Array.from(cache.recent.values()).sort((a,b) => b.time-a.time)}
}

let state
export async function scanAntigravity(home) {
  const file = join(home, '.gemini', 'antigravity', 'conversation_summaries.db')
  const now = Date.now()
  if (!state || state.file !== file || now < state.checked || now - state.checked > 30_000) {
    state = {file, checked:0, active:new Map(), recent:new Map()}
  }
  const cache = state
  try {
    const [base,wal] = await Promise.all([stat(file), stat(file+'-wal').catch(() => null)])
    const stamp = [base.ino,base.size,base.mtimeMs,wal?.size,wal?.mtimeMs].join('/')
    // Windows may defer file timestamps until close. A periodic recheck also
    // sees changes made by a long-lived writer with an unchanged file size.
    if (cache.stamp !== stamp || now - cache.checked >= (cache.active.size ? 1200 : 4300)) {
      summarize(cache, await readRows(file), now)
      cache.checked = now
      cache.stamp = stamp
    }
    return snapshot(cache,now)
  } catch (err) {
    if (err?.code === 'ENOENT') {
      if (cache === state) state = undefined
      return unavailable('未找到本地会话库')
    }
    if (err?.errcode === 5 || err?.errcode === 6) {
      if (now - cache.checked < 5000) return snapshot(cache,now)
      return unavailable('会话库忙，稍后重试')
    }
    return unavailable('无法读取会话状态')
  }
}
