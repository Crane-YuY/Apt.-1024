const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value))
const mix=(a,b,hz,dt)=>a+(b-a)*(1-Math.exp(-hz*dt))

// Preserve the pinned resident. Urgent jobs come before ordinary coworkers,
// while changing the active member does not reshuffle the people on screen.
export function companions(lead,jobs,group,previous=[]){
 if(!group)return [lead]
 const ordered=jobs.slice().sort((a,b)=>Number(!!b.urgent)-Number(!!a.urgent)||
  Number(previous.includes(b.i))-Number(previous.includes(a.i)))
 const wanted=new Set([lead])
 for(const j of ordered)if(wanted.size<4)wanted.add(j.i)
 const row=previous.filter(i=>wanted.has(i))
 for(const i of wanted)if(!row.includes(i))row.push(i)
 return row
}
export function petQuality(tier,eco,group,deviceRatio){
 const level=['low','medium','high'].includes(tier)?tier:'medium'
 const low=eco||level==='low'
 const density=low?1:level==='high'?2:1.5
 return {detail:!low&&!group,ratio:Math.min(deviceRatio,density,group?1.3:2),
  frame:eco?76:low?49:group||tier==='auto'?39:level==='high'?23:31}
}
export function petCamera(width,height,count,route){
 const unit=Math.max(1,Math.min((height-65)/2.12,width/(1.88*count)))
 const floor=route==='walk'?height-8:height/2+.92*unit
 const halfH=height/(2*unit),halfW=width/(2*unit)
 return {halfH,halfW,gap:halfW*2/count,y:(floor-height/2)/(unit*.979),
  guide:Math.round(floor-.37*unit)}
}
// Input is in logical screen pixels. The output is in model units and radians.
// Use fixed-size substeps so the drop and bounce still land at low frame rates.
export function pendulum(){
 let lift=0,vertical=0,lean=0,angular=0,reach=0,impact=0,vx=0,vy=0
 function pull(dx,dy,seconds){
  const period=clamp(seconds,.008,.1)
  vx=mix(vx,clamp(dx/period,-1150,1150),24,period)
  vy=mix(vy,clamp(dy/period,-850,850),24,period)
 }
 function step(seconds,held){
  let t=clamp(seconds,0,.12)
  while(t>0){
   const dt=Math.min(t,1/120)
   t-=dt
   const target=held?-vx*.00023:0
   angular+=(94*(target-lean)-8.5*angular)*dt
   lean=clamp(lean+angular*dt,-.26,.26)
   reach=mix(reach,held?1:0,held?14:10,dt)
   if(held){
    vertical=0
    lift=mix(lift,.125+vy*.000045,18,dt)
   }else if(lift>0||vertical>0){
    vertical-=7.8*dt
    lift+=vertical*dt
    if(lift<=0){
     impact=Math.min(1,-vertical*.64)
     lift=0;vertical=vertical<-.46?-vertical*.32:0
    }
   }
   vx*=Math.exp(-9*dt);vy*=Math.exp(-9*dt);impact*=Math.exp(-12*dt)
  }
  return {lift,lean,reach,impact,sway:angular*.046,airborne:held||lift>.006||reach>.45}
 }
 return {pull,step}
}

// Pose deltas are applied to the actual shoulder, elbow and ankle bones after IK.
export function gripPose(u,frame,t,sit){
 const {lift,lean,reach,impact,sway}=frame
 u.hip.position.y+=lift-.038*impact
 u.hip.rotation.z+=lean
 u.neck.rotation.z-=lean*.52
 u.neck.rotation.x+=impact*.13
 if(!u.limbs){
  const joint=name=>u.body.skeleton?.getBoneByName(name)
  u.limbs=[-1,1].map(s=>({s,arm:joint('arm'+s),elbow:joint('elbow'+s),foot:joint('foot'+s)}))
 }
 const kick=Math.sin(7*t+u.i)*reach
 for(const {s,arm,elbow,foot} of u.limbs){
  if(arm){
   arm.rotation.z+=s*(.29*reach+.15*impact)+sway-lean*.3
   arm.rotation.x+=kick*.19*s
  }
  if(elbow)elbow.rotation.x+=reach*.15-kick*.15*s
  if(foot){
   foot.rotation.z+=s*.09*reach+sway*.84
   foot.rotation.x+=s*(.22*kick+sit*.115*Math.sin(t*3.6+u.i))-.16*impact
  }
 }
}
