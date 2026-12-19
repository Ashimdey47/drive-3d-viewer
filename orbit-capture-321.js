import {adjustPose,filterPixels} from './orbit-ortho-317.js'
export {orthoStudio,refit,surveyObjects,furniture} from './orbit-ortho-317.js'
import {lintels} from './orbit-surfaces-317.js'
export {surfaceStudio} from './orbit-surfaces-317.js'
// Orbit Capture · local room sheets and depth-registered video surfaces.
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const rot=([x,y],a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]
const move=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const m2=v=>v.toFixed(2)+' m²',metres=v=>v.toFixed(2)+' m'
const lineLen=l=>dist(l,l.slice(2))
function dominant(lines){
 let x=0,y=0
 for(const l of lines){
  const a=4*Math.atan2(l[3]-l[1],l[2]-l[0]),d=lineLen(l)**2
  x+=Math.cos(a)*d;y+=Math.sin(a)*d
 }
 return Math.atan2(y,x)/4
}
function rotateLines(lines,a){return lines.map(l=>[...rot(l,-a),...rot(l.slice(2),-a)])}
// Only offer a fitted enclosure when each side has actual measured support.
// A gap may be a doorway or lost tracking. Never classify it automatically.
export function enclosure(lines){
 const ang=dominant(lines),local=rotateLines(lines,ang)
 const groups=[[],[]]
 for(const l of local){
  const j=+(Math.abs(l[3]-l[1])>Math.abs(l[2]-l[0]))
  if(Math.abs(l[1-j]-l[3-j])>lineLen(l)*.15)continue
  const p=(l[1-j]+l[3-j])/2,a=Math.min(l[j],l[j+2]),b=Math.max(l[j],l[j+2])
  groups[j].push({p,a,b,d:b-a})
 }
 const pairs=groups.map(g=>{
  const sorted=g.slice().sort((a,b)=>b.d-a.d),p=sorted[0]
  if(!p)return []
  const q=sorted.find(v=>Math.abs(v.p-p.p)>1.0)
  return q?[p,q].sort((a,b)=>a.p-b.p):[]
 })
 if(pairs.some(a=>a.length<2))return
 const [[bottom,top],[left,right]]=pairs
 const w=right.p-left.p,h=top.p-bottom.p
 const bounds=[[left.p,right.p],[bottom.p,top.p]]
 let partial=false,interior=false
 for(let j=0;j<2;j++){
  const [a,b]=bounds[j],[lo,hi]=bounds[1-j]
  for(const side of pairs[j]){
   const overlap=Math.min(side.b,b)-Math.max(side.a,a)
   if(overlap<.62*(b-a))return
   if(overlap<.94*(b-a))partial=true
  }
  if(groups[j].some(q=>q.p>lo+.18&&q.p<hi-.18&&Math.min(q.b,b)-Math.max(q.a,a)>.36*(b-a)))interior=true
 }
 const pts=[[left.p,bottom.p],[right.p,bottom.p],[right.p,top.p],[left.p,top.p]].map(p=>rot(p,ang))
 return {lines:pts.map((p,i)=>p.concat(pts[(i+1)%4])),partial,interior,w,h}
}
// Only use repeat-pass references where a single enclosure is justified.
// The plan and the room builder must choose the same four planes.
export function fitEnclosure(edge,references){
 const outer=enclosure(edge)
 if(references?.length===4&&edge.length<=14&&!outer?.interior){
  const persistent=enclosure(references)
  if(persistent&&!persistent.interior)return persistent
 }
 return outer
}
function inside(poly,x,y){
 let yes=false
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [a,b]=poly[i],[c,d]=poly[j]
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes
 }
 return yes
}
const bounds=points=>{
 const x=points.map(p=>p[0]),y=points.map(p=>p[1])
 const l=Math.min(...x),b=Math.min(...y),r=Math.max(...x),t=Math.max(...y)
 return {l,b,r,t,w:r-l,h:t-b}
}
// Split walls at junctions. Follow each directed edge once to find bounded faces.
// A loose wall and a building bounding box must never become floor areas.
export function faces(lines){
 if(lines.length<3||lines.length>350)return []
 const pts=[],adj=[],links=[]
 function vertex(p){
  let j=pts.findIndex(q=>dist(p,q)<.025)
  if(j<0){j=pts.length;pts.push(p);adj.push(new Set())}
  return j
 }
 const segments=lines.map(l=>[l.slice(0,2),l.slice(2,4)]).filter(([a,b])=>dist(a,b)>.025)
 for(const [a,b] of segments){
  const cuts=[0,1],len=dist(a,b)
  for(const [c,d] of segments){
   const den=cross(a,b,d)-cross(a,b,c)
   if(Math.abs(den)>1e-8){
    const t=cross(c,d,a)/den,u=-cross(a,b,c)/den
    if(t>=0&&t<=1&&u>=-.024/dist(c,d)&&u<=1+.024/dist(c,d))cuts.push(t)
   }
   for(const q of [c,d])if(Math.abs(cross(a,b,q))<.024*len){
    const t=((q[0]-a[0])*(b[0]-a[0])+(q[1]-a[1])*(b[1]-a[1]))/(len*len)
    if(t>0&&t<1)cuts.push(t)
   }
  }
  cuts.sort((x,y)=>x-y)
  let last=vertex(a)
  for(const k of cuts.slice(1)){
   const id=vertex(move(a,b,k))
   if(id!==last){adj[id].add(last);adj[last].add(id);last=id}
  }
 }
 for(let j=0;j<pts.length;j++){
  const a=pts[j],angle=i=>Math.atan2(pts[i][1]-a[1],pts[i][0]-a[0])
  links[j]=[...adj[j]].sort((u,v)=>angle(u)-angle(v))
 }
 const seen=new Set(),rooms=[]
 for(let a=0;a<pts.length;a++)for(const b of links[a]){
  let u=a,v=b
  const poly=[]
  while(!seen.has(u+':'+v)){
   seen.add(u+':'+v);poly.push(pts[u])
   const l=links[v],w=l[(l.indexOf(u)+l.length-1)%l.length]
   u=v;v=w
  }
  if(poly.length<3||u!==a||v!==b)continue
  const area=poly.reduce((sum,p,i)=>sum+cross([0,0],p,poly[(i+1)%poly.length]),0)/2
  if(area<.15)continue
  const box=bounds(poly)
  let anchor,space=-1
  // Find an interior label point even in concave rooms.
  for(let i=1;i<10;i++)for(let j=1;j<10;j++){
   const x=box.l+box.w*i/10,y=box.b+box.h*j/10
   if(!inside(poly,x,y))continue
   let margin=Infinity
   for(let k=0;k<poly.length;k++){
    const p=poly[k],q=poly[(k+1)%poly.length]
    const t=clamp(((x-p[0])*(q[0]-p[0])+(y-p[1])*(q[1]-p[1]))/(dist(p,q)**2||1),0,1)
    margin=Math.min(margin,dist([x,y],move(p,q,t)))
   }
   const score=margin-.05*Math.hypot(x-(box.l+box.r)/2,y-(box.b+box.t)/2)
   if(score>space){space=score;anchor=[x,y]}
  }
  if(anchor)rooms.push({area,poly,anchor,space,...box})
 }
 return rooms.sort((a,b)=>b.anchor[1]-a.anchor[1]||a.anchor[0]-b.anchor[0])
}


// Two local 3D picks. Orbiting the camera reprojects the same world endpoints.
export function tapeMeasure(T,s,get){
 const bar=s('Tape'),canvas=s('Ruler'),ctx=canvas.getContext('2d'),viewer=s('Viewer')
 let on=false,picks=[],down
 const hint=()=>s('Hint').textContent=picks.length===2?'3D distance · Tap again to start a new measurement':picks.length?'Tap the second point · Drag to rotate':'Tap two points to measure · Drag to rotate'
 function draw(){
  if(!on)return
  const {cam}=get()
  const w=viewer.clientWidth,h=viewer.clientHeight
  canvas.width=w*2;canvas.height=h*2;ctx.scale(2,2)
  const pts=picks.map(p=>p.clone().project(cam)).map(q=>[(q.x+1)*w/2,(1-q.y)*h/2,q.z])
  if(pts.some(p=>Math.abs(p[2])>1))return
  if(pts.length===2){
   ctx.beginPath();ctx.moveTo(...pts[0].slice(0,2));ctx.lineTo(...pts[1].slice(0,2))
   ctx.strokeStyle='#101d27';ctx.lineWidth=4.5;ctx.stroke();ctx.strokeStyle='#ffd284';ctx.lineWidth=2.2;ctx.stroke()
   const text=picks[0].distanceTo(picks[1]).toFixed(3)+' m'
   const x=clamp((pts[0][0]+pts[1][0])/2,52,w-52),y=clamp((pts[0][1]+pts[1][1])/2-21,60,h-52)
   ctx.fillStyle='#0b1a20';ctx.fillRect(x-45,y-13,90,26)
   ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.fillStyle='#ffdf9c';ctx.fillText(text,x,y+5)
  }
  for(const p of pts){
   ctx.beginPath();ctx.arc(p[0],p[1],5,0,Math.PI*2);ctx.fillStyle='#ffcd79';ctx.fill()
   ctx.strokeStyle='#122127';ctx.lineWidth=1.5;ctx.stroke()
  }
 }
 function reset(){
  picks=[];on=false;down=null;canvas.hidden=true
  bar.setAttribute('aria-pressed','false');bar.textContent='Measure'
 }
 bar.onclick=()=>{
  if(on){reset();s('Hint').textContent='Drag to rotate · Pinch or scroll to zoom';return}
  bar.textContent='End measure';bar.setAttribute('aria-pressed','true')
  on=true;canvas.hidden=false;hint();draw()
 }
 s('GL').addEventListener('pointerdown',e=>{
  down=on&&e.isPrimary&&e.button===0?[e.clientX,e.clientY]:null
 })
 s('GL').addEventListener('pointerup',e=>{
  if(!on||!down||!e.isPrimary||dist(down,[e.clientX,e.clientY])>5)return
  down=null
  const {cam,object}=get(),r=viewer.getBoundingClientRect()
  if(!object)return
  const ray=new T.Raycaster()
  ray.params.Points.threshold=.024
  ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},cam)
  const hit=ray.intersectObject(object,true)[0]
  if(!hit){s('Hint').textContent='No surface at this point. Tap a measured part of the scan.';return}
  const p=hit.object.isPoints?new T.Vector3().fromBufferAttribute(hit.object.geometry.attributes.position,hit.index).applyMatrix4(hit.object.matrixWorld):hit.point
  if(picks.length===2)picks=[]
  picks.push(p);hint();draw()
 })
 return {draw,reset}
}

const sizes={Desk:[1.3,.64],Bed:[1.5,2],Basin:[.66,.48],Plant:[.55,.55],Sofa:[1.9,.8],Table:[1.4,.65],Chair:[.56,.56],Cabinet:[1.2,.45]}

// Low furniture and fixtures: derive a footprint from occupied horizontal bands.
// These pale outlines are scan evidence only, not semantic object recognition.
function traceScan(data,level,angle,rooms){
 if(!data||!rooms.length||data.meta.demo||rooms.length>60)return []
 const box=bounds(rooms.flatMap(r=>r.poly)),step=Math.max(.037,box.w/360,box.h/360)
 const w=Math.ceil(box.w/step)+4,h=Math.ceil(box.h/step)+4
 const grid=new Uint16Array(w*h),mask=new Uint8Array(w*h),a=Math.cos(angle),b=Math.sin(angle)
 const p=data.pos
 for(let i=0;i<p.length;i+=3){
  const dz=p[i+2]-level
  if(dz<.37||dz>1.14)continue
  const u=2+Math.floor((p[i]*a+p[i+1]*b-box.l)/step),v=2+Math.floor((p[i+1]*a-p[i]*b-box.b)/step)
  if(u>=2&&v>=2&&u<w-2&&v<h-2)grid[v*w+u]++
 }
 for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
  const u=box.l+(x-1.5)*step,v=box.b+(y-1.5)*step
  if(u-box.l<.085||v-box.b<.085||box.r-u<.085||box.t-v<.085)continue
  const i=y*w+x
  let n=0
  for(const d of [-w-1,-w,-w+1,-1,0,1,w-1,w,w+1])n+=grid[i+d]>0?1:0
  if(n>=5&&rooms.some(r=>inside(r.poly,u,v)))mask[i]=1
 }
 const links=new Map(),at=i=>[box.l+(i%w-2)*step,box.b+((i/w|0)-2)*step]
 function add(i,j){
  if(!links.has(i))links.set(i,[])
  links.get(i).push(j)
 }
 for(let i=0;i<mask.length;i++)if(mask[i]){
  if(!mask[i-w])add(i,i+1)
  if(!mask[i+1])add(i+1,i+1+w)
  if(!mask[i+w])add(i+1+w,i+w)
  if(!mask[i-1])add(i+w,i)
 }
 const paths=[]
 function simplify(path,depth=0){
  if(path.length<=2||depth>=22)return path
  const p=path[0],q=path.at(-1)
  let best=.068,k=-1
  for(let i=1;i<path.length-1;i++){
   const d=dist(p,q)<.001?dist(p,path[i]):Math.abs(cross(p,q,path[i]))/dist(p,q)
   if(d>best){best=d;k=i}
  }
  return k<0?[p,q]:simplify(path.slice(0,k+1),depth+1).slice(0,-1).concat(simplify(path.slice(k),depth+1))
 }
 for(const start of links.keys())while(links.has(start)){
  const path=[];let i=start
  while(links.has(i)){
   path.push(at(i));const next=links.get(i).pop();if(!links.get(i).length)links.delete(i);i=next
  }
  if(i!==start||path.length<7)continue
  const area=path.reduce((n,p,j)=>n+cross([0,0],p,path[(j+1)%path.length]),0)/2
  if(area<.125)continue
  const poly=simplify([...path,path[0]]).slice(0,-1)
  if(poly.length>=3){
   for(let j=0;j<poly.length;j++){
    const a=poly[j],b=poly[(j+1)%poly.length]
    const axis=Math.abs(a[0]-b[0])<Math.abs(a[1]-b[1])?0:1
    if(Math.abs(a[axis]-b[axis])<Math.min(.115,dist(a,b)*.2))a[axis]=b[axis]=(a[axis]+b[axis])/2
   }
   paths.push(poly)
  }
 }
 return paths
}


// Camera-facing triangles are cut at invalid depth and range jumps. Never fill a
// gap by projecting video onto an unrelated estimated wall.
export async function photoSurface(T,data,lite,alive,progress){
 const {meta,recording,video}=data,{width:w,height:h,records:n}=meta
 const {depth,stride,range,conf}=recording,limit=lite?10:19
 const key=[]
 for(let i=0;i<n;i++){
  const v=new DataView(await depth.slice(i*stride,i*stride+88).arrayBuffer())
  if(!alive())return
  const m=adjustPose(new Float32Array(v.buffer,8,20),i,recording.fit)
  key.push({i,m,t:v.getFloat64(0,true),score:Infinity})
 }
 const chosen=[]
 // Maximise pose diversity. A long stationary view cannot consume the frame budget.
 while(chosen.length<limit&&chosen.length<key.length){
  const q=key.reduce((a,b)=>a.score>=b.score?a:b)
  if(q.score<.055)break
  chosen.push(q)
  for(const f of key){
   const a=f.m,b=q.m
   const turn=Math.max(0,1-(a[8]*b[8]+a[9]*b[9]+a[10]*b[10]))
   f.score=Math.min(f.score,turn*3+Math.min(6,Math.hypot(a[12]-b[12],a[13]-b[13],a[14]-b[14]))**2*.6)
  }
 }
 chosen.sort((a,b)=>a.i-b.i)
 const movie=document.createElement('video')
 movie.muted=true;movie.playsInline=true;movie.preload='auto'
 const link=URL.createObjectURL(video),root=new T.Group()
 function wait(event,act){
  return new Promise((resolve,reject)=>{
   const done=ok=>{clearTimeout(timer);movie.removeEventListener(event,yes);movie.removeEventListener('error',no);ok?resolve():reject(Error('Video unavailable'))}
   const yes=()=>done(true),no=()=>done(false),timer=setTimeout(no,4300)
   movie.addEventListener(event,yes);movie.addEventListener('error',no)
   try{act()}catch{no()}
  })
 }
 let useVideo=true,count=0,tris=0
 try{
  try{await wait('loadeddata',()=>{movie.src=link;movie.load()})}catch{useVideo=false}
  for(const [j,k] of chosen.entries()){
   if(!alive())return
   progress(j,chosen.length)
   const frame=new Uint8Array(await depth.slice(k.i*stride+88,(k.i+1)*stride).arrayBuffer())
   filterPixels(frame,w,h,conf,range,recording.clean)
   const m=k.m,[fx,fy,cx,cy]=m.subarray(16)
   const step=lite?2:1,cols=Math.ceil(w/step),rows=Math.ceil(h/step)
   const p=new Float32Array(cols*rows*3),uv=new Float32Array(cols*rows*2),z=new Float32Array(cols*rows)
   const indices=[]
   function join(a,b,c){
    const near=Math.min(z[a],z[b],z[c])
    if(near>0&&Math.max(z[a],z[b],z[c])-near<.038+step*near*.024)indices.push(a,b,c)
   }
   for(let y=0,i=0;y<rows;y++)for(let x=0;x<cols;x++,i++){
    const u=x*step,v=y*step,off=6*(v*w+u),d=(frame[off]+256*frame[off+1])*.001
    if(frame[off+2]>=conf&&d>=.18&&d<=range){
     const a=(u+.5-cx)*d/fx,b=(cy-v-.5)*d/fy
     z[i]=d
     p[3*i]=m[0]*a+m[4]*b-m[8]*d+m[12]
     p[3*i+1]=-m[2]*a-m[6]*b+m[10]*d-m[14]
     p[3*i+2]=m[1]*a+m[5]*b-m[9]*d+m[13]
     uv[i*2]=(u+.5)/w;uv[i*2+1]=(v+.5)/h
    }
    if(x&&y){
     const tl=i-cols-1,tr=i-cols,bl=i-1
     if(!z[tl]||!z[i]||z[tr]&&z[bl]&&Math.abs(z[tr]-z[bl])<Math.abs(z[tl]-z[i])){join(tl,bl,tr);join(tr,bl,i)}
     else{join(tl,bl,i);join(tl,i,tr)}
    }
   }
   if(indices.length<3)continue
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false})
   if(useVideo){
    try{
     const seconds=clamp(k.t,0,Math.max(0,movie.duration-.01))
     if(Math.abs(movie.currentTime-seconds)>.002)await wait('seeked',()=>{movie.currentTime=seconds})
     if(!alive())return
     const portrait=movie.videoHeight>movie.videoWidth
     canvas.width=Math.min(lite?512:1024,portrait?movie.videoHeight:movie.videoWidth)
     canvas.height=Math.round(canvas.width*h/w)
     ctx.save()
     if(portrait){ctx.translate(0,canvas.height);ctx.rotate(-Math.PI/2)}
     ctx.drawImage(movie,0,0,portrait?canvas.height:canvas.width,portrait?canvas.width:canvas.height)
     ctx.restore();count++
    }catch{useVideo=false}
   }
   if(!useVideo){
    canvas.width=w;canvas.height=h
    const px=ctx.createImageData(w,h)
    for(let i=0;i<w*h;i++){
     for(let a=0;a<3;a++)px.data[i*4+a]=frame[i*6+3+a]
     px.data[i*4+3]=255
    }
    ctx.putImageData(px,0,0)
   }
   const tex=new T.CanvasTexture(canvas)
   tex.flipY=false;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=2
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(indices)
   const obj=new T.Mesh(g,new T.MeshBasicMaterial({map:tex,side:T.FrontSide}))
   root.add(obj);tris+=indices.length/3
   await new Promise(ok=>setTimeout(ok,0))
  }
  if(!root.children.length)throw Error('No connected depth patches. Try a closer scan or change depth confidence.')
  root.userData.summary=tris.toLocaleString()+' triangles'+(count?' · '+count+' video textures':'')+(count<root.children.length?' · '+(root.children.length-count)+' depth-colour views':'')
  return root
 }finally{
  movie.removeAttribute('src');movie.load();URL.revokeObjectURL(link)
  if(!alive())disposeScan(root)
 }
}
export function disposeScan(root){
 if(root)root.traverse(o=>{o.material?.map?.dispose();o.material?.dispose();o.geometry?.dispose()})
}


function drawing(state){
 const {lines,rooms,angle,opts,openings,symbols}=state
 const out=[],ink='#111214',grey='#626568',pale='#edeef0'
 const line=(x,y,a,b,width=.6,color=ink)=>out.push({kind:'line',x,y,a,b,width,color})
 const poly=(points,color)=>out.push({kind:'poly',points,color})
 const rect=(x,y,w,h,color)=>poly([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],color)
 const label=(x,y,value,size=8,color=ink,align='left',bold=false,vertical=false,limit=460)=>{
  const txt=String(value).replace(/[\u0000-\u001f]/g,' ').trim()
  if(txt)out.push({kind:'text',x,y,txt,size:Math.min(size,limit/Math.max(1,txt.length*.59)),color,align,bold,vertical,limit})
 }
 const rule=y=>{for(let i=28;i<566;i+=5)line(i,y,i+3,y,.45,'#959799')}
 const circle=(x,y,r,a=0,b=2*Math.PI,clr=ink,w=.5)=>{
  const n=Math.ceil((b-a)*5)
  for(let j=0;j<n;j++){
   const t=a+(b-a)*j/n,k=t+(b-a)/n
   line(x+r*Math.cos(t),y+r*Math.sin(t),x+r*Math.cos(k),y+r*Math.sin(k),w,clr)
  }
 }
 const sum=rooms.reduce((n,r)=>n+r.area,0)
 const living=rooms.reduce((n,r,i)=>n+(opts.room[i]?.include===false?0:r.area),0)
 const totals=rooms.length?'TOTAL AREA  '+m2(sum)+'    ·    LIVING AREA  '+m2(living):'OPEN WALLS    ·    AREA UNCONFIRMED'
 label(28,36,opts.title||'ROOM SURVEY',14,ink,'left',true,false,321)
 label(28,53,opts.address||'Orbit Capture   /   Local LiDAR survey',8,grey,'left',false,false,318)
 label(28,66,totals+'    ·    FLOORS  1    ·    ROOMS  '+rooms.length,7.4,grey,'left',true,false,321)
 out.push({kind:'logo',x:357,y:23,w:54,h:48})
 label(415,55,'Cesta Enterprise',19,'#df2127','left',true,false,151)
 rule(77)
 poly([[28,90],[37,90],[32.5,98]],ink)
 label(43,98,opts.floor||'Ground Floor',12,ink,'left',true,false,190)
 label(567,97,rooms.length?'ROOMS  '+rooms.length+'    ·    WALLS  '+lines.length+'    ·    '+m2(sum):'WALLS  '+lines.length+'    ·    REVIEW GAPS',8,grey,'right',true)
 const box=bounds(lines.flatMap(l=>[l.slice(0,2),l.slice(2)]))
 const sx=427/Math.max(.1,box.w),sy=554/Math.max(.1,box.h)
 const unit=72/.0254,den=Math.max(1,Math.ceil(unit/Math.min(sx,sy))),scale=unit/den
 const x0=297.5-box.w*scale/2,y0=437-box.h*scale/2,x1=x0+box.w*scale,y1=y0+box.h*scale
 const at=([x,y])=>[x0+(x-box.l)*scale,y1-(y-box.b)*scale]
 const weight=clamp((opts.width||.15)*scale,2,6.5)
 const marks=[]
 const avoid=symbols.map(item=>{
  const [x,y]=at(rot(item.at,-angle)),turned=item.turn%180!==0
  const width=(turned?item.d:item.w)*scale,height=(turned?item.w:item.d)*scale
  return [x-width/2,y-height/2,x+width/2,y+height*(item.kind==='Desk'?1.3:.5)]
 })
 function placeLabel(room){
  const [mx,my]=at(room.anchor)
  if(!avoid.length)return [mx,my]
  const free=Math.max(0,room.space*scale-47)
  for(let radius=0;radius<=free;radius+=7){
   for(const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0],[-.7,-.7],[.7,-.7],[-.7,.7],[.7,.7]]){
    const x=mx+dx*radius,y=my+dy*radius
    if(!avoid.some(([l,t,r,b])=>x+40>l&&x-40<r&&y+24>t&&y-20<b))return [x,y]
   }
  }
  return [mx,my]
 }
 for(const [j,r] of rooms.entries()){
  poly(r.poly.map(at),pale)
  const [x,y]=placeLabel(r),area=m2(r.area),name=opts.room[j]?.name||'Room '+(j+1)
  const space=scale*r.space
  if(space<13){label(x,y+2,String(j+1),6,ink,'center',true);continue}
  const max=Math.min(175,space*1.78)
  marks.push(()=>{
   if((state.traces?.length||symbols.length)&&space>=30){
    const w=Math.min(max,Math.max(72,5*name.length+8))
    rect(x-w/2,y-15,w,35,pale)
   }
   label(x,y-4,name,9,ink,'center',true,false,max)
   label(x,y+6,area,7.4,ink,'center',false,false,max)
   if(space>22)label(x,y+16,r.w.toFixed(2)+' × '+r.h.toFixed(2)+' m',7,grey,'center',false,false,max)
  })
 }
 for(const chain of state.traces||[]){
  const pts=chain.map(at)
  poly(pts,'#f8f9fa')
  pts.forEach((q,j)=>line(...q,...pts[(j+1)%pts.length],.55,'#777d82'))
 }
 for(const item of symbols){
  const [x,y]=at(rot(item.at,-angle))
  const a=(item.turn||0)*Math.PI/180
  const [du,dv]=sizes[item.kind]||[1,1],fw=item.w/du,fd=item.d/dv
  const point=(u,v)=>[x+scale*(fw*u*Math.cos(a)-fd*v*Math.sin(a)),y+scale*(fw*u*Math.sin(a)+fd*v*Math.cos(a))]
  const seg=(u,v,a,b)=>line(...point(u,v),...point(a,b),.55)
  const square=(u,v,w,h)=>{
   poly([point(u,v),point(u+w,v),point(u+w,v+h),point(u,v+h)],'#ffffff')
   seg(u,v,u+w,v);seg(u+w,v,u+w,v+h);seg(u+w,v+h,u,v+h);seg(u,v+h,u,v)
  }
  if(item.kind==='Table')square(-.7,-.325,1.4,.65)
  if(item.kind==='Chair'){square(-.27,-.26,.54,.52);square(-.27,-.26,.54,.08);seg(-.20,-.18,-.20,.19);seg(.20,-.18,.20,.19)}
  if(item.kind==='Cabinet'){square(-.6,-.225,1.2,.45);seg(-.6,.14,.6,.14);seg(0,-.225,0,.225);seg(-.12,.18,-.05,.18);seg(.12,.18,.05,.18)}
  if(item.kind==='Bed'){square(-.75,-1,1.5,2);square(-.65,-.92,.6,.33);square(.05,-.92,.6,.33);seg(-.75,-.49,.75,-.49)}
  if(item.kind==='Desk'){square(-.65,-.32,1.3,.64);square(-.22,.36,.44,.42);seg(-.22,.71,.22,.71)}
  if(item.kind==='Sofa'){square(-.95,-.4,1.9,.8);square(-.83,-.27,.83,.67);square(0,-.27,.83,.67)}
  if(item.kind==='Basin'){square(-.33,-.24,.66,.48);circle(x,y,scale*.18*Math.min(fw,fd));circle(x,y,scale*.025)}
  if(item.kind==='Plant'){circle(x,y,.2*scale*Math.min(fw,fd));for(let k=0;k<9;k++){const t=k*.698;seg(0,0,Math.sin(t)*.29,Math.cos(t)*.29)}}
 }
 const lists=[[],[],[],[]]
 for(const [idx,l] of lines.entries()){
  const a=at(l),b=at(l.slice(2)),L=dist(a,b),mid=move(a,b,.5)
  if(L<.00001)continue
  line(...a,...b,weight)
  for(const p of [a,b])rect(p[0]-weight/2,p[1]-weight/2,weight,weight,ink)
  const axis=Math.abs(b[0]-a[0])>Math.abs(b[1]-a[1])?0:1
  const side=axis===0?(mid[1]<(y0+y1)/2?0:1):(mid[0]<(x0+x1)/2?2:3)
  const guide=lists[side]
  if(Math.abs(a[1-axis]-b[1-axis])<1.5)guide.push(a[axis],b[axis])
  else if(L>43)label(mid[0]+(axis?8:0),mid[1]-(axis?0:8),metres(lineLen(l)),6.4,grey,'center',false,!!axis)
  for(const op of openings[idx]||[]){
  if(!op||op.w>=lineLen(l))continue
  const d=op.w*scale,half=d/(2*L),centre=clamp(op.t,half,1-half)
  const p=move(a,b,centre-half),q=move(a,b,centre+half)
  guide.push(p[axis],q[axis])
  line(...p,...q,weight+.9,'#ffffff')
  const u=(q[0]-p[0])/d,v=(q[1]-p[1])/d
  if(op.kind==='Door'){
   const hinge=op.flip?q:p,sign=(op.flip?-1:1)
   // Screen Y increases down. Default each new doorway to its interior.
   const centrePt=move(l,l.slice(2),centre)
   const towardRoom=rooms.some(r=>inside(r.poly,centrePt[0]-v*.1,centrePt[1]-u*.1))
   const dir=op.side==null?(towardRoom?1:-1):(op.side?-1:1)
   const t=Math.atan2(v*sign,u*sign),end=t+dir*Math.PI/2
   line(...hinge,hinge[0]+d*Math.cos(end),hinge[1]+d*Math.sin(end),.85)
   circle(...hinge,d,Math.min(t,end),Math.max(t,end),grey,.45)
  }else if(op.kind==='Window'){
   for(const k of [-1,0,1]){
    const dx=-v*k*weight/2,dy=u*k*weight/2
    line(p[0]+dx,p[1]+dy,q[0]+dx,q[1]+dy,.6)
   }
  }
 }
 }
 marks.forEach(fn=>fn())
 function dim(a,b,y,vertical,sign){
  const delta=b-a
  if(delta<12)return
  const xy=(x,y)=>vertical?[y,x]:[x,y]
  const text=(delta/scale).toFixed(2)
  line(...xy(a,y),...xy(b,y),.5,grey)
  for(const [p,k] of [[a,1],[b,-1]]){
   line(...xy(p,y-3),...xy(p,y+3),.52,grey)
   line(...xy(p-1.7,y+1.7),...xy(p+1.7,y-1.7),.8,grey)
   line(...xy(p,y),...xy(p+2.6*k,y-1.2),.4,grey)
   line(...xy(p,y),...xy(p+2.6*k,y+1.2),.4,grey)
  }
  const pos=xy((a+b)/2,y)
  const size=Math.min(7.4,Math.max(4.8,(delta-4)/(.56*text.length)))
  const space=size*text.length*.55+2
  rect(pos[0]-(vertical?5:space/2),pos[1]-(vertical?space/2:5),vertical?10:space,vertical?space:10,'#ffffff')
  label(pos[0]+(vertical?size*.34:0),pos[1]+(vertical?0:size*.34),text,size,grey,'center',false,vertical)
 }
 for(let i=0;i<4;i++){
  const v=i>1,sign=i%2?1:-1,base=[y0,y1,x0,x1][i]
  const start=v?y0:x0,end=v?y1:x1
  const points=[start]
  for(const u of lists[i].sort((a,b)=>a-b))if(u-points.at(-1)>12&&end-u>12)points.push(u)
  points.push(end)
  const row=points.length>2?33:18
  if(points.length===2&&i%2&&lists[i-1].length<=2&&lines.length>4)continue
  for(const p of points){
   const len=p===start||p===end?row:16
   const a=base+sign*(weight/2+1),b=base+sign*(len+2)
   if(v)line(a,p,b,p,.35,'#999999');else line(p,a,p,b,.35,'#999999')
  }
  if(points.length>2)for(let j=1;j<points.length;j++)dim(points[j-1],points[j],base+sign*16,v,sign)
  dim(start,end,base+sign*row,v,sign)
 }
 // Local +Y only. ARKit gravity alignment does not imply geographic north.
 const compassX=540,compassY=135
 const arrow=(x,y)=>[compassX+Math.cos(angle)*x-Math.sin(angle)*y,compassY-Math.sin(angle)*x-Math.cos(angle)*y]
 circle(compassX,compassY,12,0,Math.PI*2,grey,.55)
 for(let i=-1;i<=1;i+=2){
  line(...arrow(i*14,0),...arrow(0,0),.45)
  poly([arrow(0,i*16),arrow(i*4,0),arrow(0,0)],ink)
  line(...arrow(0,i*16),...arrow(-i*4,0),.65)
  line(...arrow(0,i*16),...arrow(0,0),.6)
 }
 label(...arrow(0,21),'+Y',6.8,ink,'center',true)
 label(compassX,compassY+25,'LOCAL',6.2,grey,'center')
 rule(778)
 label(28,794,'ORBIT CAPTURE   /   SURVEY DRAFT',7.4,ink,'left',true)
 label(28,806,'Metres · Areas follow closed wall lines. Check dimensions and openings on site.',7,grey,'left',false,false,330)
 label(28,818,opts.note,6.8,grey,'left',false,false,330)
 const bar=10**Math.floor(Math.log10(118/scale))
 const unitBar=[1,2,5].map(t=>t*bar).filter(d=>d*scale<=118).at(-1)||bar
 const width=unitBar*scale,left=510-width
 for(let i=0;i<4;i++){
  const x=left+width*i/4
  rect(x,799,width/4,4,ink)
  if(i%2)rect(x+.5,799.5,width/4-1,3,'#ffffff')
 }
 label(left,795,'0',7,ink,'center')
 label(510,795,+unitBar.toPrecision(3)+' m',7,ink,'center')
 label(567,804,'1:'+den,8,ink,'right',true)
 label(567,818,'Page 1/'+(opts.schedule?1+Math.ceil((lines.length+rooms.length)/34):1),7.5,ink,'right')
 return out
}


function paintSheet(canvas,ops){
 const ctx=canvas.getContext('2d')
 canvas.width=1190;canvas.height=1684
 ctx.scale(2,2);ctx.fillStyle='#fff';ctx.fillRect(0,0,595,842)
 for(const o of ops){
  const {x,y,color}=o
  ctx.fillStyle=ctx.strokeStyle=color||'#111'
  if(o.kind==='line'){
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(o.a,o.b);ctx.lineWidth=o.width;ctx.stroke()
  }else if(o.kind==='poly'){
   ctx.beginPath();o.points.forEach(p=>ctx.lineTo(...p));ctx.fill()
  }else if(o.kind==='text'){
   ctx.save();ctx.translate(x,y);if(o.vertical)ctx.rotate(-Math.PI/2)
   ctx.font=(o.bold?'bold ':'')+o.size+'px Arial';ctx.textAlign=o.align
   ctx.fillText(o.txt,0,0,o.limit);ctx.restore()
  }else if(o.kind==='logo'){
   const pic=document.querySelector('.brandMark img')
   if(pic?.naturalWidth)ctx.drawImage(pic,x,y,o.w,o.h)
  }
 }
}
async function makePDF(state,library){
 await library('pdf-lib@1.17.1/dist/pdf-lib.min.js')
 const {PDFDocument,rgb,StandardFonts,degrees}=window.PDFLib
 const pdf=await PDFDocument.create()
 pdf.setTitle(state.opts.title);pdf.setCreator('Orbit Capture · Orbit Survey Viewer')
 const B=await pdf.embedFont(StandardFonts.HelveticaBold),R=await pdf.embedFont(StandardFonts.Helvetica)
 const logo=document.querySelector('.brandMark img')
 const png=logo?.src.startsWith('data:image/png')?await pdf.embedPng(logo.src):null
 const ink=h=>rgb(...[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255))
 const safe=t=>String(t).replace(/[^\x20-\x7e\xa0-\xff]/g,'?')
 function put(page,o){
  const {x,y}=o,color=ink(o.color||'#111111')
  if(o.kind==='line')page.drawLine({start:{x,y:842-y},end:{x:o.a,y:842-o.b},thickness:o.width,color})
  else if(o.kind==='poly')page.drawSvgPath('M '+o.points.map(p=>p.join(' ')).join(' L ')+' Z',{x:0,y:842,color})
  else if(o.kind==='logo'&&png)page.drawImage(png,{x,y:842-y-o.h,width:o.w,height:o.h})
  else if(o.kind==='text'){
   const font=o.bold?B:R,t=safe(o.txt),unit=font.widthOfTextAtSize(t,1)
   const size=Math.min(o.size,o.limit/(unit||1)),shift=unit*size*(o.align==='center'?.5:o.align==='right'?1:0)
   page.drawText(t,{x:x-(o.vertical?0:shift),y:842-y-(o.vertical?shift:0),rotate:degrees(o.vertical?90:0),font,size,color})
  }
 }
 const page=pdf.addPage([595,842])
 for(const o of drawing(state))put(page,o)
 if(state.opts.schedule){
  const rows=state.lines.map((l,i)=>['Wall '+(i+1),metres(lineLen(l)),(state.openings[i]||[]).map(o=>o.kind+' '+metres(o.w)).join(', ')])
  for(const [i,r] of state.rooms.entries())rows.push([state.opts.room[i]?.name||'Room '+(i+1),m2(r.area),r.w.toFixed(2)+' x '+r.h.toFixed(2)+' m'])
  const total=1+Math.ceil(rows.length/34)
  for(let j=0;j<total-1;j++){
   const p=pdf.addPage([595,842])
   const text=(x,y,txt,size=9,bold=false,limit=210)=>put(p,{kind:'text',x,y,txt,size,bold,limit})
   text(34,46,state.opts.title,16,true,522);text(34,69,state.opts.floor+'   /   Wall lengths and room areas',11,false,522)
   text(34,103,'ELEMENT',9,true);text(256,103,'LENGTH OR AREA',9,true);text(392,103,'OPENING OR SPAN',9,true)
   rows.slice(j*34,j*34+34).forEach((row,k)=>{
    const y=126+k*19
    put(p,{kind:'line',x:34,y:y-13,a:561,b:y-13,width:.4,color:'#cccccc'})
    row.forEach((txt,i)=>text([34,256,392][i],y,txt,9,false,i===0?210:129))
   })
   text(34,807,'Survey draft. Check dimensions on site.',8);text(501,807,'Page '+(j+2)+'/'+total,8)
  }
 }
 return new Blob([await pdf.save()],{type:'application/pdf'})
}


export function roomStudio({s,lines,pick,scan,select,replace,redraw,place,download,library,note,details}){
 let fit,raw=[],mode='',names=[],openings=[],symbols=[],selected=-1,stamp=false,paper=false
 let cacheKey='',geometry=null,traceKey='',traces=[]
 function geo(){
  const key=JSON.stringify(lines())
  if(key===cacheKey&&geometry)return geometry
  cacheKey=key
  const angle=dominant(lines()),aligned=rotateLines(lines(),angle)
  return geometry={lines:aligned,angle,rooms:faces(aligned)}
 }
 const clear=()=>{
  fit=null;raw=[];names=[];symbols=[];traceKey='';traces=[];s('Trace').checked=true;openings=[];selected=-1;stamp=false;mode=''
  s('Project').value='ROOM SURVEY';s('Address').value='';s('Level').value='Ground Floor';s('Schedule').checked=false
  s('Paper').classList.remove('zoom')
  s('Labels').open=s('Fittings').open=false
 }
 function state(){
  const g=geo(),opts={
   title:s('Project').value.trim()||'ROOM SURVEY',address:s('Address').value.trim(),floor:s('Level').value.trim()||'Ground Floor',
   width:+s('Width').value,schedule:s('Schedule').checked,room:names,
   note:mode==='fit'?'Four-wall fit. Verify corners, gaps and room shape before use.':'Local +Y axis. Confirm all inferred walls and openings before use.'
  }
  const tkey=cacheKey+' '+s('Floor').value
  if(s('Trace').checked&&traceKey!==tkey){
   traces=traceScan(scan(),+s('Floor').value,g.angle,g.rooms)
   traceKey=tkey
  }
  const strokes=s('Trace').checked?traces:[]
  if(strokes.length)opts.note=mode==='fit'?'Fitted walls. Grey outlines show approximate objects. Check all gaps on site.':'Grey outlines are approximate scan traces. Check all objects and walls on site.'
  if(symbols.length||openings.some(Boolean))opts.note='Draft. Openings and symbols are indicative. Confirm actual sizes and wall gaps.'
  return {...g,opts,openings:details(),symbols,traces:strokes}
 }
 function sheet(){
  if(!lines().length)throw Error('Draw a wall or adjust the cut height first.')
  paintSheet(s('Page'),drawing(state()))
 }
 function update(){
  if(paper)sheet()
  else redraw()
 }
 function refresh(i,fast=false){
  if(!fast){
   const wall=s('Wall'),labels=lines().map((l,j)=>'Wall '+(j+1)+' · '+metres(lineLen(l)))
   if(wall.dataset.rows!==labels.join('|')){
    wall.replaceChildren(new Option('Tap a wall or choose here','-1'),...labels.map((a,j)=>new Option(a,String(j))))
    wall.dataset.rows=labels.join('|')
   }
   wall.value=String(i)
  }
  const key=selected!==i
  selected=i
  if(key||!fast){
   const l=lines()[i],op=openings[i]
   s('Aperture').hidden=!l
   s('Opening').value=op?.kind||''
   s('OpeningOpts').hidden=!op
   s('Swing').hidden=op?.kind!=='Door'
   if(op){s('OpeningWidth').value=op.w;s('OpeningPos').value=Math.round(op.t*100)}
  }
  if(fast)return
  const {rooms}=geo(),total=rooms.reduce((v,r)=>v+r.area,0)
  s('Area').textContent=(rooms.length?rooms.length+' closed '+(rooms.length===1?'room':'rooms')+' · '+m2(total):'No closed area. Snap wall ends together in Plan.')+
   (mode==='fit'?' · Four-wall estimate. '+(fit?.partial?'A gap was bridged. ':'')+'Check corners and openings.':mode==='joined'?' · Gaps joined under detected headers. Review Openings or use Raw lines.':'')
  s('FitRoom').disabled=!fit||mode==='fit'
  s('Raw').disabled=!raw.length||mode==='raw'
  s('Erase').disabled=s('Turn').disabled=!symbols.length
  s('Place').textContent=stamp?'Cancel placement':'Place in plan'
  s('PDF').disabled=s('SheetView').disabled=!lines().length
  const list=s('RoomNames')
  if(list.childElementCount!==rooms.length){
   list.replaceChildren()
   rooms.forEach((room,k)=>{
    const el=document.createElement('div'),label=document.createElement('label'),field=document.createElement('input')
    field.maxLength=32
    const entry=names[k]??={name:'Room '+(k+1),include:true}
    field.value=entry.name;field.oninput=()=>{entry.name=field.value;update()}
    label.append(document.createElement('span'),field)
    const add=document.createElement('label'),box=document.createElement('input')
    box.type='checkbox';box.checked=entry.include;box.onchange=()=>{entry.include=box.checked;update()}
    add.className='scCheck';add.append(box,'Include in living area')
    el.append(label,add);list.append(el)
   })
  }
  rooms.forEach((r,k)=>list.children[k].querySelector('span').textContent='Room '+(k+1)+' · '+m2(r.area))
 }
 function detect(edge,out){
  raw=edge.map(l=>l.slice())
  const defaults=+s('Cut').value===1.15&&+s('Tol').value===6
  fit=out?null:fitEnclosure(edge,defaults?scan()?.recording?.fit?.referenceLines:null)
  openings=[];symbols=[];names=[];stamp=false
  s('RoomNames').replaceChildren()
  s('Trace').parentElement.hidden=!!scan()?.meta.demo
  s('Plans').hidden=out
  s('Sheet').hidden=out
  s('Format').querySelector('[value=pdf]').disabled=out
  if(out&&s('Format').value==='pdf')s('Format').value='las'
  mode=fit&&!fit.interior&&!out&&raw.length<=14?'fit':'raw'
  if(out||mode==='fit')return out?edge:fit.lines.map(l=>l.slice())
  const joined=lintels(edge,scan(),+s('Floor').value,+s('Height').value)
  if(joined.length<edge.length)mode='joined'
  return joined
 }
 function choose(useFit){
  if(useFit&&!fit)return
  stamp=false
  replace((useFit?fit.lines:raw).map(l=>l.slice()),()=>{mode=useFit?'fit':'raw';openings=[]})
 }
 s('FitRoom').onclick=()=>choose(true);s('Raw').onclick=()=>choose(false)
 for(const id of ['Project','Address','Level','Schedule','Trace'])s(id).oninput=()=>{if(paper)sheet()}
 s('SheetView').onclick=()=>select('Sheet')
 s('Page').onclick=()=>s('Paper').classList.toggle('zoom')
 s('PDF').onclick=async()=>{
  if(!lines().length)return note('Detect or draw walls first.',true)
  const b=s('PDF'),snapshot=state()
  b.disabled=true
  try{
   const blob=await makePDF(snapshot,library)
   download(blob,(snapshot.opts.title.replace(/[^a-z0-9 _-]/gi,'').trim()||'Orbit')+' - Floor plan.pdf')
   note('A4 floor plan ready. Print at actual size to preserve the scale.')
  }catch(e){note(e.message,true)}finally{b.disabled=false}
 }
 s('Opening').onchange=()=>{
  if(selected<0)return
  const kind=s('Opening').value,len=lineLen(lines()[selected])
  if(kind&&len<.16){note('This wall is too short for an opening.',true);s('Opening').value='';return}
  openings[selected]=kind?{kind,w:Math.min(kind==='Door'?.9:1.2,Math.floor(len*90)/100),t:.5,flip:false,side:false}:null
  refresh(selected);update()
 }
 for(const k of ['OpeningWidth','OpeningPos','Hinge','Side']){
  s(k)[k==='OpeningWidth'||k==='OpeningPos'?'onchange':'onclick']=()=>{
   const op=openings[selected]
   if(!op)return
   if(k==='Hinge')op.flip=!op.flip
   if(k==='Side')op.side=!op.side
   op.w=+clamp(+s('OpeningWidth').value,.1,Math.min(20,lineLen(lines()[selected])-.02)).toFixed(2)
   const half=op.w/(2*lineLen(lines()[selected]))
   op.t=clamp(+s('OpeningPos').value/100,half,1-half)
   refresh(selected);update()
  }
 }
 s('Wall').onchange=()=>{const i=+s('Wall').value;pick(i);refresh(i);update()}
 s('Item').onchange=()=>{[s('ItemW').value,s('ItemD').value]=sizes[s('Item').value]}
 s('Place').onclick=()=>{const was=stamp;place();stamp=!was;refresh(selected);if(stamp)s('Hint').textContent='Tap the plan to place '+s('Item').value.toLowerCase()}
 s('Turn').onclick=()=>{const a=symbols.at(-1);if(a){a.turn=(a.turn+90)%360;update()}}
 s('Erase').onclick=()=>{symbols.pop();refresh(selected);update()}
 function put(p){
  if(!stamp)return false
  const {angle,rooms}=geo(),pt=rot(p,-angle)
  if(!rooms.some(r=>inside(r.poly,...pt))){note('Place the symbol inside a closed room.',true);return true}
  symbols.push({kind:s('Item').value,at:p,turn:0,w:clamp(+s('ItemW').value,.1,15),d:clamp(+s('ItemD').value,.1,15)});stamp=false;note();redraw();return true
 }
 function overlay(ctx,at,scale){
  const {rooms,angle}=geo()
  ctx.save()
  for(const [i,r] of rooms.entries()){
   const [x,y]=at(rot(r.anchor,angle))
   if(r.space*scale<24)continue
   ctx.textAlign='center';ctx.fillStyle='#0b191cf0'
   const w=Math.min(175,1.7*r.space*scale)
   ctx.fillRect(x-w/2,y-21,w,42);ctx.font='bold 13px system-ui';ctx.fillStyle='#c7f4e8'
   ctx.fillText(names[i]?.name||'Room '+(i+1),x,y-5,w-4)
   ctx.font='12px system-ui';ctx.fillStyle='#fff';ctx.fillText(m2(r.area),x,y+12,w-4)
  }
  const limits=details()
  for(const [i,l] of lines().entries())for(const op of limits[i]||[]){
   if(!op)continue
   const a=at(l),b=at(l.slice(2)),half=op.w/(2*lineLen(l)),p=move(a,b,op.t-half),q=move(a,b,op.t+half)
   ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.lineWidth=6;ctx.strokeStyle='#85bdff';ctx.stroke()
  }
  for(const f of symbols){
   const [x,y]=at(f.at)
   ctx.fillStyle='#a6d8ff';ctx.textAlign='center';ctx.font='12px system-ui';ctx.fillText(f.kind,x,y)
  }
  ctx.restore()
 }
 return {clear,detect,refresh,overlay,put,notes:()=>openings,placing:()=>stamp,
  view(to){paper=to==='Sheet';stamp=false;s('Paper').hidden=!paper;if(paper)sheet()},
  snapshot(){return JSON.stringify({mode,openings,symbols})},
  restore(snap){const a=JSON.parse(snap);mode=a.mode;openings=a.openings;symbols=a.symbols},
  edit(idx){mode='edit';if(idx>=0)openings.splice(idx,1)},
  moved(idx){mode='edit';if(openings[idx]?.w>=lineLen(lines()[idx]))openings[idx]=null}}
}
