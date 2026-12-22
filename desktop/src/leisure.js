import {nextQuip} from './banter'
import {aside,recall} from './housemates.js'
import {calendar} from './routine.js'
import {Vector3,MathUtils} from 'three'
import {idleLines,touchLines,repeatLines,busyLines,roomLines,dreams,plays} from './dialogue'

const $=id=>document.getElementById(id)
const chance=()=>Math.random(), any=a=>a[Math.floor(chance()*a.length)]
const color=['#605172','#345f9e','#905428','#5754a2','#695585','#90459c','#855f85','#ab4d24']
const dishes=room=>room==='餐厅'?'厨房':room
const keyOf=(a,b)=>String(Math.min(a,b))+Math.max(a,b)
const point=new Vector3()
const bags=new Map()
function drawFrom(options){
 let bag=bags.get(options)
 if(!bag?.length){
  const prev=bag?.last
  bag=options.slice()
  for(let n=bag.length-1;n>0;n--){
   const j=Math.floor(chance()*(n+1))
   ;[bag[j],bag[n]]=[bag[n],bag[j]]
  }
  if(prev===bag.at(-1)&&bag.length>1)bag.unshift(bag.pop())
  bags.set(options,bag)
 }
 return bag.last=bag.pop()
}
function setFreq(v){
 try{localStorage.setItem('studio.conversation',String(v))}catch{}
}
function initial(){
 try{return ['0','1','2'].includes(localStorage.getItem('studio.conversation'))?Number(localStorage.getItem('studio.conversation')):2}catch{return 2}
}

export function leisure(people,avatar,select,dismiss,board){
 const panel=$('chatPanel'),btn=$('chatButton'),log=$('chatLog'),stage=$('speech')
 let freq=initial(),now=0,next=1.7,series=null,lastPair='',cutoff=0,lastSpeaker=-1
 let event=null,nextStory=freq===1?95:42
 let nextClock=4,nextLate=32,celebrated=0
 function dayLine(){
  const day=calendar(new Date())
  const free=people.filter(available)
  if(day.day!==celebrated&&free.length&&(day.festival||day.birthday>=0)){
   const host=day.birthday<0?any(free):free.find(u=>u.i!==day.birthday)
   if(!host)return
   const line=day.festival?day.festival+'快乐！窗前的彩灯已经挂好啦。':people[day.birthday].name+'，今天是你的公寓生日，快来许愿！'
   speak(host,line,4.1);recall(host,line);celebrated=day.day
   return true
  }
  if(day.late&&now>=nextLate&&board.busy.size){
   const host=free.find(u=>u.i===1)||free[0]
   if(!host)return
   nextLate=now+360+chance()*240
   speak(host,host.i===1?'主人，再不睡觉，明天的咖啡机都要申请劳动仲裁了。':'这个点还在工作？记得看看窗外，歇一下眼睛。',5)
   return true
  }
 }
 function story(manual=true){
  if(event&&!event.ended)return '小剧场正在进行 · '+event.title
  const m=people.requestStory()
  if(!m)return '大家暂时凑不齐，稍后再试试'
  event=m;hush()
  m.next=now+.55
  nextStory=now+(freq===1?230:108)
  return '小剧场 · '+m.title+'  '+m.members.map(u=>u.name).join('、')
 }
 function act(){
  const m=event
  if(!m.ready||now<cutoff||now<m.next)return
  if(m.turn===m.lines.length){
   m.finish(true);event=null;next=now+delay()
   return
  }
  const [i,text,feeling]=m.lines[m.turn++],who=people[i]
  const partner=m.lines[m.turn]?.[0]??m.lines[m.turn-2][0]
  for(const u of m.members){
   if(u.sleep<.5)u.chatWith=u===who?partner:i
   if(u===who)u.episodeMood=feeling
  }
  const gap=MathUtils.clamp(1.9+Array.from(text).length*.078,2.7,4)
  speak(who,text,gap+.9)
  m.next=now+gap
 }
 const actual=new Map(),history=[],met=new WeakSet()
 const touches=people.map(()=>({t:-99,streak:0,variant:-1}))
 const controls=Array.from(panel.querySelectorAll('[data-frequency]'))
 function prefs(){
  controls.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.frequency===freq)))
  btn.classList.toggle('quiet',!freq)
 }
 function clear(i){
  const item=actual.get(i)
  item?.el.remove()
  actual.delete(i)
 }
 function hush(){
  series=null
  for(const [i,s] of actual)if(!s.touch&&!s.quoted)clear(i)
 }
 for(const b of controls)b.onclick=()=>{
  freq=+b.dataset.frequency;setFreq(freq)
  if(!freq&&event){event.finish(false);event=null}
  prefs();hush();next=now+1.15
 }
 prefs()
 btn.onclick=()=>{
  if(!panel.hidden){dismiss();return}
  dismiss();panel.hidden=false;btn.setAttribute('aria-expanded','true');log.scrollTop=log.scrollHeight
 }
 function remember(u,line,touch){
  const stick=log.scrollHeight-log.scrollTop-log.clientHeight<25
  $('noChat').hidden=true
  const item=document.createElement('button')
  item.className='chatRow';item.style.setProperty('--tone',color[u.i])
  const body=document.createElement('div')
  const name=document.createElement('strong'),time=document.createElement('small'),words=document.createElement('p')
  name.textContent=u.name;words.textContent=line
  time.textContent=(touch?'摸摸':u.room||'散步')+' · '+new Date().toTimeString().slice(0,5)
  body.append(name,time,words);item.append(avatar(u.i),body)
  item.onclick=()=>select(u.i)
  log.append(item);history.push(item)
  if(history.length>40)history.shift().remove()
  if(stick)log.scrollTop=log.scrollHeight
 }
 function speak(u,line,duration,touch=false,variant=0){
  clear(u.i)
  const el=document.createElement('div')
  el.className='chatBubble'+(touch?' touched':'')
  el.dataset.member=String(u.i)
  el.style.setProperty('--tone',color[u.i])
  const who=document.createElement('strong'),words=document.createElement('span')
  who.textContent=u.name
  words.textContent=line
  if(touch){
   const mark=document.createElement('b')
   mark.textContent=['!','♥','?'][variant]
   who.append(mark)
  }
  el.append(who,words)
  stage.append(el)
  actual.set(u.i,{el,until:now+duration,touch,width:0,height:0})
  remember(u,line,touch)
  if(!touch)u.say(now,Math.min(duration,2.45))
  lastSpeaker=u.i
 }
 function quote(u,text){
  hush()
  for(const i of actual.keys())clear(i)
  speak(u,text,5.6)
  actual.get(u.i).quoted=true
  cutoff=now+5.8;next=cutoff+1.1
 }
 function tap(u,t,angle){
  now=t
  const s=touches[u.i]
  if(t-s.t<.14)return
  s.streak=t-s.t<3.75?s.streak+1:0
  s.variant=s.variant<0?[0,1,2,0,2,1,0,1][u.i]:(s.variant+1+(chance()<.32?1:0))%3
  s.t=t
  hush()
  for(const i of actual.keys())clear(i)
  const words=s.streak>=2?repeatLines[u.i]:u.working?busyLines[u.i]:touchLines[u.i][s.variant]
  if(t-u.lastPatBond>=6){
   recall(u,u.working?'忙碌时收到了一次摸摸':'被你轻轻摸了摸头',2);u.lastPatBond=t
  }
  u.patAt=t;u.patKind=s.variant;u.patStreak=s.streak
  u.poke(t,s.variant,angle)
  if(!u.working)u.idlePause=2.55
  speak(u,drawFrom(words),3.65,true,s.variant)
  cutoff=t+3.9;next=t+5.3
 }
 const delay=()=>freq===1?14+chance()*10:4.2+chance()*4.8
 function start(a,b){
  lastPair=keyOf(a.i,b.i)
  series={a:people[+lastPair[0]],b:people[+lastPair[1]],queue:drawFrom(plays[lastPair]).split('|'),turn:0}
  advance()
 }
 function advance(){
  const s=series,who=(s.turn++%2)?s.b:s.a
  const text=s.queue.shift()
  const gap=MathUtils.clamp(1.86+Array.from(text).length*.073,2.45,3.55)
  speak(who,text,s.queue.length?gap+1.52:3.98)
  next=now+gap
  if(!s.queue.length){series=null;next+=delay()}
 }
 function closeEnough(a,b){
  return a.room&&dishes(a.room)===dishes(b.room)&&a.top.position.distanceTo(b.top.position)<5.12
 }
 function available(u){return u&&!u.working&&!u.trip&&!u.idlePause&&u.sleep<.2}
 function tick(t,focus){
  now=t
  for(const [i,s] of actual){
   if(s.until<=t||(!s.touch&&!s.quoted&&(people[i].working&&!s.work||people[i].trip||!!people[i].taskCue)))clear(i)
   else s.el.classList.toggle('out',s.until-t<.25)
  }
  if(event?.ended){event=null;hush();next=now+1}
  if(!event&&freq&&now>=nextStory&&!series&&now>=cutoff){
   nextStory=now+12;story(false)
  }
  if(event){act();return}
  if(!freq||now<cutoff)return
  if(!series&&!actual.size&&now>=nextClock){
   nextClock=now+3
   if(dayLine()){next=now+delay()+3;return}
   const worker=people.find(u=>u.workRemark&&!u.dozing&&!u.trip&&!u.taskCue)
   if(worker){
    speak(worker,worker.workRemark,3.65)
    actual.get(worker.i).work=true
    worker.workRemark='';next=now+delay()+2;return
   }
  }
  if(series){
   const {a,b}=series
   if(!available(a)||!available(b)||!closeEnough(a,b)){hush();next=t+1.2}
   else if(now>=next)advance()
   return
  }
  const free=people.filter(available)
  const host=free.find(u=>u.meeting&&u.chatWith!=null&&!met.has(u.meeting)&&available(people[u.chatWith]))
  if(host&&freq===2&&!actual.size){
   met.add(host.meeting)
   start(host,people[host.chatWith])
   return
  }
  if(now<next)return
  const preferred=free.filter(p=>lastSpeaker!==p.i)
  const pairs=[]
  for(const a of free)for(const b of free){
   if(a.i>=b.i||!closeEnough(a,b)||keyOf(a.i,b.i)===lastPair)continue
   pairs.push([a,b])
  }
  if(pairs.length&&(!history.length||chance()<.6)){
   const near=pairs.filter(p=>p.some(u=>u.i===focus))
   const [a,b]=any(near.length?near:pairs)
   if(a.meeting&&a.chatWith===b.i)met.add(a.meeting)
   start(a,b);return
  }
  const sleeping=people.find(u=>u.sleep>.9&&!u.working&&!u.trip&&!u.idlePause)
  let u=any(preferred.length?preferred:free)
  const watched=people[focus]
  if(sleeping&&(!u||chance()<.07))u=sleeping
  if(watched&&!watched.working&&!watched.trip&&watched.i!==lastSpeaker&&chance()<.66)u=watched
  if(!u){next=now+1;return}
  const pool=u.sleep>.5?dreams:roomLines[u.room]&&chance()<.31?roomLines[u.room]:idleLines[u.i]
  const special=u.sleep<.5&&chance()<.41?nextQuip(u.i):null
  speak(u,special||(u.sleep<.5&&chance()<.32?aside(u):null)||drawFrom(pool),4.3)
  next=now+delay()+3.3
 }
 window.addEventListener('resize',()=>{for(const item of actual.values())item.width=0})
 function draw(cam,focus){
  if(!actual.size)return
  const w=innerWidth,h=innerHeight,units=w/(cam.right-cam.left)
  const tiny=w<650,top=42,bottom=h-(tiny?119:79)
  const avoid=board.areas.slice()
  const reserve=e=>{
   if(e.hidden)return
   const r=e.getBoundingClientRect()
   avoid.push([r.left,r.top,r.right,r.bottom])
  }
  reserve($('head'));reserve($('tools'));reserve($('follow'));reserve(panel);reserve($('taskPanel'));if($('comfort'))reserve($('comfort'))
  const visible=[]
  for(const u of people){
   u.head.getWorldPosition(point)
   if(u.sleep>.4){point.z-=.52;point.y+=.19}
   else point.y+=.56+MathUtils.smoothstep(units,70,235)*.135
   point.project(cam)
   const x=Math.round((point.x+1)*w/2),y=Math.round((1-point.y)*h/2)
   const s=actual.get(u.i)
   const hidden=x<0||x>w||y>h||y<0&&focus!==u.i
   if(s)s.el.hidden=hidden
   if(hidden)continue
   const r=Math.max(9,units*.42)
   avoid.push([x-r,y+1,x+r,y+2*r])
   if(s){
    if(!s.width){s.width=s.el.offsetWidth;s.height=s.el.offsetHeight}
    visible.push({s,x,y,i:u.i})
   }
  }
  visible.sort((a,b)=>Number(b.s.touch)-Number(a.s.touch)||a.y-b.y)
  for(const {s,x,y} of visible){
   const {el,width:bw,height:bh}=s
   const clampX=left=>Math.round(MathUtils.clamp(left,6,w-bw-6))
   const mid=clampX(x-bw*.5),rise=MathUtils.clamp(y-bh-10,top,bottom-bh)
   let best=1e10,left=mid,up=rise
   for(const dy of [0,-.54,-1,1,-1.58,1.54,-2,2]){
    const b=Math.round(MathUtils.clamp(rise+dy*(bh+6),top,bottom-bh))
    for(const dx of [0,-.31,.31,-.54,.54,-.78,.78,-1,1,-1.36,1.36]){
     const a=clampX(mid+dx*bw)
     let score=Math.hypot(a-mid,(b-rise)*1.22)+(b>rise?18:0)
     if(score>=best)continue
     for(const [l,t,r,d] of avoid){
      score+=Math.max(0,Math.min(a+bw+4,r)-Math.max(a-4,l))*Math.max(0,Math.min(b+bh+5,d)-Math.max(b-5,t))*1.4
     }
     if(score<best){left=a;up=b;best=score}
    }
    if(best===0)break
   }
   const pin=MathUtils.clamp(x-left,15,bw-15),flip=up>=y
   const dx=x-left-pin,dy=y-up-(flip?0:bh)
   el.style.left=left+'px';el.style.top=up+'px'
   el.style.setProperty('--pin',pin+'px')
   el.style.setProperty('--angle',Math.atan2(-dx,dy)+'rad')
   el.style.setProperty('--length',Math.min(135,Math.hypot(dx,dy))+'px')
   el.classList.toggle('flip',flip)
   avoid.push([left,up,left+bw,up+bh])
  }
 }
 return {tick,tap,quote,draw,story,has:i=>actual.has(i)}
}
