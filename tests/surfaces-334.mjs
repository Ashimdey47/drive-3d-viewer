import assert from 'node:assert/strict'
import fs from 'node:fs'
const src=fs.readFileSync(new URL('../orbit-ground-334.js',import.meta.url),'utf8')
const rows=[]
for(let x=0;x<=30;x++)for(let y=0;y<=30;y++){
 rows.push([x,y,10,2],[x,y,14,5])
 if(x>9&&x<20)rows.push([x,y,18,6])
}
const file=Buffer.alloc(227+20*rows.length)
file.write('LASF');file[24]=1;file[25]=2
file.writeUInt16LE(227,94);file.writeUInt32LE(227,96);file.writeUInt16LE(20,105);file.writeUInt32LE(rows.length,107)
for(let j=0;j<3;j++)file.writeDoubleLE(.001,131+8*j)
;[30,0,30,0,18,10].forEach((v,i)=>file.writeDoubleLE(v,179+i*8))
rows.forEach((a,i)=>{const p=227+20*i;for(let k=0;k<3;k++)file.writeInt32LE(a[k]*1000,p+4*k);file[p+14]=9;file[p+15]=a[3]})
if(process.argv.includes('--fixture'))fs.writeFileSync('fixture.las',file)
async function run(product,options={},source={blob:new Blob([file]),ext:'las'}){
 const cfg={origin:[0,0,0],preview:5000,smart:true,locks:{cell:true},cell:1,auto:true,cap:1250000,adaptive:true,zones:true,edits:[],band:.1,window:10,noiseBefore:true,noiseAfter:true,product,...options}
 const self={};let d,save
 new Function('self','postMessage',src)(self,msg=>{if(msg.error)throw Error(msg.error);if(msg.done)d=msg;if(msg.file)save=msg.file})
 await self.onmessage({data:{cfg,source}})
 assert(d)
 if(product==='palette'){
  await self.onmessage({data:{export:'all',format:'las'}})
  const out=Buffer.from(await save.arrayBuffer())
  rows.forEach((r,i)=>assert.equal(out[out.readUInt32LE(96)+out.readUInt16LE(105)*i+15],r[3]))
 }
 return d
}
const p=await run('palette')
assert(!p.dtm);assert.equal(p.classes[5],961);assert.equal(p.classes[6],310)
assert((await run('dtm',{useLabels:true})).dtm.every(z=>z===10))
assert.equal((await run('dsm')).dtm[15*31+15],18)
assert((await run('dsm',{classes:[2,5]})).dtm.every(z=>z===14))
const cloud={arrays:[Float32Array.from(rows.flatMap(a=>a.slice(0,3)))]}
assert.equal((await run('dsm',{},cloud)).dtm[15*31+15],18)
const d=await run('classify',{},cloud)
assert(!d.dtm&&d.groundN>0&&d.otherN>0)
console.log('Passed classification, original LAS classes and export, labelled DTM, raw and class-filtered DSM')
