import * as T from 'three'

const {sin,cos,PI,max,sqrt}=Math
const {lerp,smoothstep}=T.MathUtils
const vec=()=>new T.Vector3()
// Keys and mouse use the actual desk-local extents, after its PI turn.
const boardXZ=[.023,.450]
const keyClearance=[.034,.035,.033,.035,.038,.034,.036,.035]
const noise=n=>{ const x=sin(n*73.56+1.9)*10323.25;return x-Math.floor(x) }
const assignments=[0,0,5,0,0,2,3,0]
export function workRhythm(i,t){
 const speed=[1.01,1.12,1.05,1.04,.98,1.16,.95,1.06][i]
 const cycle=(t*speed+i*1.735)%9.65
 const pointer=smoothstep(cycle,5.63,5.99)*(1-smoothstep(cycle,7.24,7.66))
 const review=smoothstep(cycle,7.62,7.96)*(1-smoothstep(cycle,8.94,9.53))
 const line=(t*speed+i*1.83)%6.83
 const page=smoothstep(line,5.52,6.54)
 const turn=sin(PI*page)
 return {pointer,review,page,turn,speed}
}

// A narrow ruled surface bends around the spine. Its ends match the two page blocks.
export function leaf(book){
 const count=12,g=new T.PlaneGeometry(1,1,count,1),pos=g.attributes.position
 const m=new T.Mesh(g,new T.MeshStandardMaterial({color:0xfff4da,roughness:.9,side:T.DoubleSide}))
 m.frustumCulled=false;book.add(m)
 return (p,bend)=>{
  m.visible=book.visible&&bend>.012
  if(!m.visible)return
  for(let row=0;row<2;row++){
   let x=0,z=-.065
   for(let k=0;k<=count;k++){
    const r=k/count
    const a=-.32+p*(PI+.64)+bend*(.77-.69*r+.12*row)
    if(k){x-=.194*cos(a)/count;z-=.194*sin(a)/count}
    pos.setXYZ(row*(count+1)+k,x,(row?-.104:.104)+.022*bend*r*r,z)
   }
  }
  pos.needsUpdate=true;g.computeVertexNormals()
 }
}
export function armSolver(arms,torso,i,hx,hy,hz){
 const plane=vec(),dir=vec(),target=vec(),elbow=vec(),axis=vec(),inv=new T.Quaternion()
 for(const a of arms){
  a.palm=vec();a.elbow=vec();a.from=vec();a.fromBend=vec()
  a.strength=0;a.oldStrength=0;a.lastKind='';a.begin=0
 }
 return function solve(a,t,kind,hand,pace,beat,turn){
  const {upper,lower,s,rest}=a,sign=s
  const isWork=hand!==null
  const idleSwing=-beat*s
  const restDirection=axis.set(hx*s,hy-.638,hz).sub(upper.position)
  if(isWork){
   // Transform a hip-local goal into shoulder space. This cancels lean, breathing
   // and chest yaw, so neither hand drifts off its physical key or book corner.
   target.copy(hand).sub(torso.position).applyQuaternion(inv.copy(torso.quaternion).invert())
   target.divide(torso.scale).sub(upper.position)
  }else{
   target.copy(restDirection)
   target.x+=s*(.019*pace+.009*turn)
   target.y+=.015*pace*idleSwing*idleSwing
   target.z+=.099*idleSwing+.01*turn
  }
  const length=max(.04,target.length())
  dir.copy(target).multiplyScalar(1/length)
  // Two-link analytic elbow IK with a lateral pole. Sleeve cuffs are about
  // half the length of the forearm; a small bend keeps them clear of the torso.
  const total=max(.396,restDirection.length()*1.12,length*1.057)
  const l1=.46*total,l2=.54*total
  const d=(length*length+l1*l1-l2*l2)/(2*length)
  const height=sqrt(max(0,l1*l1-d*d))
  plane.set(sign*.95,-.78,-.36).addScaledVector(dir,-plane.dot(dir)).normalize()
  elbow.copy(dir).multiplyScalar(d).addScaledVector(plane,height)
  // Keep the cuff off the desk, with a slight downward reach to the key tops.
  if(kind==='code'||kind==='note'){
   elbow.y=max(elbow.y,target.y+.033)
   elbow.z=Math.min(elbow.z,target.z*.45)
  }
  if(!isWork)elbow.lerp(plane.copy(target).multiplyScalar(.445),1-pace*.28)
  const model=kind==='model'
  if(a.lastKind!==kind){
   const reset=!a.lastKind||a.lastKind==='model'||model
   a.begin=reset?t-1:t
   a.oldStrength=a.strength
   a.from.copy(a.palm);a.fromBend.copy(a.elbow);a.lastKind=kind
  }
  const u=smoothstep(t-a.begin,0,.33)
  a.strength=lerp(a.oldStrength,isWork?1:0,u)
  a.palm.lerpVectors(a.from,target,u)
  a.elbow.lerpVectors(a.fromBend,elbow,u)
  // An arcing path lifts hands over the desktop instead of crossing the top.
  if(u<1){
   const arc=4*u*(1-u)
   a.palm.x+=s*.047*arc
   a.palm.y+=.122*arc
   a.elbow.x+=s*.037*arc
  }
  upper.quaternion.setFromUnitVectors(axis.copy(rest).normalize(),dir.copy(a.elbow).normalize())
  lower.position.copy(a.elbow).applyQuaternion(inv.copy(upper.quaternion).invert())
  const forearm=axis.set(hx*s,hy-.638,hz).sub(upper.position).sub(rest).normalize()
  lower.quaternion.setFromUnitVectors(forearm,dir.subVectors(a.palm,a.elbow).normalize().applyQuaternion(inv))
  if(model){upper.quaternion.identity();lower.position.copy(rest);lower.quaternion.identity()}
 }
}

export function keyboardTarget(out,s,i,t,beat,hip){
 const {pointer,review,speed}=beat
 const phase=t*speed
 const cadence=phase*16.3+i*.31+s*1.74+.54*sin(phase*2.75)
 const tap=(1-review)*(1-pointer*.86)*max(0,cos(cadence))**2
 const travel=sin(phase*1.9+s)
 const row=Math.sign(travel)*smoothstep(Math.abs(travel),.24,.67)
 const kx=boardXZ[0]+s*(.101+.049*sin(phase*3.14+s))+.018*sin(phase*2)
 const kz=boardXZ[1]+.031*row+.009*sin(phase*4.9+s)
 const hover=.014*(1-tap)+.009*review
 const ky=.807+.059*(kz-boardXZ[1])+keyClearance[i]+hover
 out.set(lerp(kx,boardXZ[0]+s*.11,review),ky,lerp(kz,boardXZ[1],review))
 if(s<0&&pointer>0){
  out.x=lerp(kx,-.348+.005*sin(phase*8),pointer)
  out.y=lerp(ky,.862+.004*sin(phase*18),pointer)+.034*sin(PI*pointer)
  out.z=lerp(kz,.425-(noise(beat.desk??assignments[i])-.5)*.063,pointer)
 }
 out.sub(hip.position)
}

// A wide cuff can hang below the fingers even with a correct wrist pose.
// Transform only the distal sleeve samples. Resolve the desk in resident space,
// then project its contact normal back through the blended skin transform.
const contacts=new WeakMap()
function cuffSamples(g){
 let sample=contacts.get(g)
 if(sample)return sample
 const p=g.attributes.position.array,bones=g.attributes.skinIndex.array,w=g.attributes.skinWeight.array
 const indices=[],rest=[]
 for(let v=0;v<bones.length/4;v++){
  let valid=true
  for(let k=0;k<4;k++)if(w[v*4+k]&&!(bones[v*4+k]>=12&&bones[v*4+k]<38))valid=false
  if(!valid||(bones[v*4]-12)%13<4)continue
  indices.push(v)
  rest.push(p[3*v],p[3*v+1],p[3*v+2])
 }
 sample={indices:new Uint32Array(indices),rest:new Float32Array(rest),active:false}
 contacts.set(g,sample)
 return sample
}
export function sleeveContact(body,torso,hip){
 const matrices=Array.from({length:26},()=>new T.Matrix4())
 const pose=new T.Matrix4(),lining=body.parent.getObjectByName('内衬')
 function adjust(g,mix,writing){
  const cur=contacts.get(g)
  if(!mix&&!cur?.active)return
  const c=cuffSamples(g)
  const pos=g.attributes.position,p=pos.array,bones=g.attributes.skinIndex.array,w=g.attributes.skinWeight.array
  // Only upload cuffs that moved, including the frame they return to rest.
  // A hidden renderer may skip uploads; keep queued ranges until it catches up.
  let start=p.length,end=0,active=false
  for(let k=0;k<c.indices.length;k++){
   const v=c.indices[k],j=k*3,at=v*3
   const x=c.rest[j],y=c.rest[j+1],z=c.rest[j+2]
   const dx=p[at],dy=p[at+1],dz=p[at+2]
   let X=0,Y=0,Z=0,nx=0,ny=0,nz=0
   if(mix){
    for(let h=v*4;h<v*4+4;h++){
     if(!w[h])continue
     const f=w[h]/255,m=matrices[bones[h]-12].elements
     X+=f*(x*m[0]+y*m[4]+z*m[8]+m[12])
     Y+=f*(x*m[1]+y*m[5]+z*m[9]+m[13])
     Z+=f*(x*m[2]+y*m[6]+z*m[10]+m[14])
     nx+=f*m[1];ny+=f*m[5];nz+=f*m[9]
    }
    const keyboard=smoothstep(Z,.339,.364)*(1-smoothstep(Z,.534,.555))*(1-smoothstep(Math.abs(X-.023),.241,.256))
    const pad=smoothstep(Z,.207,.255)
    const floor=writing?.781:.765+pad*.009+keyboard*(.034+.059*(Z-.45))
    const contact=(floor-Y)*mix*smoothstep(Z,.182,.207)
    if(contact>0){
     const d=contact/max(.6,nx*nx+ny*ny+nz*nz)
     p[at]=x+nx*d;p[at+1]=y+ny*d;p[at+2]=z+nz*d
     active=true
     if(dx!==p[at]||dy!==p[at+1]||dz!==p[at+2]){start=Math.min(start,at);end=at+3}
     continue
    }
   }
   if(dx!==x||dy!==y||dz!==z){
    p[at]=x;p[at+1]=y;p[at+2]=z;start=Math.min(start,at);end=at+3
   }
  }
  if(end){
   const pending=pos.updateRanges[0]
   if(pending){
    end=max(end,pending.start+pending.count)
    pending.start=Math.min(start,pending.start);pending.count=end-pending.start
   }else pos.addUpdateRange(start,end-start)
   pos.needsUpdate=true
  }
  c.active=active
 }
 return (mix,writing)=>{
  if(mix){
   hip.updateMatrix();torso.updateMatrix()
   const {bones,boneInverses}=body.skeleton
   pose.multiplyMatrices(hip.matrix,torso.matrix)
   for(let i=0;i<26;i++){
    const b=bones[i+12]
    b.updateMatrix()
    matrices[i].multiplyMatrices(pose,b.matrix).multiply(boneInverses[i+12])
   }
  }
  adjust(body.geometry,mix,writing)
  if(lining)adjust(lining.geometry,mix,writing)
 }
}
