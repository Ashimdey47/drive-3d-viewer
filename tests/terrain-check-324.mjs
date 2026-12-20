// Run with node tests/terrain-check-324.mjs. Synthetic LAS data only.
import {compareTerrain,lowAt} from '../orbit-review-324.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const code=v=>fs.readFileSync(new URL('../orbit-ground-'+v+'.js',import.meta.url),'utf8')
const w=81,h=35,at=(x,y)=>x+(h-1-y)*w
const level=x=>55-.007*(x-40)**2
function survey(kind){
 const pts=[]
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const gap=x>16&&x<64,water=kind==='water'&&x===40&&y===17
  if(kind==='empty'&&gap)continue
  const z=kind==='ridge'||kind==='water'?level(x):50+(gap?(kind==='roof'?5:kind==='crop'?1.1:kind==='step'?2:0):0)
  for(const dz of [-.03,-.01,0,.01,.03]){
   pts.push([x,y,z+dz,water?9:gap?1:2,9])
  }
  if(gap&&kind==='high')for(let i=0;i<5;i++)pts.push([x,y,z+Math.min(.65,(x-16)*.08,(64-x)*.08),2,9])
  if(gap&&kind==='outlier')pts.push([x,y,z-4,1,9])
  if(gap&&kind==='ridge'){
   pts.push([x,y,z+12,1,9],[x,y,z,5,9],[x,y,z,6,9],[x,y,z,1,17])
  }
  if(gap&&kind==='crop')pts.push([x,y,z+.3,1,9])
 }
 const a=Buffer.alloc(227+26*pts.length)
 a.write('LASF');a[24]=1;a[25]=2;a.writeUInt16LE(227,94);a.writeUInt32LE(227,96)
 a[104]=2;a.writeUInt16LE(26,105);a.writeUInt32LE(pts.length,107)
 for(const k of [131,139,147])a.writeDoubleLE(.001,k)
 a.writeDoubleLE(w-1,179);a.writeDoubleLE(h-1,195)
 pts.forEach(([x,y,z,cl,echo],i)=>{
  const j=227+i*26
  a.writeInt32LE(x*1000,j);a.writeInt32LE(y*1000,j+4);a.writeInt32LE(Math.round(z*1000),j+8)
  a[j+14]=echo;a[j+15]=cl
  a.writeUInt16LE(20000,j+20);a.writeUInt16LE(39000,j+22);a.writeUInt16LE(16000,j+24)
 })
 return {blob:new Blob([a]),ext:'las'}
}
async function run(kind,opts={},version='324'){
 let d
 const self={}
 new Function('self','postMessage',code(version))(self,m=>{d=m})
 const cfg={origin:[0,0,0],smart:false,cell:1,edits:[],auto:true,cap:1250000,preview:50000,band:.13,slope:.7,window:15,fill:30,smooth:.65,extend:true,prior:true,rgb:true,...opts}
 await self.onmessage({data:{source:survey(kind),cfg}})
 assert.ok(d.done,d.error)
 return {d,async save(){
  await self.onmessage({data:{export:'ground',format:'las'}})
  assert.ok(d.file,d.error)
  return Buffer.from(await d.file.arrayBuffer())
 }}
}

const middle=at(40,17)
for(const kind of ['ridge','roof','flat','empty','crop','water','outlier','high']){
 const {d}=await run(kind),{d:prior}=await run(kind,{},'3232')
 for(const key of ['groundN','otherN','low','high','dtm','mask'])assert.deepEqual(d[key],prior[key],kind+' '+key)
 const {avg,hits,quality,tol}=d.review
 console.log(kind,'DTM',d.dtm[middle],'low mean',avg[middle],'returns',hits[middle],'quality',quality[middle])
 if(['empty','roof','water','crop'].includes(kind))assert.notEqual(quality[middle],2)
 if(kind==='ridge'){
  assert.equal(quality[middle],2)
  assert.ok(avg[middle]-d.dtm[middle]>3)
  assert.ok(Math.abs(avg[middle]-level(40))<.02)
  assert.equal(hits[middle],5)
  const {d:fixed}=await run(kind,{crest:true})
  assert.ok(Math.abs(fixed.review.avg[middle]-fixed.dtm[middle])<=tol)
  assert.deepEqual(fixed.review.avg,avg)
 }
 if(kind==='empty'||kind==='water')assert.ok(Number.isNaN(avg[middle]))
 if(kind==='outlier'||kind==='flat')assert.ok(Math.abs(avg[middle]-50)<.02)
 if(kind==='high')assert.ok(quality[middle]===2&&d.dtm[middle]-avg[middle]>tol)
}
const {d}=await run('ridge',{edits:[[40,17,2,0,'level',68],[48,17,1,0,'remove']]})
assert.equal(d.dtm[middle],68)
assert.equal(d.review.quality[middle],3)
assert.equal(d.review.quality[at(48,17)],3)
console.log('Independent low mean, manual edits, ground counts, terrain and coverage OK')

const base=(await run('ridge')).d
const flagged=compareTerrain(base,.3)
assert.equal(flagged.flags[middle],4)
assert.ok(flagged.areas.length>0)
assert.equal(compareTerrain(base,10).areas.length,0)
assert.ok(Math.abs(lowAt(base,40,17)-55)<.02)
assert.ok(Number.isNaN(lowAt(base,-1,17)))
const roof=(await run('roof')).d
assert.equal(compareTerrain(roof,.3).flags[middle],1)
assert.ok(Number.isNaN(lowAt(roof,40,17)))
assert.equal(compareTerrain((await run('high')).d,.3).flags[middle],5)
assert.equal(compareTerrain(d,.3).flags[middle],3)
const sparse=(await run('flat',{cell:.5})).d
assert.equal(compareTerrain(sparse,.15).areas.length,0)
console.log('Difference direction, confidence, area grouping, tolerance and profile gaps OK')

// Do not repeat the primary plateau rejection in the independent check.
const auto=(await run('ridge',{smart:true})).d
assert.ok(compareTerrain(auto,auto.review.tol).areas.length>0)
