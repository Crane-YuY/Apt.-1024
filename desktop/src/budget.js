// Budgets are in physical pixels. Keep small windows sharp without giving
// their offscreen targets the same resolution as a maximized apartment.
export function renderPlan({width,height,dpr,quality,software,small,limited}){
 const low=quality==='low',high=quality==='high'&&!limited,auto=quality==='auto'
 const reduced=low||(auto&&limited)
 const cap=reduced?980000:software?1540000:high?3700000:auto?2020000:2200000
 const ratio=Math.min(Math.max(1,dpr),reduced?1:small?1.45:high?1.8:auto?1.5:1.3,
  Math.sqrt(cap/Math.max(1,width*height)))
 return {
  ratio,
  shadow:reduced||small&&width*height<320000?1024:high&&!small?4096:2048,
  samples:reduced?0:high&&!small?4:2
 }
}

export function frameDelay(quality,low,small,focused,limited){
 if(low)return 68
 if(!focused)return small?74:60
 if(small||quality==='medium'||limited)return 39
 return quality==='auto'?38:31
}
