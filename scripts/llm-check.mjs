// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import 'dotenv/config'
import cfg from '../aux.config.json' with {type:'json'}
import {motores,FalloLocal} from '../src/server/excalibur.ts'

// Run from Excalibur. Only the explicitly selected test sends a synthetic prompt.
const args=process.argv.slice(2)
if(args.length && (args.length!==2 || args[0]!=='--test' ||
    !cfg.model_catalog.local_models.some(m=>m.id===args[1]))) {
  console.error('Uso: npm run llm:check [-- --test qwen3-4b]')
  process.exit(2)
}
try{
  const lista=await motores.inventario()
  console.log('Excalibur · GET /v1/models')
  for(const fila of lista) console.log(fila.puerto, fila.error||JSON.stringify(fila.nombres))
  let ok=0
  for(const m of cfg.model_catalog.local_models) {
    try{
      const r=motores.resolver(m.id,lista)
      console.log(m.id,'=>',r.puerto,JSON.stringify(r.nombre))
      ok++
    }catch(e){console.log(m.id,'=>',e.message)}
  }
  if(!args.length)process.exitCode=ok===cfg.model_catalog.local_models.length?0:1
  else{
    const r=await motores.consultar({modelo:args[1],pregunta:'Responde únicamente con AUX_OK.',contexto:'',salida:256},AbortSignal.timeout(90000))
    console.log('POST /v1/chat/completions',args[1],JSON.stringify(r.respuesta.slice(0,100)))
    if(!r.respuesta.includes('AUX_OK'))process.exitCode=1
  }
}catch(e){console.error(e instanceof FalloLocal?e.message:'Fallo de configuración del laboratorio.');process.exitCode=1}
