// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
'use client'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Check,ChevronDown,Copy,Disc3,Download,ExternalLink,FileArchive,HardDrive,LoaderCircle,X} from 'lucide-react'
import {type Recurso, type Sonda, titulo, tamano} from '@/quick/lib/aux'
export function guardar(nombre:string,contenido:string,tipo='application/json'){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([contenido],{type:tipo}))
  a.download=nombre
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
export function Selector({nombre,valor,cambiar,opciones,icono,extra=''}:{nombre:string,valor:string,cambiar:(s:string)=>void,opciones:string[][],icono?:ReactNode,extra?:string}){
  return <label className={'select '+extra}>{icono}<span>{opciones.find(a=>a[0]===valor)?.[1]||valor}</span><ChevronDown size={15}/><select aria-label={nombre} value={valor} onChange={e=>cambiar(e.target.value)}>{opciones.map(([v,n])=><option value={v} key={v}>{n}</option>)}</select></label>
}
export function Copiar({texto,nombre='Copiar'}:{texto:string,nombre?:string}){
  const [estado,set]=useState('')
  return <button type="button" className="sutil" onClick={async()=>{
    try{await navigator.clipboard.writeText(texto);set('Copiado')}
    catch{set('Selecciona el texto para copiarlo')}
    setTimeout(()=>set(''),2200)
  }}>{estado==='Copiado'?<Check/>:<Copy/>}{estado||nombre}</button>
}
export function Dialogo({nombre,cerrar,children}:{nombre:string,cerrar:()=>void,children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const modal=ref.current!
    modal.showModal()
    return ()=>modal.close()
  },[])
  return <dialog ref={ref} aria-labelledby="titDialogo" onCancel={cerrar} onClick={e=>{if(e.target===ref.current)cerrar()}}>
    <div className="dialog-inner">
      <div className="dialog-head"><h2 id="titDialogo">{nombre}</h2><button aria-label="Cerrar" className="icono" onClick={cerrar}><X/></button></div>
      {children}
    </div>
  </dialog>
}
const iconos='almalinux alpinelinux android archlinux centos debian elementary fedora freebsd gentoo gnome kalilinux linux linuxmint manjaro mxlinux netbsd nixos openbsd openmediavault opensuse openwrt popos proxmox raspberrypi redhat rockylinux tails ubuntu voidlinux zorin'.split(' ')
export function Logo({r}:{r:Recurso}){
  const alias:Record<string,string>={arch:'archlinux',alpine:'alpinelinux',kali:'kalilinux',rocky:'rockylinux',mint:'linuxmint',rhel:'redhat',void:'voidlinux'}
  const nombre=alias[r.family]||r.family
  return <span className={'os '+nombre}>{iconos.includes(nombre)?<img width="29" height="29" src={'/os/'+nombre+'.svg'} alt=""/>:r.artifact_type==='iso'?<Disc3/>:r.artifact_type==='archive'?<FileArchive/>:<HardDrive/>}</span>
}
export function Detalle({r,s,ejecutar,ocupado,consultar}:{r:Recurso,s?:Sonda,ejecutar:()=>void,ocupado:boolean,consultar:()=>void}){
  return <div className="detalle">
    <div className="nombre"><Logo r={r}/><div><b>{titulo(r)}</b><div className="metadato">{r.id}</div></div></div>
    <dl>
      <dt>Arquitectura</dt><dd>{r.architecture}</dd>
      <dt>Formato</dt><dd>{r.artifact_type.toUpperCase()} · {tamano(r.size_bytes)}</dd>
      <dt>Catálogo</dt><dd>{r.audit.verified?'Verificado el '+r.audit.checked_at.slice(0,10):'Pendiente de verificar'}</dd>
      <dt>Arranque</dt><dd>{r.audit.boot_test==='not-tested'?'Sin probar':r.audit.boot_test}</dd>
      <dt>Origen</dt><dd><a href={r.original_url} target="_blank" rel="noreferrer">{r.original_url} <ExternalLink size={14}/></a></dd>
      {r.sha256&&<><dt>SHA-256</dt><dd className="mono">{r.sha256}</dd></>}
    </dl>
    {s&&<Informe s={s}/>}
    <div className="acciones"><button className="principal pequeno" disabled={ocupado} onClick={ejecutar}>{ocupado?<LoaderCircle className="gira"/>:null}Comprobar enlace</button><button className="sutil" disabled={ocupado} onClick={consultar}>Consultar a Jeeves</button><Copiar texto={r.original_url} nombre="Copiar URL"/></div>
  </div>
}
export function Informe({s}:{s:Sonda}){
  return <div className="informe">
    <strong>{s.estado?'HTTP '+s.estado:'Sin respuesta'} · {s.ms} ms</strong>
    <p>{s.nota}{s.tam>0?' · '+tamano(s.tam):''}</p>
    {s.suma&&<p>{s.suma}</p>}
    {s.variantes.length>0&&<details><summary>{s.variantes.length} variantes encontradas, pendientes de revisión</summary>{s.variantes.map(u=><div key={u} className="mono linea-url">{u}</div>)}</details>}
  </div>
}
export function Descargar({accion,txt='Exportar'}:{accion:()=>void,txt?:string}){return <button className="sutil" onClick={accion}><Download/>{txt}</button>}
