// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
'use client'
import {useRef,useState,useEffect, type FormEvent} from 'react'
import {Check,ChevronDown,CodeXml,Cpu,Database,Globe2,History,Layers3,LoaderCircle,Monitor,PlugZap,Radar,ScanSearch,Search,Server,Settings,Settings2,Square,SquareTerminal,Terminal,Trash2,X,Zap} from 'lucide-react'
import {arqs,buscar,cat,curl,familias,fuentes,modelos,recetas,registros,repo,titulo,type Consulta,type Modo,type Recurso,type Sonda} from '@/quick/lib/aux'
import {Copiar,Descargar,Detalle,Dialogo,guardar,Informe,Selector} from '@/quick/components/Controles'
import {Conexion,vacio,type Acceso} from '@/quick/components/Conexion'
import {Tabla} from '@/quick/components/Tabla'
import Relieve from '@/quick/components/Relieve'

const menu=[['Consola',Radar],['Catálogo',Database],['Fuentes',Globe2],['Historial',History]] as const
const modos=[['crawler-url','Rastreo URL',ScanSearch],['recommend','Consulta IA',Cpu],['ipxe-cookmaster','iPXE Cookmaster',SquareTerminal]] as const
const ejemplos=['Debian i386','Compara Debian y Alpine para un equipo con poca memoria','Prepara el arranque por red de Fedora 45']
const ayudas=['Distribución o URL del catálogo…','Pregunta a Jeeves sobre el catálogo…','Sistema para arrancar por red…']
type Registro={hora:string,titulo:string,estado:string,consulta:string,modo:Modo}
type Resultado={titulo:string,items?:Sonda[],respuesta?:string,nota?:string,ids?:string[],uso?:string}
const formato=(n:number)=>String(n).padStart(2,'0')
const hora=()=>{const t=new Date();return [t.getHours(),t.getMinutes(),t.getSeconds()].map(formato).join(':')}
function curlUrl(q:string,arq:string){
  const urls=(buscar(q,arq).slice(0,5)).map(r=>r.original_url).filter(u=>u.startsWith('https://'))
  return urls.map(u=>"curl -sS --head --max-time 14 '"+u.replaceAll("'","'\\''")+"'").join('\n')
}
export default function Inicio(){
  const [pagina,ir]=useState(0)
  const [modo,elegir]=useState<Modo>('crawler-url')
  const [query,escribir]=useState('')
  const [texto,filtrar]=useState('')
  const [arq,setArq]=useState('all')
  const [nivel,prof]=useState('1')
  const [modelo,setModelo]=useState('qwen3-4b')
  const [tokens,limite]=useState('768')
  const [codigo,verCodigo]=useState(false)
  const [ajustes,verAjustes]=useState(false)
  const [conexion,conectar]=useState(false)
  const [acceso,setAcceso]=useState<Acceso>(vacio)
  const [estado,estadoLab]=useState('')
  const [testError,errorLab]=useState('')
  const [detalle,ver]=useState<Recurso>()
  const [sondas,poner]=useState<Record<string,Sonda>>({})
  const [error,aviso]=useState('')
  const [resultado,mostrar]=useState<Resultado>()
  const [ocupado,esperar]=useState('')
  const [historial,anotar]=useState<Registro[]>([])
  const [filtroSrc,fuente]=useState('')
  const req=useRef<AbortController|null>(null)
  const campo=useRef<HTMLInputElement>(null)
  const idx=modos.findIndex(m=>m[0]===modo)
  const local=modelos.find(m=>m.id===modelo)!
  const rastreo=idx===0
  const datos:Consulta={mode:modo,model_id:modelo,query:query.trim(),profile:'local',architecture:arq,max_output_tokens:Number(tokens)}
  const ejemplo={...datos,query:query.trim()||ejemplos[idx]}
  const cmd=codigo?(rastreo?curlUrl(ejemplo.query,arq):curl(ejemplo)):''
  const srcs=fuentes.filter(f=>(f.id+' '+f.url+' '+f.format).toLowerCase().includes(filtroSrc.trim().toLowerCase()))
  const visibles=recetas.filter(r=>(arq==='all'||arq===r.architecture))
  useEffect(()=>{try{anotar(JSON.parse(sessionStorage.getItem('aux.jeev.hist')||'[]'))}catch{}},[])
  function registrar(item?:Registro){
    const lista=item?[item,...historial].slice(0,50):[]
    anotar(lista)
    try{sessionStorage.setItem('aux.jeev.hist',JSON.stringify(lista))}catch{}
  }
  function cambiarPagina(n:number){ir(n);aviso('');mostrar(undefined);window.scrollTo({top:0,behavior:'instant'})}
  function cambiarModo(m:Modo){
    elegir(m);aviso('');mostrar(undefined)
    requestAnimationFrame(()=>campo.current?.focus())
  }
  function cambiarModelo(m:string){
    setModelo(m);estadoLab('');errorLab('')
  }
  function preparar(r:Recurso){
    ver(undefined);cambiarPagina(0);cambiarModo('recommend');setArq(r.architecture)
    escribir('¿Para qué sirve '+titulo(r)+' y qué conviene comprobar antes de usarlo?')
  }
  function cancelar(){
    req.current?.abort()
    req.current=null;esperar('')
    aviso('Consulta cancelada en el navegador. El servidor puede seguir procesándola.')
  }
  async function enviar(ruta:string,body:unknown,label:string,auth?:Acceso,prueba=false){
    if(req.current)return
    const ctl=new AbortController()
    req.current=ctl;esperar(label);aviso('')
    if(prueba){errorLab('');estadoLab('')}else mostrar(undefined)
    const cab:Record<string,string>={'Content-Type':'application/json'}
    if(auth?.usr&&auth.clave)cab.Authorization='Basic '+btoa(String.fromCharCode(...new TextEncoder().encode(auth.usr+':'+auth.clave)))
    const temporizador=setTimeout(()=>ctl.abort(),auth?(prueba?100000:735000):22000)
    const info={hora:hora(),titulo:label,consulta:query.trim(),modo}
    try{
      const resp=await fetch(ruta,{method:'POST',body:JSON.stringify(body),headers:cab,signal:ctl.signal,cache:'no-store'})
      const data=await resp.json().catch(()=>null) as {error?:string,ms:number,items:Sonda[],answer:string,ids:string[],tokens_entrada:number,tokens_salida:number,parcial:boolean}|null
      if(!data||!resp.ok)throw Error('HTTP '+resp.status+' · '+(data?.error||'El sitio no recibió una respuesta JSON válida. Comprueba la sesión y la conexión.'))
      if(auth){
        const estado=local.short_name+' respondió en '+(data.ms/1000).toFixed(1)+' s'
        estadoLab(estado);errorLab('')
        if(!prueba)mostrar({titulo:local.short_name,respuesta:data.answer,ids:data.ids,uso:[estado,data.tokens_entrada+' tokens de entrada',data.tokens_salida+' de salida',data.parcial?'Respuesta parcial':''].filter(Boolean).join(' · ')})
        registrar({...info,consulta:prueba?'':info.consulta,estado:'Respondió'})
      }else{
        const items:Sonda[]=data.items
        poner(prev=>({...prev,...Object.fromEntries(items.map(s=>[s.id,s]))}))
        const acc=items.filter(s=>s.estado>=200&&s.estado<300).length
        const resumen=acc+' de '+items.length+' accesibles'
        mostrar({titulo:'Rastreo · '+resumen,items})
        registrar({...info,estado:resumen,consulta:items.length===1?items[0].id:info.consulta})
      }
    }catch(e){
      if(req.current!==ctl)return
      const msg=ctl.signal.aborted?'Tiempo de espera agotado.':(e as Error).message.startsWith('HTTP')?(e as Error).message:'No se ha podido conectar con el servidor del sitio.'
      if(auth){estadoLab('');errorLab(msg)}
      if(!prueba)aviso(msg)
      registrar({...info,consulta:prueba?'':info.consulta,estado:'Error'})
    }finally{clearTimeout(temporizador);if(req.current===ctl){esperar('');req.current=null}}
  }
  function comprobar(ids:string[]){
    void enviar('/api/quick/crawler/catalog-sweep',{entryIds:ids,level:Number(nivel)},'Rastreo C:'+nivel)
  }
  function probar(a:Acceso){
    void enviar('/api/quick/ai/ask',{...datos,test:true,query:''},'Prueba · '+local.short_name,a,true)
  }
  function ejecutar(e?:FormEvent){
    e?.preventDefault()
    if(ocupado)return
    aviso('');mostrar(undefined)
    if(datos.query.length<2){aviso('Escribe al menos dos caracteres. Por ejemplo, «'+ejemplos[idx]+'».');campo.current?.focus();return}
    if(rastreo){
      const lista=buscar(datos.query,arq)
      filtrar(datos.query)
      if(!lista.length){aviso('Sin coincidencias para esta arquitectura. El rastreador admite nombres y URL exactas del catálogo. Las 46 fuentes se consultan en Fuentes.');return}
      comprobar(lista.slice(0,5).map(r=>r.id))
    }else void enviar('/api/quick/ai/ask',datos,local.short_name+' · '+modos[idx][1],acceso)
  }
  function seleccionarFuente(id:string){
    void enviar('/api/quick/crawler/catalog-sweep',{sourceId:id,level:2},'Fuente · '+id)
    window.scrollTo({top:0,behavior:'smooth'})
  }
  const feedback=<>
    {error&&<div role="alert" className="alerta franja"><span>{error}</span>{testError&&error===testError&&<button className="sutil" onClick={()=>conectar(true)}>Conexión</button>}<button aria-label="Cerrar aviso" className="icono" onClick={()=>aviso('')}><X/></button></div>}
    {resultado&&<section className="resultado borde" aria-live="polite">
      <div className="barra"><h3>{resultado.titulo}</h3><div className="acciones">{resultado.respuesta&&<Copiar texto={resultado.respuesta}/>}<Descargar accion={()=>guardar('aux-resultado.json',JSON.stringify(resultado,null,2))}/><button className="icono" aria-label="Cerrar resultado" onClick={()=>mostrar(undefined)}><X/></button></div></div>
      {resultado.respuesta&&<><p className="respuesta">{resultado.respuesta}</p><p className="nota">{resultado.uso}</p>
        {!!resultado.ids?.length&&<details><summary>Referencias enviadas a Jeeves ({resultado.ids.length})</summary>{resultado.ids.map(id=><button key={id} className="enlace" onClick={()=>ver(registros.get(id))}>{titulo(registros.get(id)!)}</button>)}</details>}</>}
      {resultado.items?.map(s=><div key={s.id} className="renglon">{registros.has(s.id)?<button className="enlace" onClick={()=>ver(registros.get(s.id))}>{titulo(registros.get(s.id)!)}</button>:<strong>{s.id}</strong>}<Informe s={s}/></div>)}
      {resultado.items&&pagina===0&&<div className="acciones"><button className="sutil" onClick={()=>{cambiarModo('recommend');escribir(query||resultado.items?.[0].id||'')}}><Cpu/>Consultar a Jeeves</button><span className="nota">Se comprueban hasta cinco coincidencias por lote.</span></div>}
    </section>}
  </>
  return <>
    <link rel="stylesheet" href="/quick.css"/>
    <header>
      <div className="contenedor cabecera">
        <button className="marca" aria-label="Ask-Jeeves Crawler, inicio" onClick={()=>cambiarPagina(0)}><img width="36" height="36" src="/favicon.svg" alt=""/><strong>Ask-Jeeves</strong><span>v2</span></button>
        <nav>{menu.map(([n,I],i)=><button key={n} aria-current={i===pagina?'page':undefined} onClick={()=>cambiarPagina(i)}><I/>{n}</button>)}</nav>
        <div className="acceso"><a href="/" className="volver">Barrido completo</a>
          <button className="servidor" onClick={()=>conectar(true)} title={estado||'Conexión del laboratorio'}><Server/><span>Excalibur</span>{estado?<Check size={16} className="bien"/>:<ChevronDown size={15}/>}</button>
          <span className="divisor"/>
          <button className="icono" aria-label="Ajustes de conexión" onClick={()=>conectar(true)}><Settings/></button>
        </div>
      </div>
    </header>
    <main className="contenedor">
      <section className="hero">
        <Relieve/>
        <div className="hero-texto">
          <h1>{['Ask-Jeeves Crawler','Catálogo','Fuentes','Historial'][pagina]}<span className="cursor">_</span></h1>
          <p>{['Localiza imágenes, verifica enlaces y prepara arranques iPXE.','Explora los recursos de arranque y recuperación del catálogo.','Consulta los índices oficiales y descubre variantes.','Consultas y comprobaciones de esta pestaña.'][pagina]}</p>
          <div className="cifras">
            <span><Database/>{cat.entries.length} recursos</span><i/><span><Layers3/>{familias.length} familias</span><i/><span><Globe2/>{fuentes.length} fuentes</span>
          </div>
        </div>
      </section>
      {pagina===0&&<>
        <section className="consola borde">
          <div className="fila-modos">
            <div className="modos" role="group" aria-label="Modo de consulta">
              {modos.map(([m,n,I])=><button disabled={!!ocupado} key={m} aria-pressed={m===modo} onClick={()=>cambiarModo(m)}><I/><span>{n}</span></button>)}
            </div>
            <button className={'plano curl '+(codigo?'activo':'')} aria-expanded={codigo} onClick={()=>verCodigo(!codigo)}><CodeXml/>{codigo?'Ocultar cURL':'Ver cURL'}</button>
          </div>
          <form className="consulta" onSubmit={ejecutar}>
            <div className="entrada"><Terminal className="prompt"/><input ref={campo} value={query} onChange={e=>escribir(e.target.value)} aria-label="Consulta" maxLength={1200} placeholder={ayudas[idx]} autoComplete="off" disabled={!!ocupado}/>
              {query&&!ocupado&&<button className="icono borrar" type="button" aria-label="Borrar consulta" onClick={()=>{escribir('');filtrar('');mostrar(undefined);aviso('');campo.current?.focus()}}><X/></button>}
              {ocupado?<button className="principal" type="button" onClick={cancelar}><Square/>Detener</button>:<button className="principal" type="submit">{rastreo?<Radar/>:<Zap/>}{rastreo?'Rastrear':idx===1?'Consultar':'Preparar'}</button>}
            </div>
          </form>
          <div className="opciones">
            <Selector icono={<Cpu/>} nombre="Modelo local" valor={modelo} cambiar={cambiarModelo} opciones={modelos.map(m=>[m.id,m.short_name])}/>
            <i/>
            <Selector icono={<Monitor/>} nombre="Arquitectura" valor={arq} cambiar={setArq} opciones={[['all','Todas las arquitecturas'],...arqs.map(a=>[a,a])]}/>
            <i/>
            <button className={'plano '+(ajustes?'activo':'')} aria-expanded={ajustes} onClick={()=>verAjustes(!ajustes)}><Settings2/>Parámetros</button>
            <div className="tecla"><kbd>Enter</kbd> para ejecutar</div>
          </div>
          {ajustes&&<div className="panel">
            <div className="filtros"><Selector nombre="Profundidad" valor={nivel} cambiar={prof} opciones={[['1','C:1 · Enlace'],['2','C:2 · Variantes'],['3','C:3 · Manifiesto SHA-256']]}/>
            <Selector nombre="Límite de salida" valor={tokens} cambiar={limite} opciones={['256','512','768','1024','1536','2048'].map(v=>[v,v+' tokens de salida'])}/>
            <button className="sutil" onClick={()=>conectar(true)}><PlugZap/>Probar conexión</button></div>
            <p className="nota">Rastreo URL comprueba hasta cinco enlaces HTTPS sin descargar las imágenes. C:2 lee el índice y C:3 contrasta la suma publicada con el catálogo. Consulta IA e iPXE usan el modelo local elegido.</p>
          </div>}
          {codigo&&<div className="panel"><div className="barra"><h3>{!query.trim()?'Ejemplo · ':''}{rastreo?'Cabeceras HTTP':'Jeeves · POST'}</h3>{cmd&&<Copiar texto={cmd}/>}</div>
            {cmd?<pre>{cmd}</pre>:<p>Sin URL HTTPS para esta selección. Cambia la consulta o la arquitectura.</p>}
            <p className="nota">{rastreo?'Comprobación básica de las URL de origen. El sitio también gestiona las variantes y los manifiestos según el nivel elegido.':'La consulta se ejecuta desde el formulario. Para repetirla en terminal, define JEEVES_USER. cURL pedirá la contraseña sin incluirla en el comando.'}</p></div>}
        </section>
        {ocupado&&!conexion&&<div className="pendiente" role="status"><LoaderCircle className="gira"/>{ocupado} en curso…</div>}
      </>}
      {pagina!==0&&ocupado&&!conexion&&<div className="pendiente" role="status"><LoaderCircle className="gira"/>{ocupado} en curso…<button className="sutil" onClick={cancelar}>Detener</button></div>}
      {feedback}
      {pagina===0&&modo==='ipxe-cookmaster'&&<section className="bloque"><h2>Recetas iPXE del catálogo</h2><p className="nota">Recetas de referencia. El arranque BIOS y UEFI sigue pendiente de prueba.</p>
        {!visibles.length&&<p>No hay recetas preparadas para esta arquitectura.</p>}
        {visibles.map(r=>{const txt=r.commands.startsWith('#!ipxe')?r.commands:'#!ipxe\n'+r.commands
          return <details key={r.id} className="receta borde"><summary>{r.title} · {r.architecture}</summary><pre>{txt}</pre><div className="acciones"><Copiar texto={txt}/><Descargar accion={()=>guardar(r.id+'.ipxe',txt,'text/plain')} txt="Descargar .ipxe"/></div></details>})}</section>}
      {pagina<=1&&<Tabla texto={texto} editar={filtrar} detalle={ver} principal={pagina===0} sondas={sondas} arq={arq} setArq={setArq}/>}
      {pagina===2&&<section className="bloque">
        <div className="barra"><h2>Índices de distribución <span className="suma">{srcs.length}</span></h2><div className="acciones"><label className="buscador"><Search/><input type="search" value={filtroSrc} onChange={e=>fuente(e.target.value)} placeholder="Buscar fuentes…" aria-label="Buscar fuentes"/></label><Descargar accion={()=>guardar('aux-fuentes.json',JSON.stringify(srcs,null,2))}/></div></div>
        {!srcs.length&&<p>No hay fuentes con ese nombre.</p>}
        <div className="borde">{srcs.map(f=><div className="fuente" key={f.id}><Globe2/><div><strong>{f.id}</strong><div className="metadato">{new URL(f.url).hostname}</div></div><span className="mono">{f.format}</span><button className="sutil" disabled={!!ocupado} onClick={()=>seleccionarFuente(f.id)}><Radar/>Rastrear</button></div>)}</div>
      </section>}
      {pagina===3&&<section className="bloque"><div className="barra"><h2>Sesión actual</h2>{historial.length>0&&<div className="acciones"><Descargar accion={()=>guardar('aux-sesion.json',JSON.stringify(historial,null,2))}/><button className="sutil" onClick={()=>registrar()}><Trash2/>Vaciar</button></div>}</div>
        <div className="borde">{!historial.length&&<div className="vacio"><History/><h3>Aún no hay actividad</h3><p>Aquí aparecerán las últimas 50 operaciones de esta pestaña.</p><button className="sutil" onClick={()=>cambiarPagina(0)}>Abrir consola</button></div>}
        {historial.map((r,i)=><div key={i} className="fuente"><span className="mono">{r.hora}</span><div><strong>{r.titulo}</strong><div className="metadato">{r.consulta}</div></div><span>{r.estado}</span>{r.consulta&&<button className="sutil" onClick={()=>{cambiarPagina(0);cambiarModo(r.modo);escribir(r.consulta)}}>Recuperar</button>}</div>)}</div>
      </section>}
      <footer><a href="/">Barrido completo</a><span>Ask-Jeeves Crawler v2.0.0 · Proyecto 01</span><a href="https://aux.1-s.es" rel="noreferrer" target="_blank">AUX Assist Suite ↗</a><a href={repo} target="_blank" rel="noreferrer">GitHub</a><a href="https://www.alawise.es/1-s" target="_blank" rel="noreferrer">1wise</a></footer>
    </main>
    {conexion&&<Dialogo nombre="Conexión con Excalibur" cerrar={()=>conectar(false)}><Conexion modelo={modelo} setModelo={cambiarModelo} acceso={acceso} setAcceso={a=>{setAcceso(a);estadoLab('');errorLab('')}} probar={probar} ocupado={!!ocupado} estado={estado} error={testError}/></Dialogo>}
    {detalle&&<Dialogo nombre="Ficha del recurso" cerrar={()=>ver(undefined)}><Detalle r={detalle} s={sondas[detalle.id]} ocupado={!!ocupado} ejecutar={()=>comprobar([detalle.id])} consultar={()=>preparar(detalle)}/>{error&&<div className="alerta">{error}</div>}</Dialogo>}
  </>
}
