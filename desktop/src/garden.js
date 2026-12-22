import * as T from 'three'
import {box,mesh,material,random,soft,canvas} from './kit.js'
import {gravelMap,stoneMap} from './textures.js'

const {sin,cos,PI,pow,sqrt}=Math
const v=(x,y,z)=>new T.Vector3(x,y,z)
const c=hex=>new T.Color(hex)
const around=(v1,v2,t)=>v1.clone().lerp(v2,t)
const TAU=PI*2

// Combined indexed strips for twigs, overlapping individual leaves and ornamental grasses.
// Every branch starts directly on its parent and every leaf grows from a twig.
function plantingBuffer() {
 const ps=[],cs=[],idx=[]
 function node(pos,color,intensity=1){
  ps.push(pos.x,pos.y,pos.z)
  cs.push(color.r*intensity,color.g*intensity,color.b*intensity)
  return ps.length/3-1
 }
 function strip(i,j){idx.push(i,i+1,j, j,i+1,j+1)}
 function twig(a,b,r,R,tint,n=5){
  const dir=b.clone().sub(a).normalize()
  const ex=v(dir.y,-dir.x,0)
  if(ex.lengthSq()<.0001)ex.set(1,0,0)
  ex.normalize()
  const ey=new T.Vector3().crossVectors(dir,ex)
  const start=ps.length/3
  for(let i=0;i<n;i++){
   const angle=TAU*i/n
   const axis=ex.clone().multiplyScalar(cos(angle)).addScaledVector(ey,sin(angle))
   node(a.clone().addScaledVector(axis,r),tint,.8)
   node(b.clone().addScaledVector(axis,R),tint,1)
   strip(start+2*i,start+2*((i+1)%n))
  }
 }
 function render(p,map,uv){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(ps,3))
  g.setAttribute('color',new T.Float32BufferAttribute(cs,3))
  g.setIndex(idx);g.computeVertexNormals()
  if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  return mesh(p,g,material(0xffffff,{side:T.DoubleSide,vertexColors:true,roughness:.87,map:map||null,alphaTest:map?.358:0}))
 }
 return {ps,idx,node,strip,twig,render}
}

function leafTexture(){
 return canvas(512,256,ctx=>{
  const shade=ctx.createLinearGradient(0,0,0,256)
  shade.addColorStop(0,'#fdfdfd')
  shade.addColorStop(.6,'#eaeaea')
  shade.addColorStop(1,'#969696')
  ctx.fillStyle=shade
  ctx.strokeStyle='#afafaf'
  ctx.lineWidth=5
  ctx.beginPath();ctx.moveTo(128,256);ctx.lineTo(128,14);ctx.stroke()
  ctx.beginPath();ctx.moveTo(128,6)
  ctx.bezierCurveTo(64,73,15,149,128,232)
  ctx.bezierCurveTo(239,160,202,87,128,6)
  ctx.fill()
  ctx.strokeStyle='#bababa'; ctx.lineWidth=2
  ctx.beginPath();ctx.moveTo(128,231);ctx.lineTo(128,6);ctx.stroke()
  ctx.translate(256,0)
  ctx.strokeStyle='#b7b7b7';ctx.lineWidth=5
  ctx.beginPath();ctx.moveTo(128,256);ctx.lineTo(127,163);ctx.stroke()
  const tips=[[44,203],[5,117],[34,37],[128,4],[218,49],[251,129],[209,209]]
  for(const [x,y] of tips){
   ctx.save();ctx.translate(128,178)
   const size=Math.hypot(x-128,y-178)
   ctx.rotate(Math.atan2(y-178,x-128))
   ctx.scale(size,size)
   ctx.beginPath();ctx.moveTo(-.13,0)
   for(let s of [-1,1]){
    if(s===1){ctx.lineTo(1,0);ctx.scale(1,-1)}
    const chain=[[0,-.146],[.22,-.21],[.38,-.29],[.36,-.19],[.61,-.242],[.57,-.136],[.74,-.15],[.697,-.078],[1,0]]
    for(const [i,j] of s===1?chain.reverse():chain)ctx.lineTo(i,j)
   }
   ctx.fillStyle='#f8f8f8';ctx.fill()
   ctx.strokeStyle='#d3d3d3';ctx.lineWidth=.019
   ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(.95,0);ctx.stroke();ctx.restore()
  }
 })
}
function trees(p,r,geo){
 const ranges=[
  [0x692320,0xa23c26,0xc7572b,0xaf4120,0xcf7841],
  [0x404d1c,0x687122,0x848d29,0x94a04a,0xb0ac48],
  [0x716914,0x948816,0xb3a137,0xb0b92c,0x7f8c2c],
  [0x742525,0xa23d34,0xb74737,0xdf7056,0xcb583b]
 ].map(p=>p.map(c))
 const bark=c(0x514935), tip=c(0x66543d)
 const {twig}=geo
 const leaves=plantingBuffer(),{node,idx}=leaves,uv=[]
 function leaf(base,angle,sz,dip,col,maple){
  const ax=v(cos(angle),dip,sin(angle)).normalize().multiplyScalar(sz)
  const w=maple?.545:.49
  const side=v(-sin(angle),r()-.5,cos(angle)).multiplyScalar(w*sz)
  const end=base.clone().add(ax)
  const i=node(base.clone().sub(side),col,.79)
  node(base.clone().add(side),col,.88)
  node(end.clone().sub(side),col,1.18)
  node(end.clone().add(side),col,1.43)
  idx.push(i,i+1,i+2,i+2,i+1,i+3)
  const x=maple?.5:0
  uv.push(x,.004,x+.5,.004,x,.996,x+.5,.996)
 }
 function specimen(x,z,h,w,type,spread=7){
  const map=type===0||type===3
  const shades=ranges[type]
  const edge=Math.abs(x)>11.9
  // Keep even the widest crowns outside the room shell.
  function point(b,a,len,dh){
   const t=v(b.x+cos(a)*len*(edge?1.12:1.43),b.y+dh,b.z+sin(a)*len*(edge?1.34:1.01))
   const d=edge?'x':'z',limit=edge?12.03:7.02
   const s=Math.sign(edge?x:z)
   let gap=s*t[d]-limit
   if(gap<.21)t[d]=s*(limit+.21*Math.exp((gap-.21)/.21))
   return t
  }
  const foot=v(x,-.055,z)
  const k=h*(.80+.22*r())
  const trunk=point(foot,r()*TAU,.064,.32*k)
  const fork=point(trunk,r()*TAU,.071,.245*k)
  const r0=h*.020
  twig(foot,trunk,r0,r0*.69,bark,9);twig(trunk,fork,r0*.69,r0*.52,bark,8)
  const startAngle=r()*TAU
  for(let n=0;n<spread;n++){
   const u=n/(spread-1)
   const a=startAngle+n*2.399+r()*.41
   const start=around(trunk,fork,u)
   const middle=point(start,a,w*(.141+.26*r()),k*(.076+.11*r()))
   const top=point(middle,a+(r()-.5),w*(.09+.22*(1-u)),k*(.092+.113*r()))
   twig(start,middle,.41*r0,.31*r0,bark,6)
   twig(middle,top,.31*r0,.21*r0,bark)
   for(let j=0;j<4;j++){
    const b=a+(j/3-.5)*2.999+r()*.49
    const a0=around(middle,top,.27+.73*j/3)
    const a1=point(a0,b,w*(.118+.181*r()),k*(.018+.082*r()))
    twig(a0,a1,r0*.178,r0*.094,tip,4)
    const shade=shades[Math.floor(r()*shades.length)].clone().multiplyScalar(.75+.4*u)
    for(let q=0;q<5;q++){
     const reach=b+(q/4-.5)*3.57+r()*.71
     const a2=around(a0,a1,.24+.19*q)
     const a3=point(a2,reach,w*(.118+.15*r()),k*(-.044+.13*r()))
     twig(a2,a3,r0*.088,r0*.029,tip,3)
     const count=6+Math.floor(r()*4)
     for(let i=0;i<count;i++){
      const ratio=(i+.5)/count
      const angle=reach+(i%2===0?1:-1)*(.58+r()*1.22)
      const tint=shade.clone().lerp(shades[Math.floor(r()*shades.length)],.44).multiplyScalar(.64+.77*r())
      const mid=around(a2,a3,ratio)
      const size=Math.min(.132,(.056+.083*r())*(.69+.238*w))
      leaf(mid,angle,size,(r()-.51)*1.27,tint,map)
     }
    }
   }
  }
  soft(p,x,-.007,z,.86,.73,.5)
 }
 // Japanese maple, honey locust and dwarf garden varieties, arranged around the glazed bays.
 for(const args of [
  [-12.4,-6.73,2.1,.827,1,6],[-9.57,-7.42,3.47,1.44,0,9],[-6.56,-7.49,2.85,1.048,1],
  [4.67,-7.42,3.24,1.28,1,8],[9.34,-7.48,2.99,1.43,3,9],
  [-12.53,4.9,2.02,.947,3], [12.46,-3.3,1.9,.797,1], [12.55,2.8,2.01,.86,0],
  [-10.68,7.43,1.08,.537,0,4],[-6.45,7.44,1.264,.844,1,6],
  [.41,7.48,1.28,.826,3,7],[8.98,7.46,1.375,1.09,2,8],[8.14,7.364,.861,.79,1,4]
 ]) specimen(...args)
 leaves.render(p,leafTexture(),uv)
}

function planting(p,r,geo){
 const {node,strip,twig}=geo
 const green=[0x62601d,0x838235,0xa59a46,0x726726,0x524c18].map(c)
 const dry=[0x956a2d,0xac8b39,0xbfa256,0xc8b679,0xebce92].map(c)
 const pick=arr=>arr[Math.floor(r()*arr.length)]
 function grass(x,z,dim,straw=false){
  soft(p,x,-.009,z,dim*1.77,dim*1.6,.63)
  dim*=1.08
  for(let j=0;j<114;j++){
   const a=j*2.399+TAU*r()*.071,n=r()
   const sx=cos(a),sz=sin(a)
   const dist=(.31+.472*n+.125*r())*dim
   const rise=(.54+.57*r()-.21*n)*dim
   const fall=(.48+.51*n)*rise
   const col=pick(straw&&r()>.25?dry:green)
   const width=(.006+.014*r())*Math.min(1.3,dim*1.985)
   const bend=(r()-.5)*dim*.29
   const tilt=r()-.5
   let last
   for(let i=0;i<=4;i++){
    const t=i*.25
    const d=dist*(.21+.79*pow(t,1.36))
    const cx=x+sx*d+sz*bend*t,cz=z+sz*d-sx*bend*t
    const y=-.019+rise*t*1.89-fall*t*t*1.428
    const w=width*(1-.958*t*t)
    const gamma=.21+1.12*t
    const k=node(v(cx+sz*w,y+w*tilt,cz-sx*w),col,gamma)
    node(v(cx-sz*w,y-w*tilt,cz+sx*w),col,gamma*.7)
    if(i)strip(last,k)
    last=k
   }
  }
  if(straw)for(let i=0;i<19;i++){
   const a=i*2.399, len=(.12+.41*r())*dim
   const base=v(x+cos(a)*len*.19,-.018,z+sin(a)*len*.19)
   const end=v(x+cos(a)*len,dim*(.69+.49*r()),z+sin(a)*len)
   const pollen=end.clone().add(v(cos(a)*len*.42,.124*dim+.076,sin(a)*len*.42))
   twig(base,end,.004,.002,green[3],3)
   twig(end,around(end,pollen,.51),.008,.016,dry[4],4)
   twig(around(end,pollen,.51),pollen,.016,.001,dry[4],4)
  }
 }
 // Semi-buried mineral shapes and mossy mounds. Grain is baked per-vertex.
 const rockPalette=[0x85796b,0xaea699,0x9a8a7a,0xa69683,0x827664].map(c)
 const mossPalette=[0x6f6b24,0x4f591c,0x54611e,0x767131,0x5a5c16].map(c)
 const rock=material(0xffffff,{vertexColors:true,map:stoneMap,bumpMap:stoneMap,bumpScale:.026})
 const mossTexture=canvas(256,256,ctx=>{
  const n=random(1492)
  const im=ctx.createImageData(256,256)
  for(let x=0;x<256;x++)for(let y=0;y<256;y++){
   const t=4*(x+y*256),g=85+n()*155+34*sin(x*.22+sin(y*.17))*cos(y*.33+cos(x*.28))
   im.data[t]=g;im.data[t+1]=g;im.data[t+2]=g;im.data[t+3]=255
  }
  ctx.putImageData(im,0,0)
 })
 const moss=material(0xe1e989,{vertexColors:true,map:mossTexture,bumpMap:mossTexture,bumpScale:.013})
 function mound(x,z,diam,isMoss){
  const tint=pick(isMoss?mossPalette:rockPalette)
  const g=new T.IcosahedronGeometry(1,isMoss?3:1)
  const pos=g.attributes.position,colors=[]
  const offset=r()*TAU
  const sizeY=diam*(.231+.135*r())
  const sizeZ=.395*diam*(.751+r()*.33)
  for(let i=0;i<pos.count;i++){
   const a=pos.getX(i),b=pos.getY(i),d=pos.getZ(i)
   const f=1+.104*sin(3*a+offset)*cos(7*d+1)+.065*sin(6*b+a-offset)
   pos.setXYZ(i,a*diam*.5*f,b*sizeY*f,d*sizeZ*f)
   const l=(.457+.494*b)*(.6+r()*.65)*(isMoss?3.15:1.57)
   colors.push(tint.r*l,tint.g*l,tint.b*l)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  if(isMoss)for(let i=0;i<pos.count;i++){
   const q=v(pos.getX(i),pos.getY(i)*1.5,pos.getZ(i)).normalize()
   g.attributes.normal.setXYZ(i,q.x,q.y,q.z)
  }
  const o=mesh(p,g,isMoss?moss:rock,x,.008,z)
  o.rotation.y=r()*TAU
  soft(p,x,-.008,z,diam*1.505,diam*1.38,.47)
 }
 function greenway(x,z,d,side=false){
  for(let i=0;i<4;i++){
   const shift=(i-1.5)*.323*d, jitter=(r()-.5)*.26
   mound(x+(side?jitter:shift),z+(side?shift:jitter),.35*d+r()*.348*d,true)
  }
 }
 for(let [x,z,s,f] of [
  [-11.94,7.427,.58],[-11.47,7.502,.557],[-10.37,7.392,.307,1],[-5.03,7.409,.491],
  [-4.44,7.309,.569,1],[-4.28,7.587,.29],[1.87,7.493,.521,1],[2.266,7.34,.36],[3.676,7.455,.581],
  [4.24,7.398,.61],[4.737,7.49,.49],[10.748,7.399,.512],[11.357,7.43,.713],[11.832,7.493,.534],
  [-12.427,-5.95,.456],[-12.505,-5.37,.36],[-12.36,-1.69,.523,1],[-12.471,-1.32,.41,1],
  [-12.431,-.937,.391],[-12.446,2.04,.35],[-12.413,4.03,.39],[-12.439,6.29,.46],
  [12.43,-6.02,.402],[12.419,-3.91,.543],[12.48,-2.97,.35],[12.384,-1.57,.273],[12.437,4.66,.392,1],[12.39,5.74,.432],
  [-11.26,-7.43,.508],[-10.72,-7.371,.353],[-7.02,-7.492,.39],[-5.46,-7.43,.608],[-5.93,-7.48,.503,1],
  [-4.941,-7.43,.489],[-4.491,-7.392,.364],[.324,-7.44,.307],[1.717,-7.398,.289],[2.441,-7.38,.408],
  [3.577,-7.492,.544],[5.197,-7.48,.403],[7.886,-7.41,.439,1],[10.163,-7.416,.418],[11.796,-7.42,.597],[12.332,-7.45,.628]
 ])grass(x,z,s,!!f)
 for(let q of [
  [-10.89,7.39,1],[-7.333,7.35,.83],[-6.387,7.402,1.041],[-2.4,7.312,.665],[.287,7.385,1.154],[1.134,7.37,.684],
  [7.294,7.419,.658],[8.969,7.389,1.021],[10.85,7.385,.763],
  [-12.411,-.34,.943,1],[-12.398,2.949,.825,1],[-12.44,5.349,.76,1],
  [12.41,-4.777,.749,1],[12.426,-2.6,.641,1],[12.449,3.12,.829,1],[12.391,6.347,.608,1],
  [-8.829,-7.49,.867],[-6.184,-7.412,.602],[-2.415,-7.499,.704],[.818,-7.481,.651],[4.099,-7.434,.879],
  [8.62,-7.471,.839],[10.69,-7.342,.668]
 ])greenway(...q)
 for(let [x,z,s] of [
  [-12.435,7.543,.469],[-9.869,7.449,.4],[-5.652,7.502,.604],[2.965,7.477,.583],[6.852,7.452,.657],
  [7.891,7.491,.372],[10.101,7.534,.457],[12.299,7.48,.398],
  [-12.492,-.213,.402],[-12.414,2.655,.429],[12.457,-5.841,.487],[12.438,4.038,.393],
  [-9.013,-7.476,.41],[1.112,-7.493,.411],[7.311,-7.431,.331],[11.11,-7.431,.577]
 ]){
  mound(x,z,s,false)
  for(let i=0;i<5;i++)mound(x+(r()-.5)*.597,z+(r()-.5)*.597,s*(.21+.31*r()),false)
 }
}
function steppingStones(p,r){
 const edge=material(0xb6aa95,{map:stoneMap})
 // World scale UVs for even gravel size around the four beds.
 const gravel=material(0xe7e6df,{map:gravelMap,bumpMap:gravelMap,bumpScale:.007})
 const granite=[0xcabfb0,0xb2a896,0xc4b49d,0x998e7f].map(x=>material(x,{map:stoneMap,bumpMap:stoneMap,bumpScale:.008}))
 function bed(x,z,w,d){
  const g=new T.PlaneGeometry(w,d)
  const uv=g.attributes.uv
  for(let k=0;k<uv.count;k++)uv.setXY(k,uv.getX(k)*w/3.1,uv.getY(k)*d/1.55)
  mesh(p,g,gravel,x,-.014,z).rotation.x=-PI*.5
 }
 for(let s of [-1,1]){
  bed(0,s*7.362,25.78,1.143)
  bed(s*12.385,0,1.01,13.582)
  box(p,edge,0,-.039,s*7.938,25.9,.12,.058,.005)
  box(p,edge,s*12.908,-.039,0,.063,.118,15.836,.005)
 }
 function pave(x,z,w,turn=false){
  const len=.56+.21*r()
  const h=.065+.014*r()
  const mat=granite[Math.floor(r()*granite.length)]
  const o=box(p,mat,x,-.006,z,turn?len:w,h,turn?w:len,.014)
  o.rotation.y=(r()-.5)*.073
  o.rotation.z=(r()-.5)*.023
  soft(p,x,-.011,z,(turn?len:w)*1.68,(turn?w:len)*1.68,.34)
 }
 for(let x of [-9.158,-8.356,-3.54,-1.428,5.516,6.134])pave(x,7.35+(r()-.5)*.084,.58+.165*r())
 for(let x of [-7.932,-3.719,-1.344,-.493,3.014,5.965,6.634])pave(x,-7.362+(r()-.5)*.08,.576+.12*r())
 for(let z of [-4.666,-3.837,-3.035,-2.345,.577,1.225,3.54])pave(-12.392,z,.565+.126*r(),true)
 for(let z of [-1.976,-.885,-.131,.587,1.346,2.108,5.205])pave(12.39,z,.582+.131*r(),true)
}

// A canopy outside the architectural section acts as a light cookie in the sun's
// shadow pass. The pattern is locked to world space and falls across beds, floors
// and books rather than being composited over the camera.
function dapple(p,r){
 const t=canvas(768,768,ctx=>{
  function leaf(x,y,a,s){
   const u=cos(a)*s,w=sin(a)*s
   ctx.beginPath();ctx.moveTo(x,y)
   ctx.quadraticCurveTo(x+.34*u-.5*w,y+.34*w+.5*u,x+u,y+w)
   ctx.quadraticCurveTo(x+.58*u+.55*w,y+.58*w-.55*u,x,y)
   ctx.fill()
  }
  ctx.fillStyle=ctx.strokeStyle='#ffffff'
  function limbs(x,y,angle,length,level){
   const k=length*(.89+.22*r())
   const u=x+cos(angle)*k,w=y+sin(angle)*k
   ctx.lineWidth=.78+level*.51
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,w);ctx.stroke()
   if(level>0){
    for(let i=0;i<3;i++){
     const seg=.49+.23*i
     limbs(x+(u-x)*seg,y+(w-y)*seg,angle+(i===2?0:i===1?1:-1)*(.45+.65*r())+r()*.31,k*(.52+r()*.29),level-1)
    }
   } else {
    for(let i=0;i<6;i++){
     const t=r()
     leaf(x+(u-x)*t,y+(w-y)*t,angle+(r()-.5)*3.31,6+r()*14)
    }
   }
  }
  for(let i=0;i<12;i++){
   const a=r()*TAU,d=186*r()
   limbs(384+sin(a)*d,384+cos(a)*d,TAU*i/12+r()-.5,39+59*r(),3)
  }
  // Break broad areas of overlapping foliage into softer pinpricks of sun.
  const im=ctx.getImageData(0,0,768,768),fade=random(7)
  for(let i=3;i<im.data.length;i+=4)if(fade()<.315)im.data[i]=0
  ctx.putImageData(im,0,0)
 })
 const shade=new T.MeshBasicMaterial({map:t,alphaTest:.51,side:T.DoubleSide,colorWrite:false,depthWrite:false})
 for(const [x,z,s] of [[-.59,-4.96,7.5],[2.37,-5.507,3.48],[7.76,-4.81,6.7],[9.87,-4.11,5.62],[-7.631,-3.716,5.09],[-6.96,3.449,4.112]]){
  const h=6
  const m=mesh(p,new T.PlaneGeometry(s,s),shade,x+h*8/14,h,z-h*9/14)
  m.rotation.x=-PI*.5
  m.rotation.z=TAU*r()
  m.castShadow=true
 }
}
export function garden(parent){
 const rng=random(2187)
 const geo=plantingBuffer()
 steppingStones(parent,rng)
 trees(parent,rng,geo)
 planting(parent,rng,geo)
 geo.render(parent)
 dapple(parent,rng)
}
