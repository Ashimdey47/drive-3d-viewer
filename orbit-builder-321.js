import {constrained,restoreOutline,fittedOutline,detect,levels,validate,room,walls,all,get,area,dist,point,local,rotate,plus,inside,centre,bounds,at,closest,clamp,group,linkNear,join,collisions,moveSide,resize,cloudFit,validateHouse,effective,model,details,wallLine,isHole,ranges} from './orbit-rooms-321.js'
import {planDrawing,section,elevation,paperPreview,outline,report,dxf,dwg} from './orbit-drawings-318.js'
import {analyse} from './orbit-surfaces-317.js'
import {surfaces,previews,refine,videoSampler,describe,world,png as surfacePNG,archive} from './orbit-ortho-320.js'
export {orthoStudio} from './orbit-ortho-320.js'
const wait=()=>new Promise(r=>setTimeout(r,10))
const fmt=x=>Number(x).toFixed(2),num=x=>+x.toFixed(3)
const ink=['#71e9c2','#84beff','#f4c778','#dba7ff','#ffa38d','#a8dae4']
const esc=t=>String(t??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const steps=['Scan','Rooms','Join','Dimensions','Wall details','Drawings']
const labels=['Detect surfaces','Place rooms','Check dimensions','Review wall details','Prepare drawings','']
const input=(id,title,v,kind='number')=>'<label>'+title+'<input id="rb'+id+'" type="'+kind+'" '+(kind==='number'?'step=".001"':'maxlength="52"')+' value="'+esc(v)+'"></label>'
const btn=(id,label,on=false)=>'<button id="rb'+id+'" '+(on?'aria-pressed="true"':'')+'>'+esc(label)+'</button>'
const row=(...things)=>'<div class="rbRow">'+things.join('')+'</div>'
const options=(id,title,items,index)=>'<label>'+title+'<select id="rb'+id+'">'+items.map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===String(index)?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'
const info=t=>'<p>'+esc(t)+'</p>'
function fail(message){throw Error(message)}
function onCanvas(t){
 const c=document.createElement('canvas');c.width=t.w;c.height=t.h
 c.getContext('2d').putImageData(new ImageData(t.rgba,t.w,t.h),0,0);return c
}
function png(c){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Image export failed.'))))}


const layout=`
<style>
#scLab.rbActive .scGrid{display:none}
#scLab #rbBody{flex:1;display:grid;min-height:0;grid-template-rows:auto minmax(0,1fr);background:#091317}
#rbRoute{display:flex;gap:6px;align-items:center;overflow:auto;padding:9px 13px;background:#101e23;border-bottom:1px solid #34464c;scrollbar-width:thin}
#scLab #rbRoute button{flex:0 0 auto;width:auto;border-radius:7px;min-height:33px;padding:5px 12px;font-size:12px;white-space:nowrap}
#scLab #rbRoute .rbGo[aria-pressed=true]{background:#88edcd;color:#112926;font-weight:700}
#scLab #rbQuick{margin-left:auto}
#rbInner{display:grid;grid-template-columns:minmax(0,1fr) 332px;min-height:0}
#rbStage{position:relative;overflow:hidden;min-height:0;min-width:0;background:radial-gradient(ellipse,#172b32 0%,#0b161b 65%,#070e11)}
#scLab #rbCanvas,#rbStage>canvas.rbThree{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
#rbBar{position:absolute;z-index:2;top:10px;left:10px;right:10px;display:flex;gap:5px;flex-wrap:wrap;pointer-events:none}
#scLab #rbBar button{pointer-events:auto;background:#1b2c32f0;width:auto;min-height:32px;padding:5px 10px;font-size:12px}
#scLab #rbBar button[aria-pressed=true]{color:#92f4d3;background:#1c443d}
#rbTip{position:absolute;bottom:9px;left:12px;right:12px;pointer-events:none;padding:6px 10px;text-align:center;font-size:12px;background:#071215db;color:#c8e3e5;border-radius:7px;line-height:1.35}
#rbSide{display:flex;flex-direction:column;min-height:0;background:#112027;border-left:1px solid #32454c}
#rbFields{overflow:auto;flex:1;padding:15px;scrollbar-width:thin;min-height:0}
#scLab #rbFields h3{font:650 19px system-ui;margin:0 0 10px;color:white}
#scLab #rbFields h4{font:600 13px system-ui;color:#94e9cc;border-top:1px solid #32474c;padding-top:12px;margin:15px 0 9px}
#scLab #rbFields button,#scLab #rbFoot button{width:100%;margin-bottom:6px;min-width:0;padding:6px;font-size:12px}
#scLab #rbFields select,#scLab #rbFields input{width:100%;min-width:0}
#scLab #rbFields label{margin:3px 0 8px}
#rbBody .rbRow{display:flex;gap:6px;align-items:end}
#rbBody .rbRow>*{flex:1;min-width:0}
#rbFoot{padding:10px 14px 7px;border-top:1px solid #36494f}
#rbFoot #rbNext{background:#86e9ca;color:#102822;font-weight:700;font-size:14px;flex:2.6}
#scLab #rbFields .rbAdd{background:#244942;color:#a6f5da;border-color:#548d7b}
#rbMsg{color:#ade4dc;line-height:1.38;font-size:12px;max-height:84px;overflow:auto}
#rbMsg:not(:empty){margin:0 0 8px}
#rbMsg.error{color:#ffba93}
#rbProgress{width:100%;accent-color:#85ecc9}
#scLab #rbFields .rbStat{padding:9px 10px;font-size:12px;line-height:1.5;background:#193638;color:#b3f1df;border:1px solid #285451;border-radius:8px;margin-bottom:10px}
#scLab #rbFields .rbRoom{text-align:left;display:flex;justify-content:space-between;align-items:center;gap:6px;overflow-wrap:anywhere}
@media(max-width:780px){#rbInner{grid-template-columns:minmax(0,1fr) 275px}}
@media(max-width:680px),(max-height:470px) and (orientation:portrait){
 #rbInner{grid-template-columns:100%;grid-template-rows:46% minmax(0,1fr)}
 #rbSide{border-left:0;border-top:1px solid #3a515b}
 #rbFoot{padding:6px 9px 2px}
 #rbFields{padding:10px 13px}
 #rbRoute{padding:5px 8px}
 #scLab #rbBar button,#scLab #rbRoute button{font-size:11px;padding:4px 7px;min-height:30px}
 #rbBar{top:5px;left:6px}
 #rbTip{font-size:10px;padding:4px;bottom:4px}
 #rbMsg{max-height:48px}
}
</style>
<div id="rbRoute"></div>
<div id="rbInner">
<div id="rbStage"><canvas id="rbCanvas" aria-label="Interactive room plan or wall elevation"></canvas><div id="rbBar"></div><div id="rbTip"></div></div>
<div id="rbSide"><div id="rbFields"></div><div id="rbFoot">
<div id="rbMsg" role="status"></div><progress id="rbProgress" hidden max="1"></progress><button id="rbCancel" hidden>Stop</button>
<div class="rbRow"><button id="rbBack">Back</button><button id="rbNext"></button></div></div></div>
</div><input type="file" accept=".zip" id="rbFile" hidden><input type="file" accept=".json" id="rbRead" hidden>`


export function roomBuilder({s,E,T,OrbitControls,library,download,asIfc,asSkp,dwgLib,quick,resetScan,lite,loadScan}){
 const el=document.createElement('div');el.id='rbBody';el.hidden=true;el.innerHTML=layout;s('Lab').append(el)
 const $=id=>el.querySelector('#rb'+id),canvas=$('Canvas'),ctx=canvas.getContext('2d'),stage=$('Stage')
 const nav=$('Route'),bar=$('Bar'),fields=$('Fields')
 let h,sources=[],step=0,selected=0,wi=0,focus=0,mode='points',candidate=0,reference='',previous='',builderOn=false,selectedDetail=-1
 let undo=[],busy=false,token=0,worker=null,map=null,pointer=null,trace=[],sketch='',draft=null,suggestions=[],images=new Map(),three,controls,scene,cam,root
 const curr=()=>h.rooms.find(r=>r.id===selected)||h.rooms[0],wall=()=>curr()&&walls(curr())[wi],src=()=>sources[focus],first=()=>sources[0]
 const msg=(v='',warn=false)=>{$('Msg').textContent=v;$('Msg').classList.toggle('error',warn)}
 const note=e=>msg(e?.message||String(e),true)
 const val=id=>$(id).value
 const number=(id,min=-1e4,max=1e4)=>{const n=$(id).valueAsNumber;if(!Number.isFinite(n)||n<min||n>max)fail('Check '+$(id).parentElement.textContent.trim()+' ('+min+' to '+max+').');return n}
 function on(id,fn,name='onclick'){
  const node=$(id)
  if(node)node[name]=async e=>{try{if(!busy)await fn(e)}catch(err){note(err)}}
 }
 const stat=t=>'<div class="rbStat">'+esc(t)+'</div>'
 function stateBusy(v){
  busy=v
  for(const n of [fields,nav,bar])n.inert=v
  $('Back').disabled=$('Next').disabled=v;$('Cancel').hidden=$('Progress').hidden=!v
  if(v)$('Progress').value=0
 }
 async function run(label,action){
  if(busy)return
  const t=++token,live=()=>t===token
  const update=(p,text=label)=>{if(live()){msg(text+' · '+Math.floor(100*p)+'%');$('Progress').value=p}}
  stateBusy(true);update(0);await wait()
  try{if(live())await action(live,update)}
  catch(e){if(live())note(e)}finally{if(live())stateBusy(false)}
 }
 function stop(){token++;worker?.();worker=null;stateBusy(false);msg('Processing stopped.')}
 $('Cancel').onclick=stop
 function record(snapshot){undo.push(snapshot);if(undo.length>32)undo.shift()}
 function change(fn){
  const prev=structuredClone(h)
  try{fn();validateHouse(h);ranges(h);record(prev)}
  catch(e){h=prev;throw e}
 }
 const imageKey=w=>JSON.stringify([w.r.src,w.r.captureID,wallLine(w).map(num),num(w.r.z-w.r.dz),num(w.r.H)])

 let faceIndex=0,photoSheet=null
 const tagsFor=source=>(Array.isArray(source?.data?.meta?.rooms)?source.data.meta.rooms:[]).slice(0,96)
 const tagFor=r=>tagsFor(sources[r.src])[r.captureID]
 const tagName=v=>typeof v?.name==='string'?v.name.slice(0,64):''
 function bestTag(poly){
  const list=tagsFor(src())
  let best=-1,value=0
  for(const [j,item] of list.entries()){
   if(!tagName(item)||!Array.isArray(item?.path)||h.rooms.some(r=>r.src===focus&&r.captureID===j))continue
   const points=item.path.slice(0,48).filter(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))
   const hits=points.filter(p=>inside(poly,p)).length
   const score=hits/(points.length+1)
   if(hits&&score>.26&&score>value){best=j;value=score}
  }
  return best
 }
 function tagChoices(r){
  const tags=tagsFor(sources[r.src])
  if(!tags.length)return ''
  return options('Visit','iPhone room marker',[[-1,'No marker'],...tags.map((a,i)=>[i,tagName(a)||'Visit '+(i+1)]).filter(([i])=>!h.rooms.some(o=>o!==r&&o.src===r.src&&o.captureID===i))],r.captureID??-1)+info('Check the suggested name. Changing the marker selects its camera views.')
 }
 function gallerySheets(r){
  const p=r.p.map(q=>local(r,q))
  const list=surfaces(walls(r).map(wallLine),[{poly:p}],r.z-r.dz,r.H,sources[r.src].data)
  return list.map((sheet,i)=>{
   if(i<r.p.length){
    sheet.name='Wall '+r.id+'.'+(i+1)
    sheet.interior=true
   }else {
    sheet.name=i===r.p.length?'Floor':'Ceiling'
    sheet.key=sheet.name.toLowerCase()
   }
   return sheet
  })
 }
 const safeName=v=>v.replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,54)||'Room'
 const photoID=(r,s)=>JSON.stringify([r.id,r.src,r.captureID,r.p,r.z,r.H,r.shift,r.rot,r.dz,s.key])
 const fileStem=(r,s)=>String(r.id).padStart(2,'0')+'-'+safeName(r.name)+'-'+s.key
 function photoOptions(r){
  const sheets=gallerySheets(r)
  if(faceIndex>=sheets.length)faceIndex=0
  const mark=tagFor(r),count=n=>Number.isSafeInteger(n)?n:0
  return '<h3>HD orthophotos</h3>'+roomSelect()+options('Surface','Choose a surface',sheets.map((s,i)=>[i,s.name]),faceIndex)+
   (mark?stat('Recorded views · Floor '+count(mark.floorCount)+' · Ceiling '+count(mark.ceilingCount)+' · Walls '+count(mark.wallCount)):'')+
   info('Views are candidates. Check the image for coverage. Grey areas have no reliable colour and stay transparent in the PNG.')+
   btn('FacePNG','Save this PNG')+btn('FaceRoom','Room ZIP · walls, floor and ceiling')+btn('FaceAll','All rooms ZIP')+
   info('Each ZIP includes local scale files, 3D placement, and a list of missing surfaces. The HD grid uses available video detail.')+
   btn('ToWall','Edit wall details')
 }
 function sheetPlacement(entry,r){
  const a=describe(entry),s=entry.t.s
  const origin=point(r,s.origin),turn=v=>[...rotate(v,r.rot),v[2]]
  a.lowerLeftXYZ=[...origin,s.origin[2]+r.dz];a.rightXYZ=turn(s.u);a.upXYZ=turn(s.v)
  a.key=fileStem(r,s);a.image=a.key+'.png';a.room=r.name;a.roomID=r.id
  const [u,v]=a.metresPerPixel,X=a.rightXYZ,Y=a.upXYZ
  const pgw=s.poly?[u*X[0],u*X[1],-v*Y[0],-v*Y[1],...origin.map((o,i)=>o+.5*u*X[i]+(s.height-v*.5)*Y[i])].map(x=>x.toFixed(10)).join('\r\n')+'\r\n':world(entry.t)
  return {a,pgw}
 }
 function openGallery(){
  faceIndex=wi;mode='orthos';sketch='';trace=[];fields.scrollTop=0;render()
  return orthos('view')
 }
 function orthos(action){
  const r=curr(),selectedFace=gallerySheets(r)[faceIndex]
  const display=action==='view',one=display||action==='png'
  if(one&&photoSheet?.id===photoID(r,selectedFace)){
   draw()
   if(!display)download(photoSheet.blob,fileStem(r,selectedFace)+'.png')
   msg(photoSheet.note)
   return
  }
  if(display){photoSheet=null;draw()}
  const rooms=action==='all'?h.rooms:[r],total=one?1:rooms.reduce((n,r)=>n+r.p.length+2,0)
  return run('Finding camera views',async(live,update)=>{
   const zip=archive(E.crc),info={format:'OrbitOrthos-1',units:'metres',surfaces:[],unseen:[]}
   let done=0,size=0,poor=0
   for(const room of rooms){
    const data=sources[room.src].data,items=one?[selectedFace]:gallerySheets(room)
    if(!data.recording){
     if(one)fail('This survey has no recorded camera frames.')
     for(const s of items)info.unseen.push(fileStem(room,s))
     done+=items.length;continue
    }
    const entries=await previews(data,items,E.aligned,.075,p=>update((done+items.length*p*.12)/total,room.name+' · finding views'),live,lite,tagFor(room))
    if(!live())return
    const sampler=videoSampler(data.video,lite)
    try{
     for(const entry of entries){
      const sheet=entry.t.s,name=fileStem(room,sheet)
      const progress=p=>update((done+.12*(items.length-entries.indexOf(entry))+.88*p)/total,room.name+' · '+sheet.name+' · '+(done+1)+' of '+total)
      if(!live())return
      const refined=entry.ids.length?await refine(entry,data,E.aligned,0,.075,sampler,progress,live,lite):null
      if(!live())return
      if(!refined||refined.visible<.0005){
       if(one)fail('No matching views for '+sheet.name+'. Check room levels or scan this surface again.')
       info.unseen.push(name);done++;continue
      }
      const image=await surfacePNG(refined.t)
      if(!live())return
      const {a,pgw}=sheetPlacement(refined,room)
      if(one){
       const note=a.width+' × '+a.height+' px · '+(100*a.coverage).toFixed(1)+'% visible · '+(refined.frames?refined.frames+' video frames':'Depth colour only')
       photoSheet={id:photoID(room,sheet),blob:image,c:onCanvas(refined.t),note}
       if(!display)download(image,name+'.png')
       msg(note);draw();return
      }
      size+=image.size
      if(size>(lite?145:680)*1e6)fail('Export a room or a surface at a time to stay within the memory limit.')
      if(a.coverage<.8||!refined.frames)poor++
      info.surfaces.push(a);await zip.add(a.image,image);await zip.add(name+'.pgw',pgw);done++
     }
    }finally{sampler.dispose()}
   }
   if(!info.surfaces.length)fail('No reliable images. Check the room levels and scan coverage.')
   await zip.add('placement.json',JSON.stringify(info,null,2))
   if(!live())return
   download(zip.finish(),(action==='all'?'Orbit':safeName(r.name))+' - Orthophotos.zip')
   msg(info.surfaces.length+' images saved · '+info.unseen.length+' missing · '+poor+' below 80% coverage or without video colour.')
  })
 }
 function paintSheet(W,H){
  const y=bar.offsetHeight+24,h=H-y-50
  const sheet=gallerySheets(curr())[faceIndex]
  $('Tip').textContent=curr().name+' · '+sheet.name+' · '+(photoSheet?.note||'Check surface coverage')
  if(!photoSheet||photoSheet.id!==photoID(curr(),sheet))return
  const c=photoSheet.c,k=Math.min((W-28)/c.width,h/c.height),w=c.width*k,h2=c.height*k
  const left=(W-w)/2,top=y+(h-h2)/2
  ctx.fillStyle='#314750';ctx.fillRect(left,top,w,h2)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(c,left,top,w,h2)
 }

 function reset(){
  photoSheet=null;faceIndex=0
  stop();dispose();builderOn=false;s('Lab').classList.remove('rbActive');el.hidden=true
  sources=[];undo=[];images.clear();h=null;trace=[];draft=null;suggestions=[];selectedDetail=-1;wi=focus=step=candidate=selected=0;sketch='';reference=previous=''
 }
 function show(){builderOn=true;s('Lab').classList.add('rbActive');el.hidden=false;msg();render()}
 function start(data,name){
  reset()
  h={version:1,width:.15,cutA:.5,cutB:.5,rooms:[],links:[],next:1,title:'Room survey',site:''}
  sources=[{data,name:name||'Room scan'}];mode='points';show();if(data.mesh)meshPreview()
 }
 function choose(r,i=0){selected=r.id;wi=i;focus=r.src;draft=null;trace=[];sketch='';suggestions=[];selectedDetail=-1}
 function pickMode(m){
  if(m==='mesh')return meshPreview()
  if(m==='orthos')return openGallery()
  if(mode==='orthos')photoSheet=null
  mode=m;pointer=null;trace=[];sketch='';render()
  if(m==='photo')loadPhoto()
 }
 function go(n){
  if(n&& !first()?.scan)fail('Detect surfaces on the Scan step first.')
  if(n>1&&!h.rooms.length)fail('Add at least one room before continuing.')
  if(n>1&&h.rooms.some(r=>!r.placed)){
   if(step===1&&n===2)return next()
   fail('Choose Place rooms in step 2 first.')
  }
  if(n>2){
   const issues=collisions(h)
   if(issues.length)fail('Overlapping rooms. Join or move '+issues[0]+' first.')
   const seen=new Set([h.rooms[0].src])
   for(let i=0;i<sources.length;i++)for(const ids of h.links){
    const [a,b]=ids.map(id=>get(h,id).r.src)
    if(seen.has(a)||seen.has(b)){seen.add(a);seen.add(b)}
   }
   if(h.rooms.some(r=>!seen.has(r.src)))fail('Match a shared wall to place each extra scan before continuing.')
  }
  if(!n)focus=0
  photoSheet=null;step=n
  if(curr()&&step!==1)choose(curr(),Math.min(wi,curr().p.length-1))
  mode=[first().native?'mesh':'points','plan','plan','plan','plan','sheet'][step];trace=[];sketch='';draft=null;msg()
  fields.scrollTop=0;render()
 }
 function insert(c,idx=null){
  const id=h.next
  change(()=>{
   const marker=bestTag(c.p)
   const r=room(id,focus,c,tagName(tagsFor(src())[marker])||undefined)
   r.captureID=marker
   if(idx!=null){r.candidate=idx;if(h.rooms.some(a=>a.src===focus&&a.candidate===idx))fail('This room has already been added.')}
   if(focus&& !h.rooms.some(a=>a.src===focus)&&h.rooms.length){
    const b=bounds(h.rooms.flatMap(a=>a.p)),bb=bounds(r.p)
    r.shift=[b.X+1-bb.x,b.y-bb.y];r.p=r.p.map(q=>plus(q,r.shift))
   }else{
    const prev=h.rooms.find(a=>a.src===focus)
    if(prev){r.shift=prev.shift.slice();r.rot=prev.rot;r.dz=prev.dz;r.z+=r.dz;r.p=r.p.map(p=>point(r,p))}
   }
   h.rooms.push(r);h.next++
  })
  choose(currById(id));mode='shell'
  candidate=src().scan.candidates.findIndex((_,i)=>!h.rooms.some(r=>r.src===focus&&r.candidate===i))
  render();msg('Room added. Rotate the shell to check the walls, floor and ceiling.')
 }
 const currById=id=>h.rooms.find(r=>r.id===id)
 function analyseScan(source){
  return run('Finding floor, ceiling and walls',async(live,update)=>{
   update(.23);await wait();if(!live())return
   const result=detect(source.data,E)
   if(!live())return
   source.scan=result;candidate=result.candidates.length?0:-1
   go(1);msg(result.candidates.length+' suggested rooms. Check each outline against the points.')
  })
 }
 function more(file){
  if(!file)return
  return run('Processing additional scan',async(live,update)=>{
   const data=await loadScan(file,p=>update(p/100),cancel=>{worker=cancel})
   worker=null;if(!live())return
   if(data.meta.mode!=='room')fail('Choose a Room capture ZIP.')
   const scan=detect(data,E);focus=sources.length;sources.push({name:file.name,data,scan})
   candidate=scan.candidates.length?0:-1;mode='plan';render();msg('New scan in its own coordinates. Add rooms, then match a wall on Join.')
  })
 }
 function next(){
  if(!step)return first().scan?go(1):analyseScan(first())
  if(step===1){
   if(!h.rooms.length)fail('Choose Add room or draw an outline first.')
   let changed=0,placed=0,kept=0
   if(h.rooms.some(r=>!r.placed))change(()=>{
    for(const r of h.rooms){
     if(r.placed)continue
     placed++;r.placed=true
     if(constrained(r)){kept++;continue}
     const original=structuredClone(r)
     try{cloudFit(h,r,sources[r.src].data);if(collisions(h).length)Object.assign(r,original);else changed++}catch{Object.assign(r,original)}
    }
   })
   go(2);msg(!placed?'Saved positions retained. Check the point overlay.':
    [kept?kept+' rectangular '+(kept===1?'outline':'outlines')+' preserved.':'',placed>kept?changed+' of '+(placed-kept)+' other outlines refitted.':'','Check the point overlay.'].filter(Boolean).join(' '))
  }else if(step<5)go(step+1)
  else saveProject()
 }
 const roomSelect=()=>options('Room','Room',h.rooms.map(r=>[r.id,r.name]),curr()?.id)
 const wallSelect=()=>options('Wall','Select a wall on the plan',walls(curr()).map(w=>[w.i,'Wall '+w.code+' · '+fmt(w.L)+' m'+(w.cfg.lock?' · fixed':'')]),wi)
 function fitOptions(r){
  if(r.p.length!==4)return ''
  const w=walls(r),fixed=constrained(r),target=fittedOutline(r,sources[r.src].scan)
  const same=target&&target.p.every((q,i)=>dist(q,r.p[i])<1e-7)
  const size=fixed?fmt(w[0].L)+' × '+fmt(w[1].L)+' m · '+fmt(area(r.p))+' m²':
   'Opposite sides differ by '+[0,1].map(i=>Math.round(Math.abs(w[i].L-w[i+2].L)*1000)+' mm').join(' and ')
  const restore=target&&(!fixed||!same)?btn('RestoreFit',target.exact?'Restore fitted rectangle':'Fit rectangle'):''
  const free=fixed?btn('FreeFit','Fit free angles'):''
  return '<h4>'+(fixed?'Rectangular room':'Free angles')+'</h4>'+stat(size)+
   (free||restore?row(restore,free):'')+
   (target&&sources[r.src].scan?.bridged?info('The scan has a gap. Check the estimated corners and any openings on site.'):'')+
   info(fixed?'Refitting keeps right angles. Choose free angles only if the walls meet at other angles.':
     target?'Use the rectangle only if the room has right angles.':'Check angled walls against the scan.')
 }
 function roomSummary(){
  return h.rooms.map(r=>'<button class="rbRoom" id="rbPick'+r.id+'" aria-pressed="'+(curr()===r)+'"><span>'+esc(r.name)+'</span><span>'+fmt(area(r.p))+' m²</span></button>').join('')
 }
 function navigation(){
  nav.innerHTML=steps.map((n,i)=>'<button class="rbGo" id="rbStep'+i+'" aria-pressed="'+(i===step)+'">'+(i+1)+'  '+n+'</button>').join('')+btn('Undo','Undo')+btn('Save','Save work')+btn('Quick','Quick tools')
  steps.forEach((n,i)=>{on('Step'+i,()=>go(i));$('Step'+i).disabled=i===1&&!first().scan||i>1&&!h.rooms.length||i>2&&h.rooms.some(r=>!r.placed)})
  $('Undo').disabled=!undo.length;$('Save').disabled=!h.rooms.length
  $('Step'+step).scrollIntoView({block:'nearest',inline:'nearest'})
  $('Back').textContent=step?'Back':'New scan';$('Next').textContent=step===5?'Save project':!step&&first().scan?'Review rooms':labels[step]
  on('Next',next);on('Back',()=>{if(step)go(step-1);else if(!h.rooms.length||confirm('Start over? Save your project first to keep edits.'))resetScan()})
  on('Undo',()=>{if(undo.length){h=undo.pop();if(!curr()){step=1;mode='plan';focus=0;wi=0;candidate=0}else {choose(curr());if(h.rooms.some(r=>!r.placed)&&step>1)go(1)}render();msg('Last change undone.')}})
  on('Save',saveProject)
  on('Quick',()=>{el.hidden=true;s('Lab').classList.remove('rbActive');builderOn=false;dispose();quick()})
 }
 function render(){
  if(!builderOn)return
  navigation()
  const r=curr(),w=wall(),scan=src()?.scan
  const old=fields.scrollTop
  let out='',modes=[]
  if(step===0){
   modes=[...(first().data.mesh?[['mesh','Measured surface']]:[]),['points','3D points'],['plan','Top view']]
   out='<h3>Review your scan</h3>'+stat(first().name+' · '+(first().data.pos.length/3).toLocaleString()+' points')+
   (first().data.meta.parts?stat(first().data.meta.parts+(first().data.meta.parts===1?' part':' parts')+' in one survey · '+Math.round(first().data.meta.seconds)+' active seconds'):'')+
   (first().data.mesh?btn('Native','Save measured surface · PLY'):'')+
   info('Check the scan, then detect walls and levels. Each step waits for you to continue.')+
   '<h4>How the drawing is built</h4>'+info('Add rooms one at a time. Align them to the scan, join shared walls and check dimensions. Then trace openings and export your drawing set.')+
   btn('Load','Resume a saved room project')+info('Open the same scan files before loading saved work. Quick tools are available separately.')
  }
  if(step===1){
   modes=[['plan','Scan plan'],...h.rooms.length?[['shell','Room shell'],['assembly','All shells']]:[]]
   const pending=scan.candidates.map((x,i)=>[i,(tagName(tagsFor(src())[bestTag(x.p)])||'Outline '+(i+1))+' · '+fmt(area(x.p))+' m²']).filter(([i])=>!h.rooms.some(r=>r.src===focus&&r.candidate===i))
   if(!pending.some(v=>v[0]===candidate))candidate=pending[0]?.[0]??-1
   const f=scan.candidates[candidate]
   out='<h3>Build room shells</h3>'+options('Source','Scan',sources.map((s,i)=>[i,s.name]),focus)+
    stat(scan.lines.length+' wall segments · '+scan.candidates.length+' room suggestions')+
    (f?options('Candidate','Next outline',pending,candidate)+info(f.method+' · Floor '+fmt(f.z)+' m · Height '+fmt(f.H)+' m'+(!f.f||!f.c?' (estimate)':''))+
      (mode!=='plan'?btn('Preview','View next outline'):'')+'<button class="rbAdd" id="rbInclude">Add outline '+(candidate+1)+'</button>':info('No more suggestions. Draw a room on the scan or continue with the rooms below.'))+
    (sketch==='room'?row(btn('Complete','Close outline'),btn('Abort','Cancel')):row(btn('Manual','Draw room'),btn('More','Add scan ZIP'))) +
    '<h4>Added rooms · '+h.rooms.length+'</h4>'+roomSummary()+(r?btn('Remove','Remove selected room'):'')
  }
  if(step===2){
   modes=[['plan','Point overlay'],['assembly','Joined shells']]
   const bases=all(h).filter(a=>a.r!==r)
   if(!bases.some(v=>v.id===reference))reference=bases[0]?.id||''
   out='<h3>Place and join</h3>'+stat(h.rooms.length+(h.rooms.length===1?' room · ':' rooms · ')+h.links.length+' linked wall pairs')+
    (bases.length?input('Tolerance','Maximum gap to join (mm)',h.tolerance??150)+btn('Auto','Auto-join touching rooms')+info('Joins near-parallel, opposing walls in this scan. Check inferred joints. Match separate scans by hand below.'):info('One room is ready. Continue to dimensions or return to Rooms to add more.'))+
    roomSelect()+fitOptions(r)+wallSelect()+row(btn('FitRoom','Fit to points'),btn('Detach','Unlink wall'))+
    (bases.length?'<h4>Match selected wall</h4>'+options('Base','Fixed reference',bases.map(v=>[v.id,v.r.name+' / '+v.code+' · '+fmt(v.L)+' m']),reference)+
     input('Slide','Offset along reference (m)',0)+options('Level','Floor alignment',[[1,'Match floor level'],[0,'Keep current levels']],1)+btn('Match','Align and join rooms'):'')+
    '<h4>Manual position</h4>'+row(input('Dx','Move X (m)',0),input('Dy','Move Y (m)',0),input('Angle','Turn (°)',0))+btn('Shift','Apply position')+
    info('The reference stays in place. A matching wall on the other room faces it. Positive offset follows the reference direction.')
  }
  if(step===3){
   modes=[['plan','Plan'],['solid','Wall model']]
   out='<h3>Check dimensions</h3>'+roomSelect()+fitOptions(r)+row(input('Width','House walls (mm)',num(h.width*1000)),btn('AllWidth','Set all walls'))+
    '<h4>Room levels</h4>'+tagChoices(r)+input('RoomName','Name',r.name,'text')+
    row(input('Z','Floor (m)',num(r.z)),input('H','Wall height (m)',num(r.H)))+btn('ApplyRoom','Save room')+info(r.edited?'Manually adjusted levels':r.f&&r.c?'Estimated from floor and ceiling points.':'Incomplete coverage. Confirm height manually.')+
    '<h4>Individual walls</h4>'+wallSelect()+row(input('Length','Length (m)',num(w.L)),input('Thick','Thickness (mm)',num(effective(h,w)*1000)))+
    btn('UpdateWall','Apply wall dimensions')+row(input('Move','Inward (m)',0),btn('SlideWall','Move wall'))+
    row(btn('Lock',w.cfg.lock?'Unlock wall':'Fix wall',w.cfg.lock),btn('FitWall','Refit wall'))+btn('FitRoom','Fit remaining walls')+
    info('Fix one or more walls to hold their endpoints. Linked walls move together. Length edits adjust a free neighboring wall.')
  }
  if(step===4){
   modes=[['plan','Choose wall'],['photo','Wall photo'],['orthos','HD orthos'],['solid','3D review']]
   out=mode==='orthos'?photoOptions(r):'<h3>Doors and windows</h3>'+btn('OpenGallery','HD orthos · walls, floor, ceiling')+roomSelect()+wallSelect()+detailForm(w)
  }
  if(step===5){
   modes=[['sheet','Floor plan'],['cutA','Section A'],['cutB','Section B'],['solid','3D model']]
   out='<h3>Drawing set</h3>'+stat(h.rooms.length+(h.rooms.length===1?' room · ':' rooms · ')+fmt(h.rooms.reduce((a,r)=>a+area(r.p),0))+' m² · '+all(h).length+' wall faces')+
    input('Title','Project',h.title,'text')+input('Site','Site / reference',h.site,'text')+
    row(input('A','A-A position (%)',num(h.cutA*100)),input('B','B-B position (%)',num(h.cutB*100)))+btn('Cuts','Update section lines')+
    '<h4>Download</h4><button id="rbPdf" class="rbAdd">Combined PDF</button>'+
    info('Plan, two true sections, room and wall schedules, detail dimensions and all wall elevations with available photos.')+
    btn('FaceAll','HD orthophotos · all rooms ZIP')+btn('SeePhotos','Review floor, ceiling and wall photos')+
    row(btn('Dwg','AutoCAD DWG'),btn('Dxf','DXF'))+row(btn('Ifc','IFC model'),btn('Skp','SketchUp'))+
    info('Draft measurements in metres. Confirm wall centrelines, thickness and heights on site.')+btn('Load','Load saved work')
  }
  fields.innerHTML=out;fields.scrollTop=old
  bar.innerHTML=modes.map(([k,t])=>btn('Mode'+k,t,mode===k)).join('')
  for(const [k] of modes)on('Mode'+k,()=>pickMode(k))
  bind();draw()
 }


 function bind(){
  on('OpenGallery',openGallery)
  on('SeePhotos',()=>{go(4);return openGallery()})
  on('FacePNG',()=>orthos('png'));on('FaceRoom',()=>orthos('room'));on('FaceAll',()=>orthos('all'))
  on('Surface',()=>{faceIndex=+val('Surface');return orthos('view')},'onchange')
  on('ToWall',()=>{if(faceIndex<curr().p.length)wi=faceIndex;pickMode('photo')})
  on('Visit',()=>{const id=+val('Visit'),r=curr();change(()=>{r.captureID=id;if(tagName(tagFor(r)))r.name=tagName(tagFor(r))});render()},'onchange')
  on('Native',()=>download(first().data.mesh.blob,'Orbit-surfaces.ply'))
  on('Preview',()=>pickMode('plan'))
  on('Include',()=>insert(src().scan.candidates[candidate],candidate))
  on('Candidate',()=>{candidate=+val('Candidate');pickMode('plan')},'onchange')
  on('Source',()=>{focus=+val('Source');candidate=0;pickMode('plan')},'onchange')
  on('Manual',()=>{trace=[];sketch='room';mode='plan';render()})
  on('More',()=>$('File').click());on('Abort',()=>{draft=null;sketch='';trace=[];render()})
  on('Complete',()=>{
   if(sketch==='room'){
    if(trace.length<3)fail('Tap at least three corners first.')
    const p=area(trace)<0?trace.slice().reverse():trace
    validate(p);const {lo,hi}=src().scan
    insert({p,method:'Manual outline',...levels(src().data,p,lo,hi)})
   }else completeShape()
  })
  for(const r of h.rooms)on('Pick'+r.id,()=>{choose(r);mode='shell';render()})
  on('Remove',()=>{
   const id=selected
   change(()=>{h.rooms=h.rooms.filter(a=>a.id!==id);h.links=h.links.filter(l=>l.every(key=>!key.startsWith(id+'-')))})
   if(curr())choose(curr());mode='plan';render()
  })
  for(const id of ['Room','Wall'])on(id,()=>{choose(id==='Room'?currById(+val(id)):curr(),id==='Room'?0:+val(id));render();if(mode==='photo')loadPhoto();else if(mode==='orthos')return orthos('view')},'onchange')
  on('Base',()=>{reference=val('Base');draw()},'onchange')
  on('Auto',()=>{
   let n=0;change(()=>{h.tolerance=number('Tolerance',1,500);n=linkNear(h,h.tolerance/1000)})
   render();msg(n?n+(n===1?' wall pair joined.':' wall pairs joined.'):'No further touching, parallel walls found. Match a wall manually if needed.')
  })
  on('Match',()=>{
   const locked=val('Base'),id=wall().id,delta=number('Slide')
   change(()=>join(h,locked,id,delta,val('Level')==='1'));render();msg('Rooms joined. The reference wall stayed fixed.')
  })
  on('Detach',()=>{const id=wall().id;change(()=>{h.links=h.links.filter(a=>!a.includes(id))});render();msg('Selected wall unlinked.')})
  on('Shift',()=>{
   const r=curr(),shift=[number('Dx',-100,100),number('Dy',-100,100)],angle=number('Angle',-360,360)*Math.PI/180
   if(walls(r).some(a=>a.cfg.lock||group(h,a.id).length>1))fail('Unlock or unlink the room before moving it.')
   const pivot=centre(r.p),offset=plus(plus(pivot,rotate(pivot,angle),-1),shift)
   const move=p=>plus(rotate(p,angle),offset)
   change(()=>{r.p=r.p.map(move);r.shift=move(r.shift);r.rot+=angle})
   render();msg('Room moved with its scan references.')
  })
  on('RestoreFit',()=>{
   const r=curr()
   if(!confirm('Use the fitted rectangle for '+r.name+'? Check any openings afterwards. Undo is available.'))return
   change(()=>restoreOutline(h,r,sources[r.src].scan))
   render();msg('Fitted rectangle applied. Check openings and field measurements.')
  })
  on('FreeFit',()=>{
   const r=curr()
   change(()=>{
    const prior=collisions(h)
    r.freeAngles=true
    cloudFit(h,r,sources[r.src].data)
    if(collisions(h).some(v=>!prior.includes(v)))fail('The refit would overlap another room. Check room positions first.')
   })
   render();msg('Walls fitted independently. Opposite sides may differ. Undo restores the last plan.')
  })
  for(const id of ['FitRoom','FitWall'])on(id,()=>{
   let count=0;change(()=>{count=cloudFit(h,curr(),sources[curr().src].data,id==='FitWall'?wall().id:null)})
   render();msg(count+' walls refitted to observed points.')
  })
  on('AllWidth',()=>{change(()=>{h.width=number('Width',20,1500)/1000;for(const w of all(h))w.cfg.thick=0});render();msg('Thickness applied to every wall.')})
  on('ApplyRoom',()=>{change(()=>Object.assign(curr(),{name:val('RoomName').trim()||'Room '+selected,z:number('Z'),H:number('H',.5,30),edited:true}));render();msg('Room levels saved.')})
  on('UpdateWall',()=>{
   const length=number('Length',.08,120),id=wall().id,t=number('Thick',20,1500)/1000
   change(()=>{if(Math.abs(length-wall().L)>.0006)resize(h,id,length);for(const q of group(h,id))q.cfg.thick=t})
   render();msg('Wall dimensions updated.')
  })
  on('SlideWall',()=>{change(()=>moveSide(h,wall().id,number('Move',-20,20)));render();msg('Wall and its linked faces updated.')})
  on('Lock',()=>{const lock=!wall().cfg.lock;change(()=>{wall().cfg.lock=lock});render();msg(lock?'Both wall endpoints are fixed.':'Wall unlocked.')})
  on('Photo',()=>pickMode('photo'));on('Find',suggest)
  on('Feature',()=>{
   const id=val('Feature')
   if(id===''){draft=null;selectedDetail=-1}
   else if(id.startsWith('s')){selectedDetail=-1;draft=structuredClone(suggestions[+id.slice(1)])}
   else{selectedDetail=+id;draft=structuredClone(wall().cfg.features[selectedDetail])}
   sketch='';trace=[];render()
  },'onchange')
  for(const k of ['Rectangle','Polygon','Line','Circle'])on(k,()=>{
   const kind=val('Kind')||'Door'
   selectedDetail=-1;draft=null;sketch=k;trace=[];render();$('Kind').value=k==='Line'?'Drawing':kind
  })
  on('Kind',()=>{if(draft){draft.kind=val('Kind');if(draft.kind==='Door'||draft.kind==='Passage')draft.y=0;render()}},'onchange')
  on('Confirm',()=>{
   if(!draft)return
   const w=wall(),a={...draft,kind:val('Kind'),label:val('Label').trim(),x:number('Left',0,w.L),y:number('BaseZ',0,w.r.H),w:number('W',.001,w.L),h:number('Tall',.001,w.r.H),depth:$('D')?number('D',.005,4):0,origin:draft.origin||'Manual'}
   if(a.shape==='Circle')a.h=a.w
   if(a.shape==='Line')a.kind='Drawing'
   if(a.kind==='Recess'&&a.depth>=effective(h,w))fail('A recess must be shallower than the wall.')
   if(a.x+a.w>w.L+.001)fail('The drawing extends past the right edge of the wall.')
   a.x=Math.min(a.x,Math.max(0,w.L-a.w))
   if(a.x<0||a.y+a.h>w.r.H+.001)fail('The drawing must fit within the wall.')
   if(a.kind!=='Drawing'&&details(h,w).some(f=>!(f.owner===w.id&&f.key===a.key)&&f.kind!=='Drawing'&&Math.min(f.x+f.w,a.x+a.w)-Math.max(f.x,a.x)>.003&&Math.min(f.y+f.h,a.y+a.h)-Math.max(f.y,a.y)>.003))fail('This overlaps an existing detail. Edit or remove that detail first.')
   const suggestion=a.suggestion;delete a.suggestion
   a.key=a.key||String(Date.now())
   change(()=>{if(selectedDetail<0)w.cfg.features.push(a);else w.cfg.features[selectedDetail]=a})
   if(suggestion)suggestions=suggestions.filter(f=>f.suggestion!==suggestion).map((f,i)=>({...f,suggestion:'s'+i}))
   draft=null;selectedDetail=-1;sketch='';trace=[];render();msg('Detail saved on wall '+w.code+'.')
  })
  on('Delete',()=>{change(()=>wall().cfg.features.splice(selectedDetail,1));draft=null;selectedDetail=-1;render()})
  on('Cuts',()=>{h.cutA=number('A',1,99)/100;h.cutB=number('B',1,99)/100;render()})
  on('Title',()=>{h.title=val('Title')},'oninput');on('Site',()=>{h.site=val('Site')},'oninput')
  for(const key of ['Pdf','Dxf','Dwg','Ifc','Skp'])on(key,()=>output(key))
  on('Load',()=>$('Read').click())
 }
 function detailForm(w){
  if(mode!=='photo')return btn('Photo','Open wall orthophoto')+info('Click a wall in plan to open its elevation. You can also select it from the list.')+stat(details(h,w).length+' confirmed details · '+fmt(w.L)+' × '+fmt(w.r.H)+' m')
  const own=w.cfg.features.map((a,j)=>[j,(j+1)+' · '+a.kind+' '+(a.label||fmt(a.w)+' m')])
  const offered=suggestions.map((a,j)=>['s'+j,'Check '+a.kind+' · '+fmt(a.w)+' m'])
  const kinds=['Door','Window','Passage','Opening','Recess','Projection','Drawing']
  let out=btn('Find','Detect wall details')+options('Feature','Saved details and suggestions',[['','Select or draw below'],...own,...offered],selectedDetail>=0?selectedDetail:draft?.suggestion??'')+
    options('Kind','Type',kinds.map(x=>[x,x]),draft?.kind||'Door')+
    row(btn('Rectangle','Rectangle',sketch==='Rectangle'),btn('Circle','Circle',sketch==='Circle'))+row(btn('Polygon','Polygon',sketch==='Polygon'),btn('Line','Line',sketch==='Line'))
  if(sketch)out+=row(sketch==='Polygon'?btn('Complete','Finish polygon'):'',btn('Abort','Cancel'))
  if(draft)out+=info(draft.proof||'Check the size in metres and confirm the drawing.')+row(input('Left','From left',num(draft.x)),input('BaseZ','Sill height',num(draft.y)))+
    row(input('W','Width',num(draft.w)),input('Tall','Height',num(draft.h)))+
    row(['Recess','Projection'].includes(draft.kind)?input('D','Relief depth',num(draft.depth||.07)):'',input('Label','Label',draft.label||'','text'))+
    '<button id="rbConfirm" class="rbAdd">Save detail</button>'+row(selectedDetail>=0?btn('Delete','Delete'):'',btn('Abort','Cancel'))
  const others=details(h,w).filter(a=>a.owner!==w.id)
  if(others.length)out+=info('Shared details are edited from wall '+others.map(a=>get(h,a.owner).code).join(', ')+'.')
  return out
 }
 function completeShape(){
  const w=wall(),b=bounds(trace),kind=sketch==='Line'?'Drawing':val('Kind')
  if(sketch==='Polygon'&&trace.length<3)fail('Select three or more corners.')
  const width=Math.max(.002,b.w),height=Math.max(.002,b.h)
  if(sketch!=='Line'&&Math.min(width,height)<.025)fail('Draw a larger shape.')
  const f={kind,shape:sketch,x:b.x,y:b.y,w:width,h:height,depth:.07}
  if(sketch==='Circle')f.h=f.w=Math.min(width,height)
  if(sketch==='Polygon'||sketch==='Line'){
   f.poly=trace.map(([x,y])=>[(x-b.x)/width,(y-b.y)/height])
   if(sketch==='Polygon'){
    const norm=area(f.poly)<0?f.poly.slice().reverse():f.poly
    if(Math.abs(area(norm))<.001)fail('Trace around the outline.')
    validate(norm.map(p=>p.map(x=>x*10)))
   }
  }
  if((kind==='Door'||kind==='Passage')&&sketch==='Rectangle'){f.h=b.Y;f.y=0}
  if(f.x+f.w>w.L)f.x=w.L-f.w
  if(f.y+f.h>w.r.H)f.y=w.r.H-f.h
  draft=f;selectedDetail=-1;sketch='';trace=[];render()
  msg('Review measurements and choose Save detail.')
 }
 async function suggest(){
  const w=wall(),data=sources[w.r.src].data
  await run('Checking depth and colour',async(live,update)=>{
   const r=await analyse(data,[wallLine(w)],w.r.z-w.r.dz,w.r.H,update,live)
   if(!live())return
   suggestions=r.walls[0].features.filter(f=>f.status!=='ignored').map((f,i)=>({...f,kind:['Object','Column','Beam','Steps'].includes(f.kind)?'Projection':f.kind,origin:'Suggested',suggestion:'s'+i}))
   draft=suggestions[0]||null;selectedDetail=-1;render();msg(suggestions.length?suggestions.length+' proposals. Check each and save only real details.':'No reliable detail found. Draw it on the elevation.')
  })
 }


 async function getPhotos(list,quality,live,progress){
  for(const [idx,source] of sources.entries()){
   if(!source.data.recording)continue
   // Batch walls from a common scan and height. The per-surface origin
   // is defined by the side facing the room, in the original scan frame.
   const entries=[],seen=new Set()
   for(const w of list.filter(w=>w.r.src===idx)){
    const k=imageKey(w)
    if(images.has(k)&&(!quality||images.get(k).hd)||seen.has(k))continue
    const sheet=surfaces([wallLine(w)],[],w.r.z-w.r.dz,w.r.H,{pos:[]})[0]
    entries.push({k,sheet});seen.add(k)
   }
   if(!entries.length)continue
   const result=await previews(source.data,entries.map(e=>e.sheet),E.aligned,.075,p=>progress((idx+p*(quality?.4:1))/sources.length,'Rectifying walls'),live,lite,list.length===1?tagFor(list[0].r):null)
   if(!live())return
   for(const [i,e] of result.entries()){
    const k=entries[i].k
    if(!images.has(k)&&e.visible>.002)images.set(k,{c:onCanvas(e.t),coverage:e.visible})
    if(quality&&e.ids.length){
     const sampler=videoSampler(source.data.video,lite)
     try{
      const improved=await refine(e,source.data,E.aligned,.002,.075,sampler,p=>progress(.4+p*.6,'Adding video detail'),live,lite)
      if(!live())return
      if(images.size>(lite?10:24))for(const [key,img] of images){if(img.hd&&key!==k){images.delete(key);break}}
      if(improved.visible>.002)images.set(k,{c:onCanvas(improved.t),coverage:improved.visible,hd:true})
     }finally{sampler.dispose()}
    }
   }
  }
 }
 function loadPhoto(){
  const w=wall(),key=imageKey(w)
  if(!sources[w.r.src].data.recording){msg('No camera frames in this source. Use the scaled elevation.');return}
  if(images.get(key)?.hd){msg('Use the photo to check the outline.');return}
  run('Preparing wall',async(live,update)=>{
   await getPhotos([w],true,live,update)
   if(!live())return
   const pic=images.get(key)
   msg(pic?Math.round(pic.coverage*100)+'% of this face is visible. Grey areas lack a matching view.':'No matching photo. Use the scaled elevation.')
   draw()
  })
 }
 function saveProject(){
  const files=sources.map(o=>({name:o.name,count:o.data.pos.length,created:o.data.meta.created}))
  download(JSON.stringify({format:'OrbitRooms1',files,house:h},null,2),'Orbit-rooms.json')
  msg('Project saved. Keep the original scans and processing settings to reopen.')
 }
 $('File').onchange=async e=>{const file=e.target.files[0];e.target.value='';await more(file)}
 $('Read').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
   if(file.size>5e6)fail('Select a room project JSON.')
   const a=JSON.parse(await file.text())
   if(a.format!=='OrbitRooms1'||a.files.length!==sources.length||a.files.some((f,i)=>f.name!==sources[i].name||f.count!==sources[i].data.pos.length||f.created!==sources[i].data.meta.created))fail('Open the same scans in order with the same cleanup settings first.')
   const p=a.house
   if(typeof p.title!=='string'||typeof p.site!=='string'||![p.cutA,p.cutB].every(v=>Number.isFinite(v)&&v>0&&v<1))fail('Invalid sheet settings.')
   if(!Array.isArray(p.rooms)||!p.rooms.length||p.rooms.length>100||!Array.isArray(p.links)||p.links.length>300||!Number.isInteger(p.next)||!(p.width>=.02&&p.width<=1.5))fail('Invalid project.')
   const ids=new Set()
   for(const r of p.rooms){
    if(!Number.isSafeInteger(r.id)||r.id<1||!Number.isInteger(r.src)||!sources[r.src]||ids.has(r.id)||r.id>=p.next||typeof r.name!=='string'||r.p.length>80||r.p.length!==r.walls.length||![r.rot,r.dz,...r.shift].every(Number.isFinite))fail('Invalid room data.')
    if(!Array.isArray(r.p)||r.p.some(v=>!Array.isArray(v)||v.length!==2||!v.every(x=>Number.isFinite(x)&&Math.abs(x)<100000)))fail('Invalid coordinates.')
    ids.add(r.id)
    for(const face of r.walls){
     if(!Number.isFinite(face.thick)||face.thick<0||face.thick>1.5||face.features.length>100)fail('Invalid wall.')
     for(const f of face.features){
      if(![f.x,f.y,f.w,f.h].every(Number.isFinite)||f.x<0||f.y<0||f.w<=0||f.h<=0||typeof f.kind!=='string'||(f.poly&&(!Array.isArray(f.poly)||f.poly.length>100||f.poly.some(q=>q.length!==2||q.some(n=>!Number.isFinite(n)||n<0||n>1)))))fail('Invalid detail.')
     }
    }
   }
   validateHouse(p);ranges(p)
   if(!confirm('Replace this layout with the saved room project?'))return
   if(!first().scan)first().scan=detect(first().data,E)
   h=p;undo=[];choose(h.rooms[0]);go(h.rooms.every(r=>r.placed)?2:1);msg('Project restored.')
  }catch(e){note(e)}
 }
 async function output(kind){
  await run('Preparing '+kind.toUpperCase(),async(live,update)=>{
   validateHouse(h);if(collisions(h).length)fail('Resolve overlapping rooms before exporting.')
   const house=structuredClone(h)
   let content
   if(kind==='Pdf'){
    await getPhotos(all(house),false,live,(p,t)=>update(p*.55,t))
    if(!live())return
    const pictures=new Map()
    for(const w of all(house)){
     const c=images.get(imageKey(w))?.c
     if(c)pictures.set(w.id,new Uint8Array(await (await png(c)).arrayBuffer()))
    }
    if(!live())return
    content=await report(house,library,pictures,p=>update(.56+.44*p,'Drawing wall elevations'))
   }else if(kind==='Dxf')content=dxf(house)
   else if(kind==='Dwg')content=dwg(house,await dwgLib())
   else if(kind==='Ifc')content=asIfc(model(house))
   else content=await asSkp(model(house))
   if(!live())return
   download(content,(house.title.replace(/[^a-z0-9 _-]/gi,'').trim()||'Orbit')+' - Rooms.'+kind.toLowerCase())
   msg(kind.toUpperCase()+' prepared. Check field dimensions before use.')
  })
 }
 // Read the native ARKit mesh independently from the corrected depth cloud.
 // PLY is optional, so a bad or oversize preview never blocks a room survey.
 function meshPreview(){
  const source=first(),entry=source.data.mesh
  if(!entry)return
  if(source.native){mode='mesh';render();return}
  return run('Opening measured surfaces',async(live,update)=>{
   if(entry.blob.size>(lite?18000000:90000000))fail('Large mesh. Save the surface PLY to view it separately. The room workflow is still available.')
   const buf=await entry.blob.arrayBuffer()
   if(!live())return
   if((~E.crc(new Uint8Array(buf))>>>0)!==entry.crc)fail('Damaged surface mesh. Transfer the original ZIP again.')
   const head=new TextDecoder().decode(buf.slice(0,512)).split('end_header\n')[0]+'end_header\n'
   const N=+head.match(/element vertex (\d+)\n/)?.[1],F=+head.match(/element face (\d+)\n/)?.[1]
   if(!head.startsWith('ply\nformat binary_little_endian 1.0\n')||!(N>2&&F>0)||head.length+12*N+13*F!==buf.byteLength)fail('Unexpected surface mesh layout.')
   let k=head.length
   const dv=new DataView(buf),pos=new Float32Array(3*N),ids=new Uint32Array(3*F)
   for(let i=0;i<pos.length;i++,k+=4){
    pos[i]=dv.getFloat32(k,true)
    if(!Number.isFinite(pos[i])||Math.abs(pos[i])>1e5)fail('Invalid mesh coordinate.')
   }
   update(.6);await wait()
   if(!live())return
   for(let i=0;i<ids.length;){
    if(dv.getUint8(k++)!==3)fail('Expected triangular faces.')
    for(let j=0;j<3;j++,i++,k+=4){
     ids[i]=dv.getUint32(k,true)
     if(ids[i]>=N)fail('Invalid face in measured mesh.')
    }
   }
   source.native={pos,ids};mode='mesh';render()
   msg(F.toLocaleString()+' measured triangles. Room fitting uses the filtered LiDAR points.')
  })
 }
 function clearRoot(){
  if(!root)return
  root.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
  scene.remove(root);root=null
 }
 function dispose(){
  clearRoot()
  if(three){controls.dispose();three.dispose();three.forceContextLoss();three.domElement.remove();three=null}
 }
 function render3(){
  if(!three){
   three=new T.WebGLRenderer({antialias:!lite,alpha:true});three.setPixelRatio(Math.min(1.6,devicePixelRatio))
   three.domElement.className='rbThree';stage.insertBefore(three.domElement,bar)
   scene=new T.Scene();cam=new T.PerspectiveCamera(45,1,.01,1e4);cam.up.set(0,0,1)
   controls=new OrbitControls(cam,three.domElement)
   controls.addEventListener('change',()=>three?.render(scene,cam))
   const sun=new T.DirectionalLight(0xffffff,2);sun.position.set(4,-3,7);scene.add(sun,new T.AmbientLight(0xffffff,1.6))
  }
  clearRoot();root=new T.Group();scene.add(root)
  function addFaces(data,color,opacity=1,border=false){
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.Float32BufferAttribute(data.flat(2),3));g.computeVertexNormals()
   const mat=new T.MeshStandardMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1,side:T.DoubleSide,flatShading:true})
   root.add(new T.Mesh(g,mat))
   if(border)root.add(new T.LineSegments(new T.EdgesGeometry(g),new T.LineBasicMaterial({color})))
  }
  if(mode==='mesh'){
   const g=new T.BufferGeometry(),{pos,ids}=first().native
   g.setAttribute('position',new T.BufferAttribute(pos,3))
   g.setIndex(new T.BufferAttribute(ids,1))
   g.computeVertexNormals()
   root.add(new T.Mesh(g,new T.MeshStandardMaterial({color:'#83c9ba',side:T.DoubleSide,roughness:.91})))
  }else if(mode==='points'){
   const d=first().data,g=new T.BufferGeometry()
   g.setAttribute('position',new T.BufferAttribute(d.pos,3));g.setAttribute('color',new T.BufferAttribute(d.rgb,3,true))
   root.add(new T.Points(g,new T.PointsMaterial({vertexColors:true,size:Math.max(.025,(d.cell||.03)*1.6)})))
  }else if(mode==='solid'){
   for(const item of model(h).items){
    if(item.type==='Ceiling')continue
    addFaces(item.faces,new T.Color('rgb('+item.rgb.join(',')+')'),1,true)
   }
  }else{
   const rooms=mode==='shell'?[curr()]:h.rooms
   for(const r of rooms){
    const col=ink[(r.id-1)%ink.length],lo=r.z,hi=r.z+r.H
    const faces=T.ShapeUtils.triangulateShape(r.p.map(a=>new T.Vector2(...a)),[])
    for(const z of [lo,hi])addFaces(faces.map(ids=>ids.map(i=>[...r.p[i],z])),col,z===lo?.66:.09,true)
    for(const w of walls(r)){
     const a=[...w.a,lo],b=[...w.b,lo],c=[...w.b,hi],d=[...w.a,hi]
     addFaces([[a,b,c],[a,c,d]],w.cfg.lock?'#c892fd':col,.29,true)
    }
   }
  }
  const W=stage.clientWidth,H=stage.clientHeight;three.setSize(W,H,false);three.domElement.hidden=false
  const sphere=new T.Box3().setFromObject(root).getBoundingSphere(new T.Sphere())
  cam.aspect=W/H;cam.updateProjectionMatrix();controls.target.copy(sphere.center)
  cam.position.copy(sphere.center).add(new T.Vector3(.6,-1,.86).normalize().multiplyScalar(Math.max(.2,sphere.radius)*3/Math.min(cam.aspect,1)))
  controls.update();three.render(scene,cam)
 }
 function draw(){
  if(!builderOn||stage.clientWidth<40||stage.clientHeight<40)return
  const is3=['mesh','points','shell','assembly','solid'].includes(mode)
  canvas.hidden=is3;if(three)three.domElement.hidden=!is3
  const tip=t=>$('Tip').textContent=t
  map=null
  if(is3){
   render3()
   tip(mode==='mesh'?'LiDAR surface · No inferred solids · Rotate or zoom':mode==='points'?'Rotate and zoom to inspect the recorded points':mode==='solid'?'Roof hidden to inspect openings · Rotate or zoom':mode==='shell'?curr().name+' · '+fmt(area(curr().p))+' m² · '+fmt(curr().H)+' m high · Rotate to inspect':'Surface shells · Each room keeps its own ceiling level')
   return
  }
  const W=stage.clientWidth,H=stage.clientHeight,dpr=Math.min(devicePixelRatio,2)
  canvas.width=W*dpr;canvas.height=H*dpr
  if(['sheet','cutA','cutB'].includes(mode)){
   paperPreview(canvas,mode==='sheet'?planDrawing(h):section(h,mode==='cutA'?0:1))
   tip('Drawing preview · PDF includes sections, schedules and elevations');return
  }
  ctx.scale(dpr,dpr)
  if(mode==='orthos')return paintSheet(W,H)
  const pad=bar.offsetHeight+23,usable=H-pad-47
  const coord=(b,margin=16)=>{
   const k=Math.max(.01,Math.min((W-2*margin)/Math.max(.01,b.w),usable/Math.max(.01,b.h)))
   const px=p=>[W/2+(p[0]-b.c[0])*k,pad+usable/2-(p[1]-b.c[1])*k]
   map={k,px,to:(x,y)=>[b.c[0]+(x-W/2)/k,b.c[1]-(y-pad-usable/2)/k]};return px
  }
  const line=(points,color,width=1,fill='')=>{
   if(!points.length)return
   ctx.beginPath();for(const q of points)ctx.lineTo(...map.px(q))
   if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
   ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
  }
  const tag=(p,t,c='#e2f8f1')=>{
   const [cx,y]=map.px(p);ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle'
   const w=Math.min(W*.43,ctx.measureText(t).width+14),x=clamp(cx,w/2+2,W-w/2-2)
   ctx.fillStyle='#09191dec';ctx.fillRect(x-w/2,y-10,w,20);ctx.fillStyle=c;ctx.fillText(t,x,y,w-5)
  }
  if(mode==='photo'){
   const w=wall(),b=bounds([[0,0],[w.L,w.r.H]]),px=coord(b),k=map.k
   const pic=images.get(imageKey(w)),[x,y]=px([0,w.r.H])
   ctx.fillStyle='#2b434b';ctx.fillRect(x,y,k*w.L,k*w.r.H)
   if(pic)ctx.drawImage(pic.c,x,y,k*w.L,k*w.r.H)
   ctx.strokeStyle='#84edc8';ctx.strokeRect(x,y,k*w.L,k*w.r.H)
   for(const [i,f] of [...details(h,w),...suggestions,...(draft?[draft]:[])].entries()){
    const color=f===draft?'#ffe573':f.suggestion&&!f.key?'#ffa75c':'#7cf5da'
    line(outline(f),color,2,f.shape==='Line'?'':color+'22')
    if(f.key&&f!==draft)tag([f.x+f.w/2,f.y+f.h/2],String(i+1),color)
   }
   line(trace,'#ffe573',2)
   for(const q of trace){ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(...px(q),3,0,7);ctx.fill()}
   tip(sketch?sketch==='Polygon'?'Tap each corner, then Finish polygon':'Tap two corners or drag across the wall':'Wall '+w.code+' · '+fmt(w.L)+' × '+fmt(w.r.H)+' m · Choose a drawing tool or tap a saved item')
   return
  }
  const isolated=step<=1,showPoints=step<=3
  const viewRooms=isolated?[]:h.rooms
  const source=src(),outlineP=source.scan?.candidates[candidate]?.p
  const allPts=isolated?(source.scan?.lines||[]).flatMap(l=>[l.slice(0,2),l.slice(2)]):h.rooms.flatMap(r=>r.p)
  if(!allPts.length||isolated&&sketch==='room'){
   const b=E.bounds(source.data.pos).b;allPts.push([b[0],b[1]],[b[3],b[4]])
  }
  if(isolated&&outlineP)allPts.push(...outlineP)
  const box=bounds(allPts),pt=coord(box,24)
  if(showPoints){
   const drawPoints=(d,low,r)=>{
    const pts=d.pos,stride=3*Math.max(1,Math.floor(pts.length/620000)),b=r?bounds(r.p):null
    ctx.fillStyle='#b6d8db75'
    const a=r?.rot||0,c=Math.cos(a),s=Math.sin(a)
    for(let i=0;i<pts.length;i+=stride){
     if(pts[i+2]-low<.54||pts[i+2]-low>1.88)continue
     const x=c*pts[i]-s*pts[i+1]+(r?.shift[0]||0),y=s*pts[i]+c*pts[i+1]+(r?.shift[1]||0)
     if(b&&(x<b.x-.14||x>b.X+.14||y<b.y-.14||y>b.Y+.14))continue
     const [u,v]=pt([x,y]);ctx.fillRect(u,v,1.35,1.35)
    }
   }
   if(isolated)drawPoints(source.data,source.scan?.lo??E.bounds(source.data.pos).floor)
   else for(const r of h.rooms)drawPoints(sources[r.src].data,r.z-r.dz,r)
  }
  if(isolated&&source.scan){
   for(const l of source.scan.lines)line([l.slice(0,2),l.slice(2)],'#93b5ce',1)
   for(const [i,a] of source.scan.candidates.entries()){
    if(h.rooms.some(r=>r.src===focus&&r.candidate===i))line(a.p,'#72d9ae',1,'#7df8d714')
    else {line(a.p,i===candidate?'#ffc975':'#619493',i===candidate?3:1,i===candidate?'#ffb85b33':'#87a0bd14');tag(centre(a.p),'Outline '+(i+1))}
   }
  }
  for(const r of viewRooms){
   const color=ink[(r.id-1)%ink.length]
   line(r.p,color,1,color+'21')
   for(const w of walls(r)){
    const chosen=w.id===wall().id
    const link=step===2&&w.id===reference
    const c=chosen?'#ffcc6d':w.cfg.lock?'#cf95fa':link?'#ff988b':color
    line([w.a,w.b],c,chosen||link?5:2)
    if(r.id===selected&&w.L*map.k>45){
     const label=step===2||step===3?fmt(w.L)+' m':w.code
     tag(w.m,label+(w.cfg.lock?' fixed':''),c)
    }
    for(const f of details(h,w))if(isHole(f))line([at(w,f.x),at(w,f.x+f.w)],'#fff',5)
   }
   tag(centre(r.p),r.name+' · '+fmt(area(r.p))+' m²',color)
  }
  if(sketch==='room'){line(trace,'#ffda84',3);trace.forEach((p,i)=>tag(p,String(i+1)))}
  tip(step===0?'Top view · Wall-height points':step===1?sketch==='room'?'Tap room corners in order, then Close outline':'Gold outline is the next room · Tap an outline to choose it':step===4?'Tap a wall to open its photo':step===2?'Gold moves to the coral reference · Points show the scan':'Gold is selected · Purple walls are fixed · Lengths in metres')
 }


 canvas.onpointerdown=e=>{if(busy||!map)return;canvas.setPointerCapture(e.pointerId);pointer=[e.offsetX,e.offsetY]}
 canvas.onpointermove=e=>{
  if(!pointer||!map||busy||mode!=='photo'||!sketch||sketch==='Polygon')return
  const [x,y]=pointer,a=e.offsetX-x,b=e.offsetY-y
  if(Math.hypot(a,b)<6)return
  draw()
  ctx.beginPath();ctx.strokeStyle='#ffe573';ctx.lineWidth=2;ctx.setLineDash([6,4])
  if(sketch==='Rectangle')ctx.rect(x,y,a,b)
  else if(sketch==='Circle'){const r=Math.min(Math.abs(a),Math.abs(b))/2;ctx.arc(Math.min(x,e.offsetX)+r,Math.max(y,e.offsetY)-r,r,0,Math.PI*2)}
  else{ctx.moveTo(x,y);ctx.lineTo(e.offsetX,e.offsetY)}
  ctx.stroke();ctx.setLineDash([])
 }
 canvas.onpointercancel=()=>{pointer=null;draw()}
 canvas.onpointerup=e=>{
  if(!pointer||busy||!map)return
  const prev=pointer;pointer=null
  const q=map.to(e.offsetX,e.offsetY)
  try{
   if(mode==='photo'){
    const w=wall(),clipped=p=>[clamp(p[0],0,w.L),clamp(p[1],0,w.r.H)]
    if(sketch){
     if(sketch!=='Polygon'&&dist(prev,[e.offsetX,e.offsetY])>6)trace=[clipped(map.to(...prev))]
     if(trace.length<80)trace.push(clipped(q))
     if(sketch!=='Polygon'&&trace.length===2)completeShape()
     else draw()
    }else{
     const idx=w.cfg.features.findIndex(f=>q[0]>=f.x&&q[0]<=f.x+f.w&&q[1]>=f.y&&q[1]<=f.y+f.h)
     if(idx>=0){draft=structuredClone(w.cfg.features[idx]);selectedDetail=idx;render()}
    }
   }else if(step===1){
    if(sketch==='room'){if(trace.length<80)trace.push(q);draw()}
    else{
     const j=src().scan.candidates.findIndex(a=>inside(a.p,q))
     if(j>=0){candidate=j;render()}
    }
   }else if(step>=2&&step<=4){
    const a=all(h).sort((a,b)=>closest(a,q)-closest(b,q)||Number(b.r===curr())-Number(a.r===curr()))[0]
    if(a&&closest(a,q)*map.k<21){
     choose(a.r,a.i)
     if(step===4)pickMode('photo')
     else render()
    }else{const r=h.rooms.find(a=>inside(a.p,q));if(r){choose(r);render()}}
   }
  }catch(e){trace=[];note(e)}
 }
 new ResizeObserver(()=>{if(builderOn)try{draw()}catch(e){note(e)}}).observe(stage)
 return {start,reset,show,available:()=>!!h}
}
