// Run with Node 22+ from the repository root. All frames are synthetic.
import assert from 'node:assert/strict'
import {analyse,geometry,lintels} from './orbit-surfaces-317.js'
import {faces} from './orbit-capture-317.js'
const wallPair=[[-2,0,-.5,0],[.5,0,2,0]]
const header=Array.from({length:100},(_,i)=>[i/100-.5,0,2.2]).flat()
assert.equal(lintels(wallPair,{recording:{},pos:header},0,3).length,1)
assert.equal(lintels(wallPair,{recording:{},pos:[]},0,3).length,2)
const segment=[-2,0,2,0],height=3
function room(mode,hints=[]){
 const width=192,height=144,records=8,stride=88+width*height*6,bin=new ArrayBuffer(records*stride),bytes=new Uint8Array(bin)
 for(let f=0;f<records;f++){
  const i=f*stride,x=mode==='repeat'?0:(f-3.5)*.14
  new Float32Array(bin,i+8,20).set([1,0,0,0, 0,1,0,0, 0,0,1,0, x,1.5,2.5,1, 85,85,96,72])
  for(let v=0;v<height;v++)for(let u=0;u<width;u++){
   const k=i+88+6*(u+width*v),a=x+(u+.5-96)*2.5/85,h=1.5+(72-v-.5)*2.5/85
   const interior=Math.abs(a)<.55&&h<2.15&&h>=-.1
   const d=!interior||mode==='paint'||mode==='mixed'&&f%2?2500:mode==='empty'?0:mode==='niche'?2610:4000
   bytes[k]=d&255;bytes[k+1]=d>>8;bytes[k+2]=mode==='weak'?0:2
   bytes.fill(interior?32:197,k+3,k+6)
  }
 }
 return {meta:{width,height,records,surfaceHints:hints},recording:{depth:new Blob([bin]),stride,range:5,conf:1}}
}
for(const mode of ['paint','empty','mixed','weak','repeat','door','niche']){
 const {walls:[r]}=await analyse(room(mode),[segment],0,height)
 console.log(mode,r.features.map(f=>[f.kind,f.status,f.proof]))
 const auto=r.features.filter(f=>f.status==='verified')
 if(mode==='door'){assert.equal(auto.length,1);assert.equal(auto[0].kind,'Door')}
 else if(mode==='niche')assert(r.features.some(f=>f.kind==='Recess'))
 else assert.equal(auto.length,0)
}
const hint={action:'Projection',corners:[[-.54,0,0],[.54,0,0],[.54,0,2.1],[-.54,0,2.1]],depth:-.28}
const r=await analyse(room('door',[hint]),[segment],0,height)
assert.equal(r.marks.matched,1)
assert.equal(r.walls[0].features[0].status,'locked')
assert.equal(r.walls[0].features[0].kind,'Projection')
const lines=[segment,[2,0,2,3],[2,3,-2,3],[-2,3,-2,0],[2,0,2,-3],[2,-3,-2,-3],[-2,-3,-2,0]]
const list=faces(lines)
assert.equal(list.length,2)
const item={kind:'Passage',x:1.4,y:0,w:1.2,h:2.2,shape:'Rectangle'}
const sets=[[item,{...item,kind:'Opening',x:.28,y:1.3,w:.5,h:.5,shape:'Circle'},
 {...item,kind:'Recess',x:2.7,y:.8,w:.6,h:.6,depth:.1},
 {...item,kind:'Window',x:2.8,y:2,w:.7,h:.7,shape:'Polygon',poly:[[0,0],[1,0],[1,.4],[.4,.4],[.4,1],[0,1]]}]]
const m=geometry(lines,0,height,.2,sets,list)
assert.equal(m.spaces.length,2);assert.equal(m.links.length,1);assert.equal(m.voids.length,3)
assert.equal(m.spaces[0].area,12);assert.equal(m.spaces[0].volume,36)
function solid(item){
 const edges=new Map(),key=v=>v.map(c=>Math.round(c*1e6)).join(' ')
 let vol=0
 for(const tri of item.faces){
  const [[a,b,c],[x,y,z],[u,v,w]]=tri
  vol+=(a*(y*w-z*v)+b*(z*u-x*w)+c*(x*v-y*u))/6
  for(let i=0;i<3;i++){
   const a=key(tri[i]),b=key(tri[(i+1)%3])
   if(a===b)continue
   const k=a<b?a+'|'+b:b+'|'+a
   const e=edges.get(k)||[0,0];e[+(a<b)]++;edges.set(k,e)
  }
 }
 for(const [k,v] of edges)assert.deepEqual(v,[1,1],item.layer+' open seam '+k)
 assert(vol>0);return vol
}
for(const o of [...m.items,...m.voids,...m.spaces])solid(o)
assert(Math.abs(solid(m.items[0])-((12-1.2*2.2-.49*.64-20*.25*.25*Math.sin(Math.PI/20))*.2-.036))<.00001)
console.log('Closed wall mesh, independent room solids, passage link, holes and recess volumes OK')
