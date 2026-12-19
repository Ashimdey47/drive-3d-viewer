import {adjustPose,filterPixels} from './orbit-ortho-317.js'
// Orbit 3.16 · Wall-local reconstruction. Metres. Never treat missing returns as free space.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), len=l=>Math.hypot(l[2]-l[0],l[3]-l[1])
const pause=()=>new Promise(r=>setTimeout(r,0))
const cuts=['Door','Passage','Window','Overhead','Opening']
const kinds=[...cuts,'Recess','Projection','Beam','Column','Steps','Object']
const solids=k=>kinds.includes(k)&&!cuts.includes(k)&&k!=='Recess'
const palette={plane:'#589fff',bound:'#66eca0',edge:'#ffe267',possible:'#ff993d',conflict:'#ff666f',verified:'#39f2ff',locked:'#cc97ff',ignored:'#86959e'}
function frame(l,z,side=1){
 const L=len(l),a=(l[2]-l[0])/L,b=(l[3]-l[1])/L
 return {L,a,b,xyz:(u,v,d=0)=>[l[0]+a*u-b*d*side,l[1]+b*u+a*d*side,z+v],
 uv:([x,y,h])=>[a*(x-l[0])+b*(y-l[1]),h-z,(a*(y-l[1])-b*(x-l[0]))*side]}
}
const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
function outline(f){
 if(f.shape==='Polygon')return f.poly.map(([u,v])=>[f.x+u*f.w,f.y+v*f.h])
 if(f.shape==='Circle')return Array.from({length:40},(_,i)=>[f.x+f.w*(1+Math.cos(i*Math.PI/20))/2,f.y+f.h*(1+Math.sin(i*Math.PI/20))/2])
 return box(f.x,f.y,f.w,f.h)
}
function inside(p,x,y){
 let yes=false
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],[c,d]=p[j]
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes
 }
 return yes
}
const overlap=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1e-5&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>1e-5
function groups(mask,n,m,visit){
 const tmp=mask.slice()
 for(let k=0;k<tmp.length;k++){
  const tag=tmp[k];if(!tag)continue
  const q=[k];tmp[k]=0
  let x0=k%n,x1=x0,y0=k/n|0,y1=y0
  for(let s=0;s<q.length;s++){
   const i=q[s],x=i%n,y=i/n|0
   x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
   for(const j of [i-1,i+1,i-n,i+n])if(tmp[j]===tag&&Math.abs(j%n-x)<2){tmp[j]=0;q.push(j)}
  }
  visit(tag,q,x0,x1,y0,y1)
 }
}
function raster(l,z,H,spacing){
 const F=frame(l,z),n=clamp(Math.ceil(F.L/spacing),8,290),m=clamp(Math.ceil(H/spacing),8,200)
 const a=()=>new Float32Array(n*m)
 return {l,z,H,F,n,m,du:F.L/n,dv:H/m,flat:a(),far:a(),back:a(),front:a(),sum:a(),sq:a(),first:a(),baseline:a(),offsetBase:a(),offsetFirst:a(),r:a(),g:a(),b:a(),seen:a(),grad:a(),pair:a(),side:0,poses:[],through:[],mask:new Uint8Array(n*m)}
}
function observe(R,i,t,r,g,b,pose,side){
 R.seen[i]++;R.r[i]+=r;R.g[i]+=g;R.b[i]+=b
 if(Math.abs(t)<=.075){R.flat[i]++;return}
 if(t>.42){
  if(!R.far[i]++)R.first[i]=pose
  if(pose>=0){
   const a=R.poses[R.first[i]],p=R.poses[pose]
   R.baseline[i]=Math.max(R.baseline[i],Math.hypot(a[0]-p[0],a[1]-p[1],a[2]-p[2]))
  }
 }else if(t>=.095||t<=-.095&&t>-.95){
  if(pose>=0){
   if(!R.back[i]&&!R.front[i])R.offsetFirst[i]=pose
   const a=R.poses[R.offsetFirst[i]],p=R.poses[pose]
   R.offsetBase[i]=Math.max(R.offsetBase[i],Math.hypot(a[0]-p[0],a[1]-p[1],a[2]-p[2]))
  }
  if(t>0)R.back[i]++;else R.front[i]++
  R.sum[i]+=t;R.sq[i]+=t*t
 }
}
function project(R,matrix,pix,w,h,range,conf){
 const {l,F,z,n,m,du,dv}=R,M=matrix,[fx,fy,cx,cy]=M.subarray(16)
 const p=F.uv([M[12],-M[14],M[13]]),id=R.poses.push(p)-1,dist=Math.abs(p[2])
 if(id&&p[2]*R.poses[id-1][2]<0){
  const prev=R.poses[id-1],k=p[2]/(p[2]-prev[2])
  if(Math.hypot(...p.map((x,i)=>x-prev[i]))<.8)R.through.push([p[0]+k*(prev[0]-p[0]),p[1]+k*(prev[1]-p[1])])
 }
 if(dist<.24||dist>range+.6)return
 const rx=l[0]-M[12],rz=-l[1]-M[14],ry=z-M[13]
 const da=du*(M[0]*F.a-M[2]*F.b),db=du*(M[4]*F.a-M[6]*F.b),dd=du*(M[10]*F.b-M[8]*F.a)
 const a0=M[0]*rx+M[1]*ry+M[2]*rz+da/2,b0=M[4]*rx+M[5]*ry+M[6]*rz+db/2,d0=-M[8]*rx-M[9]*ry-M[10]*rz+dd/2
 const lum=new Float32Array(n);lum.fill(-1)
 for(let j=0;j<m;j++){
  const v=(j+.5)*dv
  let a=a0+M[1]*v,b=b0+M[5]*v,d=d0-M[9]*v,last=-1
  for(let x=0;x<n;x++,a+=da,b+=db,d+=dd){
   const i=j*n+x,above=lum[x],left=last
   last=lum[x]=-1
   if(d<.24||dist<.4*d)continue
   const u=Math.floor(cx+fx*a/d),y=Math.floor(cy-fy*b/d)
   if(u<0||u>=w||y<0||y>=h)continue
   const k=(y*w+u)*6,depth=(pix[k]+256*pix[k+1])*.001
   if(depth<.2||depth>range||pix[k+2]<Math.max(conf,1))continue
   const t=(depth/d-1)*dist
   if(t<-.98)continue
   R.side+=Math.sign(p[2])
   const r=pix[k+3],g=pix[k+4],blue=pix[k+5]
   observe(R,i,t,r,g,blue,id)
   last=lum[x]=.299*r+.587*g+.114*blue
   if(above>=0||left>=0){
    R.pair[i]++
    if((left>=0&&Math.abs(last-left)>28)||(above>=0&&Math.abs(last-above)>28))R.grad[i]++
   }
  }
 }
}
function classify(R){
 const {n,m,flat,far,front,back,seen,mask,du,dv,H,baseline}=R
 const edge=new Uint8Array(n*m),flatMask=edge.slice(),cand=[]
 for(let i=0;i<mask.length;i++){
  if(!seen[i])continue
  for(const c of [R.r,R.g,R.b])c[i]/=seen[i]
  const total=seen[i],strong=Math.max(far[i],back[i],front[i])
  if(strong>=Math.max(1,total*.57))mask[i]=far[i]===strong?1:back[i]===strong?2:3
  else if(strong>0&&strong>=total*.24)mask[i]=4
  if(R.grad[i]>=2&&R.grad[i]>=R.pair[i]*.38)edge[i]=1
 }
 // Close single-pixel gaps without assigning any votes to an unobserved ray.
 const raw=mask.slice()
 for(let y=1;y<m-1;y++)for(let x=1;x<n-1;x++){
  const i=y*n+x
  if(raw[i]===4||raw[i]===0){
   if(raw[i-1]&&raw[i-1]===raw[i+1])mask[i]=raw[i-1]
   else if(raw[i-n]&&raw[i-n]===raw[i+n])mask[i]=raw[i-n]
  }
  if(flat[i]&&!mask[i]&&![i,i-1,i+1,i+n,i-n].some(a=>edge[a]))flatMask[i]=5
 }
 function region(tag,q,x0,x1,y0,y1){
  const nx=x1-x0+1,ny=y1-y0+1,w=nx*du,h=ny*dv,fill=q.length/(nx*ny)
  if(nx<4||ny<4||w<.14||h<.14||w*h<.038||fill<.45||q.length>.78*n*m||tag===5&&(fill<.74||x0<2||y0<2||x1>=n-2||y1>=m-2))return
  let stable=0,supported=0,against=0,proof=0,delta=0,sq=0,count=0,disk=0,outlineVotes=0
  for(const i of q){
   const t=seen[i]
   if(R.offsetBase[i]>.22&&Math.max(back[i],front[i])>=Math.max(4,.93*t))stable++
   supported+=far[i];against+=t-far[i]
   if(far[i]>=3&&far[i]>=.84*t&&baseline[i]>=.18)proof++
   delta+=R.sum[i];sq+=R.sq[i];count+=back[i]+front[i]
   if(Math.hypot((i%n-x0+.5)/nx-.5,((i/n|0)-y0+.5)/ny-.5)<.5)disk++
  }
  const border=(x,y,dx,dy,N,ax,ay)=>{
   let k=0
   for(let j=0;j<N;j++,x+=dx,y+=dy){
    for(let a=0;a<4;a++){
     const u=x+ax*a,v=y+ay*a,i=v*n+u
     if(u>=0&&v>=0&&u<n&&v<m){
      if(edge[i])outlineVotes++
      if(flat[i]&&flat[i]>=.55*seen[i]){k++;break}
     }
    }
   }
   return k/N
  }
  const sides=[border(x0-1,y0,0,1,ny,-1,0),border(x1+1,y0,0,1,ny,1,0),border(x0,y0-1,1,0,nx,0,-1),border(x0,y1+1,1,0,nx,0,1)]
  const bottom=y0*dv<.12,top=(m-1-y1)*dv<.09
  const rim=Math.min(sides[0],sides[1],bottom?1:sides[2],top?1:sides[3])
  const x=x0*du,y=bottom?0:y0*dv,height=(top?H:(y1+1)*dv)-y
  const travel=R.through.some(([u,v])=>u>=x&&u<=x+w&&v>=y&&v<=y+height)
  const ratio=supported/Math.max(1,supported+against),coverage=proof/(nx*ny)
  const round=fill>.66&&fill<.87&&Math.abs(w/h-1)<.13&&disk/q.length>.91&&!bottom&&!top
  const bounded=rim>.5&&!(top&&bottom&&!travel)
  const open=tag===1&&bounded&&ratio>.92&&coverage>(round?.61:.82)&&(travel||bottom&&height>1.72&&w>.54&&w<3&&coverage>.9&&rim>.72||!bottom&&!top&&rim>.9&&coverage>.955&&ratio>.985&&outlineVotes>nx+ny&&w>.25&&h>.28)
  const mean=delta/(count||1),spread=Math.sqrt(Math.max(0,sq/(count||1)-mean*mean))
  const stableDepth=stable/(nx*ny)>.91&&rim>.87&&spread<.017&&fill>.96&&outlineVotes>.45*(nx+ny)
  const verified=open||stableDepth&&(tag===2&&mean<.13||tag===3&&(top&&w>h*1.8||bottom&&h>w*2.8))
  const conflict=tag===4||tag===1&&ratio<.8||tag===2&&spread>.075
  const shape=round?'Circle':'Rectangle',diam=Math.min(w,height)
  let kind=tag===2?'Recess':tag===3?(top&&w>1.8*h?'Beam':bottom&&h>2.8*w?'Column':spread>.07?'Object':'Projection'):bottom?(travel?'Passage':'Door'):top?'Overhead':'Window'
  let steps=4,extension=Math.abs(mean)
  // Only propose a stair when consecutive tread bands recede monotonically.
  if(tag===3&&bottom&&h>.35&&w>.4&&spread>.08){
   const rows=[]
   for(let j=y0;j<=y1;j++){
    const row=[]
    for(let a=x0;a<=x1;a++){
     const i=j*n+a
     if(front[i]&&front[i]>=.8*seen[i])row.push(-R.sum[i]/front[i])
    }
    if(row.length>.6*nx)rows.push(row.sort((a,b)=>a-b)[row.length>>1])
   }
   const bands=[]
   for(const v of rows){
    const last=bands.at(-1)
    if(last&&Math.abs(v-last.d)<.055){last.d=(last.d*last.n+v)/(last.n+1);last.n++}
    else bands.push({d:v,n:1})
   }
   if(rows.length>.8*ny&&bands.length>=3&&bands.length<=16&&bands.every((b,i)=>b.n*dv>=.07&&b.n*dv<.38&&(!i||bands[i-1].d-b.d>.10))){
    kind='Steps';steps=bands.length;extension=bands[0].d
   }
  }
  if(tag===5&&outlineVotes<.18*(nx+ny))return
  const status=verified?'verified':conflict?'conflict':tag===1?'possible':'edge'
  cand.push({x,y,w:round?diam:w,h:round?diam:height,shape,kind,status,depth:clamp(extension||.08,.02,.95),steps,
   proof:tag===5?'Colour boundary on a flat surface.':tag===1?Math.round(coverage*100)+'% with 3+ rays from separated views'+(travel?' · Camera crossed':'')+' · '+Math.round(100*rim)+'% weakest border':
    tag===4?'Conflicting depth returns.':Math.round(Math.abs(mean)*100)+' cm '+(tag===2?'behind':'in front')+' · '+Math.round(100*spread)+' cm variation',
   source:'scan'})
 }
 groups(mask,n,m,region);groups(flatMask,n,m,region)
 R.edge=edge;R.side=R.side<0?-1:1
 const rank=f=>({verified:6,possible:4,edge:2,conflict:1}[f.status])+Math.min(1,f.w*f.h)
 R.features=[]
 for(const f of cand.sort((a,b)=>rank(b)-rank(a))){
  if(f.status==='verified'&&R.features.some(g=>g.status==='verified'&&overlap(f,g)))f.status='possible'
  if(R.features.length<36)R.features.push(f)
 }
 return R
}


function fromPhone(walls,meta){
 let missed=0,matched=0
 if(Array.isArray(meta.surfaceHints))for(const mark of meta.surfaceHints.slice(0,32)){
  if(!['Opening','Recess','Object','Projection','Ignore'].includes(mark?.action)||mark.corners?.length!==4||!Array.isArray(mark.corners)||!mark.corners.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)))continue
  let win,score=.17
  for(const [idx,R] of walls.entries()){
   const pts=mark.corners.map(R.F.uv)
   const d=Math.max(...pts.map(q=>Math.abs(q[2])))
   if(d>=score)continue
   const u=pts.map(a=>a[0]),v=pts.map(a=>a[1]),x=Math.max(0,Math.min(...u)),y=Math.max(0,Math.min(...v))
   const w=Math.min(R.F.L,Math.max(...u))-x,h=Math.min(R.H,Math.max(...v))-y
   if(w<.09||h<.09||w<.8*(Math.max(...u)-Math.min(...u))||h<.8*(Math.max(...v)-Math.min(...v)))continue
   const kind=mark.action==='Opening'?(y<.11?'Door':'Window'):mark.action==='Ignore'?'Opening':mark.action
   score=d;win={R,f:{x,y,w,h,shape:'Rectangle',kind,depth:clamp(Math.abs(+mark.depth)||.08,.02,1),steps:4,source:'iPhone',proof:'Marked during capture. Check position and size.',status:mark.action==='Ignore'?'ignored':'locked'}}
  }
  if(!win){missed++;continue}
  const {R,f}=win
  if(R.features.some(a=>a.status==='locked'&&overlap(f,a))){missed++;continue}
  R.features=R.features.filter(a=>!overlap(a,f));R.features.unshift(f);matched++
 }
 return {matched,missed}
}
export async function analyse(scan,lines,z,H,progress=()=>{},valid=()=>true){
 const area=lines.reduce((n,l)=>n+len(l)*H,0)
 const spacing=Math.max(scan.recording&&lines.length<9?.018:.032,Math.sqrt(area/520000))
 const walls=lines.map(l=>raster(l,z,H,spacing))
 const rec=scan.recording,meta=scan.meta
 if(rec){
  const frames=Math.min(100,meta.records)
  for(let i=0;i<frames;i++){
   const j=Math.round(i*(meta.records-1)/Math.max(1,frames-1)),off=j*rec.stride
   const buf=await rec.depth.slice(off,off+rec.stride).arrayBuffer()
   if(!valid())return
   const M=adjustPose(new Float32Array(buf,8,20),j,rec.fit),pix=new Uint8Array(buf,88)
   filterPixels(pix,meta.width,meta.height,rec.conf,rec.range,rec.clean)
   for(const R of walls)project(R,M,pix,meta.width,meta.height,rec.range,rec.conf)
   if(i%5===0){progress((i+1)/frames);await pause()}
  }
 }else{
  const {pos,rgb}=scan
  for(const [idx,R] of walls.entries()){
   for(let i=0;i<pos.length;i+=3){
    const dx=pos[i]-R.l[0],dy=pos[i+1]-R.l[1],d=R.F.a*dy-R.F.b*dx
    if(Math.abs(d)>.36)continue
    const u=(R.F.a*dx+R.F.b*dy)/R.du,v=(pos[i+2]-z)/R.dv
    if(u>=0&&v>=0&&u<R.n&&v<R.m)observe(R,(v|0)*R.n+(u|0),d,rgb[i],rgb[i+1],rgb[i+2],-1)
   }
   progress((idx+1)/walls.length);await pause();if(!valid())return
  }
 }
 for(const R of walls){
  classify(R)
  for(const k of ['flat','far','back','front','sum','sq','first','baseline','offsetBase','offsetFirst','grad','pair','poses','through'])delete R[k]
 }
 const marks=fromPhone(walls,meta)
 return {walls,marks}
}

// Join fit segments across a possible door only if an overhead strip of
// measured wall spans the gap. The raw lines remain available in Plan.
export function lintels(lines,scan,z,H){
 if(!scan.recording||H<2.05||lines.length>64)return lines
 const list=lines.slice(),pos=scan.pos
 let checks=0
 for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
  const l=list[i],F=frame(l,z),q=list[j],p=[q.slice(0,2),q.slice(2,4)].map(([x,y])=>F.uv([x,y,z])).sort((a,b)=>a[0]-b[0])
  if(p.some(v=>Math.abs(v[2])>.045))continue
  const before=p[1][0]<0,L=before?-p[1][0]:p[0][0]-F.L
  if(L<.47||L>2.1||++checks>20)continue
  const u0=before?-L:F.L,n=Math.ceil(L/.12),bins=new Uint16Array(n)
  for(let a=0;a<pos.length;a+=3){
   const v=pos[a+2]-z
   if(v<1.87||v>H-.14)continue
   const x=pos[a]-l[0],y=pos[a+1]-l[1],u=F.a*x+F.b*y-u0
   if(u>=0&&u<L&&Math.abs(F.a*y-F.b*x)<.05)bins[Math.floor(n*u/L)]++
  }
  if(bins.filter(x=>x>=4).length<n*.83)continue
  list[i]=[...F.xyz(Math.min(0,p[0][0]),0).slice(0,2),...F.xyz(Math.max(F.L,p[1][0]),0).slice(0,2)]
  list.splice(j--,1)
 }
 return list
}


const applied=f=>['locked','verified'].includes(f.status)
function sliceFace(loops,grid=loops){
 // Even/odd fill between successive vertex heights handles jambs which
 // coincide with the floor or ceiling. Share break points on adjacent strips.
 const levels=[...new Set(grid.flat().map(p=>p[1]))].sort((a,b)=>a-b)
 const spans=levels.map(y=>[...new Set(grid.flat().filter(p=>p[1]===y).map(p=>p[0]))].sort((a,b)=>a-b))
 const tris=[],boundary=new Map(),key=p=>p.map(v=>Math.round(v*1e7)).join(',')
 function add(poly){
  const p=poly.reduce((a,b)=>[a[0]+b[0]/poly.length,a[1]+b[1]/poly.length],[0,0])
  for(let i=0;i<poly.length;i++){
   const u=poly[i],v=poly[(i+1)%poly.length],a=key(u),b=key(v)
   if(a===b)continue
   tris.push([p,u,v])
   if(!boundary.delete(b+'|'+a))boundary.set(a+'|'+b,[u,v])
  }
 }
 for(let j=1;j<levels.length;j++){
  const y=levels[j-1],Y=levels[j],mid=(y+Y)/2,edges=[]
  if(Y-y<1e-7)continue
  for(const poly of loops)for(let i=0;i<poly.length;i++){
   const [a,b]=poly[i],[c,d]=poly[(i+1)%poly.length]
   if((b>mid)===(d>mid))continue
   const at=t=>a+(t-b)/(d-b)*(c-a)
   edges.push([at(y),at(Y)])
  }
  edges.sort((a,b)=>a[0]+a[1]-b[0]-b[1])
  for(let k=1;k<edges.length;k+=2){
   const [l,L]=edges[k-1],[r,R]=edges[k]
   if(r+R-l-L<1e-7)continue
   add([[l,y],...spans[j-1].filter(x=>x>l+1e-7&&x<r-1e-7).map(x=>[x,y]),[r,y],[R,Y],
    ...spans[j].filter(x=>x>L+1e-7&&x<R-1e-7).reverse().map(x=>[x,Y]),[L,Y]])
  }
 }
 return {tris,rim:[...boundary.values()]}
}
function prism(map,perimeter,lo,hi,holes=[],pockets=[],reverse=false){
 const out=[],loops=[perimeter,...holes],all=loops.concat(pockets.map(o=>o.p)),endpoints=[lo,...new Set(pockets.map(o=>o.end).sort((a,b)=>a-b)),hi]
 const tri=(a,b,c)=>out.push(reverse?[a,c,b]:[a,b,c])
 const point=(p,d)=>map(p[0],p[1],d)
 function cap(section,d,invert){
  for(const [p,q,r] of section.tris)tri(point(p,d),point(invert?r:q,d),point(invert?q:r,d))
 }
 for(let i=1;i<endpoints.length;i++){
  const a=endpoints[i-1],b=endpoints[i]
  const section=sliceFace(loops.concat(pockets.filter(o=>o.end<=a).map(o=>o.p)),all)
  if(i===1)cap(section,a,true)
  if(i===endpoints.length-1)cap(section,b,false)
  for(const [p,q] of section.rim){
   const u=point(p,a),v=point(q,a),w=point(q,b),t=point(p,b)
   tri(u,v,w);tri(u,w,t)
  }
 }
 for(const o of pockets)cap(sliceFace([o.p],all),o.end,false)
 return out
}
export function geometry(lines,z,H,W,sets,rooms){
 const items=[],spaces=[],links=[],voids=[]
 for(const [i,l] of lines.entries()){
  if(len(l)<.02)throw Error('Remove zero length walls first.')
  const list=sets[i]||[],side=list.side||1,F=frame(l,z,side),holes=[],niches=[],half=W/2
  const wall={layer:'Wall '+(i+1),height:H,rgb:[167,202,205],faces:[],wall:i}
  items.push(wall)
  for(const [j,f] of list.entries()){
   const p=outline(f),layer=f.kind+' '+(i+1)+'.'+(j+1)
   if(cuts.includes(f.kind)){
    holes.push(p)
    const voidItem={layer,wall:i,rgb:[83,211,216],faces:prism(F.xyz,p,-half,half,[],[],side>0),w:f.w,h:f.h,sill:f.y}
    voids.push(voidItem)
    if(f.y<=.12&&f.h>1.35){
     const ids=[-1,1].map(d=>{const [x,y]=F.xyz(f.x+f.w/2,0,d*.04);return rooms.findIndex(r=>inside(r.poly,x,y))})
     if(ids[0]>=0&&ids[1]>=0&&ids[0]!==ids[1])links.push({via:layer,rooms:ids.map(n=>n+1)})
    }
   }else if(f.kind==='Recess'){
    niches.push({p,end:half-Math.min(W*.9,f.depth)})
   }else{
    const add=(p,a,b,name)=>items.push({layer:name,type:f.kind,faces:prism(F.xyz,p,a,b,[],[],side>0),rgb:f.kind==='Object'?[215,163,105]:[113,166,189]})
    if(f.kind==='Steps'){
     for(let k=0;k<f.steps;k++)add(box(f.x,f.y,f.w,f.h*(1-k/f.steps)),half+k*f.depth/f.steps,half+(k+1)*f.depth/f.steps,layer+'-'+(k+1))
    }else add(p,half,half+f.depth,layer)
   }
  }
  wall.faces=prism(F.xyz,box(0,0,F.L,H),-half,half,holes,niches,side>0)
 }
 for(const [i,r] of rooms.entries()){
  const name='Room '+(i+1),build=(a,b)=>prism((x,y,h)=>[x,y,h],r.poly,a,b)
  items.push({layer:'Floor · '+name,type:'Floor',faces:build(z-.07,z),rgb:[133,137,134]},
    {layer:'Ceiling · '+name,type:'Ceiling',faces:build(z+H,z+H+.06),rgb:[205,215,218]})
  spaces.push({layer:name,type:'Space',area:r.area,volume:r.area*H,faces:build(z,z+H),rgb:[182,237,222]})
 }
 return {ox:0,oy:0,items,spaces,links,voids}
}
function planLines(lines,sets){
 const arr=[]
 for(const [i,l] of lines.entries()){
  const F=frame(l,0),pt=x=>F.xyz(x,0).slice(0,2)
  let from=0
  for(const f of sets[i].filter(f=>cuts.includes(f.kind)&&f.y<1.25&&f.y+f.h>.9).sort((a,b)=>a.x-b.x)){
   if(f.x-from>.001)arr.push([...pt(from),...pt(f.x)])
   if(f.kind==='Window')arr.push([...pt(f.x),...pt(f.x+f.w)])
   from=Math.max(from,f.x+f.w)
  }
  if(F.L-from>.001)arr.push([...pt(from),...pt(F.L)])
 }
 return arr
}

const ui=`
<style>
#scSurfaces{position:absolute;inset:0;display:grid;grid-template-rows:minmax(0,1fr) auto;padding:64px 12px 12px;gap:8px;background:radial-gradient(ellipse at center,#152932,#070e12)}
#scSurfaces canvas{display:block;width:100%;height:100%;cursor:crosshair;touch-action:manipulation}
#scSurfaceKey{display:flex;justify-content:center;flex-wrap:wrap;gap:4px 12px;font:12px system-ui}
#scSurfaceKey span:before{content:'';display:inline-block;width:8px;height:8px;border-radius:2px;background:currentColor;margin-right:5px}
#scLab #scBuilder h3{font:650 17px system-ui;margin:0 0 7px;color:#e2faf5}
#scLab #scBuilder .scRow{margin-bottom:8px}
#scLab #scBuilder label{margin-bottom:6px}
#scBuilder select,#scBuilder input{min-width:0}
#scLab #scBuilder label input,#scLab #scBuilder label select{min-height:34px;padding:5px 7px}
#scBuilder #scDetail{display:grid;grid-template-columns:1fr 1fr;gap:0 8px}
#scLab #scBuilder .sfNotice{border-left:2px solid #73d5b5;background:#1b3034;padding:8px 10px;margin:8px 0 12px;line-height:1.4}
#scLab #scBuilder .sfError{color:#ffb592}
#scLab #scWallSummary{margin:6px 0;color:#a6e8d4}
#scLab #scBuilder .scRow button{font-size:12px;min-height:37px;padding:6px 4px}
#scLab #scBuilder #scCommit{width:100%;margin-bottom:7px}
#scLab #scBuilder .scRow select{flex:4;width:100%;min-width:0}
@media(max-width:620px){#scSurfaceKey{font-size:10px;gap:3px 8px}#scSurfaces{padding:52px 5px 6px}}
</style>
<h3>Wall details</h3>
<div class="scRow"><button id="scPrevW" aria-label="Previous wall">‹</button><select id="scWalls" aria-label="Wall"></select><button id="scNextW" aria-label="Next wall">›</button></div>
<div class="scRow"><select id="scLook" aria-label="Wall view"><option>Colour + edges</option><option>Depth</option><option>Colour only</option><option>Drawing</option></select><button id="scSaveWall">PNG</button></div>
<p id="scWallSummary" role="status"></p>
<label>Wall details to review<select id="scChoices"></select></label>
<p id="scEvidence" class="sfNotice"></p>
<div class="scRow"><button id="scAddDetail">+ Rectangle</button><button id="scRound">+ Circle</button><button id="scTraceHole">+ Polygon</button></div>
<div id="scFeature" hidden>
<div id="scDetail">
<label>Feature<select id="scAction"></select></label>
<label>Shape<select id="scShape"><option>Rectangle</option><option>Circle</option><option>Polygon</option></select></label>
<label>From left (m)<input id="scLeftU" type="number" step=".01" min="0"></label>
<label>From floor (m)<input id="scBaseV" type="number" step=".01" min="0"></label>
<label>Width (m)<input id="scSpanU" type="number" step=".01" min=".03"></label>
<label>Height (m)<input id="scSpanV" type="number" step=".01" min=".03"></label>
<label>Depth (m)<input id="scDepthD" type="number" step=".01" min=".01" max="6"></label>
<label>Steps<input id="scCountD" type="number" step="1" min="2" max="32" value="4"></label>
</div>
<button id="scCommit" class="scMint">Create opening & lock</button>
<div class="scRow"><button id="scSkip">Ignore</button><button id="scRevert">Undo edit</button><button id="scStopEdit">Cancel</button></div>
</div>
<p id="scAlertD" role="alert" class="sfError"></p>
<div class="scRow"><button id="scSeeModel">View 3D walls</button><button id="scSeeSheet">Plan sheet</button></div>
<p id="scSpaceStats"></p>
<details><summary>Wall appearance &amp; saved edits</summary>
<label>3D wall finish<select id="scFinish"><option>Plain</option><option>Scan colour</option></select></label>
<label>Ceiling in 3D<select id="scLid"><option>Hidden for inspection</option><option>Visible</option></select></label>
<button id="scReverseFace">Flip wall face</button>
<p>Use the same scan and wall layout when restoring a saved review. Edits are held in memory until you save them.</p>
<div class="scRow"><button id="scWriteD">Save edits</button><button id="scReadD">Load edits</button><input id="scInputD" type="file" accept=".json" hidden></div>
</details>
<details><summary>How to check a wall</summary>
<p>Tap a marked detail or sketch your own. Set its dimensions and confirm it. Only cyan and purple details change the model. Ignore keeps the wall intact. A recess stops inside the wall. Flip the face if a projection points outside.</p>
<p>Colour comes from the recorded depth frames. Dark areas lack usable returns. Check mirrors, glass, blocked views and closed doors by hand. Confirm dimensions on site before using a drawing.</p>
<p>Plan wall lines define room area and volume. Edit them first. A changed wall, floor or height needs a fresh review.</p>
</details>`


const field={x:'LeftU',y:'BaseV',w:'SpanU',h:'SpanV',depth:'DepthD',steps:'CountD'}
const fix=v=>+v.toFixed(3)
const lookup={verified:'Verified',possible:'Check opening',edge:'Check edge',conflict:'Check depth',locked:'Locked',ignored:'Ignored'}
function validPoly(poly){
 if(!Array.isArray(poly)||poly.length<3||poly.length>80||!poly.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)))return false
 const sides=poly.map((a,i)=>[a,poly[(i+1)%poly.length]])
 const side=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
 if(Math.abs(sides.reduce((s,[a,b])=>s+side([0,0],a,b),0))<.02)return false
 return sides.every(([a,b],i)=>sides.every(([c,d],j)=>i===j||a===d||b===c||side(a,b,c)*side(a,b,d)>0||side(c,d,a)*side(c,d,b)>0||
   [0,1].some(k=>Math.max(a[k],b[k])<Math.min(c[k],d[k])||Math.min(a[k],b[k])>Math.max(c[k],d[k]))))
}
function validFeature(f,L,H){
 return kinds.includes(f.kind)&&['Rectangle','Circle','Polygon'].includes(f.shape)&&Object.keys(field).every(k=>Number.isFinite(f[k]))&&
  f.x>=0&&f.y>=0&&f.w>=.03&&f.h>=.03&&f.w*f.h<L*H-.0001&&f.x+f.w<=L+.000001&&f.y+f.h<=H+.000001&&f.depth>=.01&&f.depth<=6&&Number.isInteger(f.steps)&&f.steps>=2&&f.steps<=32&&
  (f.shape!=='Circle'||Math.abs(f.w-f.h)<.0001)&&(f.shape!=='Polygon'||validPoly(f.poly))&&(f.kind!=='Steps'||f.shape==='Rectangle')
}
function bitmap(R,mode){
 const c=document.createElement('canvas');c.width=R.n;c.height=R.m
 const ctx=c.getContext('2d'),im=ctx.createImageData(R.n,R.m)
 for(let i=0;i<R.seen.length;i++){
  const k=4*((R.m-1-(i/R.n|0))*R.n+i%R.n)
  const rgb=!R.seen[i]?(mode===4?[165,194,198]:[22,44,62]):mode===1?[[65,117,163],[244,151,61],[63,198,196],[182,130,87],[197,77,88]][R.mask[i]]:
   mode===0&&R.edge[i]?[251,217,78]:[R.r[i],R.g[i],R.b[i]]
  im.data[k]=rgb[0];im.data[k+1]=rgb[1];im.data[k+2]=rgb[2];im.data[k+3]=255
 }
 ctx.putImageData(im,0,0);return c
}
export function surfaceStudio({s,lines,scan,floor,val,outside,notes,rooms,select,save,pick,active,ready}){
 const tab=document.createElement('button');tab.textContent='Openings';tab.id='scEdges';s('Model').before(tab)
 const pane=document.createElement('div');pane.id='scBuilder';pane.hidden=true;pane.innerHTML=ui;s('Work').before(pane)
 const art=document.createElement('div');art.id='scSurfaces';art.hidden=true
 art.innerHTML='<canvas id="scElevation" aria-label="Wall elevation. Tap an outline to review its dimensions."></canvas><div id="scSurfaceKey"></div>'
 s('Viewer').append(art)
 const canvas=s('Elevation'),ctx=canvas.getContext('2d'),panel=pane.closest('.scPanel')
 const set=(id,t)=>s(id).textContent=t,alert=t=>set('AlertD',t||'')
 const meta=()=>scan()?.meta,layout=()=>JSON.stringify([lines(),floor(),+s('Height').value])
 const wall=()=>walls[wi],feature=()=>wall()?.features[fi]
 let walls=[],wi=0,fi=-1,epoch=0,key='',pos=null,draft=null,poly=null,undo=[],live=false,marks={},busy=false,msg='',timer,initial=[]
 const showStatus=()=>{set('WallSummary',msg);set('LaunchText',msg)}
 const launch=document.createElement('div')
 launch.innerHTML='<button id="scLaunch" style="width:100%;margin-top:6px">Review wall openings</button><p id="scLaunchText"></p>'
 s('Plans').prepend(launch)
 const asPlan=f=>({kind:f.kind==='Window'||f.y>.15?'Window':f.kind==='Door'?'Door':'Passage',w:f.w})
 function activeSets(){
  const ok=key===layout(),H=+s('Height').value
  return lines().map((l,i)=>{
   const L=len(l),r=ok?walls[i]:null,items=r?.features.filter(applied)||[]
   items.side=r?.side||1
   const mark=notes()[i]
   if(mark&&mark.w<L){
    const w=mark.w,x=clamp(mark.t*L-w/2,0,L-w),y=mark.kind==='Window'?.32*H:0
    const old={x,y,w,h:Math.min(H-y,mark.kind==='Window'?1.2:2.1),kind:mark.kind,shape:'Rectangle',plan:mark}
    if(!items.some(f=>overlap(f,old)))items.push(old)
   }
   return items
  })
 }
 function plan(){return activeSets().map((a,i)=>a.filter(f=>cuts.includes(f.kind)).map(f=>f.plan||{...asPlan(f),t:(f.x+f.w/2)/len(lines()[i])}))}
 function build(){
  return geometry(lines(),floor(),val('Height'),val('Width'),activeSets(),rooms(lines()))
 }
 function scene(T,m){
  const group=new T.Group(),textured=s('Finish').selectedIndex===1&&key===layout()
  for(const o of m.items){
   if(o.type==='Ceiling'&&!s('Lid').selectedIndex)continue
   const geo=new T.BufferGeometry(),r=textured&&walls[o.wall],p=[],uv=[]
   for(const face of o.faces)for(const v of face){
    p.push(...v)
    if(r){const [u,y]=r.F.uv(v);uv.push(u/r.F.L,y/r.H)}
   }
   geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.computeVertexNormals()
   const style={roughness:.86,side:T.DoubleSide,flatShading:true}
   if(r){
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    style.map=new T.CanvasTexture(bitmap(r,4));style.map.colorSpace=T.SRGBColorSpace
   }else style.color=new T.Color('rgb('+o.rgb.join(',')+')')
   group.add(new T.Mesh(geo,new T.MeshStandardMaterial(style)))
  }
  return group
 }
 function invalidate(){
  clearTimeout(timer);epoch++;busy=false;key='';walls=[];initial=[];marks={};undo=[];draft=poly=pos=null;fi=-1;msg=''
 }
 function reset(){
  invalidate();live=false;pane.hidden=art.hidden=true;tab.hidden=true;wi=0;set('LaunchText','');alert()
 }
 function detect(){
  reset();tab.hidden=outside()
  if(outside()||!lines().length)return
  msg='Preparing wall views…';showStatus()
  timer=setTimeout(start,80)
 }
 async function start(){
  if(!scan()||outside()||busy&&layout()===key)return
  if(!lines().length){invalidate();msg='Draw a wall in Plan to start.';showStatus();return}
  const previous=walls,history=initial
  invalidate();const token=epoch
  key=layout();busy=true
  msg='Checking depth and colour…';showStatus()
  if(live)refresh()
  try{
   const list=lines().map(l=>l.slice())
   if(list.some(l=>len(l)<.02))throw Error('Correct short lines in Plan first.')
   const H=val('Height'),z=floor()
   if(list.length>120)throw Error('Reduce the plan to 120 walls or fewer to review details.')
   const result=await analyse(scan(),list,z,H,p=>{msg='Checking walls · '+Math.round(100*p)+'%';showStatus()},()=>token===epoch&&layout()===key)
   if(!result||token!==epoch)return
   walls=result.walls;marks=result.marks
   initial=walls.map(r=>structuredClone(r.features))
   for(const [i,r] of walls.entries()){
    const j=previous.findIndex(a=>a.H===H&&a.z===z&&a.l.every((v,k)=>v===r.l[k]))
    if(j>=0){r.features=previous[j].features;r.side=previous[j].side;initial[i]=history[j]}
   }
   busy=false;summary()
   if(live)refresh();else ready()
  }catch(e){if(token===epoch){msg=e.message;showStatus();if(live)refresh()}}
  finally{if(token===epoch)busy=false}
 }
 function summary(){
  const list=walls.flatMap(a=>a.features)
  msg=walls.length+' walls · '+list.filter(applied).length+' applied · '+list.filter(a=>!applied(a)&&a.status!=='ignored').length+' to check'
  if(marks.matched)msg+=' · '+marks.matched+' iPhone marks'
  if(marks.missed)msg+=' · '+marks.missed+' unmatched marks. Check Plan.'
  showStatus()
 }
 function stats(){
  if(!walls.length)return
  const list=rooms(lines()),area=list.reduce((sum,r)=>sum+r.area,0)
  const links=activeSets().some(a=>a.length)?build().links:[]
  set('SpaceStats',!list.length?'Close the wall outlines in Plan to measure rooms.':list.length+' closed room'+(list.length>1?'s':'')+' · '+area.toFixed(2)+' m² · '+(area*wall().H).toFixed(2)+' m³'+(list.length>1?' · '+links.length+' connections':'')+
  (list.length>1?' '+list.map((r,i)=>'Room '+(i+1)+' · '+r.area.toFixed(2)+' m² · '+(r.area*wall().H).toFixed(2)+' m³').join(' / '):'')+links.map(l=>' · '+l.via+' connects '+l.rooms.join(' and ')).join(''))
 }
 function view(to){
  const was=live;live=to==='Edges';tab.setAttribute('aria-pressed',String(live))
  pane.hidden=art.hidden=!live;s('Work').hidden=live
  if(live){
   if(active()>=0)wi=active()
   if(key!==layout()||!busy&&!walls.length)start()
   refresh()
  }
  if(was!==live)panel.scrollTop=0
 }
 function refresh(){
  wi=clamp(wi,0,Math.max(walls.length-1,0))
  const r=wall()
  s('Walls').replaceChildren(...walls.map((a,i)=>new Option('Wall '+(i+1)+' · '+a.F.L.toFixed(2)+' m',i)))
  s('Walls').selectedIndex=wi
  for(const id of ['AddDetail','Round','TraceHole','SaveWall','ReverseFace','PrevW','NextW','WriteD','ReadD'])s(id).disabled=!r
  set('SpaceStats','');alert();summaryIfReady()
  choices(r?.features.findIndex(f=>f.status!=='ignored')??-1)
 }
 function summaryIfReady(){if(walls.length){summary();stats()}}
 function choices(idx){
  const list=wall()?.features||[]
  s('Choices').replaceChildren(...list.map((f,i)=>new Option((i+1)+' · '+f.kind+' · '+lookup[f.status],i)),new Option('No selection','-1'))
  choose(idx)
 }
 function choose(idx){
  fi=idx;draft=feature()?structuredClone(feature()):null
  s('Choices').value=String(idx);poly=null;set('TraceHole','+ Polygon');alert();form()
 }
 function form(){
  s('Feature').hidden=!draft&&!undo.length
  for(const id of ['Detail','Commit','Skip','StopEdit'])s(id).hidden=!draft
  s('Revert').disabled=!undo.length
  if(!draft){
   set('Evidence',poly?'Tap each corner on the wall. Then press Finish.':!wall()?msg:'Tap an outline or add a shape. Only verified and locked details affect the model.')
  }else{
   const f=draft
   set('Evidence',(f.source==='iPhone'?'iPhone · ':'')+(lookup[f.status]||'New detail')+' · '+f.proof)
   s('Evidence').style.borderColor=palette[f.status]||palette.edge
   s('Action').value=f.kind;s('Shape').value=f.shape;s('Shape').lastElementChild.disabled=!f.poly
   for(const [k,id] of Object.entries(field))s(id).value=fix(f[k])
   updateForm()
  }
  draw()
 }
 function updateForm(){
  const k=s('Action').value
  s('DepthD').parentElement.hidden=cuts.includes(k)
  s('CountD').parentElement.hidden=k!=='Steps'
  s('SpanV').disabled=s('Shape').value==='Circle'
  set('Commit',(feature()?.status==='locked'?'Update ': 'Create ')+(cuts.includes(k)?'opening':k.toLowerCase())+' & lock')
  set('Skip',feature()?.status==='ignored'?'Restore suggestion':'Ignore')
 }
 function read(){
  if(!draft)return
  draft.kind=s('Action').value;draft.shape=s('Shape').value
  for(const [k,id] of Object.entries(field))draft[k]=s(id).valueAsNumber
  if(draft.shape==='Circle')s('SpanV').value=draft.h=draft.w
  if(draft.kind==='Recess'&&draft.depth>+s('Width').value*.9)alert('A niche must leave some wall behind it. Maximum depth '+(+s('Width').value*.9).toFixed(3)+' m.')
  else alert()
  updateForm();draw()
 }
 function push(){
  undo.push({wi,features:structuredClone(wall().features),side:wall().side});if(undo.length>48)undo.shift()
 }
 function apply(skip){
  const r=wall(),list=r.features
  if(skip&&!feature()){choose(-1);return}
  if(!skip)read()
  const f=structuredClone(skip?feature():draft)
  if(skip){f.status=f.status==='ignored'?'edge':'ignored'}
  else{
   f.status='locked'
   for(const [k,lim] of [['w',r.F.L-f.x],['h',r.H-f.y]])if(f[k]>lim&&f[k]-lim<.001)f[k]=lim
   if(f.kind==='Recess'&&f.depth>+s('Width').value*.9+1e-6)return alert('Maximum recess depth '+(+s('Width').value*.9).toFixed(3)+' m. Increase the wall thickness for a deeper niche.')
   if(!validFeature(f,r.F.L,r.H))return alert('Check dimensions. Keep the shape inside the wall. Steps need a rectangle.')
   if(list.some((a,i)=>i!==fi&&applied(a)&&overlap(f,a)))return alert('Overlapping detail. Resize or ignore the other applied detail first.')
   if(list.length>=100&&fi<0)return alert('This wall already has 100 details.')
  }
  push();if(fi<0)fi=list.length
  list[fi]=f;summaryIfReady();choices(fi)
 }
 function add(shape,points){
  const r=wall(),L=r.F.L,H=r.H,w=Math.min(.9,.5*L,.6*H)
  if(s('Look').selectedIndex===2){s('Look').selectedIndex=0;s('Look').onchange()}
  fi=-1;poly=null;alert();set('TraceHole','+ Polygon');s('Choices').value='-1'
  const f={x:(L-w)/2,y:0,w,h:Math.min(2.1,H),kind:'Door',shape,depth:.08,steps:4,proof:'Set the position and dimensions in metres.',source:'manual'}
  if(shape==='Circle')Object.assign(f,{y:(H-w)/2,h:w,kind:'Opening'})
  if(points){
   const x=points.map(p=>p[0]),y=points.map(p=>p[1])
   f.x=Math.min(...x);f.y=Math.min(...y);f.w=Math.max(...x)-f.x;f.h=Math.max(...y)-f.y
   f.poly=points.map(([u,v])=>[(u-f.x)/f.w,(v-f.y)/f.h]);f.kind='Opening'
   if(!validPoly(f.poly)){choose(-1);alert('Trace a simple polygon without crossing edges.');return}
  }
  draft=f;form()
 }


 function draw(){
  if(!live)return
  const h=s('Tabs').getBoundingClientRect().height+17
  art.style.paddingTop=h+'px'
  const w=canvas.clientWidth,b=canvas.clientHeight,scale=Math.min(2,devicePixelRatio||1)
  canvas.width=w*scale;canvas.height=b*scale;ctx.scale(scale,scale)
  const R=wall()
  if(!R||w<60||b<55)return
  const L=R.F.L,H=R.H,k=Math.min((w-49)/L,(b-53)/H),left=(w-L*k)/2,bottom=(b+H*k)/2
  pos={k,left,bottom}
  const px=x=>left+x*k,py=y=>bottom-y*k
  const mode=s('Look').selectedIndex
  ctx.fillStyle='#1c3649';ctx.fillRect(left,py(H),k*L,k*H)
  if(mode!==3)ctx.drawImage(bitmap(R,mode),left,py(H),k*L,k*H)
  ctx.strokeStyle=palette.bound;ctx.lineWidth=2;ctx.strokeRect(left,py(H),k*L,k*H)
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#dfedf2';ctx.font='600 12px system-ui'
  ctx.fillText('Wall '+(wi+1)+'   ·   '+L.toFixed(2)+' × '+H.toFixed(2)+' m',w/2,py(H)-13,w-15)
  const path=pts=>{ctx.beginPath();for(const [x,y] of pts)ctx.lineTo(px(x),py(y))}
  for(const [i,f] of [...R.features.entries(),[-1,draft]]){
   if(mode===2||!f||i>=0&&(fi===i||f.status==='ignored')||i===-1&&(!validFeature(f,L,H)&&!Object.keys(field).every(t=>Number.isFinite(f[t]))))continue
   const color=palette[f.status]||palette.edge
   path(outline(f));ctx.closePath()
   ctx.fillStyle=color+(i===-1?'40':'1c');ctx.fill();ctx.lineWidth=i===-1?3:1.7;ctx.strokeStyle=color;ctx.stroke()
   if(i===-1){ctx.setLineDash([5,5]);ctx.strokeStyle='white';ctx.lineWidth=1;ctx.stroke();ctx.setLineDash([])}
   const u=px(f.x+f.w/2),v=py(f.y+f.h/2)
   ctx.fillStyle='#091720df';ctx.beginPath();ctx.arc(u,v,10,0,7);ctx.fill()
   ctx.fillStyle=color;ctx.fillText(i===-1?(fi<0?'+':fi+1):i+1,u,v)
  }
  if(poly){path(poly);ctx.strokeStyle=palette.locked;ctx.lineWidth=2;ctx.stroke()
   for(const [x,y] of poly){ctx.fillStyle='#fff';ctx.fillRect(px(x)-3,py(y)-3,6,6)}}
  ctx.fillStyle='#c7e4e8';ctx.font='12px system-ui'
  ctx.fillText(poly?poly.length+' corners · Tap wall to draw':draft?draft.kind+' · '+draft.w.toFixed(2)+' × '+draft.h.toFixed(2)+' m  ·  Sill '+draft.y.toFixed(2)+' m':'Floor level · '+R.z.toFixed(2)+' m',w/2,bottom+14,w-10)
 }
 const legend=s('SurfaceKey')
 for(const [k,name] of Object.entries({plane:'Plane',bound:'Boundary',edge:'Edge',possible:'Possible',conflict:'Conflict',verified:'Verified',locked:'Locked'})){
  const el=document.createElement('span');el.style.color=palette[k];el.textContent=name;legend.append(el)
 }
 canvas.onclick=e=>{
  const r=wall();if(!pos||!r)return
  const {k,left,bottom}=pos,u=(e.offsetX-left)/k,v=(bottom-e.offsetY)/k
  if(u<0||u>r.F.L||v<0||v>r.H)return
  if(poly){if(poly.length<80)poly.push([u,v]);draw();return}
  const hit=r.features.map((f,i)=>({f,i})).filter(({f})=>f.status!=='ignored'&&inside(outline(f),u,v)).sort((a,b)=>a.f.w*a.f.h-b.f.w*b.f.h)[0]
  if(hit)choose(hit.i)
  else if(draft&&fi===-1){
   s('LeftU').value=fix(clamp(u-draft.w/2,0,r.F.L-draft.w));s('BaseV').value=fix(clamp(v-draft.h/2,0,r.H-draft.h));read()
  }else choose(-1)
 }
 new ResizeObserver(draw).observe(canvas)
 s('Look').onchange=()=>{
  legend.innerHTML=''
  const items=s('Look').selectedIndex===1?{plane:'Wall',possible:'Beyond',verified:'Recess',conflict:'Mixed',front:'Nearer'}:{plane:'Plane',bound:'Boundary',edge:'Edge',possible:'Possible',conflict:'Conflict',verified:'Verified',locked:'Locked'}
  for(const [k,name] of Object.entries(items)){
   const el=document.createElement('span');el.style.color=palette[k]||'#cd9862';el.textContent=name;legend.append(el)
  }
  draw()
 }
 s('Action').replaceChildren(...kinds.map(k=>new Option(k,k)))
 tab.onclick=s('Launch').onclick=()=>select('Edges')
 function jump(i){wi=i;pick(i);refresh()}
 s('Walls').onchange=()=>jump(+s('Walls').value)
 s('PrevW').onclick=()=>jump((wi+walls.length-1)%walls.length)
 s('NextW').onclick=()=>jump((wi+1)%walls.length)
 s('Choices').onchange=()=>choose(+s('Choices').value)
 s('AddDetail').onclick=()=>add('Rectangle');s('Round').onclick=()=>add('Circle')
 s('TraceHole').onclick=()=>{
  if(!poly){choose(-1);poly=[];set('TraceHole','Finish');form()}
  else if(poly.length>=3)add('Polygon',poly)
  else choose(-1)
 }
 s('Detail').oninput=read;s('Commit').onclick=()=>apply(false);s('Skip').onclick=()=>apply(true)
 s('StopEdit').onclick=()=>choose(-1)
 s('Revert').onclick=()=>{const a=undo.pop();if(a){walls[a.wi].features=a.features;walls[a.wi].side=a.side;jump(a.wi)}}
 s('ReverseFace').onclick=()=>{push();wall().side*=-1;form();alert('Updated wall face. View 3D walls to check the direction.')}
 s('SeeModel').onclick=()=>select('Model');s('SeeSheet').onclick=()=>select('Sheet')
 s('SaveWall').onclick=()=>canvas.toBlob(b=>{if(b)save(b,'Orbit-wall-'+(wi+1)+'.png')})
 function signature(){return JSON.stringify([meta().created,meta().records,scan().pos.length,key])}
 s('WriteD').onclick=()=>{
  const model=build(),data={format:'OrbitWalls-1',signature:signature(),floor:floor(),height:val('Height'),thickness:val('Width'),walls:walls.map(r=>({line:r.l,side:r.side,details:r.features})),
   rooms:rooms(lines()).map(r=>({polygon:r.poly,area:r.area,volume:r.area*val('Height')})),connections:model.links}
  save(JSON.stringify(data,null,2),'Orbit-wall-review.json')
 }
 s('ReadD').onclick=()=>s('InputD').click()
 s('InputD').onchange=async e=>{
  const file=e.target.files[0],stamp=epoch;e.target.value='';if(!file)return
  try{
   if(file.size>4000000)throw Error()
   const data=JSON.parse(await file.text())
   if(stamp!==epoch)return
   if(data.format!=='OrbitWalls-1'||data.signature!==signature()||!Array.isArray(data.walls)||data.walls.length!==walls.length)throw Error()
   for(const [i,a] of data.walls.entries()){
    if(![-1,1].includes(a.side)||!Array.isArray(a.details)||a.details.length>100)throw Error()
    for(const [j,f] of a.details.entries()){
     if(!validFeature(f,walls[i].F.L,walls[i].H)||!Object.hasOwn(lookup,f.status)||typeof f.proof!=='string'||!['manual','scan','iPhone'].includes(f.source))throw Error()
     if(f.status==='verified'&&!initial[i].some(x=>JSON.stringify(x)===JSON.stringify(f)))throw Error()
     if(applied(f)&&a.details.slice(0,j).some(g=>applied(g)&&overlap(f,g)))throw Error()
    }
   }
   if(!confirm('Replace the current review with the saved details for this scan?'))return
   for(const [i,a] of data.walls.entries()){walls[i].features=a.details;walls[i].side=a.side}
   undo=[];refresh()
  }catch{alert('Use a valid Orbit wall review for this scan and the same wall layout.')}
 }
 return {detect,reset,view,plan,build,scene,lines:()=>planLines(lines(),activeSets()),
  changed(){if(!outside()&&key&&key!==layout()&&!busy){msg='Wall layout changed · Open details to recheck.';showStatus()}}}
}
