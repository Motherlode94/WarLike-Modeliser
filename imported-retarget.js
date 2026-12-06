import * as THREE from 'three';

// Humanoid rotation retargeting with optional pelvis translation. Root extraction,
// non-pelvis translations, scale and fingers are not transferred.
const slots=['hips','spine','spine1','spine2','neck','head',...['left','right'].flatMap(s=>['shoulder','arm','forearm','hand','upleg','leg','foot','toebase'].map(n=>s+n))];
const required=['hips','spine','head',...['left','right'].flatMap(s=>['arm','forearm','hand','upleg','leg','foot'].map(n=>s+n))];
const normalize=name=>String(name).toLowerCase().replace(/^mixamorig\d*[:_. -]*/,'').replace(/[^a-z0-9]/g,'');
const aliases={pelvis:'hips',chest:'spine1',upperchest:'spine2'};
for(const side of ['left','right'])for(const [a,b] of [['upperarm','arm'],['lowerarm','forearm'],['thigh','upleg'],['lowerleg','leg'],['toes','toebase']])aliases[side+a]=side+b;
export function mapHumanoidBones(bones){
 const map=new Map();
 for(const bone of bones){
  const key=normalize(bone.name),slot=aliases[key]||key;if(!slots.includes(slot))continue;
  if(map.has(slot))throw Error('Correspondance ambiguë : '+slot);
  map.set(slot,bone);
 }
 const missing=required.filter(slot=>!map.has(slot));
 if(missing.length)throw Error('Os humanoïdes manquants : '+missing.join(', '));
 return map;
}
const finiteQuaternion=q=>q.toArray().every(Number.isFinite)&&q.lengthSq()>1e-10;
export function captureRetargetRest(rig){
 rig.root.updateMatrixWorld(true);
 return new Map(rig.bones.map(b=>[b.uuid,{local:b.quaternion.clone(),world:b.getWorldQuaternion(new THREE.Quaternion()),position:b.position.clone(),worldPosition:b.getWorldPosition(new THREE.Vector3()),parentMatrix:b.parent?.matrixWorld.clone()||new THREE.Matrix4()}]));
}
export function retargetRotationClip(source,target,clip,{fps=30,motion='rotation',scale='auto'}={}){
 if(!clip||!Number.isFinite(clip.duration)||clip.duration<=0||clip.duration>60||!Number.isInteger(fps)||fps<1||fps>60)throw Error('Clip ou fréquence invalide (60 s maximum).');
 const from=mapHumanoidBones(source.bones),to=mapHumanoidBones(target.bones);
 if(!target.skins.length)throw Error('Personnage cible skinné requis.');
 if(!source.rest||!target.rest)throw Error('Pose de repos non enregistrée.');
 const pairs=[...from].filter(([slot])=>to.has(slot)).map(([slot,b])=>({source:b,target:to.get(slot),values:[]}));
 if(!['rotation','in-place','pelvis'].includes(motion))throw Error('Mode de déplacement invalide.');
 const sh=from.get('hips'),th=to.get('hips'),positions=[];
 let ratio=1,first=null;
 const sr=source.rest.get(sh.uuid),tr=target.rest.get(th.uuid);
 if(motion!=='rotation'){
  const height=(map,rest)=>rest.get(map.get('head').uuid).worldPosition.distanceTo(rest.get(map.get('leftfoot').uuid).worldPosition);
  const a=height(from,source.rest),b=height(to,target.rest);
  ratio=scale==='auto'?b/a:Number(scale);
  if(!Number.isFinite(ratio)||ratio<=0||ratio>1000||!sr?.parentMatrix||!tr?.parentMatrix||Math.abs(tr.parentMatrix.determinant())<1e-20)throw Error('Proportions ou pose de repos invalides.');
 }
 // Sample source on its own isolated hierarchy; restore all source transforms.
 const saved=[];source.root.traverse(o=>saved.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]));
 const mixer=new THREE.AnimationMixer(source.root),times=[];
 try{
  const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
  const steps=Math.ceil(clip.duration*fps);
  for(let i=0;i<=steps;i++){
   const time=clip.duration*i/steps;times.push(time);mixer.setTime(time);source.root.updateMatrixWorld(true);
   if(motion!=='rotation'){
    const delta=sh.position.clone().sub(sr.position);
    delta.applyMatrix3(new THREE.Matrix3().setFromMatrix4(sr.parentMatrix)).multiplyScalar(ratio);
    if(!first)first=delta.clone();
    if(motion==='in-place'){delta.x=first.x;delta.z=first.z;}
    delta.applyMatrix3(new THREE.Matrix3().setFromMatrix4(tr.parentMatrix.clone().invert())).add(tr.position);
    if(!delta.toArray().every(Number.isFinite))throw Error('Translation invalide.');
    positions.push(...delta.toArray());
   }
   for(const pair of pairs){
    const a=source.rest.get(pair.source.uuid),b=target.rest.get(pair.target.uuid),q=pair.source.quaternion;
    if(!a||!b||![a.local,a.world,b.local,b.world,q].every(finiteQuaternion))throw Error('Rotation invalide.');
    // Express local pose delta in the target bone's rest coordinate frame.
    const basis=b.world.clone().invert().multiply(a.world);
    const delta=a.local.clone().invert().multiply(q);
    const result=b.local.clone().multiply(basis.clone().multiply(delta).multiply(basis.clone().invert())).normalize();
    if(!finiteQuaternion(result))throw Error('Rotation transférée invalide.');
    pair.values.push(...result.toArray());
   }
  }
  const tracks=pairs.map(p=>new THREE.QuaternionKeyframeTrack(p.target.uuid+'.quaternion',times,p.values));
  if(motion!=='rotation')tracks.push(new THREE.VectorKeyframeTrack(th.uuid+'.position',times,positions));
  return {clip:new THREE.AnimationClip((clip.name||'Animation')+' · retarget'+(motion==='rotation'?'':' · '+motion),clip.duration,tracks),mapped:pairs.length};
 }finally{
  mixer.stopAllAction();mixer.uncacheRoot(source.root);
  for(const [o,p,q,s] of saved){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s);}
  source.root.updateMatrixWorld(true);
 }
}
