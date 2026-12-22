import {Color,Vector4} from 'three'

// Paired eye centres in the 1.8 m bind pose. Separate orbital fits for each head;
// z(x) = face depth - curvature * x². Colours are sampled from the model's cheeks.
//           eye y   left   right   half width  half height   depth  curve  skin     lashes
const fits=[
 [1.138,        82,    83,       48,        45,      219,  .0051, 0xf7e2e4, 0x352134],
 [1.003,        91,    94,       54,        51,      262,  .0039, 0xfbe7e5, 0x302134],
 [1.051,        84,    83,       53,        52,      227,  .0046, 0xfbe3d5, 0x482126],
 [1.129,        85,    86,       55,        49,      234,  .0049, 0xfbe6e8, 0x442431],
 [1.111,        97,    92,       53,        49,      231,  .0043, 0xfce8ec, 0x362039],
 [1.079,        90,    95,       54,        53,      204,  .0045, 0xfce9e9, 0x4a2135],
 [1.037,        91,    81,       53,        49,      331,  .0048, 0xfbf1f6, 0x362239],
 [1.145,       103,   103,       57,        52,      259,  .0040, 0xf9dbd1, 0x54261e]
]

// x points outwards on either side of the face, y upwards. Working in bind-space
// keeps the eyelids registered when the character moves, turns or changes LOD.
const temples=[
 [137,12,.010,0x493648],[162,23,.009,0x5266a6],[148,11,.006,0xf6cba2],[154,15,.007,0xbab2eb],
 [166,10,.008,0xebd8ee],[162,14,.009,0xa27bf1],[159,17,.007,0xf6e9f9],[181,10,.008,0xdb7344]
]
const shared=`
 uniform vec4 rxEyes;
 uniform vec3 rxTemple;
 uniform vec3 rxHair;
 uniform vec4 rxFit;
 uniform vec4 rxState;
 uniform vec4 rxMouth;
 uniform vec4 rxLook;
 // Closure, > < to bar shape, tear length and intensity are independent.
 uniform vec4 rxNap;
 varying vec3 rxLocal;
 varying vec3 rxNormal;
 vec2 rxEye(vec3 p){
  return vec2(abs(p.x)-(p.x<0.0?rxEyes.y:rxEyes.z),p.y);
 }
 float rxDepth(vec3 p){return rxFit.y-rxFit.z*p.x*p.x;}
 float rxEdge(vec3 p){
  float v=p.y-rxTemple.y;
  return abs(p.x)-rxTemple.x+v*v*rxTemple.z;
 }
 float rxForelock(vec3 p){
  vec2 q=rxEye(p)/vec2(rxEyes.w,rxFit.x);
  float nearBridge=1.-smoothstep(-.92,-.69,q.x);
  float gap=p.z-rxDepth(p);
  float fringe=smoothstep(66.,79.,p.y)*smoothstep(16.,32.,gap);
  float locks=nearBridge*smoothstep(.03,.35,q.y)*smoothstep(8.,23.,gap);
  return 1.-max(fringe,locks);
 }
 float rxSocket(vec3 p){
  vec2 v=rxEye(p);
  vec2 q=v/vec2(rxEyes.w,rxFit.x);
  float lid=length(vec2(q.x,q.y-.07));
  float wing=length(vec2((q.x-.82)*.98,(q.y-.4)*1.46));
  float face=1.-smoothstep(94.,108.,abs(p.z-rxDepth(p)));
  return face*(1.-smoothstep(.98,1.16,min(lid,wing)));
 }
`

const surface=`
 rxLocal=vec3(position.x*600.,(position.y-rxEyes.x)*600.,position.z*1000.);
 if(rxState.x>.001&&abs(rxLocal.y)<100.&&abs(rxLocal.x)<228.&&position.z>0.){
  vec2 orbital=rxEye(rxLocal)/vec2(rxEyes.w,rxFit.x);
  float band=smoothstep(-1.52,-.75,orbital.y)*(1.-smoothstep(1.08,1.7,orbital.y));
  float k=band*smoothstep(-1.48,-.77,orbital.x)*(1.-smoothstep(46.,93.,abs(rxLocal.z-rxDepth(rxLocal))));
  k*=rxForelock(rxLocal)*smoothstep(0.,.76,rxState.x)*(1.-smoothstep(7.,38.,rxEdge(rxLocal)));
  // Close the eyelids over the protruding lids and iris. Preserve triangle order
  // while the lids meet. Fade the change into the bridge and both cheeks.
  float lids=rxDepth(rxLocal)+5.3-.13*rxLocal.y-.0006*rxLocal.y*rxLocal.y;
  k*=smoothstep(-1.15,-.7,orbital.x+.5*smoothstep(-.69,.03,orbital.y));
  transformed.z=mix(transformed.z,lids*.001,k*.974);
 }
 // Shift the original iris and its highlights together, pinned at the orbital rim.
 // Units match the measured aperture of each resident, including the asymmetric eyes.
 if(rxLocal.z>48.&&abs(rxLocal.x)<213.&&abs(rxLocal.y)<148.){
  vec2 g=rxEye(rxLocal)/vec2(rxEyes.w,rxFit.x);
  float surfaceWeight=1.-smoothstep(17.,44.,abs(rxLocal.z-rxDepth(rxLocal)));
  float moveEye=(1.-smoothstep(.35,.95,length(g)))*surfaceWeight*(1.-smoothstep(.0,.72,rxState.x));
  moveEye*=rxForelock(rxLocal)*(1.-smoothstep(-12.,1.,rxEdge(rxLocal)));
  transformed.xy+=moveEye*vec2(rxEyes.w,rxFit.x)*vec2(.153,.116)*rxLook.xy/600.;
  transformed.y+=surfaceWeight*rxLook.w*clamp(g.y,-1.,1.)*(1.-smoothstep(.72,1.23,length(g)))*.0048*(1.-rxState.x);
  vec2 q=(rxEye(rxLocal)-vec2(0.,94.))/vec2(79.,35.);
  float lift=(1.-smoothstep(.22,.97,length(q)))*(1.-smoothstep(5.,19.,rxLocal.z-rxDepth(rxLocal)));
  transformed.y+=lift*rxLook.z*(.008-.013*clamp(q.x,-.72,.72));
 }
 if(rxLocal.z>110.&&abs(rxLocal.x)<163.){
  vec2 lip=vec2(rxLocal.x-rxMouth.x,rxLocal.y+rxMouth.y);
  bool wide=rxFit.w==2.;
  // Pull the original mouth's corners and move the lower lip with the voice.
  vec2 d=lip/(wide?vec2(54.,39.):vec2(37.,32.));
  float m=1.-smoothstep(.23,1.,length(d));
  float smile=rxMouth.z;
  float vowel=rxMouth.w;
  transformed.x+=m*clamp(lip.x,-7.,7.)*(wide?.18:.91)*smile/600.;
  float jaw=clamp(lip.y,-6.,4.)*(vowel-(wide?.11:.16)*smile);
  transformed.y+=m*(jaw+(smoothstep(.4,wide?29.:9.,abs(lip.x))-.33)*(wide?6.:7.6)*smile)/600.;
  // Small upward gaze, centre-weighted to pin the canthi and hair.
  vec2 iris=rxEye(rxLocal)/vec2(rxEyes.w,rxFit.x);
  float gaze=(1.-smoothstep(.30,1.03,length(iris)))*(1.-smoothstep(18.,47.,abs(rxLocal.z-rxDepth(rxLocal))));
  transformed.y+=gaze*rxState.w*.006*(1.-rxState.x);
  vec2 arch=(rxEye(rxLocal)-vec2(0.,94.))/vec2(88.,41.);
  float brow=(1.-smoothstep(.32,1.,length(arch)))*(1.-smoothstep(6.,21.,rxLocal.z-rxDepth(rxLocal)));
  transformed.y+=brow*(5.5*rxState.w+2.5*smile-2.*rxState.x)/600.;
 }
 vec3 rxN=vec3(1.07*rxFit.z*rxLocal.x,.085+.00074*rxLocal.y-.26*(1.-smoothstep(-73.,-32.,rxLocal.y)),1.);
 #ifdef USE_SKINNING
   rxN=mat3(skinMatrix)*rxN;
 #endif
 rxNormal=normalMatrix*rxN;
`

const lines=`
 uniform vec3 rxSkin;
 uniform vec3 rxLash;
 float rxStroke(vec2 p,vec2 a,vec2 b,float ra,float rb){
  vec2 v=b-a;
  float t=clamp(dot(p-a,v)/dot(v,v),0.,1.);
  return length(p-a-v*t)-mix(ra,rb,t);
 }
 float rxInk(float d,float aa){return 1.-smoothstep(-aa,aa,d);}
 float rxLid(float x){
  float t=rxState.x;
  float u=(x-3.)/46.;
  float happy=rxState.y;
  float arc=mix(-12.+10.*u*u+3.*u,9.-17.*u*u+2.*u,happy);
  return mix(41.-24.*u*u+2.*u,arc,t);
 }
 float rxRouge(vec2 p){
  vec2 q=(p-vec2(11.,-37.))/vec2(41.,19.);
  return exp(-dot(q,q));
 }
 vec3 rxExpression(vec3 local,vec3 base,float mask,float aa,out float cover){
  vec2 p=rxEye(local)*vec2(51./rxEyes.w,49./rxFit.x);
  float t=rxState.x;
  float edge=rxEdge(local);
  float y=rxLid(p.x);
  float u=(p.x-3.)/46.;
  float aperture=max(0.,1.-u*u*.94);
  float lower=mix(-41.+20.*u*u,y,t);
  float wing=smoothstep(35.,55.,p.x);
  float shut=max(smoothstep(-aa-1.,aa,p.y-y+1.),1.-smoothstep(-aa-.6,aa+1.8,p.y-lower-1.));
  shut=max(shut,max(wing,1.-smoothstep(-46.,-38.,p.x)));
  float coat=mask*shut*smoothstep(.021,.090,t);
  float light=1.025-.10*smoothstep(31.,76.,p.y);
  float fold=exp(-pow(abs(p.y-y-6.)/12.,2.));
  vec3 skin=mix(rxSkin*light,vec3(.68,.24,.20),.055*fold);
  vec3 temple=rxHair*mix(.53,.95,smoothstep(.5,9.,edge));
  temple*=.86+.14*smoothstep(-28.,0.,local.y);
  // Preserve hair fibres beyond the old eyelash tips.
  if(rxFit.w==1.||rxFit.w==3.||rxFit.w==5.)temple=mix(temple,base,smoothstep(.09,.22,base.b-base.r));
  vec3 c=mix(base,mix(skin,temple,smoothstep(-1.5,1.5,edge)),coat);
  float shine=rxState.w*aperture*(1.-shut);
  c*=1.+.19*shine;
  vec2 glint=p-vec2(13.*sign(local.x),-15.);
  float spark=1.-smoothstep(2.3,6.,abs(glint.x)+abs(glint.y)*.69);
  c=mix(c,vec3(1.,.98,.87),.93*shine*spark);
  float tint=rxRouge(p)*rxState.z*(1.-smoothstep(-27.,-3.,edge));
  tint*=max(1.-smoothstep(-49.,-29.,p.y),shut*smoothstep(.02,.12,t));
  c=mix(c,vec3(1.,.21,.20),.37*tint);
  float stripe=abs(mod(p.x-.39*p.y+1.,9.)-4.5);
  float stripes=rxInk(stripe-.75,aa)*(1.-smoothstep(12.,18.,abs(p.x-8.)))*(1.-smoothstep(3.,6.,abs(p.y+37.)));
  c=mix(c,vec3(.91,.089,.103),.53*stripes*tint);

  // The ink follows the upper lid continuously from the inner to outer canthus.
  float x=clamp(p.x,-41.,48.);
  float v=(x-8.)/52.;
  float thickness=mix(7.5,4.9,t);
  float width=max(.24,1.-.84*v*v)*thickness;
  float pencil=length(p-vec2(x,rxLid(x)))-width;
  float lift=mix(4.,9.,t)+4.*(1.-rxState.y)*t;
  float tip=rxLid(mix(46.,39.,rxState.y))+mix(-5.5,lift,rxState.y);
  tip=mix(rxLid(45.)+3.,tip,t);
  pencil=min(pencil,rxStroke(p,vec2(34.,rxLid(34.)),vec2(58.,tip),4.7,.09));
  pencil=min(pencil,rxStroke(p,vec2(27.,rxLid(27.)),vec2(42.,rxLid(29.)+mix(10.,-10.,(1.-rxState.y)*t)),3.3,.05));
  if(rxNap.x>0.){
   // Eye coordinates run outwards on both sides, so the two corners point
   // towards the nose. Collapse the V on itself to become a horizontal bar.
   float angle=rxNap.y;
   vec2 corner=vec2(-31.+5.*angle,-2.);
   float upper=rxStroke(p,corner,vec2(31.,-2.+23.*angle),5.5,4.3);
   float bottom=rxStroke(p,corner,vec2(31.,-2.-23.*angle),5.5,4.3);
   pencil=mix(pencil,min(upper,bottom),rxNap.x);
  }
  float ink=rxInk(pencil,aa)*smoothstep(.0,.035,t);
  float contour=rxInk(abs(p.y-lower)-.78,aa)*(1.-smoothstep(.43,1.,abs(u)));
  c=mix(c,vec3(.62,.27,.22),.25*contour*t*(1.-rxNap.x));
  vec3 lash=mix(rxLash,rxLash*3.2,.23*fold+.22*wing);
  cover=max(coat*(1.-.63*smoothstep(1.,14.,edge)),ink);
  return mix(c,lash,ink);
 }
`
const apply=`
 float rxCover=0.;
 float rxAA=clamp(fwidth(rxLocal.y)*.57,.62,4.);
 if(rxState.z+rxState.x>.001&&abs(rxLocal.y)<83.&&abs(rxLocal.x)<228.&&rxLocal.z>0.){
  vec2 rxD=rxEye(rxLocal)/vec2(rxEyes.w,rxFit.x);
  vec3 rxRGB=diffuseColor.rgb;
  float rxV=1.-smoothstep(.124,.238,max(rxRGB.r,max(rxRGB.g,rxRGB.b)));
  float rxEdgeDist=rxEdge(rxLocal);
  float rxBody=1.-smoothstep(-2.,8.,rxEdgeDist);
  float rxPeriphery=1.-smoothstep(.86,1.22,length(rxD-vec2(.04,.065)));
  float rxMiddle=1.-smoothstep(.65,1.03,abs(rxD.y-.38));
  float rxBand=smoothstep(-1.05,-.79,rxD.x)*(1.-smoothstep(.71,1.12,rxD.y))*rxMiddle;
  float rxCap=1.-smoothstep(1.,1.46,abs(rxD.x-.47));
  rxPeriphery=max(rxPeriphery,rxBand*rxCap);
  float rxWing=rxV*smoothstep(-1.04,-.80,rxD.x)*(1.-smoothstep(1.02,1.12,rxD.y));
  float wingBand=abs(rxD.y-(rxFit.w==1. || rxFit.w>4. ? .525 : .36));
  if(rxFit.w<.5){
   rxWing*=1.-smoothstep(2.,12.,rxEdgeDist)*smoothstep(.04,.3,wingBand);
  }else{
   rxWing=max(rxWing,smoothstep(.81,1.01,rxD.x)*(1.-smoothstep(.115,.29,wingBand))*(1.-smoothstep(11.,24.,rxEdgeDist)));
  }
  float crease=length((rxD-vec2(.07,.71))/vec2(.84,.45));
  rxPeriphery=max(rxPeriphery,1.-smoothstep(.78,1.43,crease));
  float rxWeight=max(rxSocket(rxLocal)*rxWing,rxPeriphery*rxBody*(1.-smoothstep(58.,80.,abs(rxLocal.z-rxDepth(rxLocal)))));
  rxWeight*=rxForelock(rxLocal);
  float rxCheek=(1.-smoothstep(39.,52.,abs(rxLocal.z-rxDepth(rxLocal))))*(1.-smoothstep(-18.,-9.,rxEdgeDist))*smoothstep(-1.25,-.82,rxD.x);
  // Feather into the cheek along its horizontal contour, away from both
  // the iris and the baked lower rim of the lashes.
  float rxWide=smoothstep(-1.65,-.76,rxD.y)*(1.-smoothstep(1.32,1.67,rxD.y));
  rxWide*=smoothstep(-1.49,-.82,rxD.x)*(1.-smoothstep(-14.,5.,rxEdgeDist));
  rxWide*=rxForelock(rxLocal)*(1.-smoothstep(35.,77.,abs(rxLocal.z-rxDepth(rxLocal))));
  float rxMask=max(rxWide,smoothstep(.07,.8,rxWeight));
  float cold=smoothstep(.008,.062,rxRGB.b-rxRGB.r);
  float warm=1.-smoothstep(.25,.39,rxRGB.b);
  float fringe=rxFit.w==0.?1.-smoothstep(.06,.21,rxRGB.r):
               (rxFit.w==2.||rxFit.w==7.?warm:cold);
  vec2 arc=rxEye(rxLocal);
  float inside=max(0.,-arc.x-6.);
  float roof=rxFit.w==2.||rxFit.w==7. ? 66. : (rxFit.w==0. ? 54. : 55.);
  float tip=roof-.013*inside*inside-.004*pow(max(0.,arc.x-5.),2.);
  tip=max(tip,arc.x>18.? (rxFit.w==7.?58.:49.) : 16.);
  float rootSafe=smoothstep(tip-2.,tip+1.,arc.y);
  float centre=1.-smoothstep(rxFit.w==7.?43.:28.,rxFit.w==0.?39.:(rxFit.w==7.?56.:50.),abs(rxLocal.x));
  float crown=rxFit.w==2.||rxFit.w==7. ? (1.-smoothstep(.285,.38,rxRGB.b))*smoothstep(.062,.24,rxRGB.r):fringe;
  float shields=fringe*rootSafe;
  if(rxFit.w<.5)shields*=smoothstep(47.,54.,arc.y);
  if(rxFit.w==2. || rxFit.w==7.){
   float isHair=1.-smoothstep(-.92,-.73,rxD.x);
   isHair=max(isHair,smoothstep(.52,.97,rxD.x));
   shields*=max(isHair,smoothstep(66.,73.,arc.y));
  }
  shields=max(shields,centre*crown*smoothstep(1.,15.,arc.y));
  if(rxFit.w==7.)shields=max(shields,centre*warm*smoothstep(.105,.34,rxRGB.r)*smoothstep(10.,23.,arc.y));
  rxMask*=1.-shields;
  // Do not drag the corners of Grok's wide smile into the lower lid.
  rxMask*=smoothstep(-1.07,-.78,rxD.x+.62*smoothstep(-.92,-.49,rxD.y));
  vec3 rxAlbedo=rxExpression(rxLocal,diffuseColor.rgb,rxMask,rxAA,rxCover);
  diffuseColor.rgb=mix(diffuseColor.rgb,rxAlbedo,max(rxMask,rxCheek));
  rxCover*=max(rxMask,rxCheek);
 }
 // Draw tears in the same bind-space as the lids. Continue past the eyelid
 // mask over the cheek, stopping before the jaw and the hairline.
 if(rxNap.w>.001&&rxLocal.z>65.&&rxLocal.y<0.&&rxLocal.y> -92.){
  vec2 p=rxEye(rxLocal)*vec2(51./rxEyes.w,49./rxFit.x);
  float h=-p.y-5.;
  float depth=1.-smoothstep(30.,59.,abs(rxLocal.z-rxDepth(rxLocal)));
  float cheek=(1.-smoothstep(-26.,-4.,rxEdge(rxLocal)))*depth;
  float g=clamp(rxNap.z*(rxLocal.x>0.?1.01:1.18),0.,1.);
  float end=58.*g;
  float x=p.x-(9.+.057*h+1.75*sin(h*.078));
  float radius=5.8+.85*cos(h*.12);
  float stream=max(abs(x)-radius,max(-h,h-end));
  vec2 bulb=vec2(x,(h-end)*.86);
  float film=min(stream,length(bulb)-7.6);
  float ink=rxInk(film-.65,rxAA)*smoothstep(-.5,3.,h)*cheek*rxNap.w;
  vec3 water=mix(vec3(.055,.35,.67),vec3(.29,.78,1.),rxInk(film+1.55,rxAA));
  float sparkle=rxInk(abs(x+2.25)-1.10,rxAA)*(1.-smoothstep(end-4.,end+1.,h));
  sparkle=max(sparkle,rxInk(length(bulb-vec2(1.65,-1.7))-2.25,rxAA));
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(water,vec3(.92,1.,1.),sparkle),ink*.96);
 }
`

export function reactionFace(body,i){
 const [y,left,right,width,height,z,curve,skin,lash]=fits[i]
 const state=new Vector4(),look=new Vector4(),nap=new Vector4(0,0,0,0)
 const lips=new Vector4([-.8,1,0,0,-3,1,-5,0][i],[62,60,69,64,65,63,68,67][i],0,0)
 const [edge,at,shape,hair]=temples[i]
 const uniforms={
  rxNap:{value:nap},rxLook:{value:look},rxMouth:{value:lips},rxTemple:{value:[edge,at,shape]},rxHair:{value:new Color(hair)},
  rxEyes:{value:new Vector4(y,left,right,width)},
  rxFit:{value:new Vector4(height,z,curve,i)},
  rxSkin:{value:new Color(skin)},rxLash:{value:new Color(lash)},rxState:{value:state}
 }
 const ready=new WeakSet()
 return (intensity=0,happy=0,warmth=intensity,spark=0,smile=0,vowel=0,snooze=null)=>{
  const a=body.userData.attention
  if(a)look.set(a.x,a.y,a.brow,a.widen)
  else look.set(0,0,0,0)
  const rest=a?.rest||0,affect=a?.smile||0
  state.set(Math.min(Math.max(intensity,rest),1),happy*(1-rest),Math.min(1,warmth+(a?.heat||0)),spark)
  lips.z=Math.min(1,smile+affect*(affect<0?1.9:1));lips.w=vowel
  if(snooze){
   const {closed,symbol,angle,length,tears}=snooze
   nap.set(symbol,angle,length,tears)
   look.multiplyScalar(1-closed)
   look.z-=angle*.68
   state.x=Math.max(state.x,closed)
   state.y*=1-closed
   state.z=Math.max(state.z,.23*closed+.27*angle)
   state.w*=1-closed
   lips.z*=1-closed
   lips.w*=1-closed
  }else nap.set(0,0,0,0)
  const m=body.material
  if(ready.has(m))return
  ready.add(m)
  const before=m.onBeforeCompile.bind(m)
  m.onBeforeCompile=(shader,renderer)=>{
   before(shader,renderer)
   Object.assign(shader.uniforms,uniforms)
   shader.vertexShader=shared+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+surface)
   shader.fragmentShader=shared+lines+shader.fragmentShader
    .replace('#include <color_fragment>','#include <color_fragment>\n'+apply)
    .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n if(rxCover>0.)normal=normalize(mix(normal,normalize(rxNormal),rxCover));')
  }
  m.customProgramCacheKey=()=> 'studio-lids-v4'
  m.needsUpdate=true
 }
}
