// MD.FIX.01 — stability and protection of the work, with real interactions in Chromium.
// CI: static server on 127.0.0.1:8765, Three.js from the CDN. Offline: WARLIKE_CHROMIUM (browser binary) and
// WARLIKE_THREE_DIR (an installed `three` package served in place of the CDN) are honoured.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';
const URL_=process.env.WARLIKE_URL||'http://127.0.0.1:8765/',threeDir=process.env.WARLIKE_THREE_DIR||'';
const browser=await chromium.launch({headless:true,executablePath:process.env.WARLIKE_CHROMIUM||undefined,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const temp=await mkdtemp(path.join(tmpdir(),'md-fix01-')),checks=[],errors=[];
const check=name=>{checks.push(name);console.log('✓ '+name)};
// One browser profile per scenario: its own local backup, as a new visitor would have.
async function session(){
 const context=await browser.newContext({viewport:{width:1366,height:820}});
 if(threeDir)await context.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\//,async route=>{const rel=new URL(route.request().url()).pathname.replace(/^\/npm\/three@[^/]+\//,'');try{await route.fulfill({status:200,contentType:'text/javascript',body:await readFile(path.join(threeDir,rel))})}catch{await route.fulfill({status:404,body:''})}});
 const dialogs=[];
 const open=async()=>{const page=await context.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.type());d.accept()});await page.goto(URL_,{waitUntil:'load'});await ready(page);return page};
 return {context,dialogs,open};
}
const ready=page=>page.waitForFunction(()=>document.documentElement.dataset.backup==='ready');
const message=page=>page.locator('#message').textContent();
const objects=page=>page.locator('#modelOutliner button').count();
const tab=(page,name)=>page.locator('.model-inspector-tabs').getByRole('button',{name,exact:true}).click();
const openDetails=page=>page.evaluate(()=>{for(const d of document.querySelectorAll('aside.right details'))d.open=true});
const saved=async(page,action)=>{const before=await page.evaluate(()=>document.documentElement.dataset.backupSaved||'');await action();await page.waitForFunction(b=>(document.documentElement.dataset.backupSaved||'')!==b,before)};
const clickScene=async(page,dx=0,dy=0)=>{const box=await page.locator('#scene').boundingBox();await page.mouse.click(box.x+box.width*(.5+dx),box.y+box.height*(.5+dy));await page.waitForTimeout(120)};
const gizmo=page=>page.evaluate(()=>document.querySelector('[data-gizmo][aria-pressed="true"]')?.dataset.gizmo||'translate');
const field=(page,key)=>page.locator(`[data-transform="${key}"]`);
const setField=async(page,key,value)=>{await field(page,key).fill(value);await field(page,key).press('Tab')};
try{
 // ---- 1. Extrude, Inset, Bevel, LOD on every primitive ---------------------------------------------------------
 {const s=await session(),page=await s.open(),results={};
  await page.locator('#tab3d').click();
  for(const primitive of ['cube','sphere','cylinder','cone','plane']){
   const run=async(mode,act,dx=0)=>{
    for(let n=await objects(page);n>0;n--){await page.locator('#modelOutliner button').first().click();await page.locator('#modelDelete').click()}
    await page.locator(`[data-primitive="${primitive}"]`).click();await tab(page,'Maillage');await openDetails(page);
    await page.locator('#meshMode').selectOption(mode);if(mode==='object'){await tab(page,'Maillage');await openDetails(page)}else await clickScene(page,dx);
    await act();await page.waitForTimeout(150);return [await message(page),await objects(page)]};
   const r=results[primitive]={};
   r.extrude=await run('face',()=>page.locator('#meshExtrude').click());
   r.inset=await run('face',()=>page.locator('#meshInset').click());
   r.bevel=await run('edge',()=>page.locator('button',{hasText:'Chanfreiner'}).click());
   r.lod=await run('object',()=>page.locator('button',{hasText:'Générer LOD1'}).click());
   assert.match(r.extrude[0],/^Face extrudée/,primitive+' extrude: '+r.extrude[0]);
   assert.equal(r.inset[0],'Inset appliqué.',primitive+' inset');
   assert.equal(r.bevel[0],'Chanfrein appliqué.',primitive+' bevel: '+r.bevel[0]);
   assert.match(r.lod[0],/^LOD créés/,primitive+' LOD: '+r.lod[0]);assert.equal(r.lod[1],3,primitive+' LOD adds two objects');
  }
  check('Extrude, Inset, Bevel et LOD réussissent sur cube, sphère, cylindre, cône et plan');
  // Every edge of every closed primitive, including seams: the surface stays closed, UVs stay complete.
  const census=await page.evaluate(async()=>{
   const THREE=await import('three'),{bevelEdge}=await import('./mesh-bevel.js'),{dropUnusedMaterialGroups,validateTopologyInput}=await import('./mesh-operation-guard.js');
   const key=(p,i)=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e5)).join(':');
   const open=g=>{const p=g.attributes.position,ix=g.index.array,m=new Set();for(let i=0;i<ix.length;i+=3){const t=[ix[i],ix[i+1],ix[i+2]].map(v=>key(p,v));if(new Set(t).size<3)return -1;for(let k=0;k<3;k++){const e=t[k]+'>'+t[(k+1)%3];if(m.has(e))return -2;m.add(e)}}let n=0;for(const e of m){const [x,y]=e.split('>');if(!m.has(y+'>'+x))n++}return n};
   const out={};
   for(const [name,g] of [['cube',new THREE.BoxGeometry(1,1,1)],['cylinder',new THREE.CylinderGeometry(.5,.5,1,24)],['cone',new THREE.ConeGeometry(.6,1,24)],['sphere',new THREE.SphereGeometry(.6,24,16)]]){
    const grouped=g.groups.length;let refusedWithGroups=false;try{validateTopologyInput(g)}catch{refusedWithGroups=true}
    dropUnusedMaterialGroups(g,new THREE.MeshStandardMaterial());
    const ix=g.index.array,p=g.attributes.position,edges=new Map();for(let i=0;i<ix.length;i+=3)for(let k=0;k<3;k++){const x=ix[i+k],y=ix[i+(k+1)%3];if(key(p,x)!==key(p,y))edges.set([key(p,x),key(p,y)].sort().join('|'),[x,y])}
    let ok=0,bad=0;for(const pair of edges.values()){try{const n=bevelEdge(g,pair,.1);if(open(n)===0&&n.attributes.uv.count===n.attributes.position.count)ok++;else bad++}catch{bad++}}
    out[name]={grouped,refusedWithGroups,edges:edges.size,ok,bad};
   }
   // A mesh drawn with two materials keeps its groups and stays refused.
   const multi=new THREE.BoxGeometry(1,1,1);let kept=dropUnusedMaterialGroups(multi,[new THREE.MeshStandardMaterial(),new THREE.MeshStandardMaterial()]),refused='';try{validateTopologyInput(multi)}catch(e){refused=e.message}
   return {out,multi:{dropped:kept,groups:multi.groups.length,refused}};
  });
  for(const [name,r] of Object.entries(census.out))assert.deepEqual([r.ok,r.bad],[r.edges,0],name+' '+JSON.stringify(r));
  assert.deepEqual([census.out.cube.refusedWithGroups,census.out.cylinder.refusedWithGroups,census.out.cone.refusedWithGroups,census.out.sphere.grouped],[true,true,true,0]);
  check(`Bevel : chaque arête reste étanche, coutures comprises — cube ${census.out.cube.edges}, cylindre ${census.out.cylinder.edges}, cône ${census.out.cone.edges}, sphère ${census.out.sphere.edges} arêtes`);
  assert.deepEqual(census.multi,{dropped:false,groups:6,refused:'Maillage multi-matériau non pris en charge.'});
  check('Un vrai maillage multi-matériau garde ses groupes et reste refusé');
  await s.context.close()}

 // ---- 2. Automatic backup: reload, closed tab, emptied scene -------------------------------------------------------
 {const s=await session();let page=await s.open();
  await page.locator('#tab3d').click();
  await saved(page,async()=>{await page.locator('[data-primitive="cube"]').click();await page.locator('[data-primitive="sphere"]').click()});
  await saved(page,()=>setField(page,'position.x','1.5'));
  await page.locator('#modelOutliner button').first().click();
  await tab(page,'Maillage');await page.locator('#meshMode').selectOption('face');await clickScene(page);
  await saved(page,()=>page.locator('#meshExtrude').click());
  assert.match(await message(page),/^Face extrudée/);
  await page.reload({waitUntil:'load'});await ready(page);
  assert.deepEqual(s.dialogs,[],'a change already on disk does not ask before leaving');
  assert.equal(await objects(page),2);assert.equal(await page.locator('#scene').evaluate(el=>el.classList.contains('hidden')),false,'the 3D space is shown again');
  assert.match(await message(page),/^Travail restauré depuis la sauvegarde automatique : scène 3D \(2 objets, /);
  await page.locator('#modelOutliner button').nth(1).click();assert.equal(await field(page,'position.x').inputValue(),'1.5');
  await page.locator('#modelOutliner button').first().click();await tab(page,'Maillage');await openDetails(page);await page.locator('#meshInspect').click();
  assert.match(await page.locator('#meshReport').textContent(),/· 18 triangles ·/,'the extruded cube came back, not a new cube');
  assert.equal(await page.locator('#modelUndo').isDisabled(),true,'a restored scene starts a new history');
  check('Rechargement : scène 3D restaurée (objets, positions, maillage modifié), sans confirmation inutile');
  // A change made just before leaving, with no time for the normal backup: kept all the same, and nothing to confirm.
  await tab(page,'Objet');await page.locator('#modelOutliner button').first().click();await setField(page,'position.y','2.25');
  await page.reload({waitUntil:'load'});await ready(page);
  assert.deepEqual(s.dialogs,[],'the change is secured while leaving: no confirmation needed');
  await page.locator('#modelOutliner button').first().click();assert.equal(await field(page,'position.y').inputValue(),'2.25');
  check('Quitter dans l’instant qui suit une modification : modification conservée, sans confirmation');
  await page.locator('#modelOutliner button').first().click();await setField(page,'position.z','-3');
  await page.close({runBeforeUnload:true});await new Promise(r=>setTimeout(r,300));page=await s.open();
  await page.locator('#modelOutliner button').first().click();assert.equal(await field(page,'position.z').inputValue(),'-3');
  check('Onglet fermé dans l’instant qui suit une modification : modification conservée');
  // Tab closed by accident, application opened again later.
  await page.close({runBeforeUnload:false});page=await s.open();
  assert.equal(await objects(page),2);assert.match(await message(page),/^Travail restauré/);
  check('Onglet fermé puis application rouverte : scène récupérée');
  // Undo and redo are backed up too; an emptied scene stays empty.
  await saved(page,()=>page.locator('[data-primitive="cone"]').click());await page.locator('#scene').hover();
  await saved(page,()=>page.keyboard.press('Control+z'));assert.equal(await objects(page),2);
  await page.reload({waitUntil:'load'});await ready(page);assert.equal(await objects(page),2,'the undone object does not come back');
  for(let n=await objects(page);n>0;n--){await page.locator('#modelOutliner button').first().click();await saved(page,()=>page.locator('#modelDelete').click())}
  await page.reload({waitUntil:'load'});await ready(page);assert.equal(await objects(page),0);assert.doesNotMatch(await message(page),/restauré/);
  check('Annulation sauvegardée ; une scène vidée reste vide après rechargement');
  await s.context.close()}

 // ---- 3. 2D image backup, and project files from before this lot ---------------------------------------------------
 {const s=await session(),page=await s.open();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=64;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,96,64);x.fillStyle='#c0392b';x.fillRect(24,16,48,32);return c.toDataURL('image/png').split(',')[1]});
  const image=path.join(temp,'badge.png');await writeFile(image,Buffer.from(png,'base64'));
  await saved(page,()=>page.locator('#file').setInputFiles(image));
  await saved(page,()=>page.locator('#flipX').click());await saved(page,()=>page.locator('#rotate90').click());
  const pixels=()=>page.evaluate(async()=>{const data=await new Promise((res,rej)=>{const r=indexedDB.open('warlike-modeliser-autosave');r.onsuccess=()=>{const q=r.result.transaction('slots').objectStore('slots').get('project2d');q.onsuccess=()=>{r.result.close();res(q.result)};q.onerror=rej};r.onerror=rej});const img=new Image();img.src=data.edited;await img.decode();return [img.width,img.height,data.name]});
  assert.deepEqual(await pixels(),[64,96,'badge']);
  await page.reload({waitUntil:'load'});await ready(page);
  await page.waitForFunction(()=>/^Travail restauré depuis la sauvegarde automatique : image 2D/.test(document.querySelector('#message').textContent));
  assert.match(await page.locator('#dimensions').textContent(),/édité en 64 × 96/);assert.equal(await page.locator('#name').inputValue(),'badge');
  assert.equal(await page.locator('#canvas').evaluate(el=>el.classList.contains('hidden')),false);
  check('Image 2D : modifications restaurées après rechargement (taille après rotation, nom)');
  // A native 3D project written before MD.FIX.01 (same schema, a cube saved with Three.js' grouped box).
  const old={schema:'warlike.modeliser.native.v1',objects:[{kind:'cube',name:'ancien cube',skinWeights:null,boneKeys:null,rig:null,keyframes:[],collection:'',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],color:10139343,pbr:{roughness:.65,metalness:0,emissive:0,emissiveIntensity:1,opacity:1}}]};
  const oldFile=path.join(temp,'ancien.modeliser3d.json');await writeFile(oldFile,JSON.stringify(old));
  await saved(page,()=>page.locator('#modelFile').setInputFiles(oldFile));
  await page.waitForFunction(()=>document.querySelector('#message').textContent==='Modèle ouvert.');assert.equal(await objects(page),1);
  await tab(page,'Maillage');await page.locator('#meshMode').selectOption('face');await clickScene(page);await page.locator('#meshExtrude').click();
  assert.match(await message(page),/^Face extrudée/,'an old cube can be extruded');
  await tab(page,'Fichiers');const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#modelSave').click()]);
  const written=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.deepEqual([written.schema,Object.keys(written),written.objects.length,written.objects[0].name],['warlike.modeliser.native.v1',['schema','objects'],1,'ancien cube']);
  const [project]=await Promise.all([page.waitForEvent('download'),(async()=>{await page.locator('#tab2d').click();await page.locator('#projectSave').click()})()]);
  const project2d=JSON.parse(await readFile(await project.path(),'utf8'));assert.deepEqual(Object.keys(project2d),['schema','name','source','edited','settings']);assert.equal(project2d.schema,'warlike.modeliser.project.v1');
  await page.locator('#projectFile').setInputFiles(await project.path());await page.waitForFunction(()=>document.querySelector('#message').textContent==='Projet ouvert.');
  check('Anciens projets : fichier 3D d’avant le lot ouvert et modifiable ; formats de fichiers 3D et 2D inchangés');
  await s.context.close()}

 // ---- 4. Keyboard ----------------------------------------------------------------------------------------------
 {const s=await session(),page=await s.open();
  await page.locator('#tab3d').click();await page.locator('[data-primitive="cube"]').click();await page.locator('[data-primitive="sphere"]').click();
  // Focus stays on the button that was just clicked: the shortcuts must still answer.
  await page.locator('[data-gizmo="translate"]').click();
  await page.keyboard.press('r');assert.equal(await gizmo(page),'rotate');
  await page.keyboard.press('s');assert.equal(await gizmo(page),'scale');
  await page.keyboard.press('g');assert.equal(await gizmo(page),'translate');
  await page.locator('#modelSnap').check();await page.keyboard.press('r');assert.equal(await gizmo(page),'rotate','after ticking a checkbox');
  check('G, R, S répondent après un clic sur un bouton ou une case');
  // Typing in a field never reaches the 3D shortcuts.
  await page.keyboard.press('g');
  await field(page,'position.x').click();await page.keyboard.type('3');await page.keyboard.press('r');await page.keyboard.press('s');await page.keyboard.press('Delete');
  assert.deepEqual([await gizmo(page),await objects(page)],['translate',2]);await page.keyboard.press('Escape');await field(page,'position.x').press('Tab');
  await page.locator('#objectGroupName').evaluate(el=>{el.closest('details').open=true});await page.locator('#objectGroupName').click();
  await page.keyboard.type('grs');await page.keyboard.press('Delete');
  assert.deepEqual([await page.locator('#objectGroupName').inputValue(),await gizmo(page),await objects(page)],['grs','translate',2]);
  const undoable=await page.locator('#modelUndo').isDisabled();await page.keyboard.press('Control+z');
  assert.deepEqual([await objects(page),await page.locator('#modelUndo').isDisabled()],[2,undoable],'Ctrl+Z in a field leaves the scene alone');assert.notEqual(await page.locator('#objectGroupName').inputValue(),'grs','the field got its own undo');
  await page.locator('#meshMode').focus();await page.keyboard.press('s');assert.equal(await gizmo(page),'translate','a letter typed in a list does not trigger the scale shortcut (whether the browser type-ahead picks an entry depends on its build)');
  await page.locator('#meshMode').selectOption('object');assert.equal(await field(page,'position.x').inputValue(),'3');await page.locator('#meshMode').focus();
  await page.keyboard.press('Control+z');assert.equal(await field(page,'position.x').inputValue(),'0','Ctrl+Z still answers while a list has the focus');await page.keyboard.press('Control+y');assert.equal(await field(page,'position.x').inputValue(),'3');
  check('Saisie dans un champ ou une liste : aucun raccourci 3D déclenché, Ctrl+Z reste celui du champ');
  // Suppr, Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z on the scene.
  await page.locator('#modelOutliner button').nth(1).click();await page.locator('#scene').hover();
  await page.keyboard.press('Delete');assert.equal(await objects(page),1);assert.match(await message(page),/supprimé\. Ctrl\+Z pour annuler\.$/);
  await page.keyboard.press('Control+z');assert.equal(await objects(page),2);
  await page.keyboard.press('Control+y');assert.equal(await objects(page),1);
  await page.keyboard.press('Control+z');assert.equal(await objects(page),2);
  await page.keyboard.press('Control+Shift+z');assert.equal(await objects(page),1);
  await page.keyboard.press('Control+z');assert.equal(await objects(page),2);
  await tab(page,'Maillage');await page.locator('#meshMode').selectOption('face');await page.locator('#scene').hover();await page.keyboard.press('Delete');
  assert.equal(await objects(page),2,'Suppr does not remove the object while editing its mesh');
  check('Suppr supprime l’objet sélectionné en mode Objet seulement ; Ctrl+Z, Ctrl+Y et Ctrl+Maj+Z annulent et rétablissent');
  // The 2D shortcuts stay in the 2D space: Ctrl+Z in 3D never touches the image.
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=40;c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL('image/png').split(',')[1]});
  const image=path.join(temp,'square.png');await writeFile(image,Buffer.from(png,'base64'));
  await page.locator('#tab2d').click();await page.locator('#file').setInputFiles(image);await page.waitForFunction(()=>/^Image importée/.test(document.querySelector('#message').textContent));
  await page.locator('#flipX').click();assert.equal(await page.locator('#undo').isDisabled(),false);
  await page.locator('#tab3d').click();await page.locator('#meshMode').selectOption('object');await page.locator('[data-primitive="plane"]').click();await page.locator('#scene').hover();const before=await objects(page);
  await page.keyboard.press('Control+z');assert.equal(await page.locator('#undo').isDisabled(),false,'the 2D history is untouched from the 3D space');assert.equal(await objects(page),before-1,'the 3D scene is the one undone');
  await page.locator('#tab2d').click();await page.locator('#canvas').hover();await page.keyboard.press('Control+z');assert.equal(await page.locator('#undo').isDisabled(),true);
  const kept=await page.evaluate(()=>document.querySelectorAll('#modelOutliner button').length);await page.keyboard.press('Delete');await page.keyboard.press('g');await page.locator('#tab3d').click();assert.equal(await objects(page),kept,'Suppr in the 2D space does not remove a 3D object');
  check('Ctrl+Z agit sur l’espace affiché : la 3D en 3D, l’image en 2D');
  await s.context.close()}

 // ---- 5. Local storage partly or fully refused ----------------------------------------------------------------
 {const s=await session();await s.context.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:undefined})});const page=await s.open();
  await page.locator('#tab3d').click();await page.locator('[data-primitive="cube"]').click();await page.locator('[data-primitive="cone"]').click();
  await page.waitForFunction(()=>/^Sauvegarde automatique impossible/.test(document.querySelector('#message').textContent));
  await page.reload({waitUntil:'load'});await ready(page);
  assert.deepEqual([s.dialogs,await objects(page)],[[],2],'without IndexedDB the scene is kept by the urgent copy');
  check('IndexedDB indisponible : message clair, scène tout de même conservée au rechargement');
  await s.context.close()}
 {const s=await session();await s.context.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:undefined});Storage.prototype.setItem=()=>{throw new DOMException('refused','QuotaExceededError')}});const page=await s.open();
  await page.locator('#tab3d').click();await page.locator('[data-primitive="cube"]').click();
  await page.waitForFunction(()=>/^Sauvegarde automatique impossible/.test(document.querySelector('#message').textContent));
  assert.match(await message(page),/enregistre ton travail dans un fichier\.$/);
  await page.reload({waitUntil:'load'});await ready(page);assert.deepEqual(s.dialogs,['beforeunload']);
  check('Aucun stockage local : message clair et confirmation avant de quitter');
  await s.context.close()}

 assert.deepEqual(errors,[],'unexpected JavaScript errors');
 console.log('PASS: MD.FIX.01 — '+checks.length+' vérifications');
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}
