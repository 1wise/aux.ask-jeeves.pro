// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import dns from 'node:dns/promises'
import {readFileSync} from 'node:fs'

test('AUX web form to Jeeves 0.2.0 / Basic, JSON, and response validation',async t=>{
  // Capture the real Express handler without binding a port. No external requests are made.
  process.env.NODE_ENV='production'
  process.env.ASK_JEEVES_GATEWAY_URL='https://ask-jeeves.pro/api/jeeves/consultar'
  const config=JSON.parse(readFileSync('aux.config.json','utf8'))
  let app,body,status
  t.mock.method(express.application,'listen',function(){app=this})
  t.mock.method(dns,'lookup',async()=>[{address:'93.184.216.34',family:4}])
  const cab='Basic '+Buffer.from('test:fixture').toString('base64')
  let modo=200
  const red=t.mock.method(globalThis,'fetch',async (url,op)=>{
    assert.equal(url,process.env.ASK_JEEVES_GATEWAY_URL)
    assert.equal(op.headers.Authorization,cab)
    assert.equal(op.headers['X-Jeeves'],'1')
    assert.equal(op.redirect,'error')
    body=JSON.parse(op.body)
    if(modo===401)return new Response('<html>login</html>',{status:401})
    if(modo===429)return Response.json({error:'Ocupado.'},{status:429})
    return Response.json({respuesta:'{"answer":"AUX_OK","recommendations":[{"entry_id":"unknown-not-in-aux"}]}'})
  })
  await import('../server.ts')
  const handler=app._router.stack.find(r=>r.route?.path==='/api/ai/ask').route.stack[0].handle
  async function enviar(model_id,auth=cab){
    status=200
    let out
    const req={is:()=>true,get:k=>k==='Authorization'?auth:undefined,
      body:{query:'Debian y Alpine para i386',profile:'local',model_id,mode:'ipxe-cookmaster',max_output_tokens:2048}}
    const res={set(){return this},status(n){status=n;return this},json(v){out=v}}
    await handler(req,res)
    return out
  }
  await enviar('qwen3-4b','')
  assert.equal(status,401)
  await enviar('desconocido')
  assert.equal(status,400)
  assert.equal(red.mock.callCount(),0)
  assert.equal(config.model_catalog.local_models.length,6)
  for(const {id} of config.model_catalog.local_models){
    const data=await enviar(id)
    assert.equal(status,200)
    assert.equal(data.answer,'AUX_OK')
    assert.deepEqual(data.recommendations,[])
    assert.equal(body.modelo,id)
    assert.equal(body.jeeves,false)
    assert.equal(body.cronista,false)
    assert.equal(typeof body.contexto,'string')
    assert.ok(Buffer.byteLength(body.contexto)<=4800)
    assert.equal(JSON.parse(body.contexto).candidates.length,data.candidates_considered)
    assert.ok(data.candidates_considered<=8)
    assert.ok(body.salida<=2048)
    assert.deepEqual(body.hilo,[])
  }
  for(modo of [401,429]){
    await enviar('qwen3-4b')
    assert.equal(status,modo)
  }
  process.env.ASK_JEEVES_GATEWAY_URL='https://example.invalid/'
  await enviar('qwen3-4b')
  assert.equal(status,503)
  assert.equal(red.mock.callCount(),8)
})
