// Fixed anchor points beside the circulation paths, in floor-plan order.
export const anchors=[
 ['档案室','窗边',-10.965,-6.001,0],['档案室','门边',-11.159,-1.624,Math.PI/2],
 ['卧室','床边',2.86,-5.56,-Math.PI/2],
 ['客厅','窗边',10.505,-5.997,0],['客厅','电视旁',11.049,-1.66,-Math.PI/2],
 ['餐厨','吧台旁',-7.964,1.608,0],
 ['工作间','左侧',-3.962,1.513,Math.PI/2],['工作间','右侧',3.956,1.514,-Math.PI/2],
 ['思考室','茶座旁',5.014,5.796,Math.PI/2],['思考室','画板旁',11.014,1.605,0]
]
export const items={plant:'绿植',light:'落地灯',shelf:'书架',stool:'软凳',vinyl:'唱片柜',vase:'花几',clear:'留空'}
export const layouts={
 原木:anchors.map(()=> 'plant'),
 夜读:['shelf','plant','light','light','vinyl','vase','shelf','light','plant','stool'],
 会客:['plant','vase','vase','vinyl','stool','stool','plant','plant','vase','light']
}
const within=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi
export function readPack(value){
 if(!value||value.schema!==1||!Array.isArray(value.slots)||value.slots.length!==anchors.length)throw Error('需要 10 个位置的家具布置文件')
 const pieces=value.pieces??[]
 if(!Array.isArray(pieces)||pieces.length>36)throw Error('单件家具最多 36 个部件')
 const list=pieces.map(row=>{
  if(!Array.isArray(row)||row.length!==8)throw Error('部件格式错误')
  const [shape,x,y,z,w,h,d,color]=row
  if(!['box','round','ball'].includes(shape)||![w,h,d].every(v=>within(v,.005,1.8))||
     !within(Math.abs(x)+w/2,0,.36)||!within(Math.abs(z)+d/2,0,.36)||!within(y,h/2-.00001,1.8-h/2+.00001)||
     typeof color!=='string'||!/^#[a-f0-9]{6}$/i.test(color))throw Error('请检查部件颜色及尺寸')
  return [...row]
 })
 if(value.slots.some(id=>typeof id!=='string'||!Object.hasOwn(items,id)&&!(list.length&&id==='custom')))throw Error('未知的家具')
 return {schema:1,slots:[...value.slots],pieces:list}
}
