// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import {readFileSync,writeFileSync,mkdirSync,renameSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {construirAnfitrionesCatalogo} from '../src/lib/variants.ts'
import {validatePublicCrawlUrl} from '../src/lib/crawler.ts'
import {PHAROS_ASK_JEEVES} from '../src/lib/edition.ts'
import {parseArgs} from 'node:util'
import {createHash} from 'node:crypto'
import {start,advance,apply,done,issues,next,summary,compatible} from '../src/lib/batch.ts'

const {values:opt}=parseArgs({options:{
  input:{type:'string',default:'src/data/catalog.json'},out:{type:'string',default:'runs/'+new Date().toISOString().replaceAll(':','-')},
  level:{type:'string'},resume:{type:'boolean'},'max-blocks':{type:'string'},'no-expand':{type:'boolean'}
}})
const dir=resolve(opt.out)
const raw=readFileSync(opt.input)
const key=createHash('sha256').update(raw).digest('hex')
const cat=JSON.parse(raw)
const base=cat.entries
const depth=Number(opt.level??3)
const max=Number(opt['max-blocks']??Number.MAX_SAFE_INTEGER)
if(![0,1,2,3].includes(depth)||!Number.isSafeInteger(max)||max<1)throw Error('Nivel 0–3 y número de bloques positivo.')
if(!base?.length||new Set(base.map(e=>e.id)).size!==base.length)throw Error('Catálogo vacío o identificadores repetidos.')
mkdirSync(dir,{recursive:true,mode:0o700})
const marker=join(dir,'checkpoint.json')
const lock=join(dir,'sweep.lock')
if(resolve(opt.input)===join(dir,'catalog.json'))throw Error('El directorio de salida debe ser independiente.')
if(!opt.resume&&['checkpoint.json','catalog.json','report.json'].some(f=>existsSync(join(dir,f))))throw Error('Directorio ocupado. Usa --resume o cambia --out.')
const fd=openSync(lock,'wx',0o600)
function save(name,val){
  // A partial write cannot replace the last completed checkpoint.
  const path=join(dir,name)
  writeFileSync(path+'.tmp',JSON.stringify(val,null,name==='checkpoint.json'?0:2)+'\n',{mode:0o600})
  renameSync(path+'.tmp',path)
}
try{
  process.env.AUX_BATCH_MODE='1'
  const {inspect,ejecutarConConcurrencia}=await import('../server.ts')
  const prev=opt.resume?JSON.parse(readFileSync(marker)):null
  const p=prev?.plan??start(base,cat.version,depth,depth>=2,depth===3&&!opt['no-expand'])
  if(prev&&(prev.key!==key||!compatible(p,base,cat.version)||opt.level&&p.level!==depth))throw Error('El catálogo o el nivel han cambiado. Usa otro directorio.')
  const map=new Map(base.map(e=>[e.id,e]))
  const sources=JSON.parse(readFileSync(new URL('../src/data/crawler_sources.json',import.meta.url))).download_sources
  let paused=false,blocks=0
  for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{paused=true})
  console.log(dir)
  save('checkpoint.json',{key,plan:p})
  while(!done(p)&&!paused&&blocks<max){
    const part=next(p,p.level===0?25:p.level===1?8:4)
    const offset=p.cursor-p.total
    const rows=await ejecutarConConcurrencia(part.targets,4,async(t,i)=>{
      const row=part.phase==='catalog'?map.get(t.id):p.pending[offset+i]
      if(!row||row.original_url!==t.url)throw Error('Entrada incoherente en el lote.')
      if(part.phase==='variants'){
        // Index links do not get to choose their own trusted publishers.
        const parent=map.get(row.parent_entry_id)
        try{
          const allowed=construirAnfitrionesCatalogo(parent,sources)
          const u=validatePublicCrawlUrl(row.original_url,allowed)
          if(!allowed.includes(u.hostname)||u.protocol!=='https:'||u.hash)throw Error('Dominio no autorizado.')
        }catch{
          const info=await inspect(row,0,false,false)
          return {...info,level:part.level,status:'error',summary:'Variante fuera de los dominios autorizados.'}
        }
      }
      return inspect(row,part.level,part.discoverVariants,p.expand)
    })
    advance(p,rows,base)
    save('checkpoint.json',{key,plan:p})
    console.log(part.phase,p.cursor+'/'+p.queue.length,'altas',p.added.length)
    blocks++
  }
  if(done(p)){
    const entries=apply(base,p)
    const now=new Date().toISOString()
    const report={crawler_version:PHAROS_ASK_JEEVES.version,catalog_version:cat.version,started:p.started,finished:now,level:p.level,input_sha256:key,total:p.total,
      checked_variants:p.pending.length,added:p.added.map(e=>e.id),issues:issues(p),checksum_conflicts:p.conflicts,
      index_warnings:Object.values(p.results).filter(r=>r.index_warning).map(r=>r.entry_id),rejected:p.failures,results:Object.values(p.results)}
    save('report.json',report)
    save('catalog.json',p.level===0?cat:{...cat,entries,updated_at:now,audit_checked_at:now,audit_summary:summary(entries)})
    console.log('Completado',p.total,'incidencias',report.issues.length,'conflictos',p.conflicts.length,'altas',p.added.length)
  }else{
    console.log('En pausa. Para continuar usa --resume con el mismo directorio y catálogo.')
    process.exitCode=2
  }
}finally{
  closeSync(fd)
  unlinkSync(lock)
}
