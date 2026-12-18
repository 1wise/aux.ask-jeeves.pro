// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
'use client'
import {useState} from 'react'
import {ArrowDownUp,ArrowDown,ArrowUp,CheckCircle2,ChevronLeft,ChevronRight,CircleAlert,Clock3,MoreHorizontal,Search,SlidersHorizontal,X} from 'lucide-react'
import {arqs,buscar,cat,familias,tipos,tamano,titulo,type Recurso,type Sonda} from '@/quick/lib/aux'
import {Descargar,guardar,Logo,Selector} from './Controles'

const ordenes=['Recurso','Arquitectura','Tipo','Tamaño','Estado']
const tamPag=10
export function Tabla({texto,editar,detalle,sondas,principal,arq,setArq}:{texto:string,editar:(s:string)=>void,detalle:(r:Recurso)=>void,sondas:Record<string,Sonda>,principal:boolean,arq:string,setArq:(s:string)=>void}){
  const [filtros,abrir]=useState(false)
  const [familia,fijarFamilia]=useState('all')
  const [tipo,fijarTipo]=useState('all')
  const [estado,fijarEstado]=useState('all')
  const [inicio,fijarPagina]=useState(0)
  const [col,ordenar]=useState(-1)
  const [asc,subir]=useState(true)
  const actual=(e:Recurso)=>sondas[e.id]?(sondas[e.id].estado>=200&&sondas[e.id].estado<300?'ok':'fallo'):e.audit.verified?'ver':'pend'
  const props=(e:Recurso)=>[titulo(e),e.architecture,e.artifact_type,e.size_bytes,actual(e)]
  const lista=buscar(texto,arq).filter(e=>(tipo==='all'||tipo===e.artifact_type)&&(familia==='all'||familia===e.family)&&(estado==='all'||estado===actual(e)))
  if(col>=0)lista.sort((a,b)=>{const x=props(a)[col],y=props(b)[col];return ((x<y?-1:x>y?1:0)*(asc?1:-1))})
  const pos=inicio>=lista.length?0:inicio
  const total=lista.length
  const filtrado=familia!=='all'||estado!=='all'||tipo!=='all'||arq!=='all'
  function limpiar(){editar('');fijarFamilia('all');fijarEstado('all');fijarTipo('all');setArq('all');fijarPagina(0)}
  function filtro(l:string,v:string,fn:(s:string)=>void,opts:string[][]){
    return <Selector nombre={l} valor={v} cambiar={s=>{fn(s);fijarPagina(0)}} opciones={opts}/>
  }
  function exportar(){guardar('aux-catalogo.json',JSON.stringify({version:cat.version,updated_at:cat.updated_at,entries:lista,comprobaciones:lista.map(r=>sondas[r.id]).filter(Boolean)},null,2))}
  return <section className={'tabla '+(principal?'inicial':'')}>
    <div className="barra">
      <h2>{principal?'Catálogo de recursos':'Recursos'} <span className="suma">{total}</span></h2>
      <div className="acciones">
        <label className="buscador"><Search/><input type="search" aria-label="Buscar en el catálogo" value={texto} onChange={e=>{editar(e.target.value);fijarPagina(0)}} placeholder="Buscar en el catálogo…"/></label>
        <button className={'sutil '+(filtrado||filtros?'seleccion':'')} onClick={()=>abrir(!filtros)} aria-expanded={filtros}><SlidersHorizontal/>{filtrado?'Filtrado':'Filtros'}</button>
        <Descargar accion={exportar}/>
      </div>
    </div>
    {filtros&&<div className="filtros">
      {filtro('Familia',familia,fijarFamilia,[['all','Todas las familias'],...familias.map(f=>[f,f])])}
      {filtro('Arquitectura del catálogo',arq,setArq,[['all','Todas las arquitecturas'],...arqs.map(a=>[a,a])])}
      {filtro('Tipo',tipo,fijarTipo,[['all','Todos los tipos'],...tipos.map(a=>[a,a.toUpperCase()])])}
      {filtro('Estado',estado,fijarEstado,[['all','Todos los estados'],['ver','Verificado'],['pend','Pendiente'],['ok','Accesible ahora'],['fallo','Revisar ahora']])}
      <button className="plano" onClick={limpiar}><X/>Limpiar</button>
    </div>}
    <div className="borde">
      <table>
        <thead><tr>{ordenes.map((h,i)=><th key={h} aria-sort={col===i?(asc?'ascending':'descending'):'none'}><button onClick={()=>{subir(col===i?!asc:true);ordenar(i);fijarPagina(0)}}>{h}{col===i?(asc?<ArrowUp/>:<ArrowDown/>):i===0?<ArrowDownUp/>:null}</button></th>)}<th aria-label="Detalles"/></tr></thead>
        <tbody>{lista.slice(pos,pos+tamPag).map(e=>{
          const s=sondas[e.id],ok=actual(e),bien=ok==='ver'||ok==='ok'
          return <tr key={e.id} onClick={()=>detalle(e)}>
            <td><div className="nombre"><Logo r={e}/><div><button className="titulo-fila" title={titulo(e)}>{titulo(e)}</button><div className="metadato">{new URL(e.original_url).hostname}</div><div className="movil meta-movil">{e.architecture} · {e.artifact_type.toUpperCase()} · {tamano(e.size_bytes)}</div></div></div></td>
            <td className="mono">{e.architecture}</td>
            <td><span className="tipo">{e.artifact_type.toUpperCase()}</span></td>
            <td className="medida">{tamano(e.size_bytes)}</td>
            <td><span className={'estado '+ok} title={s?s.nota+' · '+s.hora:e.audit.verified?'Verificado en la auditoría del '+e.audit.checked_at.slice(0,10):'Pendiente en el catálogo de origen'}>{bien?<CheckCircle2/>:ok==='pend'?<Clock3/>:<CircleAlert/>}{s?s.estado?'HTTP '+s.estado:'Revisar':bien?'Verificado':'Pendiente'}</span></td>
            <td><button aria-label={'Detalles de '+titulo(e)} className="icono" onClick={ev=>{ev.stopPropagation();detalle(e)}}><MoreHorizontal/></button></td>
          </tr>})}</tbody>
      </table>
      {!total&&<div className="vacio"><Search/><h3>Sin coincidencias</h3><p>Prueba otro nombre o cambia los filtros.</p><button className="sutil" onClick={limpiar}>Restablecer catálogo</button></div>}
      {total>0&&<div className="pie-tabla"><span>{pos+1}–{Math.min(pos+tamPag,total)} de {total} recursos</span><div className="acciones"><button className="icono" aria-label="Página anterior" disabled={!pos} onClick={()=>fijarPagina(pos-tamPag)}><ChevronLeft/></button>{Math.floor(pos/tamPag)+1} / {Math.ceil(total/tamPag)}<button aria-label="Página siguiente" className="icono" disabled={pos+tamPag>=total} onClick={()=>fijarPagina(pos+tamPag)}><ChevronRight/></button></div></div>}
    </div>
    <p className="nota">«Verificado» corresponde al catálogo del 12 de diciembre de 2026. Los códigos HTTP reflejan el rastreo de esta sesión.</p>
  </section>
}
