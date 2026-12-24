import {generateKeyPairSync,createPrivateKey,createPublicKey} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {join,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'

// Offline publisher only. Never ship this script or signing material to clients.
if(process.platform!=='win32'||!isAbsolute(process.env.LOCALAPPDATA||''))throw Error('请在 Windows 发布账户下运行。')
const root=fileURLToPath(new URL('../',import.meta.url))
const store=join(process.env.LOCALAPPDATA,'AI Apartment Publisher')
const pub=join(root,'desktop','update-public.txt')
const secret=join(store,'release.key')
const pin=key=>key.export({type:'spki',format:'pem'}).trim()
function protect(data,init){
 const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 const cmd="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; "+
  '$s=[Console]::OpenStandardInput(); $buf=New-Object IO.MemoryStream; $s.CopyTo($buf); '+
  '$b=[Security.Cryptography.ProtectedData]::'+(init?'Protect':'Unprotect')+
  '($buf.ToArray(),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); '+
  '[Console]::OpenStandardOutput().Write($b,0,$b.Length)'
 // Child is a private binary pipe. Never put key material in argv, env or logs.
 try{
  return execFileSync(ps,['-NoProfile','-NonInteractive','-Command',cmd],
   {input:data,windowsHide:true,stdio:['pipe','pipe','ignore']})
 }catch{throw Error('Windows 无法访问发布密钥，请使用原发布账户。')}
 finally{data.fill(0)}
}
if(process.argv[2]==='--init'){
 const exists=await readFile(pub).then(()=>true,e=>{if(e.code!=='ENOENT')throw e;return false})
 if(exists)throw Error('已有固定验签公钥。为避免旧客户端失去更新能力，取消创建。')
 const {privateKey,publicKey}=generateKeyPairSync('ed25519')
 const sealed=protect(privateKey.export({type:'pkcs8',format:'der'}),true)
 await mkdir(store,{recursive:true})
 await writeFile(secret,sealed,{flag:'wx',mode:0o600})
 await writeFile(pub,pin(publicKey)+'\n',{flag:'wx'})
 console.log('已生成发布公钥。私钥由本机 Windows 账户保护。')
}else{
 if(process.argv.length>2)throw Error('不支持额外参数。')
 const {createRelease}=await import('./update-release.mjs')
 const {version}=JSON.parse(await readFile(join(root,'package.json'),'utf8'))
 const installed=join(root,'dist','AI公寓','应用'), output=join(root,'dist','updates','v'+version)
 const expected=(await readFile(pub,'utf8')).trim()
 const shipped=(await readFile(join(installed,'resources','app','update-public.txt'),'utf8')).trim()
 const raw=protect(await readFile(secret),false)
 let key
 try{key=createPrivateKey({key:raw,type:'pkcs8',format:'der'})}finally{raw.fill(0)}
 if(pin(createPublicKey(key))!==expected||shipped!==expected)throw Error('发布签名身份不匹配。')
 const expectedFiles=JSON.parse(await readFile(join(root,'dist','portable-files.json'),'utf8'))
 await createRelease({installed,version,output,privateKey:key,expectedFiles})
 console.log('请将 dist/updates/v'+version+'/ 下的 update.bin 和 update.json 依次附加到相同版本的 GitHub Release。')
}
