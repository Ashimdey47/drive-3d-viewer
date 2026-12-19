// Run with node tests/ground-322.mjs
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const js=readFileSync(new URL('../orbit-ground-322.js',import.meta.url),'utf8')
const install=new Function('self','postMessage',js)
const size=85
let rand=123
const noise=()=>(rand=(Math.imul(1664525,rand)+1013904223)>>>0)/4294967296
const green=[15,137,37],brown=[148,103,71]
function survey(mode,level=(x,y)=>50+.12*x+.05*y){
 const p=[],colors=[]
 function pt(x,y,z,c){p.push(x,y,z);colors.push(...c)}
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const v=level(x,y),q=x>=20&&x<=64&&y>=28&&y<=56
  if(mode==='hole'&&q)continue
  if(mode==='roof'&&q){pt(x,y,v+6,brown);continue}
  if(mode==='tea'&&q){pt(x,y,v+1.25+noise()*.15,green);pt(x,y,v+1.75+noise()*.25,green);continue}
  if(mode==='trees'&&q){pt(x,y,v+6+noise()*2,green);pt(x,y,v+3+noise()*6,green);continue}
  if(mode==='noise'&&x===42&&y===42)pt(x,y,v-12,brown)
  pt(x,y,v+(noise()-.5)*.01,mode==='green'?green:brown)
 }
 return {arrays:[Float32Array.from(p)],colors:[Uint8Array.from(colors)]}
}
async function execute(source,overrides={},only=false){
 const res=[]
 const self={}
 install(self,v=>res.push(v))
 const cfg={origin:[0,0,0],cell:1,auto:true,cap:1250000,preview:50000,edits:[],smart:false,locks:{},slope:.6,band:.15,window:20,fill:40,smooth:.65,prior:true,rgb:true,extend:true,...overrides}
 await self.onmessage({data:{source,cfg,only}})
 const last=res.at(-1)
 if(last.error)throw Error(last.error)
 return {last,self,res}
}
for(const smart of [false,true])for(const mode of ['flat','hole','roof','tea','trees','noise','green','ridge']){
 const level=mode==='ridge'?(x,y)=>60-.45*Math.abs(x-42)+.05*y:(x,y)=>50+.12*x+.05*y
 const {last:r}=await execute(survey(mode,level),{smart})
 const errors=[];let holes=0
 for(let y=29;y<=55;y++)for(let x=21;x<=63;x++){
  const i=Math.round(x/r.s)+Math.round((size-1-y)/r.s)*r.w
  if(!r.mask[i]){holes++;continue}
  errors.push(Math.abs(r.dtm[i]-level(i%r.w*r.s,84-Math.floor(i/r.w)*r.s)))
 }
 assert.equal(holes,0,mode)
 assert.ok(Math.max(...errors)<(mode==='ridge'?.16:.065),mode+' '+smart+' '+Math.max(...errors))
 assert.equal(r.measured+r.controls+r.filled,r.mask.filter(Boolean).length)
 console.log(smart?'auto':'fixed',mode,'OK')
}

const index=42*size+42
const full=survey('flat')
const auto=await execute(full,{smart:true,locks:{band:true},band:.08},true)
assert.equal(auto.last.only,true)
assert.equal(auto.last.analysis.params.band,.08)
assert.equal(auto.last.analysis.rgb,7225)
assert.equal(auto.last.dtm,undefined)
const blank=await execute(survey('hole'),{fill:0})
assert.equal(blank.last.mask[index],0)
assert.ok(Number.isNaN(blank.last.dtm[index]))
const control=await execute(full,{edits:[[42,42,1,0,'level',59.5]]})
assert.equal(control.last.mask[index],4)
assert.equal(control.last.dtm[index],59.5)
assert.equal(control.last.groundN,7220)
await control.self.onmessage({data:{export:'all'}})
const rows=(await control.res.at(-1).file.text()).trim().split('\n')
assert.equal(rows.length,7226)
assert.equal(rows.filter(line=>line.endsWith(',2')).length,7220)
const pts=[]
for(let x=0;x<10;x++)for(let y=0;y<10;y++)pts.push([x,y,15,43,20,130,30].join(' '))
for(const ext of ['xyz','pts']){
 const rows=ext==='pts'?['100',...pts]:pts.map(line=>line.replace('15 43','15'))
 const {last}=await execute({blob:new Blob([rows.join('\r\n')]),ext},{smart:true})
 assert.equal(last.analysis.rgb,100)
 assert.equal(last.groundN,100)
}
console.log('Settings, edits, point export and text RGB OK')

// LAS 1.2 format 2 and 1.4 format 7. Include both noise and withheld
// points, early returns, classified vegetation, buildings and water.
function las(modern){
 const offset=modern?375:227,stride=modern?36:26
 const buf=Buffer.alloc(offset+121*stride)
 buf.write('LASF')
 buf[24]=1;buf[25]=modern?4:2
 buf.writeUInt16LE(offset,94)
 buf.writeUInt32LE(offset,96)
 buf[104]=modern?7:2
 buf.writeUInt16LE(stride,105)
 if(modern)buf.writeBigUInt64LE(121n,247)
 else buf.writeUInt32LE(121,107)
 for(const k of [131,139,147])buf.writeDoubleLE(.01,k)
 for(const k of [179,195])buf.writeDoubleLE(10,k)
 for(let i=0;i<121;i++){
  const j=offset+i*stride
  buf.writeInt32LE((i%11)*100,j)
  buf.writeInt32LE(Math.floor(i/11)*100,j+4)
  buf.writeInt32LE(1000,j+8)
  buf[j+14]=i===32?(modern?33:17):(modern?17:9)
  buf[j+(modern?16:15)]=({22:7,32:1,42:5,52:6,60:9,68:18})[i]??2
  if(i===72)buf[j+15]|=modern?4:128
  buf.writeUInt16LE(22500,j+(modern?30:20))
 }
 return {blob:new Blob([buf]),ext:'las'}
}
for(const modern of [false,true]){
 const {last}=await execute(las(modern))
 assert.equal(last.skipped,3)
 assert.equal(last.analysis.rgb,117)
 assert.equal(last.groundN,114)
 assert.equal(last.otherN,4)
 assert.equal(last.mask[60],0)
 assert.ok(Number.isNaN(last.dtm[60]))
}
const abrupt=await execute(survey('flat',x=>x<42?20:30))
assert.ok(abrupt.last.steep>0&&abrupt.last.mask.includes(5))
console.log('LAS classes, colours, return order, water and step flags OK')
