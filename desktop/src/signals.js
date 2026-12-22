import {terminalEvents} from './office'
import {recall,befriend} from './housemates'
// Use one shared point for both palms. Only neighbors within reach make
// actual contact; residents further apart exchange a wave.
function celebrate(u,people,t,az){
 const other=people.filter(p=>p!==u&&!p.trip&&p.sleep<.2&&!p.taskCue&&!p.dozing&&!p.episode&&!p.meeting)
  .map(p=>({p,d:p.top.position.distanceTo(u.top.position)})).sort((a,b)=>a.d-b.d)[0]
 if(!other||other.d>2.6||u.trip){u.poke(t,4,az);return}
 const {p,d}=other
 p.greetAt=t
 if(d>1.31||d<.84||p.working||u.seat>.2||p.seat>.2){u.poke(t,4,az);return}
 const goal=u.top.position.clone().lerp(p.top.position,.5)
 goal.y=1.03
 for(const a of [u,p]){
  a.greetAt=t;a.palmGoal=goal;a.idlePause=2.41
 }
 befriend(u,p)
}
export function signals(people,board,toast){
 const previous=[],badges=[]
 function banner(u,s,event){
  const b=badges[u.i]??=document.createElement('span')
  b.textContent=s;b.className='response '+event;b.hidden=false
  if(!b.isConnected)document.getElementById('bubbles').append(b)
  clearTimeout(b.timer)
  b.timer=setTimeout(()=>b.hidden=true,2650)
 }
 return {
  tick(t,data,mode,az){
   for(const u of people){
    const i=u.i,a=board.assignment(i),old=previous[i]
    u.cameraAz=az
    if(!a&&u.cueUntil<=t)u.taskCue=''
    if(a?.parent&&old?.key!==a.key){
     const host=people.find(p=>board.assignment(p.i)?.key===a.parent)
     if(host){
      host.handoff={to:u.i,until:t+13}
      u.handoff={to:host.i,until:t+13}
      host.workRemark='分头找线索，等会儿碰一下结果！'
      u.workRemark='收到，这边交给我。'
     }
    }
    if(a?.key===old?.key&&a?.stage===old?.stage)continue
    previous[i]=a;u.taskCue=''
    if(a){
     const history=a.key===old?.key?terminalEvents.get(i)||[]:[]
     if(a.stage)history.push(a.stage)
     terminalEvents.set(i,history.slice(-3))
     if(a.kind==='manual')continue
     if(a.stage?.startsWith('等待你')){
      u.taskCue='wait';u.poke(t,3,az)
      toast(u.name+' · '+a.stage)
     }else if(a.stage==='遇到错误'){u.taskCue='error';u.errorAt=t;u.poke(t,0,az)}
    }else{
     terminalEvents.delete(i)
     const result=mode==='auto'&&data.recent?.find(e=>e.key===old?.key&&e.time>=old.start)?.result
     if(!result||result==='cancel')continue
     const won=result==='done'
     if(won){
      celebrate(u,people,t,az);u.idlePause=2.41;recall(u,'刚刚完成了一项工作')
      u.coffeeAfterShift=u.energy<38||t-u.workSince>90
     }
     else {u.taskCue='error';u.errorAt=t;u.idlePause=.96;u.poke(t,0,az)}
     u.cueUntil=t+2.55
     const msg=won?['归档完成！','收工啦！','稳稳拿下！','写好啦！','可以歇歇了','完成 × 1','完成啦！','交卷啦！'][i]:'这次没跑通…'
     banner(u,msg,won?'ok':'failure')
     toast(u.name+' · '+msg)
    }
   }
  },
  draw(cam,t){
   badges.forEach((b,i)=>{
    if(b.hidden)return
    const u=people[i],p=u.head.getWorldPosition(u.top.position.clone())
    p.y+=.58;p.project(cam)
    b.hidden=t>u.cueUntil||!!board.assignment(i)
    b.style.left=Math.max(60,Math.min(innerWidth-60,(1+p.x)*innerWidth/2))+'px'
    b.style.top=Math.max(75,Math.min(innerHeight-58,(1-p.y)*innerHeight/2))+'px'
    b.style.visibility=Math.max(Math.abs(p.x),Math.abs(p.y))>1?'hidden':'visible'
   })
  }
 }
}
