// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import {arqs,modelos,pasarela,peticion,registros,fuentes,type Consulta,type Recurso,type Sonda} from './aux.ts'
export function salida(cuerpo:unknown,status=200){
  return Response.json(cuerpo,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
}
const fallo=(error:string,status=400)=>salida({error},status)
async function acotado(r:{body:ReadableStream<Uint8Array>|null},max:number){
  const lector=r.body?.getReader()
  if(!lector)throw Error('empty')
  const dec=new TextDecoder()
  let n=0, texto=''
  try{
    for(;;){
      const {value,done}=await lector.read()
      if(done)break
      n+=value.byteLength
      if(n>max)throw Error('size')
      texto+=dec.decode(value,{stream:true})
    }
    return texto+dec.decode()
  }finally{await lector.cancel().catch(()=>{})}
}
export async function entrada(req:Request,limit=16000){
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return fallo('La petición debe ser JSON.',415)
  const origen=req.headers.get('origin')
  const sitio=req.headers.get('sec-fetch-site')
  if(sitio==='cross-site'||(origen&&sitio!=='same-origin'&&new URL(req.url).origin!==origen))
    return fallo('Origen de la consulta no permitido.',403)
  try{
    const json=JSON.parse(await acotado(req,limit))
    if(json&&typeof json==='object'&&!Array.isArray(json))return json
  }catch{}
  return fallo('Petición vacía, demasiado grande o JSON incorrecto.')
}

const causa:Record<number,string>={
  400:'Jeeves ha rechazado los datos. Revisa el modelo y el formato de la pregunta.',
  401:'El laboratorio requiere autenticación Basic. Abre Conexión y revisa el usuario y la contraseña.',
  403:'El laboratorio ha denegado el acceso. Revisa el permiso de Nginx y la cabecera X-Jeeves.',
  404:'No se encontró /api/jeeves/consultar en ask-jeeves.pro. Revisa la ruta de Nginx.',
  405:'El servidor no permite POST en la ruta de Jeeves.',
  413:'La petición es demasiado grande. Acorta la consulta.',
  422:'Jeeves no pudo generar una respuesta. Revisa la ventana y el límite de salida.',
  429:'Excalibur está ocupado. Solo admite una generación a la vez. Espera a que termine.',
  502:'La pasarela no pudo contactar con el motor de Excalibur.',
  503:'El laboratorio no está disponible en este momento.',
  504:'Se agotó la espera de la pasarela. El motor podría seguir trabajando.'
}
export async function preguntar(req:Request,entorno:{JEEVES_USER?:string,JEEVES_PASSWORD?:string}={},red:typeof fetch=fetch){
  const d=await entrada(req)
  if(d instanceof Response)return d
  if(d.profile!=='local'||!modelos.some(m=>m.id===d.model_id))return fallo('El modelo local no figura en Excalibur.')
  if(!['recommend','crawler-url','ipxe-cookmaster'].includes(d.mode)||!['all',...arqs].includes(d.architecture))return fallo('Modo o arquitectura incorrectos.')
  if(typeof d.query!=='string'||d.query.length>1200||(!d.test&&d.query.trim().length<2))return fallo('Escribe una consulta de 2 a 1.200 caracteres.')
  if(typeof d.test!=='boolean'&&d.test!==undefined)return fallo('Prueba incorrecta.')
  if(!Number.isInteger(d.max_output_tokens)||d.max_output_tokens<64||d.max_output_tokens>2048)return fallo('Salida permitida de 64 a 2.048 tokens.')
  const datos=peticion(d as Consulta)
  const cab:Record<string,string>={'Content-Type':'application/json','X-Jeeves':'1'}
  // Never reuse a Site session, cookies or inbound Authorization headers at the lab.
  const bas=req.headers.get('x-aux-lab')
  if(bas){
    if(!/^[a-zA-Z0-9+/]{4,2048}={0,2}$/.test(bas))return fallo('Credenciales de laboratorio no válidas.')
    cab.Authorization='Basic '+bas
  }else if(entorno.JEEVES_USER&&entorno.JEEVES_PASSWORD){
    cab.Authorization='Basic '+btoa(String.fromCharCode(...new TextEncoder().encode(entorno.JEEVES_USER+':'+entorno.JEEVES_PASSWORD)))
  }
  const ini=Date.now()
  const fin=AbortSignal.timeout(d.test?90000:720000)
  try{
    const resp=await red(pasarela,{method:'POST',headers:cab,body:JSON.stringify(datos),redirect:'manual',signal:typeof AbortSignal.any==='function'&&req.signal?AbortSignal.any([fin,req.signal]):fin})
    if(resp.status>=300&&resp.status<400)return fallo('Jeeves devolvió una redirección. Por seguridad, las credenciales no se reenvían.',502)
    if(!resp.ok)return fallo(causa[resp.status]||'La pasarela de Jeeves devolvió HTTP '+resp.status+'.',resp.status)
    let val
    try{val=JSON.parse(await acotado(resp,256*1024))}catch{if(fin.aborted)throw Error();return fallo('Jeeves devolvió contenido que no es JSON válido o supera el límite. Revisa el proxy.',502)}
    if(typeof val.respuesta!=='string'||!val.respuesta.trim())return fallo('Falta el campo «respuesta» en el JSON de Jeeves.',502)
    // The model may produce plain text. Only return links derived from the server catalog.
    return salida({answer:val.respuesta.trim(),model:datos.modelo,ms:Date.now()-ini,
      ids:datos.contexto?JSON.parse(datos.contexto).recursos.map((r:{id:string})=>r.id):[],
      tokens_entrada:Number(val.tokens_entrada)||0,tokens_salida:Number(val.tokens_salida)||0,
      parcial:val.parcial===true,ventana:Number(val.ventana)||0})
  }catch{
    if(fin.aborted)return fallo(causa[504],504)
    return fallo('No se ha podido abrir la conexión HTTPS con ask-jeeves.pro. Comprueba DNS, TLS y la disponibilidad del laboratorio.',502)
  }
}

// Only publisher URLs shipped in this revision are valid network targets.
const publicos=new Set<string>()
for(const r of registros.values()){
  for(const url of [r.original_url,r.checksum_source,r.source_index])if(url.startsWith('https://'))publicos.add(url)
}
for(const f of fuentes)publicos.add(f.url)
const agente='AUX-AskJeeves/8.1 (+https://aux.1-s.es)'
async function abrir(url:string,metodo:'GET'|'HEAD',signal:AbortSignal,red:typeof fetch,rango=false){
  let dest=new URL(url)
  if(!publicos.has(url)||dest.protocol!=='https:'||dest.port||dest.username||dest.password)throw Error('target')
  for(let n=0;n<=3;n++){
    const resp=await red(dest.href,{method:metodo,headers:{'User-Agent':agente,...(rango?{Range:'bytes=0-511'}:{})},redirect:'manual',signal})
    if(![301,302,303,307,308].includes(resp.status))return resp
    await resp.body?.cancel()
    const loc=resp.headers.get('location')
    if(!loc)throw Error('redirect')
    const sig=new URL(loc,dest)
    if(sig.origin!==dest.origin||sig.username||sig.password)throw Error('redirect')
    dest=sig
  }
  throw Error('redirect')
}
async function indice(url:string,signal:AbortSignal,red:typeof fetch){
  const resp=await abrir(url,'GET',signal,red)
  if(!resp.ok||Number(resp.headers.get('content-length'))>2097152||/octet-stream|iso9660|x-iso|application\/zip/.test(resp.headers.get('content-type')||'')){
    await resp.body?.cancel()
    throw Error('metadata')
  }
  return acotado(resp,2097152)
}
function variantes(texto:string,url:string,actual:string){
  const resultados=new Set<string>()
  const origen=new URL(url).origin
  // Candidate links are never followed. They are untrusted metadata for manual review.
  for(const match of texto.matchAll(/(?:href\s*=\s*["']|["'\s])([^"'\s<>]{1,480}?\.(?:iso|ipxe|img|img\.xz|tar\.gz|qcow2|efi|squashfs|zip|iso\.sha256))(?=["'\s<>]|$)/gi)){
    try{
      const u=new URL(match[1],url)
      if(u.origin===origen&&u.protocol==='https:'&&!u.username&&!u.password&&u.href!==actual)resultados.add(u.href)
      if(resultados.size>=12)break
    }catch{}
  }
  return [...resultados]
}
export async function sondear(r:Pick<Recurso,'id'|'original_url'|'checksum_source'|'source_index'|'sha256'>,nivel:number,red:typeof fetch=fetch):Promise<Sonda>{
  const ini=Date.now(),fin=AbortSignal.timeout(14000)
  const url=r.original_url
  const res:Sonda={id:r.id,estado:0,ms:0,hora:new Date().toISOString(),nota:'',variantes:[],suma:'',tam:0}
  try{
    let resp=await abrir(url,'HEAD',fin,red)
    if([405,501].includes(resp.status)){
      await resp.body?.cancel()
      resp=await abrir(url,'GET',fin,red,true)
    }
    res.estado=resp.status
    res.tam=Number(resp.headers.get('content-range')?.split('/')[1]||resp.headers.get('content-length'))||0
    await resp.body?.cancel()
    res.nota=resp.ok?'Enlace accesible':'El servidor devolvió HTTP '+resp.status
    if(nivel>=2){
      if(r.source_index&&r.source_index.startsWith('https://')&&(!/\.(iso|img|xz|zip|gz|qcow2)(\?|$)/i.test(r.source_index))){
        try{res.variantes=variantes(await indice(r.source_index,fin,red),r.source_index,url)}
        catch{res.nota+=' · Índice no disponible'}
      }else res.nota+=' · Sin índice HTTPS'
    }
    if(nivel===3){
      res.suma='Sin manifiesto HTTPS o sin SHA-256 de referencia'
      if(r.checksum_source.startsWith('https://')&&/^[a-f0-9]{64}$/i.test(r.sha256)){
        try{
          const txt=await indice(r.checksum_source,fin,red)
          const nombre=new URL(url).pathname.split('/').pop()!
          const linea=txt.split(/\r?\n/).find(l=>l.endsWith(' '+nombre)||l.endsWith('*'+nombre)||l.includes('('+nombre+')'))||''
          const sha=linea.match(/\b[a-f0-9]{64}\b/i)?.[0]
          res.suma=!sha?'Sin entrada en el manifiesto':sha.toLowerCase()===r.sha256.toLowerCase()?'SHA-256 del manifiesto coincidente':'El SHA-256 del manifiesto ha cambiado'
        }catch{res.suma='Manifiesto inaccesible'}
      }
    }
  }catch(e){
    res.nota=fin.aborted?'Tiempo de espera agotado':(e as Error).message==='target'?'Solo se consultan destinos HTTPS del catálogo':(e as Error).message==='redirect'?'Redirección fuera del origen o límite de saltos':'No se pudo conectar con la fuente'
  }
  res.ms=Date.now()-ini
  return res
}
export async function barrer(req:Request,red:typeof fetch=fetch){
  const d=await entrada(req)
  if(d instanceof Response)return d
  if(![1,2,3].includes(d.level))return fallo('Nivel de rastreo desconocido.')
  if(d.sourceId){
    const f=fuentes.find(f=>f.id===d.sourceId)
    if(!f)return fallo('Fuente desconocida.')
    return salida({items:[await sondear({id:f.id,original_url:f.url,source_index:f.url,checksum_source:'',sha256:''},2,red)]})
  }
  if(!Array.isArray(d.entryIds)||!d.entryIds.length||d.entryIds.length>5||d.entryIds.some((id:unknown)=>typeof id!=='string'||!registros.has(id)))return fallo('El lote debe tener entre uno y cinco identificadores del catálogo.')
  const ids=Array.from(new Set<string>(d.entryIds))
  const items=await Promise.all(ids.map(id=>sondear(registros.get(id)!,d.level,red)))
  return salida({items})
}
