// Run with node tests/layers-327.mjs. Exercise the same controller as the map.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')
function grab(start,end){
 const p=html.indexOf(start),q=html.indexOf(end,p)
 assert(p>=0&&q>p)
 return html.slice(p,q)
}
const ui=new Map()
const $=id=>{if(!ui.has(id))ui.set(id,{value:'',setAttribute(k,v){this[k]=v}});return ui.get(id)}
let n=0
const ctx={rows:[],sequence:0}
const row=(file,loaded=false,visible=false)=>{
 const r={file:{name:file},loaded,order:++ctx.sequence,reads:0,check:{checked:visible},alpha:{value:75},note:{replaceChildren(){},querySelector(){}},group:{
  visible,position:{set(){}},traverse(){},clear(){}
 }}
 r.run=async()=>{
  r.group.visible=r.check.checked
  if(r.check.checked&&!r.holdOrder)r.order=++ctx.sequence
  if(r.group.visible&&!r.loaded){n++;assert.equal(n,1);r.reads++;await Promise.resolve();r.loaded=true;n--}
 }
 return r
}
ctx.base=row('Base',true,true);ctx.base.base=true
const a=row('map.tif'),b=row('road.dwg'),c=row('trees.las')
const generated=row('Ground',true,false)
generated.derived='ground';generated.custom=true
const tiles=row('Google satellite',false,false);tiles.custom=true
ctx.rows.push(a,b,c,generated,tiles)
const scope={project:ctx,$,busy:false,probe:null,grids:new Set(),photoWindows:new Set(),lastVector:null,cadCache:new Map(),applySurvey(){ctx.base.group.visible=ctx.base.check.checked},surfaceStack(){},scheduleGrid(){},dismissProbe(){},fade(){},orderedRows:()=>[],AbortController}
const code=grab('const quickLayers=ctx=>','function layerIcon(')+grab('function describeLayer(r)','function pendingCards()')
vm.runInNewContext(code,scope)
const set=scope.setQuickLayer,refresh=scope.refreshOneLayer,batch=scope.runLayerBatch
await set(ctx,a,true)
assert.equal(a.reads,1)
await set(ctx,a,false)
assert.equal(a.group.visible,false)
await set(ctx,a,true)
assert.equal(a.reads,1)
const pos=a.order
await refresh(ctx,a)
assert.equal(a.reads,2);assert.equal(a.order,pos);assert.equal(a.alpha.value,75)
assert.equal(b.reads,0)
await batch('hide')
assert(![ctx.base,...ctx.rows].some(r=>r.group.visible))
await batch('show')
assert(a.group.visible&&ctx.base.group.visible&&generated.group.visible)
assert.equal(b.reads,0)
await batch('load')
assert.equal(a.reads,2)
assert.equal(b.reads,1)
assert.equal(c.reads,1)
assert.equal(tiles.reads,0)
await set(ctx,b,false)
await batch('reload')
assert.equal(b.reads,1);assert.equal(b.check.checked,false)
assert.equal(c.reads,2);assert.equal(a.reads,3);assert.equal(generated.reads,0)
a.alpha.value=0
await set(ctx,a,true)
assert.equal(a.alpha.value,100)
const d=row('Next'),e=row('Last')
ctx.rows.push(d,e)
d.run=async()=>{ctx.batch.stop=true}
await batch('load')
assert.equal(e.reads,0)
assert.equal(ctx.batch,null)
const fake={...ctx}
await set(fake,e,true);assert.equal(e.reads,0)
for(const id of ['layerList','layerSearch','addSurveyFiles','layerMenu','layerStop','stackPanel','orderList','swipePanel','overlayPicker','modelOn','modelFade','zMode','omToggle','layerSettings','topView','layerTransfer','transferTools','addDSM','addRaster']){
 assert.equal(html.split('id="'+id+'"').length,2,'Missing or duplicate control '+id)
}
console.log('Passed visibility, reuse, isolated reload, layer order, opacity, bulk actions, stop, old project and existing controls.')
