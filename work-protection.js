// MD.FIX.01 — protection of the 3D work: local autosave, recovery after an accidental close, leave-page warning.
// The autosave is a separate localStorage key; it never touches a saved project, a theme or any other stored value.
export const AUTOSAVE_KEY='warlike-modeliser.autosave.v1';
export const AUTOSAVE_SCHEMA='warlike.modeliser.autosave.v1';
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
/** A key typed in a text field must never trigger a 3D shortcut; a click on a button must not disable them. @param {any} target */
export function isTextEntry(target){
 const el=target&&target.closest?target:null;if(!el)return false;
 if(el.closest('textarea,select,[contenteditable="true"],[contenteditable=""]'))return true;
 const input=el.closest('input');if(!input)return false;
 return !['button','checkbox','radio','range','color','file','submit','reset','image'].includes((input.type||'text').toLowerCase());
}
/**
 * Binds autosave, the leave-page warning and the recovery bar.
 * @param {{workspace:any,setSpace:(s:string)=>void,notify:(m:string)=>void,storage?:Storage,delay?:number,doc?:Document,win?:Window}} o
 */
export function bindWorkProtection({workspace,setSpace,notify,storage=localStorage,delay=1200,doc=document,win=window}){
 let timer=0,failed=false;
 const read=()=>{try{return storage.getItem(AUTOSAVE_KEY)}catch{return null}};
 const clear=()=>{try{storage.removeItem(AUTOSAVE_KEY)}catch{}};
 function save(){
  timer=0;
  try{const text=encodeAutosave(workspace.serialize());if(text===null)clear();else storage.setItem(AUTOSAVE_KEY,text);failed=false}
  catch(error){if(!failed)notify('Sauvegarde automatique impossible : '+error.message+' Enregistre ton travail dans un fichier.');failed=true}
 }
 const flush=()=>{if(timer){clearTimeout(timer);save()}};
 workspace.onDirty(()=>{if(timer)clearTimeout(timer);timer=setTimeout(save,delay)});
 win.addEventListener('pagehide',flush);
 doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='hidden')flush()});
 win.addEventListener('beforeunload',e=>{if(workspace.isDirty()&&workspace.group.children.length){flush();e.preventDefault();e.returnValue=''}});
 /** The work now lives in a file: the autosave is no longer needed. */
 function markSaved(){if(timer){clearTimeout(timer);timer=0}workspace.markClean();clear()}
 function offerRecovery(){
  const saved=decodeAutosave(read());if(!saved||workspace.group.children.length)return null;
  const bar=doc.createElement('div');bar.id='recoveryBar';bar.setAttribute('role','alert');
  bar.style.cssText='position:fixed;left:12px;bottom:12px;max-width:min(560px,calc(100vw - 24px));flex-wrap:wrap;z-index:60;display:flex;gap:10px;align-items:center;padding:8px 12px;border-radius:8px;background:#1d2733;color:#fff;border:1px solid #4cc9f0;font:13px system-ui';
  const when=saved.savedAt?new Date(saved.savedAt).toLocaleString('fr-FR'):'date inconnue';
  const text=doc.createElement('span');text.textContent='Travail non enregistré retrouvé ('+saved.objects.length+' objet(s), '+when+').';
  const restore=doc.createElement('button');restore.type='button';restore.textContent='Restaurer';restore.id='recoveryRestore';
  const ignore=doc.createElement('button');ignore.type='button';ignore.textContent='Ignorer';ignore.id='recoveryIgnore';
  restore.onclick=()=>{try{workspace.restore(saved.objects);setSpace('3d');workspace.touch();notify('Travail restauré.')}catch(error){notify('Restauration impossible : '+error.message)}bar.remove()};
  ignore.onclick=()=>{clear();bar.remove()};
  bar.append(text,restore,ignore);doc.body.append(bar);return bar;
 }
 return {markSaved,offerRecovery,flush,clear};
}
