import * as T from 'three'
import {material} from './kit'
import {renderPlan} from './budget'

// Merge static parts in local space. Preserve animated subtrees, maps and metallic finishes.
export function batch(root){
 root.updateWorldMatrix(true,true)
 const inv=root.matrixWorld.clone().invert(), sets=new Map()
 function visit(o){
  if(o.userData.dynamic||!o.visible)return
  if(o.isMesh&&!o.isInstancedMesh&&!Array.isArray(o.material)){
   const m=o.material,g=o.geometry
   const plain=m.isMeshStandardMaterial&&!m.map&&!m.transparent&&!m.emissive.getHex()&&!m.metalness&&!g.attributes.color&&!m.vertexColors&&m.side===0
   const key=plain?'solid':m
   if(!sets.has(key))sets.set(key,[])
   sets.get(key).push(o)
  }
  for(let child of o.children)visit(child)
 }
 visit(root)
 const mat=material(0xffffff,{vertexColors:true})
 for(const [k,items] of sets){
  if(items.length<2)continue
  const colored=k==='solid'||items[0].geometry.attributes.color
  let nv=0,ni=0
  for(const o of items){const g=o.geometry;nv+=g.attributes.position.count;ni+=g.index?.count??g.attributes.position.count}
  const pos=new Float32Array(3*nv), norm=new Float32Array(3*nv), uv=k==='solid'?null:new Float32Array(2*nv), col=colored?new Float32Array(3*nv):null, ix=nv<65536?new Uint16Array(ni):new Uint32Array(ni)
  const m=new T.Matrix4(),n=new T.Matrix3(),v=new T.Vector3()
  let vi=0,ii=0
  for(let o of items){
   m.multiplyMatrices(inv,o.matrixWorld);n.getNormalMatrix(m)
   let g=o.geometry,a=g.attributes,c=o.material.color,count=a.position.count
   for(let j=0;j<count;j++){
    let t=(vi+j)*3
    v.fromBufferAttribute(a.position,j).applyMatrix4(m).toArray(pos,t)
    if(a.normal)v.fromBufferAttribute(a.normal,j).applyNormalMatrix(n).toArray(norm,t)
    if(col){if(a.color)v.fromBufferAttribute(a.color,j).toArray(col,t);else c.toArray(col,t)}
    if(uv&&a.uv){uv[(vi+j)*2]=a.uv.getX(j);uv[(vi+j)*2+1]=a.uv.getY(j)}
   }
   let len=g.index?.count??count
   for(let j=0;j<len;j++)ix[ii++]=vi+(g.index?g.index.getX(j):j)
   vi+=count
   o.removeFromParent()
  }
  const g=new T.BufferGeometry()
  for(const [key,attr] of [['position',pos],['normal',norm],['uv',uv],['color',col]])if(attr)g.setAttribute(key,new T.BufferAttribute(attr,key==='uv'?2:3))
  g.setIndex(new T.BufferAttribute(ix,1))
  const o=new T.Mesh(g,k==='solid'?mat:k)
  o.castShadow=items[0].castShadow;o.receiveShadow=items[0].receiveShadow;o.renderOrder=items[0].renderOrder
  root.add(o)
 }
 return root
}

export function studio(canvas){
 const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'default'})
 const room=new T.Scene(), actors=new T.Scene(), cam=new T.OrthographicCamera(-14,14,8,-8,.2,100)
 gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFShadowMap
 gl.shadowMap.autoUpdate=false;gl.autoClear=false
 const key=new T.DirectionalLight(0xffe0af,2.75)
 key.position.set(8,14,-9);room.add(key,key.target)
 key.castShadow=true
 const sh=key.shadow;sh.radius=3.25;sh.mapSize.setScalar(Math.min(gl.capabilities.maxTextureSize,4096))
 Object.assign(sh.camera,{left:-16,right:16,top:15,bottom:-15,near:.2,far:50})
 sh.camera.updateProjectionMatrix();sh.normalBias=.013;sh.bias=-.00011
 const sky=new T.HemisphereLight(0xfff8f0,0xf9ccb2,1.64)
 const fill=new T.DirectionalLight(0xc8daff,.78);fill.position.set(-5,6,9)
 room.add(sky,fill)
 const aSky=sky.clone(),aKey=key.clone(),aFill=fill.clone()
 aKey.castShadow=false;aKey.position.set(-3,7,6);aFill.position.set(4,4,-4)
 actors.add(aSky,aKey,aFill)
 const backdrop=material(0xe4d7ca)
 const ground=new T.Mesh(new T.PlaneGeometry(500,500),backdrop)
 ground.position.y=-.48;ground.rotation.x=-Math.PI/2;ground.receiveShadow=false;room.add(ground)
 const worldBack=new T.Matrix4()
 const bg=new T.Color(0xeee0d1)
 const rt=new T.WebGLRenderTarget(2,2,{depthTexture:new T.DepthTexture(2,2),samples:Math.min(4,gl.capabilities.maxSamples)})
 rt.texture.colorSpace=T.SRGBColorSpace
 const uniforms={worldBack:{value:worldBack},bg:{value:bg},tex:{value:rt.texture},dep:{value:rt.depthTexture},range:{value:new T.Vector2()},night:{value:0},weather:{value:0}}
 // Orthographic depth lets us sample nearby surfaces in metres and restore exact depth for the moving figures.
 const comp=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms,depthFunc:T.AlwaysDepth,vertexShader:`
  varying vec2 vUv;
  void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
  `,fragmentShader:`
  varying vec2 vUv;
  uniform sampler2D tex,dep;
  uniform vec2 range;
  uniform float night,weather;
  uniform mat4 worldBack;
  uniform vec3 bg;
  float noise(vec2 st){return fract(52.982*fract(dot(st,vec2(.0671,.00583715))));}
  float gauss(float v){return exp(-v*v);}
  float windowGlow(vec3 p,float x,float z){
    float dx=p.x-x-.32*(p.z-z);
    return gauss(dx*.58)*gauss((p.z-z)*.36);
  }
  void main(){
    float z=texture2D(dep,vUv).x;
    vec3 c=texture2D(tex,vUv).rgb;
    vec3 p=(worldBack*vec4(2.*vUv-1.,2.*z-1.,1.)).xyz;
    float grain=noise(gl_FragCoord.xy)-.5;
    float a=0.;
    vec2 dir=vec2(cos(grain*.34),sin(grain*.34));
    mat2 rot=mat2(-.73737,.67549,-.67549,-.73737);
    for(int i=0;i<12;i++){
      float s=float(i+1)/12.;
      float r=.018+.48*s*s;
      vec2 off=dir*r/range;
      float d1=(z-texture2D(dep,vUv+off).x)*99.8;
      float d2=(z-texture2D(dep,vUv-off).x)*99.8;
      float u=clamp(d1/r,-1.,1.)*(1.-smoothstep(.25,1.4,abs(d1)));
      float v=clamp(d2/r,-1.,1.)*(1.-smoothstep(.25,1.4,abs(d2)));
      a+=max(0.,u+v-.06)*.085;
      dir=rot*dir;
    }
    c*=1.-min(.78,a*1.03);
    vec2 outside=abs(p.xz)-vec2(12.93,7.93);
    if(p.y<-.429||z==1.){
     float l=length(max(vec2(0.),outside+vec2(.01,-.08)));
     c=bg*(.97-.22*exp(-2.6*l)-.18*exp(-7.*l))*(1.+grain*.02);
    }else{
     float w=windowGlow(p,-1.1,-5.1)+windowGlow(p,6.,-4.65)+.53*windowGlow(p,10.,-4.45)+.55*windowGlow(p,-8.4,3.75);
     float u=windowGlow(p,3.1,1.)+.59*windowGlow(p,-5.4,-.92);
     float sun=(1.-night)*(weather>0.?.29:1.); c*=.93+vec3(.235,.213,.166)*w*sun;
     float fstep=gauss(9.*(p.y-.007));
     float gleam=.7*gauss((p.z+.75)*4.)+.35*gauss((p.z-4.)*5.)+.5*gauss((p.z+3.31)*6.);
     c+=vec3(1.,.915,.757)*fstep*sun*(.064*(w+u)*1.12+.117*gleam)*(.89+grain*.31);
     c+=night*vec3(.14,.08,.037)*(gauss((p.z+2.65)*1.4)*gauss((p.x+8.)*1.27)+gauss((p.z-3.9)*.74)*gauss((p.x-10.42)*.83));
    }

    if(weather>0.&&p.y>-.429&&z<1.){
     float garden=smoothstep(.0,.23,max(abs(p.x)-11.98,abs(p.z)-6.93));
     if(weather>1.){
      vec3 n=cross(dFdx(p),dFdy(p));
      float cap=smoothstep(.32,.93,abs(n.y)/max(.0000001,length(n)));
      c=mix(c,vec3(.74,.85,.99)*(1.-night*.723),garden*cap*(.67+.13*grain));
     }else c*=mix(vec3(1.),vec3(.62,.75,.91),garden);
    }
    c*=1.038-.20*dot(vUv-.5,vUv-.5);
    gl_FragColor=vec4(max(c,vec3(0.)),1.);
    gl_FragDepth=z;
    #include <colorspace_fragment>
  }`}))
 comp.frustumCulled=false
 // Cache the lit apartment after the expensive depth-based shading pass.
 // Restore its original depth, so desks and walls still occlude moving people.
 const background=new T.WebGLRenderTarget(2,2,{depthBuffer:false})
 background.texture.colorSpace=T.SRGBColorSpace
 const copy=new T.Mesh(comp.geometry,new T.ShaderMaterial({
  uniforms:{picture:{value:background.texture},dep:uniforms.dep},depthFunc:T.AlwaysDepth,
  vertexShader:comp.material.vertexShader,fragmentShader:`
   varying vec2 vUv;
   uniform sampler2D picture,dep;
   void main(){
    gl_FragColor=texture2D(picture,vUv);
    gl_FragDepth=texture2D(dep,vUv).x;
    #include <colorspace_fragment>
   }`
 }))
 copy.frustumCulled=false
 const ctx=gl.getContext(),dbg=ctx.getExtension('WEBGL_debug_renderer_info')
 const software=!!dbg&&/swiftshader|llvmpipe|basic render/i.test(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
 let shadowDirty=true,cached=false,suspended=false
 function resetShadow(){
  sh.map?.dispose();sh.map=null;shadowDirty=true
 }
 function suspend(){
  if(suspended)return
  suspended=true;cached=false
  // Keep the scene graph and materials for fast restore, release large GPU targets.
  rt.dispose();background.dispose();resetShadow()
  gl.setDrawingBufferSize(1,1,1)
  // dispose() only drops the GPU copies. Keep pixel sources, rig buffers
  // and compiled shader programs so Three.js can re-upload them on demand.
  const buffers=new Set(),maps=new Set()
  function collect(o){
   if(o.geometry?.attributes.position?.count>1000)buffers.add(o.geometry)
   if(!o.material)return
   for(const key of ['map','normalMap','bumpMap','metalnessMap','roughnessMap']){
    const tex=o.material[key]
    if(tex?.image?.width>=512)maps.add(tex)
   }
  }
  room.traverse(collect);actors.traverse(collect)
  for(const g of buffers)g.dispose()
  for(const tex of maps)tex.dispose()
  gl.renderLists.dispose()
 }
 function resize(quality='auto',small=false,limited=false){
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight)
  const plan=renderPlan({width:w,height:h,dpr:devicePixelRatio,quality,software,small,limited})
  const resolution=Math.min(gl.capabilities.maxTextureSize,plan.shadow)
  if(sh.mapSize.x!==resolution){
   resetShadow();sh.mapSize.setScalar(resolution)
  }
  const samples=Math.min(gl.capabilities.maxSamples,plan.samples)
  if(rt.samples!==samples){rt.dispose();rt.samples=samples}
  suspended=false;cached=false
  if(canvas.width!==Math.floor(w*plan.ratio)||canvas.height!==Math.floor(h*plan.ratio)||gl.getPixelRatio()!==plan.ratio)
   gl.setDrawingBufferSize(w,h,plan.ratio)
  rt.setSize(canvas.width,canvas.height)
  background.setSize(canvas.width,canvas.height)
 }
 function lighting(n,weather="sun"){
  uniforms.night.value=n;sky.intensity=1.68-n*.94;key.intensity=2.58-n*1.49;fill.intensity=.66+n*.12
  key.color.set(0xffe8c9).lerp(new T.Color(0x8995ec),n)
  sky.color.set(0xfff8f0).lerp(new T.Color(0xc1c6ff),n)
  bg.set(0xefe3d6).lerp(new T.Color(0x1e2536),n);backdrop.color.set(0xe6d7c7).lerp(new T.Color(0x31384e),n)
  aKey.intensity=1.83-.68*n;aSky.intensity=1.74-.77*n;aFill.intensity=1.18-.48*n
  uniforms.weather.value=weather==="rain"?1:weather==="snow"?2:0
  if(uniforms.weather.value){
   const rain=weather==="rain"
   sky.color.lerp(new T.Color(rain?0xc2dae9:0xe1efff),.46)
   key.color.lerp(new T.Color(0xc3ddff),.49)
   key.intensity*=rain?.61:.78
   sky.intensity*=rain?.94:1.11
   aSky.color.copy(sky.color)
   aKey.intensity*=rain?.91:.99
   bg.set(rain?0x9cadbd:0xdde9f1).lerp(new T.Color(rain?0x151d2d:0x364661),n)
  }else aSky.color.set(0xfff8f0)
  aSky.groundColor.set(0xffe5df);aKey.color.set(0xfff5ee).lerp(new T.Color(0xffc58b),n)
 }
 // In the tight desk portrait only, cut the foreground at the keyboard.
 // The six moving screen panels use the same cut in office.update().
 const foreground=[new T.Plane(new T.Vector3(0,0,1),0)]
 let lastCut=null
 function render(dirty,cut=null,moving=false){
  if(suspended)return
  if(dirty||shadowDirty||lastCut!==cut){
   lastCut=cut
   worldBack.multiplyMatrices(cam.matrixWorld,cam.projectionMatrixInverse)
   uniforms.range.value.set(cam.right-cam.left,cam.top-cam.bottom)
   gl.setRenderTarget(rt);gl.clear()
   gl.shadowMap.needsUpdate=shadowDirty
   if(cut!==null){foreground[0].constant=-cut;gl.clippingPlanes=foreground}
   gl.render(room,cam);shadowDirty=false
   if(cut!==null)gl.clippingPlanes=[]
   gl.setRenderTarget(null)
   cached=false
  }
  // Continuous orbit/zoom never pays the extra cache write.
  if(!moving&&!cached){
   gl.setRenderTarget(background)
   gl.render(comp,cam)
   gl.setRenderTarget(null)
   cached=true
  }
  gl.clear();gl.render(cached?copy:comp,cam);gl.render(actors,cam)
 }
 return {cam,room,actors,resize,lighting,render,suspend,gl,invalidate:()=>{shadowDirty=true}}
}
