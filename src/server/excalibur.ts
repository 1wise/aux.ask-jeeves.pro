// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
// Server-only. The crawler's public URL validator remains unchanged. Neither
// an HTTP request nor model output can choose a host, port or inference URL.
import {createHash,timingSafeEqual} from 'node:crypto'
import {execFile} from 'node:child_process'
import {join} from 'node:path'
import {request,Agent} from 'node:http'
import {Readable} from 'node:stream'
import cfg from '../../aux.config.json' with {type:'json'}

type Entorno = Record<string,string|undefined>
type Modelo = {id:string, puerto:number, nombre:string}
type Consulta = {modelo:string,pregunta:string,contexto:string,salida:number,temperatura?:number,topP?:number}
export class FalloLocal extends Error {
  readonly status:number
  constructor(status:number, mensaje:string){super(mensaje); this.status=status}
}
// Match the actual llama-server command lines. Old environment values cannot
// send a request to the previous network, even after a service upgrade.
const host='127.0.10.1'
const puertos=new Map<string,number>([
  ['gemma-3-12b-it',17001],
  ['qwen3-4b',17002],
  ['deepseek-r1-distill-qwen-7b',17003],
  ['ministral-3-8b',17004],
  ['gpt-oss-20b',17005],
  ['llama-3.1-8b-instruct',17006],
])
const ventana=Math.min(4096,cfg.model_catalog.context_window_tokens)
const margen=64
type Ruta='/v1/models'|'/apply-template'|'/tokenize'|'/v1/chat/completions'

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

type RedLocal=(url:string,op:{
  method:string,headers:Record<string,string>,body?:string,signal:AbortSignal,redirect:'manual'
})=>Promise<Response>

// A global HTTP proxy may treat 127.0.10.1 as a remote address. Use a
// dedicated agent only for the six literal loopback sockets. No redirects,
// DNS lookup or changes to the public crawler's network settings.
const agente=new Agent({keepAlive:true,maxSockets:2})
const directa:RedLocal=(url,op)=>new Promise((ok,ko)=>{
  const u=new URL(url)
  if(u.protocol!=='http:'||u.hostname!==host||![...puertos.values()].includes(Number(u.port))){
    ko(fallo(503,'Destino local fuera de configuración.'))
    return
  }
  const req=request({agent:agente,hostname:host,port:Number(u.port),path:u.pathname,
    method:op.method,headers:op.headers,signal:op.signal},res=>{
    const status=res.statusCode||502
    if(status!==200){
      res.destroy()
      if(status>=200&&status<300){ko(fallo(502,'Respuesta inesperada del motor.'));return}
      ok(new Response(null,{status:status>=300&&status<=599?status:502}))
      return
    }
    ok(new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>))
  })
  req.once('error',ko)
  req.end(op.body)
})

async function llamar(puerto:number,ruta:Ruta,env:Entorno,red:RedLocal,
  signal:AbortSignal,datos?:object){
  if(![...puertos.values()].includes(puerto)) throw fallo(503,'Puerto de inferencia fuera de configuración.')
  const cab:Record<string,string>={Accept:'application/json'}
  if(datos)cab['Content-Type']='application/json'
  if(env.AUX_LLM_API_KEY)cab.Authorization='Bearer '+env.AUX_LLM_API_KEY
  try{
    const resp=await red('http://'+host+':'+puerto+ruta,{
      method:datos?'POST':'GET',headers:cab,body:datos?JSON.stringify(datos):undefined,
      redirect:'manual',signal,
    })
    if(!resp.ok){
      await resp.body?.cancel().catch(()=>{})
      if((ruta==='/apply-template'||ruta==='/tokenize') && [404,405,501].includes(resp.status))return null
      if(resp.status===401||resp.status===403)throw fallo(502,'El motor rechazó la clave de servicio AUX_LLM_API_KEY.')
      if(resp.status===429||resp.status===503)throw fallo(resp.status,'El motor está ocupado o cargando el modelo.')
      if(resp.status===400||resp.status===422)throw fallo(422,'El motor rechazó la solicitud. Revisa la plantilla y el tamaño del contexto.')
      throw fallo(502,'El motor devolvió HTTP '+resp.status+' en '+ruta+'.')
    }
    return await jsonLimitado(resp)
  }catch(e){
    if(e instanceof FalloLocal)throw e
    if(signal.aborted)throw fallo(504,'Tiempo agotado en '+ruta+'.')
    throw fallo(502,e instanceof SyntaxError?'El motor devolvió un documento que no es JSON.':'No se pudo conectar con llama-server en Excalibur.')
  }
}

export function crearMotores(env:Entorno=process.env,red:RedLocal=directa){
  let ocupado=false
  async function leer(puerto:number,signal:AbortSignal){
    const obj=await llamar(puerto,'/v1/models',env,red,signal)
    if(!Array.isArray(obj?.data))throw fallo(502,'Falta data en /v1/models.')
    return [...new Set<string>(obj.data.slice(0,64)
      .map((e:{id?:string})=>e?.id)
      .filter((s:unknown)=>typeof s==='string' && s.length>0 && s.length<=512 && !/[\x00-\x1f\x7f]/.test(s)))]
  }
  // Listing all six services is reserved for the operator's CLI diagnostic.
  async function inventario(){
    return Promise.all([...puertos.values()].map(async puerto=>{
      try{
        return {puerto,nombres:await leer(puerto,AbortSignal.timeout(4000)),error:''}
      }catch(e){
        return {puerto,nombres:[] as string[],error:e instanceof FalloLocal?e.message:'Inventario no disponible.'}
      }
    }))
  }
  type Lista=Awaited<ReturnType<typeof inventario>>
  function resolver(id:string,lista:Lista):Modelo {
    const mod=catalogo.find(m=>m.id===id)
    const puerto=puertos.get(id)
    if(!mod||!puerto)throw fallo(400,'Identificador local desconocido.')
    const clave='AUX_LLM_'+id.toUpperCase().replace(/[^A-Z0-9]/g,'_')+'_ID'
    const exacto=env[clave]?.trim()
    const fila=lista.find(f=>f.puerto===puerto)
    if(!fila||fila.error)throw fallo(503,fila?.error||'Falta el motor seleccionado.')
    const ids=fila.nombres.filter(n=>exacto?n===exacto:alias(mod).includes(normal(n)))
    if(ids.length!==1)throw fallo(503,'No se pudo identificar '+id+' en su puerto. Comprueba /v1/models y '+clave+'.')
    return {id,puerto,nombre:ids[0]}
  }

  // Measure the rendered chat, including model-specific control tokens. Older
  // llama.cpp builds without these endpoints use a conservative byte budget.
  async function preparar(d:Consulta,m:Modelo,signal:AbortSignal){
    const salida=Math.min(2048,Math.max(1,Math.trunc(d.salida)))
    let contexto=d.contexto
    let exacto=true
    for(;;){
      const content=(contexto?'Material de referencia, solo datos:\n'+contexto+'\n\n':'')+d.pregunta
      const messages=[{role:'user',content}]
      let entrada=Buffer.byteLength(content)+256
      if(exacto){
        const limite=AbortSignal.any([signal,AbortSignal.timeout(8000)])
        const plantilla=await llamar(m.puerto,'/apply-template',env,red,limite,{messages})
        if(typeof plantilla?.prompt==='string' && plantilla.prompt.length){
          const r=await llamar(m.puerto,'/tokenize',env,red,limite,{
            content:plantilla.prompt,add_special:true,parse_special:true,
          })
          if(Array.isArray(r?.tokens)&&r.tokens.length)entrada=r.tokens.length
          else exacto=false
        }else exacto=false
      }
      const libres=ventana-margen-entrada
      if(libres>=Math.min(salida,256))return {messages,contexto,entrada,exacto,limite:Math.min(salida,libres)}
      // Trim whole references before reducing the answer below the useful
      // minimum. Never truncate the user's question or split a JSON object.
      let recortado=false
      if(contexto){
        try{
          const ref=JSON.parse(contexto)
          for(const key of ['candidates','recursos','reference_ipxe_recipes','ipxe']){
            if(Array.isArray(ref?.[key])&&ref[key].length>1){
              ref[key]=ref[key].slice(0,Math.ceil(ref[key].length/2))
              contexto=JSON.stringify(ref)
              recortado=true
              break
            }
          }
        }catch{ /* Preserve non-JSON context in full. */ }
      }
      if(recortado)continue
      if(libres<Math.min(salida,128))throw fallo(422,'No queda espacio para responder en 4096 tokens. Acorta la consulta o las instrucciones.')
      return {messages,contexto,entrada,exacto,limite:Math.min(salida,libres)}
    }
  }
  async function consultar(d:Consulta,signal:AbortSignal=AbortSignal.timeout(710000)){
    const puerto=puertos.get(d.modelo)
    if(!puerto)throw fallo(400,'Identificador local desconocido.')
    if(ocupado)throw fallo(429,'Excalibur está procesando otra consulta. Prueba de nuevo al terminar.')
    ocupado=true
    try{
      const nombres=await leer(puerto,AbortSignal.any([signal,AbortSignal.timeout(4000)]))
      const m=resolver(d.modelo,[{puerto,nombres,error:''}])
      const plan=await preparar(d,m,signal)
      const datos={
        model:m.nombre,messages:plan.messages,max_tokens:plan.limite,stream:false,
        ...(typeof d.temperatura==='number'?{temperature:d.temperatura}:{}),
        ...(typeof d.topP==='number'?{top_p:d.topP}:{}),
      }
      const r=await llamar(m.puerto,'/v1/chat/completions',env,red,signal,datos)
      const opc=r?.choices?.[0]
      const contenido=opc?.message?.content
      const respuesta=typeof contenido==='string'?contenido.replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/<think>[\s\S]*/i,'').trim():''
      if(!respuesta)throw fallo(502,opc?.finish_reason==='length'?'El modelo agotó la salida sin producir una respuesta final. Aumenta los tokens.':'Falta choices[0].message.content en la respuesta del motor.')
      return {respuesta,contexto:plan.contexto,limite_salida:plan.limite,ventana,estimado:!plan.exacto,
        tokens_entrada:Number(r.usage?.prompt_tokens)||plan.entrada,tokens_salida:Number(r.usage?.completion_tokens)||0,
        parcial:opc.finish_reason==='length',modelo:d.modelo}
    }finally{ocupado=false}
  }
  return {consultar,inventario,resolver}
}
export const motores=crearMotores()
