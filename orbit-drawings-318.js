import {all,get,walls,details,effective,at,area,mid,centre,bounds,ranges,isHole,along,inside,clamp,plus,dist} from './orbit-rooms-318.js'
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
const fmt=v=>Math.abs(v)<.005?'0.00':v.toFixed(2)
export function outline(f){
 if(f.shape==='Polygon'||f.shape==='Line')return f.poly.map(([x,y])=>[f.x+x*f.w,f.y+y*f.h])
 if(f.shape==='Circle')return Array.from({length:48},(_,i)=>[f.x+f.w*(1+Math.cos(i*Math.PI/24))/2,f.y+f.h*(1+Math.sin(i*Math.PI/24))/2])
 return rect(f.x,f.y,f.w,f.h)
}
function drawing(){
 const parts=[]
 const line=(layer,p,closed=false,width=1)=>parts.push({layer,p,closed,width})
 const label=(layer,x,y,text,h=.11)=>parts.push({layer,at:[x,y],text,h})
 return {line,label,parts}
}
const levels=h=>bounds(h.rooms.flatMap(r=>r.p))
export function sectionAt(h,axis){
 const b=levels(h)
 return axis===0?b.y+b.h*h.cutA:b.x+b.w*h.cutB
}
function gaps(pairs,L){
 let left=0,out=[]
 for(const [x,y] of pairs.sort((a,b)=>a[0]-b[0])){
  if(x>left+.001)out.push([left,Math.min(L,x)])
  left=Math.max(left,y)
 }
 if(L-left>.001)out.push([left,L])
 return out
}
function intersections(p,axis,v){
 const list=[]
 for(let i=0;i<p.length;i++){
  const a=p[i],b=p[(i+1)%p.length],j=1-axis
  if((a[j]>v)!==(b[j]>v))list.push(a[axis]+(v-a[j])*(b[axis]-a[axis])/(b[j]-a[j]))
 }
 const out=[]
 list.sort((a,b)=>a-b)
 for(let i=1;i<list.length;i+=2)out.push([list[i-1],list[i]])
 return out
}
function dimension(d,x,y,u,v,size=.09){
 const vertical=x===u,l=Math.hypot(u-x,v-y)
 if(l<.01)return
 d.line('DIMS',[[x,y],[u,v]],false,.52)
 for(const [a,b] of [[x,y],[u,v]])d.line('DIMS',[[a-size*.42,b-size*.42],[a+size*.42,b+size*.42]],false,.7)
 d.label('DIMS',(x+u)/2+(vertical?-size*1.45:0),(y+v)/2+(vertical?0:size*.88),fmt(l),Math.min(size,l/3))
}
export function planDrawing(h){
 const d=drawing(),b=levels(h),size=clamp(Math.max(b.w,b.h)/48,.085,.35)
 for(const w of ranges(h)){
  const a=w.width/2,holes=w.features.filter(f=>isHole(f)&&f.y<1.45&&f.y+f.h>.28)
  for(const [x,y] of gaps(holes.map(f=>[f.x,f.x+f.w]),w.L)){
   d.line('WALLS',[at(w,x,-a),at(w,y,-a),at(w,y,a),at(w,x,a)],true,1.2)
  }
  for(const f of holes){
   if(f.kind==='Window'||f.y>.2){
    for(const v of [-.65,0,.65])d.line('WINDOWS',[at(w,f.x,a*v),at(w,f.x+f.w,a*v)])
   }else if(f.kind==='Door'){
    const reverse=f.x<a+.03&&w.L-f.x-f.w>f.x
    const hinge=reverse?f.x+f.w:f.x,direction=reverse?-1:1
    d.line('DOORS',[at(w,hinge),at(w,hinge,f.w)])
    d.line('DOORS',Array.from({length:23},(_,i)=>at(w,hinge+direction*f.w*Math.cos(i*Math.PI/44),f.w*Math.sin(i*Math.PI/44))),false,.6)
   }
  }
 }
 for(const r of h.rooms){
  const [x,y]=centre(r.p)
  d.label('ROOMS',x,y+size*.5,r.name,size*1.1)
  d.label('DIMS',x,y-size*.95,fmt(area(r.p))+' m²',size*.9)
  for(const w of walls(r)){
   if(w.L<size*5)continue
   for(const t of [.5,.3,.7,.18,.82]){
    const p=at(w,w.L*t,Math.max(size*2.55,effective(h,w)/2+size*1.9))
    const full=w.code+' / '+fmt(w.L),ok=w.L>size*8
    const label=ok?full:w.code
    if(!inside(r.p,p)||d.parts.some(a=>a.at&&Math.abs(a.at[1]-p[1])<1.35*size&&Math.abs(a.at[0]-p[0])<(a.text.length+label.length)*size*.245))continue
    d.label('DIMS',...p,label,size*.77);break
   }
  }
 }
 dimension(d,b.x,b.y-size*3,b.X,b.y-size*3,size)
 dimension(d,b.x-3*size,b.y,b.x-3*size,b.Y,size)
 const A=sectionAt(h,0),B=sectionAt(h,1)
 // Leave a break at each label, also in CAD exports without a text mask.
 for(const [axis,v,lo,hi] of [[0,A,b.x-size*1.5,b.X+size*1.5],[1,B,b.y-size*1.5,b.Y+size*1.5]]){
  const skip=[]
  for(const a of d.parts.filter(a=>a.at)){
   const pad=[Math.max(1.6,a.text.length*.33+.45)*a.h,a.h*.94]
   if(Math.abs(a.at[1-axis]-v)<pad[1-axis])skip.push([a.at[axis]-pad[axis]-lo,a.at[axis]+pad[axis]-lo])
  }
  for(const [a,c] of gaps(skip,hi-lo))if(c-a>.001)d.line('CUT',axis?[[v,lo+a],[v,lo+c]]:[[lo+a,v],[lo+c,v]],false,.5)
 }
 d.label('CUT',b.X+2.4*size,A,'A',size)
 d.label('CUT',B,b.Y+2.4*size,'B',size)
 return d.parts
}
export function section(h,axis){
 const v=sectionAt(h,axis),d=drawing(),span=levels(h),size=clamp((axis?span.h:span.w)/52,.08,.32)
 for(const r of h.rooms){
  for(const [x,y] of intersections(r.p,axis,v)){
   const top=r.z+r.H
   d.line('FLOOR',rect(x,r.z-.07,y-x,.07),true)
   d.line('CEILING',rect(x,top,y-x,.06),true)
   if(y-x>size*5){
    d.label('ROOMS',(x+y)/2,r.z+.32*r.H,r.name,size)
    d.label('DIMS',(x+y)/2,r.z+.32*r.H-size*1.6,'FL '+fmt(r.z),size*.82)
    dimension(d,x+.83*(y-x),r.z,x+.83*(y-x),top,size)
    dimension(d,x,r.z-size*2.9,y,r.z-size*2.9,size)
   }
  }
 }
 for(const w of ranges(h)){
  const ax=1-axis,a=w.a[ax],b=w.b[ax]
  if((a>v)===(b>v))continue
  const ratio=(v-a)/(b-a),pt=at(w,w.L*ratio),q=pt[axis],th=w.width/Math.max(.05,Math.abs(w.u[ax]))
  const holes=w.features.filter(isHole).flatMap(f=>intersections(outline(f),1,w.L*ratio))
  for(const [x,y] of gaps(holes,w.H)){
   d.line('WALLS',rect(q-th/2,w.z+x,th,y-x),true,1.2)
   for(let z=x;z<y-th;z+=Math.max(.1,size*1.6))d.line('HATCH',[[q-th/2,w.z+z],[q+th/2,w.z+z+th]],false,.35)
  }
 }
 return d.parts
}
export function elevation(h,w){
 const d=drawing(),size=clamp(w.L/40,.075,.32)
 d.line('WALLS',rect(0,0,w.L,w.r.H),true,1.1)
 for(const [i,f] of details(h,w).entries()){
  const layer=f.kind==='Door'?'DOORS':f.kind==='Window'?'WINDOWS':'DETAILS'
  d.line(layer,outline(f),f.shape!=='Line',1.1)
  if(f.kind==='Window')d.line(layer,[[f.x,f.y+f.h/2],[f.x+f.w,f.y+f.h/2]],false,.65)
  d.label(layer,f.x+f.w/2,f.y+f.h*.65,String(i+1),size)
 }
 dimension(d,0,-size*2.3,w.L,-size*2.3,size)
 dimension(d,-size*1.4,0,-size*1.4,w.r.H,size)
 return d.parts
}
function drawings(h){
 const b=levels(h),out=planDrawing(h)
 function place(parts,X,Y){
  for(const e of parts)out.push(e.p?{...e,p:e.p.map(p=>plus(p,[X,Y]))}:{...e,at:plus(e.at,[X,Y])})
 }
 const hi=Math.max(...h.rooms.map(r=>r.z+r.H)),lo=Math.min(...h.rooms.map(r=>r.z))
 let floor=b.y-hi-3
 for(const [i,name] of ['A-A','B-B'].entries()){
  const dx=i?b.x-b.y:0
  place(section(h,i),dx,floor)
  out.push({at:[b.x+1,floor+hi+1],layer:'LABELS',h:.17,text:'SECTION '+name})
  floor-=hi-lo+3
 }
 let x=b.x
 for(const w of all(h)){
  if(x>b.X+5){x=b.x;floor-=hi-lo+2.4}
  place(elevation(h,w),x,floor+lo)
  out.push({at:[x+w.L/2,floor+lo+w.r.H+.42],layer:'LABELS',h:.13,text:w.r.name+' / '+w.code})
  x+=w.L+1.3
 }
 return out
}
const aci={WALLS:7,DOORS:2,WINDOWS:4,DIMS:3,ROOMS:5,FLOOR:8,CEILING:8,CUT:1,HATCH:9,DETAILS:6,LABELS:7}
const ascii=t=>String(t).replaceAll('²','2').replace(/[^\x20-\x7e]/g,'?')
export function dxf(h){
 const lines=['0','SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,6,0,'ENDSEC',0,'SECTION',2,'TABLES',0,'TABLE',2,'LAYER',70,Object.keys(aci).length]
 for(const [k,c] of Object.entries(aci))lines.push(0,'LAYER',2,k,70,0,62,c,6,'CONTINUOUS')
 lines.push(0,'ENDTAB',0,'ENDSEC',0,'SECTION',2,'ENTITIES')
 for(const {layer,p,closed,at:a,text,h:size} of drawings(h)){
  if(p)for(let i=0;i<p.length-(closed?0:1);i++){
   const u=p[i],v=p[(i+1)%p.length]
   lines.push(0,'LINE',8,layer,10,u[0],20,u[1],30,0,11,v[0],21,v[1],31,0)
  }else lines.push(0,'TEXT',8,layer,10,a[0]-size*text.length*.27,20,a[1]-size*.4,30,0,40,size,1,ascii(text))
 }
 return lines.concat(0,'ENDSEC',0,'EOF','').join('\r\n')
}
export function dwg(h,lib){
 const m=lib.emptyDrawing();m.header.insUnits=6
 for(const [name,index] of Object.entries(aci))m.layers.push({name,color:{kind:'aci',index},on:true,frozen:false,locked:false,linetype:'Continuous'})
 for(const {layer,p,closed,at:a,text,h:size} of drawings(h)){
  const base={layer,color:{kind:'byLayer'}}
  if(p)m.entities.push({...base,type:'polyline',vertices:p.map(([x,y])=>({x,y})),elevation:0,closed})
  else m.entities.push({...base,type:'text',text:ascii(text),position:{x:a[0]-size*text.length*.27,y:a[1]-size*.4,z:0},height:size,rotation:0})
 }
 const result=lib.writeDwg2018(m)
 if(!result.data?.length||result.skipped?.length)throw Error('The DWG writer could not save all entities. Export DXF.')
 return result.data
}


const colors={WALLS:'#173549',DIMS:'#456274',ROOMS:'#123147',DOORS:'#a05622',WINDOWS:'#097766',FLOOR:'#2b4858',CEILING:'#2b4858',CUT:'#b76339',DETAILS:'#693e85',HATCH:'#688491'}
const safe=t=>String(t).replace(/[^\x20-\x7e\u00a0-\u00ff\u2013\u2014]/g,'-')
export function fitParts(parts,x,y,w,h){
 const b=bounds(parts.flatMap(a=>a.p||[a.at]))
 const sc=Math.min(w/Math.max(.01,b.w),h/Math.max(.01,b.h))
 const pt=p=>[x+w/2+(p[0]-b.c[0])*sc,y+h/2-(p[1]-b.c[1])*sc]
 return {sc,pt}
}
export function paperPreview(canvas,parts){
 const c=canvas.getContext('2d'),W=canvas.width,H=canvas.height
 c.fillStyle='#f5f5ee';c.fillRect(0,0,W,H)
 const {sc,pt}=fitParts(parts,62,40,W-124,H-80)
 c.textAlign='center';c.textBaseline='middle'
 for(const a of parts){
  c.fillStyle=c.strokeStyle=colors[a.layer]||'#29485f'
  if(a.p){
   c.beginPath();for(const p of a.p)c.lineTo(...pt(p));if(a.closed)c.closePath()
   c.lineWidth=a.width*1.7;c.setLineDash(a.layer==='CUT'?[8,7]:[]);c.stroke()
  }else{c.font='bold '+clamp(sc*a.h,10,24)+'px system-ui';c.fillText(a.text,...pt(a.at),160)}
 }
}
export async function report(h,library,photos,progress){
 await library('pdf-lib@1.17.1/dist/pdf-lib.min.js')
 const {PDFDocument,StandardFonts,rgb}=window.PDFLib
 const pdf=await PDFDocument.create(),W=1191,H=842
 const regular=await pdf.embedFont(StandardFonts.Helvetica),strong=await pdf.embedFont(StandardFonts.HelveticaBold)
 const title=safe(h.title||'Room survey')
 pdf.setTitle(title+' | Room survey');pdf.setCreator('Orbit Survey Viewer 3.18')
 const logo=document.querySelector('.brandMark img')
 const icon=logo?.src.startsWith('data:image/png')?await pdf.embedPng(logo.src):null
 const ink='#143247',mint='#087162',mute='#4b6574',rule='#c6d6d6',warm='#a84c21'
 const color=hex=>rgb(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255))
 let pg
 function text(x,y,value,size=10,fill=ink,bold=false,max=900,align='left'){
  const font=bold?strong:regular,s=safe(value)
  if(!s)return
  size=Math.min(size,max/Math.max(.01,font.widthOfTextAtSize(s,1)))
  const width=font.widthOfTextAtSize(s,size)
  pg.drawText(s,{x:x-(align==='center'?width/2:align==='right'?width:0),y:H-y-size*.32,font,size,color:color(fill)})
 }
 function line(x,y,u,v,fill=rule,weight=.65,dash=false){
  pg.drawLine({start:{x,y:H-y},end:{x:u,y:H-v},thickness:weight,color:color(fill),...(dash?{dashArray:[5,5]}:{})})
 }
 function box(x,y,w,h,fill){
  pg.drawRectangle({x,y:H-y-h,width:w,height:h,color:color(fill)})
 }
 function page(name,sub){
  pg=pdf.addPage([W,H])
  box(0,0,W,7,mint)
  if(icon)pg.drawImage(icon,{x:37,y:H-62,width:50,height:44})
  text(icon?95:42,33,'ORBIT    /    ROOM SURVEY',10,mint,true)
  text(icon?95:42,58,title,21,ink,true,485)
  text(W-42,34,name,18,ink,true,515,'right')
  text(W-42,58,sub,10,mute,false,525,'right')
  line(42,81,W-42,81,ink,1.4)
 }
 function vector(parts,x,y,w,h){
  if(!parts.length){text(x+w/2,y+h/2,'No rooms intersect this cut.',12,mute,false,w,'center');return}
  const {sc,pt}=fitParts(parts,x+27,y+16,w-54,h-32)
  for(const a of parts.slice().sort((a,b)=>Number(!!a.at)-Number(!!b.at))){
   const col=colors[a.layer]||ink
   if(a.p){
    for(let i=1;i<a.p.length+(a.closed?1:0);i++)line(...pt(a.p[i-1]),...pt(a.p[i%a.p.length]),col,a.width,a.layer==='CUT')
   }else{
    const p=pt(a.at),size=clamp(sc*a.h,7,15)
    if(a.layer==='DIMS'||a.layer==='ROOMS'){
     const width=Math.min(122,strong.widthOfTextAtSize(safe(a.text),size))+4
     box(p[0]-width/2,p[1]-size*.53,width,size*1.06,'#ffffff')
    }
    text(...p,a.text,size,col,a.layer!=='DIMS',125,'center')
   }
  }
  const L=[.1,.2,.5,1,2,5,10,20].filter(n=>n*sc<Math.min(110,w/3)).at(-1)
  if(L){line(x+2,y+h+5,x+2+L*sc,y+h+5,ink,2);text(x+9+L*sc,y+h+5,L+' m',8,mute)}
 }
 function table(x,y,widths,head,rows,dy=27){
  const w=widths.reduce((s,x)=>s+x,0)
  box(x,y,w,dy,ink)
  for(const [i,fields] of [head,...rows].entries()){
   let u=x
   if(i&&i%2)box(x,y+i*dy,w,dy,'#eef5f4')
   for(const [j,value] of fields.entries()){
    text(u+8,y+dy*(i+.5),value,i?10:9,i?ink:'#ffffff',!i||!j,widths[j]-14)
    u+=widths[j]
   }
  }
  line(x,y+dy*(rows.length+1),x+w,y+dy*(rows.length+1))
 }
 const rooms=h.rooms,wallList=all(h),sum=rooms.reduce((s,r)=>s+area(r.p),0),volume=rooms.reduce((s,r)=>s+area(r.p)*r.H,0)
 page('Floor plan','Local coordinates   /   Wall centrelines   /   Dimensions in metres')
 vector(planDrawing(h),52,118,792,601)
 line(869,110,869,746)
 text(892,129,'BUILDING SUMMARY',10,mint,true)
 text(892,171,fmt(sum)+' m²',30,ink,true)
 text(892,205,rooms.length+(rooms.length===1?' room    /    ':' rooms    /    ')+fmt(volume)+' m³',12,mute,true,245)
 text(892,236,h.links.length+(h.links.length===1?' linked wall pair':' linked wall pairs'),10,mute)
 text(892,258,'Default thickness   '+Math.round(1000*h.width)+' mm',10,mute)
 line(892,280,1147,280)
 text(892,305,'ROOM INDEX',10,mint,true)
 for(const [i,r] of rooms.slice(0,12).entries()){
  text(892,332+23*i,r.id+'   '+r.name,10,ink,true,153)
  text(1146,332+23*i,fmt(area(r.p))+' m²',10,ink,false,84,'right')
 }
 if(rooms.length>12)text(892,611,'See room schedule for remaining rooms.',9,mute)
 line(892,628,1147,628)
 for(const [i,[color_,legend]] of [[ink,'Wall'],[warm,'Door swing'],[mint,'Window'],[colors.CUT,'Section line A / B']].entries()){
  line(893,653+i*23,921,653+i*23,color_,1.5,i===3);text(931,653+i*23,legend,10,mute)
 }
 text(47,766,'Area and volume use wall centrelines. Tags show wall ID / length. Door swings are illustrative. Verify all dimensions and inferred closures on site.',10,warm)
 page('Building sections','A-A looks along local Y. B-B looks along local X. Cut positions are shown on the plan.')
 for(const a of [0,1]){
  const y=115+340*a
  text(45,y,a?'B-B   /   X = '+fmt(sectionAt(h,a))+' m':'A-A   /   Y = '+fmt(sectionAt(h,a))+' m',13,mint,true)
  vector(section(h,a),64,y+16,1060,267)
  if(!a)line(45,421,1146,421)
 }
 text(45,768,'FL indicates the local floor level. Hatching shows cut walls. Slabs are schematic. Openings appear where the section passes through them.',10,mute)
 let top=900
 function paginate(name,subtitle,widths,head,rows){
  let i=0
  while(i<rows.length){
   if(top+61+28*Math.min(4,rows.length-i)>760){
    page('Survey schedules','Local elevations and dimensions in metres. Check inferred heights and joins before use.')
    top=107
   }
   const n=Math.min(Math.floor((760-top-56)/28),rows.length-i)
   text(43,top+3,name,14,mint,true,350)
   text(1147,top+4,subtitle,10,mute,false,705,'right')
   table(43,top+25,widths,head,rows.slice(i,i+n),28)
   top+=28*n+83;i+=n
  }
 }
 paginate('Room schedule','Floor and ceiling elevations are local. A fallback height needs field confirmation.',
  [49,164,88,90,82,90,91,133,318],['ID','Room','Floor m','Top m','Clear m','Area m²','Volume m³','Height source','Layout source'],
  rooms.map(r=>[r.id,r.name,fmt(r.z),fmt(r.z+r.H),fmt(r.H),fmt(area(r.p)),fmt(area(r.p)*r.H),r.edited?'Manual':r.f&&r.c?'LiDAR peaks':'Fallback',r.method]))
 paginate('Wall schedule','A shared wall is listed from each room. The physical model counts the shared part once.',
  [65,175,92,90,112,124,112,105,230],['Wall','Room','Length m','Height m','Thickness mm','Gross face m²','Openings','Fixed','Linked wall'],
  wallList.map(w=>[w.code,w.r.name,fmt(w.L),fmt(w.r.H),Math.round(effective(h,w)*1000),fmt(w.L*w.r.H),details(h,w).filter(isHole).length,w.cfg.lock?'Yes':'No',h.links.filter(x=>x.includes(w.id)).flatMap(x=>x.filter(id=>id!==w.id)).map(x=>get(h,x).code).join(', ')||'-']))
 const items=wallList.flatMap(w=>details(h,w).map((f,i)=>[w.code+' / '+(i+1),f.kind+(f.label?' - '+f.label:''),f.shape,fmt(f.x),fmt(f.y),fmt(f.w),fmt(f.h),isHole(f)?fmt(effective(h,w)):f.kind!=='Drawing'&&f.depth?fmt(f.depth):'-',f.origin||'Manual']))
 if(items.length)paginate('Opening and detail schedule','Offsets use the elevation left edge and floor. Opening depth follows wall thickness.',
  [91,244,104,100,103,104,105,102,102],['Wall / item','Type','Shape','Left m','Sill m','Width m','Height m','Depth m','Source'],items)
 if(top<630){
  box(43,top,1105,113,'#eef5f4')
  text(58,top+20,'How to check this survey',12,mint,true)
  text(58,top+44,'1    Check a measured wall length and floor-to-ceiling height in each room. The origin and floor levels are local to this scan.',11)
  text(58,top+67,'2    Check wall thickness on site. The selected thickness extends equally to either side of the wall line. Area is measured to that line.',11)
  text(58,top+90,'3    Only saved details are drawn. Confirm the size, sill and position of each opening. Door swings are illustrative.',11)
 }
 for(let j=0;j<wallList.length;j+=2){
  page('Interior wall elevations','Wall images are rectified previews. Grey areas have no reliable observation. Details are keyed to the schedule.')
  for(const [k,w] of wallList.slice(j,j+2).entries()){
   const y=113+k*336
   text(45,y,'WALL  '+w.code+'     /     '+w.r.name,13,mint,true,540)
   text(1144,y,fmt(w.L)+' × '+fmt(w.r.H)+' m     /     '+Math.round(effective(h,w)*1000)+' mm thick',11,ink,true,400,'right')
   box(46,y+22,482,250,'#e7edee')
   const pic=photos.get(w.id)
   if(pic){
    const img=await pdf.embedPng(pic),sc=Math.min(482/w.L,250/w.r.H),width=w.L*sc,height=w.r.H*sc
    pg.drawImage(img,{x:287-width/2,y:H-y-147-height/2,width,height})
   }else text(287,y+144,'No matching surface image',11,mute,false,400,'center')
   vector(elevation(h,w),570,y+21,561,245)
   const summary=details(h,w).map((f,i)=>(i+1)+' '+f.kind+'  '+fmt(f.w)+' × '+fmt(f.h)+' m').join('     /     ')
   text(47,y+298,summary.length>173?'See detail schedule for all '+details(h,w).length+' items.':summary||'No confirmed opening or drawing on this wall.',10,mute,false,1086)
   if(!k)line(45,426,1147,426)
   progress((j+k+1)/wallList.length)
  }
 }
 const pages=pdf.getPages()
 for(const [i,p] of pages.entries()){
  pg=p;line(42,790,W-42,790,ink,1)
  text(43,812,'SURVEY DRAFT     /     '+safe(h.site||'Local survey grid'),9,ink,true,440)
  text(596,812,'Verify field dimensions before use   ·   '+new Date().toISOString().slice(0,10),9,mute,false,329,'center')
  text(W-43,812,String(i+1).padStart(2,'0')+'   /   '+String(pages.length).padStart(2,'0'),10,ink,true,90,'right')
 }
 return new Blob([await pdf.save()],{type:'application/pdf'})
}
