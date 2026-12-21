// From the repository root run node tests/autodraw-328.mjs
import fs from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {smartEngine} from '../orbit-autodraw-328.js'
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')
const idx=html.indexOf('function surveyEngine()')
const source=html.slice(idx,html.indexOf('function surveyLibrary(',idx))
const E=vm.runInNewContext(source+'\nsurveyEngine()')
const S=smartEngine()
const w=100,h=80,box=[548000,2943000,548010,2943008],pixels=new Uint8ClampedArray(w*h*4)
for(let i=0;i<w*h;i++){
 const x=i%w,y=i/w|0,inside=x>=10&&x<70&&y>=10&&y<60
 pixels.set(inside?[45,85,182,255]:[247,249,250,255],4*i)
}
const job={pixels,w,h,box,seed:[20,20],tol:50,epsilon:.12}
assert.deepEqual(S.frame(box,100,80,10,10,60,50),[548001,2943002,548007,2943007])
const image={getGeoKeys:()=>({ProjectedCSTypeGeoKey:32646}),getBoundingBox:()=>box}
S.check(image,box,'32646')
assert.throws(()=>S.check(image,box,32645))
assert.throws(()=>S.check({...image,fileDirectory:{ModelTransformation:[1,.25,0,0,0,-1]}},box,32646))
assert.throws(()=>S.check(image,[...box.slice(0,3),2943007],32646))
for(const space of ['RGB','HSV','Lab']){
 const mask=S.segment({...job,space})
 assert(mask[2020]&&!mask[0])
 const r=S.vector({...job,mask},E)
 assert.equal(r.parts.length,1)
 assert(Math.abs(r.parts[0].size-30)<2)
 assert(!r.edge)
}
// A two-colour roof and a courtyard must keep every edge cell, including at the re-entrant corner.
{
 const w=640,h=512,box=[500000,48.8,500064,100],pixels=new Uint8Array(w*h*4)
 for(let i=0;i<w*h;i++){
  const x=i%w,y=i/w|0
  const roof=x>=100&&x<540&&y>=80&&y<420&&!(x>=405&&y<195)&&!(x>=219&&x<290&&y>=210&&y<284)
  pixels.set(roof?[228,148,89,255]:[64,121,83,255],i*4)
 }
 const mask=S.segment({w,h,pixels,seed:[312,320],tol:50})
 assert.equal(mask.reduce((a,b)=>a+b,0),128821)
 const {parts}=S.vector({w,h,box,mask,epsilon:.12},E)
 assert.equal(parts[0].holes.length,1)
 assert(Math.abs(parts[0].size-1288.21)<1e-6)
}
const lasso=stroke=>S.segment({...job,action:'lasso',stroke})
const rect=lasso([[10,10],[70,10],[70,60],[10,60]])
const hole=lasso([[20,20],[40,20],[40,30],[20,30]])
const donut=S.combine(rect,hole,'cut')
const ring=S.vector({...job,mask:donut},E).parts[0]
assert.equal(ring.holes.length,1)
assert.equal(S.net(ring),28)
assert.deepEqual(S.combine(donut,hole,'add'),rect)
assert.deepEqual(S.combine(rect,hole,'and'),hole)
const edit=(action,extra={})=>S.segment({...job,mask:donut,action,...extra})
assert.deepEqual(edit('fill',{limit:199}),donut)
assert.deepEqual(edit('fill',{limit:200}),rect)
const count=m=>m.reduce((s,b)=>s+b,0)
assert(count(edit('grow'))>count(donut)&&count(edit('shrink'))<count(donut))
assert.equal(count(edit('invert')),w*h-count(donut))
assert(edit('brush',{stroke:[[12,12],[40,26]],radius:3,op:'add'})[2029])
assert(edit('smartBrush',{stroke:[[30,22],[31,23]],op:'add'})[2230])
assert.throws(()=>S.segment({...job,heights:new Float32Array(w*h),low:2,high:20}))
assert(S.invalid({pts:[[0,0],[2,2],[0,2],[2,0]]}))
const route=S.route({...job,stroke:[[15,32],[60,32]]},E)
assert.equal(route.lines.length,3)
assert(Math.abs(route.width-5)<.3)
const split=S.segment({...job,mask:rect,action:'brush',op:'cut',radius:2,stroke:[[20,0],[20,70]]})
assert.equal(S.vector({...job,mask:split},E).parts.length,2)
const grid={nx:10,ny:8,box,z:Float32Array.from({length:80},(_,i)=>i%10)}
const rows=E.contours(grid,2,2)
assert(rows.some(f=>f.layer==='GROUND LEVELS'))
assert(rows.some(f=>f.layer.startsWith('Contour Line_')))
const ids=[...html.matchAll(/id="(dc\w+)"/g)].map(m=>m[1])
assert.equal(ids.length,new Set(ids).size)
const snippet=html.slice(html.indexOf(' const smart=(()=>{',html.indexOf('const drawDesk=')),html.indexOf(' function photoLayer(){',html.indexOf('const drawDesk=')))
const elements=new Map()
function ui(id){
 assert(ids.includes('dc'+id),id)
 if(!elements.has(id))elements.set(id,{value:'',style:{},replaceChildren(...list){this.value=list[0]?.value},setAttribute(){}})
 return elements.get(id)
}
const d={layers:E.palette(),rows:[],box,code:'32646'}
let task
const c={smartEngine,surveyEngine:vm.runInNewContext(source+"\nsurveyEngine"),E,d,ui,Option:class{constructor(text,value){this.value=value}},
 val:n=>ui(n).value,num:n=>+ui(n).value,on:(n,fn)=>ui(n).onclick=fn,
 mode:'smart',lite:false,working:false,controller:new AbortController(),session:1,
 photo:{},photoLevels:async()=>[{W:w,H:h,image}],bytesFor:async()=>pixels,library:null,
 asCanvas(){},redraw(){},note(){},hidden:new Set(),push(){},applyHeight(){},refresh(){},props(){},
 task:(msg,fn)=>{task=fn(1)},
 workerJob:async(src,data)=>{let reply;vm.runInNewContext(src+'\nonmessage({data})',{data,postMessage:a=>reply=a});if(reply.error)throw Error(reply.error);return reply.result}}
const tool=vm.runInNewContext(snippet+'\nsmart',c)
for(const [id,value] of Object.entries({Tool:'wand',Op:'new',SizePx:512,Tolerance:50,Space:'Lab',Edge:.5,Connect:4,Epsilon:.12,MinPoly:.25}))ui(id).value=value
tool.update(true)
tool.click([548002,2943006]);await task
assert.match(ui('Status').textContent,/selected/)
ui('BackMask').onclick()
assert(ui('Outline').disabled)
ui('ForwardMask').onclick()
assert(!ui('Outline').disabled)
ui('Outline').onclick();await task
assert.equal(d.rows.length,0)
ui('Approve').onclick()
assert(d.rows[0].reviewed&&d.rows[0].manual&&d.rows[0].closed)
assert.equal(d.rows[0].layer,'ASSAM TYPE HOUSE')
console.log('AutoDraw passed projected windows, invalid alignment, 3 colour spaces, holes, edits, corridor, terrain, worker, review and approval.')
