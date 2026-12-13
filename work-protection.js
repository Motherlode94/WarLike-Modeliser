// MD.FIX.01 / MD.FIX.01b — protection of the work (3D scene and 2D image): regular local autosave, recovery after
// an accidental close, leave-page warning.
// Where it is written: IndexedDB (database `warlike-modeliser-autosave`) shortly after every change. localStorage
// (the keys below) takes over when IndexedDB is missing or refuses, and receives a synchronous last copy when the
// page closes before the regular write is done. Saved projects, the theme and every other stored value are untouched.
export const AUTOSAVE_KEY='warlike-modeliser.autosave.v1';
export const AUTOSAVE_SCHEMA='warlike.modeliser.autosave.v1';
export const AUTOSAVE_2D_KEY='warlike-modeliser.autosave2d.v1';
export const AUTOSAVE_DB='warlike-modeliser-autosave';
const MAX_BYTES=4.5*1024*1024,MAX_OBJECTS=500;
/** Text to store for a scene, or null when there is nothing worth keeping. @param {any[]} objects @param {number} [now] */
export function encodeAutosave(objects,now=Date.now()){
 if(!Array.isArray(objects)||!objects.length)return null;
 const text=JSON.stringify({schema:AUTOSAVE_SCHEMA,savedAt:now,objects});
 if(text.length>MAX_BYTES)throw Error('Scène trop volumineuse pour la sauvegarde automatique locale.');
 return text;
}
/** The stored scene, or null when the text is missing or not a valid autosave. @param {string|null} text */
export function decodeAutosave(text){
 if(!text)return null;
 try{const data=JSON.parse(text);
  if(data?.schema!==AUTOSAVE_SCHEMA||!Array.isArray(data.objects)||!data.objects.length||data.objects.length>MAX_OBJECTS)return null;
  return {savedAt:Number.isFinite(data.savedAt)?data.savedAt:0,objects:data.objects};
 }catch{return null}
}
// ---- storage ---------------------------------------------------------------------------------------------------
const STORE='slots';
function openDb(idb){return new Promise((resolve,reject)=>{if(!idb)return reject(Error('IndexedDB indisponible'));let r;try{r=idb.open(AUTOSAVE_DB,1)}catch(error){return reject(error)}r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('IndexedDB refusé'));r.onblocked=()=>reject(Error('IndexedDB bloqué'))})}
async function dbRun(idb,mode,fn){const db=await openDb(idb);try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,mode),request=fn(tx.objectStore(STORE));tx.oncomplete=()=>resolve(request?.result);tx.onerror=tx.onabort=()=>reject(tx.error||Error('Écriture locale refusée'))})}finally{db.close()}}
/**
 * One named place for a backup, kept in IndexedDB and, failing that, in localStorage under `key`.
 * Records are {savedAt:number, ...}; `get` returns the most recent copy of the two places.
 * @param {{name:string,key:string,idb:any,storage:Storage,encode:(record:any)=>string,decode:(text:string|null)=>any}} o
 */
function createSlot({name,key,idb,storage,encode,decode}){
 const local={get:()=>{try{return decode(storage.getItem(key))}catch{return null}},set:record=>storage.setItem(key,encode(record)),delete:()=>{try{storage.removeItem(key)}catch{}}};
 return {
  /** @returns {Promise<'indexeddb'|'localstorage'>} where the record went; throws when neither place accepts it */
  async set(record){try{await dbRun(idb,'readwrite',s=>s.put(record,name));local.delete();return 'indexeddb'}catch{local.set(record);return 'localstorage'}},
  /** Synchronous: for a page that is closing. */
  setNow(record){local.set(record)},
  async get(){let stored=null;try{stored=await dbRun(idb,'readonly',s=>s.get(name))||null}catch{}const urgent=local.get();if(urgent&&(!stored||!(stored.savedAt>=urgent.savedAt)))return urgent;return stored},
  async delete(){local.delete();try{await dbRun(idb,'readwrite',s=>s.delete(name))}catch{}}
 };
}
/**
 * Regular writes of one piece of work. `touch()` after every change: written `delay` ms after the last change, and
 * never later than `maxWait` ms after the first one, so a long uninterrupted edit is saved while it goes on.
 * `secure()` is for a closing page: a synchronous copy of anything not yet written.
 */
function createWriter({slot,capture,delay,maxWait,onFailure,onDegraded,onSaved}){
 let timer=0,deadline=0,pending=false,inFlight=0,failed=false,degraded=false;
 async function flush(){
  if(timer){clearTimeout(timer);timer=0}deadline=0;
  if(!pending)return;pending=false;inFlight++;
  try{const record=capture();if(record)await slot.set(record).then(place=>{if(place==='localstorage'&&!degraded){degraded=true;onDegraded()}if(place==='indexeddb')degraded=false});else await slot.delete();failed=false;onSaved()}
  catch(error){pending=true;if(!failed)onFailure(error);failed=true}
  finally{inFlight--}
 }
 function touch(){
  pending=true;const now=Date.now();if(!deadline)deadline=now+maxWait;
  if(timer)clearTimeout(timer);timer=setTimeout(flush,Math.max(0,Math.min(delay,deadline-now)));
 }
 function secure(){if(!pending&&!inFlight)return !failed;try{const record=capture();if(record)slot.setNow(record);return true}catch{return false}}
 function drop(){if(timer){clearTimeout(timer);timer=0}deadline=0;pending=false;failed=false;return slot.delete()}
 return {touch,flush,secure,drop,failed:()=>failed};
}
const time=t=>t?new Date(t).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'date inconnue';
/**
 * Binds autosave, the leave-page warning and the recovery bar.
 * `image` describes the 2D work: {capture():project|null, restore(project):Promise, present():boolean}.
 * @param {{workspace:any,image?:any,setSpace:(s:string)=>void,notify:(m:string)=>void,storage?:Storage,idb?:any,delay?:number,maxWait?:number,doc?:Document,win?:Window}} o
 */
export function bindWorkProtection({workspace,image=null,setSpace,notify,storage=localStorage,idb=globalThis.indexedDB,delay=700,maxWait=3000,doc=document,win=window}){
 const decode2d=text=>{if(!text)return null;try{const d=JSON.parse(text);return d?.schema==='warlike.modeliser.autosave2d.v1'&&d.project&&typeof d.project==='object'?{savedAt:Number.isFinite(d.savedAt)?d.savedAt:0,project:d.project}:null}catch{return null}};
 const encode2d=record=>{const text=JSON.stringify({schema:'warlike.modeliser.autosave2d.v1',savedAt:record.savedAt,project:record.project});if(text.length>4.5*1024*1024)throw Error('Image trop volumineuse pour la copie de secours.');return text};
 const slots={
  scene:createSlot({name:'native3d',key:AUTOSAVE_KEY,idb,storage,encode:r=>encodeAutosave(r.objects,r.savedAt),decode:decodeAutosave}),
  sceneFound:createSlot({name:'native3d.recovery',key:AUTOSAVE_KEY+'.recovery',idb,storage,encode:r=>encodeAutosave(r.objects,r.savedAt),decode:decodeAutosave}),
  image:createSlot({name:'project2d',key:AUTOSAVE_2D_KEY,idb,storage,encode:encode2d,decode:decode2d}),
  imageFound:createSlot({name:'project2d.recovery',key:AUTOSAVE_2D_KEY+'.recovery',idb,storage,encode:encode2d,decode:decode2d})
 };
 const failure=error=>notify('Sauvegarde automatique impossible : '+(error?.message||'stockage local refusé')+' Enregistre ton travail dans un fichier.');
 const degraded=()=>notify('IndexedDB indisponible : sauvegarde automatique réduite au stockage de secours (4,5 Mo). Pense à enregistrer dans un fichier.');
 const saved=()=>{doc.documentElement.dataset.backupSaved=String(Date.now())};
 const scene=createWriter({slot:slots.scene,delay,maxWait,onFailure:failure,onDegraded:degraded,onSaved:saved,capture:()=>{const objects=workspace.serialize();return objects.length?{savedAt:Date.now(),objects}:null}});
 const picture=createWriter({slot:slots.image,delay,maxWait,onFailure:failure,onDegraded:degraded,onSaved:saved,capture:()=>{const project=image?.capture();return project?{savedAt:Date.now(),project}:null}});
 let imageDirty=false;
 workspace.onDirty(()=>scene.touch());
 /** Called by the 2D editor after every change of the image. */
 function touchImage(){imageDirty=true;picture.touch()}
 const flush=()=>Promise.all([scene.flush(),picture.flush()]);
 win.addEventListener('pagehide',()=>{scene.secure();picture.secure();flush()});
 doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='hidden')flush()});
 // Work that is not in a file asks before leaving, as in MD.FIX.01. The latest state is secured first, at once.
 win.addEventListener('beforeunload',e=>{
  const unsavedScene=workspace.isDirty()&&workspace.group.children.length>0,unsavedImage=imageDirty&&!!image?.present();
  const kept=[scene.secure(),picture.secure()];flush();
  if(unsavedScene||unsavedImage||kept.includes(false)){e.preventDefault();e.returnValue=''}
 });
 /** The 3D work now lives in a file: its autosave is no longer needed. */
 function markSaved(){workspace.markClean();return scene.drop()}
 /** The 2D work now lives in a file. */
 function markImageSaved(){imageDirty=false;return picture.drop()}
 /**
  * Looks for work left by a previous session and offers it: Restaurer / Ignorer. What is found is first moved to a
  * place of its own, so that work started before answering does not overwrite it; an unanswered offer comes back
  * at the next opening. Resolves with the bar, or null when there is nothing to offer.
  */
 async function offerRecovery(){
  const take=async(current,found)=>{const fresh=await current.get();if(fresh){try{await found.set(fresh);await current.delete()}catch{}return fresh}return found.get()};
  let foundScene=null,foundImage=null;
  try{foundScene=await take(slots.scene,slots.sceneFound)}catch{}
  try{if(image)foundImage=await take(slots.image,slots.imageFound)}catch{}
  doc.documentElement.dataset.backup='ready';
  if(!foundScene&&!foundImage)return null;
  const forget=()=>Promise.all([slots.sceneFound.delete(),slots.imageFound.delete()]);
  const bar=doc.createElement('div');bar.id='recoveryBar';bar.setAttribute('role','alert');
  bar.style.cssText='position:fixed;left:50%;top:58px;transform:translateX(-50%);width:max-content;max-width:min(640px,calc(100vw - 24px));flex-wrap:wrap;z-index:60;display:flex;gap:10px;align-items:center;padding:8px 12px;border-radius:8px;background:#1d2733;color:#fff;border:1px solid #4cc9f0;font:13px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.45)';
  const parts=[];if(foundScene)parts.push('scène 3D, '+foundScene.objects.length+' objet(s), '+time(foundScene.savedAt));if(foundImage)parts.push('image 2D, '+time(foundImage.savedAt));
  const text=doc.createElement('span');text.textContent='Travail non enregistré retrouvé ('+parts.join(' ; ')+').';
  const restore=doc.createElement('button');restore.type='button';restore.textContent='Restaurer';restore.id='recoveryRestore';
  const ignore=doc.createElement('button');ignore.type='button';ignore.textContent='Ignorer';ignore.id='recoveryIgnore';
  restore.onclick=async()=>{
   const replaces=(foundScene&&workspace.group.children.length>0)||(foundImage&&image?.present());
   if(replaces&&!win.confirm('Restaurer remplacera le travail en cours dans '+(foundScene&&workspace.group.children.length>0?'la scène 3D':'l’espace 2D')+'. Continuer ?'))return;
   restore.disabled=ignore.disabled=true;const done=[];
   try{if(foundScene){workspace.restore(foundScene.objects);workspace.touch();done.push('scène 3D')}}catch(error){notify('Restauration de la scène impossible : '+error.message)}
   try{if(foundImage){await image.restore(foundImage.project);touchImage();done.push('image 2D')}}catch(error){notify('Restauration de l’image impossible : '+error.message)}
   if(done.length){setSpace(foundScene&&done.includes('scène 3D')?'3d':'2d');await flush();await forget();notify('Travail restauré : '+done.join(' et ')+'.')}
   bar.remove();
  };
  ignore.onclick=async()=>{restore.disabled=ignore.disabled=true;await forget();bar.remove()};
  bar.append(text,restore,ignore);doc.body.append(bar);return bar;
 }
 return {markSaved,markImageSaved,touchImage,offerRecovery,flush,clear:()=>Promise.all([scene.drop(),picture.drop()])};
}
