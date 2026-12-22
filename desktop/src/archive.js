import * as THREE from 'three'
import {box, cyl, oval, group, rod, plant, soft, rug, glow, mats, mesh} from './kit.js'

const pi = Math.PI
const oak = 'wood', walnut = 'darkwood', brass = 'brass', iron = 'black', paper = 'paper'
const moss = 0x595e42, clay = 0x844737, dullBlue = 0x304449

function painted(w,h,draw) {
  const c = document.createElement('canvas')
  c.width=w; c.height=h
  draw(c.getContext('2d'),w,h)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return new THREE.MeshStandardMaterial({map,roughness:.84})
}

// All stacks share a single sheet of cloth bindings. Each book still has
// its own thickness, top page edge and setback from the lip of the shelf.
let sharedBindings
function bindings() {
  if(sharedBindings)return sharedBindings
  sharedBindings=painted(1024,1024,(c,w,h)=>{
    const tones=['#754033','#c5985f','#677657','#424650','#9f4832','#537e82','#e1cea0','#493333',
                 '#bc8844','#754631','#344c63','#ddb56a','#946554','#6b6a48','#eee4d6','#a07742']
    const titles=['FOLIO','OPERA','VOL. III','ATLAS','INDEX','ANNUAL','ESSAYS','HISTORY']
    const subjects=['Urban Ecology','The Craftsman','Kinship','Metropolis','Tectonics','On Architecture','Spaces','Praxis']
    const line=(y,t,a=6)=>c.fillRect(a,y,64-2*a,t)
    c.fillStyle='#e7cfab'; c.fillRect(0,0,w,h)
    for(let x=0;x<w;x+=3){ c.fillStyle='#5a403b30'; c.fillRect(x,768,1,256) }
    for(let k=0;k<48;k++){
      c.save(); c.translate(k%16*64,Math.floor(k/16)*256)
      c.fillStyle=tones[k%16]; c.fillRect(0,0,64,256)
      const dark=[6,11,14].includes(k%16)
      const gold=dark?'#553022':'#ffdfa4'
      c.textAlign='center'
      if(k%3===0 || k>38){
        c.fillStyle=gold
        c.save(); c.translate(31,105); c.rotate(-pi/2)
        c.font=k>38?'bold 20px Arial':'bold 21px Georgia'
        c.fillText(subjects[k%8],0,4,155)
        c.restore()
        line(18,2); line(184,2)
        c.font='bold 12px Georgia';c.fillText('IX',32,210)
      }else{
        if(k%4!==1) { c.fillStyle='#34261e9d';c.fillRect(3,44,58,54) }
        c.fillStyle=gold
        c.font='bold 10px Georgia';c.fillText(titles[k%8],32,65,52)
        c.font='italic 12px Georgia';c.fillText(String(1912+k),32,85)
        for(const y of (k<16?[14,21,45,95,217,235]:[36,112,230]))line(y,2)
        c.beginPath();c.moveTo(32,128);c.lineTo(39,143);c.lineTo(32,158);c.lineTo(25,143);c.fill()
      }
      if(k>=16 && k<39) {
        c.fillStyle='#eee5cf';c.fillRect(7,184,50,38);c.fillStyle='#534837'
        c.font='bold 11px Arial';c.fillText('A '+(140+k),32,199)
        for(let r=0;r<12;r++)c.fillRect(12+r*3.3,203,1+(k*r%3)/2,11)
      }
      const shade=c.createLinearGradient(0,0,0,256)
      for(const [pos,col] of [[0,'#140c0975'],[.1,'#140c090e'],[.95,'#34130506'],[1,'#2410078a']])shade.addColorStop(pos,col)
      c.fillStyle=shade;c.fillRect(0,0,64,256)
      const g=c.createLinearGradient(0,0,64,0)
      for(const [pos,col] of [[0,'#120904b0'],[.067,'#2d110768'],[.16,'#fff0c031'],[.4,'#fffaec0b'],[.79,'#36231c10'],[.93,'#13090065'],[1,'#160804c0']])g.addColorStop(pos,col)
      c.fillStyle=g;c.fillRect(0,0,64,256)
      c.restore()
    }
    const surface=c.getImageData(0,0,w,h)
    let seed=6244
    for(let j=0;j<surface.data.length;j+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      const amount=(seed>>>28)-7
      for(let channel=0;channel<3;channel++)surface.data[j+channel]+=amount
    }
    c.putImageData(surface,0,0)
  })
  return sharedBindings
}

export function bindVolumes(parent,rand) {
  const mat = bindings()
  const cube = new THREE.BoxGeometry(1,1,1).toNonIndexed()
  const {position:p,normal:n,uv} = cube.attributes
  // Build the entire collection as one geometry, including hidden sides for
  // low-angle close-ups and clear separation between consecutive volumes.
  const vertices=[],normals=[],tex=[]
  function row(x,y,z,yaw,width,height,depth){
    let offset=-width/2+.006
    const cs=Math.cos(yaw),sn=Math.sin(yaw)
    let edition=0, count=0, nominal=.28
    const hasGap=rand()>.64, gap=hasGap?.067:0
    while(offset<width/2-.026-gap){
      if(!count){ edition=Math.floor(rand()*48); count=1+Math.floor(rand()*3); nominal=height*(.68+rand()*.28) }
      const w = Math.min(.028+rand()*.036,width/2-offset-.002-gap)
      const h = nominal*(.96+rand()*.055)
      const d = depth*(.8+rand()*.18)
      const behind = (depth-d)/2+rand()*.019
      const last=offset+w>=width/2-.032-gap
      const angle=last&&hasGap?.185:0,sa=Math.sin(angle),ca=Math.cos(angle)
      for(let i=0;i<36;i++){
        const px=w*p.getX(i),py=h*(.5+p.getY(i))
        const localX=offset+w*.5+px*ca+py*sa,localZ=p.getZ(i)*d-behind
        const nx=ca*n.getX(i)+sa*n.getY(i),ny=ca*n.getY(i)-sa*n.getX(i)
        vertices.push(x+cs*localX+sn*localZ,y+py*ca+(w*.5-px)*sa,z+cs*localZ-sn*localX)
        normals.push(cs*nx+sn*n.getZ(i),ny,cs*n.getZ(i)-sn*nx)
        const cell=n.getY(i)===1?48:edition
        tex.push((cell%16+.025+uv.getX(i)*.95)/16,1-(Math.floor(cell/16)+.98-uv.getY(i)*.96)/4)
      }
      offset+=w+.003
      count--
    }
  }
  function done(){
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(tex,2))
    const books = new THREE.Mesh(geo,mat)
    books.castShadow=books.receiveShadow=true
    parent.add(books);cube.dispose()
  }
  return {row,done}
}

// Shift the grain among neighboring boards without duplicating the bitmap.
export function board(object,n,depthScale=.42){
  object.geometry=object.geometry.clone()
  const uv=object.geometry.attributes.uv
  for(let i=0;i<uv.count;i++){
    uv.setXY(i,uv.getX(i)*.94+n%2,(n*.237)%(.99-depthScale)+uv.getY(i)*depthScale)
  }
  return object
}

function stacks(p,rand){
  const {row,done}=bindVolumes(p,rand)
  // Long built-in run at the rear, with rail and rolling library ladder.
  const x0=-9.98,z0=-6.42,w=.77
  soft(p,x0+3.5*w,.012,z0+.05,w*7+.28,.78)
  box(p,walnut,x0+3.5*w,1.072,z0-.167,w*7,2.10,.035)
  for(let j=0;j<=7;j++)box(p,walnut,x0+j*w,1.064,z0,.039,2.09,.36)
  for(let i=0;i<=6;i++){
    const y=.092+i*.334
    box(p,i===6?oak:walnut,x0+3.5*w,y,z0,w*7+.065,i===6?.057:.028,i===6?.425:.362,i===6?.006:0)
    if(i===6)break
    for(let j=0;j<7;j++)row(x0+(j+.5)*w,y+.014,z0+.016,0,w-.04,.302,.294)
  }
  box(p,walnut,x0+3.5*w,.043,z0,w*7,.085,.31)
  rod(p,brass,[-9.94,1.94,-6.145],[-4.64,1.94,-6.145],.016)
  for(let i=0;i<=7;i++)rod(p,brass,[x0+i*w,1.94,-6.27],[x0+i*w,1.94,-6.143],.012)
  const ladder=group(p,-4.995,0,-5.475)
  for(const s of [-1,1]){
    box(ladder,oak,s*.206,1.02,-.343,.046,2.084,.067,.008).rotation.x=-.345
    for(const [y,z] of [[.06,0],[1.957,-.704]]){
      const wheel=cyl(ladder,iron,s*.206,y,z,.05,.05,.055,12)
      wheel.rotation.z=pi/2
      rod(ladder,brass,[s*.17,y,z],[s*.25,y,z],.018)
    }
  }
  for(let i=0;i<7;i++){
    const y=.206+i*.262
    board(box(ladder,oak,0,y,-(y-.065)*.36,.405,.032,.12,.005),i)
    for(const s of [-1,1]){
      rod(ladder,brass,[s*.22,y,-(y-.065)*.36],[s*.236,y,-(y-.065)*.36],.009)
    }
  }
  // Four narrow double-sided stacks. The last 25 cm of each is its own
  // outward-facing bay of books so that bindings are visible from the hall.
  for(let j=0;j<4;j++){
    const x=-9.34+j*1.04,z=-4.407
    const depth=2.11,width=.525,rz=z-.125
    soft(p,x,.013,z,width+.35,depth+.28,.58)
    box(p,walnut,x,.05,z,width-.055,.1,depth-.065)
    box(p,walnut,x,.758,rz,.022,1.38,depth-.25)
    for(const dz of [-1.04,-.125,.8])box(p,walnut,x,.758,z+dz,width,1.38,.03)
    for(const s of [-1,1])box(p,walnut,x+s*.248,.758,z+.93,.029,1.38,.25)
    for(let i=0;i<=4;i++){
      const y=.1+i*.338
      if(i===4)board(box(p,oak,x,y,z,depth+.034,.057,width+.028,.007),j,.33).rotation.y=pi/2
      else box(p,walnut,x,y,z,width,.027,depth)
      if(i===4)break
      for(const s of [-1,1])for(const side of [-1,1])
        row(x+.137*s,y+.014,rz+side*.462,s*pi/2,.874,.304,.232)
      row(x,y+.014,z+.931,0,.465,.304,.217)
    }
  }
  done()
}

function boxFile(p,x,y,z,color) {
  box(p,color,x,y+.117,z,.313,.23,.369,.006)
  box(p,color,x,y+.235,z,.331,.034,.385,.004)
  box(p,brass,x,y+.146,z+.186,.115,.069,.008)
  box(p,paper,x,y+.146,z+.192,.099,.054,.004)
  box(p,walnut,x,y+.08,z+.184,.078,.018,.008)
}

function cabinets(p){
  // Oak card catalogue, recessed label plates, and protruding brass pulls.
  const files=group(p,-11.094,0,-4.697)
  files.scale.x=.676
  const length=1.55
  soft(files,0,.01,0,length+.3,.99)
  box(files,walnut,0,.861,0,length,1.699,.689)
  box(files,oak,0,1.736,0,length+.058,.056,.741,.008)
  box(files,oak,0,.076,0,length+.044,.075,.711)
  const indexCards=painted(512,512,(c,w,h)=>{
    c.fillStyle='#efe3c9';c.fillRect(0,0,w,h)
    c.fillStyle='#563e30';c.textAlign='center';c.font='bold 18px Georgia'
    for(let i=0;i<32;i++){
      const n=i*15+1;c.fillText(n+' – '+(n+14),64+i%4*128,38+Math.floor(i/4)*64)
    }
  })
  for(let y=0;y<9;y++)for(let j=-1;j<=1;j++){
    const x=.496*j, cy=.204+y*.176
    const z=y===6 && j===1?.43:.351
    board(box(files,oak,x,cy,z-.036,.483,.165,.136,.007),y*3+j+1)
    box(files,brass,x,cy+.027,z+.036,.153,.059,.009)
    const inset=new THREE.PlaneGeometry(.129,.04),k=3*(8-y)+j+1
    const tex=inset.attributes.uv
    for(let i=0;i<4;i++)tex.setXY(i,(tex.getX(i)+k%4)/4,1-(Math.floor(k/4)+1-tex.getY(i))/8)
    mesh(files,inset,indexCards,x,cy+.027,z+.042)
    box(files,brass,x,cy-.034,z+.063,.122,.014,.015)
    for(const s of [-1,1])box(files,brass,x+s*.056,cy-.035,z+.046,.013,.018,.049)
  }
  for(const j of [-1,0,1])boxFile(files,j*.39-.067,1.764,-.054,j?moss:0x9d7a59)
  boxFile(files,.311,2.016,-.054,0xaa8662)
  const index=group(p,-11.396,0,-3.648,pi/2)
  index.scale.set(1,.81,.82)
  soft(index,0,.014,0,1.35,.88)
  box(index,walnut,0,.474,0,1.14,.94,.589)
  box(index,oak,0,.963,0,1.17,.046,.626,.008)
  for(let s of [-1,1])for(let i=0;i<5;i++){
    const y=.141+i*.171
    box(index,oak,s*.277,y,.295,.541,.157,.037)
    box(index,brass,s*.277,y,.337,.141,.02,.048)
  }
  stack(index,.274,.987,0)
  boxFile(index,-.24,.987,-.02,moss)
  const flat=group(p,-4.355,0,-4.075,-pi/2)
  soft(flat,0,.01,0,1.96,.86)
  box(flat,walnut,0,.406,0,1.65,.805,.532)
  for(let j=0;j<6;j++){
    const y=.138+j*.118
    box(flat,oak,0,y,.264,1.61,.11,.045)
    for(const s of [-1,1]){
      box(flat,brass,s*.5,y,.30,.165,.02,.038)
    }
  }
  box(flat,oak,0,.832,0,1.706,.055,.575,.011)
  stack(flat,-.497,.862,0)
  // Tilted antique globe on a turned brass and walnut stand.
  const globe=group(flat,.377,.861,0)
  cyl(globe,walnut,0,.027,0,.126,.143,.054,28)
  cyl(globe,brass,0,.098,0,.038,.055,.1)
  const ball=group(globe,0,.391,0)
  ball.rotation.z=-.407
  rod(ball,brass,[0,-.277,0],[0,.271,0],.012)
  const map=painted(512,256,(c,w,h)=>{
    c.fillStyle='#708480';c.fillRect(0,0,w,h)
    c.fillStyle='#d8b37d'
    for(const polygon of [
      [[7,48],[47,28],[96,39],[153,20],[132,79],[101,96],[113,134],[83,105],[65,57]],
      [[115,122],[144,114],[179,137],[122,210],[133,167]],
      [[237,83],[289,77],[325,129],[280,183],[264,133],[226,111]],
      [[232,64],[277,32],[419,21],[495,47],[441,56],[432,99],[388,112],[361,96],[346,122],[319,83],[264,72]],
      [[414,162],[453,145],[479,189],[442,183],[410,187]]
    ]){ c.beginPath();for(const [x,y] of polygon)c.lineTo(x,y);c.closePath();c.fill() }
    c.strokeStyle='#43362d66'
    for(let i=0;i<24;i++){c.beginPath();c.moveTo(i*w/24,0);c.lineTo(i*w/24,h);c.stroke()}
    for(let i=0;i<12;i++){c.beginPath();c.moveTo(0,i*h/12);c.lineTo(w,i*h/12);c.stroke()}
  })
  const sphere=new THREE.Mesh(new THREE.SphereGeometry(.226,32,18),map)
  sphere.castShadow=sphere.receiveShadow=true;ball.add(sphere)
  for(let j=0;j<24;j++){
    const path=i=>[.25*Math.sin(i*pi/24),.25*Math.cos(i*pi/24),0]
    rod(ball,brass,path(j),path(j+1),.008)
  }
}

function stack(p,x,y,z){
  for(let i=0;i<3;i++){
    const g=group(p,x,y+i*.053,z,[.07,-.08,.19][i])
    const c=[clay,moss,dullBlue][i]
    box(g,paper,0,.026,0,.235,.041,.298)
    box(g,c,-.118,.026,0,.015,.05,.313)
    for(const dy of [.003,.048])box(g,c,0,dy,0,.251,.006,.313)
  }
}

function trolley(p){
  const cart=group(p,-4.484,0,-2.428,-.166)
  soft(cart,0,.014,0,.718,1.083)
  for(const x of [-.227,.227])for(const z of [-.364,.364]){
    rod(cart,iron,[x,.056,z],[x,.928,z],.016)
    cyl(cart,iron,x,.051,z,.05,.05,.032,12).rotation.z=pi/2
  }
  for(const z of [-.364,.364])rod(cart,iron,[-.228,.924,z],[.228,.924,z],.016)
  for(let i=0;i<3;i++){
    const y=.14+.33*i
    box(cart,oak,0,y,0,.44,.036,.724)
    for(const s of [-1,1])box(cart,iron,s*.22,y+.023,0,.018,.078,.737)
    stack(cart,-.031,y+.018,.144)
    if(i!==2)boxFile(cart,0,y+.02,-.153,i?moss:0xbc966b)
  }
}

function openBook(p){
  const print=painted(320,448,(c,w,h)=>{
    c.fillStyle='#fff6e4';c.fillRect(0,0,w,h)
    c.fillStyle='#473628';c.textAlign='center'
    c.font='23px Georgia';c.fillText('Field Notes',w/2,55)
    c.font='14px Georgia';c.fillText('· 09 ·',w/2,425)
    c.font='10px Georgia'; c.textAlign='left'
    const words=['texture','plant','and','branches','in','the','north','edge','of','leaf','at','a','solitary','tree','of','garden','over','field','in','out']
    for(let i=0;i<28;i++){
      let left=i%7===0?54:26,j=0
      c.fillStyle='#5d4535'
      while(left<(i%7===6?147:277)){
        const tx=words[(i*7+j*3)%words.length]
        c.fillText(tx,left,82+11*i);left+=c.measureText(tx).width+3;j++
      }
    }
    const grad=c.createLinearGradient(0,0,w,0)
    grad.addColorStop(0,'#67380133');grad.addColorStop(.38,'#fff8e511');grad.addColorStop(1,'#57300338')
    c.fillStyle=grad;c.fillRect(0,0,w,h)
  })
  const drawing=painted(320,448,(c,w,h)=>{
    c.fillStyle='#f9eed6';c.fillRect(0,0,w,h)
    c.strokeStyle='#886e49';c.lineWidth=1;c.strokeRect(18,18,284,412)
    c.strokeStyle='#5c4f36';c.lineWidth=2
    c.beginPath();c.moveTo(87,366);c.quadraticCurveTo(156,224,205,88);c.stroke()
    for(let j=0;j<10;j++){
      const s=j%2===0?1:-1
      c.save();c.translate(104+j*10.6,329-j*24);c.rotate(s*.91+.327)
      const len=94-j*2.75,w=22+(j%3)*4
      c.fillStyle=['#67783e','#979758','#5d673d'][j%3]
      c.beginPath();c.moveTo(0,0)
      c.bezierCurveTo(-w*.55,-17,-w*1.6,-len*.59,0,-len)
      c.bezierCurveTo(w*1.65,-len*.64,w*.5,-19,0,0);c.fill()
      c.strokeStyle='#e4d39f';c.lineWidth=1
      c.beginPath();c.moveTo(0,0);c.lineTo(0,-len*.9)
      for(let i=1;i<=6;i++){c.moveTo(0,-i*len/10);c.lineTo(14,-i*len/10-12);c.moveTo(0,-i*len/10);c.lineTo(-14,-i*len/10-12)}
      c.stroke();c.restore()
    }
    c.fillStyle='#57452f';c.font='italic 17px Georgia';c.textAlign='center';c.fillText('Plate VIII    •    Foliage',160,406)
  })
  for(const sign of [-1,1]){
    const page=group(p,sign*.114,0,0)
    box(page,clay,0,.004,0,.226,.008,.31)
    box(page,paper,0,.022,0,.216,.032,.296)
    const geo=new THREE.PlaneGeometry(.221,.298,12,1)
    const a=geo.attributes.position
    for(let i=0;i<a.count;i++)a.setZ(i,.026*Math.cos(a.getX(i)*pi/.221))
    geo.computeVertexNormals()
    const leaf=new THREE.Mesh(geo,sign>0?print:drawing)
    leaf.receiveShadow=true;leaf.rotation.x=-pi/2;leaf.position.y=.039;page.add(leaf)
  }
  box(p,clay,.011,.042,.118,.013,.003,.15)
}

export function piping(p,points,radius,color,closed=false){
  const spline=new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)),closed)
  const geo=new THREE.TubeGeometry(spline,Math.max(10,points.length*2),radius,5,closed)
  return mesh(p,geo,color)
}

// Continuous upholstered shell, including the turned-over lip and front ends.
// The side wings taper into the lumbar support rather than meeting at a seam.
export function readingChair(p,x,z,yaw,small=false){
  const g=group(p,x,0,z,yaw)
  const width=small?.325:.474, depth=small?.31:.447, t=small?.038:.062
  const hi=small?.856:.966, lo=small?.605:.674
  const radius=width-t, back=depth-t
  const rail=[],base=[],verts=[],uv=[],indices=[]
  const seg=40,cross=24,curve=2.185, bottom=.284
  const shell=mats.fabric
  const welt=small?0x7f7958:0x837658
  for(let i=0;i<=seg;i++){
    const angle=curve*(i/seg*2-1)
    const a=Math.sin(angle),b=Math.cos(angle)
    const top=lo+(hi-lo)*Math.pow((b+.58)/1.58,1.4)
    const lowRadius=radius*.895
    for(let j=0;j<=cross;j++){
      const phi=2*pi*j/cross
      const u=Math.sin(phi),v=Math.cos(phi)
      const n=Math.sign(u)*Math.pow(Math.abs(u),.61)
      const k=.5+.5*Math.sign(v)*Math.pow(Math.abs(v),.51)
      const y=bottom+(top-bottom)*k
      const px=a*(lowRadius+(radius-lowRadius)*k+t*n)
      const pz=-b*(back*(.82+.18*k)+t*n)-.02
      verts.push(px,y,pz);uv.push(i/seg,j/cross)
      if(j===1)rail.push([px,y+.002,pz])
      if(j===10)base.push([px,y,pz])
      if(i!==seg&&j!==cross){
        const q=i*(cross+1)+j
        indices.push(q,q+cross+1,q+1,q+1,q+cross+1,q+cross+2)
      }
    }
  }
  // Return the fabric around both ends of the arms. The five extra rings
  // share the side vertices so their shading follows the bent shell.
  for(const direction of [-1,1]){
    const start=direction<0?0:seg*(cross+1)
    const center=new THREE.Vector3()
    for(let j=0;j<cross;j++)center.add(new THREE.Vector3().fromArray(verts,(start+j)*3))
    center.divideScalar(cross)
    const tangent=new THREE.Vector3(direction*Math.cos(curve),0,Math.sin(curve))
    let old=start
    for(let k=1;k<=5;k++){
      const next=verts.length/3
      for(let j=0;j<=cross;j++){
        const pos=new THREE.Vector3().fromArray(verts,(start+j)*3)
        pos.sub(center).multiplyScalar(Math.cos(k*pi/10)).add(center)
        pos.addScaledVector(tangent,t*Math.sin(k*pi/10))
        verts.push(...pos.toArray())
        uv.push(.5+direction*(.5+k*.008),j/cross)
        const a=old+j,b=next+j
        if(j!==cross){
          if(direction===1)indices.push(a,b,a+1,a+1,b,b+1)
          else indices.push(a,a+1,b,a+1,b+1,b)
        }
      }
      old=next
    }
  }
  const body=new THREE.BufferGeometry()
  body.setAttribute('position',new THREE.Float32BufferAttribute(verts,3))
  body.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  body.setIndex(indices);body.computeVertexNormals()
  mesh(g,body,shell)
  piping(g,rail,.005,welt);piping(g,base,.004,welt)
  soft(g,0,.036,0,width*3.3,depth*3.4,.63)
  for(const s of [-1,1])for(const u of [-1,1]){
    const dx=s*width*.697,dz=u*depth*.66
    rod(g,walnut,[dx,.026,dz],[dx*.79,.33,dz*.79],small?.021:.029)
    rod(g,brass,[dx,.022,dz],[dx*.987,.046,dz*.987],small?.022:.03)
    soft(g,dx,.032,dz,.16,.16,.36)
  }
  const cushion=group(g,0,0,depth*.1)
  // Rings in the cushion soften the corners and give its upper surface a shallow hollow.
  const rings=[[.28,.796],[.295,.94],[.342,.989],[.389,1],[.43,.965],[.457,.88],[.464,.628],[.454,.363],[.442,.001]]
  const v=[],u=[],f=[],edge=[],sides=40
  for(let j=0;j<rings.length;j++)for(let i=0;i<=sides;i++){
    const [y,r]=rings[j],a=2*pi*i/sides
    const sx=Math.sin(a),sz=Math.cos(a)
    const px=width*.87*r*Math.sign(sx)*Math.pow(Math.abs(sx),.77)
    const pz=depth*.88*r*Math.sign(sz)*Math.pow(Math.abs(sz),.77)
    v.push(px,y,pz);u.push(.5+px*1.1,.5+pz*1.1)
    if(j===4&&i!==sides)edge.push([px,y,pz])
    const ix=j*(sides+1)+i
    if(i!==sides&&j!==rings.length-1)f.push(ix,ix+1,ix+sides+1,ix+1,ix+sides+2,ix+sides+1)
  }
  const pillow=new THREE.BufferGeometry()
  pillow.setAttribute('position',new THREE.Float32BufferAttribute(v,3))
  pillow.setAttribute('uv',new THREE.Float32BufferAttribute(u,2))
  pillow.setIndex(f);pillow.computeVertexNormals()
  mesh(cushion,pillow,shell);piping(cushion,edge,.005,welt,true)
  cyl(cushion,walnut,0,.276,0,width*.79,width*.745,.047,30).scale.z*=depth/width
  if(!small){
    box(g,shell,0,.602,-depth*.537,width*1.306,.318,.146,.072).rotation.x=-.251
    for(const s of [-1,1])oval(g,welt,s*.118,.617,-depth*.537+.069,.014,.014,.01)
  }
  return g
}

function readingDesk(p) {
  rug(p,-7.65,-2.183,2.974,1.971,0xad8d69)
  const d=group(p,-7.65,0,-2.52)
  soft(d,0,.036,0,2.34,1.193,.49)
  for(const s of [-1,1]){
    for(const t of [-1,1]){
      box(d,walnut,s*.846,.36,t*.316,.068,.72,.068,.007)
      box(d,brass,s*.846,.041,t*.316,.071,.058,.071)
    }
    box(d,walnut,s*.847,.639,0,.065,.145,.633)
    box(d,oak,s*.557,.658,.341,.452,.095,.046)
    box(d,brass,s*.557,.658,.373,.106,.017,.035)
  }
  box(d,walnut,0,.645,-.319,1.693,.146,.061)
  box(d,walnut,0,.721,0,1.846,.041,.738,.008)
  box(d,oak,0,.747,0,1.929,.042,.789,.011)
  box(d,0x49492e,0,.773,.017,1.068,.008,.643,.004)
  for(const s of [-1,1]){
    box(d,brass,s*.517,.777,.017,.002,.001,.609)
    box(d,brass,0,.777,.017+s*.304,1.034,.001,.002)
  }
  soft(d,.714,.771,-.146,.466,.441,.33)
  soft(d,.041,.78,.092,.604,.398,.26)
  stack(d,.714,.771,-.146)
  openBook(group(d,.03,.778,.094,-.069))
  const note=group(d,-.278,.778,-.125,-.146)
  box(note,paper,0,.005,0,.226,.01,.217)
  rod(note,walnut,[.054,.02,-.075],[.069,.02,.116],.007)
  const lamp=group(d,-.737,.77,-.156)
  cyl(lamp,walnut,0,.012,0,.127,.135,.024,24)
  cyl(lamp,brass,0,.037,0,.062,.122,.032,24)
  rod(lamp,brass,[0,.046,0],[0,.562,0],.019)
  rod(lamp,brass,[-.048,.551,0],[.31,.602,0],.016)
  oval(lamp,brass,0,.552,0,.042,.041,.041)
  glow(lamp,.36,.43,0,.336,.27)
  soft(d,-.737,.77,-.156,.36,.396,.446)
  const shade=group(lamp,.31,.596,0)
  shade.rotation.z=.28
  cyl(shade,brass,0,-.076,0,.043,.147,.119,32)
  cyl(shade,brass,0,-.138,0,.15,.15,.017,32)
  cyl(shade,'light',0,-.149,0,.135,.135,.007,32)
  cyl(shade,brass,0,-.004,0,.038,.047,.042)
  // Handle, dark tea, porcelain rim.
  for(let s of [-1,1]){
    const pts=Array.from({length:18},(_,i)=>{
      const a=i*pi/9;return [.373+s*.047+.042*Math.cos(a),.789,.109+.034*Math.sin(a)]
    })
    piping(d,pts,.0038,brass,true)
    rod(d,walnut,[.373+s*.089,.789,.109],[.36+s*.077,.789,-.017],.004)
  }
  rod(d,brass,[.361,.789,.10],[.385,.789,.10],.0038)
  const cup=group(d,.703,.768,.205)
  soft(cup,0,.004,0,.259,.248,.37)
  cyl(cup,paper,0,.008,0,.098,.078,.016,24)
  cyl(cup,paper,0,.066,0,.057,.044,.1,24)
  cyl(cup,walnut,0,.118,0,.05,.05,.002,24)
  for(let j=0;j<8;j++){
    const pos=i=>[.05+.041*Math.sin(i*pi/8),.066+.034*Math.cos(i*pi/8),0]
    rod(cup,paper,pos(j),pos(j+1),.006)
  }
  readingChair(p,-7.65,-1.78,pi,true)
}

export function createArchive(parent) {
  const archive=group(parent)
  archive.name='Archive'
  let seed=71
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  stacks(archive,rand)
  cabinets(archive)
  trolley(archive)
  readingDesk(archive)
  plant(archive,-10.965,0,-6.001,1.846)
  plant(archive,-11.159,0,-1.624,1.173)
  return archive
}
