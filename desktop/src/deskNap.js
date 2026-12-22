import * as T from 'three'

const {smoothstep:step,lerp,clamp}=T.MathUtils
const {sin,cos}=Math

// Millimetres from the bind-pose origin. Depth measured on the nose and
// lower lip, independently of the eye socket (notably Grok's open smile).
//     nose y/z   mouth x/y/z   head pitch   pillow tilt
const rests=[
 [1072,224,-12,1035,215,.49,.22],
 [ 947,278, -9, 904,264,.31,.19],
 [ 987,238,-43, 937,194,.40,.21],
 [1067,235,-12,1022,236,.47,.18],
 [1047,237,-15,1003,229,.46,.20],
 [1022,212,-10, 973,206,.47,.21],
 [ 977,334,-19, 925,328,.29,.16],
 [1082,274,-10,1034,271,.46,.21]
]

let sphere,drop,film,sap
function droplets(neck,ny,i){
 const [y,z,mx,my,mz]=rests[i]
 // The rim follows the viewing direction. Tiny highlights on opposite sides
 // stay readable at pet scale without an environment texture or extra pass.
 sphere??=new T.SphereGeometry(1,28,18)
 film??=new T.ShaderMaterial({
  transparent:true,depthWrite:false,toneMapped:false,
  vertexShader:`
   varying vec3 normalVS;
   void main(){
    normalVS=normalize(normalMatrix*normal);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec3 normalVS;
   void main(){
    vec3 n=normalize(normalVS);
    float facing=clamp(n.z,0.,1.);
    float rim=pow(1.-facing,1.65);
    float frost=1.-smoothstep(.06,.14,length((n.xy-vec2(-.385,.53))*vec2(1.,1.45)));
    frost+=1.-smoothstep(.027,.084,length(n.xy-vec2(-.18,.61)));
    float echo=abs(length(n.xy)-.80);
    frost+=.72*(1.-smoothstep(.017,.051,echo))*smoothstep(.32,.65,n.x)*smoothstep(.15,.41,-n.y);
    float shine=clamp(rim+frost,0.,1.);
    vec3 tint=mix(vec3(.26,.75,.96),vec3(.86,.98,1.),shine);
    gl_FragColor=vec4(tint,clamp(.24+.74*shine+.22*(1.-facing),0.,.97));
    #include <colorspace_fragment>
   }`
 })
 const bubble=new T.Mesh(sphere,film)
 // A continuous, narrowing bridge to the lower lip and a rounded drop.
 drop??=new T.LatheGeometry([[0,-1.03],[.41,-.995],[.78,-.91],[1,-.76],[.96,-.64],[.6,-.49],[.39,-.36],[.39,-.18],[.52,-.065],[.73,.012],[0,.088]].map(v=>new T.Vector2(...v)),18)
 sap??=new T.MeshStandardMaterial({color:0x90e4fb,emissive:0x265077,roughness:.12,transparent:true,opacity:.94,depthWrite:false})
 const drip=new T.Mesh(drop,sap)
 const light=new T.Mesh(sphere,new T.MeshBasicMaterial({color:0xf4ffff,transparent:true,opacity:.92,depthWrite:false}))
 light.position.set(-.27,-.74,.92);light.scale.set(.24,.105,.12)
 drip.add(light)
 bubble.renderOrder=5;drip.renderOrder=3;light.renderOrder=4
 neck.add(bubble,drip)
 bubble.name='Sleep · breath';drip.name='Sleep · drop'
 drip.position.set(mx*.001,my*.001-ny,mz*.001+.048-.002)
 const radius=new T.Vector3(.83,.07,.56).normalize()
 return (t,breath,size,wet)=>{
  bubble.visible=size>.005
  drip.visible=wet>.005
  if(bubble.visible){
   const r=(.045+.081*breath)*size
   bubble.scale.set(r,r*(.94+.11*breath),r)
   bubble.position.set(.007,y*.001-ny,z*.001+.046)
   bubble.position.addScaledVector(radius,r*.96)
   bubble.position.y+=r*.11*sin(t*2.1)
  }
  if(drip.visible){
   drip.scale.set(.021*wet,(.052+.017*breath)*wet,.020*wet)
   drip.rotation.z=-.25+.06*cos(t*1.5)
   drip.rotation.x=.045*sin(t*2.31)
  }
 }
}

export function deskNap(i,neck,ny){
 let frame=null,fx=null,breathSize=0,dropSize=0
 const pose={closed:0,symbol:0,angle:0,length:0,tears:0,lean:0,breath:0,relax:0,flinch:0}
 const [,,,,,pitch,tilt]=rests[i]
 function nap(next){frame=next}
 function sample(still,t){
  if(still||!frame||frame.phase==='idle'){
   if(fx)fx(0,0,0,0)
   if(!still)breathSize=dropSize=0
   return null
  }
  const {phase,elapsed=0,clock=t}=frame
  const sleep=phase==='sleep',shock=phase==='squeeze',bar=phase==='flat'
  const cry=phase==='tears',rise=phase==='rise',wake=phase==='wake'
  const lean=clamp(frame.lean||0,0,1)
  const breath=.5-.5*cos(clock*(2.1+.052*i)+i*.85)
  const symbol=shock?step(elapsed,0,.085):rise?1-step(elapsed,.35,.57):Number(bar||cry)
  pose.closed=sleep?step(elapsed,.04,.53):wake?1-step(elapsed,.22,.75):rise?1-step(elapsed,.54,.79):1
  pose.angle=shock?1:bar?1-step(elapsed,0,.14):0
  pose.symbol=symbol
  pose.length=cry?step(elapsed,.06,1.47):Number(rise)
  pose.tears=cry?step(elapsed,0,.25):rise?1-step(elapsed,.03,.47):0
  pose.lean=lean
  pose.breath=breath
  pose.flinch=shock?sin(10.7*elapsed)*Math.exp(-elapsed*3.6):0
  pose.relax=sleep?0:shock?step(elapsed,0,.21):rise?1-step(elapsed,.05,.76):wake?0:1
  if(sleep){
   breathSize=step(elapsed,.52,1.26)
   dropSize=step(elapsed,.83,2.01)
  }
  const size=breathSize*(sleep?1:shock?1-step(elapsed,0,.093):wake?1-step(elapsed,0,.36):0)
  const wet=dropSize*(sleep?1:shock?1-step(elapsed,0,.20):wake?1-step(elapsed,0,.47):0)
  if(size||wet)fx??=droplets(neck,ny,i)
  if(fx)fx(clock,breath,size,wet)
  return pose
 }
 function settle(hip,torso){
  const {lean:k,breath,relax,flinch}=pose
  const angle=.719+(ny-.81)*1.31+.033*breath
  hip.position.y+=(.008*breath-.012)*k+.065*flinch
  hip.position.z+=.031*k
  torso.rotation.x=lerp(torso.rotation.x,angle,k)-.17*flinch
  torso.rotation.y=lerp(torso.rotation.y,-.086,k)
  neck.rotation.x=lerp(neck.rotation.x,pitch-angle-.048*breath,k)-.15*relax-.105*flinch
  neck.rotation.y=lerp(neck.rotation.y,-.48,k)-.13*relax
  neck.rotation.z=lerp(neck.rotation.z,tilt+.03*breath,k)+.045*flinch
 }
 const target=new T.Vector3()
 function hands(hand,s,hip){
  // Bring both hands in from the keys and let one wrist rest slightly
  // higher under the cheek, moving the palms in the pelvis frame.
  const {lean,relax,flinch}=pose
  const k=clamp(lean+.26*relax,0,1)
  target.set(s*(.103+.08*(1-lean)),.85+(s<0?.014:0)+.078*flinch,.379+s*.043)
  hand.lerp(target.sub(hip.position),k)
 }
 return {nap,sample,settle,hands}
}
