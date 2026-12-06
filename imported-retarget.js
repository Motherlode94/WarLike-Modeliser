import * as THREE from 'three';

// Conservative Mixamo-compatible rotation retargeting. Translation, root motion,
// scale, fingers and unmatched bones are deliberately not transferred.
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
 return new Map(rig.bones.map(b=>[b.uuid,{local:b.quaternion.clone(),world:b.getWorldQuaternion(new THREE.Quaternion())}]));
}
export function retargetRotationClip(source,target,clip,{fps=30}={}){
 if(!clip||!Number.isFinite(clip.duration)||clip.duration<=0||clip.duration>60||!Number.isInteger(fps)||fps<1||fps>60)throw Error('Clip ou fréquence invalide (60 s maximum).');
 const from=mapHumanoidBones(source.bones),to=mapHumanoidBones(target.bones);
 if(!target.skins.length)throw Error('Personnage cible skinné requis.');
 if(!source.rest||!target.rest)throw Error('Pose de repos non enregistrée.');
 const pairs=[...from].filter(([slot])=>to.has(slot)).map(([slot,b])=>({source:b,target:to.get(slot),values:[]}));
 // Sample source on its own isolated hierarchy; restore all source transforms.
 const saved=[];source.root.traverse(o=>saved.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]));
 const mixer=new THREE.AnimationMixer(source.root),times=[];
 try{
  const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
  const steps=Math.ceil(clip.duration*fps);
  for(let i=0;i<=steps;i++){
   const time=clip.duration*i/steps;times.push(time);mixer.setTime(time);source.root.updateMatrixWorld(true);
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
  return {clip:new THREE.AnimationClip((clip.name||'Animation')+' · retarget',clip.duration,tracks),mapped:pairs.length};
 }finally{
  mixer.stopAllAction();mixer.uncacheRoot(source.root);
  for(const [o,p,q,s] of saved){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s);}
  source.root.updateMatrixWorld(true);
 }
}
