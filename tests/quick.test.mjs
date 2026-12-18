// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preguntar,sondear,barrer} from '../quick/lib/server.ts'
import {modelos,peticion,pasarela,buscar,registros,fuentes,recetas,cat,curl} from '../quick/lib/aux.ts'
const params={query:'Debian i386',mode:'recommend',profile:'local',model_id:'qwen3-4b',architecture:'all',max_output_tokens:768}
const req=(body,headers={})=>new Request('https://example.com/api/ai/ask',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
test('Catalog, architectures, recipe and exact URL lookup',()=>{
 assert.equal(registros.size,1002)
 assert.equal(fuentes.length,46)
 assert.equal(recetas.length,3)
 assert.equal(buscar('','i386').length,50)
 assert.equal(buscar('Debian i386').length,3)
 assert.equal(buscar('Debian i386','arm64').length,0)
 assert.equal(buscar('https://example.invalid/').length,0)
 assert.equal(buscar(cat.entries[0].original_url)[0].id,cat.entries[0].id)
})
test('All six local model IDs use exact Jeeves JSON, bounded context and no external provider',async()=>{
 assert.equal(modelos.length,6)
 for(const m of modelos){
  const d={...params,model_id:m.id}
  const a=btoa('test:fixture')
  let enviado
  const resp=await preguntar(req(d,{'X-Aux-Lab':a,Authorization:'Bearer NOT_FOR_JEEVES'}),{},async(u,op)=>{
   enviado=[u,op]
   return Response.json({respuesta:'AUX_OK',tokens_salida:2})
  })
  assert.equal(resp.status,200)
  const [u,op]=enviado
  assert.equal(u,pasarela)
  assert.equal(op.redirect,'manual')
  assert.equal(op.headers['X-Jeeves'],'1')
  assert.equal(op.headers.Authorization,'Basic '+a)
  assert.deepEqual(JSON.parse(op.body),peticion(d))
  const datos=JSON.parse(op.body)
  assert.equal(typeof datos.contexto,'string')
  assert.equal(datos.modelo,m.id)
  assert.equal(datos.jeeves,false)
  assert.equal(datos.salida,768)
  assert.ok(Buffer.byteLength(datos.contexto)<=4500)
  assert.ok(!curl(d).includes(a))
  const json=await resp.json()
  assert.equal(json.answer,'AUX_OK')
  assert.ok(json.ids.length>0&&json.ids.every(id=>registros.has(id)))
 }
})
test('Reject unknown models and cross-site requests before fetch',async()=>{
 let n=0
 const mock=()=>n++
 for(const valor of [{profile:'proveedor'},{model_id:'abc'},{max_output_tokens:8096},{query:''}]){
  assert.equal((await preguntar(req({...params,...valor}),{},mock)).status,400)
 }
 assert.equal((await preguntar(req(params,{Origin:'null'}),{},mock)).status,403)
 assert.equal(n,0)
})
test('Auth, server and capacity failures, redirects, HTML and missing JSON field',async()=>{
 for(const st of [401,403,404,422,429,502,504,302,200]){
  const res=await preguntar(req(params),{},async()=>new Response('<html>Upstream</html>',{status:st}))
  assert.equal(res.status,st>=400?st:502)
  assert.ok(!(await res.text()).includes('Upstream'))
 }
 assert.equal((await preguntar(req(params),{},async()=>Response.json({}))).status,502)
})
test('Only catalog IDs can be probed. Private input and cross-origin redirects never become fetch targets',async()=>{
 let n=0
 const red=async()=>{n++;return Response.redirect('https://example.invalid/path')}
 assert.equal((await barrer(req({level:1,entryIds:['invalid']}),red)).status,400)
 assert.equal(n,0)
 const res=await sondear(cat.entries[0],1,red)
 assert.match(res.nota,/Redirección/)
 assert.equal(n,1)
})
test('HEAD to 512-byte Range fallback and bounded metadata discovery',async()=>{
 const r=registros.get('debian-live-x86_64-debian-live-13')
 const urls=[]
 const out=await sondear(r,3,async(u,op)=>{
   urls.push([u,op])
   if(op.method==='HEAD')return new Response(null,{status:405})
   if(u===r.original_url)return new Response('x',{status:206,headers:{'Content-Range':'bytes 0-511/9999'}})
   if(u===r.checksum_source)return new Response(r.sha256+'  '+u.replace(/.*/,r.original_url.split('/').at(-1)))
   return new Response('<a href="nuevo.iso">v</a><a href="https://example.invalid/no.iso">x</a>')
 })
 assert.equal(urls[1][1].headers.Range,'bytes=0-511')
 assert.equal(out.estado,206)
 assert.equal(out.tam,9999)
 assert.equal(out.variantes.length,1)
 assert.match(out.suma,/coincidente/)
})
