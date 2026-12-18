// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {readFileSync} from 'node:fs'
import {crearMotores,autorizar,motores} from '../src/server/excalibur.ts'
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

test('Both handlers use exactly the six sockets reported by Excalibur, ignoring stale environment ports',async t=>{
  let app
  Object.assign(process.env,op,{NODE_ENV:'production',AUX_LLM_PORTS:'9070,9071,9072,9073,9074,9075',AUX_LLM_API_KEY:'fixture-service'})
  for(const k of Object.keys(process.env)) if(/^AUX_LLM_.*_(ID|PORT)$/.test(k))delete process.env[k]
  t.mock.method(express.application,'listen',function(){app=this})
  const posts=[]
  const puertos=[17001,17002,17003,17004,17005,17006]
  const observados=[]
  let code=200
  const red=t.mock.fn(async (url,init)=>{
    const dest=new URL(url)
    const m=lista[puertos.indexOf(Number(dest.port))]
    observados.push(Number(dest.port))
    assert.equal(dest.hostname,'127.0.10.1')
    assert.equal(dest.protocol,'http:')
    assert.equal(init.headers.Authorization,'Bearer fixture-service')
    assert.equal(init.redirect,'manual')
    if(init.method==='GET'){
      assert.equal(dest.pathname,'/v1/models')
      assert.equal(init.body,undefined)
      return inventario(m.gguf_file)
    }
    if(dest.pathname==='/apply-template'){
      const d=JSON.parse(init.body)
      assert.equal(d.messages[0].role,'user')
      return Response.json({prompt:'<user>'+d.messages[0].content})
    }
    if(dest.pathname==='/tokenize'){
      const d=JSON.parse(init.body)
      assert.ok(d.content.startsWith('<user>')&&d.add_special&&d.parse_special)
      return Response.json({tokens:Array(2200).fill(1)})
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
  t.mock.method(motores,'consultar',crearMotores(process.env,red).consultar)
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
      observados.length=0
      const {status,data}=await enviar(rapida,m.id)
      assert.deepEqual(observados,Array(4).fill(puertos[lista.indexOf(m)]))
      assert.equal(status,200,JSON.stringify(data))
      assert.equal(data.answer,rapida?'AUX_OK':'ok')
      const b=posts.at(-1)
      assert.equal(b.model,m.gguf_file)
      assert.ok(!JSON.stringify(b).includes('fixture'))
      if(rapida){
        assert.equal(data.tokens_salida,8)
        assert.equal(b.max_tokens,256)
      }else{
        assert.equal(b.max_tokens,4096-2200-64)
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

test('Unknown, ambiguous or redirected inventory fails before template or inference',async()=>{
  let posts=0
  for(const mode of ['duplicates','opaque','redirect']){
    const m=crearMotores({},async(url,init)=>{
      if(init.method==='POST')posts++
      if(mode==='redirect')return Response.redirect('https://example.invalid')
      if(mode==='duplicates')return Response.json({data:[{id:'Qwen3-4B'},{id:'Qwen3-4B-Q4_K_M.gguf'}]})
      return inventario('other')
    })
    await assert.rejects(m.consultar(q),{status:mode==='redirect'?502:503})
  }
  assert.equal(posts,0)
})

test('Private aliases are configurable and the chat endpoint must provide final content',async()=>{
  const env={AUX_LLM_PORTS:'9073,9079',AUX_LLM_QWEN3_4B_PORT:'9079',AUX_LLM_QWEN3_4B_ID:'alias'}
  let contenido
  const m=crearMotores(env,async(u,op)=>{
    assert.ok(!op.headers.Authorization)
    if(op.method==='GET')return inventario('alias')
    if(u.endsWith('/apply-template'))return new Response('',{status:404})
    assert.equal(u,'http://127.0.10.1:17002/v1/chat/completions')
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
    if(u.endsWith('/apply-template'))return new Response('',{status:404})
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

test('Exact GGUF filenames on loopback, including the Qwen and DeepSeek distinction',async()=>{
  const esperados={
    'gemma-3-12b-it':[17001,'gemma-3-12b-it-Q4_K_M.gguf'],
    'qwen3-4b':[17002,'Qwen3-4B-Q4_K_M.gguf'],
    'deepseek-r1-distill-qwen-7b':[17003,'DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf'],
    'ministral-3-8b':[17004,'Ministral-3-8B-Instruct-2512-Q4_K_M.gguf'],
    'gpt-oss-20b':[17005,'gpt-oss-20b-MXFP4.gguf'],
    'llama-3.1-8b-instruct':[17006,'Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf'],
  }
  const m=crearMotores({},async (url,op)=>{
    assert.equal(op.method,'GET')
    const par=Object.values(esperados).find(([p])=>url==='http://127.0.10.1:'+p+'/v1/models')
    return inventario('/srv/aux/models/gguf/'+par[1])
  })
  const result=await m.inventario()
  assert.equal(result.length,6)
  for(const [id,[puerto,nombre]] of Object.entries(esperados)){
    assert.deepEqual(m.resolver(id,result),{id,puerto,nombre:'/srv/aux/models/gguf/'+nombre})
  }
})
test('Reference trimming preserves the question and keeps the answer inside 4096 tokens',async()=>{
  let envios=0
  let exceso=false
  const m=crearMotores({},async(u,op)=>{
    if(u.endsWith('/v1/models'))return inventario(q.modelo)
    const body=JSON.parse(op.body)
    if(u.endsWith('/apply-template'))return Response.json({prompt:body.messages[0].content})
    if(u.endsWith('/tokenize'))return Response.json({tokens:Array(exceso||body.content.includes('tercera')?4060:3700).fill(1)})
    envios++
    assert.ok(body.messages[0].content.endsWith(q.pregunta))
    assert.equal(body.max_tokens,332)
    return respuesta('OK')
  })
  const d={...q,contexto:JSON.stringify({candidates:['primera','segunda','tercera']}),salida:2048}
  const v=await m.consultar(d)
  assert.equal(v.ventana,4096)
  assert.equal(v.estimado,false)
  assert.equal(JSON.parse(v.contexto).candidates.length,2)
  exceso=true
  await assert.rejects(m.consultar(d),{status:422})
  assert.equal(envios,1)
})
test('Legacy builds use a conservative limit if template helpers are absent',async()=>{
  const m=crearMotores({},async(u,op)=>{
    if(op.method==='GET')return inventario(q.modelo)
    if(u.endsWith('/apply-template'))return new Response('',{status:404})
    return respuesta('OK')
  })
  const r=await m.consultar({...q,pregunta:'á'.repeat(1500),salida:2048})
  assert.equal(r.estimado,true)
  assert.equal(r.limite_salida,4096-3000-256-64)
})
