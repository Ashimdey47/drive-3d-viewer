// AutoDraw. Pixel coordinates refer to pixel corners. Image Y grows south.
export function smartEngine(){
 const fail=s=>{throw Error(s)}
 function frame(box,W,H,x,y,w,h){
  const dx=(box[2]-box[0])/W,dy=(box[3]-box[1])/H
  return [box[0]+dx*x,box[3]-dy*(y+h),box[0]+dx*(x+w),box[3]-dy*y]
 }
 function check(im,box,code){
  const k=im.getGeoKeys?.()||{},a=im.fileDirectory?.ModelTransformation
  if(!k.ProjectedCSTypeGeoKey||k.ProjectedCSTypeGeoKey===32767||String(k.ProjectedCSTypeGeoKey)!==String(code).replace(/^EPSG:/i,'')||
     k.ProjLinearUnitsGeoKey&&k.ProjLinearUnitsGeoKey!==9001||k.GTRasterTypeGeoKey===2||
     a&&(a[0]<=0||a[5]>=0||a[1]||a[4])||im.getBoundingBox().some((v,i)=>!Number.isFinite(v)||Math.abs(v-box[i])>.001))
   fail('Smart selection needs a north-up, pixel-area GeoTIFF in the same projected metre grid. Reproject the photo first.')
 }
 function colour(r,g,b,space){
  if(space==='RGB')return [r,g,b]
  if(space==='HSV'){
   const v=Math.max(r,g,b),d=v-Math.min(r,g,b)
   const h=d?(v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d)*Math.PI/3:0,s=180*d/(v+24)
   return [v,Math.cos(h)*s,Math.sin(h)*s]
  }
  const l=v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4
  r=l(r);g=l(g);b=l(b)
  const f=v=>v>.008856?Math.cbrt(v):7.787*v+16/116
  const x=f((.4124564*r+.3575761*g+.1804375*b)/.95047),y=f(.2126729*r+.7151522*g+.072175*b),z=f((.0193339*r+.119192*g+.9503041*b)/1.08883)
  return [(116*y-16)*2.55,1100*(x-y),440*(y-z)]
 }
 function combine(old,b,op){
  if(!old||op==='new')return b
  return b.map((v,i)=>op==='add'?v|old[i]:op==='cut'?old[i]&!v:v&old[i])
 }
 function segment(a){
  const {pixels:p,w,h,seed,op='new',tol=32,edge=.5,space='Lab',eight=false,mask,stroke,action='wand',heights,low,high}=a
  const n=w*h,m=new Uint8Array(n),valid=i=>p[i*4+3]&&(!heights||heights[i]>=low&&heights[i]<=high)
  if(action==='brush'||action==='lasso'){
   if(action==='lasso'){
    if(stroke.length<3)fail('Draw around the object first.')
    for(let y=0;y<h;y++){
     const xx=[]
     for(let i=0;i<stroke.length;i++){
      const [u,v]=stroke[i],[x,z]=stroke[(i+1)%stroke.length]
      if(v>y+.5!==z>y+.5)xx.push(u+(x-u)*(y+.5-v)/(z-v))
     }
     xx.sort((a,b)=>a-b)
     for(let j=0;j+1<xx.length;j+=2)for(let x=Math.max(0,Math.ceil(xx[j]-.5));x<Math.min(w,xx[j+1]-.5);x++)if(valid(y*w+x))m[y*w+x]=1
    }
   }else{
    const r=Math.max(1,Math.min(100,a.radius||4))
    for(let j=0;j<stroke.length;j++){
     const [x,y]=stroke[j],[u,v]=stroke[j-1]||stroke[j],d=Math.ceil(Math.hypot(x-u,y-v)/Math.max(1,r/2))||1
     for(let k=0;k<=d;k++){
      const X=Math.floor(x+(u-x)*k/d),Y=Math.floor(y+(v-y)*k/d)
      for(let b=Math.max(0,Y-r);b<=Math.min(h-1,Y+r);b++)for(let c=Math.max(0,X-r);c<=Math.min(w-1,X+r);c++)
       if((b-Y)**2+(c-X)**2<=r*r&&valid(b*w+c))m[b*w+c]=1
     }
    }
   }
   return combine(mask,m,op)
  }
  if(action==='smooth'){
   const u=mask.slice()
   for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x
    let c=0
    for(let j=-w;j<=w;j+=w)c+=mask[i+j-1]+mask[i+j]+mask[i+j+1]
    u[i]=+(valid(i)&&c>=5)
   }
   return u
  }
  if(action==='invert')return m.map((_,i)=>+(valid(i)&&!mask[i]))
  const q=new Int32Array(n),seen=new Uint8Array(n)
  if(action==='fill'){
   m.set(mask)
   for(let i=0;i<n;i++)if(!seen[i]&&!mask[i]){
    let end=1,outer=false;q[0]=i;seen[i]=1
    for(let j=0;j<end;j++){
     const t=q[j]
     if(!valid(t)||t<w||t>=n-w||!((t+1)%w)||!(t%w))outer=true
     for(const k of [t-1,t+1,t+w,t-w])if(k>=0&&k<n&&!seen[k]&&!mask[k]){seen[k]=1;q[end++]=k}
    }
    if(!outer&&end<=(a.limit??64))for(let j=0;j<end;j++)m[q[j]]=1
   }
   return m
  }
  if(action==='grow'||action==='shrink'){
   for(let i=0;i<n;i++){
    let b=i>=w&&i<n-w&&i%w&&(i+1)%w
    if(action==='grow')m[i]=+(valid(i)&&(mask[i]||i%w&&mask[i-1]||(i+1)%w&&mask[i+1]||mask[i-w]||mask[i+w]))
    else m[i]=+(b&&mask[i]&&mask[i-1]&&mask[i+1]&&mask[i-w]&&mask[i+w])
   }
   return m
  }
  const channels=new Float32Array(n*4),ready=new Uint8Array(n)
  function read(i){
   if(ready[i])return
   const x=i%w,y=i/w|0
   let r=0,g=0,b=0,N=0,s2=0
   for(let v=Math.max(0,y-1);v<=Math.min(h-1,y+1);v++)for(let u=Math.max(0,x-1);u<=Math.min(w-1,x+1);u++){
    const k=4*(v*w+u)
    // Do not mix a different material into a boundary pixel before growing the region.
    if(p[k+3]&&Math.max(Math.abs(p[k]-p[4*i]),Math.abs(p[k+1]-p[4*i+1]),Math.abs(p[k+2]-p[4*i+2]))<=64){N++;r+=p[k];g+=p[k+1];b+=p[k+2];s2+=((p[k]+p[k+1]+p[k+2])/3)**2}
   }
   const k=4*i;channels.set(colour(r/N,g/N,b/N,space),k)
   channels[k+3]=Math.sqrt(Math.max(0,s2/N-((r+g+b)/(3*N))**2));ready[i]=1
  }
  function delta(i,j){
   i*=4;j*=4
   return Math.sqrt((channels[i]-channels[j])**2+(channels[i+1]-channels[j+1])**2+(channels[i+2]-channels[j+2])**2+.5*(channels[i+3]-channels[j+3])**2)/(space==='RGB'?1.732:1)
  }
  const seeds=action==='smartBrush'?stroke.filter((p,i)=>i%Math.ceil(stroke.length/30)===0):[seed]
  for(const [x,y] of seeds){
   const s=Math.floor(y)*w+Math.floor(x)
   if(x<0||x>=w||y<0||y>=h||!valid(s)||m[s])continue
   read(s);seen.fill(0);seen[s]=m[s]=1;q[0]=s
   let end=1
   for(let j=0;j<end;j++){
    const i=q[j],col=i%w
    for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
     const k=i+u+v*w
     if(!eight&&v&&u||col+u<0||col+u>=w||k<0||k>=n||seen[k]||m[k]||!valid(k))continue
     read(k)
     const d=delta(k,s)
     if(d>tol){seen[k]=1;continue}
     if(d+edge*delta(k,i)>tol)continue
     seen[k]=m[k]=1;q[end++]=k
    }
   }
  }
  if(!m.some(Boolean))fail('No matching pixels. Check the image and height limits.')
  return combine(mask,m,op)
 }
 function inside([x,y],p){
  let ok=false
  for(let i=0,j=p.length-1;i<p.length;j=i++){
   const [a,b]=p[i],[c,d]=p[j]
   if(b>y!==d>y&&x<a+(c-a)*(y-b)/(d-b))ok=!ok
  }
  return ok
 }
 const area=p=>p.reduce((v,[x,y],i)=>{const [u,w]=p[(i+1)%p.length];return v+(x-p[0][0])*(w-p[0][1])-(u-p[0][0])*(y-p[0][1])},0)/2
 function crosses(p,q=p){
  const det=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x)
  const same=p===q
  for(let i=0;i<p.length;i++){
   const a=p[i],b=p[(i+1)%p.length]
   for(let j=same?i+2:0;j<q.length;j++){
    if(same&&i===0&&j===p.length-1)continue
    const c=q[j],d=q[(j+1)%q.length]
    if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.max(c[0],d[0])<Math.min(a[0],b[0])||Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.max(c[1],d[1])<Math.min(a[1],b[1]))continue
    if(det(a,b,c)*det(a,b,d)<=0&&det(c,d,a)*det(c,d,b)<=0)return true
   }
  }
  return false
 }
 function invalid({pts,holes=[]}){
  if(pts.length<3||!Math.abs(area(pts))||crosses(pts))return true
  return holes.some((p,i)=>p.length<3||!area(p)||crosses(p)||!inside(p[0],pts)||crosses(p,pts)||holes.slice(0,i).some(q=>crosses(q,p)||inside(p[0],q)||inside(q[0],p)))
 }
 function vector({mask:m,w,h,box,epsilon=.1,minArea=.05},E){
  const W=w+1,e=new Uint8Array(W*(h+1)),move=[1,W,-1,-W]
  let count=0,edge=false
  for(let i=0;i<m.length;i++)if(m[i]){
   const x=i%w,y=i/w|0,j=i+y
   count++
   if(!x||!y||x===w-1||y===h-1)edge=true
   if(!m[i-w])e[j]|=1
   if(x===w-1||!m[i+1])e[j+1]|=2
   if(!m[i+w])e[j+W+1]|=4
   if(!x||!m[i-1])e[j+W]|=8
  }
  const dx=(box[2]-box[0])/w,dy=(box[3]-box[1])/h,parts=[],holes=[]
  for(let i=0;i<e.length;i++)while(e[i]){
   let j=i,d=31-Math.clz32(e[i]),p=[]
   do{
    p.push([box[0]+j%W*dx,box[3]-(j/W|0)*dy])
    e[j]&=~(1<<d);j+=move[d]
    if(j!==i)d=[(d+1)%4,d,(d+3)%4,(d+2)%4].find(k=>e[j]&(1<<k))
    if(d==null)fail('Open edge. Brush over the gap.')
   }while(j!==i)
   const A=area(p)
   if(A>0){holes.push(p);continue}
   if(-A>=minArea)parts.push({pts:p,holes:[],size:-A})
   if(parts.length+holes.length>6000)fail('Too many fragments. Tighten the tolerance or fill small gaps.')
  }
  parts.sort((a,b)=>a.size-b.size)
  for(const p of holes)parts.find(f=>f.size>area(p)&&inside(p[0],f.pts))?.holes.push(p)
  if(parts.length>300)fail('Over 300 objects. Increase the minimum area or refine the selection.')
  for(const f of parts){
   const simple=(p,t)=>{const q=E.simplify(p,t,true);return q.length>=3&&Math.abs(area(q))>=.7*Math.abs(area(p))?q:E.simplify(p,0,true)}
   for(const t of [epsilon,epsilon*.25,0]){
    const q={pts:simple(f.pts,t),holes:f.holes.map(p=>simple(p,t))}
    if(q.pts.length>5000)fail('Boundary too complex. Increase simplification.')
    if(!invalid(q)){Object.assign(f,q);break}
    if(!t)fail('Boundary touches itself. Use the brush to connect or separate the edges.')
   }
   f.size=net(f)
  }
  return {parts,count,edge}
 }
 function net(f){return Math.abs(area(f.pts))-(f.holes||[]).reduce((n,p)=>n+Math.abs(area(p)),0)}
 function center(f){
  const p=f.pts,s=area(p)*6,c=[0,0]
  for(let i=0;i<p.length;i++){
   const a=p[i],b=p[(i+1)%p.length],v=((a[0]-p[0][0])*(b[1]-p[0][1])-(a[1]-p[0][1])*(b[0]-p[0][0]))/s
   for(let k=0;k<2;k++)c[k]+=(a[k]+b[k]-2*p[0][k])*v
  }
  return c.map((v,i)=>v+p[0][i])
 }
 // Follow a user-supplied road or bank corridor. Optimise across each
 // normal independently of absolute width, with smoothing between adjacent stations.
 function route({pixels:p,w,h,stroke,box,tol=36},E){
  if(stroke.length<2)fail('Drag along the road or watercourse.')
  const dx=(box[2]-box[0])/w,dy=(box[3]-box[1])/h
  const path=E.simplify(stroke,2),L=[],R=[],axis=[],widths=[]
  const max=Math.min(150,Math.ceil(10/dx)),step=Math.max(2,Math.round(.35/dx))
  const at=([x,y])=>x>=0&&y>=0&&x<w&&y<h&&p[4*((y|0)*w+(x|0))+3]?4*((y|0)*w+(x|0)):-1
  const world=([x,y])=>[box[0]+x*dx,box[3]-y*dy]
  let cut=0
  for(let j=1;j<path.length;j++){
   const [x,y]=path[j-1],a=path[j][0]-x,b=path[j][1]-y,len=Math.hypot(a,b)
   if(len<1)continue
   for(let s=0;s<=len;s+=step){
    const pt=k=>[x+(s*a-b*k)/len,y+(s*b+a*k)/len],i=at(pt(0))
    if(i<0)fail('Keep the guide inside the image.')
    const edges=[]
    for(const sign of [-1,1]){
     let misses=0,t=1
     for(;t<=max;t++){
      const k=at(pt(sign*t))
      if(k<0){cut++;break}
      const d=Math.hypot(p[k]-p[i],p[k+1]-p[i+1],p[k+2]-p[i+2])/1.732
      misses=d>tol?misses+1:0
      if(misses>=3){t-=2;break}
     }
     if(t>max)cut++
     edges.push(sign*t)
    }
    const [l,r]=edges
    widths.push((r-l)*dx);L.push(world(pt(l)));R.push(world(pt(r)));axis.push(world(pt((l+r)/2)))
   }
  }
  if(axis.length<3)fail('Draw a longer guide.')
  const smooth=p=>E.simplify(p.map((v,i)=>!i||i===p.length-1?v:v.map((x,k)=>(p[i-1][k]+2*x+p[i+1][k])/4)),Math.max(dx*2,.18))
  return {lines:[smooth(axis),smooth(L),smooth(R)],cut,width:widths.sort((a,b)=>a-b)[widths.length>>1]}
 }
 return {route,segment,vector,combine,frame,check,inside,invalid,net,center,area,colour}
}
