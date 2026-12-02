import type { BankDocument } from './engine/model'

export const BANK_KEY='devnet-quest.bank.v1'
function openBankDb():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('devnet-quest-library',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('banks')
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
async function storedBank(mode:IDBTransactionMode, value?:BankDocument, key='current'):Promise<unknown> {
  const db=await openBankDb()
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('banks',mode)
      const store=tx.objectStore('banks')
      const request=value?store.put(value,key):store.get(key)
      tx.oncomplete=()=>resolve(request.result)
      tx.onerror=()=>reject(tx.error)
      tx.onabort=()=>reject(tx.error??Error('The local bank could not be saved.'))
    })
  } finally {db.close()}
}
export async function readImportedBank():Promise<unknown> {
  const raw=localStorage.getItem(BANK_KEY)
  if(!raw) return null
  if(!raw.startsWith('indexeddb:')) return JSON.parse(raw)
  const bank=await storedBank('readonly',undefined,raw.slice(10))
  if(!bank) throw Error('This browser is missing its saved question bank. Import the bank again in Settings.')
  return bank
}
export async function persistBank(bank:BankDocument) {
  const json=JSON.stringify(bank)
  if(json.length<900000) {
    try {localStorage.setItem(BANK_KEY,json);return}
    catch(error){if(!(error instanceof DOMException)||error.name!=='QuotaExceededError') throw error}
  }
  const old=localStorage.getItem(BANK_KEY)
  const key=old==='indexeddb:a'?'b':'a'
  await storedBank('readwrite',bank,key)
  localStorage.setItem(BANK_KEY,'indexeddb:'+key)
}
