import * as T from 'three'
import cuts from './sleeveCuts'

// Each source mesh has independently traced sleeve boundaries. Split both
// halves of every seam and keep the original UV charts, normal maps and fingers.
const bytes=str=>Uint8Array.fromBase64?Uint8Array.fromBase64(str):Uint8Array.from(atob(str),c=>c.charCodeAt(0))
const u16=str=>new Uint16Array(bytes(str).buffer)
const {smoothstep,clamp}=T.MathUtils
const {sin,cos,PI}=Math
const hands=[
 [.276,.547,.042],[.337,.506,.027],[.306,.464,.044],[.308,.516,.021],
 [.274,.473,.035],[.302,.467,.019],[.291,.455,.115],[.335,.542,.038]
]
const palms=[
 [.282,.554,.015],[.318,.480,.002],[.311,.470,-.007],[.314,.516,-.010],
 [.291,.488,.019],[.338,.518,-.040],[.304,.447,.082],[.327,.550,.013]
]
const steps=12
const patches=new WeakMap()
function sew(g,i,ny){
 const count=g.attributes.position.count
 const n=count
 const [,sections]=cuts[i].find(([sourceCount])=>sourceCount===(g.userData.sleeveOriginalCount||count))
 const [px,py,pz]=palms[i],sy=ny-.098
 const dx=px-.154,dy=py-sy,dz=pz-.005,len2=dx*dx+dy*dy+dz*dz
 const ix=g.index.array
 const side=new Int8Array(ix.length/3)
 const onArm=new Int8Array(count)
 const onBody=new Uint8Array(count)
 const copyMap=new Uint16Array(count)
 const copies=[]
 const pq=[],pc=[],pt=[],pb=[],pw=[]
 for(let j=0;j<2;j++){
  const [faces]=sections[j]
  const s=j===0?-1:1
  for(const f of u16(faces))side[f]=s
 }
 for(let k=0;k<ix.length;k++){
  const s=side[Math.floor(k/3)]
  if(s)onArm[ix[k]]=s
  else onBody[ix[k]]=1
 }
 for(let k=0;k<n;k++)if(onArm[k]&&onBody[k]){
  copyMap[k]=n+copies.length
  copies.push(k)
 }
 // Pack both sleeves into a single contiguous upload range. Remap every
 // vertex stream and triangle together, leaving face order and UV seams intact.
 const order=new Uint32Array(n+copies.length)
 let arm=0,base=0
 for(let k=0;k<n;k++)if(!onArm[k]||onBody[k])arm++
 for(let k=0;k<n;k++)order[k]=onArm[k]&&!onBody[k]?arm++:base++
 for(let k=n;k<order.length;k++)order[k]=k
 for(let k=0;k<ix.length;k++){
  const v=ix[k]
  ix[k]=side[Math.floor(k/3)]&&copyMap[v]?copyMap[v]:order[v]
 }
 for(const attr of ['position','normal','tangent','uv','color']){
  const a=g.attributes[attr]
  if(!a)continue
  const m=a.itemSize
  const out=new a.array.constructor((n+copies.length)*m)
  for(let j=0;j<order.length;j++){
   const dst=order[j]*m,src=(j<n?j:copies[j-n])*m
   for(let d=0;d<m;d++)out[dst+d]=a.array[src+d]
  }
  g.setAttribute(attr,new T.BufferAttribute(out,m,a.normalized))
 }
 const pos=g.attributes.position.array
 const src=g.attributes.skinIndex.data.array
 const ids=new Uint8Array((n+copies.length)*4)
 const weights=new Uint8Array(ids.length)
 for(let j=0;j<order.length;j++){
  const v=j<n?j:copies[j-n],k=order[j]
  const x=Math.abs(pos[k*3]),y=pos[k*3+1],z=pos[k*3+2]
  if(onArm[v]&&(!onBody[v]||k>=n)){
   const t=((x-.154)*dx+(y-sy)*dy+(z-.005)*dz)/len2
   const d=clamp(t*steps,0,steps-.001),knot=Math.floor(d)
   const a=12+(onArm[v]<0?0:steps+1)+knot
   const w=smoothstep(t,-.13,.28),fraction=d-knot
   ids[4*k]=a;ids[4*k+1]=a+1;ids[4*k+2]=1
   weights[4*k]=Math.round(w*(1-fraction)*255)
   weights[4*k+1]=Math.round(w*fraction*255)
   weights[4*k+2]=255-weights[4*k]-weights[4*k+1]
  }else{
   let total=0,m=0
   for(let j=0;j<4;j++){
    const b=src[8*v+j]
    if(b>=3&&b<=6)continue
    const val=src[8*v+4+j]
    total+=val
    ids[4*k+m]=b;weights[4*k+m++]=val
   }
   if(total<48){
    const w=smoothstep(y,.4,.72),sk=(1-w)*(1-smoothstep(y,.31,.63))
    ids[4*k]=1;ids[4*k+1]=9;ids[4*k+2]=0
    weights[4*k]=Math.round(w*255);weights[4*k+1]=Math.round(sk*255)
    weights[4*k+2]=255-weights[4*k]-weights[4*k+1];weights[4*k+3]=0
   }else if(total<255){
    let remain=255
    for(let j=1;j<m;j++){
     const wt=Math.round(weights[4*k+j]*255/total)
     weights[4*k+j]=wt;remain-=wt
    }
    weights[4*k]=remain
   }
  }
 }
 g.setAttribute('skinIndex',new T.BufferAttribute(ids,4))
 g.setAttribute('skinWeight',new T.BufferAttribute(weights,4,true))
 // Close the two independent openings with double-sided, skinned patches.
 const patch=new T.BufferGeometry(),c=new T.Color()
 for(const [,arm,body,poly,pigment] of sections){
  const col=bytes(pigment),f=u16(poly)
  let at=0
  for(const side of [body,arm]){
   const t=pb.length/4
   for(const v of u16(side)){
    const k=side===arm&&copyMap[v]?copyMap[v]:order[v]
    pq.push(...pos.subarray(k*3,k*3+3))
    c.setRGB(col[at++]/255,col[at++]/255,col[at++]/255,T.SRGBColorSpace)
    pc.push(c.r,c.g,c.b)
    pb.push(...ids.subarray(k*4,k*4+4))
    pw.push(...weights.subarray(k*4,k*4+4))
   }
   for(let j=0;j<f.length;j+=3)pt.push(f[j]+t,f[j+(side===arm?1:2)]+t,f[j+(side===arm?2:1)]+t)
  }
 }
 // Soft internal lining carries volume beneath the portions of each arm
 // that were never present in the fused scans.
 const fabric=[
  [0xe4cfca,0xe2cac9],[0x172448,0x1b294e],[0x34202c,0x36222e],[0x46457e,0x3b386f],
  [0x2d284e,0xe7d7e7],[0xffd5be,0x4d4393],[0xffe5e0,0xf7e9f2],[0xf4d4bd,0xf5d5c4]
 ][i]
 for(const s of [-1,1]){
  const t=pq.length/3,base=s<0?12:13+steps
  const v=new T.Vector3(s*dx,dy,dz).normalize()
  const across=new T.Vector3(1,0,0).addScaledVector(v,-v.x).normalize()
  const front=new T.Vector3().crossVectors(v,across)
  const p=new T.Vector3(),k0=new T.Color(fabric[0]),k1=new T.Color(fabric[1])
  const count=16
  for(let j=0;j<=steps;j++){
   const u=j/steps
   const r=[.025,.033,.041,.046,.05,.048,.048,.048,.043,.039,.033,.021,.004][j]*[.79,.88,.94,.91,.93,.75,.84,.86][i]
   c.copy(k0).lerp(k1,smoothstep(u,i===4?.41:.18,i===4?.53:.32))
   for(let k=0;k<count;k++){
    const a=2*PI*k/count
    p.set(s*(.154+dx*u),sy+dy*u,.005+dz*u)
    const middle=4*u*(1-u)
    p.addScaledVector(across,r*cos(a)+s*middle*[-.026,-.015,-.012,-.017,-.008,-.001,-.014,-.02][i])
    p.addScaledVector(front,r*sin(a)+middle*[-.012,-.019,-.014,-.015,-.011,-.009,.013,-.014][i])
    pq.push(p.x,p.y,p.z)
    pc.push(c.r,c.g,c.b)
    pb.push(base+j,0,0,0);pw.push(255,0,0,0)
    if(j){
     const l=t+j*count+k,h=t+j*count+(k+1)%count
     pt.push(l-count,h-count,h,l-count,h,l)
    }
   }
  }
 }
 patch.setAttribute('position',new T.Float32BufferAttribute(pq,3))
 patch.setAttribute('color',new T.Float32BufferAttribute(pc,3))
 patch.setAttribute('skinIndex',new T.Uint8BufferAttribute(pb,4))
 patch.setAttribute('skinWeight',new T.Uint8BufferAttribute(pw,4,true))
 patch.setIndex(pt)
 patch.computeVertexNormals()
 g.addEventListener('dispose',()=>patch.dispose())
 return patch
}

export function embrace(torso,neck,i,ny,eye,body){
 const [px,py,pz]=palms[i]
 const old=body.skeleton
 const bones=old.bones.slice(),inv=old.boneInverses.slice()
 const rings=[-1,1].map(s=>Array.from({length:steps+1},(_,j)=>{
  const u=j/steps,b=new T.Bone()
  b.position.set(s*(.154+(px-.154)*u),(ny-.736)+(py-ny+.098)*u,.005+(pz-.005)*u)
  b.name='sleeve'+s+'_'+j
  bones.push(b);torso.add(b)
  inv.push(new T.Matrix4().makeTranslation(-b.position.x,-b.position.y,-b.position.z).multiply(inv[1]))
  return b
 }))
 body.bind(new T.Skeleton(bones,inv),body.bindMatrix)
 old.dispose()
 const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.9})
 let backing
 function fit(){
  const asset=body.geometry
  if(!patches.has(asset))patches.set(asset,sew(asset,i,ny))
  const geometry=patches.get(asset)
  if(backing?.geometry===geometry)return
  if(!backing){
   backing=new T.SkinnedMesh(geometry,material)
   backing.name='内衬'
   backing.frustumCulled=false
   body.parent.add(backing)
   backing.bind(body.skeleton,body.bindMatrix)
  }else{
   backing.geometry=geometry
   backing.boundingBox=backing.boundingSphere=null
  }
 }
 fit()
 const [hx,hy,hz]=hands[i]
 const depth=[.218,.285,.223,.251,.237,.220,.346,.245][i]
 const vec=()=>new T.Vector3()
 const orig=vec(),goal=vec(),reach=vec(),bend=vec(),axis=vec(),x=vec(),z=vec(),a=vec(),b=vec(),c=vec()
 const roll=new T.Quaternion(),undo=new T.Quaternion(),basis=new T.Matrix4()
 function frame(q,v){
  axis.copy(v).normalize()
  x.set(1,0,0).addScaledVector(axis,-axis.x).normalize()
  z.crossVectors(x,axis)
  return q.setFromRotationMatrix(basis.makeBasis(x,axis,z))
 }
 function hold(arms,t,raised,variant){
  for(const {s,upper,palm,elbow,strength} of arms){
   const wave=variant===3,cheer=variant===4
   const f=wave&&s===1?0:raised
   const shake=.006*sin(t*8+s*.4)*Math.exp(-Math.max(0,t)*.4)
   const ring=rings[s===-1?0:1]
   const active=strength
   orig.set(s*px,py-.638,pz).sub(upper.position)
   frame(undo,orig).invert()
   // Use the IK endpoint and pole joint directly; the sleeve curve is a
   // smooth integration of the two links. Keep the neutral rig at bind pose.
   reach.copy(palm)
   if(active<1)reach.addScaledVector(a.set(s*(px-hx),py-hy,pz-hz),1-active)
   goal.set(s*(.313+shake),eye-ny+.031+shake,depth+.034)
   if(wave)goal.set(s*(.453+.048*sin(t*12)),eye-ny+.022+.026*sin(t*8),depth+.098)
   if(cheer)goal.set(s*(.438+.024*sin(t*7)),eye-ny-.055+.071*sin(t*8),depth+.097)
   goal.applyQuaternion(neck.quaternion).add(neck.position).sub(upper.position)
   reach.lerp(goal,f)
   reach.z+=.176*sin(PI*f)
   reach.x+=s*.068*sin(PI*f)
   bend.copy(elbow)
   bend.addScaledVector(a.set(s*(px-hx),py-hy,pz-hz),.445*(1-active))
   bend.lerp(goal.set(s*(wave||cheer?.239:.183),-.022+.009*sin(t*7+s*.69),depth-.056),f)
   // Integrate two limb directions through a soft elbow arc. The final
   // taper preserves fingertip spacing even when the reach is long.
   a.copy(bend).multiplyScalar(1/.445)
   b.subVectors(reach,bend).multiplyScalar(1/.555)
   const size=1-orig.length()/Math.max(.13,b.length())
   for(let j=0;j<=steps;j++){
    const u=j/steps,bone=ring[j]
    const q=clamp((u-.215)/.46,0,1)
    const u2=q*q*.23+Math.max(0,u-.675)
    bone.position.copy(upper.position).addScaledVector(a,u-u2).addScaledVector(b,u2)
    const shorten=size*(1-u)*smoothstep(u,.56,.94)
    bone.position.addScaledVector(b,shorten)
    frame(bone.quaternion,c.lerpVectors(a,b,q)).multiply(undo)
    const twist=(active*.89*(1-f)-f*(i===4?1.98:1.64))*smoothstep(u,.11,.68)
    bone.quaternion.premultiply(roll.setFromAxisAngle(axis,twist*s))
   }
  }
 }
 return {hold,fit}
}
