export function petPrefs(key,initial){
 try{const value=localStorage.getItem('forest.'+key);return value==null?initial:JSON.parse(value)}catch{return initial}
}
export function patrol(key,value){
 try{localStorage.setItem('forest.'+key,JSON.stringify(value))}catch{}
}
