// Run with node --experimental-default-type=module tests/room-fit.mjs
import assert from 'node:assert/strict'
import {fitEnclosure} from '../orbit-capture-321.js'
import * as x from '../orbit-rooms-321.js'
import {planDrawing,dxf} from '../orbit-drawings-318.js'

const corners=[[0,0],[3.42426,0],[3.42426,3.52815],[0,3.52815]]
const lines=p=>x.pairs(p).map(([a,b])=>[...a,...b])
const box=fitEnclosure(lines(corners))
const candidate={p:box.lines.map(l=>l.slice(0,2)),method:'Fitted walls',z:0,H:2.65}
const scan={candidates:[candidate]}
const room=x.room(1,0,candidate)
const house={rooms:[room],links:[],width:.15,cutA:.5,cutB:.5}
const distances=r=>x.walls(r).map(w=>w.L.toFixed(2))
assert.deepEqual(distances(room),['3.42','3.53','3.42','3.53'])
assert.equal(x.area(room.p).toFixed(2),'12.08')
assert.ok(x.constrained(room))
assert.ok(!x.rectangular([[0,0],[2,0],[2.2,3],[0,3]]))
assert.ok(!x.rectangular([[0,0],[2,0],[0,3]]))
const cloud=[]
for(const w of x.walls(room))for(let i=0;i<72;i++)for(let z=.3;z<2.5;z+=.08){
 const t=(i+.5)/72
 cloud.push(...x.at(w,w.L*t,.055*t-.01),z)
}
const data={pos:Float32Array.from(cloud)}
const original=structuredClone(room.p)
assert.equal(x.cloudFit(house,room,data),4)
assert.ok(x.rectangular(room.p))
assert.notDeepEqual(room.p,original)
x.restoreOutline(house,room,scan)
assert.deepEqual(room.p,original)
assert.equal(x.cloudFit(house,room,data,'1-1'),1)
assert.ok(x.rectangular(room.p))
room.freeAngles=true
assert.equal(x.cloudFit(house,room,data),4)
assert.ok(!x.rectangular(room.p))
room.rot=.5;room.shift=[8,-14];room.p=room.p.map(q=>x.point(room,q))
room.p.push(room.p.shift())
room.walls[2].features.push({kind:'Door',shape:'Rectangle',w:.9,h:2.1,x:.45,y:0})
room.walls[2].lock=true
assert.throws(()=>x.restoreOutline(house,room,scan),/Unlock/)
room.walls[2].lock=false
x.restoreOutline(house,room,scan)
assert.deepEqual(room.p,original.map((_,i)=>x.point(room,original[(i+1)%4])))
assert.ok(x.constrained(room))
assert.equal(room.walls[2].features[0].kind,'Door')
assert.throws(()=>x.restoreOutline(house,room,{candidates:[]}),/No matching/)
const moved=structuredClone(room)
moved.id=2;moved.p=moved.p.map(p=>x.plus(p,x.walls(room)[0].n,x.walls(room)[1].L))
house.rooms.push(moved)
assert.equal(x.linkNear(house),1)
assert.throws(()=>x.restoreOutline(house,room,scan),/unlink/)
assert.doesNotMatch(dxf(house),/undefined|NaN/)
assert.ok(planDrawing(house).length>0)
console.log('Room fit, free angles, rotations, restore, locks, links, door and drawing checks passed.')
