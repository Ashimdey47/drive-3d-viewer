import assert from 'node:assert/strict'
import fs from 'node:fs'
const src=fs.readFileSync(new URL('../orbit-ground-329.js',import.meta.url),'utf8')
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
 const config={cell:s,smart:true,locks:{cell:true},edits:[],prior:true,rgb:true,cap:1250000,origin:[0,0,0],auto:true,extend:true,correct:true,zones:true,preview:200000,...cfg}
 let d;const self={}
 new Function('self','postMessage',src)(self,r=>{if(r.error)throw Error(r.error);if(r.done)d=r})
 await self.onmessage({data:{cfg:config,source}})
 const at=(x,y)=>Math.round((x-d.l)/s)+d.w*Math.round((d.t-y)/s)
 const z=(x,y)=>d.dtm[at(x,y)],q=(x,y)=>d.review.quality[at(x,y)]
 return {d,z,q,at}
}
const terrain={
 field:(x,y)=>[[12+x*.01,true]],
 hillside:(x,y)=>[[12+x*.35+y*.18,true]],
 mound:(x,y)=>[[12+4*Math.exp(-.008*(x*x+y*y)),true]],
 ridge:(x,y)=>[[12+Math.max(0,5-Math.hypot(x,y)*.44),true]],
 rolling:(x,y)=>[[12+1.2*Math.cos(x*.36)+.6*Math.cos(y*.25),true]],
 plants:(x,y)=>[[12+(Math.abs(x)<12&&Math.abs(y)<11?3:0),Math.abs(x)<12&&Math.abs(y)<11]],
 terrace:(x,y)=>[[12+(x>0?2:0),false]],
 steepSlope:(x,y)=>[[12+Math.min(2,Math.max(0,x*.82+1)),false]],
 wall:(x,y,u,v,dx,dy)=>Math.abs(u)<=2?[[15,false],[12+((dx+.13)/.26)*2,false]]:[[x<0?12:14,false]],
 gap:(x,y,u)=>Math.abs(u)<=2?null:[[x<0?12:14,false]],
 understory:(x,y)=>[[12+x*.05,false],[14+.1*Math.sin(y),true]],
}
for(const [name,f] of Object.entries(terrain)){
 const {d,z,q}=await run(f)
 const within=(v,t=.10)=>assert.ok(Math.abs(z(0,0)-v)<t,name+' centre '+z(0,0))
 if(name==='plants'){
  within(12);assert.equal(q(0,0),1);assert.ok(d.zones.rejected>2000)
  assert.ok(d.zones.estimated>2000)
 }else assert.equal(d.zones.rejected,0,name)
 if(name==='terrace'||name==='wall'){
  assert.ok(d.zones.edges>=80,name)
  assert.ok(Math.abs(z(-2,0)-12)<.08&&Math.abs(z(2,0)-14)<.08)
 }else assert.equal(d.zones.edges,0,name+' false edge')
 if(name==='gap')assert.ok(Number.isNaN(z(0,0)))
 if(['field','hillside','understory'].includes(name))within(12)
 if(name==='mound')within(16)
 if(name==='ridge')within(17,.4)
 if(name==='rolling')within(13.8)
 if(name==='steepSlope')within(13,.18)
}
const before=await run(terrain.plants,{zones:false})
assert.ok(!before.d.zones&&!before.d.breaks)
const continuous=await run(terrain.wall,{steps:false})
assert.equal(continuous.d.zones.edges,0)
const pinned=await run(terrain.plants,{edits:[[0,0,1,0,'level',11.5]]})
assert.equal(pinned.z(0,0),11.5);assert.equal(pinned.d.mask[pinned.at(0,0)],4)
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')
const block=html.slice(html.indexOf(' function steppedCell('),html.indexOf(' function terrain(d,origin){'))
const {steppedCell,steppedFaces}=new Function(block+';return {steppedCell,steppedFaces}')()
const cell=(breaks,dtm)=>steppedCell({breaks,dtm},0,1,2,3)
assert.equal(cell([2,0,0,0],[46,46,44,44]),null)
assert.equal(cell([2,2,0,0],[46,46,NaN,44]),null)
assert.deepEqual(cell([1,0,1,0],[46,44,46,44]),[0,2,3,1])
const quad=cell([2,2,0,0],[46,46,44,44])
assert.deepEqual(quad,[1,0,2,3])
const pos=new Float32Array(24),ids=new Uint32Array(18),srcIds=new Uint32Array(4)
pos.set([0,1,46,1,1,46,0,0,44,1,0,44])
steppedFaces(pos,ids,0,4,srcIds,4,quad)
assert.deepEqual([...pos.slice(12)],[1,.5,46,0,.5,46,0,.5,44,1,.5,44])
assert.deepEqual([...srcIds],quad)
assert.equal(Math.max(...ids),7)
console.log('Passed local terrain, vegetation, wall, unsupported gap, manual edit, switches and 3D break geometry.')
