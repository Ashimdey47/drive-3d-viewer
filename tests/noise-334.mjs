import assert from 'node:assert/strict'
import fs from 'node:fs'
const worker=fs.readFileSync(new URL('../orbit-ground-334.js',import.meta.url),'utf8')
function makeCloud(dirty=true){
 const a=[]
 for(let y=0;y<=32;y++)for(let x=0;x<=40;x++){
  const z=15+.01*x+.006*y
  for(let j=0;j<9;j++){
   const noise=dirty&&j===0&&y===12?(x===8?-3:x===16?4:x===25?.10:x===31?-.10:0):0
   const dx=x&&x<40?(j%3-1)*.07:0,dy=y&&y<32?((j/3|0)-1)*.07:0
   a.push(x*.5+dx,y*.5+dy,z+.02*dx+.012*dy+noise)
  }
 }
 return new Float32Array(a)
}
const dirty=makeCloud(),original=dirty.slice()
async function trial(noiseBefore,noiseAfter,cloud=dirty,code=worker){
 const self={},messages=[]
 const cfg={adaptive:true,noiseBefore,noiseAfter,cell:.5,smart:true,locks:{cell:true,band:true},band:.16,edits:[],prior:false,rgb:true,cap:1250000,origin:[0,0,0],auto:true,extend:true,correct:true,zones:true,preview:20000}
 new Function('self','postMessage',code)(self,m=>{if(m.error)throw Error(m.error);messages.push(m)})
 await self.onmessage({data:{source:{arrays:[cloud]},cfg}})
 const d=messages.find(m=>m.done)
 assert.equal(d.groundN+d.otherN,cloud.length/3)
 assert(d.dtm.every((z,i)=>!d.mask[i]||Number.isFinite(z)))
 const exportLAS=async group=>{
  await self.onmessage({data:{export:group,format:'las'}})
  const msg=messages.at(-1),b=Buffer.from(await msg.file.arrayBuffer())
  const n=b.readUInt32LE(107),off=b.readUInt32LE(96),stride=b.readUInt16LE(105)
  assert.equal(n,group==='ground'?d.groundN:group==='other'?d.otherN:cloud.length/3)
  const xyz=[0,1,2].map(k=>[b.readDoubleLE(131+k*8),b.readDoubleLE(155+k*8)])
  let ground=0
  for(let i=0;i<n;i++)if((b[off+i*stride+15]&31)===2){
   const [x,y,z]=xyz.map(([s,a],k)=>b.readInt32LE(off+i*stride+4*k)*s+a)
   assert(Math.abs(z-15-.02*x-.012*y)<.005)
   ground++
  }
  assert.equal(ground,group==='other'?0:d.groundN)
 }
 console.log({noiseBefore,noiseAfter,noise:d.noise,ground:d.groundN,other:d.otherN})
 return {d,exportLAS}
}
const clean=(await trial(true,true,makeCloud(false))).d
const {d,exportLAS}=await trial(true,true)
const before=(await trial(true,false)).d
const after=(await trial(false,true)).d
const off=(await trial(false,false)).d
assert.deepEqual(d.noise,{before:2,after:2})
assert.deepEqual(before.noise,{before:2,after:0})
assert.deepEqual(after.noise,{before:0,after:2})
assert.deepEqual(off.noise,{before:0,after:0})
assert.deepEqual(clean.noise,{before:0,after:0})
assert.equal(d.otherN,4)
assert.equal(d.groundN+2,before.groundN)
for(let i=0;i<d.mask.length;i++){
 assert.equal(d.mask[i],clean.mask[i])
 if(d.mask[i])assert(Math.abs(d.dtm[i]-clean.dtm[i])<.003)
}
assert.deepEqual(dirty,original)
for(const group of ['ground','other','all'])await exportLAS(group)
console.log('Passed both filters independently, clean slope, source integrity and three LAS export groups')
