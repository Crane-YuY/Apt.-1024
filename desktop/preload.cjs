'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('cabin',{
 banter:()=>ipcRenderer.invoke('cabin:banter'),
 onUpdate:cb=>ipcRenderer.on('cabin:update',(_,value)=>cb(value)),
 onBanter:cb=>ipcRenderer.on('cabin:banter',(_,rows)=>cb(rows)),
 mesh:(index,level)=>ipcRenderer.invoke('cabin:mesh',index,level),
 pet:(cmd,val)=>ipcRenderer.send('cabin:pet',cmd,val),
 bootPet:()=>ipcRenderer.invoke('cabin:pet:boot'),
 onPet:(topic,cb)=>{if(['through','over','cycle','companion','motion','layout','workboard','notice','suspended'].includes(topic))ipcRenderer.on('cabin:'+topic,(_,value)=>cb(value))},
 setSources:(ids,includeText)=>ipcRenderer.invoke('cabin:sources',ids,includeText===true),
 work:(action,arg)=>ipcRenderer.invoke('cabin:work',action,arg),
 openTask:key=>ipcRenderer.invoke('cabin:open-task',key),
 options:(action,value)=>ipcRenderer.invoke('cabin:options',action,value),
 wardrobe:(action,index)=>ipcRenderer.invoke('cabin:wardrobe',action,index),
 inbox:()=>ipcRenderer.invoke('cabin:inbox'),
 tasks:includeText=>ipcRenderer.invoke('cabin:tasks',includeText===true),
 state:()=>ipcRenderer.invoke('cabin:state'),
 onChange:callback=>ipcRenderer.on('cabin:state',(_event,data)=>callback(data)),
 command:cmd=>ipcRenderer.send('cabin:control',cmd)
})
