const $=id=>document.getElementById(id)
const native=window.cabin
const icons={
 pet:'M6 11Q3 10 4 7T7 7Q9 10 6 11M17 11Q14 10 17 7T20 8Q20 10 17 11M10 7Q7 3 10 3T10 7M14 7Q11 3 14 3T14 7M6 16Q12 6 18 16Q21 22 15 20Q12 19 9 20Q3 22 6 16Z',
 adjust:'M4 7h5m4 0h7M4 17h9m4 0h3M13 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 pin:'M8 3h8m-7 0v6l-4 5v1h14v-1l-4-5V3m-3 12v7',
 small:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1m8 8h6v5h-6z',
 restore:'M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6',
 minimize:'M5 12h14',maximize:'M5 5h14v14H5z',back:'M8 8V4h12v12h-4M4 8h12v12H4z', close:'M5 5l14 14M5 19 19 5',
 home:'M3 11 12 3l9 8M5 10v10h5v-6h4v6h5V10',more:'M4 12h.4m7.4 0h.4m7.4 0h.4',
 prev:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',
 people:'M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8M17 5a4 4 0 0 1 0 7m4 8v-1a4 4 0 0 0-3-4'
}
function tip(button,text){button.title=text;button.setAttribute('aria-label',text)}
function svg(name){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[name]+'"/></svg>'}
function button(id,name,text,caption=''){
 const b=document.createElement('button');b.id=id;tip(b,text)
 b.innerHTML=svg(name)+(caption?'<span>'+caption+'</span>':'')
 return b
}
const put=(node,text)=>{if(node.textContent!==text)node.textContent=text}
const bar=document.createElement('header')
bar.id='desktopBar'
bar.innerHTML='<img src="toolbar.png" width="22" height="22" alt=""><strong>AI公寓</strong><button id="miniStatus" title="打开工作动态"><i></i><span>休闲中</span></button><div id="grip"></div>'
const pin=button('stayAbove','pin','置顶 · Ctrl+Shift+P','置顶')
const mini=button('miniSwitch','small','小窗 · Ctrl+Shift+M','小窗')
const max=button('winMax','maximize','最大化')
bar.append(button('lifePrefs','adjust','公寓设置与住户手记','公寓设置'),button('petMode','pet','透明置顶桌宠','桌宠'),pin,mini,button('winMin','minimize','最小化'),max,button('winClose','close','关闭'))
document.body.prepend(bar)
for(const [id,cmd] of [['stayAbove','pin'],['miniSwitch','small'],['winMin','minimize'],['winMax','maximize'],['winClose','close']]){
 $(id).onclick=()=>native.command(cmd)
}
function update(s){
 if(!s)return
 pin.setAttribute('aria-pressed',s.pinned)
 pin.lastChild.textContent=s.pinned?'已置顶':'置顶'
 tip(pin,(s.pinned?'取消置顶':'置顶')+' · Ctrl+Shift+P')
 mini.innerHTML=s.compact?svg('restore')+'<span>大窗</span>':svg('small')+'<span>小窗</span>'
 tip(mini,(s.compact?'恢复大窗':'切换小窗')+' · Ctrl+Shift+M')
 const restore=s.maximized||s.fullscreen
 max.innerHTML=svg(restore?'back':'maximize');tip(max,restore?'还原':'最大化')
}
native.onChange(update);native.state().then(update)
window.addEventListener('keydown',e=>{
 if(!e.ctrlKey||!e.shiftKey||e.altKey||e.metaKey)return
 const action=({KeyP:'pin',KeyM:'small'})[e.code]
 if(!action)return
 e.preventDefault();e.stopImmediatePropagation()
 if(!e.repeat)native.command(action)
},true)
export const compact=()=>innerWidth<740||innerHeight<535
export function desktop({people,board,select,reset,dismiss,avatar,getFocus}){
 const strip=document.createElement('div')
 strip.id='miniStrip'
 const person=document.createElement('button');person.id='miniPerson'
 person.innerHTML='<strong></strong><span></span>'
 const status=$('miniStatus').lastChild
 const portraits=people.map((_,i)=>avatar(i))
 let speaker=-1,showing=-1
 strip.append(button('miniHome','home','查看全屋'),button('miniPrev','prev','上一位'),person,button('miniNext','next','下一位'),button('miniRoster','people','选择成员'),button('miniMore','more','小窗选项'))
 const sheet=document.createElement('aside')
 sheet.id='miniOptions';sheet.className='sheet';sheet.hidden=true
 document.body.append(strip,sheet)
 for(const [target,label] of [['auto','自动联动'],['work','全员工作'],['idle','全员休息'],['chatButton','公寓闲聊'],['moon','昼夜切换'],['pat','摸摸头'],['lifePrefs','公寓设置'],['playStory','小剧场'],['petMode','桌宠']]){
  const b=document.createElement('button')
  b.textContent=label;b.dataset.option=target
  const mode=document.querySelector('[data-mode="'+target+'"]')
  b.onclick=()=>{dismiss();if(target==='pat'&&getFocus()<0)select(showing);(mode||$(target)).click()}
  sheet.append(b)
 }
 $('miniHome').onclick=()=>{dismiss();reset()}
 $('miniStatus').onclick=()=>$('tasksButton').click()
 $('miniRoster').onclick=()=>$('members').click()
 $('miniMore').onclick=()=>{
  const hidden=sheet.hidden;dismiss()
  if(hidden){
   sheet.hidden=false
   for(const b of sheet.children){
    const m=document.querySelector('[data-mode="'+b.dataset.option+'"]')
    if(m)b.setAttribute('aria-pressed',m.getAttribute('aria-pressed'))
   }
  }
 }
 $('miniPrev').onclick=()=>select(((getFocus()<0?showing:getFocus())+7)%8)
 $('miniNext').onclick=()=>select(((getFocus()<0?showing:getFocus())+1)%8)
 person.onclick=()=>{if(showing>=0)select(showing)}
 const sizes=()=>{
  const small=compact()
  document.body.classList.toggle('compact',small)
  if(!small)sheet.hidden=true
 }
 sizes();window.addEventListener('resize',sizes)
 return (t,focus)=>{
  put(status,compact()?(board.busy.size?board.busy.size+' 人工作':'休闲中'):board.status)
  if(!compact())return
  const talks=$('speech').children
  const last=talks[talks.length-1]
  const talk=last&&(focus<0||+last.dataset.member===focus)?last:null
  speaker=talk?+talk.dataset.member:-1
  const ids=board.busy.size?Array.from(board.busy):[0,1,2,3,4,5,6,7]
  const i=focus>=0?focus:speaker>=0?speaker:ids[Math.floor(t/6)%ids.length]
  if(showing!==i){
   showing=i
   person.querySelector('.avatar')?.remove()
   person.prepend(portraits[i]);put(person.querySelector('strong'),people[i].name)
  }
  const text=speaker===i?talk.querySelector('span').textContent:board.stage(i)||people[i].state
  const copy=person.lastChild
  if(copy.textContent!==text){
   put(copy,text);tip(person,people[i].name+' · '+text+'  轻点跟随')
   person.classList.toggle('saying',speaker===i)
  }
 }
}
