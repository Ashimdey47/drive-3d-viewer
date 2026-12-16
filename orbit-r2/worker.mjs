// Orbit previews. This Worker needs a private PREVIEWS binding and PUBLISH_TOKEN secret.
const site='https://ashimdey47.github.io'
const limit=48*1024*1024
const types={jpg:'image/jpeg',glb:'model/gltf-binary',tif:'image/tiff'}
const headers={
 'Access-Control-Allow-Origin':site,'Access-Control-Allow-Methods':'GET, PUT, DELETE, OPTIONS',
 'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600',
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
}
const reply=(body,status=200,extra={})=>new Response(body,{status,headers:{...headers,...extra}})
async function authorized(req,env){
 if(!env.PUBLISH_TOKEN||env.PUBLISH_TOKEN.length<32)return false
 const hash=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))
 const [expected,actual]=await Promise.all([hash('Bearer '+env.PUBLISH_TOKEN),hash(req.headers.get('Authorization')||'')])
 const a=new Uint8Array(expected),b=new Uint8Array(actual)
 let diff=0
 for(let i=0;i<a.length;i++)diff|=a[i]^b[i]
 return diff===0
}
export default {
 async fetch(req,env){
  const origin=req.headers.get('Origin')
  if(origin&&origin!==site)return reply('Origin denied',403)
  if(req.method==='OPTIONS')return reply(null,204)
  const path=new URL(req.url).pathname
  const match=/^\/p\/([a-f0-9]{32})\.(jpg|glb|tif)$/.exec(path)
  if(req.method==='GET'&&match){
   const obj=await env.PREVIEWS.get(path.slice(1))
   if(!obj)return reply('Preview not found',404)
   return reply(obj.body,200,{'Content-Type':types[match[2]],'Content-Length':String(obj.size)})
  }
  if(!['PUT','DELETE'].includes(req.method))return reply('Not found',404)
  if(!await authorized(req,env))return reply('Publishing password rejected',401)
  if(req.method==='DELETE'&&match){
   await env.PREVIEWS.delete(path.slice(1))
   return reply(null,204)
  }
  const ext=/^\/new\/(jpg|glb|tif)$/.exec(path)?.[1]
  if(!ext||req.method!=='PUT')return reply('Unsupported preview',400)
  const length=Number(req.headers.get('Content-Length'))
  if(!Number.isSafeInteger(length)||length<1||length>limit||!req.body)return reply('Preview must be 1 byte to 48 MiB',413)
  const key='p/'+crypto.randomUUID().replaceAll('-','')+'.'+ext
  await env.PREVIEWS.put(key,req.body,{httpMetadata:{contentType:types[ext]}})
  return reply(key,201)
 }
}
