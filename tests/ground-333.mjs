import assert from 'node:assert/strict'
import fs from 'node:fs'
const src=fs.readFileSync(new URL('../orbit-ground-333.js',import.meta.url),'utf8')
async function run(f,cfg={},width=111,height=91){
 const pts=[],rgb=[]
 const s=.45
 for(let i=0;i<width;i++)for(let j=0;j<height;j++){
  const u=i-((width-1)>>1),v=j-((height-1)>>1)
  for(const dx of [-.13,0,.13])for(const dy of [-.13,0,.13]){
   const x=u*s+dx,y=v*s+dy
   const a=f(x,y,u,v,dx,dy)
   if(!a)continue
   for(const [z,g] of a){pts.push(x,y,z);rgb.push(...(g?[64,127,56]:[126,116,105]))}
  }
 }
 const source={arrays:[new Float32Array(pts)],colors:[new Uint8Array(rgb)]}
 const config={noiseBefore:true,noiseAfter:true,adaptive:true,cell:s,smart:true,locks:{cell:true},edits:[],prior:true,rgb:true,cap:1250000,origin:[0,0,0],auto:true,extend:true,correct:true,zones:true,preview:200000,...cfg}
 let d;const self={}
 new Function('self','postMessage',src)(self,r=>{if(r.error)throw Error(r.error);if(r.done)d=r})
 await self.onmessage({data:{cfg:config,source}})
 const at=(x,y)=>Math.round((x-d.l)/s)+d.w*Math.round((d.t-y)/s)
 const z=(x,y)=>d.dtm[at(x,y)],q=(x,y)=>d.review.quality[at(x,y)]
 return {d,z,q,at}
}
const trialTests={
 raised:(x,y,u,v)=>[[20+x*.015+(Math.abs(v)<=8?1.4:0),false]],
 walls:(x,y,u,v,dx,dy)=>Math.abs(v)===9?[[20+x*.015,false],[20+x*.015+.6,false],[21.4+x*.015,false]]:[[20+x*.015+(Math.abs(v)<9?1.4:0),false]],
 slope:(x,y,u,v)=>[[20+x*.015+Math.min(1.4,Math.max(0,1.4-(Math.abs(y)-3.6)*.4)),false]],
 roof:(x,y,u,v)=>[[20+x*.015+(Math.abs(v)<=8&&Math.abs(u)<34?4:0),false]],
 canopy:(x,y,u,v)=>[[20+x*.015+(Math.abs(v)<=8?2.5+Math.sin(u)*.35:0),Math.abs(v)<=8]],
}
for(const [key,f] of Object.entries(trialTests)){
 const {d,z,at}=await run(f,{prior:false,steps:true})
 let got=0,measured=0
 for(let j=-6;j<=6;j++)for(let i=-29;i<=29;i++){
  if(Math.abs(z(i*.45,j*.45)-21.4-.015*i*.45)<.09)got++
  if([1,5].includes(d.mask[at(i*.45,j*.45)]))measured++
 }
 if(key==='raised'||key==='walls'){
  assert.equal(measured,767);assert.equal(got,767);assert(d.zones.road>0);assert(d.zones.edges>200)
 }else if(key==='slope'){assert.equal(got,767);assert.equal(d.zones.edges,0)}
 else {assert.equal(measured,0);assert.equal(d.zones.road,0);assert(Math.abs(z(0,0)-20)<.06)}
 console.log(key,d.zones.road,d.zones.sharpSteps,d.zones.edges,z(0,0),got,measured)
}

const raised=(x,y)=>[[12+(y>0?1.5:0),false]]
const manual=await run(raised,{dense:false,ledge:false,edits:[[-16,0,2,0,'wall',{x:16,y:0,upper:13.5,lower:12,sign:-1}]]})
for(let x=-14;x<14;x++){
 assert(Math.abs(manual.z(x,.9)-13.5)<.001)
 assert(Math.abs(manual.z(x,-.9)-12)<.001)
 assert(manual.d.breaks[manual.at(x,0)]&2)
}
const brush=await run((x,y)=>[[12+.04*x+(x*x+y*y<14?.34:0),false]],{dense:false,ledge:false,edits:[[0,0,4.5,0,'cover',null]]})
assert.equal(brush.d.mask[brush.at(0,0)],3)
assert(Math.abs(brush.z(0,0)-12)<.05)
assert(Math.abs(brush.z(-10,0)-11.6)<.06)
for(let i=0;i<brush.d.low.length;i+=3)assert(Math.hypot(brush.d.low[i],brush.d.low[i+1])>=4.15)
const hill=await run((x,y)=>[[12+.05*x+2*Math.exp(-.02*(x*x+y*y)),true]])
assert.equal(hill.d.zones.wood,0)
const hist=await run(raised,{dense:false,ledge:false,edits:[]})
assert.equal(hist.d.zones.manual,0)
console.log("Passed wall marking, canopy brush, survey slope, green hill and clearing corrections")
