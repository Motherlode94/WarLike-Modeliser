// Run against local Modeliser HTTP server; never copy private FBX to repository.
import {chromium} from 'playwright';
import {readdir,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const directories=process.argv.slice(2);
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
   const report=await page.evaluate(async ({data,name})=>{
    const THREE=await import('three');const {readImportedRig,disposeImportedRig}=await import('./imported-rig.js');
    const rig=await readImportedRig(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],name));
    try{
     if(/arissa\.fbx$/i.test(name)&&!rig.skins.length)throw Error('Reference skin missing');
     if(!/arissa\.fbx$/i.test(name)&&!rig.clips.some(c=>c.duration>0&&c.tracks.length))throw Error('Animation missing');
     const clip=rig.clips.find(c=>c.duration>0&&c.tracks.length);
     if(clip){const mixer=new THREE.AnimationMixer(rig.root);mixer.clipAction(clip).play();mixer.setTime(clip.duration*.5);rig.root.updateMatrixWorld(true);if(rig.bones.some(b=>!b.matrixWorld.elements.every(Number.isFinite)))throw Error('Non-finite sampled bone');mixer.stopAllAction();mixer.uncacheRoot(rig.root);}
     return {bones:rig.bones.length,skins:rig.skins.length,clips:rig.clips.length,sampled:Boolean(clip)};
    }finally{disposeImportedRig(rig.root);}
   },{data:bytes.toString('base64'),name:path.split(/[\\/]/).at(-1)});
   results.push({path,status:'pass',...report});
  }catch(error){results.push({path,status:'fail',error:error.message});}
 }
}finally{await browser.close();}
console.log(JSON.stringify({total:results.length,passed:results.filter(r=>r.status==='pass').length,results},null,2));
if(!results.length||results.some(r=>r.status==='fail'))process.exitCode=1;
