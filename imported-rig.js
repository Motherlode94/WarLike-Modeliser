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
  return {root,clips,bones,skins};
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
 let active=null,helper=null,serial=0;
 function clear(){serial++;if(helper){helper.removeFromParent();helper.geometry.dispose();helper.material.dispose();helper=null;}if(active){disposeImportedRig(active.root);active=null;}select.replaceChildren();out.textContent='Aucun modèle importé.';}
 function fields(){const bone=active?.bones[Number(select.value)];if(!bone)return;const pos=bone.position.toArray().map(n=>n.toFixed(3));out.textContent=active.bones.length+' os · '+active.skins.length+' skins · '+active.clips.length+' clips · Parent : '+(bone.parent?.name||'racine')+' · Position locale : '+pos.join(', ');}
 select.onchange=fields;panel.querySelector('button').onclick=clear;
 input.onchange=async()=>{
  const file=input.files?.[0];input.value='';if(!file)return;const request=++serial;
  try{
   const next=await readImportedRig(file);
   if(request!==serial){disposeImportedRig(next.root);return;}
   clear();active=next;setSpace('3d');scene.add(next.root);helper=new THREE.SkeletonHelper(next.root);scene.add(helper);
   next.bones.forEach((b,i)=>select.add(new Option(b.name||'Bone '+i,String(i))));
   const box=new THREE.Box3().setFromObject(next.root);if(!box.isEmpty()){const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()).length();if(Number.isFinite(size)&&size>0){orbit.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(size,size*.5,size));camera.near=Math.max(.001,size/10000);camera.far=Math.max(100,size*10);camera.updateProjectionMatrix();orbit.update();}}
   fields();notify('Armature importée en inspection : '+next.bones.length+' os.');
  }catch(error){if(request===serial)notify('Import armature : '+error.message);}
 };
 return {clear,setVisible(value){if(active)active.root.visible=value;if(helper)helper.visible=value;}};
}
