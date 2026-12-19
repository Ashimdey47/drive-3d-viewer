// Run with node tests/hilltops-3232.mjs. Synthetic LAS data only.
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
  pts.push([x,y,z,water?9:gap?1:2,9])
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
async function run(kind,opts={},version='3232'){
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
const prev=(await run('ridge',{},'3231')).d
const off=(await run('ridge',{crest:false})).d
for(const key of ['low','high','mask','dtm','groundN','otherN','filled','closed'])assert.deepEqual(off[key],prev[key])
const {d:on,save}=await run('ridge',{crest:true})
assert.ok(off.dtm[at(40,17)]<level(40)-2)
assert.ok(Math.abs(on.dtm[at(40,17)]-level(40))<.04)
assert.ok(on.recoveredN>1000)
assert.equal(on.groundN,off.groundN+on.recoveredN)
assert.equal(on.otherN,off.otherN-on.recoveredN)
const keys=r=>new Set(Array.from({length:r.groundN},(_,i)=>r.low.slice(i*3,i*3+3).join(',')))
const original=keys(off),after=keys(on)
assert.ok([...original].every(x=>after.has(x)))
assert.equal(after.size,on.groundN)
const las=await save(),offset=las.readUInt32LE(96),stride=las.readUInt16LE(105)
assert.equal(las.readUInt32LE(107),on.groundN)
for(let j=offset;j<las.length;j+=stride){
 const pos=k=>las.readInt32LE(j+4*k)*las.readDoubleLE(131+8*k)+las.readDoubleLE(155+8*k)
 assert.equal(las[j+15]&31,2)
 assert.ok(Math.abs(pos(2)-level(pos(0)))<.003)
}
console.log('Unchanged default, convex ridge, blocked returns and LAS export OK',on.recoveredN)
const patch=[40,17,8,0,'crest',null]
const local=(await run('ridge',{edits:[patch]})).d
assert.ok(local.recoveredN>100&&local.recoveredN<on.recoveredN)
for(const pt of keys(local))if(!original.has(pt)){
 const [x,y]=pt.split(',').map(Number)
 assert.ok(Math.hypot(x-40,y-17)<=8)
}
for(const kind of ['empty','roof','crop','step','flat']){
 const checked=(await run(kind,{crest:true})).d
 assert.equal(checked.recoveredN,0,kind)
}
const protectedArea=(await run('ridge',{crest:true,edits:[patch,[40,17,1,0,'level',56],[44,17,1,0,'remove']]})).d
assert.equal(protectedArea.mask[at(40,17)],4)
assert.equal(protectedArea.dtm[at(40,17)],56)
assert.ok(![1,4,5].includes(protectedArea.mask[at(44,17)]))
const water=(await run('water',{crest:true})).d
assert.equal(water.mask[at(40,17)],0)
console.log('Patch limits, controls, removal, water, missing returns, roofs and crops OK')
