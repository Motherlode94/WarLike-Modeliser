import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {disposeImportedRig} from './imported-rig.js';
const STORE='https://warlike-asset-stores.pages.dev';
const MAX=64*1024*1024,DB='warlike-modeliser-variants-v1';
export function storeAssetUrl(value,extension='.glb'){
 const url=new URL(value,STORE+'/');
 if(url.origin!==STORE||!url.pathname.startsWith('/assets/free/')||!url.pathname.toLowerCase().endsWith(extension)||url.username||url.password||url.hash)throw Error('Adresse de la boutique non autorisée.');
 const query=[...url.searchParams];if(query.length&&(extension!=='.glb'||query.length!==1||query[0][0]!=='v'||!/^[a-f0-9]{64}$/i.test(query[0][1])))throw Error('Version SHA-256 invalide.');
 return url.href;
}
async function fetchBounded(address,max,signal){
 const response=await fetch(address,{mode:'cors',credentials:'omit',redirect:'error',signal});
 if(!response.ok)throw Error('Boutique : HTTP '+response.status);
 if(Number(response.headers.get('content-length'))>max)throw Error('Fichier trop volumineux.');
 const reader=response.body?.getReader();
 if(!reader){const raw=await response.arrayBuffer();if(raw.byteLength>max)throw Error('Fichier trop volumineux.');return raw}
 const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error('Fichier trop volumineux.')}chunks.push(value)}}
 finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}return bytes.buffer;
}
export function inspectVariantGlb(raw){
 const v=new DataView(raw);
 if(raw.byteLength<20||raw.byteLength>MAX||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==raw.byteLength||v.getUint32(16,true)!==0x4e4f534a||v.getUint32(12,true)>raw.byteLength-20)throw Error('GLB v2 invalide.');
 const doc=JSON.parse(new TextDecoder().decode(raw.slice(20,20+v.getUint32(12,true))));
 if(doc.buffers?.some(b=>b.uri)||doc.images?.some(b=>b.uri)||!doc.meshes?.length)throw Error('GLB autonome avec maillage requis.');
 return doc;
}
async function parse(raw){
 const doc=inspectVariantGlb(raw),manager=new THREE.LoadingManager();
 manager.setURLModifier(url=>{if(/^(blob:|data:)/i.test(url))return url;throw Error('Ressource externe refusée.')});
 const data=await new GLTFLoader(manager).parseAsync(raw,'');
 return {root:data.scene,clips:data.animations,skinCount:doc.skins?.length||0};
}
async function storage(mode,operation){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('variants',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Bibliothèque verrouillée.'))});
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('variants',mode);let req;tx.oncomplete=()=>resolve(req?.result);tx.onabort=()=>reject(tx.error||Error('Transaction annulée.'));tx.onerror=()=>reject(tx.error);try{req=operation(tx.objectStore('variants'))}catch(e){tx.abort();reject(e)}})}finally{db.close()}
}
export async function serializeVariant(session){
 const raw=await new GLTFExporter().parseAsync(session.root,{binary:true,onlyVisible:false,animations:session.clips});
 const doc=inspectVariantGlb(raw);
 if((doc.animations?.length||0)!==session.clips.length||(session.skinCount>0&&!doc.skins?.length))throw Error('Export refusé : perte de clips ou de skins.');
 return raw;
}
export function mountStoreVariants({scene,camera,orbit,setSpace,notify}){
 const panel=document.createElement('details');panel.className='store-variant-panel';panel.innerHTML='<summary>Asset Store · Variantes 3D</summary><p>Ouvrir une copie du modèle sans fichier manuel. Les originaux ne sont jamais modifiés.</p><button data-a="catalog" class="full">Charger le catalogue Originals</button><label>Rechercher<input data-a="search" type="search"></label><label>Modèle<select data-a="models"></select></label><button data-a="open" class="full">Ouvrir le modèle choisi</button><label>URL GLB de la boutique<input data-a="url" type="url"></label><button data-a="urlOpen" class="full">Ouvrir depuis URL</button><fieldset data-a="edit" disabled><legend>Personnalisation</legend><label>Nom de variante<input data-a="name" maxlength="80"></label><label>Pièce / matériau<select data-a="materials"></select></label><label>Couleur<input data-a="color" type="color"></label><label>Rugosité<input data-a="rough" type="range" min="0" max="1" step=".01"></label><label>Métallique<input data-a="metal" type="range" min="0" max="1" step=".01"></label><button data-a="apply" type="button">Appliquer le matériau</button><label>Parent de l’accessoire<select data-a="parent"></select></label><label>Forme<select data-a="shape"><option value="box">Plaque / cube</option><option value="sphere">Sphère</option><option value="cylinder">Cylindre</option><option value="cone">Cône</option></select></label><button data-a="add" type="button">Ajouter une pièce</button><label>Accessoire créé<select data-a="parts"></select></label><label>Position locale XYZ<input data-a="position" value="0,0,0"></label><label>Rotation XYZ (degrés)<input data-a="rotation" value="0,0,0"></label><label>Échelle XYZ<input data-a="scale" value="1,1,1"></label><button data-a="transform" type="button">Appliquer le placement</button><button data-a="remove" type="button">Retirer la pièce</button><button data-a="save" class="full" type="button">Enregistrer une variante locale</button><button data-a="export" class="full" type="button">Exporter GLB (facultatif)</button></fieldset><button data-a="reload" class="full">Actualiser mes variantes</button><select data-a="saved" aria-label="Variantes locales"></select><button data-a="reopen" class="full">Rouvrir une variante</button><button data-a="close" class="full">Fermer le mode Variantes</button><output role="status"></output>';
 document.getElementById('nativeModelTools').append(panel);
 const q=name=>panel.querySelector('[data-a="'+name+'"]'),out=panel.querySelector('output');
 let active=null,rows=[],materials=[],parents=[],parts=[],records=[],ticket=0,controller=null,busy=false;
 const say=message=>{out.textContent=message;notify(message)};
 const option=(select,text,value)=>select.add(new Option(text,value));
 const guarded=async action=>{if(busy)return;busy=true;try{await action()}catch(error){say(error.message)}finally{busy=false}};
 function refreshCatalog(){const search=q('search').value.toLowerCase();q('models').replaceChildren();for(const row of rows.filter(r=>(r.name+' '+r.id).toLowerCase().includes(search)).slice(0,500))option(q('models'),row.name,row.id)}
 function refreshParts(){q('parts').replaceChildren();parts=parts.filter(p=>p.parent);parts.forEach((p,i)=>option(q('parts'),p.name,String(i)))}
 function refreshModel(){
  materials=[];parents=[];parts=[];q('materials').replaceChildren();q('parent').replaceChildren();
  if(!active)return;
  active.root.traverse(node=>{if(node===active.root||node.isMesh||node.isBone||node.isGroup||node.isObject3D){parents.push(node);option(q('parent'),node.name||node.type,String(parents.length-1))}
   if(node.userData?.warlikeVariantPart)parts.push(node);
   if(node.isMesh){const list=Array.isArray(node.material)?node.material:[node.material];list.forEach((material,index)=>{if(material?.color){materials.push({node,index,material});option(q('materials'),(node.name||'Mesh')+' · '+(material.name||'Matériau '+(index+1)),String(materials.length-1))}})}
  });
  refreshParts();syncMaterial();
 }
 function syncMaterial(){const m=materials[Number(q('materials').value)]?.material;if(!m)return;q('color').value='#'+m.color.getHexString();q('rough').value=String(m.roughness??.65);q('metal').value=String(m.metalness??0)}
 function fit(){const box=new THREE.Box3().setFromObject(active.root);if(box.isEmpty())return;const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()).length();if(!Number.isFinite(size)||size<=0)return;orbit.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(size,size*.6,size));camera.near=Math.max(.001,size/10000);camera.far=Math.max(100,size*10);camera.updateProjectionMatrix();orbit.update()}
 async function open(raw,source,name,id=null,request=ticket){
  const next=await parse(raw);if(request!==ticket){disposeImportedRig(next.root);return}
  if(active)disposeImportedRig(active.root);
  active={...next,source,id};scene.add(next.root);q('edit').disabled=false;q('name').value=name;refreshModel();setSpace('3d');fit();say('Copie ouverte : '+name+' · '+next.clips.length+' clips.');
 }
 function close(){ticket++;controller?.abort();if(active)disposeImportedRig(active.root);active=null;q('edit').disabled=true;setSpace('3d');say('Mode Variantes fermé.')}
 async function openRemote(row){
  if(active&&!confirm('Remplacer la copie ouverte ? Les changements non enregistrés seront perdus.'))return;
  const request=++ticket;controller?.abort();controller=new AbortController();
  const sourceUrl=new URL(storeAssetUrl(row.url)),pinned=sourceUrl.searchParams.get('v');
  if(row.sha256&&!/^[a-f0-9]{64}$/i.test(row.sha256))throw Error('Empreinte du catalogue invalide.');
  const expected=(row.sha256||pinned||'').toLowerCase();
  if(pinned&&pinned.toLowerCase()!==expected)throw Error('Version et catalogue incompatibles.');
  if(expected)sourceUrl.searchParams.set('v',expected);
  const url=sourceUrl.href,raw=await fetchBounded(url,MAX,controller.signal);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
  if(expected&&expected!==digest)throw Error('Empreinte SHA-256 différente du catalogue.');
  await open(raw,{url,id:row.id||null,license:row.license||'À vérifier',sha256:digest},(row.name||'Modèle')+' - variante',null,request);
 }
 q('catalog').onclick=()=>guarded(async()=>{const raw=await fetchBounded(storeAssetUrl('/assets/free/warlike-originals/models.json','.json'),8*1024*1024);const data=JSON.parse(new TextDecoder().decode(raw));if(!Array.isArray(data))throw Error('Catalogue invalide.');rows=data.filter(r=>r?.id&&r.name&&r.url).map(r=>{const variant=r.variants?.find(v=>v.level==='lod0'&&v.compression==='none');return {...r,url:variant?.url||r.url,sha256:variant?.sha256||r.variants?.find(v=>v.url===r.url)?.sha256}});refreshCatalog();say(rows.length+' modèles disponibles.')});
 q('search').oninput=refreshCatalog;
 q('open').onclick=()=>guarded(async()=>{const row=rows.find(r=>r.id===q('models').value);if(!row)throw Error('Sélectionne un modèle.');await openRemote(row)});
 q('urlOpen').onclick=()=>guarded(async()=>{const url=storeAssetUrl(q('url').value.trim());await openRemote({url,name:decodeURIComponent(new URL(url).pathname.split('/').pop()).replace(/\.glb$/i,'')})});
 q('materials').onchange=syncMaterial;
 q('apply').onclick=()=>{const m=materials[Number(q('materials').value)]?.material;if(!active||!m||busy)return;m.color.set(q('color').value);if('roughness'in m)m.roughness=Number(q('rough').value);if('metalness'in m)m.metalness=Number(q('metal').value);m.needsUpdate=true;say('Matériau appliqué à la copie (slots partagés inclus).')};
 q('add').onclick=()=>{if(!active||busy||parts.length>=128)return;const parent=parents[Number(q('parent').value)];if(!parent)return;const geometries={box:()=>new THREE.BoxGeometry(1,1,1),sphere:()=>new THREE.SphereGeometry(.5,16,12),cylinder:()=>new THREE.CylinderGeometry(.5,.5,1,16),cone:()=>new THREE.ConeGeometry(.5,1,16)};const node=new THREE.Mesh(geometries[q('shape').value](),new THREE.MeshStandardMaterial({color:q('color').value,roughness:.65}));node.name='Accessoire '+crypto.randomUUID().slice(0,8);node.userData.warlikeVariantPart=true;node.scale.setScalar(.1);parent.add(node);refreshModel();q('parts').value=String(parts.indexOf(node));q('parts').onchange();say('Accessoire ajouté au parent sélectionné.')};
 function vec(key){const v=q(key).value.split(',').map(s=>s.trim());if(v.length!==3||v.some(x=>!x||!Number.isFinite(Number(x))||Math.abs(Number(x))>100000))throw Error('Trois valeurs XYZ requises.');return v.map(Number)}
 q('transform').onclick=()=>{try{if(busy)return;const p=parts[Number(q('parts').value)];if(!p)return;const a=vec('position'),b=vec('rotation'),c=vec('scale');if(c.some(n=>n<=0))throw Error('Échelle positive requise.');p.position.set(...a);p.rotation.set(...b.map(n=>n*Math.PI/180));p.scale.set(...c);say('Placement appliqué.')}catch(e){say(e.message)}};
 q('parts').onchange=()=>{const p=parts[Number(q('parts').value)];if(p){q('position').value=p.position.toArray().join(',');q('rotation').value=p.rotation.toArray().slice(0,3).map(n=>n*180/Math.PI).join(',');q('scale').value=p.scale.toArray().join(',')}};
 q('remove').onclick=()=>{if(busy)return;const p=parts[Number(q('parts').value)];if(p){disposeImportedRig(p);refreshModel();say('Accessoire retiré.')}};
 async function listSaved(){records=await storage('readonly',s=>s.getAll());q('saved').replaceChildren();for(const record of records)option(q('saved'),record.name,record.id)}
 q('reload').onclick=()=>guarded(listSaved);
 q('save').onclick=()=>guarded(async()=>{if(!active)return;const current=active,raw=await serializeVariant(current);if(active!==current)return;const id=crypto.randomUUID(),name=q('name').value.trim()||'Variante';await storage('readwrite',s=>s.add({id,name,source:current.source,blob:new Blob([raw],{type:'model/gltf-binary'}),createdAt:Date.now()}));await listSaved();q('saved').value=id;say('Nouvelle variante enregistrée localement : '+name)});
 q('reopen').onclick=()=>guarded(async()=>{if(active&&!confirm('Remplacer la copie ouverte ? Les changements non enregistrés seront perdus.'))return;const r=records.find(x=>x.id===q('saved').value);if(!r)throw Error('Sélectionne une variante.');await open(await r.blob.arrayBuffer(),r.source,r.name,r.id,++ticket)});
 q('export').onclick=()=>guarded(async()=>{if(!active)return;const current=active,raw=await serializeVariant(current);if(active!==current)return;const url=URL.createObjectURL(new Blob([raw],{type:'model/gltf-binary'})),a=document.createElement('a');a.href=url;a.download=(q('name').value.trim()||'variante').replace(/[^a-z0-9_-]/gi,'_')+'.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);say('Variante exportée.')});
 q('close').onclick=()=>{if(active&&!confirm('Fermer la copie ouverte ? Enregistre une variante pour conserver tes changements.'))return;close()};
 return {active:()=>!!active,setVisible(value){if(active)active.root.visible=value}};
}
