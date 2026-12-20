// Run with node tests/auto-terrain-325.mjs. Synthetic LAS data only.
import {compareTerrain} from '../orbit-review-325.js'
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
  const z=kind==='dome'?50+3*Math.max(0,Math.cos(Math.PI*(x-40)/48))**2:kind==='bowl'?50-3*Math.max(0,Math.cos(Math.PI*(x-40)/48))**2:kind==='ridge'||kind==='water'?level(x):50+(gap?(kind==='roof'?5:kind==='crop'?1.1:kind==='step'?2:0):0)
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
async function run(kind,opts={},version='325'){
 let d
 const self={}
 new Function('self','postMessage',code(version))(self,m=>{d=m})
 const cfg={correct:true,origin:[0,0,0],smart:false,cell:1,edits:[],auto:true,cap:1250000,preview:50000,band:.13,slope:.7,window:15,fill:30,smooth:.65,extend:true,prior:true,rgb:true,...opts}
 await self.onmessage({data:{source:survey(kind),cfg}})
 assert.ok(d.done,d.error)
 return {d,async save(){
  await self.onmessage({data:{export:'ground',format:'las'}})
  assert.ok(d.file,d.error)
  return Buffer.from(await d.file.arrayBuffer())
 }}
}


const mid=at(40,17)
for(const kind of ['ridge','roof','flat','empty','crop','step','outlier','high','water','dome','bowl']){
 const {d,save}=await run(kind)
 const off=(await run(kind,{correct:false})).d
 const legacy=(await run(kind,{correct:false},'324')).d
 for(const k of ['groundN','otherN','dtm','mask','low','high','review'])assert.deepEqual(off[k],legacy[k],kind+' legacy '+k)
 assert.deepEqual(d.correction.original,off.dtm,kind+' reversible')
 assert.deepEqual(d.review.avg,off.review.avg)
 assert.equal(d.groundN,off.groundN+d.recoveredN)
 for(let j=0;j<w*h;j++){
  if(off.mask[j])assert.ok(d.mask[j],kind+' lost coverage')
  if([1,4,5].includes(off.mask[j]))assert.equal(d.dtm[j],off.dtm[j],kind+' measured')
 }
 if(kind==='ridge'){
  assert.ok(d.recoveredN>0)
  assert.ok(Math.abs(d.dtm[mid]-level(40))<.04)
  assert.ok(d.correction.before>d.correction.after)
  const result=compareTerrain(d,d.review.tol)
  assert.equal(result.counts[4]+result.counts[5],d.correction.after)
  const file=await save()
  assert.equal(file.readUInt32LE(107),d.groundN)
  for(let k=file.readUInt32LE(96);k<file.length;k+=file.readUInt16LE(105)){
   assert.equal(file[k+15]&31,2)
   const x=file.readInt32LE(k)*.001,z=file.readInt32LE(k+8)*.001
   assert.ok(Math.abs(z-level(x))<.04)
  }
 }else if(kind==='water'){
  assert.equal(d.mask[mid],0)
 }else{
  assert.equal(d.recoveredN,0,kind)
  assert.deepEqual(d.dtm[mid],off.dtm[mid],kind+' should not snap to the low mean')
  if(!['dome','bowl'].includes(kind))assert.equal(d.correction.count,0,kind)
 }
}
console.log('Controls, coverage, original DTM, protected heights, hill recovery and LAS export passed')
const edits=[[40,17,1,0,'level',68],[47,17,2,0,'remove']]
const manual=(await run('ridge',{edits})).d
assert.equal(manual.dtm[mid],68)
assert.equal(manual.review.quality[mid],3)
assert.equal(manual.review.quality[at(47,17)],3)
const explicit=(await run('ridge',{crest:true})).d
const prior=(await run('ridge',{crest:true},'324')).d
for(const k of ['groundN','otherN','low','high','mask'])assert.deepEqual(explicit[k],prior[k])
assert.deepEqual(explicit.correction.original,prior.dtm)
const smart=(await run('ridge',{smart:true})).d
const center=Math.round((40-smart.l)/smart.s)+Math.round((smart.t-17)/smart.s)*smart.w
assert.ok(smart.dtm[center]>smart.correction.original[center]+5)
assert.ok(smart.dtm[center]<smart.review.avg[center]-.1)
console.log('Manual edits, explicit crest compatibility and automatic settings passed')

// Hold the observed means fixed and vary ONLY the surrounding terrain.
// The cloud alone must never drive the direction or magnitude of a change.
const api={}
new Function('self','postMessage',code('325').replace(' self.onmessage=async e=>{',
 ' self.refine=(params,...args)=>{cfg=params;return refineTerrain(...args)};self.onmessage=async e=>{'))(api,()=>{})
function check(terrain,returns,uncertain=false){
 const n=w*h,s=1,dtm=new Float32Array(n),avg=new Float32Array(n)
 const mask=new Uint8Array(n),quality=new Uint8Array(n).fill(2)
 for(let j=0;j<n;j++){
  const x=j%w,inGap=x>16&&x<64
  const z=x=>50+terrain*.006*(24**2-(x-40)**2)
  dtm[j]=inGap?50:z(x)
  avg[j]=inGap?50+returns*.006*(24**2-(x-40)**2):dtm[j]
  mask[j]=inGap?3:1
  if(inGap&&uncertain)quality[j]=1
 }
 const r=api.refine({band:.13,slope:.7,window:15},{w,h,n,s},dtm,mask,{avg,quality,tol:.3})
 for(let j=0;j<n;j++)if(dtm[j]!==r.original[j]){
  assert.equal(mask[j],3)
  assert.equal(quality[j],2)
  for(const k of [j+1,j-1,j+w,j-w])assert.ok(Math.abs(dtm[j]-dtm[k])<=.7001)
 }
 return {z:dtm[mid],count:r.count}
}
for(const sign of [-1,1]){
 assert.equal(check(0,sign).count,0,'flat shoulders')
 assert.equal(check(sign,-sign).count,0,'wrong direction')
 assert.equal(check(sign,sign,true).count,0,'weak support')
 assert.equal(check(sign,3*sign).z,50,'excessive disagreement')
 assert.ok((check(sign,sign).z-50)*sign>2.5,'validated curvature')
}
console.log('Slope first, no forced match, upward and downward corrections passed')
