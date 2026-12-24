'use strict'
const {randomBytes,subtle}=require('node:crypto')
const {readFile}=require('node:fs/promises')
const {join}=require('node:path')
const ids=require('./residents.json')
const leaves=Object.freeze(['room.glb','room.bin','close.glb','close.bin'])

// AIM1 | 16-byte salt | 12-byte nonce | ciphertext | 16-byte GCM tag.
// This material is public so the offline client works without a key service.
// Encryption discourages casual copying. It cannot prevent client-side extraction.
const magic=Buffer.from('AIM1')
const material=subtle.importKey('raw',Buffer.from('AI Apartment offline artwork v1'),'HKDF',false,['deriveKey'])

async function parameters(id,leaf,header){
 if(!ids.includes(id)||!leaves.includes(leaf))throw Error('无效的内置模型标识')
 const additionalData=Buffer.from(id+'/'+leaf)
 const key=await subtle.deriveKey({
  name:'HKDF',hash:'SHA-256',salt:header.subarray(4,20),info:magic
 },await material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 return [{name:'AES-GCM',iv:header.subarray(20,32),additionalData,tagLength:128},key]
}

async function seal(id,leaf,plain){
 const header=Buffer.concat([magic,randomBytes(28)])
 const cipher=await subtle.encrypt(...await parameters(id,leaf,header),plain)
 return Buffer.concat([header,Buffer.from(cipher)])
}

async function unseal(id,leaf,bytes){
 if(bytes.length<=48||!bytes.subarray(0,4).equals(magic))throw Error('内置模型格式无效')
 // WebCrypto returns an exact-sized ArrayBuffer only after authenticating the tag.
 return subtle.decrypt(...await parameters(id,leaf,bytes),bytes.subarray(32))
}

async function readMesh(directory,index,level){
 // Renderer requests only an index and a quality level, never a path.
 if(!Number.isInteger(index)||index<0||index>=ids.length||!['room','close'].includes(level))return null
 const id=ids[index]
 if(typeof id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(id))return null
 return Promise.all(['glb','bin'].map(async ext=>{
  const leaf=level+'.'+ext
  return unseal(id,leaf,await readFile(join(directory,id,leaf+'.enc')))
 }))
}
module.exports={leaves,seal,unseal,readMesh}
