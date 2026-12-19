// Run with node tests/terrain-3231.mjs. Only synthetic coordinates are used.
import fs from 'node:fs'
import assert from 'node:assert/strict'
const source=v=>fs.readFileSync(new URL('../orbit-ground-'+v+'.js',import.meta.url),'utf8')
const w=153,h=143
const scale=(x,y)=>70+.14*x+.05*y
const at=(x,y)=>x+(h-1-y)*w
function cloud(kind){
 const points=[],rgb=[]
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const hole=x>=24&&x<=128&&y>=25&&y<=113
  const notch=x<19&&y>=55&&y<80
  if(notch||hole&&kind==='gap')continue
  points.push(x,y,scale(x,y)+(hole&&kind==='roof'?8:0))
  rgb.push(132,87,42)
 }
 return {arrays:[Float32Array.from(points)],colors:[Uint8Array.from(rgb)]}
}
async function run(version,kind,options={}){
 const events=[],self={}
 new Function('self','postMessage',source(version))(self,event=>events.push(event))
 const cfg={origin:[0,0,0],cell:1,auto:true,cap:1250000,preview:50000,edits:[],smart:false,locks:{},slope:.6,band:.15,window:4,fill:3,smooth:.65,prior:true,rgb:true,extend:true,...options}
 await self.onmessage({data:{source:cloud(kind),cfg}})
 const d=events.at(-1)
 assert.ok(d.done,d.error)
 return d
}
for(const kind of ['gap','roof']){
 const previous=await run('322',kind),patched=await run('3231',kind)
 assert.equal(previous.mask[at(76,70)],0)
 assert.equal(patched.mask[at(76,70)],3)
 assert.equal(patched.mask[at(6,64)],0)
 assert.equal(previous.groundN,patched.groundN)
 assert.equal(previous.otherN,patched.otherN)
 let closed=0
 for(let i=0;i<w*h;i++){
  if(previous.mask[i]){
   assert.equal(patched.mask[i],previous.mask[i])
   if(previous.mask[i]===1||previous.mask[i]>=4)assert.equal(patched.dtm[i],previous.dtm[i])
  }else if(patched.mask[i]){
   assert.equal(patched.mask[i],3)
   closed++
  }
  if(patched.mask[i]){
   const x=i%w,y=h-1-Math.floor(i/w)
   assert.ok(Math.abs(patched.dtm[i]-scale(x,y))<.001)
  }
 }
 assert.ok(closed>0)
 assert.equal(patched.closed,closed)
 assert.equal(patched.filled,previous.filled+closed)
 assert.equal(patched.uncertain,previous.uncertain+closed)
 for(let y=25;y<=113;y++)for(let x=24;x<=128;x++)assert.ok(patched.mask[at(x,y)])
 console.log(kind,closed,'extra review cells, surveyed heights unchanged')
}
for(const opts of [{fill:0},{extend:false}]){
 const a=await run('322','gap',opts),b=await run('3231','gap',opts)
 assert.deepEqual(a.mask,b.mask)
 assert.deepEqual(a.dtm,b.dtm)
 assert.equal(b.closed,0)
}
const controlled=await run('3231','flat',{edits:[[76,70,32,0,'remove',null],[75,70,1,0,'level',83.4]]})
assert.equal(controlled.mask[at(75,70)],4)
assert.equal(controlled.dtm[at(75,70)],Math.fround(83.4))
assert.equal(controlled.mask[at(85,70)],3)
// Exercise a concave outline, a protected water cell and a gap sharing
// an edge with the water in isolation from LAS classification.
const hook={},g={w,h,n:w*h}
new Function('self',source('3231').replace(' self.onmessage=async e=>{',' cfg={extend:true,fill:1};self.test=closeTerrainHoles;self.onmessage=async e=>{'))(hook)
const mask=new Uint8Array(w*h).fill(1),foot=mask.slice(),dtm=new Float32Array(w*h).fill(17)
for(const i of [at(22,22),at(24,22),at(23,22),at(80,80),at(1,1),at(0,1)]){mask[i]=0;dtm[i]=NaN}
foot[at(22,22)]=2
assert.equal(hook.test({g,foot},dtm,mask),1)
assert.equal(mask[at(80,80)],3)
for(const i of [at(22,22),at(24,22),at(23,22),at(1,1),at(0,1)])assert.ok(Number.isNaN(dtm[i]))
console.log('Manual controls, water, exterior, radius and bridging switches OK')
