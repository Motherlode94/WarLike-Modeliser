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
export function retargetRotationClip(source,target,clip,{fps=30,motion='rotation',scale='auto',footLock=false}={}){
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
    if(pair.values.length&&result.dot(new THREE.Quaternion().fromArray(pair.values,pair.values.length-4))<0)result.set(-result.x,-result.y,-result.z,-result.w);
    pair.values.push(...result.toArray());
   }
  }
  const tracks=pairs.map(p=>new THREE.QuaternionKeyframeTrack(p.target.uuid+'.quaternion',times,p.values));
  if(motion!=='rotation')tracks.push(new THREE.VectorKeyframeTrack(th.uuid+'.position',times,positions));
  const output=new THREE.AnimationClip((clip.name||'Animation')+' · retarget'+(motion==='rotation'?'':' · '+motion),clip.duration,tracks);
  return {clip:footLock?correctFootSlide(target,output,times):output,mapped:pairs.length};
 }finally{
  mixer.stopAllAction();mixer.uncacheRoot(source.root);
  for(const [o,p,q,s] of saved){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s);}
  source.root.updateMatrixWorld(true);
 }
}

 
// Offline, optional contact heuristic: bake two-joint CCD corrections into a new clip.
export function correctFootSlide(rig,clip,times){
 const map=mapHumanoidBones(rig.bones),root=rig.root;
 const saved=[];root.traverse(o=>saved.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]));
 const chains=['left','right'].map(side=>({upper:map.get(side+'upleg'),lower:map.get(side+'leg'),foot:map.get(side+'foot'),samples:[],anchor:null,values:[[],[],[]]}));
 const mixer=new THREE.AnimationMixer(root);
 const pos=o=>o.getWorldPosition(new THREE.Vector3());
 const height=rig.rest.get(map.get('head').uuid).worldPosition.distanceTo(rig.rest.get(map.get('leftfoot').uuid).worldPosition);
 if(!Number.isFinite(height)||height<1e-8)throw Error('Taille humanoïde invalide.');
 const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
 function sample(t){action.reset().play();mixer.setTime(t);root.updateMatrixWorld(true);}
 function rotateToward(joint,end,goal){
  const origin=pos(joint),a=pos(end).sub(origin),b=goal.clone().sub(origin);
  if(a.lengthSq()<1e-16||b.lengthSq()<1e-16)return;
  const delta=new THREE.Quaternion().setFromUnitVectors(a.normalize(),b.normalize());
  const parent=joint.parent?.getWorldQuaternion(new THREE.Quaternion())||new THREE.Quaternion();
  joint.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent)).normalize();root.updateMatrixWorld(true);
 }
 try{
  for(const t of times){sample(t);for(const c of chains)c.samples.push(pos(c.foot));}
  for(const c of chains)c.floor=Math.min(...c.samples.map(p=>p.y));
  for(let i=0;i<times.length;i++){
   sample(times[i]);
   for(const c of chains){
    const p=c.samples[i],prev=c.samples[Math.max(0,i-1)],dt=i?times[i]-times[i-1]:1/30;
    const contact=p.y-c.floor<height*.035&&Math.abs(p.y-prev.y)/dt<height*.12&&p.distanceTo(prev)/dt<height*.35;
    if(!contact)c.anchor=null;
    else if(!c.anchor)c.anchor=p.clone();
    if(c.anchor){
     const goal=c.anchor.clone(),shift=goal.clone().sub(pos(c.foot));
     // Bound correction to avoid severe contortions on misclassified contacts.
     if(shift.length()>height*.08)goal.copy(pos(c.foot)).add(shift.setLength(height*.08));
     const orientation=c.foot.getWorldQuaternion(new THREE.Quaternion());
     for(let k=0;k<8;k++){rotateToward(c.lower,c.foot,goal);rotateToward(c.upper,c.foot,goal);}
     const parent=c.foot.parent?.getWorldQuaternion(new THREE.Quaternion())||new THREE.Quaternion();
     c.foot.quaternion.copy(parent.invert().multiply(orientation)).normalize();
    }
    [c.upper,c.lower,c.foot].forEach((bone,j)=>{if(!finiteQuaternion(bone.quaternion))throw Error('IK non finie');const q=bone.quaternion.clone(),v=c.values[j];if(v.length&&q.dot(new THREE.Quaternion().fromArray(v,v.length-4))<0)q.set(-q.x,-q.y,-q.z,-q.w);v.push(...q.toArray());});
   }
  }
  const replacements=new Map();for(const c of chains)[c.upper,c.lower,c.foot].forEach((bone,j)=>replacements.set(bone.uuid+'.quaternion',new THREE.QuaternionKeyframeTrack(bone.uuid+'.quaternion',times,c.values[j])));
  return new THREE.AnimationClip(clip.name+' · Foot Lock',clip.duration,[...clip.tracks.filter(t=>!replacements.has(t.name)),...replacements.values()]);
 }finally{mixer.stopAllAction();mixer.uncacheRoot(root);for(const [o,p,q,z] of saved){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(z);}root.updateMatrixWorld(true);}
}


// Generic offline hand-position constraint in character-root coordinates.
// Limits bound the correction relative to each sampled pose, not anatomical joint limits.
export function bakeHandIK(rig,clip,{side='left',goal,upperLimit=45,lowerLimit=60,fps=30}={}){
 if(!['left','right'].includes(side)||!Array.isArray(goal)||goal.length!==3||!goal.every(Number.isFinite)||!Number.isFinite(clip?.duration)||clip.duration<=0||clip.duration>60||!Number.isInteger(fps)||fps<1||fps>60||![upperLimit,lowerLimit].every(n=>Number.isFinite(n)&&n>=0&&n<=180))throw Error('Paramètres IK invalides.');
 const map=mapHumanoidBones(rig.bones),root=rig.root,upper=map.get(side+'arm'),lower=map.get(side+'forearm'),hand=map.get(side+'hand');
 if(!upper||!lower||!hand||lower.parent!==upper||hand.parent!==lower)throw Error('Chaîne directe bras/avant-bras/main requise.');
 const saved=[];root.traverse(o=>saved.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone()]));
 const mixer=new THREE.AnimationMixer(root),times=[],values=[[],[],[]],joints=[upper,lower,hand];
 const pos=o=>o.getWorldPosition(new THREE.Vector3());
 let maxError=0;
 try{
  const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
  const steps=Math.ceil(clip.duration*fps);
  for(let i=0;i<=steps;i++){
   const t=clip.duration*i/steps;times.push(t);action.reset().play();mixer.setTime(t);root.updateMatrixWorld(true);
   const target=root.localToWorld(new THREE.Vector3(...goal)),base=joints.map(j=>j.quaternion.clone()),orientation=hand.getWorldQuaternion(new THREE.Quaternion());
   for(let iteration=0;iteration<10;iteration++)for(const [joint,index,limit] of [[lower,1,lowerLimit],[upper,0,upperLimit]]){
    const origin=pos(joint),a=pos(hand).sub(origin),b=target.clone().sub(origin);if(a.lengthSq()<1e-16||b.lengthSq()<1e-16)continue;
    const delta=new THREE.Quaternion().setFromUnitVectors(a.normalize(),b.normalize()),parent=joint.parent?.getWorldQuaternion(new THREE.Quaternion())||new THREE.Quaternion();
    joint.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent)).normalize();
    const angle=base[index].angleTo(joint.quaternion),cap=limit*Math.PI/180;
    if(angle>cap)joint.quaternion.copy(base[index].clone().slerp(joint.quaternion,cap/angle));
    root.updateMatrixWorld(true);
   }
   hand.quaternion.copy(lower.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(orientation)).normalize();root.updateMatrixWorld(true);
   maxError=Math.max(maxError,root.worldToLocal(pos(hand)).distanceTo(new THREE.Vector3(...goal)));
   joints.forEach((j,k)=>{if(!finiteQuaternion(j.quaternion))throw Error('Rotation IK invalide.');const q=j.quaternion.clone(),v=values[k];if(v.length&&q.dot(new THREE.Quaternion().fromArray(v,v.length-4))<0)q.set(-q.x,-q.y,-q.z,-q.w);v.push(...q.toArray());});
  }
  const names=new Set(joints.flatMap(j=>[j.uuid+'.quaternion',j.name+'.quaternion']));
  const tracks=clip.tracks.filter(t=>!names.has(t.name)).map(t=>t.clone());
  joints.forEach((j,k)=>tracks.push(new THREE.QuaternionKeyframeTrack(j.uuid+'.quaternion',times,values[k])));
  return {clip:new THREE.AnimationClip((clip.name||'Animation')+' · Hand IK '+side,clip.duration,tracks),maxError};
 }finally{mixer.stopAllAction();mixer.uncacheRoot(root);for(const [o,p,q,z] of saved){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(z);}root.updateMatrixWorld(true);}
}
