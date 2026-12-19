// Node 22+ · deterministic local fixtures without any personal survey data.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {surfaces,previews,refine,refit,filterPixels,adjustPose,surveyObjects,furniture} from './orbit-ortho-317.js'
import {faces} from './orbit-capture-317.js'
const html=fs.readFileSync(new URL('./index.html',import.meta.url),'utf8')
const E=Function('return '+html.slice(html.indexOf('function captureEngine(){'),html.indexOf('function captureIfc(mesh)')))()()
const w=80,h=80,raw=new Uint8Array(w*h*6)
function put(x,y,z){
 const k=6*(x+w*y)
 raw[k]=z;raw[k+1]=z>>8;raw[k+2]=2;raw[k+3]=x;raw[k+4]=y;raw[k+5]=180
}
for(let y=0;y<h;y++)for(let x=0;x<w;x++)put(x,y,x<40?1900:3400)
put(20,20,900);put(66,25,4300)
const before=raw.slice()
assert.equal(filterPixels(raw,w,h,1,5,0),0)
assert.deepEqual(raw,before)
assert.equal(filterPixels(raw,w,h,1,5,3),2)
assert.equal(E.denoiseFrame(before,w,h,1,5,3),2)
assert.deepEqual(before,raw)
for(const x of [39,40]){
 const k=(x+20*w)*6
 assert.equal(raw[k]+256*raw[k+1],x===39?1900:3400)
}
const cloud=E.cloud(.035,7000,3),points=[]
for(let x=0;x<55;x++)for(let y=0;y<45;y++){
 const dx=x*.035+.012,dy=y*.035+.012,z=1.0+.004*Math.sin(x+3*y)
 points.push(dx,dy,z)
 cloud.add(dx,dy,z,80,100,220,2)
}
cloud.add(1,1,8,0,75,90,5)
for(let i=0;i<12;i++)for(let v=1;v<=3;v++)cloud.add(4,2,.1*i,1,2,3,v)
const result=cloud.finish()
assert(result.clean.rejected===1)
assert.equal(result.pos.length/3,55*45+12)
const las=E.las(result.pos,result.rgb)
assert.equal(new DataView(las).getUint32(107,true),result.pos.length/3)
const error=arr=>arr.reduce((a,v,i)=>i%3===2?a+Math.abs(1-v):a,0)
assert(error(result.pos.slice(0,points.length))<error(points))
const pose=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,1,2,1,40,40,40,40])
const shifts=new Float32Array([.01,.03,.02,.014])
assert.deepEqual(adjustPose(pose.slice(),0,{shifts}),E.aligned(pose.slice(),0,{shifts}))
const wall=[-1,0,1,0],room=[wall,[1,0,1,2],[1,2,-1,2],[-1,2,-1,0]]
const grid=[]
for(let x=-1;x<1;x+=.02)for(let z=0;z<2;z+=.04)grid.push(x,.05+.01*x,z)
const line=refit(wall,grid,0,2)
assert(Math.abs(line[1]-.04)<.003&&Math.abs(line[3]-.06)<.003)
const sheets=surfaces(room,faces(room),0,2,{})
assert.equal(sheets.length,6)
assert.deepEqual(sheets.at(-1).origin,[-1,0,2])
const buf=new ArrayBuffer(88+w*h*6)
new Float32Array(buf,8,20).set(pose)
for(let y=0;y<h;y++)for(let x=0;x<w;x++)put(x,y,x<40?2000:1000)
new Uint8Array(buf,88).set(raw)
const scan={recording:{depth:new Blob([buf]),stride:buf.byteLength,range:5,conf:1,clean:2},meta:{width:w,height:h,records:1}}
const [one]=await previews(scan,sheets.slice(0,1),E.aligned,.07,()=>{},()=>true,false)
const photo=await refine(one,scan,E.aligned,.01,.07,{read:async()=>null},()=>{},()=>true,false)
assert(Math.abs(photo.visible-.5)<.015)
assert.equal(photo.t.rgba[4*(100*200+70)+3],255)
assert.equal(photo.t.rgba[4*(100*200+120)+3],0)
assert.equal(await previews(scan,sheets,E.aligned,.075,()=>{},()=>false,true),undefined)
const obj=surveyObjects({meta:{surfaceMap:[{kind:'Seat?',hits:4,corners:[[0,0,.48],[1,0,.48],[1,.7,.48],[0,.7,.48]]}]}})
assert.equal(furniture(obj,0)[0].faces.length,12)
console.log('Passed noise, edge retention, LAS, wall refit, pose, orthophoto visibility, cancellation and furniture tests.')
