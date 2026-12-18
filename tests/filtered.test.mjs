// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fusionarPropuestaSemanal} from '../src/lib/proposal.ts'
import {revisarMenu} from '../src/lib/menuCheck.ts'
import {summary} from '../src/lib/batch.ts'

const cat=JSON.parse(readFileSync('src/data/catalog.json'))
const ver=cat.entries.filter(e=>e.ia_proposal_owner==='Avatar')
const altas=ver.filter(e=>e.parent_entry_id)
const doc=entries=>({schema:'aux-catalog-v8',metadata:{Timestamp:'2026-12-18',
  version:'sample',audit_summary:{total:1818}},updated_at:'2026-12-18T11:00:00Z',entries})

test('The 500 selected observations count once and retain 317 linked variants',()=>{
  assert.equal(ver.length,500)
  assert.equal(altas.length,317)
  assert.equal(altas.filter(e=>e.architecture==='i386').length,31)
  assert.equal(new Set(cat.entries.map(e=>e.id)).size,1002)
  assert.equal(new Set(ver.map(e=>e.original_url)).size,497)
  assert.deepEqual(cat.audit_summary,summary(cat.entries))
  assert.equal(cat.audit_summary.verified,688)
  assert.ok(altas.every(e=>typeof e.identity==='string' && e.audit.boot_test==='not-tested' &&
    e.audit.integrity!=='official-sha256-matched' && cat.entries.some(p=>p.id===e.parent_entry_id)))
  const res=fusionarPropuestaSemanal(cat.entries,cat.recipes,doc(ver))
  assert.equal(res.unchanged_count,500)
  assert.equal(res.updated.length+res.added.length+res.skipped.length,0)
  assert.deepEqual(res.merged_entries,cat.entries)
})

test('A filtered refresh keeps ID, policy, priority and boot state even when identity is an AI marker',()=>{
  const e=ver[0]
  const previa={...e,identity:'stable',policy:'E95',priority:'7',state:8,known_mask:1<<15,
    audit:{...e.audit,checked_at:'2026-11-01T00:00:00Z',boot_test:'login-reached'}}
  const entrada={...e,identity:{ia_proposal_bit:1}}
  const padre=cat.entries.find(p=>p.id===altas[0].parent_entry_id)
  const base=padre.id===e.id?[previa]:[previa,padre]
  const res=fusionarPropuestaSemanal(base,[],doc([entrada,altas[0]]))
  const out=res.merged_entries[0]
  assert.deepEqual([out.identity,out.policy,out.priority,out.state,out.audit.boot_test],
    ['stable','E95','7',8,'login-reached'])
  assert.equal(res.updated.length,1)
  assert.equal(res.added.length,1)
  assert.equal(res.merged_entries.at(-1).parent_entry_id,padre.id)
  assert.equal(res.summary.proposal_entries_count,2)
  assert.equal(res.merged_entries.at(-1).audit.integrity,'sha256-declared')
})

test('Untrusted rows cannot replace the publisher, bypass HTTP checks or overwrite a known digest',()=>{
  const fila=ver.find(e=>e.sha256)
  const obs={...fila,audit:{...fila.audit,checked_at:'2026-12-18T10:01:00Z'}}
  for(const mala of [{...obs,original_url:'https://bad.invalid/a.iso'},{...obs,original_url:'http://127.0.0.1/a'},
    {...obs,sha256:'d'.repeat(64)}, {...obs,audit:{...obs.audit,http_status:404}},
    {...obs,id:'missing',parent_entry_id:'ghost',original_url:'https://example.invalid/x.iso'}]){
    assert.throws(()=>fusionarPropuestaSemanal(cat.entries,[],doc([mala])),/admisibles/)
  }
})

test('Menu review detects reused item keys within one submenu and missing labels',()=>{
  const res=revisarMenu('#!ipxe\n:start\nitem --gap -- X\nitem boot A\nitem boot B\nitem back Back\n:boot\nitem back Back\n')
  assert.deepEqual(res,{opciones:4,repetidas:1,sinDestino:2,destinos:['back']})
})
