// Compare observed cell-centre means with the final terrain. A positive
// difference means the cloud is higher. Never treat weak support as a pass.
export function compareTerrain(d,tolerance){
 const {review:{avg,quality},dtm,w,h}=d,n=w*h
 const flags=new Uint8Array(n),counts=new Uint32Array(6)
 for(let i=0;i<n;i++){
  const q=quality[i],e=avg[i]-dtm[i]
  const k=q===2?(e>tolerance?4:e< -tolerance?5:2):q
  counts[k]++;flags[i]=k
 }
 const visited=new Uint8Array(n),queue=new Uint32Array(n),areas=[]
 // Join only same-sign neighbours. Retain isolated cells on the map,
 // while the guided review prioritises groups of at least three cells.
 for(let seed=0;seed<n;seed++){
  const k=flags[seed]
  if(k<4||visited[seed])continue
  let tail=1,peak=0,iMax=seed,total=0
  queue[0]=seed;visited[seed]=1
  for(let a=0;a<tail;a++){
   const i=queue[a],x=i%w,e=Math.abs(avg[i]-dtm[i])
   total+=e
   if(e>peak){peak=e;iMax=i}
   for(const j of [i-w,i+w,x?i-1:-1,x<w-1?i+1:-1]){
    if(flags[j]!==k||visited[j])continue
    queue[tail++]=j;visited[j]=1
   }
  }
  if(tail>=3)areas.push({i:iMax,n:tail,mean:total/tail,score:total/Math.pow(tail,.35)})
 }
 areas.sort((a,b)=>b.score-a.score||a.i-b.i)
 return {areas,flags,counts,tolerance}
}

// Profile a grid continuously, with no line across missing observations.
export function lowAt(d,x,y){
 const u=(x-d.l)/d.s,v=(d.t-y)/d.s
 if(!(u>=0&&v>=0&&u<=d.w-1&&v<=d.h-1))return NaN
 const a=Math.floor(u),b=Math.floor(v),fx=u-a,fy=v-b
 let z=0
 for(let r=0;r<=1;r++)for(let c=0;c<=1;c++){
  const weight=(r?fy:1-fy)*(c?fx:1-fx)
  if(weight<1e-7)continue
  const j=a+c+(b+r)*d.w
  if(d.review.quality[j]!==2)return NaN
  z+=weight*d.review.avg[j]
 }
 return z
}

// A local cross-section through a grid cell, in the same grid coordinates
// used by the terrain mesh. Never join lines over uncertain or blank cells.
export function drawCheckPlot(canvas,d,i,vertical,half,level){
 const W=canvas.clientWidth,H=canvas.clientHeight
 if(!W||!H)return
 const scale=Math.min(2,window.devicePixelRatio||1)
 canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale)
 const ctx=canvas.getContext('2d')
 ctx.setTransform(scale,0,0,scale,0,0);ctx.fillStyle='#08171f';ctx.fillRect(0,0,W,H)
 const span=vertical?d.h:d.w,mid=vertical?Math.floor(i/d.w):i%d.w
 const start=Math.max(-half,-mid),end=Math.min(half,span-mid-1)
 if(end<=start)return
 const line=[]
 let lo=Infinity,hi=-Infinity
 for(let k=start;k<=end;k++){
  const j=i+k*(vertical?d.w:1),v=d.dtm[j],z=d.review.quality[j]===2?d.review.avg[j]:NaN
  const original=d.correction?.original[j]
  for(const h of [v,z,original])if(Number.isFinite(h)){lo=Math.min(lo,h);hi=Math.max(hi,h)}
  line.push([k,v,z,original])
 }
 if(!Number.isFinite(lo))return
 const pad=Math.max(.08,(hi-lo)*.13);lo-=pad;hi+=pad
 const fmt=v=>(v+level).toFixed(1)
 ctx.font='10px system-ui'
 const left=7+Math.max(ctx.measureText(fmt(lo)).width,ctx.measureText(fmt(hi)).width)
 const X=k=>left+(k-start)*(W-left-7)/(end-start),Y=v=>9+(hi-v)*(H-29)/(hi-lo)
 for(const v of [lo,(hi+lo)/2,hi]){
  ctx.fillStyle='#adc6d0';ctx.fillText(fmt(v),2,Y(v)+3);ctx.fillStyle='#24363e';ctx.fillRect(left,Y(v),W-left-6,1)
 }
 ctx.fillStyle='#b1c5cd';ctx.fillText((start*d.s).toFixed(1)+' m',left,H-5)
 ctx.textAlign='right';ctx.fillText('+'+(end*d.s).toFixed(1)+' m',W-5,H-5)
 ctx.fillStyle='#738b90';ctx.fillRect(X(0),6,1,H-24)
 for(const k of d.correction?[3,1,2]:[1,2]){
  ctx.strokeStyle=ctx.fillStyle=k===1?'#6de7b0':k===3?'#d5b0ff':'#ffcc69';ctx.lineWidth=2;ctx.setLineDash(k===2?[5,3]:k===3?[2,3]:[])
  let previous=false
  ctx.beginPath()
  for(const p of line){
   const v=p[k]
   if(!Number.isFinite(v)){previous=false;continue}
   const x=X(p[0]),y=Y(v)
   const prev=i+(p[0]-1)*(vertical?d.w:1)
   if(previous&&k===1&&(d.breaks?.[prev]&(vertical?2:1))){
    const u=X(p[0]-.5);ctx.lineTo(u,Y(d.dtm[prev]));ctx.lineTo(u,y);ctx.lineTo(x,y)
   }else if(previous)ctx.lineTo(x,y);else{ctx.moveTo(x,y);ctx.fillRect(x-1,y-1,2,2)}
   previous=true
   if(p[0]===0)ctx.fillRect(x-2.5,y-2.5,5,5)
  }
  ctx.stroke()
 }
}
