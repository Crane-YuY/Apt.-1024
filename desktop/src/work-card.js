// Deliberately render from counters and built-in portraits only. Never capture
// the app window: live text, other programs and user paths must stay private.
export const duration=ms=>{
 const s=Math.floor(ms/1000),m=Math.floor(s/60),h=Math.floor(m/60)
 return h?h+'时'+String(m%60).padStart(2,'0')+'分':m?m+'分'+String(s%60).padStart(2,'0')+'秒':s+'秒'
}
function portrait(i){
 const image=new Image()
 image.src=new URL('avatars/'+i+'.png',document.baseURI).href
 return image.decode().then(()=>image).catch(()=>null)
}
function prizes(period){
 return [
  ['done','交付达人',n=>n+' 项完成','大家在热身'],
  ['lateMs','深夜值班',duration,'准点下班'],
  ['naps','摸鱼冠军',n=>n+' 次打盹','全员清醒'],
  ['error','调试常客',n=>n+' 次失败','零失败']
 ].map(([field,label,format,empty])=>{
  const values=period.residents.map(r=>r[field])
  const max=Math.max(...values)
  const ids=max?values.flatMap((v,i)=>v===max?[i]:[]):[]
  return {label,ids,value:max?format(max):empty}
 })
}
export async function weekCard(period,names){
 const faces=await Promise.all(names.map((_,i)=>portrait(i)))
 const canvas=document.createElement('canvas')
 canvas.width=960;canvas.height=1110
 const ctx=canvas.getContext('2d')
 const ink='#273e36',sand='#fffbef',orange='#f6b65c',green='#335747'
 function box(x,y,w,h,r,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()
 }
 function text(value,x,y,size,color=ink,bold=true,align='left'){
  ctx.font=(bold?'700 ':'500 ')+size+'px "Segoe UI", "Microsoft YaHei", sans-serif'
  ctx.textBaseline='middle';ctx.textAlign=align;ctx.fillStyle=color
  ctx.fillText(value,x,y)
 }
 function face(i,x,y,r){
  if(!faces[i])return
  ctx.save();ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=sand;ctx.fill();ctx.clip()
  ctx.drawImage(faces[i],x-r+2,y-r+2,r*2-4,r*2-4);ctx.restore()
 }
 const awards=prizes(period),summary=[]
 box(0,0,960,1110,0,'#f6edd9')
 box(0,0,960,386,0,ink)
 // Draw the roof and apartment windows.
 ctx.strokeStyle=orange;ctx.lineWidth=5;ctx.lineCap='round';ctx.lineJoin='round'
 ctx.beginPath();ctx.moveTo(59,79);ctx.lineTo(83,60);ctx.lineTo(107,79);ctx.moveTo(66,76)
 ctx.lineTo(66,99);ctx.lineTo(100,99);ctx.lineTo(100,76);ctx.stroke()
 box(78,79,10,11,1,orange)
 text('AI公寓',123,82,36,sand)
 text(period.start.replaceAll('-','.')+'  —  '+period.end.replaceAll('-','.'),902,82,27,sand,false,'right')
 text('赛博牛马周报',54,191,80,sand)
 faces.forEach((_,i)=>face(i,79+72*i,310,42))
 text('全员集合',892,310,32,orange,true,'right')
 box(40,354,880,164,29,sand)
 const stats=[['完成',period.done],['失败',period.error],['打盹',period.naps],['工作时长',duration(period.activeMs)]]
 for(const [i,[label,value]] of stats.entries()){
  const x=[144,335,521,762][i]
  if(i)box([0,237,427,615][i],394,2,84,1,'#e7dfcd')
  text(value,x,413,i===3?36:50,green,true,'center')
  text(label,x,475,27,'#7a725e',false,'center')
  summary.push(label+value)
 }
 awards.forEach(({label,ids,value},i)=>{
  const x=40+(i%2)*450,y=540+Math.floor(i/2)*212
  const primary=ids[0],name=primary==null?'暂无上榜':names[primary]+(ids.length>1?' 等'+ids.length+'人':'')
  box(x,y,430,193,26,sand)
  box(x+26,y+31,8,28,4,i%2?'#e08d40':'#568270')
  text(label,x+48,y+46,30,'#77654d')
  if(primary!=null)face(primary,x+75,y+121,49)
  else{text('—',x+75,y+121,48,'#c8b99d',false,'center')}
  text(name,x+145,y+101,33)
  text(value,x+145,y+148,27,green,false)
  summary.push(label+' '+name+' '+value)
 })
 text(period.done?'辛苦了，今晚早点收工。':'慢慢来，公寓一直亮着灯。',49,1019,36,ink)
 text('夜班 22:00 至 06:00   ·   同时运行的任务合并计时',50,1071,24,green,false)
 canvas.setAttribute('role','img')
 canvas.setAttribute('aria-label','赛博牛马周报，'+summary.join('，'))
 return canvas
}
export async function downloadCard(canvas,period){
 const blob=await new Promise((resolve,reject)=>{
  canvas.toBlob(b=>b?resolve(b):reject(Error('PNG unavailable')),'image/png')
 })
 const a=document.createElement('a')
 const url=URL.createObjectURL(blob)
 a.href=url;a.download='AI公寓-赛博牛马周报-'+period.start+'.png'
 document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),30000)
}
