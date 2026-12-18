// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import cat from '../../src/data/catalog.json' with {type:'json'}
import fuentes from './sources.json' with {type:'json'}
import modelos from './models.json' with {type:'json'}

export {cat, fuentes, modelos}
export type Recurso = (typeof cat.entries)[number]
export type Modo = 'crawler-url'|'recommend'|'ipxe-cookmaster'
export type Consulta = {query:string, mode:Modo, model_id:string, architecture:string, max_output_tokens:number, profile:'local', test?:boolean}
export type Sonda = {id:string, estado:number, ms:number, hora:string, nota:string, variantes:string[], suma:string, tam:number}
export const pasarela='https://ask-jeeves.pro/api/jeeves/consultar'
export const repo='https://github.com/1wise/aux.ask-jeeves.pro'
export const arqs=[...new Set(cat.entries.map(e=>e.architecture))].sort()
export const familias=[...new Set(cat.entries.map(e=>e.family))].sort()
export const tipos=[...new Set(cat.entries.map(e=>e.artifact_type))].sort()
export const recetas=cat.recipes.filter(r=>r.method==='ipxe' && r.menu_ready)
export const registros=new Map(cat.entries.map(e=>[e.id,e]))

// Show different families first. Keep the upstream labels and IDs available in the detail view.
const portada:Record<string,string>={
  'debian-live-x86_64-debian-live-13':'Debian 13.8.0 GNOME Live',
  'fedora-current-fedora-workstation-live-45-1-4-53':'Fedora 45 Workstation',
  'alpine-alpine-standard-3-25-0-x86-64-iso':'Alpine Linux 3.25.0 Standard',
  'ubuntu-ubuntu-26-04-desktop-amd64-iso':'Ubuntu 26.04 Desktop',
  'arch-live-x86_64-archlinux-2026':'Arch Linux 2026.11.01',
  'debian-install-i386-debian-12':'Debian 12.15.0 Netinstall',
  'alpine-netboot-i386-alpine-netboot-3':'Alpine Linux 3.25.0 Netboot',
  'aux-fedora-netboot-x86_64':'Fedora 45 Netboot',
  'clonezilla-live-x86_64-clonezilla-live-3':'Clonezilla Live',
  'aux-debian-netboot-amd64':'Debian 13.8 Netboot'
}
export const titulo=(r:Recurso)=>portada[r.id]||r.name
export const todos=[...new Set([...Object.keys(portada).filter(id=>registros.has(id)).map(id=>registros.get(id)!),...cat.entries])]
const normal=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
const vocab=new Map(todos.map(e=>[e.id,normal([e.id,titulo(e),e.family,e.kind,e.download_class,e.architecture,e.release,e.artifact_type,e.original_url,e.has_recipe?'ipxe receta':''].join(' '))]))
const comunes=new Set('para una con sobre como que del por las los sin busca buscar entre dame quiero necesito cual mas solo es un la de en el y a mi the and for is on url'.split(' '))
const alias:Record<string,string>={rescate:'rescue',arranque:'netboot',ligera:'light',ligero:'light',instalacion:'install',imagenes:'iso',isos:'iso',comparar:'',compara:'',recomienda:'',recomiendas:''}
export function buscar(q:string,arq='all',flex=false){
  const base=arq==='all'?todos:todos.filter(r=>r.architecture===arq)
  if(!q.trim())return base
  if(/^https?:\/\//i.test(q.trim()))return base.filter(r=>r.original_url===q.trim())
  const lex=[...new Set(normal(q).match(/[a-z0-9_]+(?:[.][a-z0-9_]+)*/g)||[])]
    .map(x=>alias[x]??x).filter(x=>x&&!comunes.has(x)).slice(0,24)
  if(!lex.length)return []
  const significativos=lex.filter(x=>base.some(r=>vocab.get(r.id)!.includes(x)))
  const palabras=flex?significativos:lex
  if(!palabras.length)return []
  return base.map(r=>{
    let puntos=0,aciertos=0
    for(const token of palabras){
      if(!vocab.get(r.id)!.includes(token))continue
      puntos+=r.architecture===token?10:r.family===token?9:normal(titulo(r)).includes(token)?6:2
      aciertos++
    }
    return {r,puntos,aciertos}
  }).filter(x=>flex?x.aciertos>0:x.aciertos===palabras.length)
    .sort((a,b)=>b.aciertos-a.aciertos||b.puntos-a.puntos).map(x=>x.r)
}

export function referencias(c:Consulta){
  if(c.test)return []
  const elegidos:Recurso[]=[]
  const prev=new Map<string,number>()
  const lista=buscar(c.query,c.architecture,true)
  // Bound the evidence by bytes to leave room for templates, tokenizer variance and the answer.
  for(const r of lista){
    const n=prev.get(r.family)||0
    if(n>=3&&lista.some(z=>!prev.has(z.family)))continue
    if(r.original_url.length>420)continue
    elegidos.push(r);prev.set(r.family,n+1)
    if(elegidos.length>=8)break
  }
  return elegidos
}
export function peticion(c:Consulta){
  const prueba=c.test
  const tarea=c.mode==='ipxe-cookmaster'?'Orienta sobre las recetas iPXE incluidas. Cita solo sus identificadores. El arranque está pendiente de prueba.':
    c.mode==='recommend'?'Compara las opciones del catálogo y explica qué elegir.':'Localiza los recursos pertinentes. Explica si es necesario revisar alguna URL.'
  const pregunta=prueba?'Responde únicamente con AUX_OK.':
    [tarea,'Responde brevemente en castellano. Solo utiliza las referencias adjuntas. Si faltan datos, indícalo. No inventes rutas ni afirmes haber verificado enlaces en vivo.','Consulta: '+c.query].join('\n')
  const datos=referencias(c).map(r=>({id:r.id,nombre:titulo(r),arq:r.architecture,url:r.original_url,verificado_en_catalogo:r.audit.verified}))
  const ipxe=c.mode==='ipxe-cookmaster'?recetas.filter(r=>c.architecture==='all'||r.architecture===c.architecture).map(r=>({id:r.id,titulo:r.title,arq:r.architecture})):undefined
  let contexto=JSON.stringify({catalogo:cat.version,recursos:datos,ipxe})
  while(datos.length&&new TextEncoder().encode(contexto).length>4500){
    datos.pop()
    contexto=JSON.stringify({catalogo:cat.version,recursos:datos,ipxe})
  }
  // Disabling the persona keeps automatic RAG from adding an unrelated library.
  return {modelo:c.model_id,pregunta,contexto:prueba?'':contexto,jeeves:false,cronista:false,salida:prueba?256:c.max_output_tokens,hilo:[]}
}
const citar=(s:string)=>"'"+s.replaceAll("'","'\\''")+"'"
export function curl(c:Consulta){
  return ['curl --silent --show-error --fail-with-body --max-time 730 \\',
    '  --user "$JEEVES_USER" \\',
    "  -H 'Content-Type: application/json' -H 'X-Jeeves: 1' \\",
    '  --data-binary '+citar(JSON.stringify(peticion(c)))+' \\',
    '  '+citar(pasarela)].join('\n')
}
export function tamano(bytes:number){
  if(!bytes)return '—'
  const i=Math.min(4,Math.floor(Math.log(bytes)/Math.log(1024)))
  return (bytes/1024**i).toLocaleString('es-ES',{maximumFractionDigits:2})+' '+['B','KiB','MiB','GiB','TiB'][i]
}
