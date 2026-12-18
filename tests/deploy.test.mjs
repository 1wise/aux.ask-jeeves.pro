// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {construirPlantillasDespliegue} from '../src/lib/edition.ts'

const ejecutar=promisify(execFile)
const script='deploy/install-excalibur.sh'
const unidad='aux-ask-jeeves.service'
const texto=readFileSync(script,'utf8')
const plantilla=readFileSync('deploy/'+unidad,'utf8')

// Test the actual installer against a disposable unit directory. Never call
// the host's service manager or require privileges in a developer checkout.
function entorno(t) {
  const dir=mkdtempSync(join(tmpdir(),'aux-port-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const ruta=join(dir,'instalar.sh')
  writeFileSync(ruta,texto.replace('/etc/systemd/system/$unit',dir+'/$unit'))
  writeFileSync(join(dir,'systemctl'),'#!/bin/sh\n# Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s\nexit 3\n',{mode:0o755})
  const env={...process.env,APP_DIR:process.cwd(),PATH:dir+':'+process.env.PATH}
  return {dir,probar:(...args)=>ejecutar('bash',[ruta,'--check-port',...args],{env,timeout:10000})}
}

test('Occupied web port fails before install and leaves the existing listener running',async t=>{
  const {probar,dir}=entorno(t)
  const srv=createServer()
  srv.listen(0,'127.0.0.1')
  await once(srv,'listening')
  t.after(()=>{if(srv.listening)srv.close()})
  const port=String(srv.address().port)
  await assert.rejects(probar('--port',port),err=>err.code===1&&err.stderr.includes('EADDRINUSE')&&!err.stderr.includes('Unhandled'))
  assert.equal(srv.listening,true)
  await new Promise(ok=>srv.close(ok))
  const libre=await probar('--port',port)
  assert.ok(libre.stdout.includes('127.0.0.1:'+port+' disponible'))
  // Future installs must keep the selected port rather than revert to 3000.
  writeFileSync(join(dir,unidad),plantilla.replace('PORT=3000','PORT='+port))
  const anterior=await probar()
  assert.ok(anterior.stdout.includes('127.0.0.1:'+port+' disponible'))
})

test('Reject malformed ports before running the installer',async t=>{
  const {probar}=entorno(t)
  for(const p of ['', '80','03000','65536','-1','3000;id','1e4','17300/path']){
    await assert.rejects(probar('--port',p),{code:2})
  }
  await assert.rejects(probar('--port'),{code:2})
  await assert.rejects(probar('--port','3000','--port','17300'),{code:2})
})

test('One port controls the installer, unit, JSON, Caddy and both Nginx routes',()=>{
  const port=17300
  const tpl=construirPlantillasDespliegue('2026-12-18-avatar',port)
  assert.equal(tpl.nginx.split('proxy_pass http://127.0.0.1:17300;').length,3)
  assert.match(tpl.caddyfile,/reverse_proxy 127\.0\.0\.1:17300 /)
  assert.match(tpl.systemd,/ExecStart=\/usr\/bin\/env PORT=17300 AUX_BIND_HOST=127\.0\.0\.1 /)
  assert.equal(JSON.parse(tpl.auxConfigJson).server.default_port,port)
  assert.equal(JSON.parse(tpl.auxConfigJson).server.bind_host,'127.0.0.1')
  for(const key of ['comandosBuild','comandosActualizacion','scriptExcalibur']){
    assert.ok(tpl[key].includes('install-excalibur.sh --port 17300'))
  }
  for(const p of [-1,1.5,65536,NaN,'3000;id'])assert.throws(()=>construirPlantillasDespliegue('x',p),RangeError)
})
