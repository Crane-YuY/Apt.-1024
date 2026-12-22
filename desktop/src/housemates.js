// Personal preferences bias real outings, rather than reserving a specific room.
const traits=[
 ['收集旧书签','search','好奇','等下，我在给这一页夹书签。','你上回看的那本，我还留着。'],
 ['研究新甜点','coffee','满足','让我先闻闻今天的咖啡。','第一块小鲸鱼饼干留给你。'],
 ['给电影配音','watch','兴奋','暂停一下，反派也有中场休息。','坐这边，吐槽的最佳观影位。'],
 ['画手帐和配色','think','灵感涌现','脑子里的调色盘快转不动了。','手帐上给你留了一页，一起画吗？'],
 ['晒太阳补觉','sleep','慵懒','我只闭眼三秒……','靠枕给你一半，别定闹钟。'],
 ['找彩蛋和拍照','watch','雀跃','两个脑袋一起掉电了……','我拍到两道彩虹，你挑一道！'],
 ['手冲咖啡','coffee','惬意','我需要一次短短的咖啡休息。','这次我记得，你常坐靠窗那边。'],
 ['读诗写批注','read','入神','一句话读了三遍，该歇歇了。','听我念刚刚划线的那一句好吗？']
]
export function personality(i){
 const [hobby,favorite,content]=traits[i]
 let affinity=20,memories=[],friends={}
 try{
  const n=Number(localStorage.getItem('studio.bond.'+i))
  if(n>=20&&n<=100)affinity=n
  const entry=JSON.parse(localStorage.getItem('studio.diary.'+i))
  if(Array.isArray(entry?.memories))memories=entry.memories.filter(x=>typeof x==='string'&&x.length<=56).slice(0,4)
  for(const [key,value] of Object.entries(entry?.friends??{})){
   if(/^[0-7]$/.test(key)&&Number.isInteger(value)&&value>0)friends[key]=Math.min(99,value)
  }
 }catch{}
 return {hobby,favorite,content,energy:[81,86,92,78,52,97,85,74][i],affinity,
  moodText:content,memory:memories[0]||'',memories,friends,reminisce:null,episode:null,episodeMood:'',lastPatBond:-99}
}
// Only apartment events and numeric friendship counters are persisted.
function save(u){
 try{
  localStorage.setItem('studio.diary.'+u.i,JSON.stringify({memories:u.memories,friends:u.friends}))
 }catch{}
}
export const familiarity=(a,b)=>a.friends?.[b.i]||0
export function befriend(a,b){
 for(const [u,peer] of [[a,b],[b,a]]){
  const count=Math.min(99,familiarity(u,peer)+1)
  u.friends[peer.i]=count
  if(count===3||count===10||count===30){
   recall(u,'和'+peer.name+'一起留下了第 '+count+' 个回忆')
   u.reminisce='下次还和'+peer.name+'一起，已经说好了。'
  }
  save(u)
 }
}
export function recall(u,text,delta=0){
 if(u.memory!==text){
  u.memories=[text,...u.memories.filter(x=>x!==text)].slice(0,4);u.memory=text;save(u)
 }
 if(delta){
  u.affinity=Math.min(100,u.affinity+delta)
  try{localStorage.setItem('studio.bond.'+u.i,String(u.affinity))}catch{}
 }
}
export function mood(u,t,dt){
 const tired=u.energy<32
 const sleep=u.sleep>.5
 const fav=u.here.type===u.favorite
 const rate=u.dozing?.49:u.working?-.18:u.trip?-.12:sleep?1.2:u.seat>.5?.36:fav?.22:.09
 u.energy=Math.min(100,Math.max(0,u.energy+dt*rate))
 u.moodText=t-(u.patAt??-30)<2.8?(u.patStreak>=2?'炸毛':u.patKind===0?'害羞':'开心'):
  u.working?(tired?'有点累':'专注'):u.episodeMood||(sleep?'睡得香':u.chatWith!==null?'聊得投缘':
   tired?'犯困':u.trip?'散步':fav||u.here===u.home?u.content:'放松')
}
export function preferred(u,tours){
 const shortlist=tours.filter(([p])=>u.energy<35?p.seat:p.type===u.favorite||p.room===u.home.room)
 return shortlist.length&&Math.random()<.72?shortlist:tours
}
export function aside(u){
 if(u.reminisce){const text=u.reminisce;u.reminisce=null;return text}
 if(u.memories.length>1&&Math.random()<.18)return '想起来了，上次'+u.memories[1]+'。'
 if(u.energy<32)return traits[u.i][3]
 if(u.affinity>=32)return traits[u.i][4]
}
// Each event has a cause, response, resolution and a later recollection.
export const tales=[
 {title:'午夜开机声',cast:[5,4,7],spots:['bedside','pillow','foot'],
 lines:[[5,'锵锵！我给开机音配了个和声！','得意'],[4,'……怎么连梦里都在重启？','惊醒'],
 [5,'啊！忘开静音了。对不起，Kimi。','心虚'],[7,'没关系，最后三个音放慢一点，像摇篮曲。','安慰'],
 [5,'那我小声唱。哒……哒……','轻声哼唱'],[4,'这个版本……可以合并……呼。','安心']],
 memory:'把开机音改成了摇篮曲',after:'嘘，摇篮曲只剩最后三个音了。'},
 {title:'谁动了小鲸鱼',cast:[1,6,2],spots:['cook','host','side'],
 lines:[[1,'我做的鲸鱼饼干，怎么都没尾巴了？','疑惑'],[2,'证物不见了？建议先审咖啡师。','起哄'],
 [6,'等一下，杯沿挂着半条尾巴。','发现线索'],[2,'……好吧，我试过了，尾巴蘸奶最好吃。','心虚'],
 [1,'下回单烤一盘尾巴，给你当搅拌勺！','开心']],
 memory:'破了鲸鱼饼干失踪案',after:'尾巴蘸牛奶真的比直接吃香。'},
 {title:'不存在的第零页',cast:[0,7],spots:['cart','aisle'],
 lines:[[0,'目录说答案在第零页……','疑惑'],[7,'作者是不是也写代码？从零开始算。','好奇'],
 [0,'等等，封皮背面真有字！','惊喜'],[7,'“捡到这本书的人，记得吃晚饭。”','会心一笑'],
 [0,'那我把它归到生活指南。','满意']],
 memory:'在封皮背面找到了第零页',after:'今天有好好吃晚饭吗？第零页问的。'},
 {title:'片尾还有彩蛋',cast:[2,5,3],spots:['sofa','movie','channel'],
 lines:[[5,'片尾有两秒黑屏，肯定藏了彩蛋！','兴奋'],[2,'我看到了，三个黑眼圈很重的家伙。','起哄'],
 [3,'那是我们三个的倒影呀。','忍笑'],[5,'原来我们也参演了？','惊喜'],
 [2,'友情出演，片酬一桶爆米花。','得意']],
 memory:'在片尾客串了两秒钟',after:'记得看完字幕，我们最后才登场。'},
 {title:'给树影取名字',cast:[3,6],spots:['desk','colors'],
 lines:[[3,'窗边这种绿，色卡里怎么找不到？','苦恼'],[6,'把纸往左挪一点试试。','思考'],
 [3,'咦，是树叶的影子，风一吹又变了！','惊喜'],[6,'就叫它「稍等，正在刷新」。','得意'],
 [3,'好，旁边再画一枚刷新按钮。','灵感涌现']],
 memory:'给会动的树影取了名字',after:'今天的树影已经刷新好几次了。'},
 {title:'借来的五分钟',cast:[4,1],spots:['paper','side'],
 lines:[[4,'我能借你五分钟吗？我想再眯一下。','犯困'],[1,'成交。闹钟用烤箱的叮一声？','期待'],
 [4,'那到点了有面包领吗？','期待'],[1,'有，两片。要拿一个好梦来还。','开心'],
 [4,'我昨晚梦见你在云上烤棉花糖。','满足']],
 memory:'用一个好梦换了两片面包',after:'云朵烤到金黄就该翻面啦。'},
 {title:'侦探的正确答案',cast:[0,2],spots:['movie','sofa'],
 lines:[[2,'赌一杯茶，我在开场就知道凶手。','得意'],[0,'你暂停的时候，屏幕上写着「上次看到结局」。','怀疑'],
 [2,'这叫充分利用历史上下文。','心虚'],[0,'好，历史记录归档。茶要热的。','满意']],
 memory:'用播放记录侦破了悬案',after:'历史记录比侦探还诚实。'},
 {title:'折角里的小船',cast:[7,3,0],spots:['paper','side','view'],
 lines:[[7,'这本诗集缺了一页。','担心'],[3,'窗边有只纸船，船帆上写着诗！','惊喜'],
 [0,'背面盖了「废稿」，夹在书里的原件还在。','放心'],[7,'看来这首诗自己去旅行了。','欣慰'],
 [3,'我给它画一条河。','灵感涌现']],
 memory:'给纸船上的诗画了一条河',after:'今天那只小纸船漂到哪儿了？'},
 {title:'最后一块饼干',cast:[1,2,5],spots:['cook','side','paper'],
 lines:[[2,'最后这块，我先拿走喽！','得意'],[5,'等一下！我刚把它分成了三份。','认真'],
 [2,'哪三份？','疑惑'],[5,'你的、我的，还有 DeepSeek 的。','忍笑'],
 [1,'我这边又烤了一盘，别拿尺子量了。','开心']],
 memory:'把最后一块饼干分成了三份',after:'碎屑那一份，最后归了我。'},
 {title:'沙发保卫战',cast:[2,5,7],spots:['sofa','movie','channel'],
 lines:[[2,'沙发归我！昨天就在这里放了张纸条。','得意'],[5,'我也放了一张，上面写着永久续租。','起哄'],
 [7,'你们两个可以往中间挪一点吗？','认真'],[2,'哦，原来坐得下。','心虚'],
 [7,'电影开始啦。先把纸条撕了吧。','开心']],
 memory:'两张占座纸条换来了一场电影',after:'下次不占座了，坐在一起更暖和。'}
]
