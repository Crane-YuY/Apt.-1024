import * as THREE from 'three'
import { box, cyl, oval, group, rod, plant, soft, rug, glow, mats, material, mesh } from './kit.js'
import {bindVolumes, readingChair, piping, board} from './archive.js'

const {PI, sin, cos} = Math
const ink=0x1f252a, iron=0x45423d, black='black', oak='wood', cream=0xe1d7bf
const paper='paper', wood='darkwood', brass='brass', amber='light', white='white'
const palette=[0x643b2e,0x2b393b,0x6d775c,0xa98565,0x465d66,0xc8ab80,0x574338,cream]

function canvasMaterial(w,h,draw,glow=false){
  const el=document.createElement('canvas')
  el.width=w; el.height=h
  const ctx=el.getContext('2d')
  draw(ctx)
  const map = new THREE.CanvasTexture(el)
  map.colorSpace=THREE.SRGBColorSpace
  map.anisotropy=4
  const mat=glow?new THREE.MeshBasicMaterial({map}):new THREE.MeshStandardMaterial({map,roughness:.82})
  return mat
}
function print(p,m,x,y,z,w,h,pitch=0){
  const o=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m)
  o.position.set(x,y,z);o.rotation.x=pitch; o.receiveShadow=true
  p.add(o)
  return o
}
function noise(x) { const n=sin(x*73.56+1.9)*10323.25;return n-Math.floor(n) }

// A mirrored lake at dawn. Layers of mountain ridges use several noise scales
// and warm side lighting so even the tiny monitors retain a sense of depth.
function skyline(c,variant) {
  const color=[
    ['#385579','#7598b3','#f6d7a7','#d9b8a2'],
    ['#2c3b65','#a9b6c8','#f3ba91','#ffae87'],
    ['#476586','#9ebace','#f6e4c2','#f3c98e']
  ][variant]
  const rand=i=>noise(i+716*variant)
  const turbulence=x=>{
    const u=Math.floor(x),v=x-u
    return (1-v)*rand(u)+v*rand(u+1)-.5
  }
  const sky=c.createLinearGradient(0,0,0,197)
  color.forEach((v,i)=>sky.addColorStop(i/3,v))
  c.fillStyle=sky;c.fillRect(0,0,512,300)
  const sx=[339,135,220][variant]
  const sun=c.createRadialGradient(sx,135,1,sx,135,127)
  sun.addColorStop(0,'#ffffeecf');sun.addColorStop(.25,'#ffe8ae65');sun.addColorStop(1,'#fff9d300')
  c.fillStyle=sun;c.fillRect(0,0,512,200)
  c.fillStyle='#fff1cb';c.beginPath();c.arc(sx,119,9,0,2*PI);c.fill()
  for(let i=0;i<62;i++){
    c.fillStyle='rgba(255,242,218,'+(.017+rand(i+8)*.078)+')'
    c.beginPath();c.ellipse(512*rand(i),106*rand(i*7),20+82*rand(23*i),1+rand(i)*2.72,-.06,0,PI*2);c.fill()
  }
  for(let i=0;i<5;i++){
    const base=['#a88e87','#768191','#54667c','#354654','#192d3b'][i]
    const contours=[]
    for(let x=0;x<=512;x++){
      let ridge=0
      for(let scale=80;scale>1;scale*=.49)ridge+=scale*turbulence(x/scale+i*911)
      const y=Math.floor(116+14*i+ridge*.78+18*sin(x/67+i*117)-6)
      contours[x]=Math.min(186,y)
      c.fillStyle=base
      c.fillRect(x,y,1,187-y)
      // Warm scree and patches of snow catch light on the faces toward the sun.
      const slope=contours[Math.max(0,x-3)]-y
      if(i<3){
        let melt=Math.max((130-y)*.6+rand(23*x)*7,0)
        c.fillStyle=slope*(sx-x)>0?'#f2b99995':'#ecdee8a8'
        c.fillRect(x,y,1,melt)
        if(slope<0){c.fillStyle='#172f5024';c.fillRect(x,y+melt,1,188-y-melt)}
      }
      if(i===4) {
        const h=2+14*rand(x)
        c.fillRect(x,y-h,1,h)
      }
    }
    const haze=c.createLinearGradient(0,115,0,187)
    haze.addColorStop(0,'#f6cdac00');haze.addColorStop(1,i<4?'#f6cdac50':'#f6cdac16')
    c.fillStyle=haze;c.fillRect(0,115,512,72)
  }
  for(let y=0;y<113;y++){
    const jitter=rand(y)*9+y*.074
    c.drawImage(c.canvas,0,186-y,512,1,-jitter,187+y,512+2*jitter,1)
    c.fillStyle='rgba(22,55,76,'+(.26+rand(y*4)*.16)+')'
    c.fillRect(0,187+y,512,1)
  }
  for(let i=0;i<400;i++){
    c.fillStyle='rgba(255,216,170,'+(.09+rand(3*i)*.36)+')'
    c.fillRect(sx+(rand(i)-.5)*69,187+110*rand(i*7),2+8*rand(i*13),.7)
  }
  c.fillStyle='#17233185';c.fillRect(0,0,512,13)
  c.font='bold 8px sans-serif'; c.fillStyle='#fcf3e8'; c.fillText('◈    Finder     File     Edit     View     Go     Window',8,9)
  c.fillText('100%      ◉    09:41',427,9)
  c.fillStyle='#d6e8ff67';c.beginPath();c.roundRect(145,270,225,28,7);c.fill()
  for(let i=0;i<11;i++){
    c.fillStyle=['#338cd9','#f2efe2','#549869','#5494bf','#c16747','#b07bbc','#234767','#1d1e26','#bce1ed','#e2b579','#778185'][i]
    c.beginPath();c.roundRect(150+i*20,275,16,16,4);c.fill()
    c.fillStyle='#ffffffcd';c.font='bold 10px sans-serif';c.fillText('⌘◈◉▣✦✿✎▸☁✽✱'[i],153+i*20,286)
  }
}

// Screen content for the paired displays. No access to user code is needed.
export const terminalEvents=new Map()
function drawEditor(c,type,frame,history,mode){
  const busy=frame>=0, line=frame<0?1:frame+3*type
  const cobalt=busy?'#2086b0':'#385772'
  const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)}
  const txt=(str,x,y,col)=>{c.fillStyle=col;c.fillText(str,x,y)}
  const colors=['#e1909b','#84e9bf','#a4c7ff','#ddc6ff','#efe5ba']
  rect(0,0,512,300,busy?'#112439':'#172231')
  rect(0,0,512,16,'#2f3e53')
  rect(0,16,26,271,'#1d2d43')
  rect(26,16,95,271,'#172135')
  for(let i=0;i<5;i++)rect(7,25+i*25,10,10,i?'#7285a4':'#d4e5ff')
  c.font='10px monospace'
  const files=['▼  src','  atlas.js','  events.js','  index.js','▼  shader','  sky.glsl','  water.glsl','  sun.glsl','▼  utils','  time.js','  mesh.js']
  files.forEach((f,i)=>txt(f,31,34+i*15,i===type+1?'#96f7e1':'#96a8c6'))
  rect(121,16,98,19,'#304465');rect(121,16,98,2,'#88d8e9')
  txt(files[type+1],124,29,'#e5e4d9')
  const src=[
    'import { Scene, Vector2 } from "three"',
    'const sky = new Scene()',
    'const focus = new Vector2(0,0)',
    '',
    'function update(elapsed) {',
    '  const tau = 2 * Math.PI',
    '  let t = (elapsed % 24) / 24',
    '  const delta = Math.cos(t * tau) * .25',
    '  if (t < .25) {',
    '    return lerp(night, dawn, t * 4)',
    '  }',
    '  return daylight(delta, t)',
    '}',
    '',
    'function render(time) {',
    '  const sun = update(time)',
    '  sky.add(sun)',
    '  renderer.render(sky, camera)',
    '  requestAnimationFrame(render)',
    '}', '',
    'render(0)'
  ]
  const focus=line%17
  for(let i=0;i<17;i++){
    const n=i+type*2,y=47+i*13
    if(i===focus)rect(123,y-10,349,13,'#224460')
    txt(String(n+1),132,y,'#8194ad')
    let x=158
    const pieces=src[n].match(/"[^"]*"|[\w$]+|\s+|./g)||[]
    pieces.forEach((piece,j)=>{
      const color=['function','import','if','const','return','from','let'].includes(piece)?colors[3]:
        piece[0]==='"'?colors[1]:/^\d/.test(piece)?colors[0]:
        pieces[j+1]==='('?colors[4]:colors[2]
      txt(piece,x,y,color)
      x+=6.02*piece.length
    })
    if(i===focus&&frame%2===0)rect(x-5,y-9,2,11,'#fff')
    rect(464,42+i*3,src[n].length,1.7,colors[i%5])
  }
  if(busy&&mode==='browse'){
    rect(121,16,391,191,'#e6ecee');rect(121,16,391,26,'#8ba2aa')
    rect(138,21,345,16,'#fbf9f1')
    c.font='bold 11px monospace';txt('Search    /    references',152,33,'#31474c')
    for(let k=0;k<4;k++){
      const y=50+k*51-frame*8%51
      const row=(k+Math.floor(frame*8/51))%5
      c.save();c.beginPath();c.rect(122,42,389,166);c.clip()
      c.font='bold 14px sans-serif'
      txt(['Documentation','Examples','Indexes','Related topics','Changelog'][row],144,y+13,'#205877')
      rect(144,y+21,274+20*Math.sin(row),4,'#b2c6ce')
      rect(144,y+30,174+33*Math.cos(row),4,'#b2c6ce')
      rect(443,y+4,48,32,['#d4aa72','#7da99a','#cf8782'][row%3]);c.restore()
    }
  }else if(busy&&(mode==='test'||mode==='trouble')){
    const failed=mode==='trouble',tint=failed?'#f8927e':'#76c9cb'
    rect(121,16,391,191,'#17263c')
    c.font='bold 17px monospace'
    txt(failed?'!   Inspecting logs':'▶   Running checks',147,59,tint)
    rect(148,77,322,8,'#344858')
    const x=148+(frame*23)%320
    rect(failed?148:x,77,failed?322:Math.min(58,470-x),8,tint)
    for(let n=0;n<5;n++){
      rect(148,104+18*n,7,7,n%2?tint:'#688b99')
      rect(162,105+18*n,136+Math.floor(noise(n)*127),5,'#445f7c')
    }
  }
  rect(121,264,391,1,'#4d6680')
  txt(busy?'› build  /  watching changes…':'› ready',129,279,'#83eec9')
  if(busy&&history?.length){
    rect(121,207,391,80,'#101b2c')
    rect(124,207,388,2,'#425e71')
    c.font='bold 11px monospace';txt('TERMINAL   /   LOCAL',132,223,'#90b2cb')
    history.slice(-3).forEach((v,j,a)=>{
     const last=j===a.length-1
     const ink=!last?'#7d98ad':v==='遇到错误'?'#ffa092':v.startsWith('等待')?'#ffc577':'#86e7ce'
     c.font='bold 14px "Microsoft YaHei",sans-serif'
     txt((last?'›  ':'·  ')+v+(last&&frame%2?' ▏':''),136,243+j*18,ink)
    })
  }
  rect(0,287,512,13,cobalt)
  txt('main  •  studio',5,297,'white');txt('UTF-8    JavaScript',390,297,'white')
}
function keyboard(c){
  c.fillStyle='#151618';c.fillRect(0,0,900,320)
  const rows=[
    'Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Prt Sc Del',
    '~ 1 2 3 4 5 6 7 8 9 0 - + Back:2 Ins End',
    'Tab:1.4 Q W E R T Y U I O P [ ] |:1.6 Pg Home',
    'Caps:1.8 A S D F G H J K L : " Enter:2.2 Up Pg',
    'Shift:2.3 Z X C V B N M , . / Shift:1.7 ← ↑ →',
    'Ctrl:1.33 Win:1.33 Alt:1.33 _:6.01 Alt:1.33 Fn:1.33 Ctrl:1.33 ← ↓ →'
  ]
  rows.forEach((keys,row)=>{
    let px=8, y=8+row*51
    keys.split(' ').forEach((item,i)=>{
      const [label,span]=item.includes(':')&&item.length>1?item.split(':'):[item]
      const width=Number(span||1)*49
      const accent=!i&&!row||label==='Enter'
      c.fillStyle='#161719'
      c.beginPath();c.roundRect(px,y,width-2,48,7);c.fill()
      c.fillStyle=accent?'#7f5f41':'#3d3b3c'
      c.beginPath();c.roundRect(px+1,y,width-3,46,6);c.fill()
      const face=c.createLinearGradient(0,y,0,y+41)
      face.addColorStop(0,accent?'#d5a076':'#8b8c89')
      face.addColorStop(.09,accent?'#b88866':'#555658')
      face.addColorStop(1,accent?'#b48963':'#69686b')
      c.fillStyle=face;c.beginPath();c.roundRect(px+3,y+1,width-9,38,4);c.fill()
      if(label!=='_'){
        c.font='bold 14px sans-serif';c.fillStyle='#f9fafc';c.fillText(label,px+7,y+18,width-14)
      }
      px+=width
    })
  })
  for(let i=0;i<3;i++){ c.fillStyle=i?'#535353':'#a4e0b4'; c.fillRect(870,20+i*12,10,4) }
}

let seatMesh
function meshBack(){
  if(seatMesh)return seatMesh
  seatMesh=canvasMaterial(128,128,c=>{
    c.fillStyle='#252626';c.fillRect(0,0,128,128)
    for(let j=0;j<16;j++)for(let i=0;i<12;i++){
      c.fillStyle='#454444';c.fillRect(i*12+(j%2)*6,j*8,10,5)
      c.fillStyle='#6c6966';c.fillRect(i*12+(j%2)*6,j*8,10,1)
    }
  })
  seatMesh.map.wrapS=seatMesh.map.wrapT=THREE.RepeatWrapping
  seatMesh.map.repeat.set(5,6)
  return seatMesh
}
function officeChair(p,x,z){
  const g=group(p,x,0,z)
  soft(g,0,.038,0,1.12,1,.7)
  cyl(g,iron,0,.22,0,.043,.048,.33)
  cyl(g,black,0,.174,0,.057,.059,.18)
  for(let i=0;i<5;i++){
    const r=group(g,0,0,0,i*2*PI/5)
    box(r,iron,0,.121,.18,.048,.036,.36).rotation.x=.135
    for(const s of [-1,1]){
      rod(r,black,[.009*s,.068,.35],[.035*s,.068,.35],.043,10)
      rod(r,iron,[.036*s,.068,.35],[.039*s,.068,.35],.021,8)
    }
  }
  box(g,black,0,.357,0,.43,.065,.43,.03)
  box(g,meshBack(),0,.42,0,.543,.09,.52,.045)
  piping(g,[[-.216,.44,-.227],[-.26,.442,-.12],[-.249,.443,.168],[-.212,.443,.227],[.212,.443,.227],[.249,.443,.168],[.26,.442,-.12],[.216,.44,-.227],[0,.44,-.25]],.006,iron,true)
  const back=group(g,0,.44,.244)
  back.rotation.x=.12
  const panel=mesh(back,new THREE.PlaneGeometry(1,1,14,12),meshBack())
  const a=panel.geometry.attributes.position
  for(let i=0;i<a.count;i++){
    const tx=a.getX(i)*2,ty=a.getY(i)+.5
    a.setXYZ(i,tx*(.227+.022*sin(ty*PI)),.512*ty,.048-.058*tx*tx-.063*sin(ty*2*PI))
  }
  panel.geometry.computeVertexNormals()
  meshBack().side=THREE.DoubleSide
  for(const u of [-1,1]){
    const outline=[]
    for(let i=0;i<=10;i++){
      const k=i/10
      outline.push([u*(.228+.022*sin(k*PI)),.514*k,-.01-.064*sin(k*2*PI)])
    }
    piping(back,outline,.017,black)
  }
  for(const y of [.008,.509])piping(back,[[-.225,y,-.01],[0,y,.048],[.225,y,-.01]],.021,ink)
  box(back,black,0,.614,.025,.318,.157,.083,.041)
  box(back,meshBack(),0,.611,-.003,.309,.14,.075,.036)
  box(back,iron,0,.528,.042,.078,.119,.035,.012)
  box(back,iron,0,.273,.117,.056,.36,.027,.012)
  box(back,black,0,.241,.084,.433,.052,.038,.014)
  for(const s of [-1,1]){
    rod(back,iron,[0,.146,.125],[s*.213,.238,.087],.013)
    rod(back,iron,[s*.213,.238,.087],[s*.226,.238,-.028],.011)
  }
  for(const s of [-1,1]){
    rod(g,iron,[s*.12,.34,.083],[s*.27,.37,.069],.022)
    box(g,iron,s*.272,.51,.043,.036,.28,.051)
    box(g,black,s*.272,.65,.025,.061,.037,.24,.018)
    rod(back,iron,[0,-.069,.035],[s*.034,.147,.125],.021)
  }
}
function headset(p,x,y,z){
  const g=group(p,x,y,z,.26)
  cyl(g,black,0,.011,0,.1,.106,.021)
  rod(g,iron,[0,.014,0],[0,.272,0],.012)
  const arc=new THREE.Mesh(new THREE.TorusGeometry(.115,.018,6,16,PI),mats.black)
  arc.position.y=.169;g.add(arc)
  for(const s of [-1,1]){
    oval(g,iron,s*.105,.139,0,.041,.072,.055)
    oval(g,ink,s*.081,.139,0,.033,.078,.063)
    rod(g,brass,[s*.13,.14,0],[s*.15,.14,0],.018)
  }
}
function notebook(g,x,y,z,angle,cover,thick=.034){
  const q=group(g,x,y,z,angle)
  box(q,cover,0,thick/2,0,.22,thick,.296)
  box(q,paper,.004,thick/2,0,.218,thick-.007,.291)
  box(q,brass,-.027,thick+.001,-.056,.098,.002,.008)
  box(q,brass,-.047,thick+.001,-.044,.058,.002,.004)
  box(q,0x4f3b2a,.076,thick+.002,0,.009,.003,.296)
  box(q,0x4f3b2a,.076,thick*.5,.149,.009,thick,.003)
  soft(q,0,.001,.01,.34,.418,.31)
  box(q,cover,-.106,thick/2,0,.014,thick+.002,.298,.005)
}
function mug(g,x,y,z){
  soft(g,x,y+.001,z,.22,.22,.33)
  cyl(g,wood,x,y+.003,z,.081,.08,.006,20)
  cyl(g,cream,x,y+.061,z,.056,.05,.11,24)
  cyl(g,0x472b17,x,y+.117,z,.049,.049,.002,24)
  oval(g,0x6d4928,x+.003,y+.118,z+.002,.048,.0008,.043)
  const rim=mesh(g,new THREE.TorusGeometry(.055,.0035,5,24),paper,x,y+.117,z)
  rim.rotation.x=PI/2
    const grip=new THREE.Mesh(new THREE.TorusGeometry(.03,.007,6,12),new THREE.MeshStandardMaterial({color:cream}))
  grip.position.set(x+.058,y+.065,z);g.add(grip)
}
function deskRow(p,z,row,display,wide,keys,screens){
  const desk=group(p,0,0,z-.65)
  soft(desk,0,.035,0,7.3,1.67,.63)
  for(let i=0;i<3;i++){
    const width=i===1?2.25:2.181
    const x=(i-1)*(width+2.254)*.5
    board(box(desk,oak,x,.735,0,width,.058,.932,.009),i+row*3,.478)
    box(desk,wood,x,.706,.456,width-.012,.013,.014,.005)
  }
  box(desk,wood,0,.691,0,6.577,.044,.88)
  box(desk,iron,0,.56,-.28,6.46,.18,.065)
  for(const x of [-3.235, -1.125,1.125,3.235]){
    for(const s of [-1,1])box(desk,ink,x,.36,s*.37,.067,.682,.063,.005)
    box(desk,ink,x,.046,0,.067,.042,.812)
  }
  for(let i=0;i<3;i++){
    const x=(i-1)*2.25,idx=i+row*3
    const g=group(desk,x,.764,0)
    cyl(g,iron,.367,.002,-.377,.048,.048,.005)
    cyl(g,ink,.367,.006,-.382,.038,.038,.005)
    piping(g,[[0,.125,-.266],[.042,.022,-.368],[.213,.019,-.339],[.363,.012,-.374]],.006,ink)
    const drawer=group(desk,x+(i===2?-.766:.766),.038,.051)
    box(drawer,ink,0,.307,0,.446,.604,.638,.012)
    for(let j=0;j<3;j++){
      box(drawer,iron,0,.132+.184*j,.325,.425,.175,.03,.008)
      box(drawer,black,0,.183+.184*j,.344,.194,.016,.011)
      if(j===2)rod(drawer,brass,[.162,.534,.342],[.162,.534,.346],.013)
    }
    officeChair(p,x,z)
    box(g,ink,0,.015,-.163,.372,.025,.24,.012)
    box(g,iron,0,.204,-.251,.081,.372,.067,.017)
    box(g,black,0,.335,-.251,.739,.04,.07,.012)
    const screen=group(g,0,.425,-.202)
    screen.rotation.x=-.27
    soft(g,0,.002,-.115,1.554,.55,.32)
    for(const s of [-1,1]){
      rod(g,ink,[s*.23,.35,-.236],[s*.067,.067,-.334],.006,5)
      rod(g,ink,[s*.067,.067,-.334],[s*.055,.006,-.467],.006,5)
    }
    for(const s of [-1,1]){
      const m=group(screen,s*.344,0,.04,-s*.177)
      box(m,black,0,0,0,.695,.413,.045,.014)
      box(m,iron,0,-.198,.022,.662,.011,.006)
      const panel=print(m,s<0?display[idx]:wide[(i+row)%3],0,.004,.023,.674,.38)
      if(s<0)screens[idx]=panel
      box(m,amber,.313,-.197,.026,.009,.004,.004)
    }
    const pad=group(g,.027,.001,.219,.011*(idx-3))
    box(pad,0x42362e,0,.004,0,.962,.008,.404,.004)
    for(const s of [-1,1]){
      box(pad,0x7b6755,s*.474,.009,0,.0025,.001,.391)
      box(pad,0x7b6755,0,.009,s*.196,.947,.001,.0025)
    }
    const kb=group(g,-.023,.014,.2,noise(idx)*.098-.057)
    kb.rotation.x=.059
    box(kb,black,0,.014,0,.496,.031,.181,.009)
    print(kb,keys,0,.03,0,.487,.174,-PI/2)
    box(g,0x383636,-.015,.026,.354,.479,.032,.083,.015)
    const mouse=group(g,.348,.009,.225+(noise(idx)-.5)*.063,noise(idx+4)*.42-.21)
    oval(mouse,black,0,.021,0,.043,.018,.071)
    oval(mouse,iron,0,.032,.002,.042,.028,.07)
    box(mouse,black,0,.054,-.025,.009,.01,.024,.004)
    rod(mouse,black,[0,.031,-.067],[0,.054,-.036],.0018)
    soft(g,-.023,.012,.215,.629,.335,.31)
    soft(g,.345,.011,.224,.159,.216,.4)
    if(idx===2||idx===3||idx===0)headset(g,idx===2?.87:-.86,0,-.068)
    else if(idx===1||idx===4) plant(g,-.82,0,-.165,.426)
    else {
      cyl(g,iron,.871,.068,-.172,.057,.057,.136)
      for(let a=0;a<6;a++) rod(g,palette[a],[.871,.075,-.172],[.857+.048*cos(a),.2+noise(a)*.07,-.172+.045*sin(a)],.008)
    }
    const extra=(idx===0||idx===3)?1:-1
    notebook(g,.795*extra,0,.22,-.13,palette[idx])
    if(idx%2===0)notebook(g,.788*extra,.036,.22,.061,cream)
    if(idx===0||idx===3||idx===4)plant(g,.884,0,-.205,.46+noise(i)*.21)
    if(idx===1||idx===5){
      const d=group(g,idx===1?.877:-.901,0,-.127)
      box(d,ink,0,.113,0,.145,.225,.144,.014)
      for (const y of [.075,.168]){
        rod(d,iron,[0,y,.068],[0,y,.078],y<.1?.051:.037,16)
        rod(d,black,[0,y,.077],[0,y,.081],y<.1?.036:.024,16)
      }
      box(d,amber,.042,.024,.073,.012,.005,.003)
    }
    mug(g,.58*(idx%2?1:-1),.001,.22+(noise(15*idx)-.5)*.157)
    if(idx!==4){
      const pen=group(g,.979*extra,0,.23,.18+noise(idx)*.183)
      rod(pen,iron,[0,.007,-.077],[0,.007,.064],.007)
      rod(pen,brass,[0,.007,.064],[0,.007,.073],.004)
      rod(pen,brass,[0,.014,-.072],[0,.014,-.043],.002)
      soft(pen,0,.001,0,.05,.22,.24)
    }
    const side=idx%2?1:-1
    const device=group(g,.813*side,.011,.213,-.19*side)
    if((idx%2===0||idx===1)&&side!==extra){
      box(device,ink,0,0,0,.096,.019,.169,.009)
      box(device,0x243646,0,.01,0,.084,.003,.15)
      box(device,0xe2bb89,0,.012,.062,.022,.001,.002)
      for(let i=0;i<4;i++)box(device,palette[i+2],-.029+.019*i,.012,.045,.013,.001,.013)
    }
  }
}

function plan(c){
  c.fillStyle='#f8f4eb';c.fillRect(0,0,768,528)
  c.fillStyle='#454843';c.font='bold 19px sans-serif'
  c.fillText('FLOOR PLAN    /    STUDIO',45,45)
  c.font='13px sans-serif';c.fillText('1 : 50',679,43)
  c.strokeStyle='#bbb4a7';c.lineWidth=1
  for(let i=2;i<=21;i++){
    c.beginPath();c.moveTo(42+i*30,76);c.lineTo(42+i*30,451);c.stroke()
  }
  for(let i=0;i<12;i++){
    c.beginPath();c.moveTo(42,91+i*30);c.lineTo(710,91+i*30);c.stroke()
  }
  c.save();c.strokeStyle='#65655d';c.lineWidth=.8;c.fillStyle='#57584d';c.font='11px monospace'
  c.beginPath();c.moveTo(77,84);c.lineTo(677,84);c.stroke()
  for(let k=0;k<4;k++){
    const x=77+200*k;c.beginPath();c.moveTo(x,73);c.lineTo(x,110)
    c.moveTo(x-5,90);c.lineTo(x+5,78);c.stroke()
    if(k!==3)c.fillText((k===1?'7 500':'7 800'),x+83,80)
  }
  c.setLineDash([7,3,2,3])
  for(const y of [102,231,295,424]){
    c.beginPath();c.moveTo(36,y);c.lineTo(719,y);c.stroke()
  }
  c.restore()
  c.save();c.translate(77,102)
  c.strokeStyle='#4c5052';c.lineWidth=5
  c.strokeRect(0,0,600,322)
  for(let i=0;i<6;i++){
    c.save();c.translate((i%3)*200,Math.floor(i/3)*193)
    c.strokeStyle='#4c5052';c.lineWidth=4
    c.strokeRect(0,0,200,129)
    c.fillStyle='#f8f4eb';c.fillRect(26,i<3?125:-4,42,8)
    c.strokeStyle='#797870';c.lineWidth=2
    c.beginPath()
    c.arc(26,i<3?129:0,41,i<3?-PI/2:0,i<3?0:PI/2)
    c.lineTo(26,i<3?129:0); c.stroke()
    if(i===1){
      for(let j=0;j<3;j++){
        c.strokeRect(15+j*61,6,44,75); c.strokeRect(20+j*61,11,34,16)
        c.strokeRect(16+j*61,66,42,11)
      }
    } else if(i===2||i===5){
      c.strokeRect(81,9,109,34);c.strokeRect(125,57,50,44)
      c.beginPath();c.arc(90,89,22,0,2*PI);c.stroke()
      if(i===5)c.strokeRect(72,38,28,18)
    } else if(i===4) {
      for(const y of [35,82]){
        c.strokeRect(22,y,156,22)
        for(let seat=0;seat<3;seat++){
          const sx=47+52*seat;c.beginPath();c.arc(sx,y+31,8,0,2*PI);c.stroke()
          c.strokeRect(sx-16,y+5,32,4)
        }
      }
    } else if(i===3){
      c.strokeRect(5,32,31,87);c.strokeRect(58,32,38,87)
      c.strokeRect(129,23,38,89)
      for(const x of [120,176])for(const y of [34,69,104]){
        c.beginPath();c.arc(x,y,6,0,2*PI);c.stroke()
      }
    } else for(let j=0;j<4;j++)c.strokeRect(86+j*27,25,17,84)
    for(const x of [0,197])for(const y of [0,126]){
      c.fillStyle='#595851';c.fillRect(x-2,y-2,7,7)
    }
    c.restore()
  }
  c.restore()
  c.fillStyle='#79746b'; c.font='13px monospace';c.fillText('0     1     2     3 m',45,487)
  c.fillRect(45,464,152,3)
  for(let i=0;i<4;i++) c.fillRect(45+50*i,459,2,12)
  c.fillStyle='#515353';c.font='bold 21px sans-serif';c.fillText('A     01',645,487)
}

function pinBoard(p){
  const support=group(p,11.652,0,3.71,-PI/2)
  box(support,wood,0,1.15,0,3.92,2.30,.066)
  const g=group(support,0,1.40,.372)
  g.rotation.x=-.336
  for(const a of [-1.42,1.42]) {
    rod(support,iron,[a,.68,.014],[a,.68,.62],.023)
    rod(support,iron,[a,.30,.014],[a,.68,.62],.023)
  }
  for(let side of [-1,1])for(let y of [-.62,.61]){
    box(g,brass,side*1.807,y,.062,.038,.038,.012,.004)
  }
  box(g,iron,0,0,0,3.805,1.48,.088,.021)
  box(g,white,0,0,.041,3.75,1.425,.022)
  const chart=canvasMaterial(1280,480,c=>{
    c.fillStyle='#ece8de';c.fillRect(0,0,1280,480)
    c.fillStyle='#414746';c.font='bold 26px sans-serif'; c.fillText('PROJECT MAPPING',42,55)
    c.strokeStyle='#93725b'; c.lineWidth=4
    c.beginPath();c.moveTo(43,66);c.lineTo(304,64);c.stroke()
    const note=(x,y,label,j)=>{
      c.save();c.translate(x,y);c.rotate((noise(j)-.5)*.16)
      c.fillStyle='#5c575129';c.fillRect(-60,-34,130,80)
      c.fillStyle=['#cecfb5','#e5be8d','#cfaaa0','#bcd6d9'][j%4]
      c.fillRect(-64,-40,130,80)
      c.fillStyle='#374646'; c.font='bold 14px sans-serif'; c.fillText(label,-51,-11)
      for(let k=0;k<3;k++)c.fillRect(-51,k*9+5,46+53*noise(2*k+j),3)
      c.fillStyle='#505451'; c.beginPath(); c.arc(4,-33,3.6,0,2*PI);c.fill()
      c.restore()
    }
    const nodes=[[145,246,'Research'],[365,136,'Space'],[365,355,'Light'],[570,246,'Concept']]
    for(let i=1;i<=2;i++){
      c.beginPath();c.moveTo(203,246);c.lineTo(288,nodes[i][1]);c.lineTo(427,nodes[i][1]);c.lineTo(502,245);c.stroke()
    }
    nodes.forEach(([x,y,l],i)=>note(x,y,l,i))
    for(let j=0;j<6;j++){
      const left=68+j*98
      c.fillStyle=['#596343','#6b4c35','#c4a079','#dbd1bc','#948779','#4c4e4c'][j]
      c.fillRect(left,412,76,35)
      c.fillStyle='#23211e';c.font='11px monospace'
      c.fillText(['MOSS','WALNUT','OAK','LINEN','TAUPE','STEEL'][j],left,462)
    }
    c.save();c.translate(681,57);c.rotate(-.018);c.scale(.713,.713);plan(c);c.restore()
  })
  print(g,chart,0,0,.054,3.73,1.403)
  box(g,iron,.09,-.725,.095,3.51,.03,.11)
  box(g,ink,0,.827,.136,3.85,.042,.04)
  box(g,amber,0,.802,.142,3.8,.013,.026)
  for(let i of [-1,1])box(g,ink,i*1.54,.827,.025,.023,.026,.25)
  for(let i=0;i<4;i++)box(g,palette[i],-1.03+.204*i,-.697,.109,.14,.026,.026)
}

function draftDesk(p){
  const g=group(p,10.49,0,4.08,-PI/2)
  soft(g,0,.04,0,2.27,1.48,.52)
  for(let s of [-1,1]){
    for(let t of [-1,1]){
      box(g,iron,s*.699,.378,t*.258,.044,.753,.044).rotation.x=-t*.243
      box(g,black,s*.699,.048,t*.347,.053,.038,.07)
    }
    box(g,brass,s*.699,.278,0,.023,.031,.53)
  }
  box(g,wood,0,.686,.028,1.426,.083,.114)
  const g2=group(g,0,.825,0)
  g2.rotation.x=.227
  box(g2,oak,0,0,0,1.814,.076,1.031,.018)
  box(g2,brass,0,.034,.505,1.801,.057,.019)
  print(g2,canvasMaterial(768,528,plan),-.045,.04,-.015,1.28,.876,-PI/2)
  for(let s of [-1,1]){
    box(g2,iron,s*.517,.047,-.455,.098,.019,.047,.007)
  }
  const ruler=group(g2,-.16,.049,.21,.27)
  box(ruler,brass,0,0,0,1.245,.009,.042)
  box(ruler,wood,.513,.01,0,.034,.012,.283)
  for(let i=0;i<120;i++)box(ruler,0x6b502e,-.60+i*.01,.005,-.013,.0015,.001,i%5?.009:.017)
  const sketch=group(g2,.699,.049,-.246,-.074)
  box(sketch,paper,0,0,0,.155,.018,.193)
  for(let i=0;i<4;i++)box(sketch,palette[i],0,.01,-.064+i*.041,.119,.001,.032)
  for(let i=0;i<4;i++){
    box(g2,palette[i],.648+i*.037,.048,.212,.013,.015,.29+.047*noise(i))
  }
  const lamp=group(g2,-.803,.05,-.39)
  cyl(lamp,iron,0,.022,0,.085,.085,.052)
  for(const s of [-1,1]){
    rod(lamp,ink,[0,.029,.02*s],[-.164,.33,.15+s*.02],.01)
    rod(lamp,ink,[-.164,.33,.15+s*.02],[.206,.561,.198+s*.02],.01)
    rod(lamp,iron,[-.132,.313,.15+s*.02],[-.042,.361,.166+s*.02],.005)
  }
  rod(lamp,brass,[-.164,.33,.105],[-.164,.33,.195],.017)
  oval(lamp,brass,-.164,.33,.15,.039,.04,.036)
  cyl(lamp,ink,.204,.508,.198,.055,.124,.148).rotation.z=.21
  cyl(lamp,amber,.221,.441,.198,.117,.117,.018).rotation.z=.21
  const seat=group(p,9.75,0,4.08)
  soft(seat,0,.04,0,.861,.77)
  cyl(seat,'leather',0,.421,0,.221,.225,.052,32)
  oval(seat,'leather',0,.443,0,.224,.024,.224)
  mesh(seat,new THREE.TorusGeometry(.218,.005,6,36),brass,0,.447,0).rotation.x=-PI/2
  mesh(seat,new THREE.TorusGeometry(.171,.009,6,28),iron,0,.206,0).rotation.x=-PI/2
  rod(seat,iron,[0,.205,-.173],[0,.205,.173],.008)
  rod(seat,iron,[-.173,.205,0],[.173,.205,0],.008)
  cyl(seat,iron,0,.386,0,.208,.173,.043)
  rod(seat,ink,[0,.052,0],[0,.407,0],.033)
  for(let i=0;i<4;i++){
    const v=group(seat,0,0,0,i*PI/2)
    box(v,ink,0,.089,.132,.036,.03,.264)
    rod(v,iron,[-.022,.052,.254],[.022,.052,.254],.04)
  }
  const roll=group(p,10.845,0,5.79)
  soft(roll,0,.033,0,.89,.78)
  cyl(roll,'leather',0,.28,0,.232,.183,.559,40)
  const wicker=canvasMaterial(1024,512,c=>{
    c.fillStyle='#735029';c.fillRect(0,0,1024,512)
    for(let row=0;row<32;row++)for(let col=0;col<32;col++){
      const x=col*32,y=row*16,flip=(row+col)%2
      const grad=c.createLinearGradient(x,y,x+(flip?0:32),y+(flip?16:0))
      grad.addColorStop(0,'#785833');grad.addColorStop(.22,'#dabc8c')
      grad.addColorStop(.5,'#b8945c');grad.addColorStop(1,'#6f4b2f')
      c.fillStyle=grad;c.fillRect(x,y,31,15)
    }
  })
  mesh(roll,new THREE.CylinderGeometry(.234,.184,.56,44,1,true),wicker,0,.28,0)
  cyl(roll,wood,0,.537,0,.232,.232,.022)
  cyl(roll,0x574333,0,.557,0,.224,.225,.009)
  for(let j of [-1,1])mesh(roll,new THREE.TorusGeometry(.232,.009,5,36),oak,0,.558+.01*j,0).rotation.x=PI/2
  for(let i=0;i<6;i++){
    const v=group(roll,0,.541,0,PI*i/3)
    v.rotation.z=-.166-.1*noise(i)
    const h=.416+.311*noise(i*3)
    cyl(v,i%2?paper:cream,.143,h/2,0,.055,.055,h)
    cyl(v,0x867a69,.143,h,0,.041,.041,.003)
    for(let a of [.046,.051])mesh(v,new THREE.TorusGeometry(a,.0018,4,14),cream,.143,h+.002,0).rotation.x=PI/2
    cyl(v,0x927e67,.143,h*.47,0,.056,.056,.019)
  }
}
function bookcase(p,x,z,w=3.53){
  const g=group(p,x,0,z)
  let seed=851
  const books=bindVolumes(g,()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296))
  soft(g,0,.036,.05,w*1.25,.874)
  box(g,wood,0,.485,-.131,w,.943,.068)
  for(let i=0;i<3;i++){
    box(g,oak,0,.082+.424*i,0,w,.055,.413,.009)
  }
  for(let i=0;i<5;i++)box(g,oak,(i-2)*(w-.045)/4,.494,0,.045,.866,.395)
  for(let j=0;j<2;j++){
    for(let k=0;k<4;k++){
      const site=group(g,(k-1.5)*(w-.045)/4,.111+.424*j,0)
      if(k===2-j){
        for(let i=0;i<2;i++){
          box(site,cream,.4*i-.2,.141,.029,.368,.27,.312,.008)
          box(site,brass,.4*i-.2,.173,.189,.156,.072,.011)
          box(site,paper,.4*i-.2,.173,.195,.142,.052,.003)
          box(site,wood,.4*i-.2,.085,.194,.103,.023,.018)
        }
      } else {
        books.row((k-1.5)*(w-.045)/4,.111+.424*j,.046,0,(w-.045)/4-.055,.36,.28)
      }
    }
  }
  books.done()
  for(let i=0;i<5;i++)notebook(g,-1.346,.958+i*.035,.024,.2*noise(i),palette[4-i])
  for(let i=0;i<2;i++)notebook(g,.72+i*.227,.958,0,0,i?cream:iron)
  plant(g,1.513,.959,0,.655)
  for(const x of [-.923,-.337,.239]){
    const g2=group(g,x,.958,.011,.26*noise(11*x)-.132)
    const notes=x>0?4:2
    for(let i=0;i<notes;i++){
      const sheet=box(g2,i?paper:cream,0,.005+i*.006,0,.324,.006,.228)
      sheet.rotation.y=(noise(x+i)-.5)*.25
    }
    if(x<-.5)print(g2,canvasMaterial(768,528,plan),0,.017,0,.302,.208,-PI/2)
    else if(x>0)rod(g2,iron,[-.106,.035,-.013],[.068,.035,.076],.008)
    else notebook(g2,0,.014,0,.079,wood)
  }
  box(g,amber,0,.886,.17,w-.071,.012,.013)
}

// Small dried arrangement on the reading table. The bent stems and blossoms
// have separate geometry, casting delicate shadows across the oak.
function bouquet(p,x,y,z){
  const g=group(p,x,y,z)
  soft(g,0,.001,0,.337,.354,.35)
  const glass=material(0x96623c,{metalness:.19,roughness:.24})
  const shape=[[.01,.001],[.067,.001],[.087,.012],[.101,.049],[.11,.126],[.106,.176],[.087,.206],[.048,.24],[.045,.306],[.049,.323],[.045,.332],[.037,.332],[.036,.296],[.035,.251]]
  mesh(g,new THREE.LatheGeometry(shape.map(([x,y])=>new THREE.Vector2(x,y)),22),glass)
  cyl(g,wood,0,.267,0,.038,.039,.006)
  mesh(g,new THREE.TorusGeometry(.046,.0038,4,18),brass,0,.322,0).rotation.x=PI/2
  const blossom=new THREE.IcosahedronGeometry(.013,0)
  const petal=new THREE.OctahedronGeometry(1)
  for(let i=0;i<9;i++){
    const a=i*2.3996,r=i===8?.042:.142+.183*noise(i)
    const h=.254+.073*noise(2*i)+.25*(1-r/.4)
    const pt=f=>[cos(a)*r*f,.289+h*f,sin(a)*r*f]
    rod(g,0x6f5a37,pt(-.043),pt(1),.0036,5)
    for(let j=0;j<4;j++){
      const f=.379+j*.174
      const q=pt(f),branch=a+(j%2?1:-1)*1.24
      const end=[q[0]+cos(branch)*.101,q[1]+.078+.041*noise(i+j),q[2]+sin(branch)*.101]
      rod(g,0x795335,q,end,.0022,5)
      const l=mesh(g,petal,noise(i+j)>.5?0x91804b:0x657040,q[0]-.03*cos(branch),q[1]+.023,q[2]-.03*sin(branch))
      l.rotation.order='YXZ';l.rotation.y=-branch;l.rotation.z=-.58;l.scale.set(.052,.006,.016)
      for(let k=0;k<4;k++){
        const b=mesh(g,blossom,k===1?0xf3d19a:paper,end[0]+.016*cos(k*2),end[1]+.009*sin(k*1.7),end[2]+.016*sin(k*2))
        b.rotation.y=2*k+f;b.scale.setScalar(.77+noise(i+j+k)*.46)
      }
    }
  }
}

function ideas(p){
  rug(p,7.13,4.504,3.496,3.372,0xc5b095)
  readingChair(p,6.4,3.32,.52)
  readingChair(p,6.637,5.64,PI-.464)
  const t=group(p,7.586,0,4.341)
  soft(t,0,.041,0,1.883,1.643,.62)
  cyl(t,wood,0,.231,0,.442,.475,.338,48)
  cyl(t,0x604633,0,.05,0,.449,.428,.045,40)
  for(let i=0;i<48;i++){
    const slat=group(t,0,0,0,i*PI/24)
    box(slat,i%3?wood:0x865c40,0,.236,.466,.053,.331,.025).rotation.x=-.098
  }
  cyl(t,wood,0,.412,0,.626,.472,.045,52)
  cyl(t,oak,0,.461,0,.649,.637,.079,64)
  cyl(t,oak,0,.504,0,.642,.65,.009,64)
  for(let i=0;i<3;i++)notebook(t,-.274,.509+i*.036,.088,-.25+i*.104,palette[i])
  notebook(t,-.28,.618,.086,-.115,cream,.026)
  notebook(t,-.221,.51,-.228,1.27,wood,.024)
  const sample=group(t,.022,.509,.316,-.23)
  box(sample,paper,0,.005,0,.254,.01,.182)
  for(let i=0;i<4;i++)box(sample,palette[2+i],-.092+i*.06,.011,0,.051,.003,.142)
  rod(sample,iron,[.156,.011,-.083],[.185,.011,.088],.006)
  mug(t,.321,.509,.154)
  bouquet(t,.129,.509,-.169)
  plant(p,5.014,.015,5.796,1.55)
  plant(p,11.014,.015,1.605,1.328)
  pinBoard(p)
  draftDesk(p)
  bookcase(p,7.92,1.36)
  const shelves=group(p,4.697,0,3.912,PI/2)
  box(shelves,wood,0,.358,0,2.76,.632,.389)
  box(shelves,oak,0,.687,0,2.804,.036,.421,.01)
  for(let j=0;j<4;j++){
    const x=(j-1.5)*.681
    box(shelves,oak,x,.359,.192,.67,.608,.033)
    box(shelves,brass,x,.568,.221,.18,.021,.028)
    for(let i=0;i<(j===1?5:2);i++){
      notebook(shelves,x+.112,.706+i*.036,.005,.21*noise(i+j),palette[j+i])
    }
  }
  plant(shelves,-1.213,.712,0,.531)
  plant(shelves,.674,.712,.016,.67)
  box(shelves,amber,0,.056,.191,2.73,.03,.012)
  glow(shelves,0,.077,.192,.563,.206)
  glow(p,10.391,1.27,3.52,.433,.168)
}

export function createOffice(parent,actors){
  const p=group(parent)
  // Bind by chair instead of character. An unused seat shows the idle editor.
  const displays=Array.from({length:6},(_,i)=>canvasMaterial(512,300,c=>drawEditor(c,i%3,-1),true))
  const wallpaper=[0,1,2].map(i=>canvasMaterial(512,300,c=>skyline(c,i),true))
  const keys=canvasMaterial(900,320,keyboard)
  rug(p,0,4.036,6.969,4.82,0xb5a189)
  // Keep desk and monitor frames cached while the editor surfaces change.
  const screens=[]
  for(let i=0;i<2;i++)deskRow(p,3.05+2.7*i,i,displays,wallpaper,keys,screens)
  for(const screen of screens)actors.attach(screen)
  plant(p,-3.962,.012,1.513,1.164)
  plant(p,3.956,.012,1.514,1.221)
  ideas(p)
  const previous=displays.map(()=>-1)
  return {update(t,busy,people,cut){
    for(const screen of screens)screen.visible=cut===null||screen.position.z>=cut
    displays.forEach((m,i)=>{
      const worker=people.find(u=>busy.has(u.i)&&u.to.screen===i)
      const current=worker?Math.floor(t*3):-1
      if(current===previous[i])return
      previous[i]=current
      drawEditor(m.map.image.getContext('2d'),i%3,current,terminalEvents.get(worker?.i),worker?.workAction)
      m.map.needsUpdate=true
    })
  }}
}
