// A single synthetic triangle for local imports. Never export a built-in model.
export function sampleGlb(){
 const vertices=Buffer.from(new Float32Array([-.5,0,0,.5,0,0,0,1,0]).buffer)
 const json=JSON.stringify({
  asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'sample'}],
  meshes:[{primitives:[{attributes:{POSITION:0}}]}],
  buffers:[{byteLength:vertices.length}],bufferViews:[{buffer:0,byteLength:vertices.length}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-.5,0,0],max:[.5,1,0]}]
 })
 const data=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4))
 const header=Buffer.alloc(20),chunk=Buffer.alloc(8)
 header.write('glTF')
 header.writeUInt32LE(2,4)
 header.writeUInt32LE(28+data.length+vertices.length,8)
 header.writeUInt32LE(data.length,12)
 header.write('JSON',16)
 chunk.writeUInt32LE(vertices.length)
 chunk.write('BIN',4)
 return Buffer.concat([header,data,chunk,vertices])
}
