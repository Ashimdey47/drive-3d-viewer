// Cache public viewer code only. Never store a project, Drive request,
// user link, map tile, blob or API response in the offline cache.
const VERSION='3.34.1'
const ROOT=self.registration.scope
const CACHE='orbit-viewer-'+new URL(ROOT).pathname+'-'+VERSION
const HOME=new URL('index.html',ROOT).href
const absolute=path=>path.startsWith('npm/')?'https://cdn.jsdelivr.net/'+path:new URL(path,ROOT).href
const CORE=[HOME,...[
 "orbit.webmanifest",
 "iphone/AppIcon.png",
 "orbit-autodraw-328.js?rev=2",
 "orbit-profile-330.js",
 "orbit-review-329.js",
 "orbit-geotiff-2.1.3.js",
 "orbit-ground-3341.js",
 "orbit-laz-323.wasm",
 "npm/three@0.170.0/build/three.module.js",
 "npm/proj4@2.12.1/dist/proj4.js",
 "npm/three@0.170.0/examples/jsm/controls/OrbitControls.js",
 "npm/three@0.170.0/examples/jsm/loaders/OBJLoader.js",
 "npm/three@0.170.0/examples/jsm/loaders/MTLLoader.js",
 "npm/three@0.170.0/examples/jsm/loaders/FBXLoader.js",
 "npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js",
 "npm/three@0.170.0/examples/jsm/loaders/TDSLoader.js",
 "npm/three@0.170.0/examples/jsm/loaders/PLYLoader.js",
 "npm/three@0.170.0/examples/jsm/loaders/STLLoader.js",
 "npm/three@0.170.0/examples/jsm/loaders/PCDLoader.js",
 "npm/three@0.170.0/examples/jsm/exporters/GLTFExporter.js",
 "npm/three@0.170.0/examples/jsm/utils/BufferGeometryUtils.js",
 "npm/three@0.170.0/examples/jsm/libs/fflate.module.js",
 "npm/three@0.170.0/examples/jsm/loaders/TGALoader.js",
 "npm/three@0.170.0/examples/jsm/curves/NURBSCurve.js",
 "npm/three@0.170.0/examples/jsm/curves/NURBSUtils.js",
 "npm/dxf-parser@1.1.2/dist/dxf-parser.js",
 "npm/fflate@0.8.2/esm/browser.js",
 "npm/topojson-client@3.1.0/dist/topojson-client.min.js",
 "npm/shapefile@0.6.6/dist/shapefile.min.js"
].map(absolute)]
const EXTRA=[
 "orbit-builder-321.js",
 "orbit-capture-321.js",
 "orbit-model-390.js",
 "npm/pdf-lib@1.17.1/dist/pdf-lib.min.js",
 "npm/pdfjs-dist@4.10.38/build/pdf.min.mjs",
 "npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs",
 "npm/@mlightcad/libredwg-web@0.9.12/dist/libredwg-web.js",
 "npm/sql.js@1.12.0/dist/sql-wasm.js",
 "npm/sql.js@1.12.0/dist/sql-wasm.wasm",
 "npm/nasjidwg@0.19.0/+esm",
 "orbit-rooms-321.js",
 "orbit-drawings-318.js",
 "orbit-surfaces-317.js",
 "orbit-ortho-320.js",
 "orbit-ortho-317.js",
 "npm/@mlightcad/libredwg-web@0.9.12/wasm/libredwg-web.js",
 "npm/@mlightcad/libredwg-web@0.9.12/wasm/libredwg-web.wasm",
 "npm/pdfjs-dist@4.10.38/cmaps/78-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/78-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/78-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/78-RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/78-RKSJ-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/78-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/78ms-RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/78ms-RKSJ-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/83pv-RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/90ms-RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/90ms-RKSJ-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/90msp-RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/90msp-RKSJ-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/90pv-RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/90pv-RKSJ-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Add-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Add-RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Add-RKSJ-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Add-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-CNS1-0.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-CNS1-1.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-CNS1-2.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-CNS1-3.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-CNS1-4.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-CNS1-5.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-CNS1-6.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-CNS1-UCS2.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-GB1-0.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-GB1-1.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-GB1-2.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-GB1-3.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-GB1-4.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-GB1-5.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-GB1-UCS2.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Japan1-0.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Japan1-1.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Japan1-2.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Japan1-3.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Japan1-4.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Japan1-5.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Japan1-6.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Japan1-UCS2.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Korea1-0.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Korea1-1.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Korea1-2.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Adobe-Korea1-UCS2.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/B5pc-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/B5pc-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/CNS-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/CNS-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/CNS1-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/CNS1-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/CNS2-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/CNS2-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/ETen-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/ETen-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/ETenms-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/ETenms-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/ETHK-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/ETHK-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Ext-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Ext-RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Ext-RKSJ-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Ext-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GB-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GB-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GB-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GB-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBK-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBK-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBK2K-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBK2K-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBKp-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBKp-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBpc-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBpc-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBT-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBT-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBT-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBT-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBTpc-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/GBTpc-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Hankaku.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Hiragana.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKdla-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKdla-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKdlb-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKdlb-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKgccs-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKgccs-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKm314-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKm314-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKm471-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKm471-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKscs-B5-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/HKscs-B5-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Katakana.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSC-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSC-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSC-Johab-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSC-Johab-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSCms-UHC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSCms-UHC-HW-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSCms-UHC-HW-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSCms-UHC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSCpc-EUC-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/KSCpc-EUC-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/LICENSE",
 "npm/pdfjs-dist@4.10.38/cmaps/NWP-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/NWP-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/RKSJ-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/RKSJ-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/Roman.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniCNS-UCS2-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniCNS-UCS2-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniCNS-UTF8-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniCNS-UTF8-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniCNS-UTF16-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniCNS-UTF16-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniCNS-UTF32-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniCNS-UTF32-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniGB-UCS2-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniGB-UCS2-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniGB-UTF8-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniGB-UTF8-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniGB-UTF16-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniGB-UTF16-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniGB-UTF32-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniGB-UTF32-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UCS2-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UCS2-HW-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UCS2-HW-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UCS2-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UTF8-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UTF8-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UTF16-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UTF16-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UTF32-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS-UTF32-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS2004-UTF8-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS2004-UTF8-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS2004-UTF16-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS2004-UTF16-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS2004-UTF32-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJIS2004-UTF32-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJISPro-UCS2-HW-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJISPro-UCS2-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJISPro-UTF8-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJISX0213-UTF32-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJISX0213-UTF32-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJISX02132004-UTF32-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniJISX02132004-UTF32-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniKS-UCS2-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniKS-UCS2-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniKS-UTF8-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniKS-UTF8-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniKS-UTF16-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniKS-UTF16-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniKS-UTF32-H.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/UniKS-UTF32-V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/V.bcmap",
 "npm/pdfjs-dist@4.10.38/cmaps/WP-Symbol.bcmap",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitDingbats.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitFixed.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitFixedBold.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitFixedBoldItalic.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitFixedItalic.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitSerif.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitSerifBold.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitSerifBoldItalic.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitSerifItalic.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/FoxitSymbol.pfb",
 "npm/pdfjs-dist@4.10.38/standard_fonts/LiberationSans-Bold.ttf",
 "npm/pdfjs-dist@4.10.38/standard_fonts/LiberationSans-BoldItalic.ttf",
 "npm/pdfjs-dist@4.10.38/standard_fonts/LiberationSans-Italic.ttf",
 "npm/pdfjs-dist@4.10.38/standard_fonts/LiberationSans-Regular.ttf",
 "orbit-rooms-318.js",
 "orbit-capture-317.js"
].map(absolute)
const files=new Set([...CORE,...EXTRA])
const ready=async cache=>new Set((await cache.keys()).map(key=>key.url))
const complete=(keys,list)=>list.every(url=>keys.has(url))
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function save(cache,url){
 for(let attempt=0;attempt<3;attempt++){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),50000)
  try{
   const page=url===HOME
   const res=await fetch(page?HOME+'?orbit-build='+VERSION+'-1':url,{credentials:'omit',mode:'cors',cache:page?'reload':'default',signal:ctrl.signal})
   const type=res.headers.get('content-type')||''
   if(!res.ok||res.status!==200||res.redirected||!page&&type.includes('text/html'))throw Error('Viewer file unavailable')
   if(page&&!(await res.clone().text()).includes('<title>Orbit · Survey Viewer '+VERSION+'</title>'))throw Error('Site update pending')
   await cache.put(url,res)
   return
  }catch(err){
   if(attempt===2||err.name==='QuotaExceededError')throw err
   await pause(350*(attempt+1))
  }finally{clearTimeout(timer)}
 }
}
async function prepare(list,report){
 const cache=await caches.open(CACHE),keys=await ready(cache)
 if(list===CORE)keys.delete(HOME)
 const queue=list.filter(url=>!keys.has(url))
 let done=list.length-queue.length,error
 report(done,list.length)
 async function job(){
  while(queue.length&&!error){
   const url=queue.shift()
   try{await save(cache,url);done++;report(done,list.length)}
   catch(e){error=e}
  }
 }
 await Promise.all(Array.from({length:6},job))
 if(error)throw error
 if(!complete(await ready(cache),list))throw Error('Storage incomplete')
}
async function carrySavedTools(){
 // Copy unchanged viewer assets by exact URL
 // from a completed or interrupted setup. Always fetch the new HTML.
 const prefix='orbit-viewer-'+new URL(ROOT).pathname+'-'
 if(!caches.has)return
 let previous
 for(const old of ['3.34.0','3.33.0','3.32.0','3.31.0','3.30.1','3.30.0'])if(await caches.has(prefix+old)){previous=prefix+old;break}
 if(!previous)return
 const from=await caches.open(previous),to=await caches.open(CACHE)
 const here=await ready(to),old=await ready(from)
 for(const url of files){
  if(url===HOME||here.has(url)||!old.has(url))continue
  const res=await from.match(url,{ignoreVary:true})
  if(res?.ok)await to.put(url,res)
 }
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 await carrySavedTools()
 await prepare(CORE,()=>{})
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
// An interrupted download is resumable. Concurrent tabs share the work.
let saving=null
const viewers=new Set()
function notify(done,total){
 for(const port of viewers)port.postMessage({state:'progress',done,total})
}
self.addEventListener('message',event=>{
 const port=event.ports[0]
 if(!port||!['status','save'].includes(event.data?.orbit))return
 event.waitUntil((async()=>{
  try{
   if(event.data.orbit==='save'){
    viewers.add(port)
    if(!saving)saving=prepare([...files],notify).finally(()=>{saving=null})
    await saving
   }
   const keys=await ready(await caches.open(CACHE))
   const state=complete(keys,[...files])?'ready':complete(keys,CORE)?'basic':'missing'
   port.postMessage({state,version:VERSION})
  }catch(err){port.postMessage({state:err.name==='QuotaExceededError'?'space':'error'})}
  finally{viewers.delete(port)}
 })())
})
async function openPage(request,offline){
 const cache=await caches.open(CACHE)
 const saved=await cache.match(HOME,{ignoreVary:true})
 if(offline&&saved)return saved
 const ctl=new AbortController()
 const timer=setTimeout(()=>ctl.abort(),4500)
 try{
  const res=await fetch(request,{signal:ctl.signal})
  if(res.ok||!saved)return res
 }catch(err){if(!saved)throw err}
 finally{clearTimeout(timer)}
 return saved
}
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET'||req.headers.has('range')||req.headers.has('authorization'))return
 const url=new URL(req.url)
 const bare=url.origin+url.pathname
 if(req.mode==='navigate'&&(bare===ROOT||bare===HOME)){
  event.respondWith(openPage(req,url.searchParams.get('offline')==='1'))
  return
 }
 if(!files.has(req.url)||req.url===HOME)return
 event.respondWith((async()=>{
  const cached=await (await caches.open(CACHE)).match(req.url,{ignoreVary:true})
  return cached||fetch(req)
 })())
})
