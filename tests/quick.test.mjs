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
test('Local quick console uses the crawler origin and never embeds operator credentials',async()=>{
 for(const m of modelos){
  const d={...params,model_id:m.id}
  const cmd=curl(d)
  assert.ok(cmd.includes('https://aux.ask-jeeves.pro/api/quick/ai/ask'))
  assert.ok(cmd.includes('--user "$JEEVES_USER"'))
  assert.ok(!cmd.includes('/api/jeeves/consultar'))
  assert.ok(cmd.includes(JSON.stringify(d)))
  assert.ok(Buffer.byteLength(peticion(d).contexto)<=4500)
  const resp=await preguntar(req(d,{'X-Aux-Lab':btoa('fake:header')}))
  assert.equal(resp.status,401)
 }
})
test('Reject unknown models and cross-site requests before fetch',async t=>{
 let n=0
 t.mock.method(globalThis,'fetch',async()=>{n++;throw Error()})
 for(const valor of [{profile:'proveedor'},{model_id:'abc'},{max_output_tokens:8096},{query:''}]){
  assert.equal((await preguntar(req({...params,...valor}))).status,400)
 }
 assert.equal((await preguntar(req(params,{Origin:'null'}))).status,403)
 assert.equal(n,0)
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
