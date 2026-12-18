// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
import type {Plan} from './batch'

// Keep checks and resume state together in one IndexedDB transaction. The seed stays intact.
export async function checkpoint(value?:Plan|null):Promise<Plan|undefined>{
  return new Promise((resolve,reject)=>{
    const db=indexedDB.open('aux-sweeps-v3',1)
    db.onupgradeneeded=()=>db.result.createObjectStore('runs')
    db.onerror=()=>reject(db.error)
    db.onsuccess=()=>{
      const tx=db.result.transaction('runs',value===undefined?'readonly':'readwrite')
      const store=tx.objectStore('runs')
      const q=value===undefined?store.get('active'):value===null?store.delete('active'):store.put(value,'active')
      tx.oncomplete=()=>{resolve(value===undefined?q.result:undefined);db.result.close()}
      tx.onabort=()=>{reject(tx.error);db.result.close()}
    }
  })
}
