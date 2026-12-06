import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {captureRetargetRest,retargetRotationClip,mapHumanoidBones,bakeHandIK} from './imported-retarget.js';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';

// Separate inspection session: never flatten imported skins into editable static meshes.
export async function readImportedRig(file){
 if(!file||file.size>64*1024*1024)throw Error('Fichier absent ou supérieur à 64 Mo.');
 const data=await file.arrayBuffer(),ext=file.name.split('.').pop().toLowerCase();
 const manager=new THREE.LoadingManager();
 manager.setURLModifier(url=>{if(/^(blob:|data:)/i.test(url))return url;throw Error('Ressource externe refusée.');});
 let root,clips;
 if(ext==='glb'){
  const v=new DataView(data);
  if(data.byteLength<20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==data.byteLength||v.getUint32(16,true)!==0x4e4f534a||v.getUint32(12,true)>data.byteLength-20)throw Error('GLB v2 invalide.');
  const doc=JSON.parse(new TextDecoder().decode(data.slice(20,20+v.getUint32(12,true))));
  if(doc.buffers?.some(b=>b.uri)||doc.images?.some(b=>b.uri))throw Error('GLB avec ressources externes refusé.');
  const loaded=await new GLTFLoader(manager).parseAsync(data,'');root=loaded.scene;clips=loaded.animations;
 }else if(ext==='fbx'){root=new FBXLoader(manager).parse(data,'');clips=root.animations||[];}
 else throw Error('Format FBX ou GLB requis.');
 try{
  const bones=[],skins=[];root.traverse(o=>{if(o.isBone)bones.push(o);if(o.isSkinnedMesh)skins.push(o)});
  if(!bones.length||bones.length>1024)throw Error('Armature absente ou supérieure à 1024 os.');
  if(skins.some(s=>!s.skeleton||s.skeleton.bones.length!==s.skeleton.boneInverses.length||!s.geometry.attributes.skinIndex||!s.geometry.attributes.skinWeight))throw Error('Skin incomplet.');
  const rig={root,clips:[...clips],bones,skins};rig.rest=captureRetargetRest(rig);return rig;
 }catch(error){disposeImportedRig(root);throw error;}
}
export function disposeImportedRig(root){
 const geometries=new Set(),materials=new Set(),textures=new Set(),skeletons=new Set();
 root.traverse(o=>{
  if(o.geometry)geometries.add(o.geometry);
  if(o.skeleton)skeletons.add(o.skeleton);
  for(const material of [].concat(o.material||[])){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}
 });
 root.removeFromParent();for(const x of [...geometries,...materials,...textures,...skeletons])x.dispose();
}

export function mountImportedRig({scene,camera,orbit,notify,setSpace}){
 const panel=document.createElement('details');panel.innerHTML='<summary>Armature importée · Inspection</summary><label>FBX / GLB<input type="file" accept=".fbx,.glb"></label><label>Os<select></select></label><output role="status"></output><button type="button">Fermer le modèle importé</button><p>Session de prévisualisation uniquement : non incluse dans le projet éditable ou son export.</p>';
 document.getElementById('nativeModelTools').append(panel);
 const input=panel.querySelector('input'),select=panel.querySelector('select'),out=panel.querySelector('output');
 const exportButton=document.createElement('button');exportButton.type='button';exportButton.textContent='Exporter armature et clips GLB';exportButton.disabled=true;panel.append(exportButton);
 const player=mountImportedClipPlayer(panel);
 const retarget=mountRetargetPanel(panel,{getTarget:()=>active,player,notify});
 let active=null,helper=null,serial=0;
 const sockets=mountAccessorySockets(panel,()=>active,notify);
 const hands=mountHandIK(panel,()=>active,player);
 function clear(){serial++;exportButton.disabled=true;retarget.clear();sockets.clear();hands.clear();player.clear();if(helper){helper.removeFromParent();helper.geometry.dispose();helper.material.dispose();helper=null;}if(active){disposeImportedRig(active.root);active=null;}select.replaceChildren();out.textContent='Aucun modèle importé.';}
 function fields(){const bone=active?.bones[Number(select.value)];if(!bone)return;const pos=bone.position.toArray().map(n=>n.toFixed(3));out.textContent=active.bones.length+' os · '+active.skins.length+' skins · '+active.clips.length+' clips · Parent : '+(bone.parent?.name||'racine')+' · Position locale : '+pos.join(', ');}
 select.onchange=fields;panel.querySelector('button').onclick=clear;
 exportButton.onclick=async()=>{const rig=active;if(!rig)return;exportButton.disabled=true;player.clear();try{const raw=await exportImportedRig(rig);if(active!==rig)return;const url=URL.createObjectURL(new Blob([raw],{type:'model/gltf-binary'})),a=document.createElement('a');a.href=url;a.download='warlike-character.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);notify('GLB exporté avec armature et clips.');}catch(e){notify('Export : '+e.message)}finally{if(active===rig){player.bind(rig);exportButton.disabled=false;}}};
 input.onchange=async()=>{
  const file=input.files?.[0];input.value='';if(!file)return;const request=++serial;
  try{
   const next=await readImportedRig(file);
   if(request!==serial){disposeImportedRig(next.root);return;}
   clear();active=next;exportButton.disabled=false;setSpace('3d');scene.add(next.root);player.bind(next);helper=new THREE.SkeletonHelper(next.root);scene.add(helper);
   next.bones.forEach((b,i)=>select.add(new Option(b.name||'Bone '+i,String(i))));
   const box=new THREE.Box3().setFromObject(next.root);if(!box.isEmpty()){const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()).length();if(Number.isFinite(size)&&size>0){orbit.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(size,size*.5,size));camera.near=Math.max(.001,size/10000);camera.far=Math.max(100,size*10);camera.updateProjectionMatrix();orbit.update();}}
   sockets.bind(next);hands.bind(next);fields();notify('Armature importée en inspection : '+next.bones.length+' os.');
  }catch(error){if(request===serial)notify('Import armature : '+error.message);}
 };
 return {clear,setVisible(value){if(!value)player.pause();if(active)active.root.visible=value;if(helper)helper.visible=value;}};
}

 // Imported clip playback is isolated from the editable model and its timeline.
export function mountImportedClipPlayer(host){
 const panel=document.createElement('details');panel.innerHTML='<summary>Animations importées · Timeline</summary><label>Clip<select aria-label="Clip importé"></select></label><div class="tools"><button type="button">Lire</button><button type="button">Arrêter</button></div><label>Temps (s)<input type="range" min="0" max="0" step="0.001" value="0" aria-label="Temps du clip importé"></label><output role="status"></output><label>Vitesse<select aria-label="Vitesse du clip importé"><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></label><label><input type="checkbox" checked> Boucle</label>';
 host.append(panel);
 const [clips,speed]=panel.querySelectorAll('select'),[play,stop]=panel.querySelectorAll('button'),slider=panel.querySelector('input[type=range]'),loop=panel.querySelector('input[type=checkbox]'),status=panel.querySelector('output');
 let current=null,mixer=null,action=null,duration=0,running=false,frame=0,last=0;
 function pause(){running=false;cancelAnimationFrame(frame);frame=0;play.textContent='Lire';}
 function resetAction(){pause();if(mixer){mixer.stopAllAction();mixer.uncacheRoot(current.root);}action=null;mixer=null;duration=0;slider.value='0';slider.max='0';}
 function refresh(){slider.value=String(Math.min(duration,Math.max(0,action?.time||0)));status.textContent=Number(slider.value).toFixed(2)+' / '+duration.toFixed(2)+' s';}
 function controls(){const disabled=!action;play.disabled=disabled;stop.disabled=disabled;slider.disabled=disabled;speed.disabled=disabled;loop.disabled=disabled;clips.disabled=!clips.options.length;}
 function configureLoop(){if(action){action.setLoop(loop.checked?THREE.LoopRepeat:THREE.LoopOnce,loop.checked?Infinity:1);action.clampWhenFinished=true;}}
 function selectClip(){resetAction();const clip=current?.clips[Number(clips.value)];if(clip&&Number.isFinite(clip.duration)&&clip.duration>0&&clip.tracks.length){mixer=new THREE.AnimationMixer(current.root);action=mixer.clipAction(clip);duration=clip.duration;slider.max=String(duration);configureLoop();action.play();mixer.update(0);}controls();refresh();}
 function tick(now){if(!running||!action)return;mixer.update(Math.min(.1,Math.max(0,(now-last)/1000))*Number(speed.value));last=now;refresh();if(!loop.checked&&action.paused){pause();return;}frame=requestAnimationFrame(tick);}
 clips.onchange=selectClip;loop.onchange=configureLoop;
 play.onclick=()=>{if(!action)return;if(running){pause();return;}if(action.paused){action.reset().play();configureLoop();mixer.update(0);}running=true;play.textContent='Pause';last=performance.now();frame=requestAnimationFrame(tick);};
 stop.onclick=()=>{if(!action)return;pause();action.reset().play();configureLoop();mixer.update(0);refresh();};
 slider.oninput=()=>{if(!action)return;const t=Math.min(duration,Math.max(0,Number(slider.value)));pause();action.reset().play();action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;mixer.setTime(t);configureLoop();refresh();};
 function clear(){resetAction();current=null;clips.replaceChildren();controls();refresh();}
 function bind(rig){clear();current=rig;rig.clips.forEach((clip,i)=>{if(Number.isFinite(clip.duration)&&clip.duration>0&&clip.tracks.length)clips.add(new Option((clip.name||'Clip '+(i+1))+' · '+clip.duration.toFixed(2)+' s',String(i)));});if(clips.options.length)selectClip();else{controls();status.textContent='Aucun clip exploitable.';}}
 clear();return {bind,clear,pause,selected:()=>current?.clips[Number(clips.value)],select(index){if(current&&index>=0&&index<current.clips.length){clips.value=String(index);selectClip();}}};
}

function mountRetargetPanel(host,{getTarget,player,notify}){
 const panel=document.createElement('details');panel.innerHTML='<summary>Retargeting · Mixamo</summary><label>Source FBX / GLB<input type="file" accept=".fbx,.glb"></label><label>Clip source<select aria-label="Clip source retargeting"></select></label><button type="button" disabled>Transférer rotations</button><output role="status"></output><p>Le personnage ouvert est la cible. Rotations et translation du bassin optionnelle ; extraction Root Motion, doigts et autres translations exclus.</p>';host.append(panel);
 const input=panel.querySelector('input'),select=panel.querySelector('select'),button=panel.querySelector('button'),out=panel.querySelector('output');
 const mode=document.createElement('select');mode.setAttribute('aria-label','Mode de déplacement retargeting');for(const [v,n] of [['rotation','Rotations seules'],['in-place','In-Place · bassin vertical'],['pelvis','Déplacement du bassin']])mode.add(new Option(n,v));panel.append(mode);
 const lockLabel=document.createElement('label'),lock=document.createElement('input');lock.type='checkbox';lockLabel.append(lock,' Foot Lock expérimental');panel.append(lockLabel);
 let source=null,epoch=0;
 function clear(){epoch++;if(source)disposeImportedRig(source.root);source=null;select.replaceChildren();button.disabled=true;out.textContent='';}
 input.onchange=async()=>{const file=input.files?.[0];input.value='';if(!file)return;clear();const ticket=epoch;
  try{const next=await readImportedRig(file);if(ticket!==epoch){disposeImportedRig(next.root);return;}source=next;source.clips.forEach((clip,i)=>{if(Number.isFinite(clip.duration)&&clip.duration>0&&clip.duration<=60&&clip.tracks.length)select.add(new Option(clip.name||'Clip '+(i+1),String(i)));});button.disabled=!select.options.length||!getTarget();out.textContent=source.bones.length+' os source · '+select.options.length+' clips disponibles.';}catch(error){if(ticket===epoch)out.textContent=error.message;}
 };
 button.onclick=()=>{const target=getTarget();if(!source||!target||!select.options.length)return;try{
  const result=retargetRotationClip(source,target,source.clips[Number(select.value)],{motion:mode.value,footLock:lock.checked});
  let name=result.clip.name,i=2;while(target.clips.some(c=>c.name===name))name=result.clip.name+' '+i++;result.clip.name=name;
  player.clear();target.clips.push(result.clip);player.bind(target);out.textContent=result.mapped+' os transférés · '+name+' · sélectionner dans la Timeline.';notify('Clip transféré en mémoire.');
 }catch(error){out.textContent='Retargeting refusé : '+error.message;}};
 const batch=document.createElement('input');batch.type='file';batch.accept='.fbx,.glb';batch.multiple=true;batch.setAttribute('aria-label','Bibliothèque Mixamo · fichiers');panel.append(batch);
 const run=document.createElement('button');run.type='button';run.textContent='Retargeting par lots';run.disabled=true;panel.append(run);
 const search=document.createElement('input');search.placeholder='Rechercher une animation';search.setAttribute('aria-label','Rechercher une animation');panel.append(search);
 const list=document.createElement('ul');panel.append(list);
 let files=[],busy=false;
 function render(){list.replaceChildren();for(const f of files.filter(f=>f.name.toLowerCase().includes(search.value.toLowerCase()))){const li=document.createElement('li');li.textContent=f.name;list.append(li);}run.disabled=busy||!files.length||!getTarget();}
 batch.onchange=()=>{files=Array.from(batch.files||[]);batch.value='';if(files.length>150||files.reduce((n,f)=>n+f.size,0)>512*1024*1024){files=[];out.textContent='Limite : 150 fichiers et 512 Mo par lot.';}render();};
 search.oninput=render;
 run.onclick=async()=>{const target=getTarget();if(!target||busy)return;const ticket=epoch,selected=files.slice(),motion=mode.value,footLock=lock.checked,errors=[],pending=[];busy=true;render();try{
  for(const file of selected){if(ticket!==epoch||getTarget()!==target)return;let rig;
   try{rig=await readImportedRig(file);if(ticket!==epoch||getTarget()!==target)return;
    if(!rig.clips.length)throw Error('Aucun clip');
    for(const clip of rig.clips){try{if(pending.length>=256)throw Error('Limite de 256 clips');const result=retargetRotationClip(rig,target,clip,{motion,footLock});const base=file.name.replace(/\\.[^.]+$/,'')+' · '+result.clip.name;let name=base,i=2;while([...target.clips,...pending].some(c=>c.name===name))name=base+' '+i++;result.clip.name=name;pending.push(result.clip);}catch(e){errors.push(file.name+' / '+clip.name+': '+e.message);}}
   }catch(e){errors.push(file.name+': '+e.message);}finally{if(rig)disposeImportedRig(rig.root);}
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(ticket!==epoch||getTarget()!==target)return;
  if(pending.length){player.clear();target.clips.push(...pending);player.bind(target);}
  out.textContent=pending.length+' clips transférés · '+errors.length+' erreurs. '+errors.join(' | ');notify(pending.length+' clips transférés en mémoire.');
 }finally{busy=false;render();}};
 const library=document.createElement('details');library.innerHTML='<summary>Bibliothèque locale persistante</summary><p>Stockage privé dans ce navigateur, non synchronisé.</p><label>Catégorie<input aria-label="Catégorie bibliothèque" maxlength="80" value="Mixamo"></label><button type="button">Sauvegarder le lot</button><button type="button">Recharger la bibliothèque</button><label>Filtre catégorie<input aria-label="Filtre catégorie bibliothèque"></label><ul></ul><output role="status"></output>';panel.append(library);
 const [category,filter]=library.querySelectorAll('input'),[save,reload]=library.querySelectorAll('button'),entries=library.querySelector('ul'),status=library.querySelector('output');
 let records=[],working=false;
 async function transaction(mode,action){const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('warlike-mixamo-library',1);req.onupgradeneeded=()=>req.result.createObjectStore('sources',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Bibliothèque verrouillée'));});try{return await new Promise((resolve,reject)=>{const tx=db.transaction('sources',mode);let req;tx.oncomplete=()=>resolve(req?.result);tx.onabort=()=>reject(tx.error||Error('Transaction annulée'));tx.onerror=()=>reject(tx.error);try{req=action(tx.objectStore('sources'));}catch(e){tx.abort();reject(e);}});}finally{db.close();}}
 function showLibrary(){entries.replaceChildren();for(const record of records.filter(r=>r.category.toLowerCase().includes(filter.value.toLowerCase()))){const li=document.createElement('li');li.textContent=record.category+' · '+record.name+' · '+Math.ceil(record.blob.size/1024)+' Ko ';const add=document.createElement('button');add.type='button';add.textContent='Ajouter au lot';add.onclick=()=>{if(busy)return;const next=[...files,new File([record.blob],record.name)];if(next.length>150||next.reduce((n,f)=>n+f.size,0)>512*1024*1024){status.textContent='Limite du lot atteinte.';return;}files=next;render();status.textContent='Source ajoutée au lot.';};const del=document.createElement('button');del.type='button';del.textContent='Supprimer';del.onclick=()=>perform(async()=>{if(!confirm('Supprimer cette source locale ?'))return;await transaction('readwrite',store=>store.delete(record.id));await refreshLibrary();});li.append(add,del);entries.append(li);}}
 async function refreshLibrary(){records=await transaction('readonly',store=>store.getAll());showLibrary();status.textContent=records.length+' sources locales.';}
 async function perform(action){if(working)return;working=true;save.disabled=reload.disabled=true;try{await action();}catch(e){status.textContent='Bibliothèque : '+e.message;}finally{working=false;save.disabled=reload.disabled=false;}}
 save.onclick=()=>perform(async()=>{const selected=files.slice(),tag=category.value.trim()||'Mixamo';if(!selected.length)throw Error('Lot vide.');const additions=[];for(const file of selected){if(!/\\.(fbx|glb)$/i.test(file.name)||file.size>64*1024*1024)throw Error('Source invalide : '+file.name);const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());const id=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');additions.push({id,name:file.name,category:tag,blob:file});}await transaction('readwrite',store=>{for(const item of additions)store.put(item);});await refreshLibrary();});
 reload.onclick=()=>perform(refreshLibrary);filter.oninput=showLibrary;library.addEventListener('toggle',()=>{if(library.open)perform(refreshLibrary);});
 return {clear(){clear();files=[];render();}};
}

 // Caller stops preview before exporting. Original hierarchy and bind matrices
 // are preserved; skeleton helpers and unrelated workspace objects are excluded.
export async function exportImportedRig(rig){
 if(!rig?.root||!rig.skins?.length)throw Error('Personnage skinné requis.');
 const clips=rig.clips||[];
 if(clips.some(c=>!Number.isFinite(c.duration)||c.duration<=0||!c.tracks.length))throw Error('Clip invalide.');
 const raw=await new GLTFExporter().parseAsync(rig.root,{binary:true,onlyVisible:false,animations:clips});
 const v=new DataView(raw);
 if(raw.byteLength<20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==raw.byteLength||v.getUint32(16,true)!==0x4e4f534a||v.getUint32(12,true)>raw.byteLength-20)throw Error('GLB exporté invalide.');
 const doc=JSON.parse(new TextDecoder().decode(raw.slice(20,20+v.getUint32(12,true))));
 if(!doc.skins?.length||!doc.meshes?.length||(doc.animations?.length||0)!==clips.length||doc.buffers?.some(b=>b.uri)||doc.images?.some(b=>b.uri))throw Error('Export incomplet : skins, clips ou ressources manquants.');
 return raw;
}

 
// Generic attachment nodes follow animated bones and are exported as GLB extras.
function mountAccessorySockets(host,getRig,notify){
 const panel=document.createElement('details');panel.innerHTML='<summary>Accessoires · Sockets</summary><label>Os<select aria-label="Os socket"></select></label><label>Nom<input maxlength="80" value="Accessory"></label><label>Position locale X Y Z<input value="0,0,0"></label><label>Rotation locale XYZ (degrés)<input value="0,0,0"></label><button type="button">Créer socket</button><ul></ul><output role="status"></output>';host.append(panel);
 const bones=panel.querySelector('select'),[name,position,rotation]=panel.querySelectorAll('input'),create=panel.querySelector('button'),list=panel.querySelector('ul'),out=panel.querySelector('output');
 let nodes=[];
 function vec(text){const v=text.split(',').map(Number);if(v.length!==3||text.split(',').some(x=>!x.trim())||!v.every(Number.isFinite)||v.some(x=>Math.abs(x)>1e5))throw Error('Trois valeurs numériques requises.');return v;}
 let generation=0;
 function render(){list.replaceChildren();for(const node of nodes){
  const li=document.createElement('li');li.textContent=node.name+' · '+node.parent.name+' ';
  const edit=document.createElement('button');edit.type='button';edit.textContent='Appliquer XYZ';edit.onclick=()=>{try{const p=vec(position.value),q=vec(rotation.value).map(x=>x*Math.PI/180);node.position.set(...p);node.rotation.set(...q);out.textContent='Socket ajusté.';}catch(e){out.textContent=e.message;}};
  const load=document.createElement('input');load.type='file';load.accept='.glb';load.setAttribute('aria-label','Accessoire GLB '+node.name);
  load.onchange=async()=>{const file=load.files?.[0];load.value='';if(!file)return;const ticket=generation,rig=getRig();load.disabled=true;let model;
   try{model=await readStaticAccessory(file);if(ticket!==generation||getRig()!==rig||!nodes.includes(node))return;
    for(const child of [...node.children])if(child.userData?.warlikeAccessory===true)disposeImportedRig(child);
    model.userData.warlikeAccessory=true;node.add(model);model=null;out.textContent='Accessoire attaché : '+file.name;notify(out.textContent);
   }catch(e){if(ticket===generation)out.textContent=e.message;}finally{if(model)disposeImportedRig(model);load.disabled=false;}};
  const remove=document.createElement('button');remove.type='button';remove.textContent='Retirer accessoire';remove.onclick=()=>{for(const child of [...node.children])if(child.userData?.warlikeAccessory===true)disposeImportedRig(child);};
  const del=document.createElement('button');del.type='button';del.textContent='Supprimer socket';del.onclick=()=>{disposeImportedRig(node);nodes=nodes.filter(n=>n!==node);render();};li.append(edit,load,remove,del);list.append(li);
 }create.disabled=!bones.options.length;}
 function clear(){generation++;nodes=[];bones.replaceChildren();out.textContent='';render();}
 function bind(rig){clear();rig.bones.forEach((b,i)=>bones.add(new Option(b.name||'Bone '+i,String(i))));try{const hands=mapHumanoidBones(rig.bones);bones.value=String(rig.bones.indexOf(hands.get('righthand')));}catch{}rig.root.traverse(o=>{if(o.userData?.warlikeSocket===true&&o.parent?.isBone)nodes.push(o);});render();}
 create.onclick=()=>{try{const rig=getRig(),bone=rig?.bones[Number(bones.value)];if(!bone)throw Error('Os absent.');const label=name.value.trim();if(!label||nodes.some(n=>n.name===label))throw Error('Nom vide ou déjà utilisé.');if(nodes.length>=64)throw Error('64 sockets maximum.');const p=vec(position.value),q=vec(rotation.value).map(x=>x*Math.PI/180);const node=new THREE.Object3D();node.name=label;node.userData.warlikeSocket=true;node.position.set(...p);node.rotation.set(...q);bone.add(node);nodes.push(node);render();out.textContent='Socket créé : '+label;notify(out.textContent);}catch(e){out.textContent=e.message;}};
 clear();return {clear,bind};
}

 
// Static, self-contained GLB accessories only; no external resource requests.
export async function readStaticAccessory(file){
 if(!file||!file.name.toLowerCase().endsWith('.glb')||file.size>32*1024*1024)throw Error('Accessoire GLB de 32 Mo maximum requis.');
 const raw=await file.arrayBuffer(),v=new DataView(raw);
 if(raw.byteLength<20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==raw.byteLength||v.getUint32(16,true)!==0x4e4f534a||v.getUint32(12,true)>raw.byteLength-20)throw Error('GLB v2 invalide.');
 const doc=JSON.parse(new TextDecoder().decode(raw.slice(20,20+v.getUint32(12,true))));
 if(doc.buffers?.some(b=>b.uri)||doc.images?.some(b=>b.uri)||doc.skins?.length||doc.animations?.length||!doc.meshes?.length)throw Error('GLB statique autonome requis.');
 const manager=new THREE.LoadingManager();manager.setURLModifier(url=>{if(/^(blob:|data:)/i.test(url))return url;throw Error('Ressource externe refusée.');});
 const loaded=await new GLTFLoader(manager).parseAsync(raw,'');
 let meshes=0;loaded.scene.traverse(o=>{if(o.isMesh)meshes++;});
 if(!meshes){disposeImportedRig(loaded.scene);throw Error('Accessoire sans mesh.');}
 return loaded.scene;
}


function mountHandIK(host,getRig,player){
 const panel=document.createElement('details');panel.innerHTML='<summary>Hand IK · Correction de pose</summary><label>Main<select><option value="left">Gauche</option><option value="right">Droite</option></select></label><label>Cible XYZ (repère personnage)<input value="0,0,0"></label><label>Correction maximale bras (°)<input type="number" min="0" max="180" value="45"></label><label>Correction maximale avant-bras (°)<input type="number" min="0" max="180" value="60"></label><button type="button" disabled>Capturer position actuelle</button><button type="button" disabled>Générer clip corrigé</button><output role="status"></output><p>Utilise le clip sélectionné dans la Timeline. Limites relatives à la pose initiale, pas des limites anatomiques.</p>';host.append(panel);
 const side=panel.querySelector('select'),[goal,upper,lower]=panel.querySelectorAll('input'),[capture,bake]=panel.querySelectorAll('button'),out=panel.querySelector('output');
 capture.onclick=()=>{try{const rig=getRig();if(!rig)return;player.pause();const hand=mapHumanoidBones(rig.bones).get(side.value+'hand');rig.root.updateMatrixWorld(true);goal.value=rig.root.worldToLocal(hand.getWorldPosition(new THREE.Vector3())).toArray().map(n=>n.toFixed(5)).join(',');}catch(e){out.textContent=e.message;}};
 bake.onclick=()=>{const rig=getRig(),clip=player.selected();if(!rig||!clip){out.textContent='Sélectionner un clip dans la Timeline.';return;}try{const parts=goal.value.split(',');if(parts.some(x=>!x.trim())||!upper.value||!lower.value)throw Error('Paramètres incomplets.');player.clear();const result=bakeHandIK(rig,clip,{side:side.value,goal:parts.map(Number),upperLimit:Number(upper.value),lowerLimit:Number(lower.value)});const base=result.clip.name;let i=2;while(rig.clips.some(c=>c.name===result.clip.name))result.clip.name=base+' '+i++;rig.clips.push(result.clip);out.textContent='Clip généré · erreur maximale (unités locales) : '+result.maxError.toFixed(4);player.bind(rig);player.select(rig.clips.length-1);}catch(e){out.textContent=e.message;player.bind(rig);}};
 return {clear(){capture.disabled=bake.disabled=true;out.textContent='';},bind(){capture.disabled=bake.disabled=false;}};
}
