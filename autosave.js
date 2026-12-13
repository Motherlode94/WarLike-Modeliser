// MD.FIX.01 — local automatic backup. The work is written to IndexedDB in this browser shortly after each change and
// read back when the application opens again. Nothing leaves the computer. Project files are not affected.
const DB='warlike-modeliser-autosave',STORE='slots';
function open(){return new Promise((resolve,reject)=>{if(typeof indexedDB==='undefined')return reject(Error('IndexedDB indisponible'));const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('IndexedDB refusé'));r.onblocked=()=>reject(Error('IndexedDB bloqué'))})}
async function run(mode,fn){const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,mode),request=fn(tx.objectStore(STORE));tx.oncomplete=()=>resolve(request?.result);tx.onerror=tx.onabort=()=>reject(tx.error||Error('Écriture locale refusée'))})}finally{db.close()}}
export const readSlot=slot=>run('readonly',s=>s.get(slot)).catch(()=>undefined);
export const writeSlot=(slot,value)=>run('readwrite',s=>s.put(value,slot));
export const clearSlot=slot=>run('readwrite',s=>s.delete(slot)).catch(()=>undefined);
/**
 * One backup slot. `capture()` returns the value to store (or null: nothing to keep, the slot is emptied).
 * `touch()` is called after every change: the write happens `delay` ms later, or at once when the page is hidden.
 * A page that is closing cannot wait for IndexedDB: `secure()` then writes the latest state synchronously to
 * localStorage, and returns false only when that is impossible too (storage refused or full) — the one case where
 * leaving the page must ask for confirmation. `read()` returns the most recent of the two copies.
 */
export function createAutosave({slot,capture,delay=700,onError=()=>{},onSaved=()=>{}}){
 const urgentKey='warlike-modeliser.autosave.'+slot;
 let timer=null,pending=false,inFlight=0,failed=false,revision=0;
 const dropUrgent=()=>{try{localStorage.removeItem(urgentKey)}catch{}};
 async function flush(){
  if(timer){clearTimeout(timer);timer=null}
  if(!pending)return;
  const mine=++revision;pending=false;inFlight++;
  try{const value=capture();if(value==null)await clearSlot(slot);else await writeSlot(slot,{...value,savedAt:Date.now()});failed=false;if(mine===revision&&!pending){dropUrgent();onSaved()}}
  catch(error){failed=true;pending=true;onError(error)}
  finally{inFlight--}
 }
 function touch(){pending=true;if(timer)clearTimeout(timer);timer=setTimeout(flush,delay)}
 const safe=()=>!pending&&!failed&&!inFlight;
 function secure(){
  if(safe())return true;
  try{const value=capture();localStorage.setItem(urgentKey,JSON.stringify({empty:value==null,value:value==null?null:{...value,savedAt:Date.now()},at:Date.now()}));return true}
  catch{return false}
 }
 async function read(){
  const stored=await readSlot(slot);let urgent=null;
  try{urgent=JSON.parse(localStorage.getItem(urgentKey)||'null')}catch{}
  if(urgent&&Number.isFinite(urgent.at)&&(!stored||!(stored.savedAt>=urgent.at))){
   // The urgent copy is the newest: use it, and put it back in its normal place.
   try{if(urgent.empty)await clearSlot(slot);else await writeSlot(slot,urgent.value);dropUrgent()}catch{}
   return urgent.empty?undefined:urgent.value;
  }
  if(urgent)dropUrgent();
  return stored;
 }
 addEventListener('pagehide',()=>{secure();flush()});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush()});
 return {touch,flush,safe,secure,read,clear:()=>{pending=false;if(timer){clearTimeout(timer);timer=null}dropUrgent();return clearSlot(slot)}};
}
