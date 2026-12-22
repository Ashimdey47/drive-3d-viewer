// node tests/offline-326.mjs. Exercise the deployed worker in fresh,
// interrupted, resumed and disconnected sessions, without using a network.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const root='https://example.test/drive-3d-viewer/'
const src=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8')
const page=src('index.html'),handlers={},saved=new Map()
const cache={keys:async()=>[...saved.keys()].map(url=>({url})),match:async url=>saved.get(url)?.clone(),put:async(url,res)=>saved.set(url,res)}
let network=true,broken=true,fetches=0,requests=[]
const launch=new vm.Script(src('offline-sw.js')+';self.urls=[...files]')
const self={registration:{scope:root},clients:{claim:async()=>{}},skipWaiting:async()=>{},addEventListener:(k,f)=>handlers[k]=f}
launch.runInNewContext({self,URL,AbortController,caches:{open:async()=>cache},setTimeout,clearTimeout,fetch:async req=>{
 const url=req.url||req
 fetches++
 if(!network)throw Error('No network')
 if(broken&&url.endsWith('libredwg-web.wasm'))throw Error('Interrupted download')
 requests.push(url)
 return new Response(url.startsWith(root+'index.html')?page:url)
}})
const run=(kind,event={})=>new Promise((resolve,reject)=>{
 let called=false
 const take=p=>{called=true;Promise.resolve(p).then(resolve,reject)}
 handlers[kind]({...event,waitUntil:take,respondWith:take})
 if(!called)resolve(null)
})
const message=async orbit=>{
 let state
 await run('message',{data:{orbit},ports:[{postMessage:x=>{state=x.state}}]})
 return state
}
const get=(url,mode='cors',opts={})=>run('fetch',{request:{url,mode,method:'GET',headers:new Headers(),...opts}})
await run('install')
await run('activate')
assert.equal(await message('status'),'basic')
assert.equal(await message('save'),'error')
const partialSize=saved.size
broken=false
assert.equal(await message('save'),'ready')
assert.ok(saved.size>partialSize)
assert.equal(requests.length,saved.size)
assert.equal(new Set(requests).size,saved.size)
assert.ok(!requests.some(k=>k.includes('googleapis')||k.includes('drive.google')||k.includes('openstreetmap')))
const readyCount=fetches
assert.equal(await (await get(root+'?offline=1','navigate')).text(),page)
network=false
for(const url of self.urls){
 if(url===root+'index.html')continue
 assert.equal(await (await get(url)).text(),url)
}
assert.equal(readyCount,fetches)
for(const link of [root,root+'index.html',root+'?v=unrelated',root+'?v=older#id=test'])assert.equal(await (await get(link,'navigate')).text(),page)
for(const url of ['https://www.googleapis.com/drive/v3/files/test','https://tile.openstreetmap.org/test','blob:example',root+'anything.las',root+'survey.jpg',root+'orbit-classic.html',root+'orbit-3.25.1.html'])assert.equal(await get(url),null)
assert.equal(await get(root+'orbit-ground-3341.js','cors',{headers:new Headers({Range:'bytes=0-1'})}),null)
assert.equal(await get(root+'orbit-ground-3341.js','cors',{method:'POST'}),null)
for(const key of ['orbit-geotiff-2.1.3.js','orbit-ground-3341.js','orbit-laz-323.wasm','orbit-profile-330.js','orbit-review-329.js','orbit-capture-317.js','orbit-builder-321.js','libredwg-web.wasm','pdf.worker.min.mjs','sql-wasm.wasm','OBJLoader.js','three.module.js','proj4.js','shapefile.min.js','OrbitControls.js']){
 assert.ok(self.urls.some(s=>s.endsWith(key)),key+' absent')
}
saved.delete(root+'orbit-laz-323.wasm')
assert.equal(await message('status'),'missing')
console.log('Passed offline startup, cached resources, interruption, resume, eviction and request isolation.',self.urls.length,'resources')
