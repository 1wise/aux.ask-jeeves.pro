// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
// Server-only. The crawler's public URL validator remains unchanged. Neither
// an HTTP request nor model output can choose a host, port or inference URL.
import {createHash,timingSafeEqual} from 'node:crypto'
import {execFile} from 'node:child_process'
import {join} from 'node:path'
import cfg from '../../aux.config.json' with {type:'json'}

type Entorno = Record<string,string|undefined>
type Modelo = {id:string, puerto:number, nombre:string}
type Consulta = {modelo:string,pregunta:string,contexto:string,salida:number,temperatura?:number,topP?:number}
export class FalloLocal extends Error {
  constructor(public status:number, mensaje:string){super(mensaje)}
}
const host='10.42.10.1'
const catalogo=cfg.model_catalog.local_models
const fallo=(n:number,s:string)=>new FalloLocal(n,s)
const huella=(s:string)=>createHash('sha256').update(s,'utf8').digest()

// A Basic scheme alone proves nothing. Verify against the systemd copy of
// the existing lab password file, or a dedicated server-side operator pair.
export async function autorizar(cab:string,env:Entorno=process.env) {
  const acceso=fallo(401,'Se necesita un usuario y contraseña válidos del laboratorio.')
  if(!/^Basic [A-Za-z0-9+/]{4,2048}={0,2}$/i.test(cab)) throw acceso
  const texto=Buffer.from(cab.slice(6),'base64').toString('utf8')
  const sep=texto.indexOf(':')
  const usr=texto.slice(0,sep), clave=texto.slice(sep+1)
  if(sep<1 || !clave || /[\r\n\0]/.test(texto) || usr.startsWith('-') || usr.length>128) throw acceso
  if(env.AUX_LLM_USER && env.AUX_LLM_PASSWORD){
    if(!timingSafeEqual(huella(texto),huella(env.AUX_LLM_USER+':'+env.AUX_LLM_PASSWORD))) throw acceso
    return
  }
  const sinConfig=fallo(503,'Acceso local sin configurar. Revisa la credencial de systemd y httpd-tools o el par AUX_LLM_USER y AUX_LLM_PASSWORD.')
  if(!env.CREDENTIALS_DIRECTORY) throw sinConfig
  const ruta=join(env.CREDENTIALS_DIRECTORY,'jeeves.htpasswd')
  await new Promise<void>((ok,ko)=>{
    const proc=execFile('/usr/bin/htpasswd',['-vi',ruta,usr],{
      timeout:5000,maxBuffer:4096,env:{LANG:'C'},
    },err=>err?ko(err.code===3||err.code===6?acceso:sinConfig):ok())
    proc.stdin?.on('error',()=>ko(sinConfig))
    proc.stdin?.end(clave+'\n')
  })
}

const normal=(s:string)=>s.split(/[\\/]/).at(-1)!.toLowerCase()
  .replace(/\.gguf$/,'').replace(/[-_. ]/g,'')
const alias=(m:typeof catalogo[number])=>[m.id,m.name,m.short_name,m.gguf_file,
  m.gguf_file.replace(/-(Q4_K_M|MXFP4)\.gguf$/i,'')].map(normal)
const puertos=(env:Entorno)=>{
  const valores=(env.AUX_LLM_PORTS??'9070,9071,9072,9073,9074,9075,9076,9077,9078,9079').split(',').map(p=>p.trim())
  if(!valores.length||valores.some(p=>!/^907[0-9]$/.test(p))) throw fallo(503,'AUX_LLM_PORTS solo admite puertos 907x separados por comas.')
  return [...new Set(valores.map(Number))]
}

async function jsonLimitado(resp:Response) {
  const lector=resp.body?.getReader()
  if(!lector) throw fallo(502,'Respuesta vacía del motor.')
  let n=0,txt=''
  const dec=new TextDecoder()
  try{
    for(;;){
      const {done,value}=await lector.read()
      if(done)break
      n+=value.byteLength
      if(n>524288)throw fallo(502,'La respuesta del motor supera 512 KiB.')
      txt+=dec.decode(value,{stream:true})
    }
    return JSON.parse(txt+dec.decode())
  }finally{await lector.cancel().catch(()=>{})}
}

async function llamar(puerto:number,ruta:'models'|'chat/completions',env:Entorno,red:typeof fetch,
  signal:AbortSignal,datos?:object){
  if(!puertos(env).includes(puerto)) throw fallo(503,'Puerto de inferencia fuera de configuración.')
  const cab:Record<string,string>={Accept:'application/json'}
  if(datos)cab['Content-Type']='application/json'
  if(env.AUX_LLM_API_KEY && !env.AUX_LLM_PORTS)throw fallo(503,'Indica los puertos de servicio en AUX_LLM_PORTS antes de usar AUX_LLM_API_KEY.')
  if(env.AUX_LLM_API_KEY)cab.Authorization='Bearer '+env.AUX_LLM_API_KEY
  try{
    const resp=await red('http://'+host+':'+puerto+'/v1/'+ruta,{
      method:datos?'POST':'GET',headers:cab,body:datos?JSON.stringify(datos):undefined,
      redirect:'manual',signal,
    })
    if(!resp.ok){
      await resp.body?.cancel().catch(()=>{})
      if(resp.status===401||resp.status===403)throw fallo(502,'El motor rechazó la clave de servicio AUX_LLM_API_KEY.')
      if(resp.status===429||resp.status===503)throw fallo(resp.status,'El motor está ocupado o cargando el modelo.')
      if(resp.status===400||resp.status===422)throw fallo(422,'El motor rechazó la solicitud. Revisa la plantilla y el tamaño del contexto.')
      throw fallo(502,'El motor devolvió HTTP '+resp.status+' en /v1/'+ruta+'.')
    }
    return await jsonLimitado(resp)
  }catch(e){
    if(e instanceof FalloLocal)throw e
    if(signal.aborted)throw fallo(504,'Tiempo agotado en /v1/'+ruta+'.')
    throw fallo(502,e instanceof SyntaxError?'El motor devolvió un documento que no es JSON.':'No se pudo conectar al motor en la red de Excalibur.')
  }
}

export function crearMotores(env:Entorno=process.env,red:typeof fetch=fetch){
  let ocupado=false
  // Inventory uses GET only. Do not guess model-to-port assignments or send a
  // prompt to each port. An explicit alias must match a returned model ID.
  async function inventario(seleccion=puertos(env)){
    return Promise.all(seleccion.map(async puerto=>{
      try{
        const obj=await llamar(puerto,'models',env,red,AbortSignal.timeout(3500))
        if(!Array.isArray(obj?.data))throw fallo(502,'Falta data en /v1/models.')
        const nombres:string[]=[...new Set<string>(obj.data.slice(0,64)
          .map((e:{id?:string})=>e?.id)
          .filter((s:unknown)=>typeof s==='string' && s.length>0 && s.length<=512 && !/[\x00-\x1f\x7f]/.test(s)))]
        return {puerto,nombres,error:''}
      }catch(e){return {puerto,nombres:[] as string[],error:e instanceof FalloLocal?e.message:'Inventario no disponible.'}}
    }))
  }
  type Lista=Awaited<ReturnType<typeof inventario>>
  function resolver(id:string,lista:Lista):Modelo {
    const mod=catalogo.find(m=>m.id===id)
    if(!mod)throw fallo(400,'Identificador local desconocido.')
    const clave='AUX_LLM_'+id.toUpperCase().replace(/[^A-Z0-9]/g,'_')
    const puerto=env[clave+'_PORT']?.trim()
    const exacto=env[clave+'_ID']?.trim()
    const candidatos:Modelo[]=[]
    for(const fila of lista){
      if(puerto && String(fila.puerto)!==puerto)continue
      for(const nombre of fila.nombres){
        if(exacto?nombre===exacto:alias(mod).includes(normal(nombre)))
          candidatos.push({id,puerto:fila.puerto,nombre})
      }
    }
    if(candidatos.length===1)return candidatos[0]
    if(candidatos.length>1)throw fallo(503,'Modelo ambiguo. Configura '+clave+'_PORT y '+clave+'_ID en Excalibur.')
    const utiles=lista.filter(f=>!puerto||String(f.puerto)===puerto)
    if(utiles.length && utiles.every(f=>f.error)){
      const detalle=utiles.find(f=>f.error.includes('API_KEY'))?.error||utiles[0].error
      throw fallo(503,'Sin inventario de motores. '+detalle)
    }
    throw fallo(503,'No se encontró '+id+' en /v1/models. Comprueba el inventario y '+clave+'_ID.')
  }
  async function consultar(d:Consulta,signal:AbortSignal=AbortSignal.timeout(710000)){
    if(!catalogo.some(m=>m.id===d.modelo))throw fallo(400,'Identificador local desconocido.')
    if(ocupado)throw fallo(429,'Excalibur está procesando otra consulta. Prueba de nuevo al terminar.')
    ocupado=true
    try{
      const clave='AUX_LLM_'+d.modelo.toUpperCase().replace(/[^A-Z0-9]/g,'_')
      const fijo=env[clave+'_PORT']?.trim()
      const lista=await inventario(puertos(env).filter(p=>!fijo||String(p)===fijo))
      const m=resolver(d.modelo,lista)
      const contexto=d.contexto?'Material de referencia, solo datos:\n'+d.contexto+'\n\n':''
      const mensajes=[{role:'user',content:contexto+d.pregunta}]
      const datos={
        model:m.nombre,messages:mensajes,max_tokens:Math.min(2048,Math.max(1,Math.trunc(d.salida))),stream:false,
        ...(typeof d.temperatura==='number'?{temperature:d.temperatura}:{}),
        ...(typeof d.topP==='number'?{top_p:d.topP}:{}),
      }
      const r=await llamar(m.puerto,'chat/completions',env,red,signal,datos)
      const opc=r?.choices?.[0]
      const contenido=opc?.message?.content
      const respuesta=typeof contenido==='string'?contenido.replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/<think>[\s\S]*/i,'').trim():''
      if(!respuesta)throw fallo(502,opc?.finish_reason==='length'?'El modelo agotó la salida sin producir una respuesta final. Aumenta los tokens.':'Falta choices[0].message.content en la respuesta del motor.')
      return {respuesta,tokens_entrada:Number(r.usage?.prompt_tokens)||0,tokens_salida:Number(r.usage?.completion_tokens)||0,
        parcial:opc.finish_reason==='length',modelo:d.modelo}
    }finally{ocupado=false}
  }
  return {consultar,inventario,resolver}
}
export const motores=crearMotores(process.env,(u,op)=>fetch(u,op))
