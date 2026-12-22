import * as T from 'three'
import {workRhythm} from './reach.js'
import {localWeather} from './routine.js'

const modes={sun:0,rain:1,snow:2,wind:3}
// All precipitation stays in a band outside the end walls. In a cutaway view
// the near-side rain must also miss the camera's projection of the floor.
function garden(actors){
 const geom=new T.InstancedBufferGeometry(),plane=new T.PlaneGeometry(2,2)
 geom.index=plane.index; geom.setAttribute('position',plane.attributes.position)
 const count=980, seeds=new Float32Array(4*count)
 const rnd=Math.random
 for(let k=0;k<count;k++){
  const side=rnd()<.5?-1:1,horizontal=rnd()<.66
  const x=horizontal?(rnd()-.5)*28:side*(12.14+3.45*rnd())
  const z=horizontal?side*(7.02+3.16*rnd()):(rnd()-.5)*13.8
  seeds.set([x,z,rnd(),rnd()],4*k)
 }
 geom.setAttribute('spawn',new T.InstancedBufferAttribute(seeds,4))
 const uniforms={uTime:{value:0},uKind:{value:0},uNight:{value:0},pixel:{value:.02}}
 const m=new T.Mesh(geom,new T.ShaderMaterial({
  uniforms, transparent:true, depthWrite:false,
  vertexShader:`
   attribute vec4 spawn;
   uniform float uTime,uKind,uNight,pixel;
   varying vec2 disc;
   varying float alpha;
   varying float tint;
   void main(){
    bool rain=uKind==1.,sun=uKind==0.,wind=uKind==3.;
    float v=spawn.w,phase=6.28318*spawn.z;
    tint=v;
    float h=fract(spawn.z-uTime*(rain?1.39+v*.76:.16+v*.1));
    float breeze=sin(uTime*1.07+phase);
    vec3 p=vec3(spawn.x,sun?1.05+.63*breeze+v:h*4.17,spawn.y);
    if(wind){
     // Wind carries leaves along the outside face of each row of windows.
     float travel=uTime*(.92+v*1.05)+.47*sin(1.63*uTime+phase);
     if(abs(spawn.y)>6.96){
      p.x=mod(spawn.x+travel+15.,30.)-15.;
      p.z+=.26*breeze;
     }else{
      p.z=mod(spawn.y+travel+8.,16.)-8.;
      p.x+=.27*breeze;
     }
     p.y+=.22*sin(3.2*uTime+phase);
    }else if(rain){p.x+=.36*(1.-h);p.z+=.105*(1.-h);}
    else{p.x+=.44*cos(uTime*.78+phase);p.z+=.23*breeze;}
    vec3 eye=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
    vec2 foot=p.xz-p.y*eye.xz/max(.05,eye.y);
    vec2 limits=vec2(12.,6.96);
    vec2 outer=abs(p.xz)-limits, projected=abs(foot)-limits;
    alpha=smoothstep(.03,.22,max(outer.x,outer.y))*smoothstep(.06,.25,max(projected.x,projected.y));
    alpha*=sun?.7+.29*sin(uTime*1.7+phase):smoothstep(.0,.09,h)*(1.-smoothstep(.83,1.,h));
    alpha*=rain?.52:.85;
    vec4 q=modelViewMatrix*vec4(p,1.);
    float r=max(pixel*(sun?2.15:1.28),(sun?.055:.026)+v*.024);
    disc=position.xy;
    if(rain){
     vec2 d=(viewMatrix*vec4(-.086,1.,-.025,0.)).xy;
     d/=max(.09,length(d));
     q.xy+=d*position.y*(.09+.083*v)+vec2(d.y,-d.x)*position.x*max(pixel*.72,.007);
    }else if(wind){
     float a=1.9*uTime+phase,flip=.45+.55*abs(sin(3.*uTime+phase));
     mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
     q.xy+=spin*vec2(2.35,1.35*flip)*r*position.xy;
    }else q.xy+=r*position.xy;
    gl_Position=projectionMatrix*q;
   }`,fragmentShader:`
   uniform float uKind,uNight;
   varying vec2 disc;
   varying float alpha;
   varying float tint;
   void main(){
    float edge=dot(disc,disc);
    vec3 rgb=uKind==0.?vec3(1.,.81,.24):uKind==1.?vec3(.62,.8,1.):vec3(.96,.99,1.);
    float opacity=1.-smoothstep(.19,1.,edge);
    if(uKind==0.){
     rgb=mix(vec3(1.,.93,.73),vec3(1.,.85,.17),uNight);
     opacity=(.37*exp(-3.*edge)+.63*exp(-14.*edge))*(.7+.3*uNight);
    }
    if(uKind==1.)opacity*=.71-.28*disc.y;
    if(uKind==3.){
     float leaf=abs(disc.x)*abs(disc.x)+abs(disc.y);
     opacity=1.-smoothstep(.8,1.,leaf);
     rgb=mix(vec3(.23,.37,.09),vec3(.93,.46,.07),tint);
     rgb*=mix(1.,.46,uNight)*(.88+.25*smoothstep(-.08,.08,disc.y));
     rgb+=.16*(1.-smoothstep(.0,.065,abs(disc.y)));
    }
    gl_FragColor=vec4(rgb,alpha*opacity);
    #include <colorspace_fragment>
   }`
 }))
 m.name='窗外 · 林间微光与雨雪';m.frustumCulled=false;m.renderOrder=7
 actors.add(m)
 return (t,kind,night,scale,eco,hide)=>{
  m.visible=!hide
  geom.instanceCount=Math.floor([116,count,694,182][kind]*(eco?.39:1))
  uniforms.uTime.value=t;uniforms.uKind.value=kind;uniforms.pixel.value=scale;uniforms.uNight.value=night
 }
}

function soundscape(){
 const ctx=new AudioContext({latencyHint:'playback'})
 const master=ctx.createGain()
 master.gain.value=0;master.connect(ctx.destination)
 const synth=(duration,fn)=>{
  const b=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate)
  const data=b.getChannelData(0)
  let low=0,high=0
  for(let k=0;k<data.length;k++){
   const t=k/ctx.sampleRate,noise=2*Math.random()-1
   low+=(noise-low)*.052;high+=(noise-high)*.42
   data[k]=fn(t,noise,low,high)*Math.min(1,t*1400,(duration-t)*500)
  }
  return b
 }
 const {sin,exp,PI}=Math
 const key=synth(.078,(t,n,l,h)=>(h*.46+sin(1320*t)*.25)*exp(-66*t)+(t>.018?.47*(n-h)*exp(-200*(t-.018)):0))
 const pages=synth(.41,(t,n,l,h)=>(h-l)*sin(PI*t/.41)**2*(.56+.27*sin(t*36)+.15*sin(t*159)))
 const step=synth(.12,(t,n,l,h)=>(l+sin(662*t)*.19)*exp(-31*t))
 const rain=synth(4.2,(t,n,l,h)=>(l*.69+h*.21+n*.036)*(.87+.09*sin(t*6)+.04*sin(t*17)))
 const drops=ctx.createBufferSource(),level=ctx.createGain()
 drops.buffer=rain;drops.loop=true;level.gain.value=0;drops.connect(level);level.connect(master);drops.start()
 const wind=ctx.createBufferSource(),gusts=ctx.createGain()
 wind.buffer=synth(7,(t,n,l,h)=>l*(.32+.13*sin(t*3.1)+.11*sin(t*1.13)))
 wind.loop=true;gusts.gain.value=0;wind.connect(gusts);gusts.connect(master);wind.start()
 function play(b,g,pan){
  const source=ctx.createBufferSource(),gain=ctx.createGain(),panner=ctx.createStereoPanner()
  source.buffer=b;source.playbackRate.value=.85+.32*Math.random()
  gain.gain.value=g;panner.pan.value=T.MathUtils.clamp(pan*.72,-.91,.91)
  source.connect(gain);gain.connect(panner);panner.connect(master);source.start()
 }
 const nextKey=[],turning=[],nextFoot=[],v=new T.Vector3()
 let budget=0
 function tick(t,people,cam){
  if(ctx.state!=='running'||ctx.currentTime<budget)return
  for(const u of people){
   const {i,here,seat,trip}=u
   if(!here||u.sleep>.5||u.chatWith!=null||u.dozing)continue
   let clip,g
   if(trip){
    if(u.wait>0||u.idlePause>0||u.seat>.2||t<(nextFoot[i]??0))continue
    nextFoot[i]=t+(u.working?.218:.322);clip=step;g=.046
   }else if(here.type==='code'&&seat>.72){
    if(['wait','test','trouble'].includes(u.workAction)||u.coffeeUntil>t||t-u.stretchAt<3)continue
    if(t<(nextKey[i]??0))continue
    const rhythm=workRhythm(i,t)
    if(rhythm.review>.2)continue
    nextKey[i]=t+.092+Math.random()*(rhythm.pointer>.5?.51:.14)
    clip=key;g=.095
   }else if(['read','files','search','note'].includes(here.type)){
    const q=workRhythm(i,t).page>.12,flip=q&&!turning[i]
    turning[i]=q
    if(!flip)continue
    clip=pages;g=.071
   }else continue
   v.copy(u.top.position).project(cam)
   const volume=g/Math.max(1,Math.hypot(v.x,v.y)*1.5)
   if(volume<.008)continue
   play(clip,volume,v.x)
   budget=ctx.currentTime+.044
   break
  }
 }
 let pauseTimer
 return {tick,
  weather(kind){
   level.gain.setTargetAtTime(kind===1?.27:0,ctx.currentTime,.45)
   gusts.gain.setTargetAtTime(kind===3?.31:0,ctx.currentTime,.7)
  },
  pause(paused){
   clearTimeout(pauseTimer)
   master.gain.setTargetAtTime(paused?0:.74,ctx.currentTime,.025)
   if(paused)pauseTimer=setTimeout(()=>ctx.suspend().catch(()=>{}),150)
   else ctx.resume().catch(()=>{})
  }
 }
}

export function ambience({actors,people,cam,lighting}){
 const update=garden(actors)
 let selection='auto',nextWeather=0
 let kind=0,prev=-1,prevNight=-1,eco=false,pet=false,suspended=false,enabled=false,mixer
 function weather(){
  const name=selection==='auto'?localWeather(new Date()):selection
  kind=modes[name]??0
  document.body.dataset.weather=name
  mixer?.weather(kind)
 }
 function sync(){mixer?.pause(suspended||!enabled||document.hidden)}
 document.addEventListener('visibilitychange',sync)
 return {
  darkness(date=new Date()){
   const hr=date.getHours()+date.getMinutes()/60+date.getSeconds()/3600
   return 1-T.MathUtils.smoothstep(hr,5.6,7.6)+T.MathUtils.smoothstep(hr,17,19.5)
  },
  setWeather(value){
   selection=value
   weather()
  },
  setAudio(on){
   if(on&&!mixer){
    mixer=soundscape()
    mixer.weather(kind)
   }
   enabled=!!on;sync()
  },
  setEco(on){eco=!!on},
  setPet(on){pet=!!on},
  suspend(on){suspended=!!on;sync()},
  tick(t,dt,night,busy){
   if(selection==='auto'&&t>=nextWeather){nextWeather=t+10;weather()}
   const n=Math.round(night*512)/512,dirty=prevNight!==n||kind!==prev
   if(dirty){
    lighting(n,['sun','rain','snow','wind'][kind])
    prev=kind;prevNight=n
   }
   update(t,kind,n,(cam.right-cam.left)/Math.max(320,innerWidth),eco,pet)
   if(enabled&&!suspended&&!document.hidden&&dt>0)mixer.tick(t,people,cam)
   return dirty
  }
 }
}
