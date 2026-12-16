import assert from 'node:assert/strict'
import app from './worker.mjs'
const data=new Map(),token=crypto.randomUUID()
const env={PUBLISH_TOKEN:token,PREVIEWS:{
 async put(k,v){const buf=await new Response(v).arrayBuffer();data.set(k,{body:buf,size:buf.byteLength})},
 async get(k){return data.get(k)},async delete(k){data.delete(k)}
}}
function request(path,method='GET',secret='',origin='https://ashimdey47.github.io'){
 const headers={Origin:origin,Authorization:'Bearer '+secret}
 const body=method==='PUT'?'sample':null
 if(body)headers['Content-Length']='6'
 return app.fetch(new Request('https://example.org/'+path,{method,body,headers}),env)
}
assert.equal((await request('new/jpg','OPTIONS')).status,204)
assert.equal((await request('new/jpg','PUT','bad')).status,401)
assert.equal((await request('new/jpg','PUT',token,'https://example.com')).status,403)
assert.equal((await request('new/html','PUT',token)).status,400)
for(const ext of ['jpg','tif','glb']){
 const r=await request('new/'+ext,'PUT',token)
 assert.equal(r.status,201)
 const url=await r.text()
 assert.match(url,/^p\/[a-f0-9]{32}\.(jpg|glb|tif)$/)
 assert.equal(await (await request(url)).text(),'sample')
 assert.equal((await request(url,'DELETE')).status,401)
 assert.equal((await request(url,'DELETE',token)).status,204)
 assert.equal((await request(url)).status,404)
}
assert.equal(data.size,0)
console.log('Preview tests passed')