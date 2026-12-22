import {petPrefs,patrol} from './preferences'
const $=id=>document.getElementById(id)
const put=(id,s)=>{if($(id).textContent!==s)$(id).textContent=s}
export function comfort({fx,people,board,chatter,avatar,select,watchStory,getFocus,dismiss,toast,resize}){
 const sheet=document.createElement('aside')
 sheet.className='sheet';sheet.id='comfort';sheet.hidden=true
 sheet.setAttribute('aria-label','公寓设置')
 sheet.innerHTML=`
 <div class="line"><strong>公寓设置</strong><button id="fromComfort">任务来源</button><button id="closeComfort" title="关闭" aria-label="关闭">×</button></div>
 <div class="choice" id="sunlight"><span>光线</span><button data-val="local">随本机</button><button data-val="day">白天</button><button data-val="night">夜晚</button></div>
 <div class="choice" id="weather" title="本地模拟天气"><span>窗外</span><button data-val="auto">自动</button><button data-val="wind">风</button><button data-val="sun">晴天</button><button data-val="rain">下雨</button><button data-val="snow">飘雪</button></div>
 <div class="line toggles"><button id="audioMode">环境音</button><button id="ecoMode">省电</button><button id="followMode" title="镜头轮流跟随工作中的成员，手动操作后暂停">跟随工作</button></div>
 <div class="line toggles"><button id="napAuto" title="工作时偶尔在电脑前打个盹，真实任务不受影响">偶尔打盹</button><button id="napTry" title="没有工作任务时会临时演示上班，结束后恢复原模式">打盹演示 ▷</button></div>
 <button id="openStudio">自定义与系统 <span>画质 · 模型 · 家具 · 提醒 ›</span></button>
 <div class="line"><strong>住户手记</strong><button id="playStory">小剧场 ▷</button></div>
 <div class="line" id="housemates"></div>
 <div class="line"><b id="friendName"></b><span id="feeling"></span><button id="visit">去看看 ↗</button></div>
 <div class="metrics"><label>精力 <meter min="0" max="100" id="stamina"></meter><small id="energyVal"></small></label><label>亲密 <meter min="0" max="100" id="bond"></meter><small id="bondVal"></small></label></div>
 <p id="today"></p>
 <details id="diary"><summary>朋友与回忆</summary><p id="closeFriends"></p><ul id="recollections"></ul></details>
 <button id="toDesktop" title="进入透明置顶模式，拖动名字可移动">带到桌面</button>`
 document.body.append(sheet)
 const picked=(key,set,initial)=>{const v=petPrefs(key,initial);return set.includes(v)?v:initial}
 let light=picked('light',['local','day','night'],'local'),weather=picked('weather',['auto','sun','rain','snow','wind'],'auto')
 let eco=!!petPrefs('eco',false),auto=!!petPrefs('follow',false),audio=false,i=1
 let naps=!!petPrefs('deskNap',true)
 $('napAuto').onclick=()=>{naps=!naps;patrol('deskNap',naps);update()}
 let hold=0,due=0,tracking=-1,next=0,waiting=new Set()
 function update(){
  for(const [id,v] of [['sunlight',light],['weather',weather]])for(const b of $(id).querySelectorAll('button'))b.setAttribute('aria-pressed',v===b.dataset.val)
  for(const [id,v] of [['audioMode',audio],['ecoMode',eco],['followMode',auto],['napAuto',naps]])$(id).setAttribute('aria-pressed',v)
  document.body.classList.toggle('eco',eco)
 }
 function setLight(v){light=v;patrol('light',v);update()}
 for(const b of $('sunlight').querySelectorAll('button'))b.onclick=()=>setLight(b.dataset.val)
 for(const b of $('weather').querySelectorAll('button'))b.onclick=()=>{weather=b.dataset.val;patrol('weather',weather);fx.setWeather(weather);update()}
 $('ecoMode').onclick=()=>{eco=!eco;patrol('eco',eco);fx.setEco(eco);update();resize()}
 $('audioMode').onclick=()=>{try{fx.setAudio(!audio);audio=!audio;update()}catch{toast('无法启动环境音，请检查音频设备')}}
 $('followMode').onclick=()=>{auto=!auto;patrol('follow',auto);tracking=-1;hold=due=0;update()}
 $('closeComfort').onclick=dismiss
 function card(){
  const u=people[i],e=Math.round(u.energy)
  put('friendName',u.name);put('feeling',u.moodText+' · '+u.hobby)
  $('stamina').value=e;$('bond').value=u.affinity
  put('energyVal',String(e));put('bondVal',String(u.affinity))
  put('today',u.memory?'最近 · '+u.memory:'此刻 · '+u.state)
  const friends=Object.entries(u.friends||{}).sort((a,b)=>b[1]-a[1]).slice(0,3)
  put('closeFriends',friends.length?'常在一起 · '+friends.map(([id])=>people[id].name).join('、'):'还在认识新朋友')
  const notes=u.memories?.length?u.memories:['还没写下回忆，试试和住户互动。']
  const list=$('recollections')
  if(list.textContent!==notes.join(''))list.replaceChildren(...notes.map(line=>{
   const li=document.createElement('li');li.textContent=line;return li
  }))
  put('toDesktop','带 '+u.name+' 到桌面')
  for(const b of $('housemates').children)b.setAttribute('aria-pressed',+b.dataset.i===i)
 }
 for(const u of people){
  const b=document.createElement('button')
  b.dataset.i=u.i;b.title=u.name;b.setAttribute('aria-label',u.name);b.append(avatar(u.i))
  b.onclick=()=>{i=u.i;card()};$('housemates').append(b)
 }
 $('visit').onclick=()=>select(i)
 $('lifePrefs').onclick=()=>{
  const was=sheet.hidden;dismiss()
  if(was){
   if(getFocus()>=0)i=getFocus()
   card();sheet.hidden=false;sheet.scrollTop=0;$('lifePrefs').setAttribute('aria-expanded','true')
  }
 }
 $('playStory').onclick=()=>{dismiss();const msg=chatter.story();toast(msg)
  const lead=people.find(u=>u.episode?.lines?.[0]?.[0]===u.i)
  if(lead){watchStory(lead.episode);hold=performance.now()+65000}
 }
 function open(k,explicit=true){
  dismiss()
  if(!window.cabin.pet)return toast('请在桌面版开启桌宠')
  window.cabin.pet('open',{i:k,explicit,seats:board.seats()});toast('正在准备桌宠…')
 }
 $('toDesktop').onclick=()=>open(i)
 $('petMode').onclick=()=>open(getFocus()>=0?getFocus():board.busy.values().next().value??i,getFocus()>=0)
 window.addEventListener('storage',e=>{
  if(e.key?.startsWith('studio.bond.')){
   const u=people[+e.key.split('.').pop()]
   if(u&&Number(e.newValue)>u.affinity){
    u.affinity=Math.min(100,Number(e.newValue))
    u.memory='在桌面陪你工作'
   }
  }
 })
 update();fx.setWeather(weather);fx.setEco(eco)
 return {setLight,naps:()=>naps,shade:()=>light==='local'?fx.darkness():+(light==='night'),eco:()=>eco,
  manual(){hold=performance.now()+30000;tracking=-1},
  tick(now,reset,clock){
   if(!sheet.hidden&&now>next){card();next=now+400}
   if(!auto||now<hold||!sheet.hidden||['roster','miniOptions','guide','taskPanel','chatPanel','sourcePanel','fanShelf','studioSettings'].some(id=>!$(id).hidden))return
   const ids=[...board.busy]
   if(tracking>=0&&people[tracking].cueUntil>clock&&!board.busy.has(tracking))return
   const requests=new Set(ids.filter(i=>board.stage(i)?.startsWith('等待你')))
   const prompt=[...requests].find(i=>!waiting.has(i))
   waiting=requests
   if(prompt!=null){
    tracking=prompt;due=now+14500
    if(prompt!==getFocus())select(prompt,true)
    return
   }
   if(!ids.length){
    if(tracking>=0&&tracking===getFocus()&&now>due-10500){tracking=-1;reset(true)}
    return
   }
   if(!board.busy.has(tracking)||now>=due){
    const target=ids[(ids.indexOf(tracking)+1)%ids.length]
    tracking=target;due=now+14500
    if(target!==getFocus())select(target,true)
   }
  }
 }
}
