// Run from repository root with Node 20+. Temporary exports are for independent verification.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const destination=fs.mkdtempSync(join(tmpdir(),'orbit-323-'))
console.log(destination)
const body=fs.readFileSync('orbit-ground-323.js','utf8')
const wasm=fs.readFileSync('orbit-laz-323.wasm')
const self={location:{href:'https://example.org/worker.js'}}
let message
new Function('self','postMessage','fetch',body)(self,d=>{message=d},async()=>new Response(wasm))
const cfg={origin:[501500,2890000,0],code:32646,cell:1,auto:true,cap:1250000,preview:500,edits:[],smart:false,locks:{},slope:.6,band:.15,window:20,fill:40,smooth:.65,prior:true,rgb:true,extend:true}
const points=[],colors=[]
for(let y=0;y<240;y++)for(let x=0;x<250;x++){
 points.push(x,y,30+x*.05,x,y,31+x*.05)
 colors.push(138,87,43,45,176,19)
}
async function send(data){
 await self.onmessage({data})
 assert.ok(!message.error,message.error)
 return message
}
const s=await send({cfg,source:{arrays:[Float32Array.from(points)],colors:[Uint8Array.from(colors)]}})
assert.equal(s.groundN,60000)
assert.equal(s.otherN,60000)
for(const format of ['las','laz','csv','xyz'])for(const group of ['all','ground','other']){
 const m=await send({export:group,format})
 assert.equal(m.count,group==='all'?120000:60000)
 const bytes=Buffer.from(await m.file.arrayBuffer())
 if(format.startsWith('la')){
  assert.equal(bytes.toString('ascii',0,4),'LASF')
  assert.equal(bytes.readUInt32LE(107),m.count)
  assert.equal(bytes[104],format==='las'?2:130)
  if(format==='laz'){
   const p=Number(bytes.readBigUint64LE(bytes.readUInt32LE(96)))
   assert.ok(p>0&&p<bytes.length)
   assert.equal(bytes.readUInt32LE(p+4),Math.ceil(m.count/50000))
  }
 }else assert.equal(bytes.toString().trim().split('\n').length,m.count+Number(format==='csv'))
 fs.writeFileSync(join(destination,group+'.'+format),bytes)
 console.log(group,format,m.count,m.file.size)
}
const input=fs.readFileSync(join(destination,'all.las'))
await send({cfg,source:{blob:new Blob([input]),ext:'las'}})
const handle={async createWritable(){
 const fd=fs.openSync(join(destination,'stream.laz'),'w')
 return {write(b){if(b.type==='write')fs.writeSync(fd,b.data,0,b.data.length,b.position);else fs.writeSync(fd,b)},close(){fs.closeSync(fd)},abort(){fs.closeSync(fd);return Promise.resolve()}}
}}
const stream=await send({export:'all',format:'laz',handle})
assert.equal(stream.saved,true)
assert.equal(stream.count,120000)
assert.deepEqual(fs.readFileSync(join(destination,'all.laz')),fs.readFileSync(join(destination,'stream.laz')))
console.log('stream and blob match')