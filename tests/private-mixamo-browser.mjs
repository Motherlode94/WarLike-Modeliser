// Run against local Modeliser HTTP server; never copy private FBX to repository.
import {chromium} from 'playwright';
import {readdir,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const [targetPath,...directories]=process.argv.slice(2);
if(!targetPath)throw Error('Provide target humanoid FBX/GLB followed by private pack directories.');
const targetBytes=await readFile(targetPath);
if(!directories.length)throw Error('Provide extracted private pack directories.');
async function walk(dir){const out=[];for(const e of await readdir(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())out.push(...await walk(p));else if(e.isFile()&&/\.fbx$/i.test(e.name))out.push(p);}return out;}
const browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
const results=[];
try{
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:8765/',{waitUntil:'load'});
 await page.evaluate(async()=>{await import('./imported-rig.js');});
 for(const dir of directories)for(const path of await walk(resolve(dir))){
  try{
   const bytes=await readFile(path);
   const report=await page.evaluate(async ({data,name,targetData,targetName})=>{
    const THREE=await import('three');const {readImportedRig,disposeImportedRig,exportImportedRig}=await import('./imported-rig.js');
    const rig=await readImportedRig(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],name));
    let target,reopened;
    try{
     if(/arissa\.fbx$/i.test(name)&&!rig.skins.length)throw Error('Reference skin missing');
     if(!/arissa\.fbx$/i.test(name)&&!rig.clips.some(c=>c.duration>0&&c.tracks.length))throw Error('Animation missing');
     const clip=rig.clips.find(c=>c.duration>0&&c.tracks.length);
     if(clip){const mixer=new THREE.AnimationMixer(rig.root);mixer.clipAction(clip).play();mixer.setTime(clip.duration*.5);rig.root.updateMatrixWorld(true);if(rig.bones.some(b=>!b.matrixWorld.elements.every(Number.isFinite)))throw Error('Non-finite sampled bone');mixer.stopAllAction();mixer.uncacheRoot(rig.root);}
     const {retargetRotationClip,mapHumanoidBones,bakeHandIK}=await import('./imported-retarget.js');
     const report={bones:rig.bones.length,skins:rig.skins.length,clips:rig.clips.length,sampled:Boolean(clip),retargeted:0,roundtrip:false};
     if(!clip)return {...report,referenceOnly:true};
     target=await readImportedRig(new File([Uint8Array.from(atob(targetData),c=>c.charCodeAt(0))],targetName));
     if(!target.skins.length)throw Error('Target skin missing');
     mapHumanoidBones(target.bones);
     const original=target.clips.length;
     for(const sourceClip of rig.clips.filter(c=>c.duration>0&&c.tracks.length)){
      for(const motion of ['rotation','in-place','pelvis']){
       const transferred=retargetRotationClip(rig,target,sourceClip,{motion});
       if(!transferred.clip.tracks.length||transferred.clip.tracks.some(t=>!Array.from(t.values).every(Number.isFinite)))throw Error('Invalid retarget tracks');
       transferred.clip.name='cert-'+report.retargeted+'-'+motion;
       target.clips.push(transferred.clip);report.retargeted++;
      }
     }
     // Structural IK gate; contact quality and anatomical plausibility require visual review.
     const sourceClip=rig.clips.find(c=>c.duration>0&&c.tracks.length);
     const foot=retargetRotationClip(rig,target,sourceClip,{motion:'in-place',footLock:true}).clip;
     foot.name='cert-foot-lock';target.clips.push(foot);report.retargeted++;
     const hand=mapHumanoidBones(target.bones).get('lefthand');
     target.root.updateMatrixWorld(true);
     const goal=target.root.worldToLocal(hand.getWorldPosition(new THREE.Vector3())).toArray();
     const corrected=bakeHandIK(target,foot,{side:'left',goal});
     if(!Number.isFinite(corrected.maxError))throw Error('Non-finite hand IK residual');
     corrected.clip.name='cert-hand-ik';target.clips.push(corrected.clip);report.retargeted++;
     report.handIKResidual=corrected.maxError;
     for(const c of target.clips.slice(original))if(c.tracks.some(t=>!Array.from(t.values).every(Number.isFinite)))throw Error('Invalid generated tracks');
     const raw=await exportImportedRig(target);
     reopened=await readImportedRig(new File([raw],'certification.glb'));
     if(reopened.clips.length!==original+report.retargeted||reopened.skins.length!==target.skins.length)throw Error('Roundtrip count mismatch');
     for(const c of reopened.clips.slice(original)){
      const mixer=new THREE.AnimationMixer(reopened.root);
      try{const action=mixer.clipAction(c);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();for(const t of [0,c.duration*.25,c.duration*.5,c.duration*.75,c.duration]){action.reset().play();mixer.setTime(t);reopened.root.updateMatrixWorld(true);if(reopened.bones.some(b=>!b.matrixWorld.elements.every(Number.isFinite)))throw Error('Invalid roundtrip pose');}}
      finally{mixer.stopAllAction();mixer.uncacheRoot(reopened.root);}
     }
     return {...report,roundtrip:true};
    }finally{if(reopened)disposeImportedRig(reopened.root);if(target)disposeImportedRig(target.root);disposeImportedRig(rig.root);}
   },{data:bytes.toString('base64'),name:path.split(/[\\/]/).at(-1),targetData:targetBytes.toString('base64'),targetName:targetPath.split(/[\\/]/).at(-1)});
   results.push({path,status:'pass',...report});
  }catch(error){results.push({path,status:'fail',error:error.message});}
 }
}finally{await browser.close();}
console.log(JSON.stringify({total:results.length,passed:results.filter(r=>r.status==='pass').length,results},null,2));
if(results.length!==135||results.some(r=>r.status==='fail')||!results.some(r=>r.roundtrip))process.exitCode=1;
