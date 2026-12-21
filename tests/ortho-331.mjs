// Run with node tests/ortho-331.mjs path/to/three.module.js (Three r170).
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const T=await import(process.argv[2]?pathToFileURL(process.argv[2]):'three')
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')
function code(a,b){
 const i=html.indexOf(a),j=html.indexOf(b,i+1)
 assert(i>=0&&j>i,a);return html.slice(i,j)
}
const source=code('function orthoSupport(','function surfaceStack(){')+
 code('function bindPhoto(material,item)','function applyPhotoMaps(item)')+
 code('function visiblePhotoUV(plane,cam','function photoDensity(')
const layerList=ctx=>ctx.rows.filter(r=>r.group.visible&&r.alpha>0).sort((a,b)=>b.order-a.order)
const bindings=new WeakMap()
const {syncOrthos,registerOrtho,removeOrtho,orthoUV,visiblePhotoUV}=new Function('T','quickLayers','drawnRows','outputType','photoBindings',source+
 ';return {syncOrthos,registerOrtho,removeOrtho,orthoUV,visiblePhotoUV}')(T,ctx=>ctx.rows,layerList,f=>f.type,bindings)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-4,a+' != '+b)
const basis=new T.Group()
basis.scale.setScalar(.02)
basis.position.set(-.3,1,2)
basis.rotation.x=-Math.PI/2
basis.updateMatrixWorld(true)
const ctx={rows:[],geo:{mesh:basis,origin:[500000,1000,70]}}
function row(name,order,child,offset=0){
 const group=new T.Group();group.position.z=offset;basis.add(group);group.add(child)
 const r={file:{name,type:child.isPoints?'Point cloud':'Model'},order,loaded:true,alpha:100,group,surface:child.isMesh}
 ctx.rows.push(r);return r
}
const geom=pts=>new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pts,3))
const g=geom([-5,5,0,5,5,0,-5,-5,0,5,-5,0])
g.setIndex([0,2,1,1,2,3])
g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1],2))
const plane=new T.Mesh(g,new T.MeshBasicMaterial({map:new T.Texture(),side:T.DoubleSide}))
plane.userData.ortho=true
const image=row('Orthoimage.tif',0,plane)
image.base=true
const sync=()=>syncOrthos(ctx)
registerOrtho(image,plane)
const cloud=row('Example.las',1,new T.Points(geom([1,1,19,-1,-1,11,0,0,12])),-6)
sync();close(plane.position.z,5);assert(!image.orthoWrap)
image.order=2;sync();close(plane.position.z,5);assert(!image.orthoWrap)
cloud.group.visible=false;sync();close(plane.position.z,0)
const target=new T.Mesh(geom([-10,10,8,10,10,8,-10,-10,4,10,-10,4]).setIndex([0,2,1,1,2,3]),new T.MeshBasicMaterial())
target.position.z=3
const original=target.geometry.attributes.position.array.slice()
const surface=row('Terrain.obj',3,target,-2)
sync();close(plane.position.z,5);assert(!image.orthoWrap)
const originalMat=plane.material
plane.material=new T.MeshNormalMaterial()
image.order=4;sync()
assert.equal(image.orthoWrap.mat.map,originalMat.map)
plane.material=originalMat
const wrap=image.orthoWrap
assert.equal(wrap.support.row,surface)
assert.equal(wrap.view.children[0].geometry,target.geometry)
assert.equal(target.geometry.attributes.uv,undefined)
close(plane.orthoRelief,4)
function world(x,y,z){return new T.Vector3(x,y,z).applyMatrix4(basis.matrixWorld)}
for(const [x,y,u,v] of [[-5,5,0,0],[5,-5,1,1],[-2,2,.3,.3],[4,-2,.9,.7]]){
 const uv=orthoUV(world(x,y,12),wrap.transform);close(uv.x,u);close(uv.y,v)
}
function pick(x,y){
 const hits=[]
 plane.raycast(new T.Raycaster(world(x,y,100),new T.Vector3(0,0,-1).transformDirection(basis.matrixWorld)),hits)
 return hits[0]
}
const hit=pick(2,1);assert.equal(hit.drapedOn,surface)
close(hit.point.orbitZ,-2);close(basis.worldToLocal(hit.point.clone()).z,7.2)
close(hit.uv.x,.7);close(hit.uv.y,.4)
assert.equal(pick(7,1),undefined)
const camera=new T.PerspectiveCamera(55,1,.001,20)
camera.position.copy(world(0,-30,20));camera.lookAt(world(0,0,7))
assert(visiblePhotoUV(plane,camera,800,800).px>0)
const mat=new T.MeshBasicMaterial(),ds=new T.Mesh(geom([-5,5,10,5,5,11,-5,-5,9,0,0,0]).setIndex([0,2,1]),mat)
const raster=row('DSM.tif',3.5,ds,-3)
raster.elevation={ticks:[79,81]};sync()
assert.equal(image.orthoWrap.support.row,raster)
close(plane.position.z,6)
const replacement=ds.geometry.clone()
ds.geometry=replacement;sync();assert.equal(image.orthoWrap.view.children[0].geometry,replacement)
raster.alpha=0;sync();assert.equal(image.orthoWrap.support.row,surface)
image.wrapAuto=false;sync();assert(!image.orthoWrap)
image.wrapAuto=true;image.base=false;image.photo=true;surface.base=true
bindings.set(plane.material.map,{uniforms:{orbitHD:{value:null}}})
sync();assert.equal(image.orthoWrap.support.row,surface)
const shader={...T.ShaderLib.basic,uniforms:{}}
image.orthoWrap.mat.onBeforeCompile(shader,{})
assert(shader.vertexShader.includes('orbitWorld'))
assert(shader.fragmentShader.includes('texture2D(orbitHD'))
assert(shader.fragmentShader.includes('discard;'))
assert(shader.uniforms.orbitNW&&shader.uniforms.orbitHD)
surface.group.position.x=100;sync();assert(!image.orthoWrap)
surface.group.position.x=0;sync();assert(image.orthoWrap)
image.group.visible=false;sync();assert(!image.orthoWrap)
assert.deepEqual(target.geometry.attributes.position.array,original)
removeOrtho(image);assert.equal(plane.raycast,T.Mesh.prototype.raycast)
console.log('Ortho tests passed for both orders, points, model, scaled terrain, HD geometry and imagery, clipping, picking, visibility and cleanup.')
