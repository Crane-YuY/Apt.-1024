// Stage tokens are shared across tools. Never use a session name, command or prompt here.
export function stageAction(stage=''){
 if(/^等待你|等待确认|等待输入|请求授权/.test(stage))return 'wait'
 if(/错误|失败|异常/.test(stage))return 'trouble'
 if(/子代理|分派|协作|协调|汇总/.test(stage))return 'team'
 if(/测试|重试|构建/.test(stage))return 'test'
 if(/搜索|网页|联网|查阅资料|浏览/.test(stage))return 'browse'
 if(/查找|读取|文档|阅读|整理资料|核对|上下文|翻阅/.test(stage))return 'archive'
 if(/图片|绘图|流程图|设计/.test(stage))return 'sketch'
 if(/思考|计划|规划|方案|推理/.test(stage))return 'think'
 if(/编写|修改|文件|生成|执行|命令|代码|编辑/.test(stage))return 'type'
 return 'keep'
}
export function workZone(action){
 if(action==='team'||action==='think'||action==='sketch')return 'ideas'
 if(action==='wait'||action==='archive')return action
 return 'desk'
}
// Change gestures at once. Move only for a durable change of room. While crossing
// the apartment, never bounce between destinations on adjacent tool calls.
export function planMove(u,job,t){
 const fresh=u.shiftKey!==job.key
 if(fresh){
  u.shiftKey=job.key;u.nextZone='';u.workAction='type';u.zone=''
 }
 const action=stageAction(job.stage)
 if(action!=='keep'||u.workAction==='wait'||u.workAction==='trouble')u.workAction=action==='keep'?'type':action
 const desired=workZone(u.workAction)
 if(desired!==u.nextZone){u.nextZone=desired;u.changedAt=t}
 const alert=desired==='wait'
 if(fresh||!u.zone)return desired
 if(u.zone===desired||u.dozing)return null
 if(!alert&&u.zone!=='wait'&&(u.trip||t-u.movedAt<9||t-u.changedAt<4))return null
 if(alert&&t-u.changedAt<.85)return null
 return desired
}

// Virtual birthdays assigned by the apartment. These are not official dates.
const birthdays=[309,414,505,607,713,822,928,1118]
const festivals={101:'元旦',214:'情人节',314:'圆周率日',401:'愚人节',501:'劳动节',601:'儿童节',1001:'国庆节',1024:'程序员节',1031:'万圣节',1224:'平安夜',1225:'圣诞节',1231:'跨年夜'}
export function calendar(date){
 const month=date.getMonth()+1,day=month*100+date.getDate()
 const m=60*date.getHours()+date.getMinutes()
 const meal=m>=420&&m<555?'早餐':m>=690&&m<765?'午餐':m>=1050&&m<1200?'晚餐':''
 const nap=m>=1350||m<390?'夜休':m>=765&&m<840?'午睡':''
 const birthday=birthdays.indexOf(day)
 return {day,month,meal,nap,birthday,late:m<330||m>=1380,festival:festivals[day]||'',snowSeason:month>=11||month<=2}
}

// Sixteen-minute weather windows. A local seed keeps the view consistent across
// restarts and avoids both network access and access to location information.
export function localWeather(date){
 const slot=Math.floor(date.getTime()/960000)
 const rnd=Math.sin(slot*67.947+1.25)*24793
 const p=rnd-Math.floor(rnd)
 if(p<.41)return 'sun'
 if(p<.65)return 'wind'
 if(calendar(date).snowSeason&&p>.8)return 'snow'
 return 'rain'
}
