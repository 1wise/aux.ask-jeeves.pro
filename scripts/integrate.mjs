// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
// Use the same validation as the browser. Never write through the input files.
import {readFileSync,writeFileSync} from 'node:fs'
import {fusionarPropuestaSemanal} from '../src/lib/proposal.ts'
import {summary} from '../src/lib/batch.ts'
const [ruta,propuesta,salida]=process.argv.slice(2)
if(!salida) throw new Error('Uso: node --import tsx scripts/integrate.mjs base.json filtro.json salida.json')
const leer=r=>JSON.parse(readFileSync(r,'utf8'))
const base=leer(ruta)
const res=fusionarPropuestaSemanal(base.entries,base.recipes,leer(propuesta))
const {summary:info,merged_entries:entries,merged_recipes:recipes}=res
if(res.skipped.length){
  console.error(res.skipped.slice(0,10))
  throw new Error('Revisar las filas rechazadas antes de publicar.')
}
const cat=res.updated.length||res.added.length ? {
  ...base,version:info.version,updated_at:info.updated_at,audit_summary:summary(entries),
  audit_checked_at:entries.map(e=>e.audit.checked_at).filter(Boolean).sort().at(-1),
  entries,recipes,weekly_proposal:info,
}:base
writeFileSync(salida,JSON.stringify(cat)+'\n',{flag:'wx'})
console.log({total:cat.entries.length, actualizadas:res.updated.length,altas:res.added.length,
  repetidas:res.deduped_ids.length,sinCambios:res.unchanged_count, familias:res.total_families,
  i386:cat.entries.filter(e=>e.architecture==='i386').length, auditoria:cat.audit_summary})
