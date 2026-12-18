// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {readFileSync} from 'node:fs'
import {crearMotores,autorizar} from '../src/server/excalibur.ts'
import {preguntar} from '../quick/lib/server.ts'

const lista=JSON.parse(readFileSync('aux.config.json')).model_catalog.local_models
const cab='Basic '+btoa('test:fixture')
const op={AUX_LLM_USER:'test',AUX_LLM_PASSWORD:'fixture'}
const q={modelo:'qwen3-4b',pregunta:'Test',contexto:'',salida:256}
const inventario=id=>Response.json({data:[{id}]})
const respuesta=content=>Response.json({choices:[{message:{content},finish_reason:'stop'}],usage:{prompt_tokens:19,completion_tokens:8}})

test('A Basic prefix is insufficient. No unverified header reaches inference',async()=>{
  await autorizar(cab,op)
  for (const h of ['', 'Bearer abc', 'Basic '+btoa('test:fake'),'Basic '+btoa('test:fixture\n')])
    await assert.rejects(autorizar(h,op),{status:401})
  await assert.rejects(autorizar(cab,{}),{status:503})
})

test('Both handlers reach only the selected local model, even with shuffled GGUF endpoints',async t=>{
  let app
  Object.assign(process.env,op,{NODE_ENV:'production',AUX_LLM_PORTS:'9070,9071,9072,9073,9074,9075',AUX_LLM_API_KEY:'fixture-service'})
  for(const k of Object.keys(process.env)) if(/^AUX_LLM_.*_(ID|PORT)$/.test(k))delete process.env[k]
  t.mock.method(express.application,'listen',function(){app=this})
  const posts=[]
  let code=200
  const red=t.mock.method(globalThis,'fetch',async (url,init)=>{
    const dest=new URL(url)
    const m=lista[9075-Number(dest.port)]
    assert.equal(dest.hostname,'10.42.10.1')
    assert.equal(dest.protocol,'http:')
    assert.equal(init.headers.Authorization,'Bearer fixture-service')
    assert.equal(init.redirect,'manual')
    if(init.method==='GET'){
      assert.equal(dest.pathname,'/v1/models')
      assert.equal(init.body,undefined)
      return inventario(m.gguf_file)
    }
    assert.equal(dest.pathname,'/v1/chat/completions')
    assert.equal(init.method,'POST')
    const b=JSON.parse(init.body)
    assert.equal(b.model,m.gguf_file)
    assert.equal(b.stream,false)
    assert.equal(b.messages[0].role,'user')
    assert.ok(b.max_tokens<=2048)
    posts.push(b)
    if(code!==200)return new Response('UPSTREAM_SECRET',{status:code})
    return respuesta(b.messages[0].content.includes('AUX_OK')?'AUX_OK':'{"answer":"ok","recommendations":[{"entry_id":"inexistente"}]}')
  })
  await import('../server.ts')
  const enviar=async(rapida,id,auth=cab)=>{
    const ruta=rapida?'/api/quick/ai/ask':'/api/ai/ask'
    const handler=app._router.stack.find(r=>r.route?.path===ruta).route.stack[0].handle
    const req={is:()=>true,get:k=>k.toLowerCase()==='authorization'?auth:undefined,
      body:{query:'Debian Alpine i386',profile:'local',architecture:'all',mode:'recommend',model_id:id,max_output_tokens:2048,
        test:rapida,host:'https://ignored.invalid',port:9077,temperature:0.3,top_p:0.9}}
    let status=200,data
    const res={set(){return this},status(n){status=n;return this},json(v){data=v}}
    await handler(req,res)
    return {status,data}
  }
  for(const rapida of [false,true]){
    assert.equal((await enviar(rapida,'qwen3-4b','')).status,401)
    assert.equal((await enviar(rapida,'desconocido')).status,400)
  }
  assert.equal(red.mock.callCount(),0)
  for(const m of lista){
    for(const rapida of [false,true]){
      const {status,data}=await enviar(rapida,m.id)
      assert.equal(status,200,JSON.stringify(data))
      assert.equal(data.answer,rapida?'AUX_OK':'ok')
      const b=posts.at(-1)
      assert.equal(b.model,m.gguf_file)
      assert.ok(!JSON.stringify(b).includes('fixture'))
      if(rapida){
        assert.equal(data.tokens_salida,8)
        assert.equal(b.max_tokens,256)
      }else{
        assert.equal(b.temperature,0.3)
        assert.equal(b.top_p,0.9)
        assert.deepEqual(data.recommendations,[])
        assert.ok(data.candidates_considered<=8)
      }
    }
  }
  assert.equal(posts.length,12)
  for(code of [401,403,422,429,502,503,302]){
    const {status,data}=await enviar(false,q.modelo)
    assert.equal(status,[401,403,302].includes(code)?502:code)
    assert.ok(!JSON.stringify(data).includes('UPSTREAM_SECRET'))
  }
})

test('Unknown and ambiguous aliases, invalid ports and redirects fail before a prompt leaves the server',async()=>{
  let posts=0
  for(const [env,mode] of [[{AUX_LLM_PORTS:'9072,9073'},'duplicates'],[{AUX_LLM_PORTS:'9072'},'opaque'],
    [{AUX_LLM_PORTS:'9099'},'invalid'],[{AUX_LLM_PORTS:'9070'},'redirect']]){
    const m=crearMotores(env,async(url,init)=>{
      if(init.method==='POST')posts++
      return mode==='redirect'?Response.redirect('https://example.invalid'):inventario(mode==='opaque'?'other':q.modelo)
    })
    await assert.rejects(m.consultar(q),{status:503})
  }
  assert.equal(posts,0)
})

test('Private aliases are configurable and the chat endpoint must provide final content',async()=>{
  const env={AUX_LLM_PORTS:'9073,9079',AUX_LLM_QWEN3_4B_PORT:'9079',AUX_LLM_QWEN3_4B_ID:'alias'}
  let contenido
  const m=crearMotores(env,async(u,op)=>{
    assert.ok(!op.headers.Authorization)
    if(op.method==='GET')return inventario('alias')
    assert.equal(u,'http://10.42.10.1:9079/v1/chat/completions')
    assert.equal(JSON.parse(op.body).model,'alias')
    return respuesta(contenido)
  })
  for(contenido of ['','<think>private</think>','<think>unfinished',null])
    await assert.rejects(m.consultar(q),{status:502})
  contenido='<think>private</think> final'
  assert.equal((await m.consultar(q)).respuesta,'final')
})

test('No simultaneous generations and no automatic replay of a failed POST',async()=>{
  let liberar
  const espera=new Promise(ok=>liberar=ok)
  let n=0
  const m=crearMotores({AUX_LLM_PORTS:'9071'},async(u,op)=>{
    if(op.method==='GET')return inventario(q.modelo)
    n++
    await espera
    return new Response('<html>Login</html>')
  })
  const p=m.consultar(q)
  await assert.rejects(m.consultar(q),{status:429})
  liberar()
  await assert.rejects(p,{status:502})
  assert.equal(n,1)
})
