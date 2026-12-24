import {anchors,items,layouts} from './layout-pack'
import {patrol} from './preferences'

const $=id=>document.getElementById(id)
const create=(tag,text)=>{
 const el=document.createElement(tag)
 el.textContent=text
 return el
}
const option=(key,value)=>{
 const el=create('option',value)
 el.value=key;return el
}
function choose(buttons,value){
 for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.value===value))
}
export function configureStudio({people,avatar,dismiss,decor,quality,setQuality,see,toast}){
 const root=document.createElement('aside')
 root.hidden=true;root.className='sheet';root.id='studioSettings'
 root.setAttribute('aria-label','自定义与系统')
 root.innerHTML=`
  <header><button id="backStudio" aria-label="返回公寓设置">‹</button><strong>自定义与系统</strong><button id="exitStudio" aria-label="关闭">×</button></header>
  <nav><button data-value="sysPane">桌面</button><button data-value="modelPane">住户造型</button><button data-value="homePane">家具布置</button></nav>
  <section id="sysPane">
   <h3>画质</h3>
   <div id="visualQuality" class="segments"><button data-value="auto">自动</button><button data-value="low">低</button><button data-value="medium">中</button><button data-value="high">高</button></div>
   <p>自动档根据窗口和帧率调整清晰度。最小化后暂停绘制，省电模式优先使用低画质。</p>
   <h3>桌面行为</h3>
   <div id="systemFlags"></div>
   <div class="version"><b id="currentVersion"></b><button id="queryVersion">检查更新</button></div>
   <p id="updateNote" role="status">仅检查或下载更新时连接 GitHub，安装前会请你确认。</p>
   <progress id="updateProgress" hidden aria-label="更新进度"></progress>
   <div id="updateActions">
    <button id="prepareUpdate" class="brand" hidden>下载并校验</button>
    <button id="applyUpdate" class="brand" hidden>应用更新</button>
    <button id="restartUpdate" hidden>重启安装</button>
    <button id="exitUpdate" hidden>退出时安装</button>
    <button id="getUpdate" hidden>发布页 ↗</button>
   </div>
  </section>
  <section id="modelPane" hidden>
   <h3>选择要换装的住户</h3>
   <div id="modelFaces"></div><div class="modelInfo"><strong id="modelName"></strong><span id="modelState"></span><button id="visitModel">近看 ↗</button></div>
   <p>从本机选择独立的 GLB 2.0 文件。原有头像和住户性格会保留，模型副本只保存在这台电脑。</p>
   <button id="addModel" class="wide brand">导入本地 GLB</button>
   <button id="resetModel" class="wide">恢复内置造型</button>
   <p>建议使用双臂略张、正面朝 +Z 的站姿。上限 32 MB、18 万顶点、25 万个三角面，贴图需内嵌。自动匹配动作可能有穿插，自定义造型无专属脸部表情。</p>
  </section>
  <section id="homePane" hidden>
   <h3>整屋布置</h3>
   <div id="layouts" class="segments"></div>
   <h3>选择房间和位置</h3>
   <div id="floorPlan"></div><div class="places"><select id="spot" aria-label="位置"></select><select id="fixture" aria-label="家具"></select></div>
   <p>10 个位置可自由搭配，保留走道和工位。修改后自动保存。</p>
   <div class="segments"><button id="loadPack">导入布置包</button><button id="savePack">导出 JSON</button></div>
   <input type="file" id="layoutFile" hidden accept=".json,application/json">
   <p>布置包只包含家具数据，可以分享，不含模型或工作记录。</p>
  </section>
  <output id="studioFeedback" aria-live="polite"></output>`
 document.body.append(root)
 const info=msg=>{$('studioFeedback').textContent=msg}
 const tabs=root.querySelectorAll('nav button')
 function tab(id){
  choose(tabs,id);info('')
  for(const p of root.querySelectorAll('section'))p.hidden=p.id!==id
  root.scrollTop=0
 }
 for(const b of tabs)b.onclick=()=>tab(b.dataset.value)
 $('backStudio').onclick=()=>$('lifePrefs').click()
 $('exitStudio').onclick=dismiss
 $('openStudio').onclick=()=>{
  dismiss();tab('sysPane');root.hidden=false
  window.cabin.options('get').then(sync)
 }
 const options=$('visualQuality').children
 choose(options,quality)
 for(const b of options)b.onclick=()=>{
  const value=b.dataset.value
  patrol('quality',value);choose(options,value);setQuality(value)
  info(document.body.classList.contains('eco')?'已保存，关闭省电后应用':'画质已更新')
 }
 const flags=[['notify','系统通知','待确认、出错、完成，只提示数量'],['closeToTray','关闭时收入托盘','从托盘菜单可彻底退出'],['launch','开机自启','仅支持已打包的 Windows 版'],['autoUpdate','每天检查新版本','启动后及每隔 24 小时检查一次']]
 function sync(s){
  if(!s){info('没有完成操作，请检查系统设置或网络后重试。');return}
  for(const [key] of flags){
   const btn=$('flag-'+key)
   btn.setAttribute('aria-checked',String(!!s[key]))
   if(key==='launch')btn.disabled=!s.loginAvailable
  }
  $('currentVersion').textContent='AI公寓 '+s.version
  if(s.update)showUpdate(s.update)
 }
 for(const [key,name,desc] of flags){
  const b=create('button','')
  b.id='flag-'+key;b.setAttribute('role','switch')
  const text=create('span',name);text.append(create('small',desc))
  b.append(text,create('i',''));$('systemFlags').append(b)
  b.onclick=async()=>{
   b.disabled=true;info('')
   try{sync(await window.cabin.options(key,b.getAttribute('aria-checked')!=='true'))}
   catch{info('设置失败，请稍后重试。')}finally{b.disabled=false}
  }
 }
 let updatePhase='idle'
 function showUpdate({phase,message,latest,kind,progress}){
  updatePhase=phase
  const valid=['available','retry'].includes(phase)
  const ready=phase==='ready',live=phase==='live',queued=phase==='queued'
  const query=$('queryVersion')
  query.disabled=ready||live||queued||['checking','preparing','applying','restarting'].includes(phase)
  query.textContent=phase==='checking'?'检查中…':'检查更新'
  const bar=$('updateProgress')
  bar.hidden=phase!=='preparing'
  let size=''
  if(progress?.total){
   bar.max=progress.total;bar.value=progress.received
   size=' · '+Math.floor(progress.received/progress.total*100)+'%'
  }else bar.removeAttribute('value')
  const text={
   idle:'仅检查或下载更新时连接 GitHub，安装前会请你确认。',
   checking:'正在检查 GitHub 发布版本…',current:'已是最新版本。',
   available:'发现 '+latest+'，签名有效。只下载变化的文件。',
   preparing:progress?.received===progress?.total?'正在比对和校验文件…':'正在下载 '+latest+size,
   ready:latest+' 校验通过。'+(kind==='restart'?'安装时会重启应用。':'现在应用，完全退出时完成安装。'),
   applying:'正在应用更新…',restarting:'正在启动更新助手…'
  }
  $('updateNote').textContent=message||text[phase]||''
  $('prepareUpdate').hidden=!valid
  $('prepareUpdate').textContent=phase==='retry'?'继续下载':'下载并校验'
  $('applyUpdate').hidden=!ready||kind==='restart'
  $('applyUpdate').textContent=kind==='text'?'更新台词':'刷新界面'
  $('restartUpdate').hidden=!ready&&!queued&&!live
  $('exitUpdate').hidden=!ready&&!queued
  $('exitUpdate').textContent=queued?'取消安排':'退出时安装'
  $('getUpdate').hidden=!['manual','retry','error','available','ready'].includes(phase)
 }
 window.cabin.onUpdate(showUpdate)
 for(const [id,action] of Object.entries({queryVersion:'check',prepareUpdate:'prepare',applyUpdate:'apply',
  restartUpdate:'restart',exitUpdate:'onExit',getUpdate:'download'})){
  $(id).onclick=async()=>{
   info('')
   try{sync(await window.cabin.options(action==='onExit'&&updatePhase==='queued'?'defer':action))}
   catch{info('操作未完成，请重试。')}
  }
 }
 let selected=6
 function card(){
  const u=people[selected]
  choose($('modelFaces').children,String(selected))
  $('modelName').textContent=u.name
  $('modelState').textContent=u.isCustom()?'本机造型':'内置造型'
 }
 for(const u of people){
  const b=create('button','')
  b.title=u.name;b.setAttribute('aria-label',u.name);b.dataset.value=String(u.i)
  b.append(avatar(u.i));b.onclick=()=>{selected=u.i;card();info('')}
  $('modelFaces').append(b)
 }
 card()
 tabs[1].onclick=()=>{card();tab('modelPane')}
 $('visitModel').onclick=()=>see(selected)
 async function replace(action){
  const u=people[selected],buttons=[$('addModel'),$('resetModel')]
  buttons.forEach(b=>b.disabled=true)
  info('正在处理造型…')
  try{
   const response=await window.cabin.wardrobe(action,u.i)
   if(!response){info('');return}
   if(response.error){info(response.error);return}
   const ok=await u.refreshCustom()
   card()
   info(action==='reset'?'已恢复 '+u.name+' 的内置造型':ok?u.name+' 的造型已更新':'模型无法显示，已保留当前造型。')
  }catch{toast('请检查模型文件后重试')}finally{buttons.forEach(b=>b.disabled=false)}
 }
 $('addModel').onclick=()=>replace('choose')
 $('resetModel').onclick=()=>replace('reset')

 let room='工作间'
 const spot=$('spot'),fixture=$('fixture')
 function refresh(){
  const pack=decor.get()
  choose($('layouts').children,Object.keys(layouts).find(name=>layouts[name].every((id,i)=>id===pack.slots[i]))||'')
  choose($('floorPlan').children,room)
  const was=spot.value
  spot.replaceChildren()
  anchors.forEach(([name,label],i)=>{if(name===room)spot.append(option(i,label))})
  if(was&&anchors[+was][0]===room)spot.value=was
  fixture.replaceChildren(...Object.entries(items).map(([key,text])=>option(key,text)))
  if(pack.pieces.length)fixture.append(option('custom','自制家具'))
  fixture.value=pack.slots[+spot.value]
 }
 for(const [label,slots] of Object.entries(layouts)){
  const b=create('button',label);b.dataset.value=label
  b.onclick=()=>{decor.apply({...decor.get(),slots});refresh();info('已应用「'+label+'」布置')}
  $('layouts').append(b)
 }
 for(const name of new Set(anchors.map(a=>a[0]))){
  const b=create('button',name);b.dataset.value=name
  b.onclick=()=>{room=name;refresh();info('')}
  $('floorPlan').append(b)
 }
 spot.onchange=refresh
 fixture.onchange=()=>{
  const slots=decor.get().slots.slice()
  slots[+spot.value]=fixture.value
  decor.apply({...decor.get(),slots});refresh();info(room+' · '+spot.selectedOptions[0].text+' 已更新')
 }
 $('savePack').onclick=()=>{
  const a=create('a','')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(decor.get(),null,2)],{type:'application/json'}))
  a.download='AI-Apartment-layout.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6000)
 }
 $('loadPack').onclick=()=>$('layoutFile').click()
 $('layoutFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  if(file.size>32768){info('请选择不超过 32 KB 的 JSON 文件');return}
  try{decor.apply(JSON.parse(await file.text()));refresh();info('布置已导入')}
  catch(err){info(err instanceof SyntaxError?'JSON 格式有误，未更改布置':err.message.slice(0,64))}
 }
 refresh()
}
