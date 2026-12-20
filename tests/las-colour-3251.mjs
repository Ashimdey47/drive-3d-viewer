// Run with node tests/las-colour-3251.mjs. No external data required.
import assert from 'node:assert/strict'
import fs from 'node:fs'
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')
const source=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)))
const T={
 PointsMaterial:class{constructor(p){Object.assign(this,p)}},
 Box3:class{makeEmpty(){} expandByPoint(){} isEmpty(){return false} union(){}},
 Vector3:class{set(x,y,z){Object.assign(this,{x,y,z})}}
}
const {lasPoints,lasRGBDivisor,readLayerLas,cloudHasColour}=new Function('T',[
 "const circleMask='discard;'",
 source('function roundMaterial(m)','const markerSize='),
 source('function roundPoints(options)','function elevationMaterial('),
 source('async function readLayerLas(','function visibleLasRanges('),
 'return {lasPoints,lasRGBDivisor,readLayerLas,cloudHasColour}'
].join('\n'))(T)
for(const id of ['cloudSize','markerSize','scSize']){
 assert.match(html,new RegExp('id="'+id+'"[^>]*value="2"'))
}
for(const rgb of [20,28,30]){
 const stride=rgb+6,count=4
 const a=new ArrayBuffer(stride*count),v=new DataView(a)
 assert.equal(lasRGBDivisor(v,0,stride,rgb,count),0)
 const channels=[0,0,0,1,42,254,151,177,134,255,128,24]
 const h={offset:0,stride,count,scale:[1,1,1],shift:[0,0,0],rgb}
 const task={signal:new AbortController().signal,checkpoint:async()=>{},progress(){}}
 const file={local:true,range:async(i,j)=>a.slice(i,j+1)}
 for(const factor of [1,257]){
  const input=channels.map(c=>c*factor)
  // In a 16-bit cloud these nonzero dark channels must stay dark.
  if(factor===257)input.splice(3,3,1,77,254)
  input.forEach((c,i)=>v.setUint16(Math.floor(i/3)*stride+rgb+2*(i%3),c,true))
  assert.equal(lasRGBDivisor(v,0,stride,rgb,count),factor)
  const copy=a.slice(0)
  const result=await readLayerLas(file,{...h},[{first:2,n:2},{first:0,n:2}],[0,0,0],count,null,task)
  assert.deepEqual([...result.col],[...input.slice(6),...input.slice(0,6)].map(c=>Math.round(c/factor)))
  assert.deepEqual(a,copy)
 }
}
const geo={userData:{}},mat=lasPoints(geo,{vertexColors:true})
const shader={vertexShader:'#include <color_vertex>',fragmentShader:'#include <clipping_planes_fragment>'}
mat.onBeforeCompile(shader)
assert.ok(geo.userData.lasSRGB)
assert.match(shader.vertexShader,/vColor\.rgb = mix\(/)
assert.match(shader.fragmentShader,/discard/)
const plain=lasPoints({userData:{}},{vertexColors:false})
const flat={vertexShader:'#include <color_vertex>',fragmentShader:'#include <clipping_planes_fragment>'}
plain.onBeforeCompile(flat)
assert.doesNotMatch(flat.vertexShader,/lasRGB/)
console.log('LAS 8/16-bit colour, dark samples, streamed layers, shader isolation and 2 px defaults passed')

const sample={isPoints:true,geometry:{attributes:{},drawRange:{start:0,count:1}}}
assert.equal(cloudHasColour(sample),false)
sample.geometry.attributes.color={count:2,getX:()=>0,getY:i=>i*.8,getZ:()=>0}
assert.equal(cloudHasColour(sample),false)
sample.geometry.drawRange.count=2
assert.equal(cloudHasColour(sample),true)
assert.ok(html.includes("layer.value=objects.some(cloudHasColour)?'':'height'"))
console.log('Default RGB and uncoloured elevation fallback passed')
