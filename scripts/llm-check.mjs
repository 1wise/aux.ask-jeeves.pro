// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import {existsSync} from 'node:fs'
import cfg from '../aux.config.json' with {type:'json'}
import {motores,FalloLocal} from '../src/server/excalibur.ts'

// Run from Excalibur. Only the explicitly selected test sends a synthetic prompt.
// This command must work on a fresh Node 24 checkout without node_modules.
if(existsSync('.env')) process.loadEnvFile('.env')
const args=process.argv.slice(2)
if(args.length && (args.length!==2 || args[0]!=='--test' ||
    !cfg.model_catalog.local_models.some(m=>m.id===args[1]))) {
  console.error('Uso: npm run llm:check [-- --test qwen3-4b]')
  process.exit(2)
}
try{
  if(!args.length){
    const lista=await motores.inventario()
    console.log('Excalibur · 127.0.10.1 · GET /v1/models · contexto de 4096 tokens')
    for(const fila of lista) console.log(fila.puerto, fila.error||JSON.stringify(fila.nombres))
    let ok=0
    for(const m of cfg.model_catalog.local_models) {
      try{
        const r=motores.resolver(m.id,lista)
        console.log(m.id,'=>',r.puerto,JSON.stringify(r.nombre))
        ok++
      }catch(e){console.log(m.id,'=>',e.message)}
    }
    process.exitCode=ok===cfg.model_catalog.local_models.length?0:1
  }else{
    const r=await motores.consultar({modelo:args[1],pregunta:'Responde únicamente con AUX_OK.',contexto:'',salida:256},AbortSignal.timeout(90000))
    console.log('POST /v1/chat/completions',args[1],JSON.stringify(r.respuesta.slice(0,100)))
    console.log('Contexto',r.ventana,'entrada',r.tokens_entrada,'límite de salida',r.limite_salida)
    if(!r.respuesta.includes('AUX_OK'))process.exitCode=1
  }
}catch(e){console.error(e instanceof FalloLocal?e.message:'Fallo de configuración del laboratorio.');process.exitCode=1}
