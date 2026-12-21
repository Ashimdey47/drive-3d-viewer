// Quick longitudinal profiles share the alignment and sampler with the section sheets.
export function createProfile($,useLine,highlight){
 const panel=$('quickPanel'),dialog=$('quickDialog'),plot=$('quickPlot'),legend=$('quickLegend'),ctx=plot.getContext('2d')
 const colors=['#62e7c2','#ffc15e','#78b6ff','#fa85b0','#c0a0ff','#e3eb7a','#68e1f4','#ff8a5e']
 let data=null,index=0,left=0,right=0
 const finite=Number.isFinite
 function mapped(item,p,i){
  const xy=item.xy?.[i]
  return {x:xy?.[0]??p.x,y:xy?.[1]??p.y,z:item.z[i],frame:item.frame}
 }
 function paths(){
  if(!data)return []
  const list=data.series.filter(a=>a.frame&&!a.hidden&&a.count)
  const item=list[0]
  if(!item)return []
  const pieces=[]
  let part=[]
  for(const [i,p] of data.points.entries()){
   if(!finite(item.z[i])){part=[];continue}
   if(!part.length)pieces.push(part)
   part.push(mapped(item,p,i))
  }
  return pieces.filter(p=>p.length>1)
 }
 const fmt=v=>finite(v)?v.toFixed(3)+' m':'—'
 function clear(){
  if(dialog.open)dialog.close()
  $('quickShelf').append(panel);$('quickExpand').textContent='Expand graph'
  panel.hidden=true;data=null;legend.replaceChildren();highlight(null)
 }
 function draw(){
  if(!data||!plot.clientWidth)return
  const W=plot.clientWidth,H=plot.clientHeight,ratio=Math.min(window.devicePixelRatio||1,2)
  plot.width=Math.round(W*ratio);plot.height=Math.round(H*ratio);ctx.setTransform(ratio,0,0,ratio,0,0)
  const {points,series,length}=data
  const on=series.filter(item=>item.checked&&item.count)
  let low=Infinity,high=-Infinity
  for(const item of on){low=Math.min(low,item.min);high=Math.max(high,item.max)}
  ctx.font='11px system-ui';ctx.fillStyle='#b0c6d0';ctx.textAlign='center'
  if(data.strip?.count){low=Math.min(low,data.strip.min);high=Math.max(high,data.strip.max)}
  if(!on.length&&!data.strip?.count){
   ctx.fillText('No active heights along this line',W/2,H/2)
   $('quickStation').textContent='Select a layer or try a different line.'
   highlight(null)
   return
  }
  const pad=Math.max((high-low)*.09,.08);low-=pad;high+=pad
  left=Math.min(98,Math.max(46,ctx.measureText(low.toFixed(2)).width+10,ctx.measureText(high.toFixed(2)).width+10));right=W-13
  const bottom=H-27,top=19,px=s=>left+(right-left)*s/length,py=z=>bottom-(bottom-top)*(z-low)/(high-low)
  const rule=(a,b,c,d)=>{ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke()}
  ctx.strokeStyle='#243944';ctx.lineWidth=1;ctx.textAlign='right'
  const ny=H>270?6:4,nx=Math.max(2,Math.min(10,Math.floor((right-left)/72)))
  for(let i=0;i<=ny;i++){
   const z=low+(high-low)*i/ny,y=py(z)
   rule(left,y,right,y);ctx.fillText(z.toFixed(high-low>80?0:high-low>4?1:2),left-5,y+3)
  }
  ctx.fillText('Z (m)',left-5,11)
  for(let i=0;i<=nx;i++){
   const s=length*i/nx,x=px(s)
   rule(x,top,x,bottom);ctx.textAlign=!i?'left':i===nx?'right':'center'
   ctx.fillText(s.toFixed(length>300?0:length<5?2:1)+' m',x,bottom+17)
  }
  if(data.strip?.count){
   ctx.fillStyle='#acb8ff';ctx.globalAlpha=.8
   const xy=data.strip.xy
   for(let j=0;j<xy.length;j+=2)ctx.fillRect(px(xy[j])-1,py(xy[j+1])-1,2,2)
   ctx.globalAlpha=1
  }
  for(const a of on){
   ctx.strokeStyle=ctx.fillStyle=a.color;ctx.lineWidth=2;ctx.setLineDash(a.dash)
   ctx.beginPath()
   let last=false
   if(!a.hits)for(let i=0;i<points.length;i++){
    const z=a.z[i]
    if(!finite(z)){last=false;continue}
    const x=px(points[i].s),y=py(z)
    if(last&&finite(a.steps?.[i])){
     const xx=px(a.steps[i]);ctx.lineTo(xx,py(a.z[i-1]));ctx.lineTo(xx,y);ctx.lineTo(x,y)
    }else if(last)ctx.lineTo(x,y)
    else{ctx.moveTo(x,y);if(!finite(a.z[i+1]))ctx.fillRect(x-1.5,y-1.5,3,3)}
    last=true
   }
   ctx.stroke();ctx.setLineDash([])
   for(const q of a.hits||[]){ctx.beginPath();ctx.arc(px(q.s),py(q.z),3,0,Math.PI*2);ctx.fill()}
  }
  const p=points[index],x=px(p.s)
  ctx.strokeStyle='#ebf6ff';ctx.lineWidth=1;rule(x,top,x,bottom)
  let focus=null
  for(const a of series){
   const z=a.z[index]
   a.read.textContent=!a.count?'No data':!a.checked?'Hidden':fmt(z)
   if(!finite(z)||!a.checked)continue
   if(!focus&&a.frame&&!a.hidden)focus=mapped(a,p,index)
   ctx.beginPath();ctx.arc(x,py(z),3.7,0,Math.PI*2);ctx.fillStyle=a.color;ctx.fill();ctx.strokeStyle='#07131a';ctx.stroke()
  }
  $('quickStation').textContent='Distance '+p.s.toFixed(2)+' m · X '+(data.ox+p.x).toFixed(2)+' · Y '+(data.oy+p.y).toFixed(2)
  const ground=series.find(a=>a.terrainCheck&&a.checked),mean=series.find(a=>a.averageCheck&&a.checked)
  if(ground&&mean){
   const gap=mean.z[index]-ground.z[index]
   const why=ground.support?.[index]
   $('quickStation').textContent+=why===2?' · Estimated step location':why===1?' · Estimated below cover':!finite(gap)?' · No reliable comparison':' · Low average − DTM '+(gap>0?'+':'')+gap.toFixed(2)+' m'
  }
  highlight(focus)
 }
 function reveal(d){
  clear();data=d;panel.hidden=false
  index=Math.floor(d.points.length/2)
  const cloud=d.series.some(a=>a.cloud)
  const check=d.series.some(a=>a.averageCheck&&a.z.some(Number.isFinite))
  const vector=d.series.some(a=>a.hits)
  let hit=0
  for(const [i,item] of d.series.entries()){
   const row=document.createElement('label'),check=document.createElement('input'),line=document.createElement('i'),name=document.createElement('span')
   item.color=item.averageCheck?'#ffcc69':item.terrainCheck?'#6de7b0':colors[i]||'hsl('+Math.round((i*137.5)%360)+' 83% 71%)'
   item.dash=item.averageCheck?[6,3]:item.terrainCheck?[]:i%3===1?[7,3]:i%3===2?[3,3]:[]
   item.min=Infinity;item.max=-Infinity;item.count=0
   for(const z of item.z)if(finite(z)){
    item.count++;item.min=Math.min(item.min,z);item.max=Math.max(item.max,z)
   }
   for(const q of item.hits||[]){item.min=Math.min(item.min,q.z);item.max=Math.max(item.max,q.z)}
   if(item.count)hit++
   check.type='checkbox';check.style.accentColor=item.color;check.disabled=!item.count;check.checked=item.checked=!!item.count&&!(check&&item.cloud&&item.hidden)
   check.onchange=()=>{item.checked=check.checked;draw()}
   line.style.borderColor=item.color;line.style.borderTopStyle=item.dash.length?'dashed':'solid'
   name.textContent=item.name+(item.hidden?' · hidden on map':'')+(item.hits?' · crossings':'')
   item.read=document.createElement('output')
   row.append(check,line,name,item.read);legend.append(row)
   if(!item.count)item.read.textContent='No data'
  }
  $('quickInfo').textContent=d.length.toFixed(2)+' m · '+hit+' of '+d.series.length+' layers intersect · spacing ≤ '+d.step.toFixed(2)+' m'
  $('quickNote').textContent='Drag pink points on the map to move the section. Slide here to inspect heights. Gaps mean no sample.'+
   (check?' Compare green terrain with the dashed gold low-point average. Gaps lack reliable support. Toggle individual clouds below the plot.':'')+
   (cloud?' Cloud heights use the '+({near:'nearest',min:'lowest',max:'highest'})[d.method]+' point within '+d.radius+' m.':'')+
   (vector?' Dots show source Z at line crossings or nearby survey points.':'')+
   (d.skipped.length?' No elevation surface · '+d.skipped.join(', '):'')
  draw()
 }
 plot.onpointerdown=plot.onpointermove=e=>{
  if(!data||right<=left)return
  const s=(e.clientX-plot.getBoundingClientRect().left-left)*data.length/(right-left)
  let l=0,r=data.points.length-1
  while(l<r){const k=(l+r)>>1;if(data.points[k].s<s)l=k+1;else r=k}
  index=l&&s-data.points[l-1].s<data.points[l].s-s?l-1:l
  draw()
 }
 plot.onkeydown=e=>{
  if(!data||!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return
  e.preventDefault()
  index=Math.max(0,Math.min(data.points.length-1,e.key==='Home'?0:e.key==='End'?Infinity:index+(e.key==='ArrowRight'?1:-1)))
  draw()
 }
 new ResizeObserver(()=>{if(data)draw()}).observe(plot)
 const restore=()=>{$('quickShelf').append(panel);$('quickExpand').textContent='Expand graph';draw()}
 dialog.onclose=restore
 $('quickExpand').onclick=()=>{
  if(dialog.open){dialog.close();return}
  dialog.append(panel);dialog.showModal()
  $('quickExpand').textContent='Minimise';draw()
 }
 $('quickUse').onclick=()=>{clear();useLine()}
 $('quickCSV').onclick=()=>{
  if(!data)return
  const selected=data.series.filter(a=>a.checked)
  const quote=s=>'"'+s.replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"'
  const rows=[['Distance_m','X_m','Y_m',...selected.map(a=>quote(a.name+' (m)'))].join(',')]
  data.points.forEach((p,i)=>rows.push([p.s,p.x+data.ox,p.y+data.oy,...selected.map(a=>a.z[i])].map(v=>finite(v)?v.toFixed(4):'').join(',')))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/csv'}));a.download='Orbit-layer-profile.csv';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 return {clear,reveal,paths,active:()=>!!data,setStrip(value){if(data){data.strip=value;draw()}}}
}

// Orthogonally project loaded points onto the nearest finite segment.
// s is distance along the route or a signed cross-section offset in metres.
// The perpendicular window is symmetric, with square ends and no end caps.
export function stripSampler(path,width,limit=60000){
 if(!(width>0&&Number.isFinite(width)))throw Error('Enter a positive strip width.')
 const half=width/2,segments=[]
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy)
  if(L<1e-8)continue
  segments.push({x:a.x,y:a.y,u:dx/L,v:dy/L,L,s:a.s,ds:b.s-a.s,
   xmin:Math.min(a.x,b.x)-half,xmax:Math.max(a.x,b.x)+half,
   ymin:Math.min(a.y,b.y)-half,ymax:Math.max(a.y,b.y)+half})
 }
 if(!segments.length)throw Error('Draw a longer section.')
 function tree(lo,hi){
  if(hi-lo===1)return segments[lo]
  const mid=(lo+hi)>>1,a=tree(lo,mid),b=tree(mid,hi)
  return {a,b,xmin:Math.min(a.xmin,b.xmin),ymin:Math.min(a.ymin,b.ymin),
   xmax:Math.max(a.xmax,b.xmax),ymax:Math.max(a.ymax,b.ymax)}
 }
 const root=tree(0,segments.length),data=new Float64Array(limit*3)
 let dist,station,total=0,seed=115
 function visit(n,x,y){
  if(x<n.xmin||x>n.xmax||y<n.ymin||y>n.ymax)return
  if(n.a){visit(n.a,x,y);visit(n.b,x,y);return}
  const dx=x-n.x,dy=y-n.y,along=dx*n.u+dy*n.v
  if(along< -1e-7||along>n.L+1e-7)return
  const d=Math.abs(dx*n.v-dy*n.u)
  if(d>half||d>=dist)return
  dist=d;station=n.s+Math.max(0,Math.min(1,along/n.L))*n.ds
 }
 function add(p){
  if(!Number.isFinite(p.x+p.y+p.z))return
  dist=Infinity;visit(root,p.x,p.y)
  if(dist===Infinity)return
  let j=total++
  if(j>=limit){
   seed=(Math.imul(1664525,seed)+1013904223)>>>0
   j=Math.floor(seed/4294967296*total)
   if(j>=limit)return
  }
  data[j*3]=station;data[j*3+1]=p.z;data[j*3+2]=dist
 }
 return {add,finish:()=>({width,total,raw:data.subarray(0,Math.min(limit,total)*3)})}
}
export function filterStrip(cache,width){
 if(width>cache.width||width!==cache.width&&cache.total>cache.raw.length/3)return null
 const raw=cache.raw,xy=new Float64Array(raw.length/3*2)
 let n=0,min=Infinity,max=-Infinity
 for(let i=0;i<raw.length;i+=3){
  if(raw[i+2]>width/2)continue
  xy[n++]=raw[i];xy[n++]=raw[i+1]
  min=Math.min(min,raw[i+1]);max=Math.max(max,raw[i+1])
 }
 return {xy:xy.subarray(0,n),min,max,count:n/2,total:width===cache.width?cache.total:n/2}
}
