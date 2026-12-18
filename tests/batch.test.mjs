// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import test from 'node:test'
import assert from 'node:assert/strict'
import dns from 'node:dns/promises'
import {readFileSync} from 'node:fs'
import {advance,apply,done,start,compatible,issues,next} from '../src/lib/batch.ts'
import express from 'express'
const cat=JSON.parse(readFileSync('src/data/catalog.json'))
const base=cat.entries
const seed=base[0]
process.env.NODE_ENV='production'
let app
const old=express.application.listen
express.application.listen=function(){app=this}
const {inspect}=await import('../server.ts')
express.application.listen=old
const handler=app._router.stack.find(r=>r.route?.path==='/api/crawler/catalog-sweep').route.stack[0].handle
async function run(part){
  let status=200,output
  await handler({body:{...part,entryIds:part.targets.map(t=>t.id),verifyInSecondPass:true}},
    {status(n){status=n;return this},json(data){output=data}})
  assert.equal(status,200)
  return output.results
}
test('Full API sweep, interrupted and restored from a serialized checkpoint, never contacts publishers at C:0',async t=>{
  const red=t.mock.method(globalThis,'fetch',()=>{throw Error('network')})
  let p=start(base,cat.version,0,true,true)
  assert.equal(p.queue.length,base.length)
  let chunks=0
  while(!done(p)){
    const part=next(p,25)
    advance(p,await run(part),base)
    if(++chunks===2)p=JSON.parse(JSON.stringify(p))
  }
  assert.equal(chunks,Math.ceil(base.length/25))
  assert.ok(compatible(p,base,cat.version))
  assert.equal(Object.keys(p.results).length,base.length)
  assert.equal(Object.values(p.results).filter(r=>r.architecture==='i386').length,base.filter(e=>e.architecture==='i386').length)
  assert.deepEqual(apply(base,p),base)
  assert.equal(red.mock.callCount(),0)
})
test('C:3 verifies every candidate, rejects broken and HTML files, records conflicts and retains 32-bit siblings',async t=>{
  t.mock.method(dns,'lookup',async()=>[{address:'93.184.216.34',family:4}])
  const names=['missing.iso','broken.iso','new-i386.iso','range.iso','dir1/same.iso','dir2/same.iso','dir1/same.iso','https://refused.example/secret.iso']
  t.mock.method(globalThis,'fetch',async(url,op)=>{
    assert.equal(new URL(url).hostname,'cdimage.debian.org')
    if(url.endsWith('SHA256SUMS'))return new Response('a'.repeat(64)+'  '+seed.original_url.split('/').pop()+'\n')
    if(op.method==='GET'&&!op.headers.Range)return new Response(['SHA256SUMS',...names].map(n=>'<a href="'+n+'">'+n+'</a>').join(''),{headers:{'content-type':'text/html'}})
    if(url.endsWith('/range.iso')){
      if(op.method==='HEAD')return new Response(null,{status:405})
      assert.equal(op.headers.Range,'bytes=0-511')
      return new Response(null,{status:206,headers:{'Content-Range':'bytes 0-511/987654'}})
    }
    return new Response(null,{status:url.endsWith('/missing.iso')?404:200,headers:{'content-type':url.endsWith('/broken.iso')?'text/html':'application/octet-stream'}})
  })
  const p=start([seed],'test',3,true,true)
  while(!done(p)){
    const part=next(p,4)
    advance(p,await run(part),[seed])
  }
  assert.deepEqual(p.conflicts,[seed.id])
  assert.deepEqual(issues(p),[seed.id])
  const out=apply([seed],p)
  assert.equal(out[0].sha256,seed.sha256)
  assert.equal(out[0].audit.status,'metadata-mismatch')
  assert.equal(p.added.length,4)
  assert.equal(p.failures.length,3)
  assert.ok(p.added.every(e=>e.audit.verified&&e.parent_entry_id===seed.id))
  assert.equal(out.find(e=>e.original_url.endsWith('/range.iso')).size_bytes,987654)
  assert.equal(out.filter(e=>e.original_url.endsWith('/same.iso')).length,2)
  assert.ok(out.some(e=>e.architecture==='i386'))
  assert.equal(apply(out,p).length,5)
  const again=start(out,'test',1,false,false)
  advance(again,await run(next(again,8)),out)
  assert.equal(again.cursor,5)
  assert.equal(issues(again).length,1)
})
test('Failed links clear reachability but preserve boot evidence, metadata and the previous size',async t=>{
  t.mock.method(dns,'lookup',async()=>[{address:'93.184.216.34',family:4}])
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:410,headers:{'content-length':'2048'}}))
  const e={...seed,availability:7,audit:{...seed.audit,verified:true,boot_test:'passed'}}
  const p=start([e],'test',1,false,false)
  const r=await inspect(e,1,false,false)
  advance(p,[r],[e])
  const [obs]=apply([e],p)
  assert.equal(obs.size_bytes,e.size_bytes)
  assert.equal(obs.audit.boot_test,'passed')
  assert.equal(obs.availability,3)
  assert.equal(obs.audit.verified,false)
  assert.equal(obs.audit.status,'missing')
})
test('Invalid or duplicate responses cannot move the checkpoint',()=>{
  const p=start(base,'test',3,true,true)
  const r={entry_id:p.queue[0].id,level:3}
  assert.throws(()=>advance(p,[r,r],base))
  assert.throws(()=>advance(p,[],base))
  assert.equal(p.cursor,0)
})
test('Index discovery keeps candidates beyond the old preview, and exposes partial results',async t=>{
  t.mock.method(dns,'lookup',async()=>[{address:'93.184.216.34',family:4}])
  let n=47
  t.mock.method(globalThis,'fetch',async(url,op)=>{
    if(op.method==='HEAD')return new Response(null,{status:200})
    if(!n||url.endsWith('SHA256SUMS'))return new Response(null,{status:403})
    const list=Array.from({length:n},(_,i)=>'<a href="new-'+i+'.iso">ISO</a>').join('')
    return new Response(list,{headers:{'Content-Type':'text/html'}})
  })
  let r=await inspect(seed,3,true,true)
  assert.equal(r.variants.length,47)
  assert.equal(r.index_warning,undefined)
  n=264
  r=await inspect(seed,3,true,true)
  assert.equal(r.variants.length,256)
  assert.match(r.index_warning,/parcial/)
  n=0
  r=await inspect(seed,3,true,true)
  assert.equal(r.status,'reachable')
  assert.match(r.index_warning,/403/)
})

test('The crawler release and the AUX catalog keep separate versions across the API and package metadata',async()=>{
  const cfg=JSON.parse(readFileSync('aux.config.json'))
  const pkg=JSON.parse(readFileSync('package.json'))
  const lock=JSON.parse(readFileSync('package-lock.json'))
  assert.equal(pkg.version,'2.0.0')
  assert.equal(lock.version,pkg.version)
  assert.equal(cfg._metadata.Version,pkg.version)
  assert.ok(cfg.crawler.user_agent.includes('/'+pkg.version+' '))
  assert.ok(readFileSync('index.html','utf8').includes('"softwareVersion": "'+pkg.version+'"'))
  assert.ok(readFileSync('deploy/aux-ask-jeeves.service','utf8').includes('v'+pkg.version))
  assert.notEqual(pkg.version,cat.version)
  for (const path of ['/api/health','/api/crawler/manifest','/api/crawler/catalog']){
    const get=app._router.stack.find(r=>r.route?.path===path).route.stack[0].handle
    let data
    await get({query:{limit:'1'}},{json(value){data=value}})
    assert.equal(data.crawler_version,pkg.version)
    if(path.endsWith('/catalog')){
      assert.equal(data.version,cat.version)
    }else{
      assert.equal(data.version,pkg.version)
      assert.equal(data.project_number,"01")
      assert.equal(data.domain,"aux.ask-jeeves.pro")
      assert.equal(data.catalog_version,cat.version)
    }
  }
})
