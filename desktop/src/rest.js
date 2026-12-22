import * as THREE from 'three'
import { box, cyl, oval, group, rod, plant, soft, rug, mats } from './kit.js'
import { linenMap, oakMap } from './textures.js'

const pi = Math.PI
const brass = 'brass', maple = 'wood', walnut = 'darkwood', iron = 'black'
const sage=0x9a976f, almond=0xd5c6ad, cream=0xf5ebd7, cocoa=0x6f5038
// A soft strip of reflected windows and wall bands in brushed kitchen steel.
const reflections=texture(256,(g,w)=>{
  const grad=g.createLinearGradient(0,0,0,w)
  for(const [t,c] of [[0,'#605442'],[.31,'#dfc397'],[.46,'#534d48'],[.52,'#181412'],[.575,'#e2e6e8'],[.627,'#e8ede1'],[.69,'#8a6d55'],[1,'#46362c']])grad.addColorStop(t,c)
  g.fillStyle=grad;g.fillRect(0,0,w,w)
  for(let i=0;i<5;i++){
    g.fillStyle='#fcfbf3';g.fillRect(18+13*i,92,11,48)
    g.fillStyle='#342518';g.fillRect(16+13*i,90,2,52)
    g.fillStyle='#fff0cf';g.fillRect(144+15*i,94,12,32)
  }
})
reflections.mapping=THREE.EquirectangularReflectionMapping
const steel=new THREE.MeshStandardMaterial({color:0xcac9c8,metalness:.74,roughness:.27,envMap:reflections,envMapIntensity:.63})
const chrome=new THREE.MeshStandardMaterial({color:0xefe9e2,metalness:.92,roughness:.132,envMap:reflections,envMapIntensity:1.02})
const smoked=new THREE.MeshStandardMaterial({color:0x272c2d,metalness:.22,roughness:.26})
const milk=new THREE.MeshStandardMaterial({color:0xefe7ce,roughness:.3})
const bottle=new THREE.MeshStandardMaterial({color:0x344424,metalness:.25,roughness:.116,envMap:reflections,envMapIntensity:.784})
const amber=new THREE.MeshStandardMaterial({color:0x604623,metalness:.21,roughness:.142,envMap:reflections,envMapIntensity:.771})
const bark=new THREE.MeshStandardMaterial({color:0x614324})
const textiles=new Map()
const shaded=new WeakMap()
const {sin,cos,pow,abs,exp}=Math
const gaussian=x=>exp(-x*x)

function texture(size,draw){
  const cv=document.createElement('canvas')
  cv.width=cv.height=size
  draw(cv.getContext('2d'),size)
  const t=new THREE.CanvasTexture(cv)
  t.colorSpace=THREE.SRGBColorSpace
  t.wrapS=t.wrapT=THREE.RepeatWrapping
  t.anisotropy=4
  return t
}

function linen(color){
  if(!textiles.has(color)){
    const tint=new THREE.Color(color).multiply(new THREE.Color(.989,1.023,1.122))
    textiles.set(color,new THREE.MeshStandardMaterial({
      color:tint,map:linenMap,bumpMap:linenMap,bumpScale:.0041,roughness:.91,side:THREE.DoubleSide
    }))
  }
  return textiles.get(color)
}

const oiled=new THREE.MeshStandardMaterial({color:0xd9c7bf,map:oakMap,bumpMap:oakMap,bumpScale:.004,roughness:.46})
function oiledPlank(p,x,y,z,w,h,d,grain,offset){
  const o=box(p,oiled,x,y,z,w,h,d,.006)
  const geo=o.geometry=o.geometry.clone()
  const uv=geo.getAttribute('uv')
  for(let i=0;i<uv.count;i++){
    const s=uv.getX(i),t=uv.getY(i)
    if(w>d)uv.setXY(i,s*.79+offset,t*.251+grain)
    else uv.setXY(i,t*.838+offset,s*.199+grain)
  }
  return o
}

function surface(p,geo,mat){
  const m=new THREE.Mesh(geo,mat)
  m.castShadow=m.receiveShadow=true
  p.add(m)
  return m
}

function patch(p,mat,nu,nv,sample,shade){
  const pos=[],uv=[],index=[],tint=[]
  for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++){
    pos.push(...sample(i/nu,j/nv))
    uv.push(i/nu,j/nv)
    if(shade){
      const v=shade(i/nu,j/nv)
      tint.push(v,v,v)
    }
    if(i<nu&&j<nv){
      const k=j*(nu+1)+i
      index.push(k,k+nu+1,k+1,k+nu+1,k+nu+2,k+1)
    }
  }
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  if(shade){
    if(!shaded.has(mat)){
      const m=mat.clone()
      m.vertexColors=true
      shaded.set(mat,m)
    }
    geo.setAttribute('color',new THREE.Float32BufferAttribute(tint,3))
    mat=shaded.get(mat)
  }
  geo.setIndex(index); geo.computeVertexNormals()
  return surface(p,geo,mat)
}

function curve(p,mat,r,points,loop=false,n=12){
  const path=new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)),loop)
  return surface(p,new THREE.TubeGeometry(path,n,r,5,loop),mat)
}

function turned(p,mat,x,y,z,profile,n=28){
  const m=surface(p,new THREE.LatheGeometry(profile.map(a=>new THREE.Vector2(...a)),n),mat)
  m.position.set(x,y,z)
  return m
}

// A dent gathers cloth into short, staggered furrows, with ridges on either side.
function gathers(u,v,phase){
  const edge=1-abs(v)
  const bend=sin(u*10+phase)*.064+phase*.004
  const a=(u+edge*bend+.025*sin(edge*7+phase))*13+phase
  return exp(-edge*5.7)*(sin(a)+.39*sin(a*1.75)-1.3*gaussian(3.5*cos(a*1.25)))
}

// Pillow corners keep their points, while the fill pulls the seam in at the centre.
function cushion(p,mat,x,y,z,w,h,d,tilt=0,a=0){
  const g=group(p,x,y,z,a)
  g.rotation.order='YXZ'
  g.rotation.x=tilt
  const phase=x*2.8+z*3.7
  const sag=.019+h*.034
  function tension(s,q){
    return gathers(s,q,phase)+gathers(q,s,phase+1.6)
  }
  function shape(u,v,side){
    const s=2*u-1,q=2*v-1
    const edge=(1-s*s)*(1-q*q)
    const ripple=tension(s,q)*.243+.025*sin(s*6+q*2+phase)
    const puff=(1+ripple)*pow(edge,.41)
    const seam=sag*(.5*cos(4*q)*s**4+(.45*cos(7*s+phase)-.27)*q**4)
    return [s*w*(.975+.06*q**4-.059*q**12)*.5,
      seam+side*h*puff*.5,q*d*(.966+.061*s**4-.051*s**12)*.5]
  }
  const shade=(u,v)=>.99-.25*pow(Math.max(abs(2*u-1),abs(2*v-1)),7)+.061*tension(u*2-1,v*2-1)
  patch(g,mat,24,18,(u,v)=>shape(u,v,1),shade)
  patch(g,mat,12,10,(u,v)=>shape(1-u,v,-1),shade)
  const rim=[]
  for(let i=0;i<4;i++) for(let j=0;j<6;j++){
    const t=j/6
    rim.push(shape(...[[t,0],[1,t],[1-t,1],[0,1-t]][i],1))
  }
  curve(g,mat,.0039,rim,true,40)
  return g
}

// Independent upholstered panels, welt cords and a softer gathered side gusset.
function upholstery(p,mat,x,y,z,w,h,d,yaw=0,tilt=0) {
  const g=group(p,x,y,z,yaw)
  g.rotation.order='YXZ';g.rotation.x=tilt
  const f=3.3*x-1.91*z+tilt
  const t=tilt>.8
  function shape(s,q){
    const sag=(1-s**4)*(1-q**4)
    const folds=gathers(s,q,f)+gathers(q,s,f+1.2)
    const bulge=sin(s*4+f)*cos(q*4+1)*.0086
    const tuck=t?.029:.015
    const rise=t?.058:.023
    const waviness=folds*(t?.0095:.0065)+.009*gathers(s+.045*sin(q*5),q*.91,f*.8)-.012*gaussian(7*(q+.51+.13*sin(f)+.129*s))
    return [
      s*w*.5*(1-.045*q**12-.014*q**6)+s*.005*sin(q*10+f)*s**6,
      h*.5-tuck+rise*pow(sag,.59)+bulge+waviness,
      q*d*.5*(1-.045*s**12-.013*s**6)+q*.005*cos(8*s+f)*q**6
    ]
  }
  function shade(u,v){
    const s=2*u-1,q=2*v-1
    const jam=pow(abs(s),11)+(t?pow(Math.max(q,0),7):pow(Math.max(-q,0),4))
    return Math.max(.34,.975-jam*.32+.074*(gathers(s,q,f)+gathers(q,s,f+1.2)))
  }
  patch(g,mat,26,22,(u,v)=>shape(u*2-1,v*2-1),shade)
  const rim=[]
  for(let side=0;side<4;side++){
    const n=side%2?22:26
    const edge=u=>shape(...[[2*u-1,-1],[1,2*u-1],[1-2*u,1],[-1,1-2*u]][side])
    for(let j=0;j<n;j+=2)rim.push(edge(j/n))
    patch(g,mat,n,5,(u,v)=>{
      const [x,y,z]=edge(u),q=(v-.5)*2
      const r=.015*(1-q*q)
      const roll=r+.007*cos(u*26+f)*sin(v*pi)
      return [x+x/w*roll,y*(1-v)-v*h*.473,z+z/d*roll]
    },(u,v)=>.82-v*.34-.181*pow(abs(u*2-1),9))
  }
  curve(g,mat,.0046,rim,true,70)
  patch(g,mat,8,6,(u,v)=>{
    const [x,,z]=shape(1-u*2,v*2-1)
    return [x,-h*.47,z]
  },()=>.55)
  return g
}

function feet(p,w,d,h,m=walnut,r=.055){
  for(const i of [-1,1])for(const j of [-1,1]) box(p,m,i*w*.5,h/2,j*d*.5,r,h,r)
}

const covers=[]
function cover(i){
  if(covers[i])return covers[i]
  const map=texture(256,(g,n)=>{
    g.fillStyle=['#eceae1','#ece4d4','#fff4df'][i]
    g.fillRect(0,0,n,n)
    g.textAlign='center'
    g.fillStyle='#483f2a'
    g.font='32px Georgia, serif'
    g.fillText(['Garden','Atlas','Home'][i],131,48)
    g.font='8px Georgia, serif'
    g.fillText(['BOTANICAL  STUDIES','THE  EVERGREEN  VALLEY','SPACES  FOR  LIVING'][i],131,69)
    g.save();g.translate(131,140)
    if(i===0){
      g.beginPath();g.arc(0,0,47,0,pi*2);g.clip()
      g.fillStyle='#70644b';g.fillRect(-53,-53,106,106)
    }else if(i===1){
      g.beginPath();g.rect(-53,-64,106,128);g.clip()
      g.fillStyle='#ccbaa1';g.fillRect(-54,-64,108,128)
    }
    for(let j=0;j<19;j++){
      g.save()
      const r=j*2.4
      g.rotate(r);g.translate(3+i*3,(j%7)*6)
      g.strokeStyle=j%2===0?'#b9ae85':'#948354'
      g.beginPath();g.moveTo(0,32);g.lineTo(.9,-19);g.stroke()
      for(let k=0;k<14;k++){
        g.fillStyle=['#75804e','#565531','#8e8f61','#c3bf84','#636940'][(j+k)%5]
        g.beginPath();g.ellipse(k%2===0?-4:4,22-k*3,1.9,6.6,k%2===0?-.76:.76,0,pi*2)
        g.fill()
      }
      g.restore()
    }
    g.restore()
    g.font='8px Georgia, serif';g.fillText('FIELD  NOTES     •     VOL. 0'+(i+1),131,n-18)
    g.fillStyle='#4c34272b';g.fillRect(8,0,2,n)
  })
  return covers[i]=new THREE.MeshStandardMaterial({map,roughness:.68})
}
function book(p,x,y,z,w,d,c,angle=0,kind=0){
  const g=group(p,x,y,z,angle)
  soft(g,0,.002,0,w*1.55,d*1.62,.38)
  box(g,c,0,.026,0,w,.052,d,.005)
  box(g,'paper',.007,.026,0,w-.008,.039,d-.015)
  const coverPlate=surface(g,new THREE.PlaneGeometry(w-.007,d-.007),cover(kind))
  coverPlate.rotation.x=-pi/2;coverPlate.position.y=.0532
  return g
}
function books(p,x,y,z,a=0,kind=0){
  book(p,x,y,z,.34,.415,cocoa,a)
  book(p,x+.012,y+.053,z-.02,.31,.365,'paper',a-.092,kind)
}
function cup(p,x,y,z){
  soft(p,x,y+.003,z,.246,.257,.36)
  turned(p,milk,x,y,z,[[.04,.002],[.086,.005],[.102,.016],[.102,.023],[.067,.013],[.041,.016],[.051,.026],[.063,.06],[.068,.115],[.063,.115],[.059,.085]],20)
  cyl(p,0x342011,x,y+.108,z,.064,.057,.003,18)
  curve(p,milk,.007,[[x+.051,y+.033,z],[x+.101,y+.07,z],[x+.098,y+.101,z],[x+.065,y+.103,z]])
}

function flask(p,x,y,z,c,h=.25){
  soft(p,x,y+.003,z,h*.92,h*.84,.45)
  const glass=turned(p,c,x,y,z,[[.125,0],[.172,.014],[.183,.041],[.183,.535],[.168,.621],[.082,.723],[.069,.769],[.068,.902],[.082,.92],[.081,.949]],14)
  glass.scale.setScalar(h)
  cyl(p,brass,x,y+h*.969,z,h*.075,h*.077,h*.089)
  cyl(p,almond,x,y+h*.322,z,h*.185,h*.185,h*.264)
  cyl(p,c,x,y+h*.391,z,h*.186,h*.186,h*.016)
  cyl(p,c,x,y+h*.278,z,h*.186,h*.186,h*.009)
}

function arrangement(p,x,y,z,s=1,base=bottle){
  const g=group(p,x,y,z)
  g.scale.setScalar(s)
  soft(g,0,.004,0,.413,.37,.42)
  turned(g,base,0,0,0,[[.087,.002],[.127,.013],[.153,.06],[.158,.111],[.141,.156],[.091,.216],[.059,.277],[.053,.333],[.063,.351],[.046,.351],[.045,.32]])
  cyl(g,0x332218,0,.338,0,.048,.048,.006)
  const petal=new THREE.IcosahedronGeometry(1,0)
  function bud(x,y,z,i){
    const gold=i%8===0
    for(let k=0;k<4;k++){
      const a=k*pi*.5+i
      const o=surface(g,petal,gold?bract:porcelain)
      o.position.set(x+cos(a)*.011,y+(k%2)*.007,z+sin(a)*.011)
      o.scale.set(.012,.019,.011)
      o.rotation.set(.71,a,.21)
    }
    rod(g,0xcd9846,[x,y,z],[x+.006,y+.026,z+.006],.0044,5)
  }
  for(let i=0;i<8;i++){
    const a=2.4*i+x, r=.14+i*.056
    const dx=r*cos(a),dz=r*sin(a),h=.849+(7-i)*.054+.156*sin(i+x)
    const t=f=>[dx*f+.051*sin(f*6+i)*f,.316+(h-.316)*f,dz*f+.086*cos(f*4+i)*f]
    curve(g,bark,.0068,[t(0),t(.27),t(.66),t(.94),t(1)],false,8)
    for(let j=0;j<5;j++){
      const f=.35+.131*j,side=j%2===0?1:-1
      const b=a+side*(1.08+.29*cos(j)),[xx,yy,zz]=t(f)
      const bx=xx+.148*cos(b),bz=zz+.148*sin(b),by=yy+.162+.092*cos(j)
      rod(g,0x655135,[xx,yy,zz],[bx,by,bz],.0038,5)
      if(j<3){
        const l=surface(g,petal,j===1?olivine:shoot)
        l.position.set(xx+.062*cos(b),yy+.078,zz+.062*sin(b))
        l.scale.set(.019,.083,.01)
        l.rotation.order='YXZ';l.rotation.y=pi/2-b;l.rotation.x=.91
      }
      bud(bx,by,bz,i+j)
    }
    bud(...t(1),i)
  }
}

const porcelain=new THREE.MeshStandardMaterial({color:0xfff7df}), bract=new THREE.MeshStandardMaterial({color:0xf1c67a})
const shoot=new THREE.MeshStandardMaterial({color:0x697038}),olivine=new THREE.MeshStandardMaterial({color:0x48511c})

let bloomMap
function glow(p,lights,x,y,z,size){
  if(!bloomMap) bloomMap=texture(96,g=>{
    const c=g.createRadialGradient(48,48,0,48,48,48)
    c.addColorStop(0,'rgba(255,234,152,.96)')
    c.addColorStop(.24,'rgba(255,181,76,.64)')
    c.addColorStop(.59,'rgba(255,136,43,.16)')
    c.addColorStop(1,'rgba(255,111,19,0)')
    g.fillStyle=c;g.fillRect(0,0,96,96)
  })
  const mat=new THREE.SpriteMaterial({map:bloomMap,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.31})
  const halo=new THREE.Sprite(mat)
  halo.userData.dynamic=true
  halo.scale.setScalar(size)
  halo.position.set(x-size*.025,y+size*.115,z+size*.083)
  p.add(halo);lights.push(mat)
}

function lightPool(p,lights,x,y,z,w,d,brightness){
  const mat=new THREE.MeshBasicMaterial({map:bloomMap,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.074})
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat)
  m.rotation.x=-pi/2
  m.position.set(x,y,z)
  m.userData.dynamic=true
  mat.userData.gain=brightness
  p.add(m);lights.push(mat)
}

function lamp(p,x,y,z,lights,standing=false){
  const h=standing?1.42:.397,r=standing?.32:.135
  cyl(p,brass,x,y+.019,z,r*.69,r*.735,.038,26)
  cyl(p,brass,x,y+h*.46,z,.015,.015,h*.9)
  if(standing){
    const rib=[]
    const paper=new THREE.MeshStandardMaterial({color:0xffdec0,emissive:0xffbd82,emissiveIntensity:.71,map:linenMap,roughness:.82})
    for(let i=0;i<=42;i++){
      const t=i*pi/42
      rib.push([r*sin(t)*(i%2===0?.976:1),-.934*r*cos(t)])
    }
    turned(p,paper,x,y+h,z,rib,32)
    for(let i=0;i<8;i++){
      const a=i*pi*.25
      const pts=[]
      for(let j=1;j<12;j++) {
        const t=j*pi/12
        pts.push([x+r*sin(t)*cos(a),y+h-.934*r*cos(t),z+r*sin(t)*sin(a)])
      }
      curve(p,bamboo,.0028,pts)
    }
    cyl(p,brass,x,y+h+.304,z,.045,.046,.022)
    for(let j=0;j<3;j++)rod(p,brass,[x+.022*(j-1),y+.031,z],[x+.018*(j-1),y+h-.275,z],.005,6)
  }else{
    turned(p,bamboo,x,y,z,[[.091,.03],[.083,.066],[.044,.099],[.041,.182],[.033,.197],[.016,.22]],20)
    const shade=surface(p,new THREE.CylinderGeometry(r*.792,r,.197,44,1,true),lampShade)
    const v=shade.geometry.attributes.position
    for(let idx=0;idx<v.count;idx++){
      if((idx%45)%2===0)continue
      v.setX(idx,v.getX(idx)*.94);v.setZ(idx,v.getZ(idx)*.94)
    }
    shade.geometry.computeVertexNormals()
    shade.position.set(x,y+h,z)
    for(const dy of [-.1,.1]){
      const ring=surface(p,new THREE.TorusGeometry(dy>0?r*.777:r*.994,.004,5,22),bamboo)
      ring.position.set(x,y+h+dy,z);ring.rotation.x=pi/2
    }
    cyl(p,'light',x,y+h+.064,z,.106,.109,.002,24)
    cyl(p,brass,x,y+h+.077,z,.016,.021,.017,12)
  }
  glow(p,lights,x,y+h,z,r*7.1)
  if(standing)lightPool(p,lights,x,.032,z+.273,3.772,2.894,.57)
  else{
    lightPool(p,lights,x,y+.005,z,.601,.516,.67)
    lightPool(p,lights,x,.031,z+.076,2.649,2.503,.57)
  }
}

const bamboo=new THREE.MeshStandardMaterial({color:0xa37346,roughness:.34,metalness:.15})
const lampShade=new THREE.MeshStandardMaterial({color:0xffdeb1,map:linenMap,emissive:0xffbf78,emissiveIntensity:.714,roughness:.83,side:THREE.DoubleSide})

function cabinet(p,x,z,w,h,d,yaw=0,cols=2,rows=2){
  const g=group(p,x,0,z,yaw)
  soft(g,0,.011,0,w+.48,d+.53,.53)
  feet(g,w-.14,d-.12,.13,walnut,.065)
  box(g,walnut,0,h*.5+.045,0,w,h-.09,d,.012)
  box(g,maple,0,h-.024,0,w+.018,.05,d+.029,.008)
  const cw=(w-.031)/cols,rh=(h-.16)/rows
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    const px=(i-(cols-1)*.5)*cw,py=.102+(j+.5)*rh
    box(g,maple,px,py,d*.5,cw-.012,rh-.011,.031,.004)
    box(g,brass,px,py+.018,d*.5+.029,cw*.28,.016,.03,.007)
  }
  return g
}

function bed(p,x,z,w,d,short){
  const g=group(p,x,0,z,short?pi:0)
  soft(g,0,.046,0,w+1.069,d+1.292,.67)
  feet(g,w-.14,d-.16,.22,walnut,.087)
  box(g,maple,0,.227,0,w+.085,.155,d+.076,.024)
  box(g,walnut,0,.302,0,w+.04,.029,d+.027,.01)
  box(g,maple,0,.554,-d*.5-.04,w+.138,1.016,.113,.033)
  box(g,linen(almond),0,.749,-d*.5+.033,w-.009,.505,.078,.031)
  box(g,linen(cream),0,.413,0,w,.248,d,.103)
  const start=-d*.5+.589, phase=x*1.72
  // The quilt rolls over the mattress edges, its turned-down rim sitting above the sheets.
  const sheets=linen(0xfffdf7)
  const sample=(u,v)=>{
    const s=2*u-1
    const end=Math.max((v-.91)/.09,0)
    const side=Math.max((abs(s)-.874)/.126,0)
    const a=.006*sin(s*8+v*8+phase)+.0053*cos(s*17-v*8)+.005*gathers(v*2-1,s,phase)
    const b=.011*cos(31*s+6*v+phase)*side+.013*sin(32*s+phase)*end+.009*sin(16*s+32*v)*side
    const fold=.011*gathers(s*.87,v*2-1,phase*.678)+.012*gathers(v*2-1,s,phase+.3)
    const crease=.012*gaussian((s+.237-v*.237)*23)+.009*gaussian((s-.4+v*.15)*23)
    return [s*(w*.5+.104)-Math.sign(s)*side*side*.066+.76*b,
      .573+a+b+fold-crease-.216*side*side-.194*end*end*(1-side*side),
      start+v*(d*.5+.099-start)-.052*end*end+.011*sin(7*s+5*v+phase)]
  }
  const softEdge=(u,v)=>.995-.159*pow(abs(2*u-1),10)-.154*pow(abs(2*v-1),9)
  patch(g,sheets,44,33,sample,(u,v)=>softEdge(u,v)-.15*gaussian((v-.177)*57))
  patch(g,sheets,44,9,(u,v)=>{
    const [x,y,z]=sample(u,.18*v)
    return [x,y+.019+.026*sin(v*pi)+.007*sin(u*24+v*4+phase),z-.012+.014*cos(u*6+phase)]
  },softEdge)
  const throwMat=linen(0x92896a)
  function blanket(u,v){
    const [x,y,z]=sample(u,.527+.319*v)
    const ripples=.009*sin(13*v+u*6+phase)+.007*cos(15*u+v*4)+.004*cos(24*v+sin(4*u))
    return [x*1.017,y+.028+ripples,z+.013*sin(u*5+v+phase)]
  }
  if(!short){
    patch(g,throwMat,42,20,blanket,softEdge)
    for(const k of [.059,.097,.903,.941]) patch(g,linen(0xb9ae89),42,1,(u,v)=>{
      const [x,y,z]=blanket(u,k+v*.013)
      return [x,y+.003,z]
    })
    for(const k of [0,1]){
      const points=[]
      for(let i=0;i<=42;i++)points.push(blanket(i/42,k))
      curve(g,throwMat,.0068,points,false,51)
    }
  }
  for(const u of [-1,1]) {
    const pillow=cushion(g,sheets,u*w*.222,.649,-d*.5+.289,w*.494,.261,.56,.27,u*.025)
    pillow.rotation.z=u*.037
  }
  const shift=short?0:Math.sign(x)*.544
  cushion(g,linen(0x8d8765),shift,.718,-d*.5+.422,short?.71:.402,.238,.377,.761,-shift*.29)
  return g
}

function bedroom(p,lights){
  rug(p,-.456,-3.92,5.67,3.80,0xbca484)
  for(const x of [-1.97,1.08]) {
    bed(p,x,-5.1,1.545,2.39,false)
    bed(p,x<0?-1.788:1.575,-2.146,1.46,1.651,true)
  }
  cabinet(p,-.448,-5.987,1.155,.651,.601)
  cabinet(p,-3.19,-5.99,.633,.557,.598,0,1,2)
  cabinet(p,2.29,-5.99,.633,.557,.598,0,1,2)
  lamp(p,-.735,.651,-6.03,lights)
  lamp(p,-3.19,.557,-6.045,lights)
  lamp(p,2.29,.557,-6.045,lights)
  arrangement(p,-.196,.652,-5.94,.8,amber)
  flask(p,-.441,.654,-5.816,bottle,.19)
  const low=cabinet(p,3.021,-3.898,2.74,.773,.553,-pi/2,4,2)
  books(low,.331,.773,.043,.065)
  books(low,.792,.773,.035,-.071,2)
  cup(low,1.146,.777,.049)
  cyl(low,walnut,-.779,.798,0,.2,.21,.049,24)
  flask(low,-.803,.82,-.072,amber,.267)
  flask(low,-.653,.82,.051,bottle,.165)
  cyl(low,milk,-.876,.89,.093,.057,.057,.14)
  plant(p,2.86,0,-5.56,1.82)
}

function sofa(p){
  const olive=linen(0x959069),dark=linen(0x756f50)
  soft(p,5.44,.037,-4.005,2.481,5.447,.63)
  soft(p,6.825,.038,-5.529,5.09,2.313,.63)
  box(p,walnut,5.425,.128,-4.012,1.035,.19,3.855,.035)
  box(p,walnut,7.168,.128,-5.533,2.635,.19,1.018,.035)
  box(p,dark,5.422,.228,-4.076,1.119,.211,4.109,.057)
  box(p,dark,7.221,.228,-5.568,2.644,.211,1.122,.057)
  box(p,dark,4.965,.492,-4.075,.235,.851,4.095,.075)
  box(p,dark,6.849,.49,-6.005,3.411,.85,.241,.075)
  box(p,olive,5.498,.379,-2.151,.981,.579,.25,.058)
  box(p,olive,8.431,.39,-5.457,.243,.568,.932,.055)
  for(let i=0;i<4;i++) {
    const z=-2.717-.904*i
    upholstery(p,olive,5.519,.353,z,.899,.21,.921,pi/2)
    const back=upholstery(p,olive,5.133,.704,z,.877,.253,.649,pi/2,.5*pi-.187-.036*sin(i*3))
    back.rotation.z=.022*cos(i*3)
  }
  for(let i=0;i<3;i++){
    const x=6.383+i*.774
    upholstery(p,olive,x,.354,-5.459,.773,.21,.898)
    const back=upholstery(p,olive,x,.699,-5.812,.76,.238,.637,.023*sin(3*i),1.454-.048*i)
    back.rotation.z=.024*cos(i*2)
  }
  upholstery(p,olive,5.606,.709,-5.813,.784,.216,.59,.024,1.38)
  cushion(p,linen(almond),5.52,.731,-5.348,.592,.291,.669,1.209,.714).rotation.z=-.271
  cushion(p,linen(cream),5.961,.764,-5.498,.489,.256,.536,1.225,.428).rotation.z=.331
  cushion(p,dark,5.437,.689,-4.85,.516,.29,.521,1.181,1.43).rotation.z=.21
  // A ribbed wool throw over the arm of the long sofa.
  function throwFold(u,v){
    const t=Math.min(1,v/.36),end=Math.max(0,v-.519)
    const fold=.5-.5*cos(t*pi)
    const radial=.032*sin(21*u+v*6+sin(4*u))+.016*sin(42*u+v*7)+.015*sin(7*u+8*v)
    const drift=.05*cos(10*v+u*.36)+.085*sin(v*6)+.067*(v-.7)
    const lift=.011*gathers(u*2-1,v*2-1,5)+.016*cos(13*u+17*v)
    const wrap=Math.min(1,end*13)
    return [5.207+u*.611+drift,
      .541+fold*.186-end*1.307+lift+(1-wrap)*radial+.009*cos(31*u),
      -2.593+Math.min(v,.57)*1.016+end*.413+.013*sin(12*u)+radial*wrap]
  }
  const knit=linen(0xe8dacf)
  patch(p,knit,49,28,throwFold,(u,v)=>.88+.09*sin(21*u+v*6)+.096*cos(43*u+v*6))
  for(let j=0;j<=28;j++){
    const pts=[]
    for(let t=0;t<=17;t++){
      const q=throwFold(j/28,t/17)
      pts.push([q[0],q[1]+.003,q[2]+.003])
    }
    curve(p,knit,.0029,pts,false,22)
  }
  for(let i=1;i<64;i++){
    const [x,y,z]=throwFold(i/64,1)
    rod(p,almond,[x,y,z],[x+.016*cos(2*i)-.025,.04+.009*sin(i),z+.052],.0037,5)
  }
}

function lounge(p,lights){
  rug(p,7.46,-3.951,5.91,4.469,0xccb897)
  sofa(p)
  const table=group(p,7.735,0,-3.736)
  soft(table,0,.045,0,2.394,2.157,.49)
  feet(table,1.566,1.295,.368,walnut,.087)
  box(table,walnut,0,.311,0,1.626,.138,1.312,.011)
  for(let i=0;i<4;i++)oiledPlank(table,0,.397,(i-1.5)*.356,1.75,.108,.355,1-i*.215,-.051+.077*i)
  books(table,-.46,.452,.266,-.055)
  book(table,-.46,.452,-.295,.316,.36,'paper',-.11,1)
  arrangement(table,.376,.45,-.279,.93,amber)
  flask(table,-.04,.452,-.186,bottle,.291)
  box(table,walnut,.249,.473,.322,.591,.043,.365,.015)
  box(table,maple,.249,.496,.322,.525,.006,.309,.002)
  cup(table,.154,.501,.311);cup(table,.376,.501,.336)

  const chair=group(p,10.052,0,-2.06,-2.39)
  const wool=linen(0x969064)
  soft(chair,0,.039,0,1.331,1.403,.55)
  feet(chair,.738,.606,.273,walnut,.065)
  upholstery(chair,wool,0,.306,0,.995,.304,.912)
  upholstery(chair,wool,0,.74,-.378,.992,.232,.839,0,1.349)
  for(const s of [-1,1])box(chair,wool,.445*s,.561,0,.139,.429,.887,.062)
  cushion(chair,linen(0x74704f),0,.66,-.108,.68,.235,.46,1.035,.194)
  const rest=group(p,9.68,0,-2.95,-2.39)
  feet(rest,.508,.351,.242,walnut,.053)
  upholstery(rest,wool,0,.286,0,.743,.23,.544)
  cyl(p,maple,9.476,.499,-1.538,.294,.29,.054,26)
  cyl(p,walnut,9.476,.232,-1.538,.061,.145,.465)
  cup(p,9.457,.531,-1.573)

  // Low AV cabinet with a recessed black glass display and stereo system.
  const media=cabinet(p,11.066,-3.922,3.762,.497,.635,-pi/2,6,1)
  const display=group(media,0,.732,-.139)
  display.rotation.x=-.097
  box(display,iron,0,.657,0,2.607,1.464,.078,.016)
  const screen=new THREE.MeshStandardMaterial({color:0x696973,map:television(),envMap:reflections,envMapIntensity:.056,roughness:.135,metalness:.43})
  box(display,screen,0,.662,.043,2.561,1.419,.012,.004)
  box(display,steel,0,-.059,.041,.068,.007,.006)
  box(display,'light',1.201,-.061,.041,.013,.007,.006)
  for(const s of [-1,1]){
    rod(media,iron,[s*.764,.727,-.145],[s*.898,.505,-.016],.016)
    rod(media,iron,[s*.764,.727,-.145],[s*.898,.505,-.264],.016)
    box(media,walnut,s*1.452,.698,.073,.211,.412,.234,.011)
    box(media,iron,s*1.452,.698,.193,.207,.406,.013,.006)
    for(const k of [0,1]){
      const y=.615+.183*k,r=k?.039:.081
      cyl(media,steel,s*1.452,y,.202,r,r,.014,24).rotation.x=pi/2
      cyl(media,smoked,s*1.452,y,.212,r*.926,r,.018,24).rotation.x=pi/2
      oval(media,iron,s*1.452,y,.222,r*.486,r*.486,.012)
    }
  }
  box(media,iron,0,.557,.198,1.424,.119,.152,.024)
  box(media,smoked,0,.558,.27,1.388,.093,.019,.007)
  books(media,-1.682,.499,.039,.055)
  plant(p,10.505,0,-5.997,2.169)
  plant(p,11.049,0,-1.66,1.12)
  lamp(p,9.32,0,-5.94,lights,true)
  const consoleUnit=cabinet(p,3.991,-4.194,3.738,.705,.523,pi/2,6,2)
  books(consoleUnit,.883,.711,0,-.19,2)
  books(consoleUnit,-.496,.711,0,.107,1)
  flask(consoleUnit,.478,.71,.091,bottle,.306)
  plant(consoleUnit,1.516,.707,-.047,.76)
  plant(consoleUnit,-1.507,.707,.029,.923)
}

// A quiet mountain landscape under the glazing, kept dark like the reference TV.
function television(){
  return texture(512,(g,w)=>{
    let state=273
    const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
    const grad=g.createLinearGradient(0,0,0,w)
    grad.addColorStop(0,'#263b4a');grad.addColorStop(.6,'#968f73');grad.addColorStop(1,'#242c34')
    g.fillStyle=grad;g.fillRect(0,0,w,w)
    g.fillStyle='#c4be9f';g.beginPath();g.ellipse(321,181,18,31,0,0,pi*2);g.fill()
    for(let k=0;k<7;k++){
      g.fillStyle=['#787365','#666965','#4e5652','#364247','#263337','#19262b','#11191d'][k]
      g.beginPath();g.moveTo(0,w)
      for(let j=0;j<=w;j++){
        const v=233+39*k+49*sin(j*.014+k*1.2)+12*cos(j*.074+k*3)+4*sin(j*.152)+rand()*7
        g.lineTo(j,v)
        if(k>2&&rand()>.68){
          const size=5+rand()*(5*k)
          g.lineTo(j+1,v-size);g.lineTo(j+size*.097,v)
        }
      }
      g.lineTo(w,w);g.fill()
    }
    g.fillStyle='rgba(238,229,195,.056)'
    g.transform(1,.096,.07,1,-26,-41)
    for(let i=0;i<3;i++)g.fillRect(342+68*i,38,64,298)
  })
}

function diningChair(p,x,z,a){
  const g=group(p,x,0,z,a)
  soft(g,0,.035,0,.867,.852,.403)
  const wood=maple
  for(const i of [-1,1])for(const j of [-1,1]){
    rod(g,wood,[i*.237,.016,j*.226],[i*.202,.422,j*.195],.022)
    if(j<0) rod(g,wood,[i*.202,.422,j*.195],[i*.223,.832,j*.208],.02)
  }
  cyl(g,wood,0,.374,0,.292,.28,.068,24)
  cyl(g,linen(0xaba786),0,.427,0,.277,.282,.07,24)
  const rail=new THREE.CylinderGeometry(.319,.311,.216,19,1,true,pi-.886,1.772)
  const back=surface(g,rail,bentwood)
  back.position.y=.755
  for(const y of [.651,.862]){
    const pts=[]
    for(let i=-4;i<=4;i++) pts.push([.318*Math.sin(i*.221),y,-.318*Math.cos(i*.221)])
    curve(g,bark,.011,pts)
  }
}

const bentwood=new THREE.MeshStandardMaterial({color:0xe6daca,map:oakMap,side:THREE.DoubleSide,roughness:.533})

function diningRoom(p){
  rug(p,-5.949,4.221,2.515,3.925,0xbba484)
  const table=group(p,-5.96,0,4.22)
  soft(table,0,.032,0,1.844,3.635,.45)
  feet(table,.895,2.326,.769,walnut,.084)
  box(table,walnut,0,.678,0,.952,.111,2.324,.012)
  for(let i=-1;i<=1;i++) oiledPlank(table,i*.357,.774,0,.355,.086,2.52,(i+1)*.312,i*.094+.07)
  arrangement(table,.023,.816,-.207,.89,amber)
  book(table,.167,.82,.491,.312,.409,'paper',.164,2)
  cup(table,-.205,.819,.612)
  cup(table,.214,.819,-.956)
  for(const side of [-1,1]) {
    for(const j of [-1,1]) diningChair(table,.822*side,.535*j,-side*pi*.5+.019*side*j)
    diningChair(table,0,side*1.54,side<0?0:pi)
  }
}

function coffee(p,x,z){
  const m=group(p,x,.912,z)
  box(m,iron,0,.037,0,.737,.072,.491,.02)
  box(m,steel,0,.077,0,.689,.014,.44)
  for(let i=-5;i<=5;i++) box(m,iron,.052*i,.087,.105,.011,.003,.19)
  box(m,steel,0,.242,-.15,.687,.379,.182,.035)
  for(const side of [-1,1]){
    const dx=.173*side
    cyl(m,iron,dx,.301,.041,.063,.061,.082,16)
    rod(m,iron,[dx,.297,.029],[dx+.064,.296,.245],.018)
    cyl(m,milk,dx,.132,.047,.052,.041,.094)
    cyl(m,walnut,dx,.183,.047,.044,.044,.005)
    cyl(m,brass,dx,.401,.181,.041,.041,.023).rotation.x=pi/2
    box(m,iron,side*.329,.238,-.061,.04,.312,.299,.019)
  }
  box(m,steel,0,.419,-.026,.729,.129,.415,.019)
  box(m,iron,0,.425,.188,.143,.069,.01)
  box(m,'light',0,.427,.198,.088,.027,.005)
  box(m,smoked,0,.489,-.033,.65,.021,.377,.01)
  for(let i=0;i<=10;i++)box(m,chrome,0,.502,-.163+i*.029,.592,.007,.006)
  for(let i=0;i<3;i++){
    cyl(m,milk,i*.139-.142,.556,-.091,.045,.056,.093)
    curve(m,milk,.006,[[i*.139-.142,.582,-.052],[i*.139-.142,.572,.009],[i*.139-.142,.523,-.045]],false,7)
  }
  for(const sign of [-1,1]){
    curve(m,chrome,.008,[[sign*.313,.487,-.173],[sign*.313,.593,-.173],[sign*.313,.592,.123],[sign*.313,.487,.123]])
    rod(m,chrome,[sign*.297,.377,.106],[sign*.331,.138,.159],.014)
    for(let k=0;k<3;k++) box(m,chrome,sign*(.184+.04*k),.427,.19,.029,.027,.013,.004)
  }
  rod(m,chrome,[-.325,.57,-.183],[.325,.57,-.183],.009)
  cyl(m,iron,.525,.116,-.064,.113,.119,.223,20)
  cyl(m,steel,.525,.269,-.064,.074,.089,.087,20)
  cyl(m,smoked,.525,.378,-.064,.122,.084,.133,20)
  cyl(m,chrome,.525,.311,-.064,.09,.087,.021,20)
  cyl(m,iron,.525,.453,-.064,.127,.131,.018,20)
}

function kitchenBase(p,x,z,len,yaw,n){
  const g=group(p,x,0,z,yaw)
  soft(g,0,.011,0,len+.711,1.211,.52)
  box(g,walnut,0,.345,0,len,.605,.652)
  box(g,walnut,0,.721,.307,len,.247,.022)
  if(yaw===0)box(g,'stone',0,.875,0,len+.016,.074,.757,.016)
  else sinkSlab(g,len+.016,.757,.912,[-1.046,-.587],.084,.413,.475,.074)
  box(g,'stone',0,1.027,-.341,len,.269,.049,.005)
  const w=len/n
  for(let i=0;i<n;i++){
    const dx=w*(i-(n-1)*.5)
    box(g,maple,dx,.363,.339,w-.011,.515,.036,.005)
    box(g,maple,dx,.726,.339,w-.011,.194,.036,.005)
    box(g,brass,dx,.744,.373,w*.31,.019,.039,.006)
    box(g,brass,dx+(i%2===0?1:-1)*w*.337,.518,.373,.024,.16,.039,.006)
  }
  return g
}

function spiceRack(p,x,z,w){
  const g=group(p,x,.916,z)
  for(const dx of [-.47,.47]) box(g,iron,w*dx,.268,0,.023,.536,.026)
  box(g,maple,0,.459,.02,w,.049,.218,.009)
  box(g,'light',0,.427,.087,w*.878,.021,.035,.003)
  const n=Math.floor(w/.217)
  for(let i=0;i<n;i++){
    const u=w*(i-(n-1)*.5)/n,h=.154+.052*Math.cos(2*i)
    cyl(g,[bottle,amber,milk][i%3],u,.487+h/2,.026,.069,.069,h,16)
    cyl(g,'paper',u,.488+h*.45,.026,.0701,.0701,h*.271,16)
    cyl(g,walnut,u,.497+h,.026,.074,.074,.026,16)
  }
}

// A through-cut stone counter with independent metal bowl, rolled rim and strainer.
function sinkSlab(p,width,depth,height,locations,z,w,d,h){
  const slab = new THREE.Shape()
  const x1=-width*.5,x2=width*.5,z1=-depth*.5,z2=depth*.5
  slab.moveTo(x1,z1);slab.lineTo(x1,z2);slab.lineTo(x2,z2);slab.lineTo(x2,z1);slab.closePath()
  for(const x of locations){
    const hole=new THREE.Path()
    const a=x-w*.5,b=x+w*.5,c=-z-d*.5,e=-z+d*.5
    hole.moveTo(a,c);hole.lineTo(b,c);hole.lineTo(b,e);hole.lineTo(a,e);hole.closePath()
    slab.holes.push(hole)
    const g=group(p,x,height,z)
    for(const sign of [-1,1]){
      box(g,steel,sign*w*.5,-.081,0,.022,.185,d,.009)
      box(g,steel,0,-.081,sign*d*.5,w,.185,.022,.009)
      box(g,chrome,sign*w*.5,.009,0,.029,.012,d+.025,.005)
      box(g,chrome,0,.009,sign*d*.5,w,.012,.028,.005)
    }
    box(g,steel,0,-.173,0,w,.022,d,.009)
    soft(g,0,-.157,0,w*.96,d,.26)
    cyl(g,chrome,0,-.16,.014,.059,.059,.011)
    cyl(g,smoked,0,-.152,.014,.048,.048,.006)
    cyl(g,steel,0,-.149,.014,.026,.026,.008)
    for(let i=0;i<6;i++)box(g,steel,0,-.148,.014,.086,.002,.004).rotation.y=i*pi/6
  }
  const top=new THREE.ExtrudeGeometry(slab,{depth:h-.01,bevelThickness:.005,bevelSize:.006,bevelSegments:2})
  const uv=top.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*.512+.5,uv.getY(i)*.512+.5)
  const counter=surface(p,top,mats.stone)
  counter.rotation.x=-pi/2;counter.position.y=height-h+.005
}

function sideSink(p,x,z){
  const g=group(p,x,.914,z,pi/2)
  curve(g,chrome,.021,[[0,.003,-.26],[0,.322,-.26],[.085,.417,-.218],[.173,.412,-.106],[.197,.333,-.044],[.197,.252,-.044]],false,22)
  cyl(g,chrome,0,.039,-.26,.039,.049,.078)
  cyl(g,chrome,.197,.265,-.044,.031,.032,.082)
  for(const s of [-1,1]){
    cyl(g,chrome,.155*s,.055,-.261,.031,.039,.11)
    box(g,chrome,.19*s,.116,-.251,.132,.023,.033,.005)
  }
  box(g,steel,.812,.007,.054,.576,.032,.536,.016)
  for(let i=0;i<10;i++)box(g,chrome,.581+i*.049,.026,.085,.013,.006,.411,.002)
  flask(g,-.615,.003,-.235,amber,.207)
  cyl(g,brass,-.615,.232,-.235,.013,.013,.052,9)
  box(g,brass,-.598,.261,-.232,.068,.013,.017)
}

function fridge(p,x,z){
  const g=group(p,x,0,z,pi/2)
  soft(g,0,.009,0,1.935,1.461,.63)
  box(g,smoked,0,.987,0,1.136,1.965,.824,.023)
  box(g,steel,0,1.011,-.019,1.148,1.923,.789,.028)
  for(const side of [-1,1]){
    box(g,steel,side*.291,1.263,.409,.568,1.395,.119,.028)
    box(g,steel,side*.054,1.169,.497,.031,.717,.034,.011)
  }
  box(g,iron,-.317,1.219,.476,.312,.438,.023,.01)
  box(g,smoked,-.317,1.158,.496,.256,.291,.023,.01)
  box(g,'light',-.317,1.388,.501,.146,.035,.013)
  box(g,steel,0,.299,.409,1.143,.498,.119,.018)
  box(g,steel,0,.457,.497,.796,.031,.034,.011)
}

function island(p){
  const g=group(p,-8.92,0,4.096)
  soft(g,0,.009,0,1.943,3.623,.48)
  box(g,walnut,0,.363,0,1.115,.671,2.365,.012)
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const dz=(i-1.5)*.591
      box(g,maple,side*.559,.468,dz,.036,.777,.582,.008)
      box(g,brass,side*.591,.746,dz,.041,.028,.19,.008)
    }
    box(g,maple,0,.468,side*1.183,1.119,.778,.042,.009)
  }
  sinkSlab(g,1.279,2.544,.934,[-.014],-.249,.401,.667,.089)
  curve(g,chrome,.023,[[-.016,.931,-.708],[-.016,1.311,-.708],[-.016,1.389,-.582],[-.016,1.311,-.432],[-.016,1.231,-.432]],false,20)
  cyl(g,brass,-.016,1.256,-.428,.038,.038,.071,12)
  cyl(g,brass,.128,1.012,-.71,.032,.047,.158,12)
  box(g,brass,.128,1.084,-.666,.028,.026,.11)
  for(let i=0;i<7;i++)box(g,steel,.36,.94,-.503+i*.083,.179,.009,.016,.004)
  // Low oak step, pastry board and dough at the prep station.
  soft(g,-1.02,.014,.334,1.07,1.22,.63)
  box(g,walnut,-1.02,.082,.334,.596,.154,.728,.015)
  box(g,maple,-1.02,.178,.334,.666,.05,.774,.014)
  box(g,maple,-.408,.949,.334,.393,.029,.507,.017)
  oval(g,0xf5ca85,-.402,.966,.334,.151,.019,.121)
  // Fruit bowl, chopping board, two breakfast stools.
  soft(g,.157,.938,.453,.661,.625,.44)
  turned(g,smoked,.157,.934,.453,[[.109,.003],[.159,.018],[.209,.072],[.242,.143],[.232,.143],[.208,.102],[.157,.051],[.082,.037],[0,.037]],24)
  for(let i=0;i<10;i++){
    const a=2.4*i,rad=i<7?.14:.066
    const x=.157+rad*Math.cos(a),z=.453+rad*Math.sin(a)
    const y=i<7?1.063:1.152
    oval(g,[0xf5c32d,0xc3c432,0xe2a423][i%3],x,y,z,.074,.066,.058).rotation.y=a
    rod(g,0x674620,[x,y+.06,z],[x+.013,y+.08,z+.005],.005,5)
    if(i%2)oval(g,0x536333,x+.024,y+.071,z+.009,.032,.005,.015).rotation.y=a
  }
  box(g,maple,-.211,.956,.882,.531,.046,.369,.027).rotation.y=-.11
  cup(g,-.179,.983,.94)
  flask(g,-.274,.981,.807,amber,.187)
  for(const dx of [-.274,.274]){
    const stool=group(g,dx,0,1.477)
    soft(stool,0,.011,0,.761,.743)
    for(const i of [-1,1])for(const j of [-1,1])
      rod(stool,maple,[i*.173,.011,j*.168],[i*.132,.584,j*.129],.018)
    box(stool,brass,0,.212,.157,.321,.019,.019)
    cyl(stool,maple,0,.579,0,.224,.214,.071,22)
    cyl(stool,linen(sage),0,.636,0,.216,.225,.061,22)
  }
}

function kitchen(p,lights){
  kitchenBase(p,-9.524,1.568,2.651,0,4)
  kitchenBase(p,-11.172,3.08,3.794,pi/2,6)
  coffee(p,-8.994,1.592)
  spiceRack(p,-10.256,1.414,1.064)
  spiceRack(group(p,-11.266,0,2.682,pi/2),0,0,1.363)
  lightPool(p,lights,-10.256,.919,1.593,1.963,.759,.76)
  lightPool(p,lights,-11.157,.919,2.682,.726,1.938,.76)
  flask(p,-10.576,.914,1.625,bottle,.283)
  flask(p,-10.356,.914,1.642,amber,.315)
  flask(p,-10.198,.914,1.608,bottle,.23)
  flask(p,-11.055,.914,2.308,amber,.286)
  flask(p,-11.054,.914,2.502,bottle,.347)
  cup(p,-10.979,.941,3.112)
  plant(p,-11.108,.912,1.522,.958)
  sideSink(p,-11.172,3.897)
  fridge(p,-11.129,5.628)
  island(p)
  diningRoom(p)
  plant(p,-7.964,0,1.608,1.40)
}

export function createRest(parent){
  const lights=[]
  bedroom(parent,lights)
  lounge(parent,lights)
  kitchen(parent,lights)
  return {update(_time,night=0){
    for(const m of lights)m.opacity=m.userData.gain ? .038+night*m.userData.gain : .23+night*.57
  }}
}
