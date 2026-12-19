// Orbit room builder. Survey geometry is in metres; all room rings face CCW.
import {faces,fitEnclosure} from './orbit-capture-321.js'
import {geometry,lintels} from './orbit-surfaces-317.js'
import {refit} from './orbit-ortho-317.js'
export const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]),plus=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1]],sub=(a,b)=>plus(a,b,-1)
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],cross=(a,b)=>a[0]*b[1]-a[1]*b[0],normal=a=>[-a[1],a[0]]
export const rotate=([x,y],a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]
export const point=(r,p)=>plus(rotate(p,r.rot),r.shift),local=(r,p)=>rotate(sub(p,r.shift),-r.rot)
export const mid=(a,b)=>plus(a,sub(b,a),.5),clamp=(v,a,b)=>Math.max(a,Math.min(v,b)),pairs=p=>p.map((a,i)=>[a,p[(i+1)%p.length]])
export const area=p=>pairs(p).reduce((s,[a,b])=>s+cross(a,b),0)/2
export const bounds=p=>{
 let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity
 for(const [a,b] of p){x=Math.min(x,a);y=Math.min(y,b);X=Math.max(X,a);Y=Math.max(Y,b)}
 return {x,y,X,Y,w:X-x,h:Y-y,c:[(x+X)/2,(y+Y)/2]}
}
export function inside(p,[x,y]){
 let v=false
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],[c,d]=p[j]
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)v=!v
 }
 return v
}
export function centre(p){
 const c=p.reduce((a,b)=>plus(a,b,1/p.length),[0,0])
 if(inside(p,c))return c
 const b=bounds(p)
 for(let i=1;i<20;i++)for(let j=1;j<20;j++){
  const q=[b.x+b.w*j/20,b.y+b.h*i/20]
  if(inside(p,q))return q
 }
 return c
}
function span(a,b){
 const L=dist(a,b),u=sub(b,a).map(x=>x/L)
 return {a,b,L,u,n:normal(u),m:mid(a,b)}
}
export const walls=r=>pairs(r.p).map(([a,b],i)=>({...span(a,b),r,i,id:r.id+'-'+i,code:r.id+'.'+(i+1),cfg:r.walls[i]}))
export const all=h=>h.rooms.flatMap(walls), get=(h,id)=>all(h).find(w=>w.id===id)
export const wallLine=w=>[...local(w.r,w.a),...local(w.r,w.b)]
export function gap(w,p){return dot(sub(p,w.a),w.n)}
export function along(w,p){return dot(sub(p,w.a),w.u)}
export function at(w,x,d=0){return plus(plus(w.a,w.u,x),w.n,d)}
export function closest(w,p){return dist(at(w,clamp(along(w,p),0,w.L)),p)}
function cut(a,b){
 const d=cross(a.u,b.u)
 if(Math.abs(d)<1e-6)return
 return at(a,cross(sub(b.a,a.a),b.u)/d)
}
function proper(a,b){
 const q=cut(a,b)
 return q&&along(a,q)>.001&&along(a,q)<a.L-.001&&along(b,q)>.001&&along(b,q)<b.L-.001
}
export function validate(p){
 if(!Array.isArray(p)||p.length<3||p.length>80||p.some(q=>q.length!==2||q.some(v=>!Number.isFinite(v)||Math.abs(v)>50000)))throw Error('Use at least three valid corners.')
 const edges=pairs(p).map(([a,b])=>span(a,b))
 if(area(p)<.15||edges.some(w=>w.L<.08||w.L>120))throw Error('Keep a closed room and wall lengths above 8 cm.')
 if(edges.some((a,i)=>edges.some((b,j)=>i!==j&&(proper(a,b)||j!==(i+edges.length-1)%edges.length&&closest(b,a.a)<.001))))throw Error('Room walls cannot cross or double back.')
}
const median=a=>a.sort((a,b)=>a-b)[a.length>>1]
export function levels(data,p,lo,hi){
 const bins=new Map(),pos=data.pos,b=bounds(p),edges=pairs(p).map(([a,b])=>span(a,b))
 for(let i=0;i<pos.length;i+=3){
  const x=pos[i],y=pos[i+1],z=pos[i+2]
  if(x<b.x||x>b.X||y<b.y||y>b.Y||z>lo+.46&&z<lo+1.85||!inside(p,[x,y])||edges.some(w=>Math.abs(gap(w,[x,y]))<.10))continue
  const bin=Math.round(z*40)
  if(!bins.has(bin))bins.set(bin,[])
  bins.get(bin).push(z)
 }
 function peak(test,defaultZ){
  const found=[...bins].filter(([k,a])=>test(k/40)&&a.length>=Math.max(28,area(p)*2)).sort((a,b)=>b[1].length-a[1].length)[0]
  return found?[median(found[1]),found[1].length]:[defaultZ,0]
 }
 const [z,f]=peak(x=>Math.abs(x-lo)<.45,lo),[t,c]=peak(x=>x>z+1.88&&x<hi+.3,hi)
 return {z,H:clamp(t-z,.5,30),f,c}
}
function simplify(poly){
 const p=poly.map(q=>q.slice(0,2))
 if(area(p)<0)p.reverse()
 for(let i=p.length-1;i>=0&&p.length>3;i--){
  const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length]
  if(dist(a,b)<.085||dist(b,c)<.085||dist(a,c)>.05&&Math.abs(gap(span(a,c),b))<.015)p.splice(i,1)
 }
 return p
}
function bridge(lines){
 const list=lines.map(l=>span(l.slice(0,2),l.slice(2,4))),extra=[]
 for(let i=0;i<list.length;i++)for(const w of list.slice(i+1)){
  const v=list[i]
  if(Math.abs(dot(v.u,w.u))<.993||Math.abs(gap(v,w.m))>.075)continue
  const pts=[v.a,v.b,w.a,w.b].sort((p,q)=>along(v,p)-along(v,q))
  if(Math.abs(dist(pts[0],pts[3])-v.L-w.L-dist(pts[1],pts[2]))>.04)continue
  const L=dist(pts[1],pts[2])
  if(L>=.42&&L<=1.7&&!list.some(e=>e!==w&&e!==v&&closest(e,mid(pts[1],pts[2]))<.15))extra.push([...pts[1],...pts[2]])
 }
 return extra
}
export function detect(data,E){
 const b=E.bounds(data.pos),fit=data.recording?.fit,lo=fit?.low??b.floor,hi=fit?.high??b.b[5]
 // Match the millimetre floor input used by the Quick tools plan.
 const raw=E.walls(data.pos,+lo.toFixed(3),1.15,.06),lines=lintels(raw,data,lo,hi-lo)
 const refs=fit?.referenceLines||[],outer=fitEnclosure(raw,refs)
 const candidates=[]
 const add=(poly,method)=>{
  const p=simplify(poly)
  try{validate(p)}catch{return}
  if(area(p)<.72||candidates.length>=40)return
  const c=centre(p)
  if(candidates.some(a=>dist(c,centre(a.p))<.28&&Math.abs(area(p)-area(a.p))<.2*area(p)))return
  const stats=levels(data,p,lo,hi);if(method.startsWith('Axis')&&!stats.f&&!stats.c)return; candidates.push({p,method,...stats})
 }
 const valid=list=>faces(list).filter(r=>r.area>.78&&r.space>.23)
 const connected=valid(lines),inferred=valid(lines.concat(bridge(lines)))
 const useGap=inferred.length>connected.length&&inferred.length>1
 const chosen=useGap?inferred:connected
 const grid=gridRooms(lines,refs)
 if(grid.length>=2&&grid.length>chosen.length&&raw.length>12){
  for(const g of grid)add(g.p,'Axis fit · '+Math.round(g.coverage*100)+'% line support. Review gaps')
 }else if(outer&&!outer.interior&&raw.length<=14&&chosen.length<=1)add(outer.lines.map(l=>l.slice(0,2)),'Fitted walls')
 else for(const f of chosen.sort((a,b)=>b.area-a.area))add(f.poly,useGap?'Check bridged gaps':'Connected walls')
 if(!candidates.length&&outer)add(outer.lines.map(l=>l.slice(0,2)),'Check four-wall estimate')
 if(!candidates.length&&lines.length>=2){
  const pts=lines.flatMap(l=>[l.slice(0,2),l.slice(2,4)]),main=lines.map(l=>span(l.slice(0,2),l.slice(2,4))).sort((a,b)=>b.L-a.L)[0],a=Math.atan2(main.u[1],main.u[0])
  const {x,y,X,Y}=bounds(pts.map(p=>rotate(p,-a)))
  add([[x,y],[X,y],[X,Y],[x,Y]].map(p=>rotate(p,a)),'Bounding estimate. Verify every wall')
 }
 const bridged=!!outer?.partial&&candidates.some(a=>a.method==='Fitted walls'||a.method==='Check four-wall estimate')
 return {lo,hi,lines,candidates,bridged}
}
export function room(id,src,candidate,name){
 const p=simplify(candidate.p)
 validate(p)
 return {id,src,p,name:name||'Room '+id,z:candidate.z,H:candidate.H,f:candidate.f,c:candidate.c,method:candidate.method,
 rot:0,shift:[0,0],dz:0,walls:p.map(()=>({lock:false,thick:0,features:[]}))}
}
export function group(h,key){
 const set=new Set([key])
 for(let more=true;more;){
  more=false
  for(const [a,b] of h.links)if(set.has(a)!==set.has(b)){set.add(a);set.add(b);more=true}
 }
 return all(h).filter(w=>set.has(w.id))
}
export function overlap(a,b){
 const l=along(a,b.a),r=along(a,b.b)
 return Math.min(a.L,Math.max(l,r))-Math.max(0,Math.min(l,r))
}
export function collisions(h){
 const out=[]
 for(const [i,a] of h.rooms.entries())for(const b of h.rooms.slice(i+1)){
  const aw=walls(a),bw=walls(b)
  const intrudes=(list,p)=>list.some(w=>[.08,.5,.92].some(t=>inside(p,at(w,w.L*t,.008))))
  if(aw.some(w=>bw.some(v=>proper(w,v)))||intrudes(aw,b.p)||intrudes(bw,a.p))out.push(a.name+' / '+b.name)
 }
 return out
}
export function validateHouse(h){
 for(const r of h.rooms){
  validate(r.p)
  if(!Number.isFinite(r.H)||r.H<.5||r.H>30||!Number.isFinite(r.z))throw Error('Enter a valid floor and room height.')
  for(const w of walls(r))for(const f of w.cfg.features)if(f.x+f.w>w.L+.001||f.y+f.h>r.H+.001)throw Error('A detail on wall '+w.code+' would be outside the wall. Edit the detail first.')
 }
 for(const [key,id] of h.links){
  const a=get(h,key),b=get(h,id)
  if(!a||!b||a.r===b.r||Math.abs(gap(a,b.a))>.003||Math.abs(gap(a,b.b))>.003||dot(a.u,b.u)>-.998||overlap(a,b)<.1)throw Error('That change would separate a joint. Unlink the walls first.')
 }
}
function replaceSides(r,edits){
 const w=walls(r),list=w.map(a=>edits.get(a.id)||a)
 const p=w.map((a,i)=>{
  const j=(i+w.length-1)%w.length
  if(!edits.has(a.id)&&!edits.has(w[j].id))return a.a
  const q=cut(list[j],list[i])
  if(!q)throw Error('These walls are parallel. Edit the room outline instead.')
  return q
 })
 for(const a of w.filter(w=>w.cfg.lock)){
  if(dist(a.a,p[a.i])>.001||dist(a.b,p[(a.i+1)%p.length])>.001)throw Error('This would move a fixed wall. Unlock it or adjust the opposite wall.')
 }
 r.p=p
}
export function moveSide(h,id,d){
 const set=group(h,id),edits=new Map(),w=get(h,id)
 if(set.some(a=>a.cfg.lock))throw Error('Unlock the fixed wall before moving it.')
 for(const v of set)edits.set(v.id,span(plus(v.a,w.n,d),plus(v.b,w.n,d)))
 for(const r of new Set(set.map(w=>w.r)))replaceSides(r,edits)
 validateHouse(h)
}
export function resize(h,id,L){
 const a=get(h,id)
 if(a.cfg.lock)throw Error('The selected wall is fixed.')
 const list=walls(a.r),end=list[(a.i+1)%list.length],start=list[(a.i+list.length-1)%list.length]
 const test=structuredClone(h)
 for(const [w,dir] of [[end,1],[start,-1]]){
  try{
   moveSide(test,w.id,dir*(L-a.L)*dot(a.u,w.n))
   if(Math.abs(get(test,id).L-L)<.002){Object.assign(h,test);return}
  }catch{}
  Object.assign(test,structuredClone(h))
 }
 throw Error('Both ends are constrained. Unlock a neighboring wall or change the offset.')
}
// A detected rectangle already has four intersecting planes. Separate slope
// estimates on the second pass would turn scan noise into a tapered room.
export function rectangular(p){
 if(p?.length!==4)return false
 const sides=pairs(p).map(([a,b])=>span(a,b))
 return sides.every((w,i)=>Math.abs(dot(w.u,sides[(i+1)%4].u))<1e-7)
}
export const constrained=r=>r.freeAngles!==true&&rectangular(r.p)

// Saved rooms may be rotated or translated. Match cyclically to preserve the
// selected wall, openings and thicknesses even if the first corner changed.
export function fittedOutline(r,scan){
 if(r.p.length!==4)return
 let best,score=Infinity
 for(const candidate of scan?.candidates||[]){
  if(candidate.p.length!==4)continue
  const exact=rectangular(candidate.p)
  // Connected outlines may have slight taper. Offer a rectangle only on
  // request and only when each measured edge supports a side.
  const shape=exact?candidate.p:fitEnclosure(pairs(candidate.p).map(([a,b])=>[...a,...b]))?.lines.map(l=>l.slice(0,2))
  if(!shape)continue
  const corners=shape.map(q=>point(r,q))
  for(let k=0;k<4;k++){
   const p=corners.map((_,i)=>corners[(i+k)%4])
   const delta=p.map((a,i)=>dist(a,r.p[i]))
   const s=Math.max(...delta)
   if(s<score&&s<=.35){score=s;best={p,exact}}
  }
 }
 return best
}
export function restoreOutline(h,r,scan){
 const p=fittedOutline(r,scan)?.p
 if(!p)throw Error('No matching rectangular outline. Check the scan and select a room again.')
 if(walls(r).some(w=>w.cfg.lock||group(h,w.id).length>1))throw Error('Unlock or unlink this room before restoring its corners.')
 const before=collisions(h)
 const old=r.p
 r.p=p
 try{
  validateHouse(h)
  if(collisions(h).some(name=>!before.includes(name)))throw Error('This would overlap another room. Check room positions first.')
 }catch(e){r.p=old;throw e}
 r.freeAngles=false
}
export function cloudFit(h,r,data,single){
 const changes=new Map(),before=walls(r),parallel=constrained(r)
 for(const w of before){
  if(single&&single!==w.id||w.cfg.lock||group(h,w.id).length>1)continue
  if(before.some(a=>a.cfg.lock&&(a.b===w.a||a.a===w.b)))continue
  try{
   const l=refit(wallLine(w),data.pos,r.z-r.dz,r.H)
   const fit=span(point(r,l),point(r,l.slice(2)))
   // An explicit refit can move a plane along its normal without turning it.
   if(parallel){
    const d=gap(w,fit.m)
    changes.set(w.id,span(at(w,0,d),at(w,w.L,d)))
   }else changes.set(w.id,fit)
  }catch{}
 }
 if(!changes.size)throw Error('No free wall had enough scan coverage to refit.')
 replaceSides(r,changes);validateHouse(h)
 return changes.size
}
export function linkNear(h,tolerance=.15){
 const list=all(h);let n=0
 const cache=new Map()
 const latest=v=>{
  const r=v.r
  if(!cache.has(r)||cache.get(r).points!==r.p)cache.set(r,{points:r.p,list:walls(r)})
  return cache.get(r).list[v.i]
 }
 for(let i=0;i<list.length;i++)for(const initial of list.slice(i+1)){
  const a=latest(list[i]),b=latest(initial)
  if(a.r===b.r||a.r.src!==b.r.src||dot(a.u,b.u)>-.9994||Math.max(Math.abs(gap(a,b.a)),Math.abs(gap(a,b.b)))>tolerance||overlap(a,b)<.35||group(h,a.id).some(w=>w.id===b.id))continue
  const master=b.cfg.lock||(!a.cfg.lock&&constrained(b.r)&&!constrained(a.r))?b:a,slave=master===b?a:b
  if(constrained(slave.r)&&Math.abs(cross(master.u,slave.u))>1e-7)continue
  const old=slave.r.p,prior=collisions(h)
  try{
   if(Math.abs(gap(master,slave.b))>.001||Math.abs(gap(master,slave.a))>.001){
    if(slave.cfg.lock||group(h,slave.id).length>1)continue
    replaceSides(slave.r,new Map([[slave.id,span(master.b,master.a)]]))
    validateHouse(h)
    if(collisions(h).some(name=>!prior.includes(name))){slave.r.p=old;continue}
   }
   h.links.push([master.id,slave.id]);n++
  }catch{slave.r.p=old}
 }
 validateHouse(h);return n
}
export function join(h,baseId,movingId,offset=0,level=true){
 const base=get(h,baseId),moving=get(h,movingId)
 if(!base||!moving||base.r===moving.r)throw Error('Choose a reference wall in another room.')
 // A newly placed scan has a single coordinate frame. Register the whole
 // scan on its first external match, preserving the other room offsets.
 const placeScan=moving.r.src!==base.r.src&&!h.links.some(pair=>{
  const [a,b]=pair.map(id=>get(h,id).r.src)
  return a!==b&&(a===moving.r.src||b===moving.r.src)
 })
 const set=new Set(placeScan?h.rooms.filter(r=>r.src===moving.r.src).map(r=>r.id):[moving.r.id])
 for(let again=true;again;){
  again=false
  for(const edge of h.links){
   const [a,b]=edge.map(id=>get(h,id).r.id)
   if(set.has(a)!==set.has(b)){set.add(a);set.add(b);again=true}
  }
 }
 if(set.has(base.r.id))throw Error('The rooms are already connected. Unlink before repositioning them.')
 const rot=Math.atan2(-base.u[1],-base.u[0])-Math.atan2(moving.u[1],moving.u[0])
 const target=plus(base.m,base.u,offset),delta=sub(target,rotate(moving.m,rot))
 const dz=level?base.r.z-moving.r.z:0
 const update=p=>plus(rotate(p,rot),delta)
 for(const room of h.rooms.filter(r=>set.has(r.id))){
  if(room.walls.some(w=>w.lock))throw Error('The moving room has a fixed wall. Choose it as the reference or unlock it.')
  room.p=room.p.map(update);room.rot+=rot;room.shift=update(room.shift);room.dz+=dz;room.z+=dz
 }
 h.links.push([baseId,movingId])
 validateHouse(h)
 if(collisions(h).length)throw Error('Room interiors overlap. Choose the facing wall or adjust the offset.')
}
export const effective=(h,w)=>group(h,w.id).find(v=>v.cfg.thick>0)?.cfg.thick||h.width
export const isHole=f=>['Door','Passage','Window','Opening','Overhead'].includes(f.kind)
export function details(h,w){
 const out=[]
 for(const a of group(h,w.id))for(const f of a.cfg.features){
  const x=along(w,at(a,f.x)),end=along(w,at(a,f.x+f.w)),y=f.y+a.r.z-w.r.z
  if(Math.min(x,end)<-.001||Math.max(x,end)>w.L+.001||y+f.h<-.001||y>w.r.H+.001)continue
  out.push({...f,x:Math.max(0,Math.min(x,end)),y,owner:a.id,poly:dot(w.u,a.u)<0?f.poly?.map(([x,y])=>[1-x,y]):f.poly})
 }
 return out
}
export function ranges(h){
 const done=new Set(),out=[]
 for(const axis of all(h)){
  if(done.has(axis.id))continue
  const members=group(h,axis.id)
  for(const w of members)done.add(w.id)
  const ends=[...new Set(members.flatMap(a=>[along(axis,a.a),along(axis,a.b)]).map(x=>+x.toFixed(6)))].sort((x,y)=>x-y)
  for(let i=1;i<ends.length;i++){
   const a=ends[i-1],b=ends[i]
   if(b-a<.001)continue
   const supported=members.filter(w=>closest(w,at(axis,(a+b)/2))<.005)
   if(!supported.length)continue
   const z=Math.min(...supported.map(w=>w.r.z)),H=Math.max(...supported.map(w=>w.r.z+w.r.H))-z
   const f=[]
   for(const w of members)for(const q of w.cfg.features){
    const x=along(axis,at(w,q.x)),y=along(axis,at(w,q.x+q.w)),l=Math.min(x,y),r=Math.max(x,y)
    if(l>=b-.001||r<=a+.001)continue
    if(l<a-.001||r>b+.001)throw Error('Detail on wall '+w.code+' crosses a joint. Move or split it.')
    f.push({...q,x:Math.max(0,l-a),y:q.y+w.r.z-z,poly:x>y?q.poly?.map(([x,y])=>[1-x,y]):q.poly})
   }
   out.push({...span(at(axis,a),at(axis,b)),z,H,features:f,width:effective(h,axis),members:supported})
  }
 }
 return out
}
export function model(h){
 const result={ox:0,oy:0,items:[],voids:[],links:[],spaces:[]}
 for(const [i,w] of ranges(h).entries()){
  const set=w.features.filter(f=>isHole(f)||['Recess','Projection','Object'].includes(f.kind))
  const m=geometry([[...w.a,...w.b]],w.z,w.H,w.width,[set],[])
  const code=w.members.map(a=>a.code).join(' + ')
  for(const obj of [...m.items,...m.voids]){
   obj.layer=obj.height?'Wall '+code:obj.layer.split(' ')[0]+' '+code+' '+i
   if(obj.wall!=null)obj.wall=i
  }
  result.items.push(...m.items);result.voids.push(...m.voids)
 }
 for(const r of h.rooms){
  const m=geometry([],r.z,r.H,h.width,[],[{poly:r.p,area:area(r.p)}])
  for(const a of [...m.items,...m.spaces])a.layer=a.layer.replace('Room 1',r.name)
  result.items.push(...m.items);result.spaces.push(...m.spaces)
 }
 return result
}

// Infer bounded regions for fragmented scans. Use the strong shared axes
// of repeated observations. Candidate boundaries still require review.
export function gridRooms(lines,refs){
 if(lines.length<7)return []
 let c=0,s=0
 for(const [x,y,a,b] of lines){const ang=Math.atan2(b-y,a-x)*4,w=(a-x)**2+(b-y)**2;c+=w*Math.cos(ang);s+=w*Math.sin(ang)}
 const angle=Math.atan2(s,c)/4
 if(Math.hypot(c,s)<1)return []
 const groups=[[],[]]
 for(const [source,weight] of [[refs,3],[lines,1]])for(const [x,y,a,b] of source){
  const p=rotate([x,y],-angle),q=rotate([a,b],-angle),length=dist(p,q)
  const i=Math.abs(p[0]-q[0])<Math.abs(p[1]-q[1])?0:1
  if(length<.85||Math.abs(p[i]-q[i])>.105*length)continue
  const z=(p[i]+q[i])/2,low=Math.min(p[1-i],q[1-i]),high=Math.max(p[1-i],q[1-i])
  const cluster=groups[i].find(g=>Math.abs(g.x-z)<.235)
  if(!cluster)groups[i].push({x:z,weight:length*weight,lines:[[low,high]]})
  else{
   cluster.x=(cluster.x*cluster.weight+length*weight*z)/(cluster.weight+length*weight)
   cluster.weight+=length*weight;cluster.lines.push([low,high])
  }
 }
 const [xs,ys]=groups.map(l=>l.sort((a,b)=>b.weight-a.weight).slice(0,21).sort((a,b)=>a.x-b.x))
 for(const axis of [xs,ys])for(const a of axis)a.lines.sort((a,b)=>a[0]-b[0])
 function support(segment,p,q){
  let sum=0,right=p
  for(const [a,b] of segment.lines){
   const l=Math.max(right,a-.1),r=Math.min(q,b+.1)
   if(r>l){sum+=r-l;right=r}
  }
  return sum/(q-p)
 }
 const out=[]
 for(const left of xs)for(const right of xs){
  const x=left.x,X=right.x
  if(X-x<.95||X-x>22)continue
  for(const base of ys)for(const top of ys){
   const y=base.x,Y=top.x
   if(Y-y<.95||Y-y>22||(X-x)*(Y-y)<1.5)continue
   const scores=[support(left,y,Y),support(right,y,Y),support(base,x,X),support(top,x,X)].sort((a,b)=>a-b)
   const sum=scores.reduce((a,b)=>a+b)
   if(sum<2.48||scores[1]<.49||scores[2]<.65)continue
   const divider=Math.max(0,...xs.filter(v=>v.x>x+.64&&v.x<X-.64).map(v=>support(v,y,Y)),...ys.filter(v=>v.x>y+.64&&v.x<Y-.64).map(v=>support(v,x,X)))
   if(divider>.62)continue
   const ends=(g,x)=>g.lines.some(a=>a.some(t=>Math.abs(t-x)<.24))
   const corners=[ends(left,y),ends(left,Y),ends(right,y),ends(right,Y),ends(base,x),ends(base,X),ends(top,x),ends(top,X)].filter(Boolean).length
   if(scores[0]<.2&&corners<4)continue
   out.push({x,X,y,Y,score:sum+corners*.12-divider*.8,coverage:sum/4})
  }
 }
 const accepted=[]
 for(const a of out.sort((a,b)=>b.score-a.score)){
  if(accepted.some(b=>Math.min(a.X,b.X)>Math.max(a.x,b.x)+.005&&Math.min(a.Y,b.Y)>Math.max(a.y,b.y)+.005))continue
  accepted.push(a)
 }
 return accepted.map(({x,y,X,Y,coverage})=>({p:[[x,y],[X,y],[X,Y],[x,Y]].map(p=>rotate(p,angle)),coverage}))
}
