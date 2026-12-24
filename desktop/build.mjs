import {banter} from './src/banter.js'
import {build} from 'esbuild'
import models from './models.cjs'
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join,basename} from 'node:path'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const dest='../dist/app'
const {version,name}=JSON.parse(await readFile('../package.json','utf8'))
const ids=JSON.parse(await readFile('residents.json','utf8'))
await build({absWorkingDir:process.cwd(),
 entryPoints:['src/main.js'],define:{__APARTMENT_PACKED__:'true'},format:'iife',bundle:true,minify:true,
 loader:{'.jpg':'file','.png':'file'},assetNames:'scene/[name]',
 outdir:dest,entryNames:'renderer',legalComments:'inline',
})
const css=(await Promise.all(['style','tasks','leisure','desktop','companion','addons','settings'].map(file=>readFile('src/'+file+'.css','utf8')))).join('\n')
const policy="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-src 'none'"
const html=(await readFile('src/page.html','utf8'))
 .replace('<style>/*style*/</style>', '<link rel="stylesheet" href="style.css">')
 .replace('<script>/*script*/</script>','<script src="renderer.js"></script>')
 .replace('<meta charset="utf-8">','<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'">')
await writeFile(join(dest,'index.html'),html)
await writeFile(join(dest,'style.css'),css)
await writeFile(join(dest,'banter.json'),JSON.stringify(banter))
await mkdir(join(dest,'avatars'),{recursive:true})
for(const [i,id] of ids.entries()){
 await copyFile('avatars/'+i+'.png',join(dest,'avatars',i+'.png'))
 const folder=join(dest,'assets',id)
 await mkdir(folder,{recursive:true})
 for(const leaf of models.leaves){
  const file=leaf+'.enc'
  const bytes=await readFile(join('../assets',id,file))
  await models.unseal(id,leaf,bytes)
  await writeFile(join(folder,file),bytes)
 }
}
await copyFile('models.cjs',join(dest,'models.cjs'))
const runtime=['preload.cjs','shell.cjs','companion.cjs','services.cjs','updater.cjs','update-core.cjs','update-public.txt','custom-model.cjs','work-log.cjs','assign.cjs','icon/apartment.ico','icon/apartment.png','icon/toolbar.png','tasks.mjs','source-hub.mjs','antigravity.mjs','buddy-zcode.mjs','dsh-claude.mjs','custom.mjs','任务接入.md','同人梗出处.md','residents.json','../LICENSE','../ASSETS-LICENSE.md','../THIRD_PARTY_NOTICES.md']
for(const f of runtime)await copyFile(f,join(dest,basename(f)))
await copyFile('../node_modules/three/LICENSE',join(dest,'THREE-LICENSE.txt'))
await writeFile(join(dest,'package.json'),JSON.stringify({name,productName:'AI公寓',version,main:'shell.cjs'},null,2))
console.log('已构建AI公寓 '+version+'，共 '+ids.length+' 位成员。')
