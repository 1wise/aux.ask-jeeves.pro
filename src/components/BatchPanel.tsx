// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import {Play,RotateCw,Database,AlertTriangle,Pause,Download} from 'lucide-react'
import {done,issues,type Plan} from '../lib/batch'
import type {CrawlerLevel} from '../types/aux'

type Props={level:CrawlerLevel,setLevel:(n:CrawlerLevel)=>void,plan?:Plan,active:boolean,ready:boolean,
  discover:boolean,toggle:(v:boolean)=>void,expand:boolean,setExpand:(v:boolean)=>void,
  count:number,filtered:number,run:()=>void,subset:()=>void,resume:()=>void,pause:()=>void,retry:()=>void,
  exportCatalog:()=>void,report:()=>void}
const levels=['Simulación','Comprobar enlaces','Descubrir variantes','Verificar y ampliar']
export default function BatchPanel({level,setLevel,plan:p,active,ready,discover,toggle,expand,setExpand,count,filtered,run,subset,resume,pause,retry,exportCatalog,report}:Props){
 const paused=!!p&&!active&&!done(p)
 const locked=active||paused||!ready
 const errors=p?issues(p):[]
 const warnings=Object.values(p?.results||{}).filter(r=>r.index_warning)
 const origin=p?Math.min(p.cursor,p.total):0
 const btn="inline-flex items-center justify-center gap-2 rounded-md border border-[#C6D1C8] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#28523D] hover:bg-[#EDF5EE] disabled:opacity-50"
 const positive="inline-flex items-center justify-center gap-2 rounded-md bg-[#28523D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1a402d] disabled:opacity-50"
 return <section className="mt-5 rounded-lg border border-[#bbd1c3] bg-white p-4 sm:p-5" data-testid="batch-panel">
   <div className="flex flex-wrap items-center justify-between gap-3">
     <h2 className="flex items-center gap-2 text-lg font-bold"><Database size={19} color="#28523d"/>Barrido por lotes</h2>
     <span className="font-mono text-xs text-[#53645B]">{!ready?'Recuperando estado…':active?'En curso':paused?'En pausa':p?'Finalizado':'Preparado'} · {count} recursos</span>
   </div>
   <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-label="Profundidad">
    {levels.map((name,i)=><button type="button" key={i} aria-pressed={level===i} disabled={locked}
      className={'flex items-center gap-2 rounded-md border px-3 py-3 text-left text-sm font-medium '+(level===i?'border-[#28523D] bg-[#eaf3ea] text-[#163e29]':'border-[#d7dfd8] text-[#435749] hover:bg-[#f5f8f5]')}
      onClick={()=>{setLevel(i as CrawlerLevel);toggle(i>=2);setExpand(i===3)}}><span className="font-mono font-bold">C:{i}</span>{name}</button>)}
   </div>
   <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-[#374f41]">
    {level>=2&&<label className="inline-flex items-center gap-2"><input type="checkbox" checked={discover} disabled={locked} onChange={e=>toggle(e.target.checked)} className="accent-[#28523D]"/>Examinar índices y sumas</label>}
    {level===3&&discover&&<label className="inline-flex items-center gap-2"><input className="accent-[#28523D]" type="checkbox" checked={expand} disabled={locked} onChange={e=>setExpand(e.target.checked)}/>Añadir solo variantes HTTPS accesibles y sin duplicados</label>}
   </div>
   <p className="mt-2 text-sm leading-relaxed text-[#53645B]">{level===0?'Recorre el catálogo sin consultar servidores externos ni cambiar las auditorías.':level===3&&discover&&expand?'Primero se revisan los enlaces del catálogo. Después se comprueban las variantes nuevas y se incorporan al catálogo de trabajo.':'Se actualizan las observaciones HTTP del catálogo de trabajo. Los cambios de SHA-256 quedan pendientes de revisión.'} El progreso se guarda en este navegador. Al cerrar la pestaña, el barrido se pausa.</p>
   {p&&<div className="mt-4 rounded-md bg-[#f3f6f3] px-3 py-3 text-sm" aria-live="polite">
     <div className="flex flex-wrap justify-between gap-2 font-medium">
       <span>{p.level===0?'Simulación':'Catálogo'} · {origin} / {p.total}</span>
       {p.pending.length>0&&<span>Variantes · {Math.max(0,p.cursor-p.total)} / {p.pending.length}</span>}
       <span className="font-mono">C:{p.level} · {Math.floor(100*p.cursor/Math.max(1,p.queue.length))}%</span>
     </div>
     <progress aria-label="Progreso del lote" className="mt-2 block h-2 w-full accent-[#28523D]" value={p.cursor} max={p.queue.length||1}/>
     <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[#425449]"><span>Altas {p.added.length}</span><span>Incidencias {errors.length}</span><span>Conflictos SHA-256 {p.conflicts.length}</span><span>Variantes descartadas {p.failures.length}</span></div>
     {!!warnings.length&&<details className="mt-2 text-[#8b421b]"><summary>{warnings.length} índices incompletos · consultar informe</summary>
        {warnings.slice(0,10).map(r=><p key={r.entry_id} className="break-all">{r.entry_id} · {r.index_warning}</p>)}</details>}
     {!!p.conflicts.length&&<details className="mt-2 break-all text-[#8b421b]"><summary>Sumas distintas · se conserva el valor anterior</summary>{p.conflicts.map(id=><div key={id}>{id} · {p.results[id].discovered_sha256}</div>)}</details>}
   </div>}
   <div className="mt-4 flex flex-wrap gap-2">
    {active?<button className={btn} data-testid="stop-catalog-sweep" onClick={pause}><Pause size={16}/>Pausar</button>:paused?<><button className={positive} onClick={resume}><Play size={16}/>Reanudar</button><button className={btn} onClick={()=>{if(window.confirm('¿Sustituir el progreso del lote por un barrido completo nuevo? Se conservan las entradas ya incorporadas.'))run()}}>Reiniciar con todo el catálogo</button></>:<>
      <button className={positive} data-testid="crawl-all-catalog" disabled={locked||!count} onClick={run}><Play size={16}/>{level===0?'Simular':'Rastrear'} todo ({count})</button>
      <button className={btn} data-testid="crawl-filtered-batch" disabled={locked||!filtered} onClick={subset}><RotateCw size={16}/>Filtrados ({filtered})</button>
      {errors.length>0&&<button className={btn} onClick={retry}><AlertTriangle size={16}/>Revisar incidencias ({errors.length})</button>}
    </>}
    {p&&<button className={btn} onClick={report}><Download size={16}/>Informe</button>}
    <button className={btn} onClick={exportCatalog}><Download size={16}/>catalog.json</button>
   </div>
 </section>
}
