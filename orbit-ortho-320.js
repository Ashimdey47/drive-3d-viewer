 export function adjustPose(m,j,fit){
  const s=fit?.shifts
  if(!s)return m
  const k=j*4,a=Math.cos(s[k+3]),b=Math.sin(s[k+3])
  for(const i of [0,4,8]){
   const x=m[i],z=m[i+2]
   m[i]=a*x+b*z;m[i+2]=a*z-b*x
  }
  m[12]+=s[k];m[14]-=s[k+1];m[13]+=s[k+2]
  return m
 }

 // Filter only along the measured depth layer, never between foreground
 // and background. Work on a temporary copy so the source ZIP stays intact.
 export function filterPixels(bytes,w,h,conf,range,mode){
  if(!(mode>0))return 0
  const n=w*h,raw=new Uint16Array(n)
  for(let i=0,k=0;i<n;i++,k+=6){
   const d=bytes[k]+256*bytes[k+1]
   if(bytes[k+2]>=conf&&d>=180&&d<=range*1000)raw[i]=d
  }
  let rejected=0
  const delta=[-w-1,-w,1-w,-1,1,w-1,w,w+1]
  for(let y=1;y<h-1;y++)for(let x=1,i=y*w+1;x<w-1;x++,i++){
   const d=raw[i];if(!d)continue
   const gate=24+d*.016,off=i*6
   let sum=0,n=0,weight=0
   for(let j=0;j<8;j++){
    const diff=raw[i+delta[j]]-d,a=Math.abs(diff)
    if(a>gate)continue
    const q=1-a/gate
    n++;weight+=q;sum+=q*diff
   }
   if(n<(mode===3?3:mode===2?2:1)){
    bytes[off]=bytes[off+1]=0;rejected++;continue
   }
   if(mode>1&&n>=6){
    const shift=clamp(sum/(weight+1),-10,10)
    const filtered=Math.round(d+shift*(mode===3?.88:.58))
    bytes[off]=filtered&255;bytes[off+1]=filtered>>8
   }
  }
  return rejected
 }

// Local orthographic sheets for Orbit room scans. All axes are in metres.
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const wait=()=>new Promise(r=>setTimeout(r,0))
const span=p=>Math.max(...p)-Math.min(...p)
function inside(p,x,y){
 let yes=false
 for(let i=0,j=p.length-1;i<p.length;j=i++){
  const [a,b]=p[i],[c,d]=p[j]
  if(b>y!==d>y&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes
 }
 return yes
}
export function surfaces(lines,rooms,z,H,data){
 const sheets=[]
 for(const [i,[x,y,a,b]] of lines.entries()){
  const width=Math.hypot(a-x,b-y)
  if(width<.03)continue
  const u=[(a-x)/width,(b-y)/width,0]
  sheets.push({name:'Wall '+(i+1),key:'wall-'+String(i+1).padStart(2,'0'),width,height:H,origin:[x,y,z],u,v:[0,0,1],normal:[-u[1],u[0],0]})
 }
 let roomList=rooms
 if(!rooms.length){
  const pos=data.pos
  let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
  for(let i=0;i<pos.length;i+=3){
   l=Math.min(l,pos[i]);r=Math.max(r,pos[i]);b=Math.min(b,pos[i+1]);t=Math.max(t,pos[i+1])
  }
  if(r-l>.03&&t-b>.03)roomList=[{poly:[[l,b],[r,b],[r,t],[l,t]]}]
 }
 for(const [j,{poly}] of roomList.entries()){
  const x=poly.map(p=>p[0]),y=poly.map(p=>p[1])
  for(const top of [false,true]){
   const id=top?'Ceiling':'Floor',suffix=roomList.length>1?' · room '+(j+1):''
   sheets.push({name:id+suffix,key:id.toLowerCase()+'-'+(j+1),width:span(x),height:span(y),
    origin:[Math.min(...x),Math.min(...y),z+(top?H:0)],u:[1,0,0],v:[0,1,0],normal:[0,0,top?-1:1],poly})
  }
 }
 return sheets
}
function target(s,spacing,maxPixels,allocate=true){
 const scale=Math.max(spacing,Math.sqrt(s.width*s.height/maxPixels),s.width/4096,s.height/4096)
 const w=Math.max(1,Math.ceil(s.width/scale)),h=Math.max(1,Math.ceil(s.height/scale))
 const du=s.width/w,dv=s.height/h
 const t={s,w,h,du,dv}
 if(!allocate)return t
 t.rgba=new Uint8ClampedArray(4*w*h);t.quality=new Float32Array(w*h)
 if(s.poly){
  // Per-row clip spans for a concave floor plan.
  t.runs=[]
  for(let y=0;y<h;y++){
   const Y=s.origin[1]+s.height-(y+.5)*dv,a=[]
   for(let i=0,j=s.poly.length-1;i<s.poly.length;j=i++){
    const [x0,y0]=s.poly[i],[x1,y1]=s.poly[j]
    if((y0>Y)!==(y1>Y))a.push(clamp(Math.ceil((x0+(x1-x0)*(Y-y0)/(y1-y0)-s.origin[0])/du-.5),0,w))
   }
   t.runs.push(a.sort((l,r)=>l-r))
  }
 }
 t.area=t.runs?t.runs.reduce((sum,a)=>sum+a.reduce((n,x,i)=>n+(i%2?x:-x),0),0):w*h
 return t
}
function camera(m,s){
 const [x,y,z]=s.origin,dx=x-m[12],dy=y+m[14],dz=z-m[13]
 const distance=dx*s.normal[0]+dy*s.normal[1]+dz*s.normal[2]
 if(Math.abs(distance)<.18||(s.poly||s.interior)&&distance>0)return null
 function vec([x,y,z]){
  return [m[0]*x+m[1]*z-m[2]*y,m[4]*x+m[5]*z-m[6]*y,-m[8]*x-m[9]*z+m[10]*y]
 }
 const o=vec([dx,dy,dz]),u=vec(s.u),v=vec(s.v)
 return {o,u,v,dist:Math.abs(distance)}
}
function raster(t,frame,video,collect,tol,check=false){
 const {s,w,h,du,dv,rgba,quality,runs}=t
 const {m,depth,W,H,conf,range}=frame
 const c=camera(m,s)
 if(!c||c.dist>range+tol)return null
 const {o,u,v,dist}=c,fx=m[16],fy=m[17],cx=m[18],cy=m[19]
 const a=u[0]*du,b=u[1]*du,d=u[2]*du
 // Reject whole rectangles outside a camera frustum.
 const corners=[[0,0],[s.width,0],[0,s.height],[s.width,s.height]].map(([x,y])=>o.map((p,k)=>p+x*u[k]+y*v[k]))
 if(corners.every(p=>p[2]<.15)||corners.every(p=>p[0]*fx+cx*p[2]<0)||corners.every(p=>p[0]*fx>(W-cx)*p[2])||
  corners.every(p=>p[1]*fy>cy*p[2])||corners.every(p=>-p[1]*fy>(H-cy)*p[2]))return
 const indexes=collect?[]:null
 const domain=[0,w],image=video?.data
 let score=0,n=0
 const stride=check?Math.max(3,Math.ceil(Math.sqrt(w*h/4700))):1
 const ratios=[]
 for(let j=0;j<h;j+=stride){
  const y=s.height-(j+.5)*dv,row=runs?runs[j]:domain
  for(let k=0;k<row.length;k+=2){
   const l=row[k],r=row[k+1]
   let X=o[0]+y*v[0]+(l+.5)*a,Y=o[1]+y*v[1]+(l+.5)*b,Z=o[2]+y*v[2]+(l+.5)*d
   for(let i=l,index=j*w+l;i<r;i+=stride,index+=stride,X+=a*stride,Y+=b*stride,Z+=d*stride){
    if(Z<.2||Z>range+.12||Z*.29>dist)continue
    const px=cx+fx*X/Z,py=cy-fy*Y/Z
    if(px<0||py<0||px>=W||py>=H)continue
    const q=6*((py|0)*W+(px|0)),level=depth[q+2]
    if(level<Math.max(1,conf))continue
    const z=(depth[q]+256*depth[q+1])*.001
    if(z<.18||z>range)continue
    // Depth agrees with the fitted plane. Reject furniture and space
    // beyond doors, even when their video pixels are well exposed.
    const delta=Math.abs(z-Z)*dist/Z
    if(delta>tol)continue
    const incidence=dist/Math.sqrt(X*X+Y*Y+Z*Z)
    if(incidence<.24)continue
    const value=incidence*incidence*(level===2?1:.82)/(1+.13*Z*Z)/(1+1.5*(delta/tol)**2)
    if(collect){indexes.push(index);score+=value}
    if(!image&&quality[index]>=(collect?value:.01*value*value))continue
    n++
    const offset=4*index
    if(image){
     const x=clamp(px*video.width/W-.5,0,video.width-1.001),y=clamp(py*video.height/H-.5,0,video.height-1.001)
     const l=x|0,b=y|0,tx=x-l,ty=y-b,v=4*(b*video.width+l),next=v+4*video.width
     // Balance exposure only on surface points visible in both frames.
     const old=quality[index]
     if(check){
      if(old>.0001&&value>.07){
       const lum=(image[v]+image[v+1]*2+image[v+2])/4
       const ref=(rgba[offset]+rgba[offset+1]*2+rgba[offset+2])/4
       if(lum>32&&lum<224&&ref>32&&ref<224&&Math.abs(ref-lum)<48)ratios.push(ref/lum)
      }
      continue
     }
     const border=Math.min(1,.045+10*Math.min(px/W,py/H,1-px/W,1-py/H))
     // Prefer sharp, well-aligned frames. A grazing or distant
     // view can fill a gap without softening better video already there.
     const rowStride=video.width*4
     const contrast=l>0&&b>0?Math.abs(4*image[v+1]-image[v-3]-image[v+5]-image[v-rowStride+1]-image[v+rowStride+1]):0
     const sharp=1+Math.min(2.5,contrast/26)
     const weight=value*value*border*border*sharp*incidence/(1+.1*Z*Z)
     if(weight<old*.007)continue
     const gain=video.gain||1
     const blend=weight/(weight+old)
     const edge=old>0&&Math.abs(image[v+1]*gain-rgba[offset+1])>35
     if(edge&&weight<old)continue
     const mix=edge?1:blend
     for(let ch=0;ch<3;ch++){
      const col=gain*((1-ty)*((1-tx)*image[v+ch]+tx*image[v+4+ch])+ty*((1-tx)*image[next+ch]+tx*image[next+4+ch]))
      rgba[offset+ch]+=mix*(col-rgba[offset+ch])
     }
     quality[index]=edge?weight:old+weight
    }else{
     quality[index]=collect?value:.01*value*value
     rgba[offset]=depth[q+3];rgba[offset+1]=depth[q+4];rgba[offset+2]=depth[q+5]
    }
    rgba[offset+3]=255
   }
  }
 }
 if(check)return ratios.length<45?1:clamp(ratios.sort((a,b)=>a-b)[ratios.length>>1],.83,1.19)
 if(collect&&indexes.length>3)return {id:frame.id,idx:new Uint32Array(indexes),score:score/indexes.length}
 return n
}
function pick(t,views,limit){
 const used=new Uint8Array(t.w*t.h),out=[]
 while(out.length<limit&&views.length){
  let best=0,which=-1
  for(const [k,c] of views.entries()){
   let score=0
   for(const i of c.idx)score+=used[i]===0?1:used[i]===1?.16:0
   score*=.2+c.score
   if(score>best){best=score;which=k}
  }
  if(which<0||best<1)break
  const c=views.splice(which,1)[0]
  for(const i of c.idx)used[i]++
  out.push(c.id)
 }
 return out.sort((a,b)=>a-b)
}
function coverage(t){
 let count=0
 for(let i=3;i<t.rgba.length;i+=4)if(t.rgba[i])count++
 return count/Math.max(t.area,1)
}
async function frameAt(data,id,align){
 const {depth,stride,fit,range,conf}=data.recording
 const buf=await depth.slice(id*stride,(id+1)*stride).arrayBuffer()
 const m=align(new Float32Array(buf,8,20),id,fit)
 const pixels=new Uint8Array(buf,88)
 filterPixels(pixels,data.meta.width,data.meta.height,conf,range,data.recording.clean)
 return {id,m,depth:pixels,time:new DataView(buf).getFloat64(0,true),W:data.meta.width,H:data.meta.height,range,conf}
}
export async function previews(data,sheets,align,tol,update,alive,lite,tag=null){
 // Sample the full timeline and the room visit. Include the short sweeps
 // looking up and down which uniform sampling can miss on a long survey.
 const count=data.meta.records, chosen=new Set()
 const add=id=>{if(Number.isInteger(id)&&id>=0&&id<count)chosen.add(id)}
 function sweep(start,end,budget){
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>count||end<=start)return
  const n=Math.min(end-start,budget)
  for(let j=0;j<n;j++)add(start+Math.round(j*(end-start-1)/Math.max(1,n-1)))
 }
 sweep(0,count,tag?(lite?36:72):(lite?135:300))
 const visits=tag?[tag]:Array.isArray(data.meta.rooms)?data.meta.rooms.slice(0,96):[]
 for(const visit of visits){
  if(!visit)continue
  if(tag)sweep(visit.start,visit.end,lite?96:200)
  for(const kind of ['floor','ceiling','wall']){
   const ids=visit[kind]
   if(!Array.isArray(ids))continue
   const n=Math.min(ids.length,tag?32:Math.max(2,Math.floor((lite?120:240)/visits.length)))
   for(let k=0;k<n;k++)add(ids[Math.floor(ids.length*(k+.5)/n)])
  }
 }
 const selected=[...chosen].sort((a,b)=>a-b),frames=selected.length
 const targets=sheets.map(s=>target(s,.033,Math.min(24000,Math.floor(690000/sheets.length))))
 const candidates=targets.map(()=>[])
 for(let j=0;j<frames;j++){
  if(!alive())return
  const frame=await frameAt(data,selected[j],align)
  for(let i=0;i<targets.length;i++){
   const c=raster(targets[i],frame,null,true,tol)
   if(c?.idx){
    const group=candidates[i];group.push(c)
    if(group.length>34){
     const keys=new Set(pick(targets[i],group.slice(),22))
     candidates[i]=group.filter(x=>keys.has(x.id))
    }
   }
  }
  if(j%4===0){if(!alive())return;update(j/frames);await wait()}
 }
 return targets.map((t,i)=>{
  const ids=pick(t,candidates[i],lite?16:26)
  const visible=coverage(t);delete t.quality
  return {t,ids,visible}
 })
}
export function videoSampler(blob,lite){
 let url,movie,canvas,ctx
 const load=(event,fn)=>new Promise((ok,fail)=>{
  const yes=()=>end(true),no=()=>end(false),timer=setTimeout(no,4200)
  function end(good){
   clearTimeout(timer);movie.removeEventListener(event,yes);movie.removeEventListener('error',no)
   if(good)ok();else fail(Error('Video unavailable'))
  }
  movie.addEventListener(event,yes);movie.addEventListener('error',no)
  try{fn()}catch{no()}
 })
 let failed=false
 async function read(t){
  if(!blob||failed)return null
  try{
   if(!movie){
    movie=document.createElement('video');movie.preload='auto';movie.muted=true;movie.playsInline=true
    url=URL.createObjectURL(blob)
    await load('loadeddata',()=>{movie.src=url;movie.load()})
    canvas=document.createElement('canvas');ctx=canvas.getContext('2d',{willReadFrequently:true})
    const w=Math.max(movie.videoWidth,movie.videoHeight),h=Math.min(movie.videoWidth,movie.videoHeight)
    canvas.width=Math.min(w,lite?1920:3840);canvas.height=Math.round(h*canvas.width/w)
   }
   if(!Number.isFinite(movie.duration)||t>movie.duration+.04)return null
   if(Math.abs(t-movie.currentTime)>.004)await load('seeked',()=>{movie.currentTime=clamp(t,0,movie.duration-.006)})
   const portrait=movie.videoHeight>movie.videoWidth
   const w=canvas.width,h=canvas.height
   ctx.save()
   if(portrait){ctx.translate(0,h);ctx.rotate(-Math.PI/2)}
   ctx.drawImage(movie,0,0,portrait?h:w,portrait?w:h);ctx.restore()
   return ctx.getImageData(0,0,w,h)
  }catch{failed=!movie?.videoWidth;return null}
 }
 return {read,dispose(){if(movie){movie.removeAttribute('src');movie.load();URL.revokeObjectURL(url)}if(canvas)canvas.width=canvas.height=1}}
}
export async function refine(entry,data,align,spacing,tol,sampler,update,alive,lite){
 const {ids}=entry
 const surface=entry.t.s
 // HD sets a target grid. It cannot supply detail absent from the video.
 if(!spacing)spacing=Math.max(.00075,Math.max(surface.width,surface.height)/(lite?2048:2560))
 const t=target(surface,spacing,lite?2800000:7200000)
 let frames=0
 for(const [i,id] of ids.entries()){
  if(!alive())return
  const frame=await frameAt(data,id,align),video=await sampler.read(frame.time)
  if(!alive())return
  if(video){if(frames)video.gain=raster(t,frame,video,false,tol,true)||1;frames++}
  raster(t,frame,video,false,tol)
  update((i+1)/ids.length);await wait()
 }
 delete t.quality
 return {t,ids,visible:coverage(t),frames}
}

const markup=`
<style>
#scOrthoStage{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;background:#0b171d;padding:64px 16px 11px;gap:9px;min-height:0}
#scOrthoStage h3{font:600 14px system-ui;margin:2px 0;color:#e9fbfa;text-align:center}
#scOrthoStage small{margin:0;text-align:center}
#scOrthoScroll{width:100%;flex:1;min-height:0;display:flex;overflow:auto}
#scOrthoPhoto{margin:auto;display:block;max-height:none;max-width:none;background:repeating-conic-gradient(#28383e 0 25%,#1a292f 0 50%) 0/18px 18px;box-shadow:0 0 0 1px #54706c;cursor:zoom-in}
#scOrthoPanel h3{margin:0 0 12px;font:650 18px system-ui}
#scOrthoPanel .scRow{margin:8px 0}
#scOrthoPanel select{min-width:0}
#scOrthoPanel .scRow select{flex:4}
#scOrthoPanel .scRow button{padding:6px 4px}
#scOrthoPanel .scMint,#scOrthoPanel progress{width:100%;accent-color:#82e6c7}
#scOrthoList{display:grid;grid-template-columns:1fr 1fr;gap:7px;max-height:260px;overflow:auto;margin-bottom:14px}
#scLab #scOrthoList button{width:100%;display:flex;flex-direction:column;align-items:center;gap:5px;font-size:12px;padding:6px}
#scOrthoList canvas{width:100%;height:58px;object-fit:contain;background:#112126}
#scLab #scOrthoPanel #scOrthoNote,#scLab #scRegNote{font-size:12px;line-height:1.5;color:#a6dcca}
@media(max-width:620px){#scOrthoStage{padding:65px 5px 6px;gap:4px}#scOrthoList{max-height:130px;grid-template-columns:repeat(3,1fr)}#scOrthoStage small{font-size:11px}}
</style>
<h3>Surface orthophotos</h3>
<div class="scRow"><button id="scOPrev" aria-label="Previous surface">‹</button><select id="scOName" aria-label="Choose a surface"></select><button id="scONext" aria-label="Next surface">›</button></div>
<div class="scRow"><label>Pixel size<select id="scOScale"><option value="0">HD · auto</option><option value=".005">5 mm</option><option value=".002">2 mm</option><option value=".01">10 mm</option></select></label>
<label>View<select id="scOZoom"><option value="0">Fit</option><option value="1">Actual pixels</option><option value="2">2×</option></select></label></div>
<progress id="scOBusy" max="1" value="0" hidden></progress>
<p id="scOrthoNote" role="status"></p>
<button id="scOStop" hidden>Cancel processing</button>
<button class="scMint" id="scOSave">Save PNG</button>
<div class="scRow"><button id="scOPack">Image + scale</button><button id="scOAll">All surfaces ZIP</button></div>
<p>The checkerboard marks missing or obstructed views. These areas stay transparent in the PNG.</p>
<div id="scOrthoList"></div>
<details><summary>Surface settings</summary>
<label>Distance from plane<select id="scOTol"><option value=".075">Standard · 7.5 cm</option><option value=".04">Strict · 4 cm</option><option value=".12">Relaxed · 12 cm</option></select></label>
<p>Only points close to the plane contribute colour. Use Strict to exclude more objects. Adjust walls in Plan and set the floor and wall height before exporting.</p>
<p>The ZIP includes clean PNGs, local world files and 3D placement in metres. Floors and ceilings share the same plan orientation. Wall coordinates run from the first endpoint along the line, with height above the floor.</p>
<p>Pixel size controls the export grid. Source detail depends on focus, distance and available views. Very large sheets use coarser pixels to fit this device.</p>
</details>`


export function describe(entry){
 const {t,visible,frames}=entry,{s,w,h,du,dv}=t
 return {key:s.key,name:s.name,image:s.key+'.png',width:w,height:h,metresPerPixel:[du,dv],
  lowerLeftXYZ:s.origin,rightXYZ:s.u,upXYZ:s.v,extentMetres:[s.width,s.height],coverage:visible,videoFramesUsed:frames||0,
  worldFileAxes:s.poly?'Orbit local X and Y':'Distance along wall and height above floor'}
}
export function world(t){
 const {du,dv,s}=t
 return [du,0,0,-dv,(s.poly?s.origin[0]:0)+du/2,(s.poly?s.origin[1]:0)+s.height-dv/2].map(n=>n.toFixed(10)).join('\r\n')+'\r\n'
}
function paint(canvas,t){
 canvas.width=t.w;canvas.height=t.h
 canvas.getContext('2d').putImageData(new ImageData(t.rgba,t.w,t.h),0,0)
}
export function png(t){
 const canvas=document.createElement('canvas');paint(canvas,t)
 return new Promise((ok,no)=>canvas.toBlob(blob=>{
  canvas.width=canvas.height=1
  if(blob)ok(blob);else no(Error('Try a larger pixel size.'))
 },'image/png'))
}
// Stored ZIP. PNGs are already compressed, so keep blobs instead of copying
// every image into a second large byte array on a phone.
export function archive(crc){
 const chunks=[],central=[],enc=new TextEncoder()
 let bytes=0,cdSize=0,entries=0
 async function add(name,content){
  const data=content instanceof Blob?content:new Blob([content])
  if(bytes+data.size>850000000)throw Error('Export individual images or use 10 mm pixels for this project.')
  const title=enc.encode(name),sum=(~crc(new Uint8Array(await data.arrayBuffer())))>>>0
  const header=directory=>{
   const n=directory?46:30,raw=new Uint8Array(n+title.length),v=new DataView(raw.buffer)
   const short=(i,x)=>v.setUint16(i,x,true),long=(i,x)=>v.setUint32(i,x,true)
   long(0,directory?0x02014b50:0x04034b50);short(4,20)
   const shift=directory?2:0
   short(shift+4,20);short(shift+6,2048);short(shift+12,33);long(shift+14,sum);long(shift+18,data.size);long(shift+22,data.size)
   short(shift+26,title.length)
   if(directory)long(42,bytes)
   raw.set(title,n);return raw
  }
  const h=header(false),c=header(true)
  chunks.push(h,data);central.push(c);bytes+=h.length+data.size;cdSize+=c.length;entries++
 }
 function finish(){
  const end=new DataView(new ArrayBuffer(22))
  end.setUint32(0,0x06054b50,true)
  end.setUint16(8,entries,true);end.setUint16(10,entries,true)
  end.setUint32(12,cdSize,true);end.setUint32(16,bytes,true)
  return new Blob([...chunks,...central,end],{type:'application/zip'})
 }
 return {add,finish}
}


export function orthoStudio({s,lines,rooms,scan,level,height,outside,select,download,align,crc,lite}){
 const tab=document.createElement('button');tab.id='scOrthos';tab.textContent='Orthos';s('Model').before(tab)
 const panel=document.createElement('div');panel.id='scOrthoPanel';panel.hidden=true;panel.innerHTML=markup;s('Work').before(panel)
 const stage=document.createElement('div');stage.id='scOrthoStage';stage.hidden=true
 stage.innerHTML='<h3 id="scOHeading"></h3><div id="scOrthoScroll"><canvas id="scOrthoPhoto" aria-label="Rectified surface image"></canvas></div><small id="scOCaption"></small>'
 s('Viewer').append(stage)
 const launch=document.createElement('div')
 launch.innerHTML='<button id="scOShow" style="margin-top:6px;width:100%">Wall, floor &amp; ceiling images</button><p id="scRegNote"></p>'
 s('Plans').prepend(launch)
 const canvas=s('OrthoPhoto'),list=s('OrthoList'),scroll=s('OrthoScroll')
 const txt=(k,v)=>s(k).textContent=v
 let entries=[],key='',active=false,generation=0,job=0,index=0,refined=null,building=false,packing=false,timer
 const signature=()=>JSON.stringify([lines(),level(),height(),s('OTol').value])
 const ready=()=>!!scan()?.recording&&!outside()
 function status(msg,p){
  txt('OrthoNote',msg);s('OBusy').hidden=p==null;s('OBusy').value=p||0
  s('OStop').hidden=p==null
  if(!active)txt('OShow',msg)
 }
 function enable(){
  for(const id of ['OName','OPrev','ONext','OScale','OTol'])s(id).disabled=packing||building
  for(const id of ['OSave','OPack','OAll'])s(id).disabled=packing||building||!entries.length
  if(!entries[index]?.ids.length)s('OSave').disabled=s('OPack').disabled=true
  list.style.pointerEvents=packing?'none':''
 }
 function reset(){
  generation++;job++;clearTimeout(timer);building=packing=false;refined=null;key=''
  entries=[];list.replaceChildren();s('OName').replaceChildren()
  canvas.width=canvas.height=1;index=0;txt('OHeading','');txt('OCaption','')
  tab.hidden=launch.hidden=true;panel.hidden=stage.hidden=true
  active=false;enable()
 }
 function detect(){
  reset();tab.hidden=launch.hidden=!ready()
  if(!ready())return
  const fit=scan().recording.fit
  txt('RegNote',fit?.shifts?'Revisit alignment · '+fit.planes+' wall references · '+(fit.before*1000).toFixed(1)+' → '+(fit.after*1000).toFixed(1)+' mm mean fit error. Check dimensions on site.':'Camera positions as recorded.')
  txt('OShow','Preparing surface images…')
  timer=setTimeout(generate,480)
 }
 function size(){
  if(!active)return
  stage.style.paddingTop=(s('Tabs').getBoundingClientRect().height+16)+'px'
  const zoom=+s('OZoom').value||Math.max(.001,Math.min((scroll.clientWidth-4)/canvas.width,(scroll.clientHeight-4)/canvas.height))
  canvas.style.width=canvas.width*zoom+'px';canvas.style.height=canvas.height*zoom+'px'
  canvas.style.cursor=+s('OZoom').value?'zoom-out':'zoom-in'
 }
 new ResizeObserver(size).observe(scroll)
 function display(e){
  const {t,visible,frames}=e,{s:sheet}=t
  paint(canvas,t);size()
  txt('OHeading',sheet.name+'   ·   '+sheet.width.toFixed(2)+' × '+sheet.height.toFixed(2)+' m')
  txt('OCaption',(frames==null?'Preview':frames?'Video + LiDAR':'LiDAR colour')+' · '+t.w+' × '+t.h+' px · '+(1000*t.du).toFixed(1)+' mm/px · '+Math.round(100*visible)+'% coverage')
 }
 async function generate(){
  clearTimeout(timer)
  if(!ready())return
  const id=++generation,alive=()=>id===generation
  job++;building=true;packing=false;refined=null;entries=[];list.replaceChildren();s('OName').replaceChildren()
  canvas.width=canvas.height=1;txt('OHeading','Matching camera views');txt('OCaption','')
  enable()
  try{
   const data=scan();key=signature()
   const sheets=surfaces(lines(),rooms(lines()),level(),height(),data)
   if(!sheets.length)throw Error('Set a valid layout in Plan first.')
   if(sheets.length>180)throw Error('Reduce the number of plan segments before generating images.')
   const result=await previews(data,sheets,align,+s('OTol').value,p=>status('Building '+sheets.length+' images · '+Math.round(p*100)+'%',p),alive,lite)
   if(!alive()||!result)return
   if(key!==signature()){key='';status('Layout changed. Reopen Orthos to regenerate.');return}
   entries=result
   for(const [i,e] of entries.entries()){
    const name=e.t.s.name
    s('OName').add(new Option(name,i))
    const b=document.createElement('button'),thumb=document.createElement('canvas')
    paint(thumb,e.t);b.append(thumb,document.createTextNode(name+' · '+Math.round(e.visible*100)+'%'))
    b.onclick=()=>choose(i);list.append(b)
   }
   building=false;enable()
   const count=entries.filter(e=>e.ids.length).length
   const label='Orthos · '+count+' of '+entries.length+' surfaces covered'
   txt('OShow',label);status(label)
   if(active)choose(Math.min(index,entries.length-1))
  }catch(e){if(alive()){key='';status(e.message)}}
  finally{if(alive()){building=false;enable()}}
 }
 async function choose(i){
  if(building||packing||!entries[i])return
  const token=++job,alive=()=>token===job
  index=i;refined=null;s('OName').selectedIndex=i
  Array.from(list.children).forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)))
  enable();display(entries[i]);scroll.scrollTop=scroll.scrollLeft=0
  if(!entries[i].ids.length){status('No matching views. Check the plane or rescan this surface.');return}
  status("Loading video detail…",0)
  const sampler=videoSampler(scan().video,lite)
  try{
   const e=await refine(entries[i],scan(),align,+s('OScale').value,+s('OTol').value,sampler,p=>status('Adding detail · '+Math.round(100*p)+'%',p),alive,lite)
   if(!alive()||!e)return
   refined=e;display(e)
   status(e.frames?e.frames+' video views · '+Math.round(e.visible*100)+'% of surface photographed.':'Using depth-frame colours. Video detail unavailable.')
  }catch(e){if(alive())status(e.message)}
  finally{sampler.dispose()}
 }
 async function write(mode){
  if(packing||building||!entries.length)return
  const token=++job,alive=()=>token===job
  packing=true;enable()
  const src=scan(),sampler=videoSampler(src.video,lite),zip=archive(crc),info={format:'OrbitOrthos-1',units:'metres',surfaces:[],unseen:[]}
  const ids=mode==='all'?entries.map((_,i)=>i):[index]
  let size=0
  try{
   for(const [j,i] of ids.entries()){
    if(!alive())return
    const entry=entries[i],name=entry.t.s.key
    if(!entry.ids.length){info.unseen.push(name);continue}
    const show=p=>status('Exporting '+entry.t.s.name+' · '+(j+1)+' / '+ids.length,(j+p)/ids.length)
    show(0)
    const e=i===index&&refined?refined:await refine(entry,src,align,+s('OScale').value,+s('OTol').value,sampler,show,alive,lite)
    if(!alive()||!e)return
    const image=await png(e.t)
    if(!alive())return
    if(mode==='png'){download(image,'Orbit-'+name+'.png');status('Clean orthophoto saved.');return}
    size+=image.size
    if(size>(lite?140:700)*1e6)throw Error('Image set too large. Select 10 mm or save individual surfaces.')
    info.surfaces.push(describe(e));await zip.add(name+'.png',image);await zip.add(name+'.pgw',world(e.t))
   }
   if(!info.surfaces.length)throw Error('No surfaces have reliable coverage.')
   await zip.add('placement.json',JSON.stringify(info,null,2))
   if(alive()){
    download(zip.finish(),mode==='all'?'Orbit-orthophotos.zip':'Orbit-'+entries[index].t.s.key+'.zip')
    status(info.surfaces.length+' images saved'+(info.unseen.length?' · '+info.unseen.length+' unseen surfaces listed in placement.json':'')+'.')
   }
  }catch(e){if(alive())status(e.message)}
  finally{sampler.dispose();if(alive()){packing=false;enable()}}
 }
 function cancel(){
  if(building){generation++;building=false;key=''}
  packing=false;job++;enable();status('Stopped. Reopen Orthos to continue.')
 }
 function view(to){
  const was=active
  active=to==='Orthos';stage.hidden=panel.hidden=!active;tab.setAttribute('aria-pressed',String(active))
  if(!active){
   if(was&&!packing){job++;refined=null;canvas.width=canvas.height=1}
   return
  }
  s('Work').hidden=true;panel.closest('.scPanel').scrollTop=0
  if(!ready())return
  if(key!==signature()||!building&&!entries.length)generate()
  else if(!building&&!packing)choose(index)
  size()
 }
 tab.onclick=s('OShow').onclick=()=>select('Orthos')
 s('OName').onchange=()=>choose(+s('OName').value)
 s('OPrev').onclick=()=>choose((index+entries.length-1)%entries.length)
 s('ONext').onclick=()=>choose((index+1)%entries.length)
 s('OScale').onchange=()=>choose(index)
 s('OTol').onchange=generate
 s('OZoom').onchange=size
 canvas.onclick=()=>{s('OZoom').selectedIndex=+s('OZoom').value?0:1;size()}
 s('OSave').onclick=()=>write('png');s('OPack').onclick=()=>write('one');s('OAll').onclick=()=>write('all');s('OStop').onclick=cancel
 return {view,detect,reset}
}


// Refit one selected wall with robust medians in separate along-wall bins.
// Equal bin weights keep a dense second pass from overpowering the first.
export function refit(line,pos,low,height){
 const [x,y,a,b]=line,L=Math.hypot(a-x,b-y),u=(a-x)/L,v=(b-y)/L
 const count=Math.max(6,Math.min(42,Math.floor(L/.14))),bins=Array.from({length:count},()=>[])
 const median=list=>list.sort((a,b)=>a-b)[list.length>>1]
 for(let i=0;i<pos.length;i+=3){
  const z=pos[i+2]-low
  if(z<.15||z>height-.1)continue
  const X=pos[i]-x,Y=pos[i+1]-y,d=Y*u-X*v,t=X*u+Y*v
  if(Math.abs(d)>.13||t<0||t>=L)continue
  bins[Math.floor(count*t/L)].push(d)
 }
 const obs=[]
 for(const [i,values] of bins.entries()){
  if(values.length<10)continue
  const mid=median(values)
  if(median(values.map(v=>Math.abs(v-mid)))<.04)obs.push([(i+.5)*L/count,mid])
 }
 if(obs.length<count*.42)throw Error('Too little flat wall coverage. Use another pass or move the endpoints manually.')
 const slopes=[]
 for(const [t,d] of obs)for(const [s,e] of obs)if(s-t>.26*L)slopes.push((e-d)/(s-t))
 if(!slopes.length)throw Error('More coverage is needed along this wall.')
 const slope=median(slopes),c=median(obs.map(([t,d])=>d-slope*t)),end=c+slope*L
 if(Math.abs(c)>.13||Math.abs(end)>.13||Math.abs(slope)>.105)throw Error('The wall is too far from the fitted plane. Move it closer first.')
 return [x-v*c,y+u*c,a-v*end,b+u*end]
}
export function surveyObjects(data){
 return (Array.isArray(data?.meta?.surfaceMap)?data.meta.surfaceMap:[]).slice(0,64).filter(o=>
 ['Seat','Seat?','Table / desk','Desk?'].includes(o?.kind)&&o.hits>=3&&Array.isArray(o.corners)&&o.corners.length===4&&o.corners.every(p=>Array.isArray(p)&&p.length===3&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<10000)))
}
export function furniture(objects,z){
 return objects.flatMap((item,i)=>{
  const p=item.corners,h=p[0][2]-z
  if(h<.16||h>1.6)return []
  const q=p.map(([x,y])=>[x,y,z]),faces=[]
  function panel(a,b,c,d){faces.push([a,b,c],[c,d,a])}
  panel(...p);panel(...q.slice().reverse())
  for(let k=0;k<4;k++){const j=(k+1)%4;panel(q[k],q[j],p[j],p[k])}
  return [{layer:item.kind+' '+(i+1),type:'Object',faces,rgb:[192,149,92]}]
 })
}
