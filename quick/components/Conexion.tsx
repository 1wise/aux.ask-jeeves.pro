// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
'use client'
import {useState} from 'react'
import {Cpu,KeyRound,LoaderCircle,PlugZap,Server,ShieldCheck} from 'lucide-react'
import {modelos,pasarela} from '@/quick/lib/aux'
import {Selector} from './Controles'

export type Acceso={usr:string,clave:string}
export const vacio:Acceso={usr:'',clave:''}
export function Conexion({modelo,setModelo,acceso,setAcceso,probar,ocupado,estado,error}:{modelo:string,setModelo:(s:string)=>void,acceso:Acceso,setAcceso:(a:Acceso)=>void,probar:(datos:Acceso)=>void,ocupado:boolean,estado:string,error:string}){
  const [usr,usuario]=useState(acceso.usr)
  const [clave,pass]=useState(acceso.clave)
  const invalido=!!usr!==!!clave||usr.includes(':')
  return <>
    <div className="host"><Server/><div><strong>Excalibur · Ask Jeeves PRO</strong><div className="mono">{pasarela}</div></div></div>
    <p>El acceso HTTPS usa las credenciales Basic del laboratorio. La prueba envía una consulta breve al modelo elegido.</p>
    <div className="linea"><Selector icono={<Cpu/>} nombre="Modelo de prueba" opciones={modelos.map(m=>[m.id,m.name])} valor={modelo} cambiar={setModelo}/></div>
    <form onSubmit={e=>{e.preventDefault();if(invalido||ocupado)return;const a={usr,clave};setAcceso(a);probar(a)}}>
      <div className="par"><label>Usuario<input value={usr} autoComplete="off" maxLength={100} placeholder="Usuario del laboratorio" onChange={e=>usuario(e.target.value)}/></label>
        <label>Contraseña<input type="password" value={clave} maxLength={256} autoComplete="off" placeholder="Contraseña de Nginx" onChange={e=>pass(e.target.value)}/></label></div>
      <div className="privacidad"><ShieldCheck/>Las credenciales pasan por este sitio privado a ask-jeeves.pro. Se mantienen en memoria hasta recargar la página o desconectar. No se incluyen en cURL ni en el historial.</div>
      {invalido&&<p>Completa los dos campos con un usuario sin dos puntos, o deja ambos vacíos para probar el acceso configurado en el servidor.</p>}
      {error?<div role="alert" className="alerta">{error}</div>:estado&&<div className="correcto" role="status">{estado}</div>}
      <div className="acciones">
        <button className="principal pequeno" type="submit" disabled={invalido||ocupado}>{ocupado?<LoaderCircle className="gira"/>:<PlugZap/>}Probar modelo</button>
        {acceso.usr&&<button className="sutil" type="button" onClick={()=>{usuario('');pass('');setAcceso(vacio)}} disabled={ocupado}><KeyRound/>Desconectar</button>}
      </div>
    </form>
  </>
}
