// Optional. Export sizes from the supplied transparent PNG using Chrome's canvas.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {chromium} from 'playwright-core'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const tmp=path.resolve('.scratch')
await mkdir(tmp,{recursive:true})
process.env.TEMP=process.env.TMP=process.env.TMPDIR=tmp

// Store small icons as 32-bit BGRA DIBs with transparency masks for older
// shell views. Use native PNG storage for the large explorer views.
function dib(rgba,n){
 const maskStride=4*Math.ceil(n/32),maskOffset=40+n*n*4
 const out=Buffer.alloc(maskOffset+maskStride*n)
 out.writeUInt32LE(40,0)
 out.writeUInt32LE(n,4)
 out.writeUInt32LE(2*n,8)
 out.writeUInt16LE(1,12)
 out.writeUInt16LE(32,14)
 out.writeUInt32LE(n*n*4,20)
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const from=4*((n-y-1)*n+x),to=40+4*(y*n+x)
  out[to]=rgba[from+2]
  out[to+1]=rgba[from+1]
  out[to+2]=rgba[from]
  out[to+3]=rgba[from+3]
  if(!out[to+3])out[maskOffset+maskStride*y+(x>>3)]|=128>>(x&7)
 }
 return out
}

const sizes=[16,20,24,32,40,48,64,96,128,256]
const directory=Buffer.alloc(6+16*sizes.length)
directory.writeUInt16LE(1,2)
directory.writeUInt16LE(sizes.length,4)
let offset=directory.length
const blocks=[directory]
const browser=await chromium.launch({channel:'chrome',headless:true,artifactsDir:tmp})
try{
 const page=await browser.newPage()
 for(const [i,n] of sizes.entries()){
  const png64=(await readFile('ai-apartment.png')).toString('base64')
  const data=await page.evaluate(async({png64,n})=>{
   const source=new Image()
   source.src='data:image/png;base64,'+png64
   await source.decode()
   const canvas=size=>Object.assign(document.createElement('canvas'),{width:size,height:size})
   let image=source
   for(let z=n*4;z>=n;z>>=1){
    const layer=canvas(z),ctx=layer.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(image,0,0,z,z)
    image=layer
   }
   const pixels=image.getContext('2d').getImageData(0,0,n,n).data
   if(pixels[3]!==0 || pixels[4*((n/2)*n+n/2)+3]<250)throw Error('Invalid transparency')
   return {pixels:n<96?Array.from(pixels):[],png:image.toDataURL('image/png').split(',')[1]}
  },{png64,n})
  const png=Buffer.from(data.png,'base64')
  if(n===256)await writeFile('apartment.png',png)
  if(n===48) await writeFile('toolbar.png',png)
  const icon=n<96?dib(data.pixels,n):png
  const slot=6+16*i
  directory[slot]=directory[slot+1]=n%256
  directory.writeUInt16LE(1,slot+4)
  directory.writeUInt16LE(32,slot+6)
  directory.writeUInt32LE(icon.length,slot+8)
  directory.writeUInt32LE(offset,slot+12)
  blocks.push(icon)
  offset+=icon.length
 }
 await writeFile('apartment.ico',Buffer.concat(blocks))
 console.log('apartment.ico',offset,'bytes',sizes.join(', '))
}finally{await browser.close()}
