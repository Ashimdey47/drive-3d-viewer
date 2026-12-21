// Run node tests/profile-330.mjs. An optional second argument points to three.module.js for 3D picking tests.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {stripSampler,filterStrip} from '../orbit-profile-330.js'
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')
function cut(start,end){
 const i=html.indexOf(start),j=html.indexOf(end,i+1)
 assert(i>=0&&j>i,start)
 return html.slice(i,j)
}
const path=[{x:0,y:0,s:0},{x:10,y:0,s:10},{x:10,y:10,s:20}]
let sampler=stripSampler(path,4)
for(const [x,y,z] of [[-1,0,90],[0,0,5],[4,.5,1],[4,-.5,3],[10,7,9],[8,7,4],[10,10.2,100],[6,3,70],[9,.2,2]])sampler.add({x,y,z})
let cache=sampler.finish(),q=filterStrip(cache,1)
assert.equal(cache.total,6)
assert.deepEqual([...q.xy],[0,5,4,1,4,3,17,9,9,2])
assert.equal(q.min,1);assert.equal(q.max,9);assert.equal(filterStrip(cache,4).count,6)
assert.equal(filterStrip(cache,4.1),null)
assert.equal(filterStrip(cache,.1).count,2)
sampler=stripSampler([{x:4,y:-2,s:-2},{x:4,y:5,s:5}],.5)
sampler.add({x:3.75,y:-1,z:0});sampler.add({x:4.26,y:1,z:10})
assert.deepEqual([...filterStrip(sampler.finish(),.5).xy],[-1,0])
sampler=stripSampler(path,1,20)
for(let i=0;i<10000;i++)sampler.add({x:i%10,y:0,z:i})
cache=sampler.finish()
assert.equal(filterStrip(cache,.5),null);assert.equal(filterStrip(cache,1).count,20)
assert.equal(cache.total,10000)
const plan=new Function(cut('function chain(v)','function runs(profile')+';return {sectionLayout,sampleIndex}')()
const data=plan.sectionLayout([{x:0,y:0,guess:3},{x:4,y:0,guess:2}],{gap:2,step:1,start:0,left:3,right:2})
const p=data.profiles[0].points
const idx=plan.sampleIndex(p,'z',1,'near')
idx.point({x:.5,y:0,z:12});idx.point({x:.1,y:.1,z:7})
assert.deepEqual([p[0].hitX,p[0].hitY,p[0].z],[.1,.1,7])
assert.equal(p.at(-1).z,null)
const cs=data.profiles[2].points
sampler=stripSampler([cs[0],cs.at(-1)],1)
sampler.add({x:2.45,y:1,z:22});sampler.add({x:1.45,y:0,z:20})
assert.deepEqual([...filterStrip(sampler.finish(),1).xy],[-1,22])
const layer=(name,order,checked,loaded)=>({name,order,check:{checked},loaded,alpha:{value:100}})
const A=layer('A',1,true,true),B=layer('B',2,true,true),C=layer('C',3,false,false)
const ctx={base:A,rows:[B,C]}
const run=(ctx,r,on)=>{r.check.checked=on;if(on&&!r.holdOrder)r.order=10}
const {stackRows,toggleInStack}=new Function('setQuickLayer',cut('function stackRows(ctx)','function syncOrder(ctx)')+';return {stackRows,toggleInStack}')(run)
assert.ok(html.indexOf('id="arrangeLayers"')<html.indexOf('id="layerActions"'))
assert.deepEqual(stackRows(ctx),[B,A]);toggleInStack(ctx,B)
assert.ok(!B.check.checked);assert.deepEqual(stackRows(ctx),[B,A])
toggleInStack(ctx,B);assert.ok(B.check.checked);assert.equal(B.order,2)
toggleInStack(ctx,A);assert.deepEqual(stackRows(ctx),[B,A]);toggleInStack(ctx,A);assert.equal(A.order,1)
console.log('Passed strip width, offsets, line ends, bends, dense counts, original point coordinates, hidden layers & order.')
if(process.argv[2]){
 const T=await import(pathToFileURL(process.argv[2]))
 const camera=new T.OrthographicCamera(-5,5,5,-5,.1,100)
 camera.position.z=20;camera.updateMatrixWorld()
 const canvas={clientWidth:1000,clientHeight:1000,getBoundingClientRect:()=>({left:2,top:3,width:1000,height:1000})}
 const geo={inv:new T.Matrix4(),level:30}
 const model=new T.Group(),obj=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([.02,0,4,1,1,-1],3)),new T.PointsMaterial({size:2}))
 model.position.z=2;model.add(obj)
 const row={group:model,base:true}
 const objects=[obj],layers=[row]
 const scope={T,geo,camera,canvas,project:{},model,objects,drawnRows:()=>layers,stackOrdered:()=>true}
 const snap=new Function(...Object.keys(scope),cut('function surfaceHit(x,y,','let pointer=null,hoverTimer=')+cut('const screenBlocks=new WeakMap()','function heightAt(x,y)')+cut('function sectionHit(','function pick(x,y,touch=')+';return snapSection')(...Object.values(scope))
 let hit=snap(502,503)
 assert.ok(Math.abs(hit.x-.02)<1e-6);assert.equal(hit.guess,36)
 assert.equal(snap(600,503),undefined)
 const g=new T.Group(),plane=new T.Mesh(new T.PlaneGeometry(4,4),new T.MeshBasicMaterial({side:T.DoubleSide}))
 g.position.z=7;g.add(plane);layers.unshift({group:g,surface:true})
 assert.equal(snap(502,503).guess,37)
 g.visible=false;assert.equal(snap(502,503).guess,36)
 layers.shift();model.clear();model.add(plane);objects[0]=plane
 assert.equal(snap(502,503).guess,32)
 assert.equal(snap(40,40),undefined)
 camera.position.set(8,4,15);camera.lookAt(0,0,2);camera.updateMatrixWorld()
 const a=new T.Vector3(.3,.4,2).project(camera)
 const b=snap((1+a.x)*500+2,(1-a.y)*500+3)
 assert.ok(Math.hypot(b.x-.3,b.y-.4,b.guess-32)<1e-6)
 console.log('Passed real point, miss, overlay, hidden layer, base surface and rotated camera checks.')
}
