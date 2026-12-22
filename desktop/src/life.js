import {personality,recall,mood,preferred,tales,befriend,familiarity} from './housemates.js'
import {calendar,planMove} from './routine.js'
import {attend} from './attention.js'
import {createResident,names} from './cast'
const PI=Math.PI
const random=(lo,hi)=>lo+Math.random()*(hi-lo)
const choose=a=>a[Math.floor(Math.random()*a.length)]
// A spot's path starts at its doorway, then follows the furniture aisles.
// Routes sharing an aisle only walk as far back as their nearest junction.
const A=(title,type,angle,seat,...points)=>({title,type,angle,seat,points,room:title.split(' · ')[0]})
const chair=(title,type,angle,...points)=>A(title,type,angle,1,...points)
const stand=(title,type,angle,...points)=>A(title,type,angle,0,...points)
const west=[-10,0],east=[-5.2,0],bedroom=[0,0],lounge=[7.6,0],kitchen=[-7,0],ideas=[5.35,0]
const bedPath=[bedroom,[0,-3.43]]
const foyer=[lounge,[7.6,-1.71]]
const sofaPath=[...foyer,[6.44,-1.71]]
const counter=[kitchen,[-7,2.37]]
const brew=[...counter,[-7.70,2.37],[-9.03,2.37]]
const salon=[ideas,[5.35,2.27]]
const inspiration=[...salon,[6.4,2.27],[7.79,2.27]]
const files=[west,[-10,-1.83]]
const drinks=[...foyer,[8.91,-1.71],[8.99,-3.77]]
const rest=[
 stand('档案室 · 翻书','files',-.63,east,[-5.42,-2],[-5.42,-4.15]),
 stand('厨房 · 做点心','cook',PI/2,...brew,[-10.08,2.37],[-9.94,4.43]),
 chair('客厅 · 看电影','watch',1.58,...sofaPath,[6.44,-4.28],[5.54,-4.28]),
 chair('思考室 · 放空','think',.52,...inspiration.slice(0,-1),[6.4,3.32]),
 stand('卧室 · 午睡','sleep',0,...bedPath,[-1.97,-3.43],[-1.97,-5.1]),
 stand('客厅 · 喝茶','coffee',-1.06,...drinks,[9.82,-4.27]),
 chair('餐厅 · 喝咖啡','coffee',0,...counter,[-5.96,2.37],[-5.96,2.68]),
 chair('档案室 · 阅读','read',PI,...files,[-9.27,-1.78],[-7.65,-1.78])
]
function code(x,z,task){
 const side=Math.sign(x)||(z<4?-1:1),lane=side*3.83
 const station=chair('工作间 · '+task,'code',PI,[3.61*side,0],[3.45*side,1.38],[lane,2.05],[lane,z+.71],[x,z+.71],[x,z])
 station.screen=Math.round(x/2.25)+1+(z>4?3:0)
 return station
}
const work=[
 {...rest[0],type:'search',angle:-1.57,title:'档案室 · 查找索引'},code(-2.25,3.05,'检索资料'),
 code(2.25,5.75,'运行测试'),
 chair('思考室 · 画流程图','note',PI/2,...inspiration,[9.75,2.27],[9.75,4.08]),
 stand('思考室 · 梳理方案','think',PI/2,...inspiration,[9.75,2.27],[10.50,2.59]),
 code(2.25,3.05,'检查界面'),code(-2.25,5.75,'编写代码'),{...rest[7],type:'note',title:'档案室 · 核对文档'}
]

// Guest seats and walk-up locations are separate from the eight home / work positions.
const cardPath=[...files,[-10,-2.65]]
const catalogue=stand('档案室 · 整理卡片','search',-1.97,...cardPath,[-10.32,-3.72])
const aisle=stand('档案室 · 看书脊','search',2.90,...cardPath,[-9.33,-2.65])
const cart=stand('档案室 · 查书目','files',.76,...cardPath,[-10.74,-2.58])
const leaf=stand('卧室 · 看看绿植','think',1.02,...bedPath,[2.18,-3.43],[2.25,-4.83])
const nightstand=stand('卧室 · 借本睡前读物','read',.16,...bedPath,[-.47,-3.43],[-.47,-4.81])
const coffee=stand('厨房 · 接杯咖啡','coffee',2.90,...brew)
const side=chair('餐厅 · 尝点心','coffee',PI/2,...brew.slice(0,-1),[-7.65,3.685],[-6.782,3.685])
const paper=chair('餐厅 · 翻杂志','read',PI/2,...brew.slice(0,-1),[-7.65,3.685],[-7.65,4.755],[-6.782,4.755])
const view=stand('餐厅 · 看窗外的树','think',.18,...brew.slice(0,-1),[-7.65,3.685],[-7.65,4.755],[-7.5,5.96])
const windowSeat=chair('思考室 · 靠窗看书','read',2.64,...salon,[5.45,4.48],[6.31,4.48],[6.637,5.64])
const colors=stand('思考室 · 看色卡','think',-.31,...inspiration,[7.79,3.08])
const notebook=stand('思考室 · 翻开手帐','read',-.72,...inspiration,[9.07,2.27],[9.07,3.19])
const garden=stand('思考室 · 晒太阳','coffee',.24,...inspiration,[8.39,2.27],[8.41,3.25],[8.66,4.30],[8.6,5.77])
const movie=chair('客厅 · 看电影','watch',1.58,...sofaPath,[6.44,-2.86],[5.54,-2.86])
const tray=stand('客厅 · 选饮料','coffee',.15,...foyer,[8.19,-2.51])
const channel=stand('客厅 · 挑节目','think',1.24,...foyer,[6.97,-2.51])
const plant=stand('客厅 · 看窗景','think',PI,...drinks,[9.15,-4.87],[9.86,-5.31])
const desks=[work[6],work[1],work[2],work[5],code(0,3.05,'浏览资料'),code(0,5.75,'运行测试')]
const beds=[stand('卧室 · 小憩','sleep',0,...bedPath,[1.08,-3.43],[1.08,-5.1])]
const breakSeats=[side,{...paper,title:'餐厅 · 吃点心',type:'coffee'},coffee]
const front=[
 stand('客厅 · 举牌等你','watch',0,...foyer,[8.73,-1.71]),
 stand('思考室 · 举牌等你','watch',0,...salon,[5.35,3.28]),
 stand('档案室 · 举牌等你','watch',0,...files,[-9.35,-1.83])
]
const studios=[work[3],work[4],colors,notebook]
const shelves=[work[0],work[7],catalogue,aisle,cart]
const nearDesk=stand('工作间 · 一起看屏幕','watch',-2.8,[3.61,0],[3.45,1.38],[3.83,2.05],[3.83,3.98],[1.28,3.98])
const watches=[nearDesk,windowSeat,view,plant]
function watchSpot(station){
 const [x,z]=station.points.at(-1)
 const side=x>0?1:x<0?-1:z<4?-1:1
 const p=x?x-1.12*side:1.12*side
 return stand('工作间 · 围观写代码','watch',Math.atan2(x-p,-1.45),...station.points.slice(0,3),[3.83*side,z+.89],[p,z+.89])
}
const stationTitles={type:'编写代码',test:'查看测试',browse:'检索资料',wait:'等待你的回应',trouble:'排查错误',archive:'核对资料',team:'讨论分工',think:'推敲方案',sketch:'绘制草图'}
// Individual errands: a first stop may lead to another before returning home.
const outings=[
 [[catalogue,aisle],[paper],[nightstand],[windowSeat],[catalogue,view],[movie]],
 [[coffee],[side,view],[movie,channel],[garden],[aisle,catalogue],[windowSeat]],
 [[colors],[view,paper],[side],[leaf],[notebook,garden],[cart,aisle]],
 [[windowSeat],[notebook,garden],[catalogue],[tray,movie],[nightstand],[paper]],
 [[nightstand],[leaf],[windowSeat],[tray,channel],[paper,view],[catalogue]],
 [[movie],[plant],[colors,garden],[side],[aisle],[windowSeat]],
 [[windowSeat],[paper,view],[movie],[notebook],[nightstand],[catalogue,aisle]],
 [[catalogue],[nightstand],[side],[movie],[colors,windowSeat],[cart]]
]
// Some visits happen at home, others bring both residents to a neutral spot.
const guests=[[6,side],[3,colors],[2,movie]]
const pairs=[[cart,aisle],[notebook,colors],[channel,tray],[colors,windowSeat]]
const point=s=>s.points.at(-1)
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const speed=u=>(u.working?2.54:u.returning?2.13:1.69)*(1+Math.sin(u.i)*.045)
function route(a,b){
 const start=a.points,end=b.points
 let common=-1
 while(common+1<Math.min(start.length,end.length)&&same(start[common+1],end[common+1]))common++
 const nodes=[],points=[],lengths=[]
 function add(p,path){
  const last=points.at(-1)
  if(last&&same(p,last))return
  lengths.push(last?lengths.at(-1)+Math.hypot(p[0]-last[0],p[1]-last[1]):0)
  points.push(p);nodes.push(path)
 }
 for(let k=start.length-1;k>=Math.max(0,common);k--)add(start[k],start.slice(0,k+1))
 if(common<0){
  const x=start[0][0],z=end[0][0],dir=Math.sign(z-x)
  const lane=p=>add([p,.455*dir],[[p,.455*dir]])
  lane(x)
  // Pass the two planter pots on the open side of the hall.
  for(const p of dir<0?[3.08,-3.38]:[-3.38,3.08]){
   for(const offset of [-.93,-.37,.37,.93]){
    const w=p+offset*dir
    if(w<Math.max(x,z)&&w>Math.min(x,z)){
     const q=Math.abs(offset)<.5?(dir<0?-.075:.65):dir*.455
     add([w,q],[[w,q]])
    }
   }
  }
  lane(z)
 }
 for(let k=common+1;k<end.length;k++)add(end[k],end.slice(0,k+1))
 return {points,nodes,lengths,len:lengths.at(-1),d:0,b:1}
}
// A changed task can leave the current segment via its actual junction,
// without visiting the abandoned destination or cutting through a wall.
function at(u){
 const tr=u.trip
 if(!tr)return u.here
 const p=[u.top.position.x,u.top.position.z]
 const a=tr.nodes[tr.b-1],b=tr.nodes[tr.b]
 if(a.length===1&&b.length===1)return {points:[p]}
 const path=a.length<b.length?a:b
 return {points:same(p,path.at(-1))?path:[...path,p]}
}
function sample(tr,d,out,save=false){
 let b=1
 while(b<tr.points.length-1&&tr.lengths[b]<d)b++
 const a=b-1,k=(d-tr.lengths[a])/(tr.lengths[b]-tr.lengths[a])
 const [x,z]=tr.points[a],dx=tr.points[b][0]-x,dz=tr.points[b][1]-z
 out.x=x+k*dx;out.z=z+k*dz
 if(save)tr.b=b
 return Math.atan2(dx,dz)
}
// Stagger departures using projected positions in narrow doorways. Someone
// already on a work assignment never stops because a new task arrived.
function stagger(person,people){
 function path(u){
  const tr=u.trip
  const wait=u.wait+u.idlePause+Math.max(0,Math.log(Math.max(u.seat/.15,u.sleep/.24))/7)
  const v=speed(u)
  return {tr,wait,v,end:wait+(tr.len-tr.d)/v}
 }
 const other=people.filter(u=>u!==person&&u.trip).map(path)
 if(!other.length)return
 const own=path(person),a={},b={}
 let best=0,score=Infinity
 const maxDelay=person.working?Math.max(1.16,Math.min(2.48,11.9-own.end)):5.04
 for(let n=0;n*.16<=maxDelay;n++){
  const delay=n*.16
  let penalty=delay*.02
  for(const q of other){
   for(let t=Math.min(own.wait+delay,q.wait);t<Math.max(own.end+delay,q.end);t+=.105){
    sample(own.tr,Math.min(own.tr.len,Math.max(0,t-own.wait-delay)*own.v),a)
    sample(q.tr,Math.min(q.tr.len,q.tr.d+Math.max(0,t-q.wait)*q.v),b)
    const d2=(a.x-b.x)**2+(a.z-b.z)**2
    if(d2<.8)penalty+=Math.pow(.8-d2,2)
    if(penalty>score)break
   }
   if(penalty>score)break
  }
  if(penalty<score){score=penalty;best=delay}
  if(score<=delay*.02)break
 }
 person.wait+=best
}

export function createLife(scene){
 const people=names.map((name,i)=>{
  const doll=createResident(scene,i)
  const start=rest[i],pos=point(start)
  doll.top.position.set(pos[0],0,pos[1]);doll.top.rotation.y=start.angle
  return {...doll,...personality(i),home:start,name,i,heading:start.angle,working:false,here:start,to:start,state:start.title,seat:start.seat,
   sleep:start.type==='sleep'?1:0,step:0,trip:null,wait:0,room:start.room,chatWith:null,idlePause:0,
   meeting:null,returning:false,readyAt:i===4?random(16,23):random(1,5),nextStop:null,lastOuting:null}
 })
 const departures=[1,2,3,5,6,4,0,7].map(i=>people[i])
 let elapsed=0,launch=random(5.8,8.7),invite=0,lastPair='',day=calendar(new Date()),nextTime=0
 let mealTurn=0,sleepTurn=0,watchTurn=17
 function arrive(u){
  const dest=u.to,p=point(dest)
  u.top.position.set(p[0],0,p[1])
  u.here=dest;u.room=dest.room
  u.trip=null;u.wait=0
  if(!u.working){
   const duration=dest.type==='sleep'&&day.nap?random(80,130):dest===rest[u.i]?random(10,21):random(9,16)
   u.readyAt=elapsed+duration
   if(u.errand){
    recall(u,u.errand);u.errand=''
   }
   if(dest.type==='coffee')u.energy=Math.min(100,u.energy+10)
   if(u.visiting!=null){
    const host=people[u.visiting]
    if(!host.trip&&host.working&&host.here.type==='code'&&host.top.position.distanceTo(u.top.position)<2.25){
     u.workRemark=host.dozing?'嘘，轻点走，别把她吵醒。':'我就偷偷看一眼，这段写得挺漂亮。'
     befriend(u,host)
    }
    u.visiting=null
   }
  }
  u.returning=false
 }
 function move(u,to,returning=false){
  const origin=at(u)
  u.to=to;u.wait=0;u.returning=returning
  const tr=route(origin,to)
  if(tr.len<.005)return arrive(u)
  tr.inTransit=!!(u.trip?.inTransit||u.trip?.d>0)
  u.trip=tr;u.room=''
  stagger(u,people)
 }
 function available(dest,u){
  const [x,z]=point(dest)
  return people.every(p=>{
   if(p===u)return true
   const [a,b]=point(p.to)
   return Math.hypot(x-a,z-b)>1.03&&Math.hypot(x-p.top.position.x,z-p.top.position.z)>.84
  })
 }
 function finish(m,done=false){
  if(done)befriend(...m.members)
  for(const p of m.members){
   p.meeting=null;p.chatWith=null
   p.readyAt=elapsed+(p.here===rest[p.i]?random(7,15):random(1.8,5.3))
  }
  invite=elapsed+random(3.5,9)
 }
 function meet(a,b,one,two){
  const m={members:[a,b],until:null}
  lastPair=[a.i,b.i].sort().join('-')
  a.meeting=m;b.meeting=m
  if(a.here!==one)move(a,one)
  if(b.here!==two)move(b,two)
 }
 function arrange(free){
  const different=(a,b)=>lastPair!==[a.i,b.i].sort().join('-')
  // Visits to an occupied room and two-person outings alternate naturally.
  const hosts=guests.filter(([i,d])=>free.includes(people[i])&&available(d))
  if(hosts.length&&(invite===0||Math.random()<.60)){
   const [i,d]=choose(hosts),host=people[i]
   const visitors=free.filter(u=>u!==host&&different(host,u))
   if(visitors.length){
    const cost=u=>route(u.here,d).len+random(0,6)-Math.min(4,familiarity(host,u)*.35)
    const visitor=visitors.map(u=>[u,cost(u)]).sort((a,b)=>a[1]-b[1])[0][0]
    meet(host,visitor,host.here,d)
    return true
   }
  }
  const places=pairs.filter(([one,two])=>available(one)&&available(two))
  if(!places.length)return false
  const a=free[0],b=free.find(u=>u!==a&&different(a,u))
  if(!b)return false
  const [one,two]=choose(places)
  meet(a,b,one,two)
  return true
 }
 // All story participants use the same navigable paths and reservations as visits.
 const spots={cart,aisle,side,paper,view,movie,channel,colors,cook:rest[1],sofa:rest[2],desk:rest[3],
  pillow:rest[4],host:rest[6],bedside:nightstand,foot:stand('卧室 · 放轻脚步','think',-.8,...bedPath)}
 let episode=null,cursor=0
 function requestStory(){
  if(episode)return null
  for(let k=0;k<tales.length;k++){
   const n=(cursor+k)%tales.length,script=tales[n]
   const members=script.cast.map(i=>people[i]),dest=script.spots.map(a=>spots[a])
   if(members.some((u,i)=>u.trip||u.working||u.meeting||u.idlePause||!available(dest[i],u)))continue
   cursor=(n+1)%tales.length
   const m=episode={...script,members,turn:0,ready:false,until:elapsed+75,finish(done){
    if(episode!==m)return
    for(const u of members){
     u.episode=null;u.episodeMood='';u.chatWith=null
     u.readyAt=elapsed+random(2.2,6.3)
     if(done)recall(u,m.memory,1)
    }
    if(done){
     choose(members).reminisce=m.after
     for(const [k,a] of members.entries())for(const b of members.slice(k+1))befriend(a,b)
    }
    m.ended=true;episode=null
   }}
   members.forEach((u,i)=>{
    u.nextStop=null;u.episode=m;u.episodeMood=u.sleep>.6?'睡得香':'期待'
    if(u.here!==dest[i])move(u,dest[i])
   })
   return m
  }
 }
 Object.defineProperty(people,'requestStory',{value:requestStory})
 function schedule(){
  if(episode){
   if(elapsed>=episode.until)episode.finish(false)
   else if(!episode.ready&&episode.members.every(u=>!u.trip))episode.ready=true
  }
  for(const u of people){
   if(u.meeting&&u.meeting.members[0]===u){
    const m=u.meeting,[a,b]=m.members
    if(!m.until&&!a.trip&&!b.trip){
     m.until=elapsed+random(13,19)
     a.chatWith=b.i;b.chatWith=a.i
    }
    if(m.until&&elapsed>=m.until)finish(m,true)
   }
   if(u.episode||u.working||u.trip||u.meeting||u.idlePause>0||u.readyAt>elapsed||u.here===rest[u.i])continue
   const destination=u.nextStop
   u.nextStop=null
   move(u,destination&&available(destination,u)?destination:rest[u.i])
  }
  if(elapsed<launch)return
  launch=elapsed+1.75
  const offDuty=people.filter(p=>!p.working)
  const free=offDuty.filter(p=>!p.episode&&!p.trip&&!p.meeting&&p.idlePause<=0&&p.here===rest[p.i]&&p.readyAt<=elapsed)
  if(!free.length)return
  free.sort((a,b)=>a.readyAt-b.readyAt)
  if(offDuty.filter(p=>p.trip).length>=3)return
  // Reserve a place at the dining table or the spare bed, then return home
  // through the same aisle. Interrupted errands do not count as a meal.
  const meal=day.meal&&elapsed>=mealTurn&&free.find(p=>p.ate!==day.meal)
  const sleepy=day.nap&&elapsed>=sleepTurn&&free.find(p=>p.i!==4&&p.slept!==day.nap)
  if(meal||sleepy){
   const visitor=meal||sleepy
   const place=(meal?breakSeats:beds).find(s=>available(s,visitor))
   if(place){
    if(meal){
     mealTurn=elapsed+9
     visitor.errand='和大家吃了'+day.meal;visitor.ate=day.meal
    }else{
     sleepTurn=elapsed+45
     visitor.errand=day.nap+'时间到了，借了靠窗的床';visitor.slept=day.nap
    }
    move(visitor,place);launch=elapsed+3;return
   }
  }
  if(elapsed>=watchTurn){
   const workers=people.filter(p=>p.working&&!p.trip&&!p.taskCue&&p.here.type==='code')
   if(workers.length){
    const host=choose(workers),spot=watchSpot(host.here)
    if(available(spot)){
     free[0].visiting=host.i;move(free[0],spot)
     watchTurn=elapsed+random(92,150);launch=elapsed+6;return
    }
   }
  }
  if(free.length>=2&&elapsed>=invite&&!people.some(p=>p.meeting)&&arrange(free)){
   launch=elapsed+random(5.2,9.4)
   return
  }
  const u=free[0]
  const tours=outings[u.i].filter(t=>t!==u.lastOuting&&available(t[0],u))
  if(!tours.length)return
  const tour=choose(preferred(u,tours))
  u.nextStop=tour[1]||null;u.lastOuting=tour
  move(u,tour[0])
  launch=elapsed+random(5.1,9.5)
 }
 function station(u,job,zone){
  const own=work[u.i]
  // Keep both archive home positions available to their owners after work.
  const candidates=zone==='desk'?desks:zone==='wait'?front:zone==='archive'?shelves:studios
  const welcome=zone==='ideas'?u.workAction==='think'?work[4]:work[3]:own
  const order=job.kind==='manual'?[own]:candidates.includes(welcome)?[welcome,...candidates]:candidates
  if(zone==='wait'){
   u.retryZone=0
   const az=u.cameraAz??0
   const facing=p=>point(p)[0]*Math.sin(az)+point(p)[1]*Math.cos(az)
   // Present the sign at the nearest free doorway, independent of orbit angle.
   const closest=[...front].sort((a,b)=>facing(b)-facing(a)).find(p=>available(p,u))
   if(closest)return closest
  }
  const vacant=p=>{
   if((p===work[0]&&u.i!==0)||(p===work[7]&&u.i!==7))return false
   return available(p,u)
  }
  const picked=order.find(vacant)
  u.retryZone=picked?0:elapsed+9
  if(picked)return picked
  // Keep a seated resident still while their preferred spot is taken.
  if(u.working&&u.to&&u.zone)return u.to
  return [...desks,...studios,...shelves,...watches].find(vacant)||
   [...desks,...studios,...shelves,...watches].find(p=>people.every(q=>q===u||!same(point(q.to),point(p))))||own
 }
 function onShift(u,job,t,napper){
  const changed=u.shiftKey!==job.key
  if(changed){
   u.workSince=t;u.lastStretch=t;u.shiftBreak=0
   u.retryZone=0;u.coffeeUntil=0;u.stretchAt=-100
  }
  let zone=planMove(u,job,t)
  if(u.retryZone&&elapsed>=u.retryZone&&!u.trip&&!u.dozing&&u.zone===u.nextZone)zone=u.zone
  if(job.kind==='manual')zone=changed?'manual':null
  if(napper.active?.id===u.i&&!changed&&u.workAction!=='wait'&&u.workAction!=='trouble')zone=null
  if(zone){
   const target=station(u,job,zone)
   u.zone=zone;u.movedAt=t
   if(target!==u.to)move(u,target)
  }
  if(!u.trip&&!u.dozing&&t-u.lastStretch>125+u.i*3&&u.workAction!=='wait'&&u.workAction!=='trouble'){
   u.lastStretch=t;u.shiftBreak++
   if(u.shiftBreak%2===0){u.coffeeUntil=t+5.8;u.energy=Math.min(100,u.energy+10)}
   else {u.stretchAt=t;u.energy=Math.min(100,u.energy+4)}
   u.workRemark=day.late?'再写下去，明早的闹钟就要响了。':u.shiftBreak%2===0?'喝口咖啡，给下一轮测试留点劲。':'肩膀借我放个小假，三秒就好。'
  }
 }
 return {people,tick(t,dt,busy,focus,napper,board,present=true){
  elapsed+=dt
  if(elapsed>=nextTime){
   const current=calendar(new Date())
   if(current.day!==day.day)for(const u of people){u.ate='';u.slept=''}
   nextTime=elapsed+15;day=current
  }
  for(const u of departures){
   const active=busy.has(u.i)
   u.idlePause=active?0:Math.max(0,u.idlePause-dt)
   const job=active&&(board?.assignment(u.i)??{kind:'manual',key:'demo'+u.i})
   if(active&&u.working){onShift(u,job,t,napper);continue}
   if(!active&&!u.working)continue
   if(u.episode)u.episode.finish(false)
   if(u.meeting)finish(u.meeting)
   if(u.errand){u.ate=u.slept=u.errand=''}
   u.working=active;u.nextStop=null
   if(active){u.visiting=null;onShift(u,job,t,napper)}
   else{
    u.zone=u.shiftKey=u.workAction=u.workRemark=''
    u.stretchAt=-100;u.coffeeUntil=0
    const after=u.coffeeAfterShift&&breakSeats.find(d=>available(d,u))
    u.coffeeAfterShift=false
    if(after)u.errand='收工以后，喝了杯热饮'
    move(u,after||rest[u.i],true)
   }
  }
  schedule()
  for(const u of people){
   if(!u.idlePause)u.wait=Math.max(0,u.wait-dt)
   const root=u.top
   let yaw=u.here.angle,pace=0
   const tr=u.trip
   const leaving=tr&&(tr.inTransit||(!u.idlePause&&u.wait<=0))
   const mix=1-Math.exp(-dt*7)
   u.seat+=((leaving?0:u.here.seat)-u.seat)*mix
   u.sleep+=((leaving||u.here.type!=='sleep'?0:1)-u.sleep)*mix
   if(leaving&&u.wait<=0&&u.seat<.15&&u.sleep<.24){
    const v=speed(u)
    if(!u.idlePause)tr.d+=dt*v
    if(tr.d>=tr.len){
     arrive(u);yaw=u.here.angle
    }else{
     yaw=sample(tr,tr.d,root.position,true)
     if(!u.idlePause){pace=1;u.step+=v*dt*5.8}
    }
   }
   if(u.palmGoal){
    if(t-u.greetAt>1.55||!u.idlePause)u.palmGoal=null
    else yaw=Math.atan2(u.palmGoal.x-root.position.x,u.palmGoal.z-root.position.z)+.35
   }
   if(u.handoff){
    const peer=people[u.handoff.to]
    if(t>u.handoff.until||!u.working||!peer.working)u.handoff=null
    else if(!u.trip&&!peer.trip&&!u.taskCue&&!u.dozing){
     u.greetAt??=-100
     if(t-u.greetAt>3&&!u.handoff.seen){u.greetAt=t;u.handoff.seen=true}
     const p=peer.top.position
     const angle=Math.atan2(p.x-root.position.x,p.z-root.position.z)-yaw
     if(t-u.greetAt<1.45){
      const turn=Math.atan2(Math.sin(angle),Math.cos(angle))
      yaw+=Math.max(-.52,Math.min(.52,turn))
     }
    }
   }
   if(u.working&&!u.trip&&u.workAction==='wait'&&u.here.seat===0)yaw=u.cameraAz??0
   if(u.chatWith!==null){
    const friend=people[u.chatWith],p=friend.top.position
    const look=Math.atan2(p.x-root.position.x,p.z-root.position.z)-yaw
    const limit=u.here.seat?.89:PI
    yaw+=Math.max(-limit,Math.min(limit,Math.atan2(Math.sin(look),Math.cos(look))))
    u.state='和 '+friend.name+' 聊天'
   }else u.state=u.trip?'前往'+u.to.room:u.working&&u.zone!=='manual'?u.room+' · '+stationTitles[u.workAction]:u.here.title
   // Keep the root upright for navigation. The rig below it carries pitch and roll.
   const da=yaw-u.heading
   u.heading+=Math.atan2(Math.sin(da),Math.cos(da))*(1-Math.exp(-dt*(u.chatWith!==null?5:12)))
   root.rotation.set(0,u.heading,0)
   let action=u.trip&&leaving?'walk':u.chatWith!==null?(u.here.type==='coffee'?'coffee':'watch'):u.here.type
   if(!u.trip&&u.working){
    if(t<u.coffeeUntil&&!u.dozing&&!u.taskCue){action='coffee';u.state=u.room+' · 喝口咖啡'}
    else if(t-u.stretchAt<3&&!u.dozing&&!u.taskCue)u.state=u.room+' · 伸懒腰'
   }else if(!u.trip&&u.here.type==='sleep'&&day.nap)u.state='卧室 · '+day.nap
   else if(!u.trip&&day.meal&&breakSeats.includes(u.here))u.state='餐厅 · 吃'+day.meal
   mood(u,t,dt)
   if(u.idlePause&&u.cueUntil>t){u.state=u.taskCue==='error'?'整理错误信息':'工作完成';u.moodText=u.taskCue==='error'?'困惑':'开心'}
   const glance=attend(u,people,t,dt,action,focus)
   if(u.episode?.ready){
    u.state='小剧场 · '+u.episode.title
    if(u.sleep>.5&&u.episode.turn>=2){glance.rest=.08;glance.widen=.43}
    if(u.episodeMood==='心虚'||u.episodeMood==='害羞'){glance.heat=.68;glance.x=-.53}
    if(u.episodeMood==='惊喜'||u.episodeMood==='惊醒'){glance.widen=.72;glance.brow=.5}
   }
   const f=napper.frame(u.i)
   u.dozing=f.phase!=='idle'&&u.working&&!u.trip
   glance.work=(!u.trip&&!u.dozing&&u.working)?u.workAction:''
   glance.desk=u.here.screen
   glance.sketch=u.here===work[3]
   glance.stretch=!u.dozing&&!u.trip&&!u.taskCue?t-(u.stretchAt??-100):100
   glance.greet=!u.dozing&&(!u.trip||u.palmGoal)&&!u.taskCue?t-(u.greetAt??-100):100
   glance.palmGoal=u.palmGoal
   // Keep navigation and social timers on fixed substeps. The rig uses
   // elapsed pose time and only needs to solve the final visible pose.
   if(!present)continue
   u.nap(f)
   if(u.dozing)u.state=f.phase==='sleep'?'工作间 · 打盹中':'工作间 · 醒来了'
   u.pose(t,action,pace,u.step,u.seat,u.sleep,focus===u.i)
   if(!u.dozing){
    u.neck.rotation.y+=glance.turn
    u.neck.rotation.x+=glance.nod
   }
  }
 }}
}
