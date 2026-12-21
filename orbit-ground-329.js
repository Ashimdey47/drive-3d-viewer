function groundEngine(){
 // RGB is supporting evidence only. Class 2 is checked geometrically.
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
 const round=(x,d=2)=>+x.toFixed(d)
 const blocked=c=>c>=3&&c<=6||c===9||c>=13&&c<=17||c>=19&&c<=22
 function green(r,g,b){return (r+g+b)>0?clamp((2*g-r-b)/(r+g+b),-1,1):NaN}
 let cfg,grid,ground,other,groundN,otherN,skipped,source,total
 const note=(pct,text)=>postMessage({pct,text})
 const isFiniteN=Number.isFinite
 async function read(fn,begin,end,drain){
  const sending=!!drain
  let last=-1
  function progress(t){
   const p=Math.floor(begin+(end-begin)*t)
   if(p!==last){last=p;note(p,sending?'Exporting points':begin<35?'Reading low returns':'Selecting ground')}
  }
  if(source.las){
   const {offset,n,stride,scale,shift,modern,rgb}=source.las
   const batch=Math.max(1,Math.floor(4194304/stride))
   for(let start=0;start<n;start+=batch){
    const v=new DataView(await source.blob.slice(offset+start*stride,offset+Math.min(n,start+batch)*stride).arrayBuffer())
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
    progress(Math.min(n,start+batch)/n)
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
 async function profile(collect){
  const g=grid=await bounds(),{n,l,t,w,s,h}=g
  const f=()=>new Float32Array(n),i32=()=>new Uint32Array(n)
  const z=f().fill(Infinity),dx=f(),dy=f(),next=f().fill(Infinity),x2=f(),y2=f(),top=f().fill(-Infinity)
  const count=i32(),labels=i32(),mean=f(),mx=f(),my=f(),greenSum=f(),colors=i32(),foot=new Uint8Array(n)
  let used=0,rgb=0,groundLabels=0,high=0,valid=0
  await read((x,y,v,cl,ex,early)=>{
   const i=cell(x,y)
   if(i<0)return
   used++
   if(cl===9){if(!foot[i])foot[i]=2;return}
   foot[i]=1
   if(v>top[i])top[i]=v
   if(isFiniteN(ex)){greenSum[i]+=ex;colors[i]++;rgb++}
   if(blocked(cl)||early&&cl!==2){high++;return}
   count[i]++;valid++
   if(cl!==2&&v>=next[i])return
   const u=(x-l)/s-i%w,b=(t-y)/s-Math.floor(i/w)
   if(cl===2)groundLabels++
   if(cl===2&&cfg.prior){
    const k=++labels[i]
    mean[i]+=(v-mean[i])/k;mx[i]+=(u-mx[i])/k;my[i]+=(b-my[i])/k
   }
   if(v<z[i]){
    next[i]=z[i];x2[i]=dx[i];y2[i]=dy[i]
    z[i]=v;dx[i]=u;dy[i]=b
   }else if(v<next[i]){next[i]=v;x2[i]=u;y2[i]=b}
  },10,32)
  skipped=total-used
  if(!valid)throw Error('No usable ground candidates. Check the point classes and survey extent.')
  for(let i=0;i<n;i++){
   if(colors[i])greenSum[i]/=colors[i]
   if(!count[i]){z[i]=NaN;continue}
   const rawZ=z[i],rawX=dx[i],rawY=dy[i]
   if(labels[i]){z[i]=mean[i];dx[i]=mx[i];dy[i]=my[i]}
   else if(count[i]>=5&&next[i]-z[i]>Math.max(.12,.16*s)&&isFiniteN(next[i])){
    z[i]=next[i];dx[i]=x2[i];dy[i]=y2[i]
   }
   // Reuse the second-return scratch space for the independent low seed.
   // Keep the second return only when the minimum looks isolated.
   if(collect&&(count[i]<4||!isFiniteN(next[i])||next[i]-rawZ<=Math.max(.06,Math.min(.15,s*.08)))){
    next[i]=rawZ;x2[i]=rawX;y2[i]=rawY
   }
  }
  return {raw:collect?{z:next,dx:x2,dy:y2}:null,g,z,dx,dy,top,count,labels,greenSum,colors,foot,used,rgb,groundLabels,high}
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
  const clip=cfg.band+cfg.slope*s
  for(let i=0;i<n;i++){
   if(!isFiniteN(z[i]))continue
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
   const factor=Math.max(1,Math.sqrt(a*a+b*b)/(s*cfg.slope*1.35))
   a/=factor;b/=factor
   gx[i]=a;gy[i]=b
   const pred=(Z-a*X-b*Y)/N,centre=-a*dx[i]-b*dy[i]
   const diff=pred-centre
   let smooth=first ? .50 : cfg.smooth
   // Preserve a coherent bank or ridge when an along-crest pair agrees.
   if(Math.abs(diff)>cfg.band*.72&&x&&x<w-1&&y&&y<h-1){
    const a=z[i-1]+z[i+1]-2*z[i],b=z[i-w]+z[i+w]-2*z[i]
    if(Math.abs(a)<cfg.band*.48&&Math.abs(b)>cfg.band*1.6||Math.abs(b)<cfg.band*.48&&Math.abs(a)>cfg.band*1.6)smooth*=.12
   }
   out[i]=z[i]+centre+smooth*Math.max(-cfg.band,Math.min(cfg.band,diff))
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
  if(!measured||measured===n||!guide&&cfg.fill<s)return res
  const {ix,d}=nearest(z,P.g),r=guide?Math.max(cfg.window*4,70)/s:cfg.fill/s
  const long=guide||cfg.extend?Math.max(r,Math.min(120/s,cfg.window*2.5/s)):r
  const cap=long*long,short=Math.min(r,Math.max(2,Math.min(6/s,cfg.window*.25/s)))
  const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]
  for(let i=0;i<n;i++){
   if(mask[i]||foot[i]>1||d[i]>cap||ix[i]<0)continue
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
    if(mask[i]||foot[i]>1||d[i]>cap||ix[i]<0)continue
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
  const {w,h,n,s}=g,{band,slope}=cfg
  const mark=new Uint8Array(n),ids=new Int32Array(n),delta=[-1,1,-w,w]
  const edge=Math.max(.13,band*2.3+Math.min(.48,.44*s*slope))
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
  const {s,w,h,n}=g,band=cfg.band,prior=cfg.prior
  const bad=g.excluded=new Uint8Array(n),relief=g.relief=new Uint8Array(n)
  const leafy=new Uint8Array(n),rough=new Uint8Array(n),trend=new Float32Array(n).fill(NaN)
  const greenCut=clamp(stats.greencut*.85,.075,.15),radius=clamp(Math.ceil(Math.max(32,cfg.window*2)/s),6,100)
  const summary={flat:0,rolling:0,steep:0,rejected:0,prior:0,lower:0,excludedPoints:0,estimated:0,edges:0,stepCells:0}
  // Restore observed low clusters mixed with higher labelled points.
  // Compare in the same local plane so an ordinary slope is not biased low.
  if(prior&&raw){
   for(let i=w+1;i<n-w-1;i++){
    if(i%w===0||i%w===w-1||!labels[i]||count[i]<5)continue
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
  const fast=Math.max(.21,band*2.2),stride=clamp(Math.round(1/s),1,6)
  function side(i,k,max,dist){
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
  const {band,slope,window}=cfg
  const plane=fit(g,z,dx,dy,2),height=plane.out
  const rejection=plateaus(g,height,P)
  const keep=new Uint8Array(n),maxR=clamp(Math.ceil(window/s),2,48)
  const dirs=[[1,0],[0,1],[1,1],[1,-1]]
  for(let i=0;i<n;i++){
   if(!isFiniteN(height[i])||rejection[i]===2)continue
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
 function classify(x,y,z,i,cl,ex,early){
  const {w,l,t,s,out,gx,gy,labels,veg}=grid
  if(i<0||!isFiniteN(out[i])||blocked(cl)||early&&cl!==2)return false
  const du=(x-l)/s-i%w,dv=(t-y)/s-Math.floor(i/w)
  const delta=z-out[i]-du*gx[i]-dv*gy[i]
  const local=grid.relief?.[i]
  const band=local&&cfg.smart&&!cfg.locks?.band?cfg.band*(local===1?.9:local===3?1.12:1):cfg.band
  if(Math.abs(delta)>band)return false
  if(local&&cfg.rgb&&ex>grid.greencut&&delta>band*(local===1?.5:.75))return false
  if(cfg.prior&&labels[i]&&cl!==2&&delta>cfg.band*.58)return false
  if(cfg.rgb&&cl!==2&&ex>grid.greencut&&delta>cfg.band*(veg[i]>=2?.36:.65))return false
  return true
 }
 function editCells(g,fn){
  const {l,t,w,h,s}=g
  for(const [x,y,rad,z,type,target] of cfg.edits){
   const a=(x-l)/s,b=(t-y)/s,r=rad/s
   for(let v=Math.max(0,Math.floor(b-r));v<=Math.min(h-1,b+r);v++)for(let u=Math.max(0,Math.floor(a-r));u<=Math.min(w-1,a+r);u++){
    if((a-u)**2+(b-v)**2<=r*r)fn(v*w+u,type,target)
   }
  }
 }

 // Use the 3.22 surface as a boundary for remaining enclosed holes.
 // This pass never changes point classification or surveyed elevations.
 function closeTerrainHoles(P,z,mask){
  if(!cfg.extend||!(cfg.fill>0))return 0
  const {g:{w,h,n},foot}=P
  const state=new Uint8Array(n),queue=new Int32Array(n)
  let end=0
  function outside(i){
   if(!mask[i]&&!state[i]){state[i]=4;queue[end++]=i}
  }
  // Use the same four-neighbour connectivity as the survey footprint.
  // Protect the entire exterior, water and blanks connected to them.
  for(let i=0;i<n;i++)if(!mask[i]&&(foot[i]>1||i<w||i>=n-w||i%w===0||i%w===w-1))outside(i)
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
  if(!(Math.abs(z-r.out[i])<=r.width))return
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
   return Math.abs(dz)<=s*cfg.slope*(a&&b?Math.SQRT2:1)+eps&&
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
  for(let i=0;i<g.n;i++)if(labels[i]>=3&&top[i]-z[i]<=cfg.slope*g.s+cfg.band*2){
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
 async function run(P,stats){
  const {g,used}=P,{n,l,t,w,h,s}=g
  interior(P)
  editCells(g,(i,type)=>{if(type!=='crest'){P.z[i]=NaN;P.labels[i]=0}})
  if(cfg.zones){note(34,'Separating local slopes, vegetation and bare ground');segmentGround(P,stats)}
  note(39,'Screening canopy and structures')
  const shoulders=cfg.correct?shoulderHeights(P):null
  screen(P,stats)
  note(46,'Finding the lower surface of the source cloud')
  if(g.excluded)for(let i=0;i<n;i++)if(g.excluded[i])g.out[i]=NaN
  const check=beginReview(P)
  const z=new Float32Array(n),dx=new Float32Array(n),dy=new Float32Array(n),counts=new Float32Array(n)
  let recoveredN=0
  groundN=otherN=0
  const cap=Math.min(used,cfg.preview)
  ground=new Float32Array(cap*3);other=new Float32Array(cap*3)
  let rand=123
  function sample(a,k,x,y,val){
   if(k>=cap){rand=(Math.imul(1664525,rand)+1013904223)>>>0;k=Math.floor(rand/4294967296*(k+1));if(k>=cap)return}
   a[k*3]=x;a[k*3+1]=y;a[k*3+2]=val
  }
  await read((x,y,v,cl,ex,early)=>{
   const i=cell(x,y)
   if(i<0)return
   if(!blocked(cl)&&(!early||cl===2))addLow(check,g,i,x,y,v)
   if(g.excluded?.[i])g.zoneStats.excludedPoints++
   if(classify(x,y,v,i,cl,ex,early)){
    if(g.restored?.[i])recoveredN++
    sample(ground,groundN++,x,y,v)
    const weight=cl===2&&cfg.prior?4:1
    const f=weight/(counts[i]+=weight)
    z[i]+=(v-z[i])*f;dx[i]+=((x-l)/s-i%w-dx[i])*f;dy[i]+=((t-y)/s-Math.floor(i/w)-dy[i])*f
   }else sample(other,otherN++,x,y,v)
  },50,78)
  for(let i=0;i<n;i++)if(!counts[i])z[i]=NaN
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
  const jump=Math.max(.45,3*cfg.band+1.65*s*cfg.slope)
  for(let i=0;i<n;i++){
   if(mask[i]!==1)continue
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
   for(let i=0;i<n;i++)if(g.excluded[i]&&mask[i]&&mask[i]!==4){review.quality[i]=1;mask[i]=3}
  }
  const low=ground.slice(0,Math.min(cap,groundN)*3),high=other.slice(0,Math.min(cap,otherN)*3)
  ground=other=null
  const finalUncertain=g.zoneStats?mask.reduce((v,k)=>v+(k===3),0):uncertain+closed
  postMessage({done:true,review,correction,zones:g.zoneStats,screened:g.excluded,breaks,l,t,w,h,s,groundN,otherN,skipped,recoveredN:g.restored?recoveredN:null,low,high,mask,filled:filled+closed,measured:measured-controls.size,controls:controls.size,steep,uncertain:finalUncertain,closed,dtm,analysis:stats},[low.buffer,high.buffer,mask.buffer,dtm.buffer,review.avg.buffer,review.hits.buffer,review.quality.buffer,...(correction?[correction.original.buffer]:[])])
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
   data[pos+15]=(ground?2:1)|(modern?(flag&3)<<5:flag&96)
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
    const keep=classify(x,y,z,i,cl,ex,early)
    if(group==='ground'&&!keep||group==='other'&&keep)return
    count++
    if(encoder){
     if(encoder.add(x,y,z,keep,raw,j))append(encoder.flush(false))
    }else{
     const sep=csv?',':' '
     buf.push((x+o[0]).toFixed(4)+sep+(y+o[1]).toFixed(4)+sep+(z+o[2]).toFixed(4)+(csv?keep?',2':',1':'')+'\n')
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
   const P=await profile(!e.data.only)
   note(33,'Analysing density, slope and colour')
   const stats=analyse(P)
   postMessage({analysis:stats,only:!!e.data.only})
   if(!e.data.only)await run(P,stats)
  }catch(err){postMessage({error:err.message||'Unable to process this point cloud.',exportFailed:!!e.data.export})}
 }
}
groundEngine()
