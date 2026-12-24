import {execFile} from 'node:child_process'
import {mkdir} from 'node:fs/promises'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'

export async function buildUpdater(pathToOutputExe){
 if(process.platform!=='win32')throw Error('更新助手需要在 Windows x64 上编译。')
 const source=fileURLToPath(new URL('./Updater.cs',import.meta.url))
 const output=resolve(pathToOutputExe)
 await mkdir(dirname(output),{recursive:true})
 const compiler=join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
 try{
  await promisify(execFile)(compiler,[
   '/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/langversion:5',
   '/reference:System.Runtime.Serialization.dll','/out:'+output,source,
  ],{windowsHide:true})
 }catch(error){
  throw Error('更新助手编译失败。'+(error.stdout||error.message),{cause:error})
 }
}
