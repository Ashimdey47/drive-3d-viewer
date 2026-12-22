function groundEngine(){
 // RGB is supporting evidence only. Class 2 is checked geometrically.
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
 const round=(x,d=2)=>+x.toFixed(d)
 const blocked=c=>c>=3&&c<=6||c===9||c>=13&&c<=17||c>=19&&c<=22
 function green(r,g,b){return (r+g+b)>0?clamp((2*g-r-b)/(r+g+b),-1,1):NaN}
 let cfg,grid,ground,other,groundN,otherN,skipped,source,total
 const note=(pct,text)=>postMessage({pct,text})
 const isFiniteN=Number.isFinite
 // Only preview jobs can use strided reads. Each interval contributes a
 // short contiguous run, so local return clusters and RGB stay together.
 let previewing=false,sampled=false,fullCell
 async function* lasBlocks(offset,n,stride,batch){
  if(!previewing||n<=3000000){
   for(let start=0;start<n;start+=batch){
    const end=Math.min(n,start+batch)
    yield [await source.blob.slice(offset+start*stride,offset+end*stride).arrayBuffer(),end/n]
   }
   return
  }
  sampled=true
  const parts=2048,take=Math.max(24,Math.min(896,Math.floor(25000000/(parts*stride))))
  for(let j=0;j<parts;j+=16){
   const pages=[]
   for(let a=j;a<j+16;a++){
    const left=Math.floor(a*n/parts),right=Math.floor((a+1)*n/parts)
    const start=left+Math.floor((right-left-take)*((a*.61803398875+.37)%1))
    pages.push(source.blob.slice(offset+start*stride,offset+(start+take)*stride).arrayBuffer())
   }
   let k=j
   for(const page of await Promise.all(pages))yield [page,++k/parts]
  }
 }
 async function previewText(){
  // Ignore partial rows at both ends. A sampled extent is never used
  // during a subsequent build or download, which starts a new worker.
  const b=source.blob,parts=160,width=65536,blocks=[]
  for(let j=0;j<parts;j+=8){
   const pages=[]
   for(let k=j;k<j+8;k++){
    const begin=Math.floor((k+.5)*b.size/parts-width/2)
    pages.push(b.slice(begin,begin+width).text())
   }
   for(const page of await Promise.all(pages)){
    const left=page.indexOf('\n'),right=page.lastIndexOf('\n')
    if(left>=0&&right>left)blocks.push(page.slice(left+1,right+1))
   }
   note(Math.round((j+8)/parts),'Sampling text rows')
  }
  sampled=true
  source.blob=new Blob(blocks)
 }
 // Trial 2. A zone is a routing decision, not a height or an RGB class.
 function settingsAt(i){return grid?.tuning?grid.bank[grid.tuning[i]]:cfg}
 function terrainRegions(P,stats,preview){
  const {g,count,foot,z,dx,dy,top,colors,greenSum}=P,{w,h,n,s}=g
  const side=clamp(Math.round(5/s),4,16),W=Math.ceil(w/side),H=Math.ceil(h/side)
  const east=new Float32Array(W*H),south=new Float32Array(W*H)
  P.aspect={east,south,side,W}
  const types=new Uint8Array(W*H),local=new Float32Array(n).fill(NaN)
  const signal=P.signal=new Uint8Array(n),scores=new Float32Array(W*H)
  const step=clamp(Math.round(1.6/s),1,10)
  // Opposing tangents in real XY. A large jump on just one side is a
  // break or an object edge, not evidence for a mountain.
  function tangent(i,off,d,k){
   const a=i-d*k,b=i+d*k
   if(!isFiniteN(z[a]+z[b]))return NaN
   const L=k+off[i]-off[a],R=k+off[b]-off[i]
   if(L<.32||R<.32)return NaN
   const p=(z[i]-z[a])/L,q=(z[b]-z[i])/R
   if(Math.abs(p-q)>.22*s+.10/k)return NaN
   return (z[b]-z[a])/((L+R)*s)
  }
  for(let j=0;j<H;j++)for(let b=0;b<W;b++){
   const X=[],Y=[],grades=[],id=j*W+b
   for(let y=j*side;y<Math.min(h,(j+1)*side);y++)for(let x=b*side;x<Math.min(w,(b+1)*side);x++){
    const i=y*w+x
    if(!count[i])continue
    let a=NaN,c=NaN
    if(x>=step&&x+step<w)a=tangent(i,dx,1,step)
    if(y>=step&&y+step<h)c=tangent(i,dy,w,step)
    if(!isFiniteN(a)&&x&&x<w-1)a=tangent(i,dx,1,1)
    if(!isFiniteN(c)&&y&&y<h-1)c=tangent(i,dy,w,1)
    const okX=isFiniteN(a),okY=isFiniteN(c)
    const slope=Math.hypot(okX?a:0,okY?c:0)
    if(okX&&Math.abs(a)<2)X.push(a)
    if(okY&&Math.abs(c)<2)Y.push(c)
    if((okX||okY)&&slope<2){
     local[i]=slope;grades.push(slope)
    }
    const green=cfg.rgb&&colors[i]&&greenSum[i]>clamp(stats.greencut*.82,.08,.17)
    const height=top[i]-z[i]-1.28*s*slope
    signal[i]=(green?1:0)|(height>Math.max(.4,.34*s)||P.canopy[i]?2:0)
   }
   if(grades.length<3)continue
   const mid=percentile(grades,.5,0)
   east[id]=percentile(X,.5,0);south[id]=percentile(Y,.5,0)
   const trend=Math.hypot(east[id],south[id])
   const q=scores[id]=.76*trend+.24*Math.min(mid,trend+.28)
   types[id]=q<.073?1:q<.29?2:3
  }
  // Accumulate the downhill direction from neighbouring zones with
  // similar relief. Retain the actual aspect, not a compass octant.
  const ax=east.slice(),ay=south.slice()
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const i=x+y*W
   let a=ax[i]*4,b=ay[i]*4,sum=types[i]?4:0
   for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
    const j=i+u+W*v
    if(!u&&!v||x+u<0||x+u>=W||y+v<0||y+v>=H||!types[j])continue
    if(types[i]&&Math.hypot(ax[j]-ax[i],ay[j]-ay[i])>.18)continue
    a+=ax[j];b+=ay[j];sum++
   }
   if(sum){east[i]=a/sum;south[i]=b/sum}
   if(!types[i]&&sum>=3){const m=Math.hypot(east[i],south[i]);types[i]=m<.073?1:m<.29?2:3}
  }
  const regions=g.region=new Uint8Array(n),buckets=[[],[],[],[]],hits=[0,0,0,0]
  let cells=0
  const stride=Math.max(1,Math.ceil(Math.max(w,h)/460))
  const width=Math.ceil(w/stride),height=Math.ceil(h/stride)
  const map=new Uint8Array(width*height).fill(255)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x,id=(y/side|0)*W+(x/side|0)
   let k=types[id]
   // Resolve short banks and local ridges within a larger low-relief block.
   if(x&&x<w-1&&y&&y<h-1&&local[i]>.095){
    let votes=0
    for(let v=-w;v<=w;v+=w)for(let u=-1;u<=1;u++)if(Math.abs(local[i+u+v]-local[i])<.13)votes++
    if(votes>=5)k=Math.max(k,local[i]>=.31?3:2)
   }
   regions[i]=k
   if(foot[i]!==1)continue
   hits[k]++;cells++
   if(isFiniteN(local[i])&&i%3===0)buckets[k].push(local[i])
   map[(y/stride|0)*width+(x/stride|0)]=k
  }
  const unit=preview&&fullCell?Math.min(s,fullCell):s
  const profiles=hits.map((cells,k)=>{
   const v=percentile(buckets[k],.82,[.20,.05,.22,.53][k])
   const slope=[.42,clamp(.09+v*1.25,.15,.30),clamp(.14+v*1.3,.34,.68),clamp(.18+v*1.35,.75,1.85)][k]
   const proposed={slope:round(slope),band:round([.105,.072,.105,.145][k]+.022*Math.min(2,unit),3),
    window:round(Math.max(5*unit,[18,24,15,10][k])),fill:round(Math.max(4*unit,[10,15,12,9][k])),smooth:[.33,.65,.33,0][k]}
   const params={}
   for(const key in proposed)params[key]=cfg.locks?.[key]||!cfg.smart?cfg[key]:cfg.byTerrain?.[k]?.[key]??proposed[key]
   return {kind:k,cells,grade:v,params,proposed}
  })
  g.tuning=regions;g.bank=profiles.map(p=>p.params)
  return {profiles,cells,width,height,map,sampled,preview,side:round(side*s),spacing:s}
 }
 // Each horizontal, vertical and diagonal strip is scanned as a section.
 // Reject a raised span only with two low shoulders and corroboration
 // on a neighbouring profile. Never treat an empty strip as a low return.
 function traceSections(P){
  const {g,z,foot,signal,dx,dy}=P,{w,h,n,s,region}=g
  const blocked=new Uint8Array(n),evidence=new Uint8Array(n),support=new Uint8Array(n)
  const grades=new Float32Array(n)
  const {out,gx,gy}=fit(g,z,dx,dy,1)
  // Only transport actual measurements to the grid centre. A preliminary
  // plane must not round off the bottom of an abrupt change in height.
  for(let i=0;i<n;i++){
   out[i]=z[i]-gx[i]*dx[i]-gy[i]*dy[i]
   grades[i]=Math.hypot(gx[i],gy[i])/s
  }
  const ids=new Int32Array(Math.max(w,h))
  let lines=0
  const maxSpan=Math.max(...g.bank.map(p=>p.window))*2
  function line(start,step,len,distance,bit){
   if(len<3)return
   let n=0
   const span=clamp(Math.ceil(maxSpan/distance),4,220)
   function scan(){
    if(n<3)return
    lines++
    const gap=Math.max(2,Math.ceil(2.5/distance))
    for(let j=1;j<n-1;j++){
     const k=ids[j],i=start+k*step,q=out[i]
     const L=k-ids[j-1],R=ids[j+1]-k
     const a=out[i-L*step],b=out[i+R*step],params=settingsAt(i)
     if(Math.max(L,R)<=gap&&Math.abs((q-a)/L-(b-q)/R)<params.band*1.7+.115*distance&&Math.abs(a-b)<(params.slope*1.35+.06)*distance*(L+R)+.10)support[i]++
     if(!cfg.sectionCheck)continue
     // A candidate shoulder needs continuation *away* from the rise.
     // At a one-sided terrace the return path never drops, so it stays.
     if(L>gap||j<2)continue
     const left=ids[j-1],rise=q-a,prev=(a-out[start+ids[j-2]*step])/(left-ids[j-2])
     const steep=Math.max(.30,distance*.54)
     if(rise-prev*L<steep||rise<.24||Math.abs(prev)>.85*distance)continue
     for(let r=j+1;r<n-1&&ids[r]-left<=span;r++){
      const right=ids[r],ip=start+right*step,drop=out[start+ids[r-1]*step]-out[ip]
      const delta=right-ids[r-1]
      if(delta>gap)break
      if(drop<.24)continue
      const next=(out[start+ids[r+1]*step]-out[ip])/(ids[r+1]-right)
      const grade=(out[ip]-a)/(right-left)
      if(drop+next*delta<steep||Math.abs(next)>.85*distance||Math.abs(grade-prev)+Math.abs(grade-next)>.55*distance+.25)continue
      const min=Math.max(.31,.48*Math.min(rise,drop))
      let raised=0
      for(let v=j;v<r;v++)if(out[start+ids[v]*step]-(a+grade*(ids[v]-left))>min)raised++
      if(raised<.80*(r-j))continue
      for(let v=j;v<r;v++){
       const k=ids[v],p=start+k*step
       if(out[p]-a-grade*(k-left)>min&&distance*(right-left)<=Math.max(5,settingsAt(p).window*2))evidence[p]|=bit
      }
      break
     }
    }
   }
   for(let k=0;k<len;k++){
    const i=start+k*step
    if(foot[i]>1||n&&(k-ids[n-1])*distance>Math.max(3.5,2.5*distance)){scan();n=0}
    if(foot[i]===1&&isFiniteN(out[i]))ids[n++]=k
   }
   scan()
  }
  for(let y=0;y<h;y++)line(y*w,1,w,s,1)
  for(let x=0;x<w;x++)line(x,w,h,s,2)
  const d=s*Math.SQRT2
  for(let x=0;x<w;x++){line(x,w+1,Math.min(w-x,h),d,4);line(x,w-1,Math.min(x+1,h),d,8)}
  for(let y=1;y<h;y++){line(y*w,w+1,Math.min(w,h-y),d,4);line(y*w+w-1,w-1,Math.min(w,h-y),d,8)}
  // Follow local fall lines and cross-contours. Each station uses a
  // narrow strip, rejecting an isolated low and compensating the actual
  // sampled XY offset. Project to a tangent only for the comparison.
  const {east,south,side,W}=P.aspect
  const slopes=new Uint8Array(n)
  let aspectPairs=0
  const median=(a,b,c)=>a+b+c-Math.max(a,b,c)-Math.min(a,b,c)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=x+y*w
   if(!isFiniteN(out[i])||foot[i]!==1)continue
   const node=(y/side|0)*W+(x/side|0)
   let ax=east[node],ay=south[node]
   // Follow the near slope at a break of grade if it has independent
   // support, without allowing a single return to rotate the section.
   if(support[i]>=3&&Math.hypot(gx[i]/s-ax,gy[i]/s-ay)<.33){
    ax=ax*.5+gx[i]/(2*s);ay=ay*.5+gy[i]/(2*s)
   }
   const len=Math.hypot(ax,ay),downX=len>.02?-ax/len:1,downY=len>.02?-ay/len:0
   const p=settingsAt(i),limit=Math.min(32,Math.max(4,Math.ceil(p.window/s)))
   let marks=0,checks=0,bad=0
   for(let dir=0;dir<2;dir++){
    const ux=dir?-downY:downX,uy=dir?downX:downY
    const across=Math.abs(ux)>Math.abs(uy)?w:1
    let prior=-1,seen=0,match=0,disagree=0
    for(let d=1;d<=limit;d=d===1?2:Math.ceil(d*1.75)){
     const X=Math.round(ux*d),Y=Math.round(uy*d),j=Y*w+X
     if(Math.abs(X)+1>Math.min(x,w-x-1)||Math.abs(Y)+1>Math.min(y,h-y-1))break
     if(j===prior)continue
     prior=j
     const a=i+j,b=i-j
     if(foot[a]>1||foot[b]>1)break
     if(!isFiniteN(out[a]+out[b]))continue
     // Median of three detrended bottom returns at each station.
     const delta=(across===1?ax:ay)*s
     const L=isFiniteN(out[a-across]+out[a+across])?median(out[a-across]+delta,out[a],out[a+across]-delta):out[a]
     const R=isFiniteN(out[b-across]+out[b+across])?median(out[b-across]+delta,out[b],out[b+across]-delta):out[b]
     const prediction=(X*ax+Y*ay)*s
     const tol=p.band*1.8+Math.min(.55,s*d*(region[i]===1?.055:.10))
     const error=out[i]-(L+R)*.5
     if(Math.abs(error)<tol&&Math.abs(L-R-2*prediction)<tol*3+.14*s*d)match++
     if(error>tol*1.6&&out[i]-Math.max(L-prediction,R+prediction)>tol&&Math.abs(L-R-2*prediction)<tol*2.6)disagree++
     seen++
    }
    if(seen)checks++
    if(match>=Math.min(seen,2)&&seen&&disagree===0)marks++
    if(disagree>=2)bad++
   }
   if(checks===2&&len>.02)aspectPairs++
   slopes[i]=marks|(bad<<2)
   if(marks===2)support[i]=Math.max(2,support[i])
  }
  // Downhill and transverse evidence can corroborate a suspected crown.
  // It cannot veto a continuously supported ridge solely for being high.
  let checked=0
  for(let i=0;i<n;i++){
   if(!isFiniteN(out[i]))continue
   const x=i%w,y=i/w|0
   let higher=0,lower=0,near=0,paired=0,neighbours=0
   const band=settingsAt(i).band,dist=Math.max(.23,band*2.3)+s*.7
   for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
    if(!u&&!v||x+u<0||x+u>=w||y+v<0||y+v>=h)continue
    const j=i+u+v*w,diff=out[j]-out[i]
    if(!isFiniteN(diff))continue
    neighbours++
    if(diff>dist)higher++;else if(diff< -dist)lower++;else near++
    const common=evidence[i]&evidence[j]
    if((v&&common&1)||(u&&common&2)||((v!==u)&&(common&4))||((v!==-u)&&(common&8)))paired++
   }
   if(neighbours>=3&&!near&&(higher===neighbours||lower===neighbours)){blocked[i]=2;continue}
   if(support[i]>=2)checked++
   const mask=evidence[i]
   if((paired>=2&&((mask&(mask-1))||signal[i]&&paired>=3||paired>=5))&&
     (slopes[i]!==2||signal[i]||paired>=5||(mask&(mask-1))))blocked[i]=1
   if(cfg.sectionCheck&&slopes[i]>=8&&signal[i]&&support[i]<2&&lower>higher)blocked[i]=3
  }
  return {out,gx,gy,grades,support,blocked,checked,lines,aspectPairs,slopes}
 }
 // Classify in independent passes. Read surrounding samples as context,
 // but only the owning method can accept a cell. All heights remain in
 // the same survey coordinates so no offset is needed at a boundary.
 // Use a second, independent fit to screen vegetation. Keep the original
 // low samples and the zone-specific slope decisions intact. This pass is
 // synchronous and runs entirely inside the survey worker.
 function canopyScreen(P){
  const savedCfg=cfg,savedGrid=grid
  try{
   const {w,h,n,s,l,t,suggest}=P.g
   const g=grid={w,h,n,s,l,t,suggest}
   cfg={...savedCfg,adaptive:false,prior:true,correct:false,crest:false,edits:[]}
   const {mean,mx,my,tagged}=P.survey
   const q={...P,g,z:P.z.slice(),dx:P.dx.slice(),dy:P.dy.slice(),labels:tagged.slice()}
   for(let i=0;i<n;i++)if(q.labels[i]){
    if(!isFiniteN(q.z[i])){q.labels[i]=0;continue}
    q.z[i]=mean[i];q.dx[i]=mx[i];q.dy[i]=my[i]
   }
   const stats=analyse(q)
   segmentGround(q,stats)
   const guide=screen(q,stats)
   return {classic:g.out,crowns:g.excluded,guide,green:stats.greencut,band:cfg.band,rich:stats.rich}
  }finally{cfg=savedCfg;grid=savedGrid}
 }
 function screenVegetation(P,H,accept,blocked,support,slopes,grades,summary,check,force){
  const {g,top,colors,greenSum,signal}=P,{n,s,w,h}=g
  const {tagged}=P.survey
  const {classic,crowns,guide,band,rich}=check
  const suspect=g.vegetation=new Uint8Array(n)
  summary.vegRemoved=summary.protected=0
  for(let i=0;i<n;i++){
   if(!accept[i]||force[i])continue
   const grade=grades[i],spread=top[i]-P.z[i]
   const tol=Math.max(.085,band*1.65)+Math.min(.24,s*grade*.29)
   const rise=guide?H[i]-guide[i]:NaN
   const over=rise>tol
   const leafy=cfg.rgb&&colors[i]&&greenSum[i]>clamp(check.green*.85,.075,.15)
   const rough=spread>Math.max(.17,band*1.85)+s*grade*1.22
   const prior=rich&&tagged[i]>0
   const rejected=!isFiniteN(classic[i])
   if(!rejected&&!over)continue
   if(!rich&&!leafy&&!crowns[i]&&!(over&&rough&&slopes[i]>=4))continue
   // A label alone is insufficient. It must occur on a coherent surface
   // at the same height, with nearby corroboration and no isolated jump.
   const x=i%w,y=i/w|0
   let anchored=0,near=0
   for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
    if(!u&&!v||x+u<0||x+u>=w||y+v<0||y+v>=h)continue
    const j=i+v*w+u
    if(Math.abs(H[j]-H[i])>tol+Math.min(1.15,grade+.16)*Math.hypot(u,v)*s)continue
    near++
    if(tagged[j])anchored++
   }
   const labelledBank=prior&&anchored>=2&&near>=3&&(!rough||anchored>=4)&&
      Math.abs(P.survey.mean[i]-P.z[i])<tol*1.8+.92*grade*s
   if(labelledBank){summary.protected++;continue}
   // An isolated low return beneath a tall canopy can also pull the
   // interpolated ground down. Require an independent height check.
   if(rich&&rejected&&!prior&&rise< -tol*1.9&&(rough||leafy||!near)&&anchored<2){
    suspect[i]=3;accept[i]=0;blocked[i]=6;summary.vegRemoved++;continue
   }
   if(isFiniteN(rise)&&rise<=tol*.7&&!crowns[i])continue
   if(!rich&&!over&&!crowns[i]&&near>=2&&slopes[i]<4)continue
   const smooth=near>=5&&support[i]>=2&&slopes[i]===2&&!rough
   if(smooth&&!over&&!crowns[i]||smooth&&anchored>=3&&rise<tol*2){summary.protected++;continue}
   if(!crowns[i]&&!(over&&!prior)&&!(rejected&&(leafy||rough||signal[i]||slopes[i]>=8)))continue
   if(!over&&!rich&&!crowns[i]&&!rough&&support[i]>=2)continue
   if(!over&&!crowns[i]&&!rough&&grade>.16&&support[i]&&slopes[i]<4)continue
   suspect[i]=rough||signal[i]&2?2:1
   accept[i]=0;blocked[i]=6;summary.vegRemoved++
  }
 }
 // A cross-section across a raised carriageway resembles one across a
 // building. Look along the same measured surface before filling a gap.
 function restoreRoads(P,H,accept,blocked,grades,check,summary){
  const {g,foot,count,top,greenSum,colors,signal,survey}=P
  const {w,h,n,s}=g
  const road=g.roads=new Uint8Array(n)
  summary.road=0
  const pavement=g.pavement=new Uint8Array(n)
  const tag=survey.tagged,flat=new Uint8Array(n),seen=new Uint8Array(n)
  const stack=new Int32Array(n)
  const band=clamp(.072+.14*s,.105,.22),link=.048+.18*s
  const colour=clamp(.73*check.green,.06,.105)
  for(let i=0;i<n;i++){
   if(foot[i]!==1||count[i]<2||!isFiniteN(H[i])||!isFiniteN(P.z[i])||g.vegetation[i])continue
   if(cfg.rgb&&colors[i]&&greenSum[i]>colour||signal[i]&2||top[i]-P.z[i]>band)continue
   if(Math.abs(H[i]-P.z[i])>band)continue
   // In a classified survey a ground tag must also agree with the
   // independently screened low surface. No invented height is used.
   const agrees=tag[i]>=Math.max(2,.52*count[i])&&
    Math.abs(H[i]-survey.mean[i])<band&&
    (Math.abs(H[i]-check.classic[i])<band*1.6||Math.abs(H[i]-check.guide?.[i])<band*1.6)
   flat[i]=agrees?2:1
  }
  const offsets=[-1,1,-w,w]
  const rays=[]
  for(let a=0;a<16;a++){
   const theta=a*Math.PI/16
   rays.push([Math.cos(theta),Math.sin(theta)])
  }
  const radius=clamp(Math.ceil(10/s),6,80)
  // Count contiguous inliers on a straight run. A long axis plus
  // support across the strip distinguishes a road from a single line.
  function along(i,x,y,u,v,through){
   let span=0,votes=0,breadth=0,ground=0
   const wide=Math.max(1,Math.round(.65/s)),ax=Math.round(-v*wide),ay=Math.round(u*wide)
   for(let sign=-1;sign<=1;sign+=2){
    let j=i,run=0
    for(let k=1;k<=radius;k++){
     const a=x+sign*Math.round(k*u),b=y+sign*Math.round(k*v)
     if(a<0||a>=w||b<0||b>=h)break
     const m=b*w+a
     if(m===j)continue
     if(!flat[m]||Math.abs(H[m]-H[j])>link*(Math.abs(m-j)>w||Math.abs(m-j)===w-1?1.42:1))break
     if(Math.abs(H[m]-H[i])>.085+.15*k*s)break
     if(flat[m]===2)votes++
     if(accept[m])ground++
     for(let side=-1;side<=1;side+=2){
      const c=a+side*ax,d=b+side*ay,p=c+d*w
      if(c>=0&&c<w&&d>=0&&d<h&&flat[p]&&Math.abs(H[p]-H[m])<.075+.13*s*wide)breadth++
     }
     run=k;j=m
    }
    if(run*s<1.2)return false
    span+=run
   }
   return span*s>=12&&breadth>=span*.68&&
    (check.rich?votes>=span*.53:through||ground>=span*.14)
  }
  for(let start=0;start<n;start++){
   if(!flat[start]||seen[start])continue
   let length=1,xmin=w,xmax=0,ymin=h,ymax=0,verified=0,existing=0,missing=0,touch=0
   stack[0]=start;seen[start]=1
   for(let a=0;a<length;a++){
    const i=stack[a],x=i%w,y=i/w|0
    xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y)
    if(flat[i]===2)verified++
    if(accept[i])existing++
    if(blocked[i]===1)missing++
    for(const off of offsets){
     const j=i+off
     if(j<0||j>=n||off===1&&x===w-1||off===-1&&!x)continue
     if(Math.abs(H[j]-H[i])>link||!isFiniteN(H[j]))continue
     if(!flat[j]){if(accept[j]&&grades[j]<.35)touch++;continue}
     if(!seen[j]){stack[length++]=j;seen[j]=1}
    }
   }
   const lengthM=Math.hypot(xmax-xmin,ymax-ymin)*s
   if(!missing||lengthM<13||length*s*s<18)continue
   // Require confirmed ground or, for unlabelled scans, a long strip
   // leading into ground. A disconnected, flat roof is insufficient.
   const through=lengthM>=24&&lengthM*lengthM>4*length*s*s&&((xmin<=1&&xmax>=w-2)||(ymin<=1&&ymax>=h-2))
   if(check.rich?verified<length*.45:!through&&(existing<length*.08||touch*s<1.5&&lengthM*lengthM<3.5*length*s*s))continue
   for(let a=0;a<length;a++){
    const i=stack[a]
    if(accept[i]||blocked[i]!==1||check.rich&&flat[i]!==2)continue
    const x=i%w,y=i/w|0
    for(const [u,v] of rays)if(along(i,x,y,u,v,through)){road[i]=1;break}
   }
   // Permit short turns and the last strip along a kerb only where
   // supported by a recovered run, never crossing a vertical break.
   for(let pass=1;pass<=Math.min(6,Math.ceil(1.3/s));pass++){
    let added=0
    for(let a=0;a<length;a++){
     const i=stack[a]
     if(road[i]||accept[i]||check.rich&&flat[i]!==2||blocked[i]===2)continue
     const x=i%w,y=i/w|0
     let same=0,ground=0
     for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
      if(!u&&!v||x+u<0||x+u>=w||y+v<0||y+v>=h)continue
      const j=i+u+w*v
      if(!flat[j]||Math.abs(H[j]-H[i])>link)continue
      if(road[j]&&road[j]<=pass)same++
      if(accept[j])ground++
     }
     if(same>=3||same>=1&&same+ground>=4){road[i]=pass+1;added++}
    }
    if(!added)break
   }
   for(let a=0;a<length;a++){
    const i=stack[a]
    pavement[i]=1
    if(road[i]){accept[i]=1;road[i]=1;summary.road++}
   }
  }
 }

 function classifySurvey(P,stats){
  const {g,z,signal,labels,veg}=P,{n,w,h,s,region}=g
  const summary=g.zoneStats={flat:0,rolling:0,steep:0,prior:0,rejected:0,estimated:0,edges:0,stepCells:0,excludedPoints:0,
   methods:[0,0,0,0],accepted:[0,0,0,0],points:[0,0,0,0]}
  note(34,'Checking foliage and the earlier ground labels')
  const vegetationCheck=canopyScreen(P)
  note(36,'Tracing low returns across four section directions')
  const {out:H,grades,support,blocked,checked,lines,aspectPairs,slopes}=traceSections(P)
  summary.profiles=lines;summary.aspectPairs=aspectPairs;summary.supported=checked
  const accept=new Uint8Array(n),risk=new Uint8Array(n)
  const trace=blocked.slice()
  g.excluded=new Uint8Array(n)
  P.observed=P.raw.z
  for(let i=0;i<n;i++){
   if(P.foot[i]===1){
    summary.methods[region[i]]++
    if(region[i]===1)summary.flat++
    if(region[i]===2)summary.rolling++
    if(region[i]===3)summary.steep++
   }
   if(!isFiniteN(H[i])||blocked[i])continue
   const x=i%w,y=i/w|0
   let noisy=0,total=0,low=0,high=0
   for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
    if(!u&&!v||x+u<0||x+u>=w||y+v<0||y+v>=h)continue
    const j=i+v*w+u
    if(!isFiniteN(H[j]))continue
    const e=H[i]-H[j]
    total++;if(support[j]<2)noisy++
    if(e>Math.max(.16,.24*s))low++
    if(e< -Math.max(.16,.24*s))high++
   }
   risk[i]=signal[i]&&support[i]<2&&low>=2&&noisy>=total*.38?2:support[i]<2&&noisy>=3&&low>high+1?1:0
   if(low>=5&&!high&&!support[i]&&signal[i])blocked[i]=3
  }
  // A local minimum surrounded by much higher, discontinuous returns
  // can be a bad observation. Do not spread it into any filter.
  const ok=i=>i>=0&&i<n&&!blocked[i]&&isFiniteN(H[i])
  // Flat: departure from opposing low neighbours at increasing distances.
  // A consistent incline cancels out of the second difference.
  note(37,'Flat areas · checking curvature at several scales')
  const axes=[1,w,w+1,w-1]
  for(let i=0;i<n;i++){
   if(region[i]!==1||!ok(i))continue
   const x=i%w,y=i/w|0,p=g.bank[1]
   let raised=0,pit=0,fits=0
   const max=Math.min(64,Math.ceil(p.window/s))
   for(let k=1;k<=max;k*=2){
    let high=0,low=0,pairs=0
    for(let u=0;u<4;u++){
     if(u!==1&&(x<k||x+k>=w)||u!==0&&(y<k||y+k>=h))continue
     const d=axes[u]*k
     if(!ok(i-d)||!ok(i+d))continue
     const a=H[i-d],b=H[i+d],delta=H[i]-(a+b)*.5
     const cut=p.band*(signal[i]?1.45:1.9)+s*k*(u>1?.086:.065)
     pairs++
     if(delta>cut&&H[i]>Math.max(a,b)+cut*.32)high++
     else if(delta< -cut)low++
    }
    if(high>=2)raised++;if(low>=3)pit++
    if(pairs>=2&&!low&&!high)fits++
   }
   if(risk[i]===2&&(!fits||raised)||raised>=2&&risk[i]||pit>=2&&!support[i]&&P.count[i]<3)continue
   if(raised>=3&&!fits&&support[i]<2)continue
   if(!support[i]&&risk[i]&&grades[i]>p.slope*1.4)continue
   accept[i]=1
  }
  // Undulating: relax a flexible grid upwards against the low envelope.
  // Tension between neighbouring nodes bridges small raised clusters.
  // Missing observations, section exclusions and water cannot be anchors.
  note(39,'Undulating areas · fitting a flexible surface')
  const soft=g.bank[2]
  let cloth=H.slice(),next=cloth.slice()
  const nodes=[]
  for(let i=0;i<n;i++)if((region[i]===2||region[i]===0)&&ok(i))nodes.push(i)
  const tension=.35+.4*soft.smooth
  for(let pass=0;pass<12;pass++){
   const step=pass<3?Math.max(1,Math.min(6,Math.floor(soft.window/(s*5)))):1
   for(let t=0;t<nodes.length;t++){
    const i=nodes[t],x=i%w,y=i/w|0
    let v=0,num=0
    for(let u=0;u<4;u++){
     if(u!==1&&(x<step||x+step>=w)||u!==0&&(y<step||y+step>=h))continue
     const d=axes[u]*step
     if(!ok(i-d)||!ok(i+d))continue
     const L=cloth[i-d],R=cloth[i+d]
     if(Math.abs(L-R)>2.8*step*soft.slope*s+.16)continue
     v+=(L+R)/2;num++
    }
    next[i]=!num?H[i]:Math.min(H[i],cloth[i]*(1-tension)+tension*v/num+soft.band*.12)
   }
   const tmp=cloth;cloth=next;next=tmp
  }
  for(let t=0;t<nodes.length;t++){
   const i=nodes[t],p=settingsAt(i)
   const residual=H[i]-cloth[i]
   if(residual>p.band*(risk[i]?1.3:2.2)&&support[i]<2)continue
   if(risk[i]===2&&!support[i]||!region[i]&&!support[i]&&signal[i]&&i>w&&i<n-w-1&&i%w&&i%w<w-1)continue
   accept[i]=1
  }
  // Hilly: create a triangular irregular network of supported lows, then
  // insert candidates only if the distance to a facet and the angle to
  // its closest vertex are plausible. Re-triangulate at finer spacing.
  note(41,'Hills · densifying a network of low ground triangles')
  const hill=g.bank[3],seed=new Uint8Array(n),hit=new Uint8Array(n)
  const start=clamp(Math.round(hill.window/(s*1.7)),3,18)
  function triangle(a,b,c,span){
   if(a<0||b<0||c<0)return
   const x=a%w,y=a/w|0,u=b%w-x,v=(b/w|0)-y,r=c%w-x,t=(c/w|0)-y
   const det=u*t-v*r
   if(Math.abs(det)<1)return
   const L=H[b]-H[a],R=H[c]-H[a]
   const gx=(L*t-R*v)/det,gy=(R*u-L*r)/det
   const incline=Math.hypot(gx,gy)/s
   if(incline>hill.slope*1.35)return
   const norm=Math.sqrt(1+incline*incline)
   for(let q=Math.min(0,v,t);q<=Math.max(0,v,t);q++)for(let p=Math.min(0,u,r);p<=Math.max(0,u,r);p++){
    const i=x+p+(y+q)*w
    if(region[i]!==3||!ok(i)||seed[i])continue
    const B=(p*t-q*r)/det,C=(q*u-p*v)/det
    if(B<-.00001||C<-.00001||B+C>1.00001)continue
    hit[i]=1
    const residual=(H[i]-H[a]-p*gx-q*gy)/norm
    const closest=Math.sqrt(Math.min(p*p+q*q,(p-u)**2+(q-v)**2,(p-r)**2+(q-t)**2))*s
    const tangent=risk[i]?.16:Math.min(.62,.22+hill.slope*.23)
    const tol=hill.band*(risk[i]?1:1.7)+Math.min(.45,s*span*.045)
    if(Math.abs(residual)>tol||Math.abs(residual)>closest*tangent+hill.band*.42)continue
    if(risk[i]===2&&residual>hill.band*.45)continue
    accept[i]=1
   }
  }
  if(summary.steep)for(let span=start;;span=Math.max(1,Math.floor(span/2))){
   const cols=Math.ceil(w/span),rows=Math.ceil(h/span)
   const sites=new Int32Array(cols*rows).fill(-1)
   for(let by=0;by<rows;by++)for(let bx=0;bx<cols;bx++){
    let best=Infinity,idx=-1,owned=false
    const y0=by*span,x0=bx*span
    for(let y=y0;y<Math.min(h,y0+span);y++)for(let x=x0;x<Math.min(w,x0+span);x++){
     const i=x+w*y
     if(region[i]===3)owned=true
     if(!ok(i)||risk[i]||!support[i])continue
     if(span!==start&&!seed[i]&&!accept[i]&&!(support[i]>=3&&!hit[i]))continue
     const score=H[i]+(Math.abs(x-x0-span*.5)+Math.abs(y-y0-span*.5))*s*.035
     if(score<best){best=score;idx=i}
    }
    if(idx<0)continue
    sites[by*cols+bx]=idx
    if(owned&&region[idx]===3)seed[idx]=accept[idx]=1
   }
   for(let j=0;j<sites.length;j++){
    if(j<cols||j%cols===0)continue
    const a=sites[j-cols-1],b=sites[j-cols],c=sites[j-1],d=sites[j]
    if(a<0||d<0||b>=0&&c>=0&&Math.abs(H[b]-H[c])<Math.abs(H[a]-H[d])){
     triangle(a,b,c,span);triangle(d,c,b,span)
    }else{triangle(a,b,d,span);triangle(a,d,c,span)}
   }
   for(let i=0;i<n;i++)if(region[i]===3&&accept[i])seed[i]=1
   if(span<=2)break
  }
  // A supported ridge may stand above a coarse triangle. Exterior
  // shoulders are accepted only with section support or a local fit.
  for(let i=0;i<n;i++){
   if(region[i]!==3||!ok(i)||accept[i])continue
   const edge=i<w||i>=n-w||i%w===0||i%w===w-1
   if(!risk[i]&&(support[i]>=2||!hit[i]&&support[i]||!hit[i]&&(!signal[i]||edge)&&grades[i]<hill.slope))accept[i]=1
  }
  // Outside rows have no opposing profile on one side. Keep cells with
  // adjacent support along the boundary, including inclined edges.
  for(let i=0;i<n;i++)if(!accept[i]&&ok(i)){
   const x=i%w,y=i/w|0
   if(x>1&&x<w-2&&y>1&&y<h-2)continue
   let valid=0
   for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
    if(!u&&!v||x+u<0||x+u>=w||y+v<0||y+v>=h)continue
    const j=i+u+v*w
    if(ok(j)&&Math.abs(H[i]-H[j])<=s*Math.hypot(u,v)*Math.max(.35,settingsAt(i).slope)+.14)valid++
   }
   if(valid>=2)accept[i]=1
  }
  if(cfg.sectionCheck){
  // Check remaining elevated fragments, including clusters at a survey
  // edge. Require multiple independent lower neighbours, a discontinuity
  // and no supported approach from the surroundings. A one-sided bank
  // remains connected to its own terrace.
  const seen=new Uint8Array(n),ids=new Int32Array(n),reject=new Uint8Array(n)
  const maxCells=Math.max(12,Math.ceil(180/(s*s)))
  for(let start=0;start<n;start++){
   if(!accept[start]||seen[start])continue
   let tail=1,greens=0
   ids[0]=start;seen[start]=1
   for(let b=0;b<tail;b++){
    const i=ids[b],x=i%w,y=i/w|0
    if(signal[i])greens++
    for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
     if(x+u<0||x+u>=w||y+v<0||y+v>=h)continue
     const j=i+v*w+u
     if(seen[j]||!accept[j])continue
     if(Math.abs(H[j]-H[i])>Math.max(.38,.86*s)*(u&&v?1.42:1))continue
     seen[j]=1;ids[tail++]=j
    }
   }
   if(tail>maxCells)continue
   let below=0,above=0,near=0,dirs=0
   for(let b=0;b<tail;b+=Math.max(1,Math.floor(tail/40))){
    const i=ids[b],x=i%w,y=i/w|0
    for(let d=0;d<8;d++){
     const u=[1,0,-1,0,1,-1,-1,1][d],v=[0,1,0,-1,1,1,-1,-1][d]
     for(let k=1;k<=Math.min(50,Math.ceil(13/s));k++){
      if(x+u*k<0||x+u*k>=w||y+v*k<0||y+v*k>=h)break
      const j=i+k*(u+v*w)
      if(P.foot[j]>1)break
      if(!accept[j])continue
      if(k===1&&Math.abs(H[i]-H[j])<Math.max(.4,s*1.23))break
      const delta=H[i]-H[j],lim=.46+Math.hypot(u,v)*s*k*(region[i]===3?.7:.29)
      if(delta>lim){below++;dirs|=1<<d}
      else if(delta< -lim)above++
      else near++
      break
     }
    }
   }
   if(below>Math.max(1,above*2+near*.76)&&((dirs&(dirs-1))||greens>tail*.4)){
    for(let b=0;b<tail;b++)reject[ids[b]]=1
   }
  }
  for(let i=0;i<n;i++)if(reject[i]){accept[i]=0;blocked[i]=5}

  }
  const force=new Uint8Array(n)
  if(cfg.crest||cfg.edits.some(e=>e[4]==='crest')){
   if(cfg.crest)force.fill(1)
   editCells(g,(i,t)=>{if(t==='crest')force[i]=1})
  }
  note(43,'Filtering low and high vegetation while keeping supported banks')
  screenVegetation(P,H,accept,blocked,support,slopes,grades,summary,vegetationCheck,force)
  note(44,'Following continuous roads and hard surfaces')
  restoreRoads(P,H,accept,blocked,grades,vegetationCheck,summary)
  // One joined set of real candidates, followed by the original survey
  // point pass. No interpolated point is ever added to LAS exports.
  for(let i=0;i<n;i++){
   if(!isFiniteN(z[i]))continue
   if(!accept[i]&&force[i]&&ok(i)&&support[i]>=2&&!risk[i])accept[i]=1
   if(!accept[i]){
    g.excluded[i]=blocked[i]||4;summary.rejected++
    if(labels[i])summary.prior++
    z[i]=NaN;labels[i]=0
   }else summary.accepted[region[i]]++
  }
  const plane=fit(g,z,P.dx,P.dy,2)
  for(let i=0;i<n;i++)if(accept[i]){
   // Stay on the observed lower surface, including at narrow crests.
   const center=z[i]-P.dx[i]*plane.gx[i]-P.dy[i]*plane.gy[i]
   const band=settingsAt(i).band
   plane.out[i]=center+clamp(plane.out[i]-center,-band*.24,band*.24)
  }
  Object.assign(g,plane,{veg,labels,greencut:stats.greencut,risk,signal})
  summary.spans=trace.reduce((c,m)=>c+(m===1),0)
 }
 function trialPoint(x,y,z,i,cl,ex,early){
  if(i<0||!isFiniteN(grid.out[i])||blocked(cl)||early&&cl!==2)return false
  const {l,t,w,s,gx,gy,out}=grid,band=settingsAt(i).band
  if(grid.wallBand?.[i])return Math.abs(z-out[i])<=grid.wallBand[i]
  const residual=z-out[i]-((x-l)/s-i%w)*gx[i]-((t-y)/s-(i/w|0))*gy[i]
  const leafy=cfg.rgb&&ex>grid.greencut
  const above=leafy&&cl!==2?(grid.signal[i]&2?.36:grid.region[i]===1?.5:.65):1
  return residual>=-band&&residual<=band*above
 }
 // Choose a supported, representative fall line and perpendicular
 // transect for visual verification, independent of the fitting step.
 function autoSections(P,dtm,mask,review){
  const {n,s,w,h,t,l}=P.g,{east,south,side,W}=P.aspect
  let best=-1,chosen
  const R=clamp(Math.round(18/s),4,65)
  const stride=clamp(Math.round(Math.sqrt(n/6500)),1,24)
  const ok=i=>mask[i]===1||mask[i]===5
  for(let y=1;y<h-1;y+=stride)for(let x=1;x<w-1;x+=stride){
   const i=y*w+x,k=(y/side|0)*W+(x/side|0)
   if(!ok(i))continue
   let a=east[k],b=south[k]
   const grade=Math.hypot(a,b)
   if(grade>1.65)continue
   const flat=grade<.02
   if(flat){a=1;b=0}else{a/=-grade;b/=-grade}
   let hits=0,total=0,good=0
   for(let u=-5;u<=5;u++){
    const d=R*u/5
    for(let dir=0;dir<2;dir++){
     const X=Math.round(x+d*(dir?-b:a)),Y=Math.round(y+d*(dir?a:b))
     if(X<0||X>=w||Y<0||Y>=h)continue
     const j=X+w*Y
     if(!mask[j])continue
     total++
     if(ok(j))hits++
     if(!dir&&Math.abs(dtm[j]-dtm[i]+d*grade*s)<.25+s*Math.abs(d)*.14)good++
    }
   }
   const score=total+hits*.55+good*.8+Math.min(.55,grade)*13
   if(score>best&&total>=10&&hits>=5){best=score;chosen={x,y,a,b,flat}}
  }
  if(!chosen)return null
  const {x,y,a,b,flat}=chosen
  function strip(u,v){
   const points=[]
   for(let j=-R;j<=R;j++){
    const X=Math.round(x+u*j),Y=Math.round(y+v*j),k=X+w*Y
    if(X<0||Y<0||X>=w||Y>=h||!mask[k]){points.push(null);continue}
    const shift=cfg.origin[2],base=review.avg[k]
    points.push([dtm[k]+shift,isFiniteN(base)?base+shift:null,ok(k)?1:0])
   }
   return points
  }
  return {flat,x:x/(w-1),y:y/(h-1),a,b,dx:R/(w-1),dy:R/(h-1),length:2*R*s,
   e:l+x*s+cfg.origin[0],n:t-y*s+cfg.origin[1],along:strip(a,b),cross:strip(-b,a)}
 }

 async function read(fn,begin,end,drain,status){
  const sending=!!drain
  let last=-1
  function progress(t){
   const p=Math.floor(begin+(end-begin)*t)
   if(p!==last){last=p;note(p,status||(sending?'Exporting points':begin<35?'Reading low returns':'Selecting ground'))}
  }
  if(source.las){
   const {offset,n,stride,scale,shift,modern,rgb}=source.las
   const batch=Math.max(1,Math.floor(4194304/stride))
   for await(const [page,fraction] of lasBlocks(offset,n,stride,batch)){
    const v=new DataView(page)
    for(let j=0;j<v.byteLength;j+=stride){
     const flags=v.getUint8(j+15),cl=modern?v.getUint8(j+16):flags&31
     if(flags&(modern?4:128)||cl===7||cl===18)continue
     const x=v.getInt32(j,true)*scale[0]+shift[0],y=v.getInt32(j+4,true)*scale[1]+shift[1],z=v.getInt32(j+8,true)*scale[2]+shift[2]
     if(!isFiniteN(x+y+z))continue
     const k=j+rgb,ex=rgb?green(v.getUint16(k,true),v.getUint16(k+2,true),v.getUint16(k+4,true)):NaN
     const echo=v.getUint8(j+14),last=modern?echo>>4:(echo>>3)&7
     fn(x,y,z,cl,ex,last>1&&(echo&(modern?15:7))<last,v,j)
    }
    if(sending)await drain()
    progress(fraction)
   }
  }else if(source.blob){
   const o=cfg.origin,reader=source.blob.stream().pipeThrough(new TextDecoderStream()).getReader()
   let tail='',used=0
   for(;;){
    const {done,value}=await reader.read()
    const rows=(tail+(value||'')).split(/\r?\n/);tail=done?'':rows.pop()
    for(const line of rows){
     const p=line.trim().split(/[,\s;]+/,8)
     if(p.length<3||!p[0]||!p[1]||!p[2])continue
     const x=+p[0]-o[0],y=+p[1]-o[1],z=+p[2]-o[2]
     const j=source.ext==='pts'&&p.length>=7?4:3
     const ex=p.length>=j+3?green(+p[j],+p[j+1],+p[j+2]):NaN
     if(isFiniteN(x+y+z))fn(x,y,z,0,ex,false,p,j)
    }
    if(sending)await drain()
    if(done)break
    used+=value.length;progress(Math.min(1,used/source.blob.size))
   }
  }else for(let k=0;k<source.arrays.length;k++){
   const a=source.arrays[k]
   const c=source.colors?.[k]
   for(let i=0;i+2<a.length;i+=3){
    if(isFiniteN(a[i]+a[i+1]+a[i+2]))fn(a[i],a[i+1],a[i+2],0,c?green(c[i],c[i+1],c[i+2]):NaN,false,c,i)
    if(sending&&i%150000===149997)await drain()
   }
   if(sending)await drain()
   progress((k+1)/source.arrays.length)
  }
 }
 async function bounds(){
  let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
  total=0
  if(source.blob&&source.ext==='las'){
   const v=new DataView(await source.blob.slice(0,375).arrayBuffer())
   if(v.byteLength<227||v.getUint32(0)!==0x4c415346)throw Error('Invalid LAS header.')
   const offset=v.getUint32(96,true),stride=v.getUint16(105,true),fmt=v.getUint8(104)
   const n=v.getUint32(107,true)||(v.byteLength>=375?Number(v.getBigUint64(247,true)):0)
   if(!n||fmt>10||stride<(fmt>5?30:20)||offset+stride*n>source.blob.size)throw Error('Use a complete, uncompressed LAS file.')
   const rgb=({2:20,3:28,5:28,7:30,8:30,10:30})[fmt]||0
   if(rgb&&rgb+6>stride)throw Error('Incomplete LAS colour record.')
   source.las={offset,n,stride,rgb,fmt,encoding:v.getUint16(6,true),xyzOffset:[155,163,171].map(i=>v.getFloat64(i,true)),modern:fmt>=6,scale:[131,139,147].map(i=>v.getFloat64(i,true)),shift:[155,163,171].map((i,k)=>v.getFloat64(i,true)-cfg.origin[k])}
   total=n
   l=v.getFloat64(187,true)-cfg.origin[0];r=v.getFloat64(179,true)-cfg.origin[0]
   b=v.getFloat64(203,true)-cfg.origin[1];t=v.getFloat64(195,true)-cfg.origin[1]
  }else await read((x,y,z)=>{total++;l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y)},1,9)
  if(total<9||!(r>l&&t>b&&isFiniteN(r+l+t+b)))throw Error('Open a cloud with points spread across both X and Y.')
  const spacing=Math.sqrt((r-l)*(t-b)/total)
  const target=Math.max(.05,Math.min(1000,Math.max(spacing*1.22,Math.min(1.45,spacing*3.3))),Math.sqrt((r-l)*(t-b)/cfg.cap),Math.max(r-l,t-b)/15990)
  const unit=target<.25?.025:target<1?.05:target<2.5?.25:target<10?.5:1
  const suggest=round(Math.ceil(target/unit)*unit,3)
  let s=cfg.smart&&!cfg.locks?.cell?suggest:cfg.cell,w,h
  if(previewing){
   fullCell=s
   if(source.las&&total>3000000)sampled=true
   const a=(r-l)*(t-b)
   const coarse=Math.max(s,Math.sqrt(a/Math.min(cfg.cap,source.las&&total>9000000?65000:265000)),Math.max(r-l,t-b)/2040)
   if(coarse>s){s=Math.ceil(coarse*100)/100;sampled=true}
  }
  function size(){w=Math.ceil((r-l)/s)+1;h=Math.ceil((t-b)/s)+1}
  size()
  if(w*h>cfg.cap||Math.max(w,h)>16000){
   let next=s
   do{
    next=Math.ceil(Math.max(next*1.02,next*Math.sqrt(w*h/cfg.cap),next*Math.max(w,h)/16000)*100)/100
    if(!isFiniteN(next))throw Error('Invalid extent. Check file coordinates.')
    s=next;size()
   }while(w*h>cfg.cap||Math.max(w,h)>16000)
   if(!cfg.auto)throw Error('This grid is too large. Use '+s.toFixed(2)+' m cells or turn on automatic sizing.')
  }
  if(w<3||h<3)throw Error('Choose a smaller grid size for this narrow survey.')
  return {l,t,s,w,h,n:w*h,suggest}
 }

 function percentile(a,p,fallback){
  if(!a.length)return fallback
  a.sort((x,y)=>x-y)
  return a[Math.floor((a.length-1)*p)]
 }
 // Noise tests produce acceptance bounds, never replacement elevations. The
 // same bounds are applied to the DTM inputs, point views and later exports.
 function noiseLimits(g,reference,extreme,side,after){
  const {n,w,h,s}=g
  const limit=new Float32Array(n).fill(side*Infinity)
  const row=new Float64Array(8),dev=new Float64Array(8)
  function median(a,k){
   for(let j=1;j<k;j++){
    const v=a[j];let p=j
    while(p&&a[p-1]>v){a[p]=a[p-1];p--}
    a[p]=v
   }
   return (a[(k-1)>>1]+a[k>>1])*.5
  }
  const offsets=[-1,1,-w,w,-w-1,w+1,-w+1,w-1]
  for(let i=0;i<n;i++){
   const edge=extreme[i]
   if(!isFiniteN(edge))continue
   if(after&&(g.roads?.[i]||g.wallBand?.[i]||g.repairs?.[i]||g.restored?.[i]))continue
   const x=i%w,y=i/w|0
   let k=0
   for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
    if(!(a||b)||x+a<0||x+a>=w||y+b<0||y+b>=h)continue
    const v=reference[i+a+b*w]
    if(isFiniteN(v))row[k++]=v
   }
   // Don't guess at sparse margins. Width is in metres and grows with
   // local relief, so an ordinary grade does not look like a pit.
   if(k<5)continue
   const m=median(row,k)
   const floor=after?Math.max(.052,Math.min(.28,.035+s*.034),settingsAt(i).band*.58):Math.max(.21,Math.min(1.25,.14+s*.17))
   const delta=side*(edge-m)
   if(delta<=floor)continue
   let near=0
   for(let j=0;j<k;j++){
    dev[j]=Math.abs(row[j]-m)
    if(side*(edge-row[j])<=floor*.65)near++
   }
   if(near>=2)continue
   const tol=Math.max(floor,4.6*median(dev,k))
   if(delta<=tol)continue
   // A cross-section through the candidate may support a thin crest or a
   // change of grade even when most surrounding cells are on another level.
   let supported=false
   if(x>0&&x<w-1&&y>0&&y<h-1)for(let j=0;j<8;j+=2){
    const a=reference[i+offsets[j]],b=reference[i+offsets[j+1]]
    if(isFiniteN(a+b)&&Math.abs(edge-(a+b)*.5)<=tol){supported=true;break}
   }
   if(!supported)limit[i]=m+side*tol
  }
  return limit
 }
 async function scanNoise(g){
  // Two extrema per side limit the influence of a single bad return in
  // a neighbouring cell. Space is bounded by the grid, not file size.
  const f=v=>new Float32Array(g.n).fill(v)
  const lo=f(Infinity),lo2=f(Infinity),hi=f(-Infinity),hi2=f(-Infinity),count=new Uint8Array(g.n)
  await read((x,y,z,cl,ex,early)=>{
   if(blocked(cl)||early&&cl!==2)return
   const i=cell(x,y)
   if(i<0)return
   if(count[i]<4)count[i]++
   if(z<lo[i]){lo2[i]=lo[i];lo[i]=z}else if(z<lo2[i])lo2[i]=z
   if(z>hi[i]){hi2[i]=hi[i];hi[i]=z}else if(z>hi2[i])hi2[i]=z
  },10,20,null,'Detecting isolated high and low points')
  for(let i=0;i<g.n;i++)if(count[i]<4){lo2[i]=lo[i];hi2[i]=hi[i]}
  const min=noiseLimits(g,lo2,lo,-1,false),max=noiseLimits(g,hi2,hi,1,false)
  for(let i=0;i<g.n;i++){
   // Preserve clustered upper returns such as narrow trees and poles.
   if(count[i]>=4&&hi[i]-hi2[i]<.14)max[i]=Infinity
   if(min[i]>=max[i]){min[i]=-Infinity;max[i]=Infinity}
  }
  g.sourceNoise={min,max}
 }
 function rawOutlier(g,i,z,cl,early){
  const r=g.sourceNoise
  return !!r&&!blocked(cl)&&(!early||cl===2)&&(z<r.min[i]||z>r.max[i])
 }
 function groundCentre(g,i,x,y,z){
  return z-((x-g.l)/g.s-i%g.w)*g.gx[i]-((g.t-y)/g.s-(i/g.w|0))*g.gy[i]
 }
 async function checkGroundNoise(g){
  // Inspect only accepted returns. Bring them to cell centres along the
  // fitted tangent before comparing their levels with adjacent ground.
  const n=g.n,avg=new Float32Array(n),count=new Uint32Array(n)
  const lo=new Float32Array(n).fill(Infinity),hi=new Float32Array(n).fill(-Infinity)
  await read((x,y,z,cl,ex,early)=>{
   const i=cell(x,y)
   if(i<0||!classify(x,y,z,i,cl,ex,early))return
   const v=groundCentre(g,i,x,y,z)
   avg[i]+=(v-avg[i])/(++count[i])
   if(v<lo[i])lo[i]=v
   if(v>hi[i])hi[i]=v
  },47,61,null,'Classifying ground points')
  note(62,'Removing isolated ground spikes and pits before fitting the DTM')
  for(let i=0;i<n;i++)if(!count[i])avg[i]=NaN
  const min=noiseLimits(g,avg,lo,-1,true),max=noiseLimits(g,avg,hi,1,true)
  editCells(g,i=>{min[i]=-Infinity;max[i]=Infinity})
  g.groundNoise={min,max}
 }
 function groundOutlier(g,i,x,y,z){
  const r=g.groundNoise
  if(!r||r.min[i]===-Infinity&&r.max[i]===Infinity)return false
  const v=groundCentre(g,i,x,y,z)
  return v<r.min[i]||v>r.max[i]
 }

 async function profile(collect){
  const g=grid=await bounds(),{n,l,t,w,s,h}=g
  g.noise={before:0,after:0}
  if(collect&&cfg.noiseBefore)await scanNoise(g)
  const f=()=>new Float32Array(n),i32=()=>new Uint32Array(n)
  const z=f().fill(Infinity),dx=f(),dy=f(),next=f().fill(Infinity),x2=f(),y2=f(),top=f().fill(-Infinity)
  const count=i32(),labels=i32(),mean=f(),mx=f(),my=f(),greenSum=f(),colors=i32(),foot=new Uint8Array(n)
  const canopy=cfg.adaptive?new Uint8Array(n):null
  let used=0,rgb=0,groundLabels=0,high=0,valid=0
  await read((x,y,v,cl,ex,early)=>{
   const i=cell(x,y)
   if(i<0)return
   used++
   if(rawOutlier(g,i,v,cl,early)){g.noise.before++;return}
   if(cl===9){if(!foot[i])foot[i]=2;return}
   foot[i]=1
   if(canopy&&(cl>=3&&cl<=5||early&&cl!==2))canopy[i]=1
   if(v>top[i])top[i]=v
   if(isFiniteN(ex)){greenSum[i]+=ex;colors[i]++;rgb++}
   if(blocked(cl)||early&&cl!==2){high++;return}
   count[i]++;valid++
   if(cl!==2&&v>=next[i])return
   const u=(x-l)/s-i%w,b=(t-y)/s-Math.floor(i/w)
   if(cl===2)groundLabels++
   if(cl===2&&(cfg.prior||cfg.adaptive)){
    const k=++labels[i]
    mean[i]+=(v-mean[i])/k;mx[i]+=(u-mx[i])/k;my[i]+=(b-my[i])/k
   }
   if(v<z[i]){
    next[i]=z[i];x2[i]=dx[i];y2[i]=dy[i]
    z[i]=v;dx[i]=u;dy[i]=b
   }else if(v<next[i]){next[i]=v;x2[i]=u;y2[i]=b}
  },g.sourceNoise?21:10,32)
  skipped=total-used
  if(!valid)throw Error('No usable ground candidates. Check the point classes and survey extent.')
  const lowRef=cfg.adaptive?z.slice():null
  for(let i=0;i<n;i++){
   if(colors[i])greenSum[i]/=colors[i]
   if(!count[i]){z[i]=NaN;continue}
   const rawZ=z[i],rawX=dx[i],rawY=dy[i]
    if(labels[i]&&!cfg.adaptive){z[i]=mean[i];dx[i]=mx[i];dy[i]=my[i]}
   else if(count[i]>=5&&next[i]-z[i]>Math.max(.12,.16*s)&&isFiniteN(next[i])){
    // A singleton can be the edge of a bank. Keep it only when adjacent
    // original bottom returns corroborate it from separate cells.
    if(lowRef){
     const x=i%w,y=i/w|0
     let votes=0
     for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
      if(!a&&!b||x+a<0||x+a>=w||y+b<0||y+b>=h)continue
      const j=i+a+w*b
      if(count[j]&&Math.abs(lowRef[j]-rawZ)<Math.min(.35*(next[i]-rawZ),.08+.12*s))votes++
     }
     if(votes>=2){
      if(collect){next[i]=rawZ;x2[i]=rawX;y2[i]=rawY}
      continue
     }
    }
    z[i]=next[i];dx[i]=x2[i];dy[i]=y2[i]
   }
   // Reuse the second-return scratch space for the independent low seed.
   // Keep the second return only when the minimum looks isolated.
   if(collect&&(count[i]<4||!isFiniteN(next[i])||next[i]-rawZ<=Math.max(.06,Math.min(.15,s*.08)))){
    next[i]=rawZ;x2[i]=rawX;y2[i]=rawY
   }
  }
  const survey=cfg.adaptive&&collect?{mean,mx,my,tagged:labels}:null
    return {survey,canopy,raw:collect?{z:next,dx:x2,dy:y2}:null,g,z,dx,dy,top,count,labels:cfg.adaptive?i32():labels,greenSum,colors,foot,used,rgb,groundLabels,high}
 }
 function analyse(P){
  const {g,z,top,count,labels,greenSum,colors,foot,used,rgb,groundLabels,high}=P,{s,w,h,n}=g
  const slopes=[],rough=[],greens=[],runs=[],veg=P.veg=new Uint8Array(n)
  let cells=0,anchors=0,tall=0
  for(let i=0;i<n;i++)if(count[i]){
   cells++
   if(labels[i])anchors++
   if(colors[i]&&i%3===0)greens.push(greenSum[i])
  }
  const rich=anchors>Math.max(12,cells*.02)
  const greencut=clamp(percentile(greens,.6,.20),.095,.31)
  for(let i=0;i<n;i++){
   if(foot[i]!==1)continue
   const leafy=colors[i]&&greenSum[i]>greencut
   const spread=top[i]-z[i]
   if(!count[i]||spread>Math.max(1.35,s*.78)){veg[i]=leafy?3:2;tall++}
   else if(leafy)veg[i]=1
   if(i<w||i>=n-w||!count[i]||i%w===0||i%w===w-1)continue
   if(!rich&&veg[i]>=2)continue
   if(rich&&!(labels[i]&&labels[i-1]&&labels[i+1]&&labels[i-w]&&labels[i+w]))continue
   const a=z[i-1],b=z[i+1],c=z[i-w],d=z[i+w]
   if(!isFiniteN(a+b+c+d))continue
   const v=Math.hypot(a-b,c-d)/(2*s)
   if(v>2.5||!rich&&Math.abs((a+b+c+d)*.25-z[i])>.32*s+.075)continue
   slopes.push(v);rough.push(Math.abs((a+b+c+d)*.25-z[i]))
  }
  for(const step of [1,w]){
   const len=step===1?w:h
   for(let j=0;j<(step===1?h:w);j+=2){
    let r=0
    for(let k=0,i=step===1?j*w:j;k<=len;k++,i+=step){
     if(k<len&&(veg[i]>=2||!rich&&cfg.rgb&&veg[i]===1)&&!labels[i]){r++;continue}
     if(r>=2&&r<=Math.max(3,150/s))runs.push(r*s)
     r=0
    }
   }
  }
  const cover=tall/Math.max(cells,1),d=percentile(slopes,.95,.42),roughness=percentile(rough,.5,.035*s)
  const band=round(clamp(roughness*1.5+.045+.018*s,.045,Math.min(.34,.16+s*.1)),3)
  const width=clamp(percentile(runs,.78,Math.max(8,12*s)),Math.min(50,Math.max(5,6*s)),Math.max(45,5*s))
  const recommended={
   cell:g.suggest,slope:round(clamp(d*1.14+.065,.18,1.35)),
   band,window:round(Math.min(500,width)),
   fill:round(Math.min(100,Math.max(3*s,width*(cover>.25?1.8:1.1)))),
   smooth:roughness>.15*s||cover>.65?1:roughness>.018*s||cover>.15?.65:.33
  }
  if(cfg.smart)for(const key in recommended)if(!cfg.locks?.[key])cfg[key]=recommended[key]
  cfg.cell=s
  const params={}
  for(const k in recommended)params[k]=cfg[k]
  return {params,rich,used,rgb,groundLabels,anchors,high,greencut,cells,tall,noise:roughness,slope95:d,slopes:slopes.length,density:used/(cells*s*s),recommended}
 }

 function cell(x,y){
  const {l,t,w,h,s}=grid
  const u=Math.round((x-l)/s),v=Math.round((t-y)/s)
  return u>=0&&v>=0&&u<w&&v<h?u+v*w:-1
 }

 // Two directional sweeps extend the nearest known sample. Never commit these
 // provisional values directly to the exported elevation grid.
 function nearest(a,g){
  const {w,h,n}=g,ix=new Int32Array(n).fill(-1),d=new Float32Array(n).fill(Infinity)
  function take(i,j,x,y){
   const k=ix[j]
   if(k===-1)return
   const q=(k%w-x)**2+(Math.floor(k/w)-y)**2
   if(q<d[i]){ix[i]=k;d[i]=q}
  }
  for(let i=0;i<n;i++)if(isFiniteN(a[i])){d[i]=0;ix[i]=i}
  for(let pass=0;pass<2;pass++){
   const sign=pass?-1:1
   for(let j=0;j<n;j++){
    const i=pass?n-j-1:j,x=i%w,y=Math.floor(i/w),p=i-sign*w
    if(!d[i])continue
    if(x-sign>=0&&x-sign<w)take(i,i-sign,x,y)
    if(p<0||p>=n)continue
    take(i,p,x,y)
    if(x)take(i,p-1,x,y)
    if(x+1<w)take(i,p+1,x,y)
   }
  }
  return {ix,d}
 }
 // Weighted local plane at each supported cell centre. Fit using true XY
 // offsets so a slope does not bias the surface down to a cell corner.
 function fit(g,z,dx,dy,first){
  const {s,w,h,n}=g,out=new Float32Array(n).fill(NaN),gx=new Float32Array(n),gy=new Float32Array(n)

  for(let i=0;i<n;i++){
   if(!isFiniteN(z[i]))continue
   const zone=settingsAt(i),clip=zone.band+zone.slope*s
   const x=i%w,y=Math.floor(i/w)
   let N=0,X=0,Y=0,Z=0,XX=0,YY=0,XY=0,XZ=0,YZ=0
   for(let v=Math.max(-2,-y);v<=Math.min(2,h-y-1);v++)for(let u=Math.max(-2,-x);u<=Math.min(2,w-x-1);u++){
    const k=i+u+v*w
    if(!isFiniteN(z[k]))continue
    const a=u+dx[k],b=v+dy[k],c=z[k]-z[i],d2=a*a+b*b
    if(k!==i&&Math.abs(c)>clip*(1.3+Math.sqrt(d2)))continue
    const f=1/(1+d2)
    N+=f;X+=a*f;Y+=b*f;Z+=c*f;XX+=a*a*f;YY+=b*b*f;XY+=a*b*f;XZ+=a*c*f;YZ+=b*c*f
   }
   XX+=.0001-X*X/N;YY+=.0001-Y*Y/N;XY-=X*Y/N;XZ-=X*Z/N;YZ-=Y*Z/N
   const det=XX*YY-XY*XY
   let a=(XZ*YY-YZ*XY)/det,b=(YZ*XX-XZ*XY)/det
   const factor=Math.max(1,Math.sqrt(a*a+b*b)/(s*zone.slope*1.35))
   a/=factor;b/=factor
   gx[i]=a;gy[i]=b
   const pred=(Z-a*X-b*Y)/N,centre=-a*dx[i]-b*dy[i]
   const diff=pred-centre
   let smooth=first ? .50 : zone.smooth
   // Preserve a coherent bank or ridge when an along-crest pair agrees.
   if(Math.abs(diff)>zone.band*.72&&x&&x<w-1&&y&&y<h-1){
    const a=z[i-1]+z[i+1]-2*z[i],b=z[i-w]+z[i+w]-2*z[i]
    if(Math.abs(a)<zone.band*.48&&Math.abs(b)>zone.band*1.6||Math.abs(b)<zone.band*.48&&Math.abs(a)>zone.band*1.6)smooth*=.12
   }
   out[i]=z[i]+centre+smooth*Math.max(-zone.band,Math.min(zone.band,diff))
  }
  return {out,gx,gy}
 }

 // Identify interior holes independently of the elevation filter. Water and
 // missing data connected to the survey exterior are never extension targets.
 function interior(P){
  const {foot,g:{n,w,h}}=P,queue=new Int32Array(n)
  let len=0
  function seen(i){if(foot[i]===0){foot[i]=4;queue[len++]=i}}
  for(let x=0;x<w;x++){seen(x);seen(x+n-w)}
  for(let y=0;y<h;y++){seen(y*w);seen(y*w+w-1)}
  for(let j=0;j<len;j++){
   const i=queue[j],x=i%w
   if(x)seen(i-1);if(x+1<w)seen(i+1);if(i>=w)seen(i-w);if(i+w<n)seen(i+w)
  }
 }
 // Coarse-to-fine membrane interpolation with exact constraints at known
 // elevations. Bilinear prolongation provides a slope across broad gaps.
 function membrane(z,mask,w,h,level=0,seeded=false){
  let gaps=0,seen=0
  for(const v of mask){if(v===1)seen++;else if(v)gaps++}
  if(!gaps||!seen)return
  const W=Math.ceil(w/2),H=Math.ceil(h/2)
  if(!seeded&&Math.min(w,h)>4&&level<10){
   const c=new Float32Array(W*H),m=new Uint8Array(W*H),hits=new Uint8Array(W*H)
   for(let i=0;i<z.length;i++)if(mask[i]){
    const j=(i%w>>1)+(Math.floor(i/w)>>1)*W
    if(mask[i]===1){m[j]=1;c[j]+=(z[i]-c[j])/++hits[j]}
    else if(!m[j]){m[j]=2;c[j]=z[i]}
   }
   membrane(c,m,W,H,level+1)
   for(let i=0;i<z.length;i++)if(mask[i]>1){
    const x=i%w,y=Math.floor(i/w),a=x>>1,b=y>>1,j=a+b*W
    const p=x%2?1:-1,q=y%2?1:-1
    let sum=9*c[j],count=9
    if(a+p>=0&&a+p<W&&m[j+p]){sum+=3*c[j+p];count+=3}
    if(b+q>=0&&b+q<H&&m[j+q*W]){
     sum+=3*c[j+q*W];count+=3
     if(a+p>=0&&a+p<W&&m[j+p+q*W]){sum+=c[j+p+q*W];count++}
    }
    z[i]=sum/count
   }
  }
  const ids=new Int32Array(gaps)
  for(let i=0,j=0;i<mask.length;i++)if(mask[i]>1)ids[j++]=i
  const passes=seeded?96:level===0?32:18
  for(let p=0;p<passes;p++){
   let delta=0
   for(let k=0;k<ids.length;k++){
    const i=ids[p%2?ids.length-k-1:k],x=i%w
    let sum=0,num=0
    if(x&&mask[i-1]){sum+=z[i-1];num++}
    if(x+1<w&&mask[i+1]){sum+=z[i+1];num++}
    if(i>=w&&mask[i-w]){sum+=z[i-w];num++}
    if(i+w<z.length&&mask[i+w]){sum+=z[i+w];num++}
    if(num){const v=sum/num;delta=Math.max(delta,Math.abs(z[i]-v));z[i]=v}
   }
   if(delta<.0004)break
  }
 }
 // Search both halves of a span. A one-sided fringe is left unmodelled.
 function bridge(P,z,guide=false){
  const {foot,g:{w,h,n,s}}=P,mask=new Uint8Array(n)
  let measured=0,filled=0,uncertain=0
  for(let i=0;i<n;i++)if(isFiniteN(z[i])){mask[i]=1;measured++}
  const res={mask,measured,filled,uncertain}
  if(!measured||measured===n||!guide&&!grid.tuning&&cfg.fill<s)return res
  const {ix,d}=nearest(z,P.g)


  const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]
  for(let i=0;i<n;i++){
    if(mask[i]||foot[i]>1||ix[i]<0)continue
    const zone=settingsAt(i)
    if(!guide&&zone.fill<s)continue
    const r=guide?Math.max(zone.window*4,70)/s:zone.fill/s
    const long=guide||cfg.extend?Math.max(r,Math.min(120/s,zone.window*2.5/s)):r
    const cap=long*long
    if(d[i]>cap)continue
    const short=Math.min(r,Math.max(2,Math.min(6/s,zone.window*.25/s)))
   const x=i%w,y=Math.floor(i/w),a=ix[i]%w-x,b=Math.floor(ix[i]/w)-y
   let far=Infinity
   for(let k=0;k<8;k++){
    const [u,v]=dirs[k]
    if(a*u+b*v>=0)continue
    let step=Math.max(1,Math.ceil(Math.sqrt(d[i])))
    for(;;){
     const X=clamp(x+u*step,0,w-1),Y=clamp(y+v*step,0,h-1)
     const j=ix[X+Y*w],dx=j%w-x,dy=Math.floor(j/w)-y
     if(a*dx+b*dy<0&&j>=0){far=Math.min(far,dx*dx+dy*dy);break}
     if(step>=long||step*step>=far)break
     step=Math.min(Math.ceil(long),step*2)
    }
   }
   if(far>cap)continue
   const weak=Math.max(far,d[i])>short*short
   mask[i]=weak?3:2;z[i]=z[ix[i]]
   res.filled++;if(weak)res.uncertain++
  }
  // Resolve enclosed pinholes where the nearest-point search could not
  // identify a second side. Require two opposing measured cells within
  // reach. Do not extrapolate beyond the outline or across mapped water.
  if(!guide&&cfg.extend){
   for(let i=0;i<n;i++){
    if(mask[i]||foot[i]>1||ix[i]<0)continue
    const zone=settingsAt(i)
    if(!guide&&zone.fill<s)continue
    const r=guide?Math.max(zone.window*4,70)/s:zone.fill/s
    const long=guide||cfg.extend?Math.max(r,Math.min(120/s,zone.window*2.5/s)):r
    const cap=long*long
    if(d[i]>cap)continue
    const x=i%w,y=Math.floor(i/w)
    for(const [u,v] of [[1,0],[0,1],[1,1],[1,-1]]){
     const limit=Math.min(192,Math.floor(long/(u&&v?Math.SQRT2:1)))
     const seek=dir=>{
      for(let k=1;k<=limit;k++){
       const a=x+k*u*dir,b=y+k*v*dir
       if(a<0||a>=w||b<0||b>=h||foot[b*w+a]>1)return 0
       if(mask[b*w+a]===1)return k
      }
      return 0
     }
     const left=seek(-1),right=left&&seek(1)
     if(!right)continue
     const off=u+v*w
     z[i]=(z[i-left*off]*right+z[i+right*off]*left)/(left+right)
     mask[i]=3;res.filled++;res.uncertain++
     break
    }
   }
  }
  membrane(z,mask,w,h)
  return res
 }

 // Flood across a slope only when the step is consistent with the adjacent
 // profile. A roof or a crop block can be wider than an opening window.
 function plateaus(g,H,P){
  const {w,h,n,s}=g
  const mark=new Uint8Array(n),ids=new Int32Array(n),delta=[-1,1,-w,w]

  for(let start=0;start<n;start++){
   if(mark[start]||!isFiniteN(H[start]))continue
   ids[0]=start;mark[start]=1
   let len=1,below=0,above=0,labels=0,leaf=0,sides=0
   for(let j=0;j<len;j++){
    const i=ids[j],x=i%w
    if(P.labels[i])labels++
    if(P.veg[i]%2)leaf++
    for(let k=0;k<4;k++){
     const d=delta[k],p=i+d
     if(k===0&&x===0||k===1&&x===w-1||p<0||p>=n||!isFiniteN(H[p]))continue
     const left=settingsAt(i),right=settingsAt(p)
     const slope=Math.max(left.slope,right.slope),band=(left.band+right.band)*.5
     const edge=Math.max(.13,band*2.3+Math.min(.48,.44*s*slope))
     const diff=H[i]-H[p],a=Math.abs(diff)
     let stop=a>edge
     if(stop&&a<Math.max(1.25,s*slope*1.6)){
      const ok=k>=2||x>0&&x<w-1&&p%w>0&&p%w<w-1
      if(ok&&Math.abs(H[i-d]-H[i]-diff)<edge*.55&&Math.abs(H[p]-H[p+d]-diff)<edge*.55)stop=false
     }
     if(stop){
      if(diff>0){below++;sides|=1<<k}else above++
     }else if(!mark[p]){mark[p]=1;ids[len++]=p}
    }
   }
   const enclosed=(sides&3)===3||(sides&12)===12
   if(enclosed&&below>Math.max(2,above*2,Math.sqrt(len)*.75)&&
     (labels<len*.3||below>Math.sqrt(len)*2.8||cfg.rgb&&leaf>len*.5)){
    for(let j=0;j<len;j++)mark[ids[j]]=2
   }
  }
  return mark
 }

 // Compare opposite slopes, not absolute height. Sharp jumps on both
 // sides of a flat patch are stronger evidence than its colour alone.
 // Local terrain classes are continuous across grid boundaries. A previous
 // class 2 is a prior, never conclusive evidence that a plant is ground.
 function segmentGround(P,stats){
  const {g,z,raw,labels,colors,greenSum,top,count,foot,dx,dy}=P
  const {s,w,h,n}=g,prior=cfg.prior
  const bad=g.excluded=new Uint8Array(n),relief=g.relief=new Uint8Array(n)
  const leafy=new Uint8Array(n),rough=new Uint8Array(n),trend=new Float32Array(n).fill(NaN)
  const greenCut=clamp(stats.greencut*.85,.075,.15)
  const summary={flat:0,rolling:0,steep:0,rejected:0,prior:0,lower:0,excludedPoints:0,estimated:0,edges:0,stepCells:0}
  // Restore observed low clusters mixed with higher labelled points.
  // Compare in the same local plane so an ordinary slope is not biased low.
  if(prior&&raw){
   for(let i=w+1;i<n-w-1;i++){
    if(i%w===0||i%w===w-1||!labels[i]||count[i]<5)continue
    const band=settingsAt(i).band
    const a=raw.z[i],drop=z[i]-a
    if(!(drop>Math.max(.20,band*2.5,s*.32)&&top[i]-a>drop*1.2))continue
    let near=0,raised=0
    for(let v=-w;v<=w;v+=w)for(let u=-1;u<=1;u++){
     const k=i+v+u
     if(k===i)continue
     if(Math.abs(raw.z[k]-a)<Math.min(drop*.5,band*1.6+s*.14))near++
     if(z[k]-raw.z[k]>drop*.55)raised++
    }
    if(near>=4&&raised>=2){
     z[i]=a;dx[i]=raw.dx[i];dy[i]=raw.dy[i];labels[i]=0;summary.lower++
    }
   }
  }
  const dirs=[1,w,w+1,w-1]
  for(let i=0;i<n;i++){
   if(!isFiniteN(z[i]))continue
   const band=settingsAt(i).band
   const x=i%w,y=i/w|0,a=z[i]
   let green=0,rgb=0,N=0,delta=0,noise=0,span=0,good=0
   let gradient=0,agree=0
   for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
    if(x+u<0||x+u>=w||y+v<0||y+v>=h)continue
    const j=i+u+v*w,b=z[j]
    if(colors[j]&&cfg.rgb){rgb++;if(greenSum[j]>=greenCut)green++}
    if(!isFiniteN(b))continue
    if(Math.abs(a-b)<Math.max(.14,band*2+s*.32)){delta+=b-a;N++}
    span+=Math.min(1,Math.max(0,top[j]-b));good++
   }
   trend[i]=a+delta/N
   if(rgb&&(green>=rgb*.43||greenSum[i]>greenCut*1.28&&green>=2))leafy[i]=1
   if(x>0&&x<w-1&&y>0&&y<h-1){
    for(let k=0;k<4;k++){
     const step=dirs[k],l=z[i-step],r=z[i+step]
     if(!isFiniteN(l+r))continue
     const err=Math.abs(l+r-2*a)*.5
     if(err>band*.75+.025*s)noise++
     if(err<band*1.2+.06*s){
      gradient=Math.max(gradient,Math.abs(l-r)/(2*s*(k>1?Math.SQRT2:1)));agree++
     }
    }
   }
   const grade=agree>=2?gradient:0
   relief[i]=grade<.12?1:grade<.4?2:3
   if(relief[i]===1)summary.flat++
   else if(relief[i]===2)summary.rolling++
   else summary.steep++
   // Vertical spread in excess of that explained by the local grade.
   if(noise>=2||span/good>Math.max(.085,band*.95)+s*grade*.64)rough[i]=1
   if(top[i]-a>Math.max(.7,band*4+s*grade))rough[i]=2
  }
  // Opposing low shoulders must agree on a rise. A consistent gradient
  // along a side vetoes a canopy inference even on green hillsides.
  const stride=clamp(Math.round(1/s),1,6)
  function side(i,k,max,dist){
   const band=settingsAt(i).band,fast=Math.max(.21,band*2.2)
   const v=trend[i]
   let base=0,shock=0,peak=0,missing=0,rise=0,hard=0,sharp=0
   for(let b=1;b<=max;b++){
    const j=i+k*b,d=v-trend[j]
    if(foot[j]===2||foot[j]===4)break
    if(!isFiniteN(d)){if(++missing*s>2.5)break;continue}
    missing=0
    if(-d>rise)rise=-d
    const diff=trend[j-k]-trend[j]
    if(diff>peak)peak=diff
    if(b>1&&diff>0){
     const prev=trend[j-2*k]-trend[j-k],next=b<max?trend[j]-trend[j+k]:diff
     const turn=Math.max(diff-prev,diff-next)
     if(turn>Math.max(.09,band*1.15,.19*dist))sharp++
    }
    const drop=b>=stride?trend[j-k*stride]-trend[j]:d
    if(drop>shock)shock=drop
    if(d>base&&rise<Math.max(.4,.5*d)&&b<max){
     const f=trend[j+k]
     if(isFiniteN(f)&&Math.abs(f-trend[j])<band*2+dist*.24){
      base=d
      const min=Math.max(.21,band*2.1)+Math.min(.6,b*dist*.027)
      if(d>min&&(sharp&&peak>Math.max(.12,.53*dist)||peak>Math.max(.23,.85*dist))&&shock>Math.max(fast,.27*dist*stride)&&
         (peak>Math.max(.135,band*1.6,.22*dist)||shock>Math.max(.45,.55*dist*stride)))hard=Math.max(hard,d)
     }
    }
   }
   return hard
  }
  const flags=new Uint8Array(n)
  for(let i=w+1;i<n-w-1;i++){
   if(!isFiniteN(trend[i])||!leafy[i]&&!rough[i])continue
   const radius=clamp(Math.ceil(Math.max(32,settingsAt(i).window*2)/s),6,100)
   const x=i%w,y=i/w|0
   if(!x||x===w-1)continue
   let pairs=0,strong=0,depth=0,downs=0
   for(let k=0;k<4;k++){
    const u=k===3?-1:k===1?0:1,v=k?1:0,d=s*(k>=2?Math.SQRT2:1)
    const a=side(i,dirs[k],Math.min(radius,u<0?x:u?w-1-x:radius,v?h-1-y:radius),d)
    const b=side(i,-dirs[k],Math.min(radius,u<0?w-1-x:u?x:radius,v?y:radius),d)
    if(a)downs++
    if(b)downs++
    if(a&&b){pairs++;depth=Math.max(depth,Math.min(a,b));if(Math.min(a,b)>.65)strong++}
   }
   if(leafy[i]&&(pairs&&(rough[i]||strong||pairs>=2)||downs>=3&&rough[i]&&relief[i]!==3))flags[i]=1
   if(!leafy[i]&&rough[i]&&strong>=2&&pairs>=3&&depth>1.2&&rough[i]===2)flags[i]=1
  }
  // Include shadowed pixels and sides connected to a supported crown.
  // Never let a fill, a single green observation or an isolated seed spread.
  for(let pass=0;pass<4;pass++){
   let added=0
   for(let i=w+1;i<n-w-1;i++){
    if(!isFiniteN(trend[i])||i%w===0||i%w===w-1||bad[i])continue
    let count=0,above=0,near=0,lower=0
    for(let v=-w;v<=w;v+=w)for(let u=-1;u<=1;u++){
     const j=i+v+u
     if(j===i||!isFiniteN(trend[j]))continue
     const diff=trend[j]-trend[i]
     if(diff< -Math.max(.08,.16*s))lower++
     if(pass?bad[j]&&bad[j]<=pass:flags[j]){
      count++
      if(Math.abs(diff)<.16+s*.32)near++
      if(diff>.05)above++
     }
    }
    if(!pass?flags[i]&&count>=2:near>=5||near>=3&&leafy[i]||count>=3&&above>=2&&lower&&leafy[i]&&rough[i]){
     bad[i]=pass+1;added++
    }
   }
   if(!added)break
  }
  // A channel bottom enclosed by taller plants is still a valid observation.
  // Do not remove it solely because its neighbours are vegetated.
  for(let i=w+1;i<n-w-1;i++)if(bad[i]&&labels[i]&&raw){
   const a=raw.z[i]
   let low=0,above=0
   for(let v=-w;v<=w;v+=w)for(let u=-1;u<=1;u++){
    const b=raw.z[i+v+u]
    if(b<a-.12)low++
    if(b>a+.23)above++
   }
   if(low===0&&above>=5&&a<=z[i]&&(!leafy[i]||greenSum[i]<greenCut*1.3)&&z[i]-a<.35&&top[i]-a<.85)bad[i]=0
  }
  // Remove only small islands enclosed by a rejected surface at similar
  // height. A lower clearing with observations is retained as support.
  const queue=new Int32Array(n),seen=new Uint8Array(n)
  for(let i=0;i<n;i++){
   if(bad[i]||seen[i]||!isFiniteN(trend[i]))continue
   let tail=1,ring=0,similar=0,open=false
   queue[0]=i;seen[i]=1
   for(let a=0;a<tail;a++){
    const j=queue[a],x=j%w
    if(!x||x===w-1||j<w||j>=n-w)open=true
    for(let k=0;k<4;k++){
     const q=j+(k===0?1:k===1?-1:k===2?w:-w)
     if(!isFiniteN(trend[q])){open=true;continue}
     if(bad[q]){ring++;if(trend[j]>=trend[q]-.28)similar++}
     else if(!seen[q]){queue[tail++]=q;seen[q]=1}
    }
   }
   if(!open&&tail*s*s<=12&&similar>.65*ring)for(let a=0;a<tail;a++)bad[queue[a]]=6
  }
  for(let i=0;i<n;i++)if(bad[i]){
   summary.rejected++
   if(labels[i])summary.prior++
   labels[i]=0;z[i]=NaN
  }
  g.zoneStats=summary
  P.observed=raw?.z
 }

 // Resolve supported steps only after all continuous interpolation. Never
 // invent ground points or move a measured return to make a breakline.
 // Resolve a narrow stack of wall returns BEFORE the point pass. Retain
 // the two lips, not the middle of the vertical face. Check independent
 // neighbouring profiles so isolated spikes do not become retaining walls.
 // Look beyond the local low return. A connected crown can look like a
 // perfectly plausible hill when the photogrammetry never reaches soil.
 // Work on small tiles, then decide at native resolution. Colour alone
 // and the absolute elevation (including Atlas red) never trigger removal.
 function denseCover(P,accept,locked,repairs,stats){
  const {g,raw:{z},foot,greenSum,colors,top,canopy}=P,{s,n,w,h}=g
  if(cfg.dense===false||!cfg.rgb||!colors)return
  const side=clamp(Math.round(1.85/s),2,15),W=Math.ceil(w/side),H=Math.ceil(h/side)
  const size=W*H,scale=side*s,cut=clamp(stats.greencut*.92,.079,.36)
  const a=new Float32Array(size).fill(NaN),leaf=new Float32Array(size),ragged=new Uint8Array(size)
  const tagged=new Float32Array(size),supported=new Float32Array(size),protect=new Uint8Array(size),anchors=a.slice(),base=a.slice(),seeds=new Uint8Array(size),queue=new Int32Array(size)
  const median=vals=>vals.sort((a,b)=>a-b)[vals.length>>1]
  let sources=0,labels=0
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const k=y*W+x,bottom=[],bare=[]
   let green=0,rough=0,mixed=0
   for(let b=y*side;b<Math.min(h,(y+1)*side);b++)for(let c=x*side;c<Math.min(w,(x+1)*side);c++){
    const i=b*w+c
    if(!P.count[i]||!isFiniteN(z[i])||foot[i]!==1)continue
    const leafy=colors[i]&&greenSum[i]>=cut||canopy[i]
    bottom.push(z[i]);sources++;if(P.survey.tagged[i]){tagged[k]++;labels++}
    if(leafy)green++
    if(accept[i])supported[k]++
    const volume=top[i]-z[i]>.12+.15*s
    if(volume)mixed++
    const curv=(c&&c<w-1&&Math.abs(2*z[i]-z[i-1]-z[i+1])>.12+.08*s)||
     (b&&b<h-1&&Math.abs(2*z[i]-z[i-w]-z[i+w])>.12+.08*s)
    if(curv||volume)rough++
    if(accept[i]&&!volume&&!leafy)bare.push(z[i])
   }
   const m=bottom.length
   if(m<Math.max(2,side*side*.26))continue
   tagged[k]/=m;supported[k]/=m;a[k]=median(bottom);leaf[k]=green/m
   ragged[k]=rough>=.24*m||mixed>=.14*m?1:0
   if(green<.42*m&&bare.length>=Math.max(2,.29*m)){
    const mid=median(bare)
    if(bare.filter(v=>Math.abs(v-mid)<.15+.11*scale).length>=bare.length*.7)anchors[k]=mid
   }
  }
  for(let k=0;k<size;k++){
   let normal=0,total=0,tagSupport=0
   for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){
    const j=k+v*W+u
    if(k%W+u<0||k%W+u>=W||!isFiniteN(a[j]))continue
    total++;normal+=supported[j]; tagSupport+=tagged[j]
   }
   if(!total||normal>total*.51||labels>sources*.25&&tagSupport<total*.55)protect[k]=1
  }
  const rays=[[1,0],[0,1],[1,1],[1,-1],[2,1],[1,-2],[2,-1],[1,2]]
  function flank(x,y,u,v){
   const len=Math.hypot(u,v)
   for(let m=1;m<=Math.min(40,42/scale);m++){
    const b=y+Math.round(m*v/len),c=x+Math.round(m*u/len)
    if(b<0||c<0||c>=W||b>=H)break
    const k=b*W+c
    if(isFiniteN(anchors[k]))return [anchors[k],m]
    if(!isFiniteN(a[k])&&m>1)break
   }
  }
  let tail=0
  for(let k=0;k<size;k++){
   if(leaf[k]<.22||protect[k])continue
   const x=k%W,y=k/W|0,refs=[]
   let rough=0,green=0
   for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
    if(x+u<0||x+u>=W||y+v<0||y+v>=H)continue
    const j=k+u+v*W
    if(leaf[j]>=.36){rough+=ragged[j];green++}
   }
   if(green<2)continue
   let lower=0
   for(const [u,v] of rays){
    const l=flank(x,y,-u,-v),r=flank(x,y,u,v)
    if(!l||!r)continue
    const len=l[1]+r[1]
    if(Math.abs(r[0]-l[0])>Math.min(4,.16*len*scale+.3))continue
    const q=(l[0]*r[1]+r[0]*l[1])/len
    refs.push(q)
    if(a[k]>Math.max(l[0],r[0])+.44)lower++
   }
   if(!refs.length)continue
   base[k]=median(refs)
   if(leaf[k]>.49&&green>=3&&rough>=Math.max(2,green*.33)&&lower>=2&&a[k]-base[k]>1.12){
    seeds[k]=1;queue[tail++]=k
   }
  }
  // Require several independent neighbouring seeds before we grow
  // through a patch. A few isolated points on a grassy bank are unsafe.
  let remaining=0
  for(let idx=0;idx<tail;idx++){
   const k=queue[idx]
   let votes=0
   for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++){
    if(k%W+u>=0&&k%W+u<W&&seeds[k+u+v*W])votes++
   }
   if(votes>=5)queue[remaining++]=k
  }
  seeds.fill(0);tail=remaining
  for(let i=0;i<tail;i++)seeds[queue[i]]=1
  if(!tail)return
  // Propagate inside the raised patch. Stop at actual ground returns,
  // isolated grass or a sustained incline; never cross a road.
  for(let q=0;q<tail;q++){
   const k=queue[q],x=k%W,y=k/W|0
   for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]){
    if(x+u<0||x+u>=W||y+v<0||y+v>=H)continue
    const j=k+u+v*W
    if(seeds[j]||leaf[j]<.24||seeds[k]>Math.ceil(10/scale))continue
    const z0=isFiniteN(base[j])?clamp(base[j],base[k]-.16*scale,base[k]+.16*scale):base[k]
    if(!(a[j]-z0>(protect[j]?.7:.32))||protect[j]&&seeds[k]>4)continue
    base[j]=z0;seeds[j]=seeds[k]+1;queue[tail++]=j
   }
  }
  for(let i=0;i<n;i++){
   if(locked[i]||repairs[i]||g.roads[i]||!isFiniteN(z[i])||foot[i]!==1)continue
   const x=i%w,y=i/w|0,k=Math.floor(x/side)+Math.floor(y/side)*W
   if(protect[k]&&!seeds[k]&&supported[k]>.7&&greenSum[i]<cut)continue
   let ref=seeds[k]?base[k]:NaN
   if(!isFiniteN(ref)&&greenSum[i]>.78*cut){
    let sum=0,m=0
    for(const j of [k-1,k+1,k-W,k+W])if(seeds[j]&&Math.abs(j%W-k%W)<=1){sum+=base[j];m++}
    if(m)ref=sum/m
   }
   if(!isFiniteN(ref)||z[i]-ref<.26||greenSum[i]<cut*.5&&!canopy[i]&&leaf[k]<.64)continue
   if(greenSum[i]<cut*.5&&!canopy[i]&&top[i]-z[i]<.16&&z[i]-ref<.7)continue
   repairs[i]=1
  }
  // Small shaded holes inside a leafy crown can lack a green signal.
  // Only remove them with surrounding foliage and a large positive residual.
  for(let pass=0;pass<3;pass++){
  const holes=[]
  for(let i=2*w;i<n-2*w;i++){
   const x=i%w,y=i/w|0
   if(x<2||x>=w-2||locked[i]||g.roads[i]||repairs[i]||foot[i]!==1)continue
   const k=Math.floor(x/side)+Math.floor(y/side)*W
   let green=0,ref=0,ties=0
   for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
    if(repairs[i+a+w*b]===1)green++
   }
   if(green<9)continue
   for(const j of [k,k-1,k+1,k-W,k+W])if(seeds[j]){ref+=base[j];ties++}
   if(ties&&z[i]>ref/ties+.72)holes.push(i)
  }
  if(!holes.length)break
  for(const i of holes)repairs[i]=1
  }
 }
 // Trace the base of a wall from an observed lower terrace. A long
 // building may hide part of the upper ledge. Only bridge that span
 // between verified shelves, never using roof heights as terrain.
 function ledges(P,accept,locked,repairs){
  const {g,raw:{z},top,greenSum,foot,count,survey}=P,{w,h,n,s,roads}=g
  const tol=clamp(.09+.18*s,.12,.245),jump=Math.max(.65,1.1*s)
  const range=clamp(Math.ceil(6/s),5,30),reach=clamp(Math.ceil(26/s),6,96)
  const lines=[]
  for(const dir of [-w,w,1,-1]){
   const width=Math.abs(dir)===1?h:w,len=Math.abs(dir)===1?w:h
   const across=Math.abs(dir)===1?w:1
   const records=[],at=new Int32Array(n)
   for(let r=0;r<width;r++){
    const base=r*across+(dir<0?(len-1)*-dir:0)
    for(let x=3;x<len-5;x++){
     const i=base+x*dir
     if(!accept[i]||!accept[i-dir]||!accept[i-dir*2]||locked[i]||roads[i])continue
     const low=(z[i-dir]+z[i-dir*2]+z[i-dir*3])/3
     if(!isFiniteN(low)||Math.abs(z[i]-low)>tol*1.4||Math.abs(z[i-dir]-z[i-dir*2])>tol)continue
     const j=i+dir
     if(foot[j]!==1||locked[j]||!(z[j]>low+.26&&top[j]>low+jump))continue
     if(Math.max(top[i]-z[i],top[j]-z[j])<jump*.8)continue
     if(cfg.rgb&&greenSum[j]>g.greencut*1.4)continue
     let shelf=Infinity,sky=0
     const heights=[]
     for(let u=1;u<=range&&x+u<len;u++){
      const k=i+dir*u
      if(foot[k]>1||locked[k]||roads[k])break
      if(!isFiniteN(z[k]))continue
      if(z[k]<low+.25)break
      sky=Math.max(sky,top[k]-low)
      if(z[k]<low+jump||z[k]>low+4.8||top[k]-z[k]>.24+.1*s||count[k]<2||
       cfg.rgb&&greenSum[k]>g.greencut)continue
      heights.push(k)
     }
     if(sky<jump+1)continue
     for(const k of heights){
      if(z[k]>=shelf)continue
      let sum=0,num=0,support=0
      for(const m of heights)if(Math.abs(z[m]-z[k])<=tol){
       sum+=z[m];num++
       if(accept[m]||survey.tagged[m]>=.5*count[m])support++
      }
      if(num>=3&&support>=2&&sky>z[k]-low+1.25)shelf=sum/num
     }
     // The elevation of a long wall or the roof itself cannot seed a ledge.
     records.push({r,x,i,low,shelf,sky,dir})
     at[i]=records.length
    }
   }
   const find=(q,sign,limit,ok)=>{
    for(let u=1;u<=limit;u++){
     const r=q.r+sign*u
     if(r<0||r>=width)return
     const offset=Math.min(10,Math.ceil(.23*u)+1)
     for(let k=-offset;k<=offset;k++){
      if(q.x+k<0||q.x+k>=len)continue
      const p=records[at[q.i+sign*u*across+k*dir]-1]
      if(p&&Math.abs(p.low-q.low)<.35+.045*s*u&&ok(p))return p
     }
    }
   }
   for(const q of records){
    if(!isFiniteN(q.shelf))continue
    const match=p=>Math.abs(p.shelf-q.shelf)<tol*1.8
    q.anchor=!!(find(q,1,3,match)&&find(q,-1,3,match))
   }
   for(const q of records){
    const left=find(q,-1,reach,p=>p.anchor),right=find(q,1,reach,p=>p.anchor)
    if(!left&&!right)continue
    let high=q.shelf
    if(!q.anchor){
     if(left&&right&&right.r-left.r<=reach+2&&Math.abs(left.shelf-right.shelf)<.54){
      // For an extended obstruction require a continuing vertical face, not
      // two unrelated ledges at similar elevations.
      let evidence=0
      for(let row=left.r+1;row<right.r;row++){
       const predict=Math.round(left.x+(row-left.r)*(right.x-left.x)/(right.r-left.r))
       const id=left.i+(row-left.r)*across+(predict-left.x)*dir
       for(let e=-1;e<=1;e++){
        const m=id+e*dir
        if(foot[m]===1&&top[m]>left.shelf+.3&&z[m]<left.shelf-.35){evidence++;break}
       }
      }
      if(evidence<.56*(right.r-left.r-1))continue
      high=left.shelf+(right.shelf-left.shelf)*(q.r-left.r)/(right.r-left.r)
     }else{
      const near=left||right
      if(Math.abs(near.r-q.r)*s>2.8||!isFiniteN(high)||Math.abs(high-near.shelf)>.35)continue
     }
    }
    if(!(high-q.low>jump&&q.sky>high-q.low+1.05))continue
    let column=false,roof=false
    for(let k=0;k<4;k++){
     const j=q.i+dir*k
     if(top[j]>high-.2&&z[j]<high-.29&&top[j]-z[j]>.5)column=true
     if(top[j]>high+1)roof=true
    }
    if(!column||!roof)continue
    q.high=high
   }
   // Close very short missing runs on a demonstrably continuous face.
   const runs=records.filter(q=>isFiniteN(q.high)).sort((a,b)=>a.r-b.r)
   for(let a=0;a<runs.length;a++){
    const q=runs[a],last=runs[a-1]
    if(last&&q.r-last.r>1&&(q.r-last.r)*s<4.6&&Math.abs(last.x-q.x)<=2&&
       Math.abs(last.low-q.low)<.48&&Math.abs(last.high-q.high)<.38){
     for(let r=last.r+1;r<q.r;r++){
      const f=(r-last.r)/(q.r-last.r),x=Math.round(last.x+f*(q.x-last.x))
      const i=last.i+(r-last.r)*across+(x-last.x)*dir
      if(foot[i]!==1||foot[i+dir]!==1||locked[i]||locked[i+dir]||roads[i])continue
      if(Math.max(top[i],top[i+dir],top[i+2*dir])<q.high+.35||Math.abs(z[i-dir]-q.low)>.48)continue
      lines.push({r,i,dir,high:last.high+f*(q.high-last.high),low:last.low+f*(q.low-last.low),x,len})
     }
    }
    lines.push({...q,len})
   }
  }
  // Small clumps on pond banks can have mixed heights on both sides.
  // Require a traceable run of wall before changing the terrain. Shorter
  // drops can still be drawn explicitly with the four-tap control.
  const traced=new Int32Array(n),supported=[]
  for(const d of [-w,w,-1,1]){
   traced.fill(0)
   const stride=Math.abs(d)===1?w:1
   for(let k=0;k<lines.length;k++)if(lines[k].dir===d)traced[lines[k].i]=k+1
   for(const q of lines)if(q.dir===d&&traced[q.i]){
    const run=[q];traced[q.i]=0
    let lo=q.r,hi=q.r
    for(let a=0;a<run.length;a++){
     const p=run[a]
     lo=Math.min(lo,p.r);hi=Math.max(hi,p.r)
     for(let b=-1;b<=1;b+=2)for(let c=-1;c<=1;c++){
      const j=p.i+b*stride+c*d,k=traced[j]
      if(!k)continue
      const m=lines[k-1]
      if(Math.abs(m.r-p.r)!==1||Math.abs(m.high-p.high)>.38||Math.abs(m.low-p.low)>.42)continue
      traced[j]=0;run.push(m)
     }
    }
    if((hi-lo+1)*s>=3&&hi-lo>=4)for(const p of run)supported.push(p)
   }
  }
  return supported
 }
 // Local repairs are constrained to this copy of the survey. Never
 // generate artificial LAS points. Mask 3 records interpolated cells.
 function planRepairs(P,stats){
  const {g,raw:{z},top,foot,greenSum}=P,{s,w,h,n,zoneStats,out,excluded}=g
  const repairs=g.repairs=new Uint8Array(n),locked=new Uint8Array(n)
  const accept=new Uint8Array(n)
  for(let i=0;i<n;i++)if(foot[i]===1&&!excluded[i]&&isFiniteN(z[i])&&isFiniteN(out[i]))accept[i]=1
  editCells(g,i=>locked[i]=1)
  if(cfg.crest)locked.fill(1)
  const targets=new Float32Array(n).fill(NaN),barriers=new Uint8Array(n)
  g.rebuild={targets,barriers}
  const wall=g.wallBand||(g.wallBand=new Float32Array(n))
  const link=(i,j)=>{
   const k=Math.min(i,j)
   barriers[k]|=Math.abs(i-j)===1?1:2
  }
  function set(i,v,kind){
   if(i<0||i>=n||foot[i]!==1||locked[i]||!isFiniteN(v))return
   repairs[i]=kind
   targets[i]=v
  }
  if(cfg.steps!==false&&cfg.ledge!==false){
   const leads=ledges(P,accept,locked,repairs)
   for(const {i,dir,high,low,x,len} of leads){
    if(locked[i]||locked[i+dir]||g.roads[i]||g.roads[i+dir])continue
    // Carry the measured shelf to the retaining edge. Protect actual
    // exposed terrain on the high side and never pick the roof.
    const span=Math.min(len-x-1,Math.ceil(6/s))
    let last=0
    for(let u=1;u<=span;u++){
     const j=i+dir*u
     if(locked[j]||foot[j]>1||g.roads[j]||accept[j]&&z[j]<high-.4&&u>2)break
     if(z[j]>high-.3&&z[j]<high+.21&&top[j]-z[j]<.5||u*s<=1.3)last=u
    }
    if(!last)continue
    for(let u=1;u<=last;u++){
     const j=i+dir*u
     const real=Math.abs(z[j]-high)<.128&&top[j]-z[j]<.35
     set(j,real?z[j]:high,2)
    }
    set(i,Math.abs(z[i]-low)<.14?z[i]:low,2)
    link(i,i+dir)
   }
  }
  denseCover(P,accept,locked,repairs,stats)
  const {l,t}=g
  for(const [x,y,rad,z0,type,info] of cfg.edits){
   if(type!=='cover'&&type!=='wall')continue
   const a=(x-l)/s,b=(t-y)/s,r=rad/s
   const dx=type==='wall'?(info.x-x)/s:0,dy=type==='wall'?(y-info.y)/s:0
   const len=Math.hypot(dx,dy),side=(u,v)=>((v-b)*dx-(u-a)*dy)*(info?.sign||1)
   if(type==='wall'&&(!(len>=1)||!isFiniteN(info.upper)||!isFiniteN(info.lower)||info.upper<=info.lower))continue
   for(let v=Math.max(0,Math.floor(b+Math.min(0,dy)-r));v<=Math.min(h-1,b+Math.max(0,dy)+r);v++)
   for(let u=Math.max(0,Math.floor(a+Math.min(0,dx)-r));u<=Math.min(w-1,a+Math.max(0,dx)+r);u++){
    const i=v*w+u
    if(locked[i]||foot[i]!==1)continue
    if(type==='cover'){
     if((a-u)**2+(b-v)**2<=r*r){repairs[i]=3;targets[i]=NaN}
     continue
    }
    const proj=((u-a)*dx+(v-b)*dy)/len,off=side(u,v)/len
    if(proj<0||proj>len||Math.abs(off)>Math.max(r,1.05))continue
    set(i,off>=0?info.upper:info.lower,4)
   }
  }
  zoneStats.wood=zoneStats.manual=zoneStats.wall=0
  for(let i=0;i<n;i++){
   const kind=repairs[i]
   if(!kind)continue
   if(kind===2){
    if(i%w&&repairs[i-1]===2&&Math.abs(targets[i]-targets[i-1])>.6)link(i-1,i)
    if(i>=w&&repairs[i-w]===2&&Math.abs(targets[i]-targets[i-w])>.6)link(i-w,i)
   }
   if(kind===4){
    if(i%w&&repairs[i-1]===4&&targets[i]!==targets[i-1])link(i-1,i)
    if(i>=w&&repairs[i-w]===4&&targets[i]!==targets[i-w])link(i-w,i)
   }
   if(kind===1){zoneStats.wood++;g.vegetation[i]=1}
   if(kind===2)zoneStats.wall++
   if(kind>=3)zoneStats.manual++
   if(kind===1||kind===3){
    targets[i]=NaN;excluded[i]=6;out[i]=NaN
   }else{
    // A point is classified only if it was actually observed at the lip.
    excluded[i]=0;wall[i]=clamp(cfg.band,.045,.1);out[i]=targets[i];g.gx[i]=g.gy[i]=0
   }
  }
 }
 function applyRepairs(P,dtm,mask,review,breaks,z,counts){
  const {g}=P,{w,h,n,s,repairs,zoneStats:stats}=g
  const {targets,barriers}=g.rebuild
  g.rebuild=null
  if(!stats.wood&&!stats.wall&&!stats.manual)return
  const field=new Float32Array(n),bounds=new Uint8Array(n),dist=new Uint8Array(n)
  const queue=new Int32Array(n)
  let head=0,tail=0
  // Keep the repaired edge fixed as a boundary condition when estimating
  // the hidden ground under vegetation or behind a building.
  for(let i=0;i<n;i++)if(mask[i]&&mask[i]!==4&&repairs[i]){
   if(isFiniteN(targets[i])){
    dtm[i]=counts[i]&&repairs[i]!==4?z[i]:targets[i]
    if(!counts[i]||repairs[i]===4){mask[i]=3;review.quality[i]=1}
    bounds[i]=1;field[i]=dtm[i]
   }else{
    mask[i]=3;review.quality[i]=1
    bounds[i]=2
   }
   dist[i]=1;queue[tail++]=i
  }
  const limit=clamp(Math.round(16/s),3,65)
  while(head<tail){
   const i=queue[head++],x=i%w
   for(const j of [i-w,i+w,x?i-1:-1,x<w-1?i+1:-1]){
    if(j<0||j>=n||!mask[j]||bounds[j])continue
    if(dist[i]<limit&&mask[j]!==4&&!counts[j]&&repairs[i]<3){
     bounds[j]=2;dist[j]=dist[i]+1;queue[tail++]=j
    }else{bounds[j]=1;field[j]=dtm[j]}
   }
  }
  if(bounds.includes(1)&&bounds.includes(2)){
   membrane(field,bounds,w,h)
   // A disconnected region without a fixed boundary must not be set to
   // zero. Check reachability on the native grid, including at scan edges.
   head=0;tail=0;dist.fill(0)
   for(let i=0;i<n;i++)if(bounds[i]===1){dist[i]=1;queue[tail++]=i}
   while(head<tail){
    const i=queue[head++],x=i%w
    for(const j of [i-w,i+w,x?i-1:-1,x<w-1?i+1:-1]){
     if(bounds[j]!==2||dist[j])continue
     dist[j]=1;queue[tail++]=j
     dtm[j]=field[j];mask[j]=3;review.quality[j]=1
    }
   }
  }
  if(breaks){
   stats.edges=0
   for(let i=0;i<n;i++){
    for(const bit of [1,2]){
     const j=i+(bit===1?1:w)
     if(j>=n||bit===1&&i%w===w-1)continue
     if(repairs[i]||repairs[j])breaks[i]&=~bit
     if(barriers[i]&bit&&mask[i]&&mask[j]&&isFiniteN(targets[i]+targets[j])&&Math.abs(dtm[i]-dtm[j])>.06)breaks[i]|=bit
     if(breaks[i]&bit)stats.edges++
    }
   }
  }
  stats.estimated=mask.reduce((v,k)=>v+(k===3),0)
 }
 function prepareSteps(P){
  const {g,foot,observed:low,top,greenSum,count,z}=P,{w,h,n,s,excluded,pavement}=g
  if(!low||!pavement)return
  const tol=clamp(.063+.19*s,.074,.18),jump=Math.max(.31,.62*s,3.5*cfg.band)
  const span=clamp(Math.floor(1.46/s)+1,2,5)
  const valid=i=>foot[i]===1&&!excluded[i]&&isFiniteN(z[i])&&count[i]>=2
  const ok=(i,d)=>valid(i)&&valid(i+d)&&valid(i+2*d)&&
   Math.abs(z[i]-z[i+d])<tol&&Math.abs(z[i]-z[i+2*d])<tol*1.7
  const plan=g.stepPlan=[],lock=g.wallBand=new Float32Array(n)
  const edited=new Uint8Array(n)
  editCells(g,i=>{edited[i]=1})
  for(const d of [1,w]){
   const length=d===1?w:h,rows=d===1?h:w,across=d===1?w:1
   const list=[],at=new Int32Array(n)
   for(let a=0;a<rows;a++){
    const first=a*across
    for(let x=2;x<length-3;x++){
     const i=first+x*d
     if(!valid(i)||edited[i])continue
     if(valid(i+d)&&Math.abs(z[i]-z[i+d])<tol)continue
     if(!ok(i,-d))continue
     for(let r=1;r<=span&&x+r<length-2;r++){
      const j=i+r*d
      if(foot[j]!==1||edited[j])break
      if(!ok(j,d))continue
      const diff=z[j]-z[i],height=Math.abs(diff)
      if(height<jump||height<.58*s*r)continue
      const hi=Math.max(z[i],z[j]),lo=hi-height,sign=Math.sign(diff)
      const highEnd=diff>0?j:i,outside=diff>0?d:-d
      const paved=pavement[highEnd]||pavement[highEnd+outside]||pavement[highEnd+2*outside]
      let columns=0,green=0,ramp=false,cut=-1,peak=0
      for(let k=i;k<=j;k+=d){
       if(cfg.rgb&&greenSum[k]>g.greencut)green++
       if(!isFiniteN(low[k]))continue
       const width=top[k]-low[k]
       if(width>.46*height&&low[k]<lo+height*.54&&top[k]>lo+height*.61&&top[k]<hi+1.5)columns++
       if(k!==i&&k!==j&&low[k]>lo+height*.18&&low[k]<hi-height*.18&&width<height*.24)ramp=true
       if(k===j||!isFiniteN(low[k+d]))continue
       const change=(clamp(low[k+d],lo,hi)-clamp(low[k],lo,hi))*sign
       if(change>peak){cut=k;peak=change}
      }
      if(ramp||green>(r+1)*.45||peak<height*.43||cut<0)continue
      // Without a road, require stacked returns and an abrupt discontinuity.
      if(!paved&&(!columns||peak<height*.7||r>3)||!columns&&(peak<height*.76||r>2))continue
      if(!at[cut]){
       list.push({a,x:(cut-first)/d,i,j,d,cut,lo,hi,sign,paved,columns})
       at[cut]=list.length
      }
      break
     }
    }
   }
   for(const q of list){
    const {a,x,i,j,cut,hi,lo,sign,paved}=q
    let votes=0
    for(const da of [-2,-1,1,2]){
     if(a+da<0||a+da>=rows)continue
     for(let u=Math.max(0,x-2);u<=Math.min(length-2,x+2);u++){
      const m=list[at[(a+da)*across+u*d]-1]
      if(m&&m.sign===sign&&Math.abs(m.hi-hi)<2*tol&&Math.abs(m.lo-lo)<2*tol){votes++;break}
     }
    }
    if(votes<(paved?1:2))continue
    let clash=false
    for(let k=i+d;k<j;k+=d)if(lock[k])clash=true
    if(clash)continue
    plan.push(q)
    for(let k=i;k<=j;k+=d){
     if(excluded[k])continue
     const side=k<=cut?i:j,target=z[side]
     // Only real returns close to the relevant terrace can enter the LAS.
     // With no such return the DTM cell remains an estimate.
     lock[k]=clamp(Math.min(tol*.8,(hi-lo)*.14),.045,.105)
     g.out[k]=Math.abs(z[k]-target)<lock[k]?z[k]:target
     g.gx[k]=g.gy[k]=0
    }
   }
  }
  g.pavement=null
 }
 function finishSteps(P,dtm,mask,review,edges,z,counts){
  const {g}=P,{zoneStats:stats}=g
  stats.sharpSteps=0
  for(const {i,j,d,cut,sign} of g.stepPlan){
   if(!counts[i]||!counts[j]||(z[j]-z[i])*sign<.21)continue
   let ok=true
   for(let k=i;k<=j;k+=d)if(!mask[k]||mask[k]===4)ok=false
   if(!ok)continue
   const bit=d===1?1:2
   for(let k=i;k<=j;k+=d){
    if(k!==j&&k!==cut&&(edges[k]&bit)){edges[k]&=~bit;stats.edges--}
    if(counts[k])dtm[k]=z[k]
    else{
     dtm[k]=z[k<=cut?i:j]
     mask[k]=3;review.quality[k]=1;stats.stepCells++
    }
   }
   if(!(edges[cut]&bit))stats.edges++
   edges[cut]|=bit;stats.sharpSteps++
  }
  g.stepPlan=null
 }
 function respectBreaks(P,dtm,mask,review){
  const {g,foot,top,observed:low}=P,{n,w,h,s,zoneStats:stats}=g
  const edges=new Uint8Array(n),measured=i=>mask[i]===1||mask[i]===5
  if(!low)return edges
  const gap=clamp(Math.floor(4.2/s),2,32),jump=Math.max(.5,cfg.band*5,.75*s)
  const tol=clamp(cfg.band*2.2+.06*s,.09,.35)
  const used=new Uint8Array(n)
  for(const dir of [1,w]){
   const length=dir===1?w:h,rows=dir===1?h:w,across=dir===1?w:1
   const candidates=[],sites=new Int32Array(n)
   for(let a=0;a<rows;a++){
    const first=a*across
    let prev=-1
    for(let b=0;b<length;b++){
     const j=first+b*dir
     if(!mask[j]||mask[j]===4||foot[j]>=2){prev=-1;continue}
     if(!measured(j))continue
     const from=prev;prev=b
     if(from<2||b>=length-2||b-from>gap+1)continue
     const i=first+from*dir,delta=dtm[i]-dtm[j],height=Math.abs(delta)
     if(height<jump||height<(b-from)*s*.45)continue
     const supported=(k,step)=>measured(k+step)&&measured(k+step*2)&&
      Math.abs(dtm[k]-dtm[k+step])<tol&&Math.abs(dtm[k]-dtm[k+step*2])<tol*1.6
     if(!supported(i,-dir)||!supported(j,dir))continue
     const hi=Math.max(dtm[i],dtm[j]),lo=hi-height
     let column=0,found=0,vegetation=0,peak=0,cut=Math.floor((from+b-1)/2),ramp=0
     for(let u=from;u<=b;u++){
      const k=first+u*dir
      if(g.excluded[k]||cfg.rgb&&P.greenSum[k]>g.greencut)vegetation++
      if(!isFiniteN(low[k]))continue
      found++
      const span=top[k]-low[k]
      if(span>height*.48&&top[k]>lo+.6*height&&low[k]<hi-.24*height)column++
      if(low[k]>lo+height*.18&&low[k]<hi-height*.18&&span<height*.32)ramp++
      if(u===b||!isFiniteN(low[k+dir]))continue
      // Match the abrupt change in the lower envelope. Returns above the
      // higher terrace must not shift the inferred wall towards the roof.
      const fall=(clamp(low[k],lo,hi)-clamp(low[k+dir],lo,hi))*Math.sign(delta)
      if(fall>peak&&fall>.42*height){peak=fall;cut=u}
     }
     if(ramp>=2||vegetation>=(b-from+1)*.68)continue
     const strong=column>0||b===from+1&&peak>.62*height
     if(!strong&&found>2&&peak<.65*height)continue
     const q={a,from,b,cut,hi,lo,delta,strong,base:first}
     candidates.push(q)
     sites[first+cut*dir]=candidates.length
    }
   }
   for(const q of candidates){
    const {a,from,b,cut,hi,lo,base,delta}=q
    let similar=0,proof=0
    const offsets=[]
    for(const v of [-2,-1,1,2]){
     if(a+v<0||a+v>=rows)continue
     for(let u=Math.max(0,cut-2);u<=Math.min(length-2,cut+2);u++){
      const r=candidates[sites[(a+v)*across+u*dir]-1]
      if(!r||delta*r.delta<=0||Math.abs(r.hi-hi)>tol*2||Math.abs(r.lo-lo)>tol*2)continue
      similar++;if(r.strong){proof++;offsets.push(r.cut)}
      break
     }
    }
    // A gap alone cannot establish a wall. Require actual sharp/stacked
    // returns here or repeated supporting traces along the same edge.
    if(similar<1||!q.strong&&proof<2||q.strong&&!proof&&similar<2)continue
    if(q.strong)offsets.push(cut)
    offsets.sort((a,b)=>a-b)
    const boundary=clamp(offsets[Math.floor(offsets.length/2)]??cut,from,b-1)
    const left=base+from*dir,right=base+b*dir
    let conflict=false
    for(let u=from+1;u<b;u++)if(used[base+u*dir])conflict=true
    if(conflict)continue
    for(let u=from+1;u<b;u++){
     const k=base+u*dir
     if(measured(k)||mask[k]===4)continue
     const step=u<=boundary?dir:-dir,j=u<=boundary?left:right
     const slope=(dtm[j]-dtm[j-2*step])*.5
     dtm[k]=dtm[j]+clamp(slope*Math.abs(k-j)/dir,-tol,tol)
     mask[k]=3;review.quality[k]=1;used[k]=1;stats.stepCells++
    }
    const at=base+boundary*dir
    edges[at]|=dir===1?1:2
    stats.edges++
   }
  }
  return edges
 }

 function screen(P,stats){
  const {g,z,dx,dy,labels,greenSum,veg,count}=P,{w,h,n,s}=g

  const plane=fit(g,z,dx,dy,2),height=plane.out
  const rejection=plateaus(g,height,P)
  const keep=new Uint8Array(n)
  const dirs=[[1,0],[0,1],[1,1],[1,-1]]
  for(let i=0;i<n;i++){
   if(!isFiniteN(height[i])||rejection[i]===2)continue
   const {band,slope,window}=settingsAt(i),maxR=clamp(Math.ceil(window/s),2,48)
   const x=i%w,y=Math.floor(i/w),v=height[i]
   const known=labels[i]>0,green=cfg.rgb&&veg[i]%2===1
   let up=0,down=0,good=0,close=0
   for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
    if(!a&&!b||x+a<0||x+a>=w||y+b<0||y+b>=h)continue
    const diff=height[i+a+b*w]-v
    if(!isFiniteN(diff))continue
    good++
    const lim=band*1.6+s*slope*(a&&b?1.414:1)
    if(diff>lim)up++
    else if(diff< -lim)down++
    else close++
   }
   if(good>=3&&!close&&(up===good||down===good))continue
   if(good>=4&&Math.max(down,up)>good*.74)continue
   const noisy=!known&&veg[i]>=2,thresh=Math.max(.16,band*2.15)*(known?1.7:green?.82:1)
   let peaks=0,pits=0,jumps=0
   for(const [a,b] of dirs){
    const step=a+b*w
    let ah=0,bh=0,al=0,bl=0,lastA=v,lastB=v,dropA=0,dropB=0
    const len=Math.min(maxR,a?Math.min(x,w-1-x):maxR,b?Math.min(y,h-1-y):maxR)
    const dist=s*(a&&b?1.414:1)
    for(let k=1;k<=len;k++){
     const left=height[i-step*k],right=height[i+step*k]
     const allowance=thresh+Math.min(k*dist*(noisy?.105:.18),.9)+Math.max(0,k*dist-window*.55)*.06
     if(isFiniteN(left)){
      ah=Math.max(ah,v-left-allowance);al=Math.max(al,left-v-allowance)
      dropA=Math.max(dropA,lastA-left);lastA=left
     }
     if(isFiniteN(right)){
      bh=Math.max(bh,v-right-allowance);bl=Math.max(bl,right-v-allowance)
      dropB=Math.max(dropB,lastB-right);lastB=right
     }
    }
    if(ah>0&&bh>0){
     peaks++
     if(Math.min(dropA,dropB)>band+dist*slope*.74)jumps++
    }
    if(al>0&&bl>0)pits++
   }
   if(jumps>=2||jumps>=1&&!known&&(peaks>1||green||noisy))continue
   if(!known&&((peaks>=2&&noisy)||(green&&peaks>=2)||pits>=3&&count[i]<4||stats.rich&&!good))continue
   keep[i]=1
  }
  // Establish a terrain trend from the survey's own reliable bare-earth
  // returns. Sparse or absent class labels must not fabricate a flat plane.
  let support,guide
  if(stats.rich&&cfg.prior){
   const seed=new Float32Array(n).fill(NaN)
   for(let i=0;i<n;i++)if(keep[i]&&labels[i])seed[i]=z[i]
   guide=fit(g,seed,dx,dy,2).out
   support=bridge(P,guide,true).mask
  }
  // With unclassified RGB, build a second reference from low-spread,
  // continuous patches. This catches rough crowns wider than one window.
  if(!guide&&stats.tall>stats.cells*.01){
   const seed=new Float32Array(n).fill(NaN)
   let reliable=0
   for(let i=0;i<n;i++){
    if(!keep[i]||veg[i]>=2)continue
    const {band,slope}=settingsAt(i)
    const x=i%w,y=Math.floor(i/w)
    let nearby=0
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
     if(x+a<0||x+a>=w||y+b<0||y+b>=h)continue
     const j=i+a+b*w
     if(veg[j]>=2||!keep[j]||Math.abs(height[j]-height[i])>band+s*slope*1.45)continue
     nearby++
    }
    if(nearby>=6){seed[i]=z[i];reliable++}
   }
   if(reliable>stats.cells*.08){
    guide=fit(g,seed,dx,dy,2).out
    support=bridge(P,guide,true).mask
   }
  }
  const candidates=height.slice()
  for(let i=0;i<n;i++){
   if(!keep[i]){candidates[i]=NaN;continue}
   if(labels[i])continue
   const band=settingsAt(i).band
   const leafy=cfg.rgb&&veg[i]%2===1
   const canopy=veg[i]>=2
   if(stats.rich&&support&&!support[i]&&(canopy||leafy)&&stats.tall>stats.cells*.15){candidates[i]=NaN;keep[i]=0;continue}
   if(support&&support[i]){
    const diff=height[i]-guide[i]
    const steep=Math.hypot(plane.gx[i],plane.gy[i])
    const tolerance=band*(leafy?1.3:1.8)+Math.min(.24,.2*steep)
    if(diff>tolerance*(canopy?.92:1.25)||diff< -tolerance*(canopy?1.65:2.3)){
     candidates[i]=NaN;keep[i]=0
    }
   }
  }
  // Reject unsupported local peaks in the remaining lower surface. Fit
  // across the lower returns, never across first echoes from the canopy.
  for(let i=0;i<n;i++){
   if(!keep[i]||labels[i])continue
   const band=settingsAt(i).band
   const x=i%w,y=Math.floor(i/w),v=candidates[i]
   let higher=0,lower=0,similar=0
   const limit=band*(cfg.rgb&&veg[i]%2?1.4:1.9)
   for(const [a,b] of dirs){
    if(x<a||x>=w-a||y<Math.abs(b)||y>=h-Math.abs(b))continue
    const offset=a+b*w,delta=v-(candidates[i-offset]+candidates[i+offset])*.5
    if(!isFiniteN(delta))continue
    if(delta>limit)higher++
    else if(delta< -limit*1.5)lower++
    else similar++
   }
   if(higher>=2&&higher>=similar&&(veg[i]>=2||!similar)||lower>=3&&count[i]<8||!higher&&!similar&&!lower&&veg[i]>=2&&!support?.[i])keep[i]=0
  }
  for(let i=0;i<n;i++)if(!keep[i])z[i]=NaN
  const base=fit(g,z,dx,dy,2)
  if(guide){
   for(let i=0;i<n;i++){
    if(!support[i]||!isFiniteN(base.out[i]))continue
    if(labels[i])continue
    const weight=veg[i]>=2?.65:.34
    base.out[i]+=weight*(guide[i]-base.out[i])
   }
  }
  Object.assign(g,base,{labels,veg,greencut:stats.greencut})
  const local=cfg.edits.some(e=>e[4]==='crest')
  if(cfg.crest||local||cfg.correct){
   note(44,'Checking hilltops against both slopes')
   const region=local?new Uint8Array(n):null
   if(local)editCells(g,(i,type)=>{if(type==='crest')region[i]=1})
   recoverCrests(P,plane,rejection,guide,support,region)
  }
  return guide
 }
 // Look for a rounded rise between two previously accepted flanks.
 // Only measured low returns can be restored. Never use an interpolated
 // guide height as a point or feed a recovered cell back in as an anchor.
 function recoverCrests(P,plane,rejection,guide,support,region){
  const {g,count,foot,veg}=P,{w,h,n,s}=g,{out:H,gx,gy}=plane
  const {band,slope,window}=cfg
  const valid=new Uint8Array(n),restored=new Uint8Array(n)
  const eps=Math.min(.35,Math.max(.055,band*1.5+Math.min(.10,s*.055)))
  const maxGrade=slope*s
  const reach=Math.min(160,Math.ceil(Math.min(120,Math.max(48,5*window))/s))
  // A local tangent must agree with most adjacent low returns. Rough
  // patches under tall vegetation require support in several directions.
  for(let i=w+1;i<n-w-1;i++){
   const x=i%w
   if(!x||x===w-1||!isFiniteN(H[i])||rejection[i]===2||foot[i]!==1)continue
   if(isFiniteN(g.out[i])){valid[i]=2;continue}
   if(!count[i]||Math.hypot(gx[i],gy[i])>maxGrade)continue
   if(support?.[i]&&H[i]<=guide[i])continue
   let votes=0
   for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++)if(a||b){
    const j=i+a+b*w
    if(rejection[j]!==2&&Math.abs(H[j]-H[i]-gx[i]*a-gy[i]*b)<=eps)votes++
   }
   if(votes>=(veg[i]>=2?6:5))valid[i]=1
  }
  function joined(i,j,a,b){
   const dz=H[j]-H[i],tx=(gx[i]+gx[j])*.5,ty=(gy[i]+gy[j])*.5
   return Math.abs(dz)<=maxGrade*(a&&b?Math.SQRT2:1)+band&&
    Math.abs(dz-a*tx-b*ty)<=eps&&Math.hypot(gx[i]-gx[j],gy[i]-gy[j])<=eps+Math.min(.2,maxGrade*.2)
  }
  // Before adding a hilltop to the automatic classification, compare it
  // with the original terrain on every side, including oblique flanks.
  // A good profile in one direction cannot justify a jump in another.
  function fitsTerrain(i){
   if(count[i]<3)return false
   const x=i%w
   for(let v=-4;v<=4;v++)for(let u=-4;u<=4;u++){
    const j=i+v*w+u
    if(x+u<0||x+u>=w||j<0||j>=n||!isFiniteN(g.out[j]))continue
    if(Math.abs(H[i]-g.out[j])>maxGrade*Math.hypot(u,v))return false
   }
   return true
  }
  // Automatic recovery is stricter than explicit hilltop recovery. The
  // original ground must climb towards the opening on BOTH sides. Use
  // observations behind each end, never the proposed crest itself.
  function approach(i,step){
   const v=g.out[i],grade=[]
   for(let p=1;p<=6;p++){
    const j=i+p*step
    if(j<0||j>=n||Math.abs(j%w-i%w)>p||foot[j]!==1)break
    if(valid[j]!==2)continue
    const m=(v-g.out[j])/p
    if(!isFiniteN(m))continue
    grade.push(m)
   }
   if(grade.length<2)return NaN
   grade.sort((a,b)=>a-b)
   const m=grade[grade.length>>1]
   if(m<Math.max(.035*s,band*.62)||grade[0]<-band*.5)return NaN
   return m
  }
  function flanks(i,k,step){
   const end=i+k*step,left=approach(i,-step),right=approach(end,step)
   if(!isFiniteN(left+right))return false
   // Predict the broad curve from the flanks. Large disagreement along
   // the interior suggests a different surface (for example, a canopy).
   let votes=0
   for(let p=1;p<k;p++){
    const t=p/k,u=1-t
    const curve=(u*u*(1+2*t))*g.out[i]+(t*t*(1+2*u))*g.out[end]+k*u*t*(u*left+t*right)
    const width=eps*2+Math.min(2.5,k*u*t*(left+right)*.31)
    if(Math.abs(H[i+p*step]-curve)<=width)votes++
   }
   return votes>=(k-1)*.65
  }
  // Test four directions for a smooth rise and fall across a gap. Reject
  // flat elevated strips, step edges and patches with no grounded far side.
  for(const [a,b] of [[1,0],[0,1],[1,1],[1,-1]]){
   const step=a+b*w,limit=Math.floor(reach/(a&&b?Math.SQRT2:1))
   for(let i=0;i<n;i++){
    if(valid[i]!==2||valid[i+step]!==1)continue
    let k=1,peak=-Infinity
    while(k<=limit&&valid[i+k*step]&&joined(i+(k-1)*step,i+k*step,a,b)){
     const j=i+k*step
     if(valid[j]===2)break
     peak=Math.max(peak,H[j]);k++
    }
    const end=i+k*step
    if(k<4||k>limit||valid[end]!==2||!joined(end-step,end,a,b))continue
    if(!cfg.crest&&!region&&!flanks(i,k,step))continue
    if(peak<Math.max(H[i],H[end])+eps)continue
    let rise=0,raised=0,leaf=0
    for(let j=1;j<k;j++){
     const p=i+j*step,delta=H[p]-H[i]-(H[end]-H[i])*j/k
     rise=Math.max(rise,delta)
     if(delta>eps)raised++
     if(cfg.rgb&&veg[p]%2)leaf++
    }
    if(raised<(k-1)*.55||rise<Math.max(eps*3,leaf>k*.4?1.6:.5))continue
    for(let j=1;j<k;j++)restored[i+j*step]=1
   }
  }
  // Extend only along matching slopes. Require multiple independent
  // neighbours and bound the distance from a confirmed cross section.
  const rounds=Math.min(12,Math.ceil(Math.min(window,12)/s))
  for(let r=1;r<=rounds;r++){
   let added=0
   for(let i=0;i<n;i++){
    if(valid[i]!==1||restored[i])continue
    let votes=0
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
     const j=i+a+b*w
     if(restored[j]&&restored[j]<=r&&joined(i,j,a,b))votes++
    }
    if(votes>=2){restored[i]=r+1;added++}
   }
   if(!added)break
  }
  if(!cfg.crest&&!region)for(let i=0;i<n;i++)if(restored[i]&&!fitsTerrain(i))restored[i]=0
  for(let i=0;i<n;i++){
   if(!restored[i])continue
   if(region&&!region[i]){restored[i]=0;continue}
   g.out[i]=H[i];g.gx[i]=gx[i];g.gy[i]=gy[i]
  }
  g.restored=restored
 }
 function classify(x,y,z,i,cl,ex,early,track=false){
  if(i<0||rawOutlier(grid,i,z,cl,early)||!groundCandidate(x,y,z,i,cl,ex,early))return false
  if(!groundOutlier(grid,i,x,y,z))return true
  if(track)grid.noise.after++
  return false
 }
 function groundCandidate(x,y,z,i,cl,ex,early){
  if(cfg.adaptive)return trialPoint(x,y,z,i,cl,ex,early)
  const {w,l,t,s,out,gx,gy,labels,veg}=grid
  if(i<0||!isFiniteN(out[i])||blocked(cl)||early&&cl!==2)return false
  const du=(x-l)/s-i%w,dv=(t-y)/s-Math.floor(i/w)
  const delta=z-out[i]-du*gx[i]-dv*gy[i]
  const local=grid.relief?.[i]
  const band=grid.tuning?settingsAt(i).band:local&&cfg.smart&&!cfg.locks?.band?cfg.band*(local===1?.9:local===3?1.12:1):cfg.band
  if(Math.abs(delta)>band)return false
  if(local&&cfg.rgb&&ex>grid.greencut&&delta>band*(local===1?.5:.75))return false
  if(cfg.prior&&labels[i]&&cl!==2&&delta>(grid.tuning?band:cfg.band)*.58)return false
  if(cfg.rgb&&cl!==2&&ex>grid.greencut&&delta>(grid.tuning?band:cfg.band)*(veg[i]>=2?.36:.65))return false
  return true
 }
 function editCells(g,fn){
  const {l,t,w,h,s}=g
  for(const [x,y,rad,z,type,target] of cfg.edits){
   if(type==='cover'||type==='wall')continue
   const a=(x-l)/s,b=(t-y)/s,r=rad/s
   for(let v=Math.max(0,Math.floor(b-r));v<=Math.min(h-1,b+r);v++)for(let u=Math.max(0,Math.floor(a-r));u<=Math.min(w-1,a+r);u++){
    if((a-u)**2+(b-v)**2<=r*r)fn(v*w+u,type,target)
   }
  }
 }

 // Use the 3.22 surface as a boundary for remaining enclosed holes.
 // This pass never changes point classification or surveyed elevations.
 function closeTerrainHoles(P,z,mask){
  if(!cfg.extend||!grid.tuning&&!(cfg.fill>0))return 0
  const {g:{w,h,n},foot}=P
  const state=new Uint8Array(n),queue=new Int32Array(n)
  let end=0
  function outside(i){
   if(!mask[i]&&!state[i]){state[i]=4;queue[end++]=i}
  }
  // Use the same four-neighbour connectivity as the survey footprint.
  // Protect the entire exterior, water and blanks connected to them.
  for(let i=0;i<n;i++)if(!mask[i]&&(foot[i]>1||grid.tuning&&!settingsAt(i).fill||i<w||i>=n-w||i%w===0||i%w===w-1))outside(i)
  for(let p=0;p<end;p++){
   const i=queue[p],x=i%w
   if(x)outside(i-1)
   if(x<w-1)outside(i+1)
   if(i>=w)outside(i-w)
   if(i<n-w)outside(i+w)
  }
  // A broad void can have a narrow fringe of earlier estimates. When
  // more than half of such a region is still empty and ground surrounds
  // it, solve from the ground rim, not from the ends of that fringe.
  // Otherwise keep every 3.22 value and only patch missing cells.
  const solve=new Uint8Array(n)
  let closed=0,sealed
  function visit(i){
   if(state[i]===4){sealed=false;return}
   if(state[i]||mask[i]===1||mask[i]>=4)return
   state[i]=3;queue[end++]=i
  }
  for(let i=0;i<n;i++)if(!mask[i]&&!state[i]){
   end=0;sealed=true;visit(i)
   let missing=0
   for(let p=0;p<end;p++){
    const k=queue[p],x=k%w
    if(!mask[k])missing++
    if(x===0||x===w-1||k<w||k>=n-w)sealed=false
    if(x)visit(k-1)
    if(x<w-1)visit(k+1)
    if(k>=w)visit(k-w)
    if(k<n-w)visit(k+w)
   }
   closed+=missing
   const full=sealed&&missing*2>end
   for(let p=0;p<end;p++)if(full||!mask[queue[p]])solve[queue[p]]=1
  }
  if(!closed)return 0
  state.fill(0)
  // Seed each enclosed span by continuing the surrounding slopes in
  // both directions. A plane on the rim remains a plane across the gap.
  const weights=new Float32Array(n)
  let count=0
  function pin(i){if(!solve[i]&&mask[i])state[i]=1}
  for(let i=w;i<n-w;i++){
   if(!solve[i])continue
   const left=i-1
   while(i<n&&solve[i])i++
   if(i===n)throw Error("Invalid terrain outline.")
   const right=i
   for(let k=left+1;k<right;k++){
    z[k]=z[left]+(z[right]-z[left])*(k-left)/(right-left)
    weights[k]=(k-left)*(right-k)
    state[k]=2;queue[count++]=k
    pin(k-1);pin(k+1);pin(k-w);pin(k+w)
   }
  }
  for(let p=0;p<count;p++){
   const i=queue[p]
   if(state[i-w]===2)continue
   const top=i-w
   let bottom=i+w
   while(state[bottom]===2)bottom+=w
   for(let k=i;k<bottom;k+=w){
    const across=z[top]+(z[bottom]-z[top])*(k-top)/(bottom-top)
    const vertical=((k-top)/w)*((bottom-k)/w)
    z[k]+=(across-z[k])*weights[k]/(weights[k]+vertical)
   }
  }
  // Continue the 3.22 membrane with the boundary elevations fixed.
  membrane(z,state,w,h,0,true)
  for(let k=0;k<count;k++)if(!mask[queue[k]])mask[queue[k]]=3
  return closed
 }
 // Finish on actual returns. A user-entered survey level is a constraint,
 // never a synthetic classified point.
 // A second, independent reference from source returns. Do not use
 // ground decisions, filled cells, class-2 averages or the display sample.
 function beginReview(P){
  const {g,raw}=P
  const plane=fit(g,raw.z,raw.dx,raw.dy,true)
  const width=clamp(cfg.band*2,.08,.42)
  // Transport the observed lower return to the cell centre before
  // selecting its neighbourhood. This avoids favouring the downhill edge.
  for(let i=0;i<g.n;i++)plane.out[i]=raw.z[i]-plane.gx[i]*raw.dx[i]-plane.gy[i]*raw.dy[i]
  P.raw=null
  return {...plane,width,avg:new Float32Array(g.n),hits:new Uint32Array(g.n)}
 }
 function addLow(r,g,i,x,y,v){
  const u=(x-g.l)/g.s-i%g.w,b=(g.t-y)/g.s-Math.floor(i/g.w)
  const z=v-u*r.gx[i]-b*r.gy[i]
  if(!(Math.abs(z-r.out[i])<=(g.tuning?clamp(settingsAt(i).band*2,.08,.42):r.width)))return
  r.avg[i]+=(z-r.avg[i])/(++r.hits[i])
 }
 function finishReview(P,r,dtm,mask){
  const {g,count}=P,{w,h,n,s}=g,{avg,hits,gx,gy}=r
  const quality=new Uint8Array(n),queue=new Uint32Array(n)
  const tol=round(clamp(2.2*cfg.band,.15,.75))
  const eps=clamp(cfg.band*1.65+Math.min(.1,s*.055),.07,.4)
  for(let i=0;i<n;i++)if(hits[i]<3||P.foot[i]!==1)avg[i]=NaN
  // Flat roofs, unsupported ledges and rough crowns cannot validate
  // a terrain elevation just because they have many returns.
  let tail=0
  editCells(g,(i,type)=>{if(type!=='crest'&&mask[i])quality[i]=3})
  function link(i,j,a,b){
   const dz=avg[j]-avg[i]
   return Math.abs(dz)<=s*Math.max(settingsAt(i).slope,settingsAt(j).slope)*(a&&b?Math.SQRT2:1)+eps&&
     Math.abs(dz-(gx[i]+gx[j])*.5*a-(gy[i]+gy[j])*.5*b)<=eps
  }
  for(let i=0;i<n;i++){
   if(quality[i]===3||mask[i]===4){quality[i]=3;continue}
   quality[i]=1
   if(!isFiniteN(avg[i])||hits[i]<Math.min(6,.06*count[i]))continue
   const x=i%w,y=Math.floor(i/w)
   let votes=0,horizontal=0,vertical=0
   for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
    const j=i+a+b*w
    if((!a&&!b)||x+a<0||x+a>=w||y+b<0||y+b>=h||quality[j]===3)continue
    if(link(i,j,a,b)){votes++;if(a)horizontal++;if(b)vertical++}
   }
   if(votes<4||!horizontal||!vertical)continue
   // Start from measured cells where low returns agree or lie below the DTM.
   // without using the DTM to select or adjust any of the source heights.
   if((mask[i]===1||mask[i]===5)&&avg[i]-dtm[i]<=tol){
    quality[i]=2;queue[tail++]=i
   }else quality[i]=4
  }
  let head=0
  const maxSteps=Math.min(128,Math.ceil(Math.min(120,Math.max(50,cfg.window*4))/s))
  // A raised surface at the survey edge may be the top of vegetation.
  // Look for measured support on opposite sides before ranking it.
  const bracket=new Uint8Array(n)
  for(const [a,b] of [[1,0],[0,1],[1,1],[1,-1]]){
   const reach=Math.floor(maxSteps/Math.hypot(a,b)),step=a+b*w
   for(let start=0;start<n;start++){
    if((!a||start%w>0)&&(!b||start-b*w>=0&&start-b*w<n))continue
    let last=-1
    for(let i=start;i>=0&&i<n;i+=step){
     if(quality[i]===2){
      if(last>=0&&(i-last)/step<=2*reach){
       for(let j=last+step;j!==i;j+=step){
        if((j-last)/step<=reach&&(i-j)/step<=reach)bracket[j]=1
       }
      }
      last=i
     }
     if(a&&i%w===w-1)break
    }
   }
  }
  for(let k=0;head<tail&&k<maxSteps;k++){
   const stop=tail
   while(head<stop){
    const i=queue[head++],x=i%w
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
     const j=i+a+b*w
     if(x+a<0||x+a>=w||quality[j]!==4||!link(i,j,a,b))continue
     quality[j]=2;queue[tail++]=j
    }
   }
  }
  for(let i=0;i<n;i++)if(!mask[i])quality[i]=0;else if(quality[i]===4||quality[i]===2&&!bracket[i]&&avg[i]-dtm[i]>tol)quality[i]=1
  return {avg,hits,quality,tol,width:r.width}
 }
 // The first ground filter may discard an entire shoulder along with
 // a wide crest. Use measured, low-spread class 2 clusters to recover
 // the approach slopes, only when the survey class option is active.
 function shoulderHeights(P){
  if(!cfg.prior)return null
  const {g,z,top,labels,dx,dy}=P,seed=new Float32Array(g.n).fill(NaN)
  let samples=0
  for(let i=0;i<g.n;i++)if(labels[i]>=3&&top[i]-z[i]<=settingsAt(i).slope*g.s+settingsAt(i).band*2){
   seed[i]=z[i];samples++
  }
  if(samples<6)return null
  return fit(g,seed,dx,dy,true).out
 }
 // Reconstruct the shape from measured ground BEFORE looking at low
 // returns. Do not feed inserted heights back into any fit or point class.
 function terrainPattern(g,dtm,mask,quality,shoulders,foot){
  const {w,h,n,s}=g
  const trend=new Float32Array(n),weight=new Float32Array(n)
  const band=clamp(cfg.band,.025,.28)
  const reach=Math.min(160,Math.ceil(Math.min(120,Math.max(45,5*cfg.window))/s))
  const usable=i=>(mask[i]===1||(mask[i]===2||mask[i]===3)&&isFiniteN(shoulders?.[i]))&&quality[i]!==3
  const level=i=>mask[i]===1?dtm[i]:shoulders[i]
  const gap=i=>(mask[i]===2||mask[i]===3)&&quality[i]!==3
  const open=i=>gap(i)&&!usable(i)||!mask[i]&&foot?.[i]===1
  // Robust one-sided derivative on each measured shoulder. Require
  // at least two more observations beyond the anchor. Stop at breaks.
  const slopes=[]
  function tangent(i,step,avail,limit){
   slopes.length=0
   for(let k=1;k<=Math.min(5,avail);k++){
    const j=i+step*k
    if(!usable(j))break
    const m=(level(j)-level(i))/k
    if(Math.abs(m)>limit+band/k)break
    slopes.push(m)
   }
   if(slopes.length<2)return NaN
   slopes.sort((a,b)=>a-b)
   const mid=slopes.length>>1,m=(slopes[mid]+slopes[(slopes.length-1)>>1])*.5
   if(slopes.at(-1)-slopes[0]>band*2+limit*.25)return NaN
   return clamp(m,-limit,limit)
  }
  for(const [a,b] of [[1,0],[0,1],[1,1],[1,-1]]){
   const step=a+b*w,dist=Math.hypot(a,b),limit=cfg.slope*s*dist
   const span=Math.floor(reach/dist)
   for(let i=0;i<n;i++){
    if(!usable(i)||!open(i+step))continue
    const x=i%w,y=Math.floor(i/w)
    const back=Math.min(a?x:6,b>0?y:b<0?h-1-y:6)
    const forward=Math.min(a?w-1-x:Infinity,b>0?h-1-y:b<0?y:Infinity)
    if(back<2||forward<5)continue
    let k=1
    while(k<=span&&k<=forward-2&&open(i+k*step))k++
    const end=i+k*step
    if(k<3||k>span||k>forward-2||!usable(end))continue
    const left=-tangent(i,-step,back,limit),right=tangent(end,step,forward-k,limit)
    const z0=level(i),chord=(level(end)-z0)/k
    if(!isFiniteN(left+right)||Math.abs(chord)>limit)continue
    // Cubic Hermite profile. Its slope is quadratic, so checking its
    // interior extremum plus both endpoints bounds the full segment.
    const B=3*chord-2*left-right,C=left+right-2*chord
    const t=-B/(3*C)
    if(t>0&&t<1&&Math.abs(left+t*B)>limit)continue
    if(Math.max(Math.abs(2*B),Math.abs(2*B+6*C))/k>band+limit*.3)continue
    const confidence=1/(1+k*dist*s/50)
    for(let p=1;p<k;p++){
     const j=i+step*p,u=p/k
     if(!gap(j))continue
     trend[j]+=confidence*(z0+p*(left+u*(B+u*C))-dtm[j])
     weight[j]+=confidence
    }
   }
  }
  for(let i=0;i<n;i++)if(weight[i])trend[i]/=weight[i]
  // At the shoulder itself, require a coherent patch of ground readings.
  if(shoulders)for(let i=w+1;i<n-w-1;i++)if(gap(i)&&usable(i)&&i%w&&i%w<w-1){
   let votes=0
   for(const step of [1,w,w+1,w-1])for(const j of [i-step,i+step]){
    if(usable(j)&&Math.abs(level(j)-level(i))<=cfg.slope*s*(step===1||step===w?1:Math.SQRT2)+band)votes++
   }
   if(votes>=5){trend[i]=level(i)-dtm[i];weight[i]=1}
  }
  // Combine intersecting profiles before consulting the cloud. Carry a
  // trend across local missing transects, with zero displacement at the
  // edge of every gap. No propagation across water, edits or the exterior.
  const list=new Int32Array(n)
  let used=0
  for(let i=w+1;i<n-w-1;i++)if(gap(i)&&i%w&&i%w!==w-1)list[used++]=i
  const value=trend.slice()
  for(let r=0;r<16;r++){
   for(let p=0;p<used;p++){
    const i=list[r%2?p:used-1-p]
    const v=(value[i-1]+value[i+1]+value[i-w]+value[i+w])*.25
    const wt=Math.min(2,weight[i])
    value[i]=(v+wt*trend[i])/(1+wt)
   }
  }
  return {trend:value,weight}
 }
 // Constrain only interpolated transitions around newly recovered ground.
 // Existing steep banks set a lower bound on the allowable grade. A
 // conflict between measured heights is never fixed by moving either.
 function easeEdges(g,dtm,mask,original,quality){
  const {n,w,s}=g,limit=cfg.slope*s
  const indices=new Int32Array(n)
  let length=0
  for(let i=0;i<n;i++){
   if((mask[i]===2||mask[i]===3)&&quality[i]!==3&&
      isFiniteN(original[i]))indices[length++]=i
  }
  for(let p=0;p<24;p++){
   let diff=0
   for(let k=0;k<length;k++){
    const i=indices[p%2?k:length-1-k],x=i%w
    let lo=-Infinity,hi=Infinity
    for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
     const j=i+u+v*w
     if(!mask[j]||i===j||x+u<0||x+u>=w)continue
     const cap=Math.max(limit*(u&&v?Math.SQRT2:1),Math.abs(original[i]-original[j])||0)
     lo=Math.max(lo,dtm[j]-cap);hi=Math.min(hi,dtm[j]+cap)
    }
    const value=lo<=hi?clamp(dtm[i],lo,hi):(lo+hi)*.5
    diff=Math.max(diff,Math.abs(value-dtm[i]))
    dtm[i]=value
   }
   if(diff<.00005)break
  }
 }
 function refineTerrain(g,dtm,mask,review,shoulders,foot,previous){
  const {n,w,s}=g,{quality,avg,tol}=review
  const {trend,weight}=terrainPattern(g,dtm,mask,quality,shoulders,foot)
  const original=previous||dtm.slice(),candidate=new Float32Array(n)
  const band=clamp(cfg.band,.025,.28),limit=cfg.slope*s
  const minChange=Math.max(.025,tol*.25)
  const directions=[1,w,w-1,w+1]
  note(99,'Checking the predicted slopes against low returns')
  // A low average can confirm a profile or veto it. It cannot propose
  // an adjustment, reverse the predicted direction, or create a new rise.
  for(let i=w+1;i<n-w-1;i++){
   if(quality[i]!==2||!(i%w)||i%w===w-1)continue
   const dz=trend[i],err=avg[i]-dtm[i],mag=Math.abs(dz)
   if(mag<minChange||dz*err<=0||Math.abs(err)<minChange)continue
   const gate=tol+mag*.46
   if(Math.abs(err-dz)>gate)continue
   let votes=0,pairs=0,sum=0,support=0,anchors=weight[i]?1:0
   for(const step of directions){
    let same=0
    for(const j of [i-step,i+step]){
     if(quality[j]!==2)continue
     const change=trend[j],diff=avg[j]-dtm[j]
     if(dz*change<=0||Math.abs(change-dz)>tol+.52*limit)continue
     if(change*diff<=0||Math.abs(diff-change)>tol+Math.abs(change)*.46)continue
     const slope=dtm[j]+change-dtm[i]-dz
     if(Math.abs(slope)>limit*(step===1||step===w?1:Math.SQRT2)||
        Math.abs(avg[j]-avg[i]-slope)>tol+.15*limit)continue
     if(weight[j])anchors++
     sum+=change;support+=clamp(diff-change,-band,band);votes++;same++
    }
    if(same===2)pairs++
   }
   if(votes<4||!pairs||anchors<2)continue
   const model=.6*dz+.4*sum/votes
   // The local residual contributes at most half a ground band. Never
   // move through the observed low surface.
   const refined=model+clamp(support/votes*.5,-mag*.15,mag*.15)
   candidate[i]=Math.sign(dz)*Math.min(Math.abs(refined),Math.abs(err)*.98,mag*1.15)
  }
  // Reject isolated proposals and taper the correction into unchanged
  // terrain. Limit the residual gradient, including at protected edges.
  const change=new Float32Array(n)
  const cells=new Int32Array(n)
  let length=0
  for(let i=0;i<n;i++)if(candidate[i]){
   let sum=0,votes=0
   for(const step of directions)for(const j of [i-step,i+step]){
    if(candidate[j]*candidate[i]>0){sum+=candidate[j];votes++}
   }
   if(votes<3)continue
   const v=(sum+candidate[i]*4)/12
   change[i]=Math.sign(v)*Math.min(Math.abs(v),Math.abs(candidate[i]))
   cells[length++]=i
  }
  // Smooth the displacement gradually inside the confirmed footprint only.
  // The convex blend never expands the footprint or increases a shift.
  for(let pass=0;pass<3;pass++){
   for(let k=0;k<length;k++){
    const i=cells[k],sign=Math.sign(change[i])
    const v=(change[i-1]+change[i+1]+change[i+w]+change[i-w])*.25
    candidate[i]=sign*clamp(sign*v,0,Math.abs(change[i]))
   }
   for(let k=0;k<length;k++){
    const i=cells[k]
    change[i]=(candidate[i]+change[i])*.5
   }
  }
  // Limit the change of gradient as well as the absolute grade. Cap
  // the adjustment from the two sides together to avoid a row of peaks
  // or pits at the transition to unchanged terrain.
  for(let pass=0;pass<8;pass++){
   let moved=false
   for(let k=0;k<length;k++){
    const i=cells[pass%2?k:length-1-k],sign=Math.sign(change[i])
    let m=Math.abs(change[i])
    for(const step of directions){
     const j=i-step,l=i+step
     if(!mask[j]||!mask[l])continue
     const turn=sign*(2*dtm[i]-dtm[j]-dtm[l])
     const cap=(band*.9+limit*.055)*(step===1||step===w?1:2)
     const bound=(Math.max(0,-turn)+cap+sign*(change[j]+change[l]))*.5
     m=Math.min(m,Math.max(0,bound))
    }
    if(m+1e-5<Math.abs(change[i])){change[i]=sign*m;moved=true}
   }
   if(!moved)break
  }
  // Tighten only towards zero. Both sides of every edge stay within
  // max(previous grade, configured grade). Never level real cliffs.
  for(let pass=0;pass<64;pass++){
   let moved=false
   for(let k=0;k<length;k++){
    const i=cells[pass%2?k:length-1-k],sign=Math.sign(change[i])
    let m=Math.abs(change[i])
    for(const step of directions){
     const cap=limit*(step===1||step===w?1:Math.SQRT2)
     for(const j of [i-step,i+step]){
      if(!mask[j])continue
      const rise=(dtm[i]-dtm[j])*sign
      const room=Math.max(0,cap-rise)
      const allowance=Math.min(room,cap*.83)
      m=Math.min(m,Math.max(0,allowance+sign*change[j]))
     }
    }
    if(m<.001)m=0
    if(m+1e-6<Math.abs(change[i])){change[i]=sign*m;moved=true}
   }
   if(!moved)break
   if(pass===63)change.fill(0)
  }
  let count=0,before=0,after=0,adjusted=0,added=0
  for(let i=0;i<n;i++)if(quality[i]===2){
   if(Math.abs(avg[i]-original[i])>tol)before++
   if(Math.abs(change[i])>=.001){
    dtm[i]+=change[i]
    adjusted++
   }
  }
  if(previous)easeEdges(g,dtm,mask,original,quality)
  for(let i=0;i<n;i++)if(mask[i]){
   if(quality[i]===2&&Math.abs(avg[i]-dtm[i])>tol)after++
   if(!isFiniteN(original[i]))added++
   else if(Math.abs(dtm[i]-original[i])>=.01)count++
  }
  return {original,count,before,after,adjusted,added}
 }
function outputClass(keep,cl){
  if(keep)return 2
  if(!source.las)return 1
  return cl===2?1:cl
 }
 async function directSurface(){
  const g=grid=await bounds(),{n,w,h,s,l,t}=g
  const dsm=cfg.product==='dsm',paletteOnly=cfg.product==='palette'
  if(!dsm&&!source.las)throw Error('Open a local LAS with class labels or choose automatic ground.')
  if(cfg.noiseBefore&&!paletteOnly)await scanNoise(g)
  const choices=cfg.classes?.length?new Set(cfg.classes):null
  if(choices&&!source.las)throw Error('Select all points or open a local LAS with classification codes.')
  const cap=Math.min(total,cfg.preview),codes=new Uint8Array(cap),classes=new Float64Array(256)
  ground=new Float32Array(cap*3);other=new Float32Array(cap*3)
  groundN=otherN=0
  const dtm=new Float32Array(n).fill(NaN),count=new Uint32Array(n),foot=new Uint8Array(n)
  let rand=123,before=0,after=0,eligible=0
  await read((x,y,z,cl,ex,early)=>{
   const i=cell(x,y)
   if(i<0)return
   const code=source.las?cl:1
   classes[code]++
   const a=code===2?ground:other
   let k=code===2?groundN++:otherN++
   if(k>=cap){rand=(Math.imul(1664525,rand)+1013904223)>>>0;k=Math.floor(rand/4294967296*(k+1))}
   if(k<cap){a[k*3]=x;a[k*3+1]=y;a[k*3+2]=z;if(code!==2)codes[k]=code}
   // The survey footprint includes non-ground observations. Only class
   // 2 supplies DTM elevations. Keep water-only cells out of the fill.
   if(!dsm&&!paletteOnly){
    if(code===9){if(!foot[i])foot[i]=2}
    else foot[i]=1
   }
   if(paletteOnly||(dsm?choices&&!choices.has(code):code!==2))return
   if(rawOutlier(g,i,z,cl,early)){before++;return}
   foot[i]=1;eligible++
   const c=++count[i]
   dtm[i]=c===1?z:dsm?Math.max(z,dtm[i]):dtm[i]+(z-dtm[i])/c
  },g.sourceNoise?21:10,81,null,paletteOnly?'Reading LAS classes':dsm?'Finding the highest surface':'Reading class 2 ground')
  skipped=total-groundN-otherN
  if(!groundN&&!otherN)throw Error('No usable points.')
  if(!eligible&&!paletteOnly)throw Error(dsm?'No points match those classes. Choose all points.':'No class 2 ground found. Choose automatic ground.')
  let support={}
  if(!paletteOnly){
   if(!dsm&&cfg.noiseAfter){
    note(84,'Checking class 2 ground for isolated cells')
    const min=noiseLimits(g,dtm,dtm,-1,true),max=noiseLimits(g,dtm,dtm,1,true)
    for(let i=0;i<n;i++)if(dtm[i]<min[i]||dtm[i]>max[i]){dtm[i]=NaN;after+=count[i]}
   }
   note(89,'Checking gaps between measurements')
   const P={g,foot}
   interior(P)
   cfg.fill=dsm?s*1.5:Math.max(3,s*3);cfg.extend=!dsm
   support=bridge(P,dtm)
   if(!dsm){
    note(95,'Filling enclosed gaps from surrounding class 2 terrain')
    const closed=closeTerrainHoles(P,dtm,support.mask)
    support.closed=closed
    support.filled+=closed
    support.uncertain+=closed
   }
   if(!support.measured)throw Error('No surface support. Check the input classes.')
  }
  const low=ground.slice(0,groundN*3),high=other.slice(0,otherN*3)
  ground=other=null
  postMessage({done:true,direct:true,dsm,classes,otherCodes:codes.slice(0,otherN),noise:{before,after},groundN,otherN,skipped,low,high,w,h,l,t,s,controls:0,steep:0,dtm:paletteOnly?null:dtm,...support})
 }

 async function run(P,stats){
  const {g,used}=P,{n,l,t,w,h,s}=g
  interior(P)
  editCells(g,(i,type)=>{if(type!=='crest'){P.z[i]=NaN;P.labels[i]=0}})
  if(cfg.adaptive)classifySurvey(P,stats)
  else if(cfg.zones){note(34,'Separating local slopes, vegetation and bare ground');segmentGround(P,stats)}
  note(cfg.adaptive?44:39,'Joining supported ground measurements')
  const shoulders=cfg.correct?shoulderHeights(P):null
  if(!cfg.adaptive)screen(P,stats)
  if(cfg.adaptive&&cfg.steps!==false)prepareSteps(P)
  if(cfg.adaptive){note(45,'Checking dense cover and hidden wall edges');planRepairs(P,stats)}
  note(46,'Finding the lower surface of the source cloud')
  if(g.excluded)for(let i=0;i<n;i++)if(g.excluded[i])g.out[i]=NaN
  if(cfg.noiseAfter)await checkGroundNoise(g)
  const check=beginReview(P)
  const z=new Float32Array(n),dx=new Float32Array(n),dy=new Float32Array(n),counts=new Float32Array(n)
  let recoveredN=0
  groundN=otherN=0
  const cap=Math.min(used,cfg.preview)
  ground=new Float32Array(cap*3);other=new Float32Array(cap*3)
  const codes=new Uint8Array(cap),classes=new Float64Array(256)
  let rand=123
  function sample(a,k,x,y,val,code){
   classes[code]++
   if(k>=cap){rand=(Math.imul(1664525,rand)+1013904223)>>>0;k=Math.floor(rand/4294967296*(k+1));if(k>=cap)return}
   if(a===other)codes[k]=code
   a[k*3]=x;a[k*3+1]=y;a[k*3+2]=val
  }
  await read((x,y,v,cl,ex,early)=>{
   const i=cell(x,y)
   if(i<0)return
   if(!blocked(cl)&&(!early||cl===2)&&!rawOutlier(g,i,v,cl,early)&&!groundOutlier(g,i,x,y,v))addLow(check,g,i,x,y,v)
   if(g.excluded?.[i])g.zoneStats.excludedPoints++
   if(classify(x,y,v,i,cl,ex,early,true)){
    if(cfg.adaptive)g.zoneStats.points[g.region[i]]++
    if(g.restored?.[i])recoveredN++
    sample(ground,groundN++,x,y,v,2)
    const weight=cl===2&&cfg.prior?4:1
    const f=weight/(counts[i]+=weight)
    z[i]+=(v-z[i])*f;dx[i]+=((x-l)/s-i%w-dx[i])*f;dy[i]+=((t-y)/s-Math.floor(i/w)-dy[i])*f
   }else sample(other,otherN++,x,y,v,outputClass(false,cl))
  },g.groundNoise?63:50,78,null,g.groundNoise?'Collecting cleaned ground points':null)
  for(let i=0;i<n;i++)if(!counts[i])z[i]=NaN
  const otherCodes=codes.slice(0,otherN)
  if(cfg.product==='classify'){
   const low=ground.slice(0,groundN*3),high=other.slice(0,otherN*3)
   ground=other=null
   postMessage({done:true,classes,otherCodes,noise:g.noise,w,h,l,t,s,groundN,otherN,skipped,low,high})
   return
  }
  note(80,'Fitting the ground at each grid centre')
  // Reconstruct the pre-correction DTM without rereading the cloud.
  // Automatic hilltops ONLY add previously unclassified cells. A
  // separate fit keeps all existing measured heights exactly as before.
  const automatic=cfg.correct&&!cfg.crest&&!cfg.edits.some(e=>e[4]==='crest')
  let original=null
  const controls=new Set()
  function pin(grid){
   editCells(g,(i,type,target)=>{
    if(type==='level'&&isFiniteN(target)&&P.foot[i]<2){grid[i]=target;controls.add(i)}
    if(type==='remove'){grid[i]=NaN;controls.delete(i)}
   })
  }
  if(automatic&&recoveredN){
   const base=z.slice()
   for(let i=0;i<n;i++)if(g.restored[i])base[i]=NaN
   const initial=fit(g,base,dx,dy,false).out
   pin(initial)
   const prior=bridge(P,initial)
   for(const i of controls)prior.mask[i]=4
   closeTerrainHoles(P,initial,prior.mask)
   if(prior.measured>=3)original=initial
  }
  const dtm=fit(g,z,dx,dy,false).out
  if(original)for(let i=0;i<n;i++){
   if(!g.restored[i]&&counts[i]&&isFiniteN(original[i]))dtm[i]=original[i]
  }
  pin(dtm)
  note(86,'Following slopes across gaps')
  const {mask,measured,filled,uncertain}=bridge(P,dtm)
  if(measured<3||!groundN)throw Error('Too little reliable ground. Check coverage, grid spacing or survey classes.')
  for(const i of controls)mask[i]=4
  // Flag supported cells next to implausibly large jumps. Preserve the
  // measured heights, including real cliffs, for section review.
  let steep=0

  for(let i=0;i<n;i++){
   if(mask[i]!==1)continue
   const zone=settingsAt(i),jump=Math.max(.45,3*zone.band+1.65*s*zone.slope)
   const v=dtm[i],x=i%w
   if((x&&Math.abs(v-dtm[i-1])>jump)||(x+1<w&&Math.abs(v-dtm[i+1])>jump)||
     Math.abs(v-dtm[i-w])>jump||Math.abs(v-dtm[i+w])>jump){mask[i]=5;steep++}
  }
  note(95,'Checking enclosed gaps')
  let closed=closeTerrainHoles(P,dtm,mask)
  if(original)for(let i=0;i<n;i++)if(!mask[i]&&isFiniteN(original[i])&&P.foot[i]<2){
   mask[i]=3;dtm[i]=original[i];closed++
  }
  note(97,'Comparing the terrain with average low points')
  const review=finishReview(P,check,dtm,mask)
  if(g.excluded)for(let i=0;i<n;i++)if(g.excluded[i]&&mask[i]&&mask[i]!==4){review.quality[i]=1;mask[i]=3;g.zoneStats.estimated++}
  let correction=null
  if(cfg.correct){
   note(98,'Tracing the terrain from both sides of gaps')
   correction=refineTerrain(g,dtm,mask,review,shoulders,P.foot,original)
  }
  let breaks
  if(g.zoneStats){
   note(99,'Checking sharp banks and retaining walls');if(cfg.steps!==false)breaks=respectBreaks(P,dtm,mask,review)
   if(g.stepPlan)finishSteps(P,dtm,mask,review,breaks,z,counts)
   if(g.rebuild&&cfg.steps===false&&cfg.edits.some(e=>e[4]==='wall'))breaks=new Uint8Array(n)
   if(g.rebuild)applyRepairs(P,dtm,mask,review,breaks,z,counts)
   if(g.roads)for(let i=0;i<n;i++)if(g.roads[i]&&!counts[i]){g.roads[i]=0;g.zoneStats.road--}
   for(let i=0;i<n;i++)if(g.excluded[i]&&mask[i]&&mask[i]!==4){review.quality[i]=1;mask[i]=3}
  }
  if(cfg.adaptive)g.zoneStats.example=autoSections(P,dtm,mask,review)
  const low=ground.slice(0,Math.min(cap,groundN)*3),high=other.slice(0,Math.min(cap,otherN)*3)
  ground=other=null
  const finalUncertain=g.zoneStats?mask.reduce((v,k)=>v+(k===3),0):uncertain+closed
  postMessage({done:true,classes,otherCodes,noise:g.noise,repairs:g.repairs,roads:g.roads,vegetation:g.vegetation,region:g.region,review,correction,zones:g.zoneStats,screened:g.excluded,breaks,l,t,w,h,s,groundN,otherN,skipped,recoveredN:g.restored?recoveredN:null,low,high,mask,filled:filled+closed,measured:measured-controls.size,controls:controls.size,steep,uncertain:finalUncertain,closed,dtm,analysis:stats},[low.buffer,high.buffer,mask.buffer,dtm.buffer,review.avg.buffer,review.hits.buffer,review.quality.buffer,...(correction?[correction.original.buffer]:[])])
 }

 // LAS 1.2 point formats 2 and 3. Build a fresh header for each subset.
 // Never copy the original file's point counts, bounds or waveform links.
 async function pointEncoder(compressed){
  const las=source.las,o=cfg.origin
  const gps=!!las&&![0,2].includes(las.fmt),fmt=gps?3:2,stride=gps?34:26
  const offsets=las?.xyzOffset||o,scale=las?.scale||[.001,.001,.001]
  const epsg=Number(cfg.code)>0&&cfg.code<32767?Number(cfg.code):0
  const base=227+(epsg?54+40:0)
  let codec,vlrLen=0
  if(compressed){
   const res=await fetch(new URL('./orbit-laz-323.wasm',self.location.href))
   if(!res.ok)throw Error('Could not load LAZ compression. Retry or save LAS.')
   codec=(await WebAssembly.instantiate(await res.arrayBuffer())).instance.exports
   vlrLen=codec.init(fmt,base)
  }
  const offset=base+(codec?54+vlrLen:0)
  const header=new Uint8Array(offset+(codec?8:0)),v=new DataView(header.buffer)
  const str=(i,s)=>header.set(new TextEncoder().encode(s),i)
  const u16=(i,x)=>v.setUint16(i,x,true),u32=(i,x)=>v.setUint32(i,x,true),real=(i,x)=>v.setFloat64(i,x,true)
  str(0,'LASF');header[24]=1;header[25]=2
  u16(6,gps?las.encoding&1:0)
  str(26,'EXTRACTION');str(58,'Orbit Ground 3.23')
  const now=new Date(),year=now.getUTCFullYear()
  u16(90,Math.floor((now-Date.UTC(year,0,1))/86400000)+1);u16(92,year)
  u16(94,227);u32(96,offset);u32(100,Number(!!epsg)+Number(!!codec))
  header[104]=fmt|(codec?128:0);u16(105,stride)
  for(let k=0;k<3;k++){real(131+8*k,scale[k]);real(155+8*k,offsets[k])}
  if(epsg){
   str(229,'LASF_Projection');u16(245,34735);u16(247,40);str(249,'GeoKeyDirectoryTag')
   ;[1,1,0,4,1024,0,1,1,1025,0,1,1,3072,0,1,epsg,3076,0,1,9001].forEach((q,i)=>u16(281+2*i,q))
  }
  if(codec){
   str(base+2,'laszip encoded');u16(base+18,22204);u16(base+20,vlrLen);str(base+22,'LASzip')
   header.set(new Uint8Array(codec.memory.buffer,codec.vlr(),vlrLen),base+54)
  }
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],byReturn=[0,0,0,0,0]
  const data=new Uint8Array(stride*50000),out=new DataView(data.buffer)
  let pos=0,count=0
  function xyz(k,n){
   if(n< -2147483648||n>2147483647)throw Error('Point coordinates exceed LAS range. Check the input origin.')
   if(n<lo[k])lo[k]=n
   if(n>hi[k])hi[k]=n
   out.setInt32(pos+4*k,n,true)
  }
  function add(x,y,z,ground,raw,j){
   // Export original LAS integers without a second rounding pass.
   xyz(0,las?raw.getInt32(j,true):Math.round((x+o[0]-offsets[0])/scale[0]))
   xyz(1,las?raw.getInt32(j+4,true):Math.round((y+o[1]-offsets[1])/scale[1]))
   xyz(2,las?raw.getInt32(j+8,true):Math.round((z+o[2]-offsets[2])/scale[2]))
   const modern=las?.modern,echo=las?raw.getUint8(j+14):9,flag=las?raw.getUint8(j+15):0
   const r=clamp((echo&(modern?15:7))||1,1,7),nr=clamp(modern?echo>>4:(echo>>3)&7,r,7)
   if(r<=5)byReturn[r-1]++
   out.setUint16(pos+12,las?raw.getUint16(j+12,true):0,true)
   data[pos+14]=r|(nr<<3)|((modern?flag:echo)&192)
   data[pos+15]=(ground<=31?ground:1)|(modern?(flag&3)<<5:flag&96)
   if(las){
    out.setInt8(pos+16,modern?clamp(Math.round(raw.getInt16(j+18,true)*.006),-90,90):raw.getInt8(j+16))
    data[pos+17]=raw.getUint8(j+17)
    out.setUint16(pos+18,raw.getUint16(j+(modern?20:18),true),true)
    if(gps)out.setFloat64(pos+20,raw.getFloat64(j+(modern?22:20),true),true)
   }
   let red=0,green=0,blue=0
   if(las?.rgb){
    const b=j+las.rgb
    red=raw.getUint16(b,true);green=raw.getUint16(b+2,true);blue=raw.getUint16(b+4,true)
   }else if(!las&&raw&&j+2<raw.length){
    const max=Math.max(+raw[j],+raw[j+1],+raw[j+2]),f=max>255?1:257
    red=clamp(Math.round(+raw[j]*f),0,65535);green=clamp(Math.round(+raw[j+1]*f),0,65535);blue=clamp(Math.round(+raw[j+2]*f),0,65535)
   }
   const c=pos+stride-6
   out.setUint16(c,red,true);out.setUint16(c+2,green,true);out.setUint16(c+4,blue,true)
   count++;pos+=stride
   return pos===data.length
  }
  function flush(last){
   let bytes
   if(codec){
    const input=codec.input()
    new Uint8Array(codec.memory.buffer,input,pos).set(data.subarray(0,pos))
    const length=codec.encode(pos,last?1:0)
    bytes=new Uint8Array(codec.memory.buffer,codec.output(),length).slice()
    if(last)header.set(new Uint8Array(codec.memory.buffer,codec.table(),8),offset)
   }else bytes=data.slice(0,pos)
   pos=0
   if(last){
    u32(107,count)
    byReturn.forEach((n,i)=>u32(111+4*i,n))
    for(let k=0;k<3;k++){real(179+16*k,hi[k]*scale[k]+offsets[k]);real(187+16*k,lo[k]*scale[k]+offsets[k])}
   }
   return bytes
  }
  return {header,add,flush}
 }
 let cancelExport=false
 async function exportPoints(task){
  const group=task.export,format=task.format||(group==='all'?'csv':'xyz')
  const expected=group==='ground'?groundN:group==='other'?otherN:groundN+otherN
  if(!expected)throw Error('There are no points in that group.')
  if(expected>4294967295)throw Error('Export a smaller area for LAS 1.2.')
  const binary=format==='las'||format==='laz',csv=format==='csv'
  const encoder=binary?await pointEncoder(format==='laz'):null
  let writer=null,count=0,parts=[],queue=[],buf=[],bytes=0
  const o=cfg.origin,txt=new TextEncoder()
  const suffix='-'+(group==='all'?'classified':group)+'.'+format
  if(csv)buf.push('X,Y,Z,Classification\n')
  function append(b){if(b.length)queue.push(b)}
  function flush(){if(buf.length){append(txt.encode(buf.join('')));buf=[]}}
  async function drain(){
   if(cancelExport)throw Error('Export cancelled.')
   for(const part of queue){
    if(writer)await writer.write(part)
    else parts.push(new Blob([part]))
    bytes+=part.length
   }
   queue=[]
  }
  try{
   if(task.handle)writer=await task.handle.createWritable()
   if(encoder&&writer){await writer.write(encoder.header);bytes+=encoder.header.length}
   await read((x,y,z,cl,ex,early,raw,j)=>{
    const i=cell(x,y)
    if(i<0)return
    const keep=cfg.product==='palette'||cfg.product==='dsm'||cfg.useLabels?!!source.las&&cl===2:classify(x,y,z,i,cl,ex,early)
    const outCode=outputClass(keep,cl)
    if(group==='ground'&&!keep||group==='other'&&keep)return
    count++
    if(encoder){
     if(encoder.add(x,y,z,outCode,raw,j))append(encoder.flush(false))
    }else{
     const sep=csv?',':' '
     buf.push((x+o[0]).toFixed(4)+sep+(y+o[1]).toFixed(4)+sep+(z+o[2]).toFixed(4)+(csv?','+outCode:'')+'\n')
     if(buf.length>=20000)flush()
    }
   },1,97,drain)
   if(count!==expected)throw Error('The cloud changed. Rebuild before exporting.')
   note(98,'Finishing '+format.toUpperCase())
   if(encoder)append(encoder.flush(true))
   else flush()
   await drain()
   if(writer){
    if(encoder)await writer.write({type:'write',position:0,data:encoder.header})
    if(cancelExport)throw Error('Export cancelled.')
    await writer.close();writer=null
    postMessage({saved:true,count,bytes,suffix})
   }else{
    if(encoder)parts.unshift(encoder.header)
    const file=new Blob(parts,{type:binary?'application/octet-stream':csv?'text/csv':'text/plain'})
    postMessage({file,count,suffix,all:group==='all'})
   }
  }finally{if(writer)await writer.abort().catch(()=>{})}
 }
 self.onmessage=async e=>{
  try{
   if(e.data.cancelExport){cancelExport=true;return}
   if(e.data.export){cancelExport=false;await exportPoints(e.data);return}
   cfg=e.data.cfg;source=e.data.source
   previewing=!!cfg.adaptive&&!!e.data.only;sampled=false;fullCell=undefined
   if(previewing&&source.blob&&source.ext!=='las'&&source.blob.size>16*1024*1024)await previewText()
   if(cfg.zones===false)cfg.adaptive=false;else if(cfg.adaptive){cfg.sectionCheck??=true;cfg.zones=true}
   if(cfg.product==='palette'||cfg.product==='dsm'||cfg.useLabels){await directSurface();return}
   const P=await profile(!e.data.only)
   note(33,'Analysing density, slope and colour')
   const stats=analyse(P)
   if(cfg.adaptive){
    note(previewing?76:33,'Mapping flat, undulating and hilly ground')
    stats.local=terrainRegions(P,stats,previewing)
    if(previewing&&fullCell)stats.params.cell=fullCell
   }
   postMessage({analysis:stats,only:!!e.data.only})
   if(!e.data.only)await run(P,stats)
  }catch(err){postMessage({error:err.message||'Unable to process this point cloud.',exportFailed:!!e.data.export})}
 }
}
groundEngine()
