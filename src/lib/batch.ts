// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import type {CatalogEntry as Entry, CatalogSweepItemResult as Result, DiscoveredVariant as Variant, CrawlerLevel as Depth} from '../types/aux'
import {construirEntradaCatalogoDesdeVariante, intercalarPorFamilia} from './variants.ts'

export type Target = {id:string, url:string, parent?:string}
export type Plan = {
  schema: 'aux-sweep-v2', version:string, started:string, level:Depth, discover:boolean, expand:boolean,
  queue:Target[], cursor:number, total:number, results:Record<string,Result>, added:Entry[],
  pending:Entry[], failures:Result[], conflicts:string[]
}
const key=(url:string)=>{try{const u=new URL(url);u.hash='';return u.href}catch{return url}}
export function target(e:Entry):Target{
  return {id:e.id,url:e.original_url,parent:e.parent_entry_id}
}
export function start(entries:Entry[],version:string,level:Depth,discover:boolean,expand:boolean):Plan{
  // Freeze one generation. Newly verified children join the next sweep, never an infinite recursive crawl.
  const queue=intercalarPorFamilia([...new Map(entries.map(e=>[e.id,e])).values()]).map(target)
  return {schema:'aux-sweep-v2',version,started:new Date().toISOString(),queue,cursor:0,total:queue.length,
    level,discover:level>=2&&discover,expand:level===3&&discover&&expand,results:{},added:[],pending:[],failures:[],conflicts:[]}
}
export function next(p:Plan,n:number){
  const audit=p.cursor<p.total
  return {targets:p.queue.slice(p.cursor,Math.min(p.cursor+Math.max(1,n),audit?p.total:p.queue.length)),
    level:audit?p.level:1 as Depth,discoverVariants:audit&&p.discover,phase:audit?'catalog':'variants'}
}
const valid=(v:Variant)=>!v.already_in_catalog&&v.kind!=='checksum-manifest'&&v.original_url.startsWith('https://')
export function variants(list:Result[],base:Entry[]){
  const known=new Set(base.map(e=>key(e.original_url)))
  const ids=new Set(base.map(e=>e.id))
  const byId=new Map(base.map(e=>[e.id,e]))
  const rows:Entry[]=[]
  for(const r of list){
    const parent=byId.get(r.entry_id)
    if(!parent)continue
    for(const v of r.variants){
      const url=key(v.original_url)
      if(!valid(v)||known.has(url)||!v.id||!v.filename)continue
      known.add(url)
      const e=construirEntradaCatalogoDesdeVariante(parent,v,ids)
      e.parent_entry_id=parent.parent_entry_id||parent.id
      ids.add(e.id)
      rows.push(e)
    }
  }
  return rows
}
export function observe(e:Entry,r:Result):Entry{
  if(r.status==='dry-run')return e
  const hash=r.discovered_sha256?.toLowerCase()||''
  const found=/^[0-9a-f]{64}$/.test(hash)
  const mismatch=found?!!e.sha256&&hash!==e.sha256.toLowerCase():e.audit.integrity==='sha256-conflict'
  const verified=r.status==='reachable'&&!mismatch
  const known=r.status!=='error'
  // A failed HEAD must not replace an ISO's size with the byte length of an HTML error page.
  // Preserve P/C/D/E, boot evidence and all unrelated bits. Never silently rotate a pinned hash.
  return {...e,availability:verified?e.availability|4:e.availability&~4,
    known_mask:known?e.known_mask|(1<<18):e.known_mask&~(1<<18),
    sha256:verified&&found&&!e.sha256?hash:e.sha256,
    size_bytes:verified&&r.size_bytes&&r.size_bytes>0?r.size_bytes:e.size_bytes,
    audit:{...e.audit,checked_at:r.started_at,http_status:r.http_status,verified,
      status:mismatch?'metadata-mismatch':r.status==='error'?'temporarily-unavailable':r.status,
      integrity:mismatch?'sha256-conflict':verified&&found?'sha256-manifest':e.audit.integrity}}
}
export function advance(p:Plan,batch:Result[],base:Entry[]){
  // Reject partial and duplicate responses before advancing the durable offset.
  const expected=next(p,batch.length)
  const map=new Map(batch.map(r=>[r.entry_id,r]))
  if(!batch.length||batch.length!==expected.targets.length||batch.length!==map.size||
     expected.targets.some(t=>!map.has(t.id)||map.get(t.id)?.level!==expected.level))throw Error('Bloque incompleto o fuera de orden. Se conserva el punto de reanudación.')
  const orig=new Map(base.map(e=>[e.id,e]))
  if(expected.phase==='catalog'&&expected.targets.some(t=>orig.get(t.id)?.original_url!==t.url))
    throw Error('Cambió el catálogo. Se conserva el bloque anterior.')
  const urls=new Set(base.map(e=>key(e.original_url)))
  const ids=new Set(base.map(e=>e.id))
  const additions:Entry[]=[]
  for(const t of expected.targets){
    const r=map.get(t.id)!
    if(p.cursor<p.total){
      const e=orig.get(t.id)
      if(!e||key(e.original_url)!==key(t.url))throw Error('El catálogo ha cambiado. Inicia un barrido nuevo.')
      if(r.status!=='dry-run'&&observe(e,r).audit.integrity==='sha256-conflict'&&!p.conflicts.includes(e.id))p.conflicts.push(e.id)
      p.results[t.id]=r
    }else{
      const candidate=p.pending[p.cursor-p.total]
      if(r.status==='reachable'&&r.http_status!==null&&r.http_status>=200&&r.http_status<300&&!/text\/html/i.test(r.content_type||'')){
        const e=observe(candidate,r)
        if(!urls.has(key(e.original_url))&&!ids.has(e.id)){p.added.push(e);additions.push(e)}
      }else p.failures.push(r)
    }
    p.cursor++
  }
  if(expected.phase==='catalog'&&p.cursor===p.total&&p.expand){
    p.pending=variants(Object.values(p.results),base)
    p.queue.push(...p.pending.map(target))
  }
  return additions
}
export const done=(p:Plan)=>p.cursor===p.queue.length
export const issues=(p:Plan)=>Object.values(p.results).filter(r=>!['reachable','dry-run'].includes(r.status)||p.conflicts.includes(r.entry_id)).map(r=>r.entry_id)
export function apply(base:Entry[],p:Plan){
  const existing=new Set(base.map(r=>key(r.original_url)))
  const ids=new Set(base.map(r=>r.id))
  return [...base.map(e=>p.results[e.id]?observe(e,p.results[e.id]):e),...p.added.filter(e=>!existing.has(key(e.original_url))&&!ids.has(e.id))]
}
export function summary(entries:Entry[]){
  const checked=entries.filter(e=>e.audit.status!=='not-checked').length
  const verified=entries.filter(e=>e.audit.verified).length
  return {total:entries.length,checked,verified,not_checked:entries.length-checked,needs_review:entries.length-verified}
}
export function compatible(p:Plan,entries:Entry[],version:string){
  const map=new Map(entries.map(e=>[e.id,e.original_url]))
  return p.schema==='aux-sweep-v2'&&p.version===version&&p.queue.slice(0,p.total).every(t=>map.get(t.id)===t.url)
}
