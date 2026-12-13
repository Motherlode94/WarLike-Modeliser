// MD.FIX.01b — consolidation: bevel on seams, IndexedDB autosave for 3D and 2D with regular writes, recovery bar
// (Restaurer / Ignorer), shortcuts, behaviour when IndexedDB is missing or fails. Real interactions in Chromium.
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
const bar=page=>page.locator('#recoveryBar');
const restoreWork=async page=>{await bar(page).waitFor({state:'visible'});await page.locator('#recoveryRestore').click();await bar(page).waitFor({state:'detached'})};
const reload=async page=>{await page.reload({waitUntil:'load'});await ready(page)};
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
   // A plane is one quad: all its edges are on the border and the diagonal is no longer an edge of any face — nothing to chamfer, said plainly.
   if(primitive==='plane')assert.match(r.bevel[0],/Arête intérieure entre deux faces requise/,'plane bevel: '+r.bevel[0]);else assert.equal(r.bevel[0],'Chanfrein appliqué.',primitive+' bevel: '+r.bevel[0]);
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
   const multi=new THREE.BoxGeometry(1,1,1);const dropped=dropUnusedMaterialGroups(multi,[new THREE.MeshStandardMaterial(),new THREE.MeshStandardMaterial()]);let refused='',bevel='';try{validateTopologyInput(multi)}catch(e){refused=e.message}try{bevelEdge(multi,[0,1],.1)}catch(e){bevel=e.message}
   return {out,multi:{dropped,groups:multi.groups.length,refused,bevel}};
  });
  for(const [name,r] of Object.entries(census.out))assert.deepEqual([r.ok,r.bad],[r.edges,0],name+' '+JSON.stringify(r));
  assert.deepEqual([census.out.cube.refusedWithGroups,census.out.cylinder.refusedWithGroups,census.out.cone.refusedWithGroups,census.out.sphere.grouped],[true,true,true,0]);
  check(`Bevel : chaque arête reste étanche, coutures comprises — cube ${census.out.cube.edges}, cylindre ${census.out.cylinder.edges}, cône ${census.out.cone.edges}, sphère ${census.out.sphere.edges} arêtes`);
  assert.deepEqual(census.multi,{dropped:false,groups:6,refused:'Maillage multi-matériau non pris en charge.',bevel:'Maillage multi-matériau non pris en charge.'});
  check('Un vrai maillage multi-matériau garde ses groupes et reste refusé, chanfrein compris');
  await s.context.close()}

 // ---- 2. Regular autosave, recovery bar, accidental close ---------------------------------------------------------
 {const s=await session();let page=await s.open();
  assert.equal(await bar(page).count(),0,'nothing to recover on a first visit');
  await page.locator('#tab3d').click();
  await saved(page,async()=>{await page.locator('[data-primitive="cube"]').click();await page.locator('[data-primitive="sphere"]').click()});
  await saved(page,()=>setField(page,'position.x','1.5'));
  await page.locator('#modelOutliner button').first().click();
  await tab(page,'Maillage');await page.locator('#meshMode').selectOption('face');await clickScene(page);
  await saved(page,()=>page.locator('#meshExtrude').click());
  const stored=await page.evaluate(()=>new Promise((res,rej)=>{const r=indexedDB.open('warlike-modeliser-autosave');r.onsuccess=()=>{const q=r.result.transaction('slots').objectStore('slots').get('native3d');q.onsuccess=()=>{r.result.close();res([q.result?.objects.length,localStorage.getItem('warlike-modeliser.autosave.v1')])}};r.onerror=rej}));
  assert.deepEqual(stored,[2,null],'the scene is in IndexedDB, not in localStorage');
  await page.evaluate(()=>{localStorage.setItem('warlike.hub.projects.v1','["keep"]')});
  check('Sauvegarde automatique écrite dans IndexedDB pendant l’édition');
  await reload(page);
  assert.deepEqual(s.dialogs,['beforeunload'],'work that is not in a file asks before leaving');
  assert.equal(await objects(page),0,'nothing is restored without asking');
  assert.match(await bar(page).locator('span').textContent(),/^Travail non enregistré retrouvé \(scène 3D, 2 objet\(s\), /);
  await restoreWork(page);
  assert.equal(await objects(page),2);assert.equal(await page.locator('#scene').evaluate(el=>el.classList.contains('hidden')),false,'the 3D space is shown');
  assert.equal(await message(page),'Travail restauré : scène 3D.');
  await page.locator('#modelOutliner button').nth(1).click();assert.equal(await field(page,'position.x').inputValue(),'1.5');
  await page.locator('#modelOutliner button').first().click();await tab(page,'Maillage');await openDetails(page);await page.locator('#meshInspect').click();
  assert.match(await page.locator('#meshReport').textContent(),/· 20 triangles ·/,'the extruded cube came back, not a new cube');
  assert.equal(await page.evaluate(()=>localStorage.getItem('warlike.hub.projects.v1')),'["keep"]','other stored data untouched');
  check('Rechargement : barre Restaurer / Ignorer, puis scène restaurée (objets, positions, maillage modifié) ; autres données locales intactes');
  // Uninterrupted editing: a change every 250 ms never lets the 700 ms pause happen; writes still occur on the way.
  await tab(page,'Objet');await page.locator('#modelOutliner button').first().click();
  await page.waitForTimeout(900);const stamp=()=>page.evaluate(()=>document.documentElement.dataset.backupSaved||'');const start=await stamp();let during=0,last=start;
  for(let i=1;i<=28;i++){await setField(page,'position.z',String(i/10));await page.waitForTimeout(250);const now=await stamp();if(now!==last){during++;last=now}}
  assert.ok(during>=1,'at least one write happened while the edits kept coming ('+during+')');
  check('Édition continue de 7 s sans pause : '+during+' écriture(s) pendant l’édition, sans attendre la fin');
  // A change made in the instant before leaving.
  await setField(page,'position.y','2.25');
  await reload(page);await restoreWork(page);
  await page.locator('#modelOutliner button').first().click();assert.deepEqual([await field(page,'position.y').inputValue(),await field(page,'position.z').inputValue()],['2.25','2.8']);
  check('Quitter dans l’instant qui suit une modification : modification retrouvée');
  // Tab closed, application opened again later.
  await setField(page,'position.y','-1');await page.close({runBeforeUnload:false});page=await s.open();
  assert.equal(await objects(page),0);await restoreWork(page);
  await page.locator('#modelOutliner button').first().click();assert.equal(await objects(page),2);
  check('Onglet fermé puis application rouverte : récupération proposée et scène retrouvée');
  // The offer is not answered and new work is started: Restaurer asks before replacing it, and brings the old work back.
  await saved(page,()=>setField(page,'position.x','7'));await reload(page);await bar(page).waitFor({state:'visible'});
  await page.locator('#tab3d').click();await saved(page,()=>page.locator('[data-primitive="cone"]').click());assert.equal(await objects(page),1);
  s.dialogs.length=0;await restoreWork(page);
  assert.deepEqual(s.dialogs,['confirm'],'replacing work in progress is confirmed');assert.equal(await objects(page),2);
  await page.locator('#modelOutliner button').first().click();assert.equal(await field(page,'position.x').inputValue(),'7');
  check('Offre laissée sans réponse puis nouveau travail : l’ancien travail n’est pas écrasé, Restaurer demande avant de remplacer');
  // Ignorer discards the found work for good; work saved in a file is not offered again.
  await saved(page,()=>setField(page,'position.x','8'));await reload(page);await bar(page).waitFor({state:'visible'});await page.locator('#recoveryIgnore').click();await bar(page).waitFor({state:'detached'});
  await reload(page);assert.deepEqual([await bar(page).count(),await objects(page)],[0,0]);
  await page.locator('#tab3d').click();await saved(page,()=>page.locator('[data-primitive="cube"]').click());
  await tab(page,'Fichiers');const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#modelSave').click()]);assert.ok(file.suggestedFilename().endsWith('.modeliser3d.json'));
  s.dialogs.length=0;await page.waitForTimeout(300);await reload(page);assert.deepEqual([s.dialogs,await bar(page).count()],[[],0],'work saved in a file: no warning, no offer');
  check('Ignorer écarte le travail retrouvé ; un travail enregistré dans un fichier n’est plus proposé');
  await s.context.close()}

 // ---- 3. 2D image, and project files from before this lot ----------------------------------------------------------
 {const s=await session(),page=await s.open();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=64;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,96,64);x.fillStyle='#c0392b';x.fillRect(24,16,48,32);return c.toDataURL('image/png').split(',')[1]});
  const image=path.join(temp,'badge.png');await writeFile(image,Buffer.from(png,'base64'));
  await saved(page,()=>page.locator('#file').setInputFiles(image));
  await saved(page,()=>page.locator('#flipX').click());await saved(page,()=>page.locator('#rotate90').click());
  await page.locator('#tab3d').click();await saved(page,()=>page.locator('[data-primitive="cylinder"]').click());
  await reload(page);assert.deepEqual(s.dialogs,['beforeunload']);
  assert.match(await bar(page).locator('span').textContent(),/\(scène 3D, 1 objet\(s\), [^;]+ ; image 2D, [^)]+\)\.$/);
  await restoreWork(page);assert.equal(await message(page),'Travail restauré : scène 3D et image 2D.');
  assert.equal(await objects(page),1);await page.locator('#tab2d').click();
  assert.match(await page.locator('#dimensions').textContent(),/édité en 64 × 96/);assert.equal(await page.locator('#name').inputValue(),'badge');
  check('Image 2D et scène 3D retrouvées ensemble (taille après rotation, nom)');
  // 2D only, then saved in a file: nothing more to offer.
  await saved(page,()=>page.locator('#flipY').click());
  const [project]=await Promise.all([page.waitForEvent('download'),page.locator('#projectSave').click()]);
  const project2d=JSON.parse(await readFile(await project.path(),'utf8'));assert.deepEqual(Object.keys(project2d),['schema','name','source','edited','settings']);assert.equal(project2d.schema,'warlike.modeliser.project.v1');
  await page.locator('#projectFile').setInputFiles(await project.path());await page.waitForFunction(()=>document.querySelector('#message').textContent==='Projet ouvert.');
  // A native 3D project written before MD.FIX.01 (same schema, a cube saved with Three.js' grouped box).
  const old={schema:'warlike.modeliser.native.v1',objects:[{kind:'cube',name:'ancien cube',skinWeights:null,boneKeys:null,rig:null,keyframes:[],collection:'',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],color:10139343,pbr:{roughness:.65,metalness:0,emissive:0,emissiveIntensity:1,opacity:1}}]};
  const oldFile=path.join(temp,'ancien.modeliser3d.json');await writeFile(oldFile,JSON.stringify(old));
  await page.locator('#modelFile').setInputFiles(oldFile);
  await page.waitForFunction(()=>document.querySelector('#message').textContent==='Modèle ouvert.');assert.equal(await objects(page),1);
  s.dialogs.length=0;await page.waitForTimeout(300);await reload(page);assert.deepEqual([s.dialogs,await bar(page).count()],[[],0],'files just opened are not unsaved work');
  await page.locator('#modelFile').setInputFiles(oldFile);await page.waitForFunction(()=>document.querySelector('#message').textContent==='Modèle ouvert.');
  await tab(page,'Maillage');await page.locator('#meshMode').selectOption('face');await clickScene(page);await page.locator('#meshExtrude').click();
  assert.match(await message(page),/^Face extrudée/,'an old cube can be extruded');
  await page.locator('#meshMode').selectOption('edge');await clickScene(page,.01,.01);await openDetails(page);await page.locator('button',{hasText:'Chanfreiner'}).click();assert.equal(await message(page),'Chanfrein appliqué.');
  await tab(page,'Fichiers');const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#modelSave').click()]);
  const written=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.deepEqual([written.schema,Object.keys(written),written.objects.length,written.objects[0].name],['warlike.modeliser.native.v1',['schema','objects'],1,'ancien cube']);
  check('Anciens projets : fichier 3D d’avant le lot ouvert, extrudé et chanfreiné ; formats de fichiers 3D et 2D inchangés');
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
  // The Outliner has the focus (an object was just picked in the list).
  await page.locator('#modelOutliner button').first().click();
  await page.keyboard.press('s');assert.equal(await gizmo(page),'scale','right after a click in the Outliner');
  // … and when the keyboard focus sits on an entry of the list (reached with Tab).
  await page.locator('#modelOutliner button').first().focus();assert.equal(await page.evaluate(()=>document.activeElement.closest('#modelOutliner')!==null),true);
  await page.keyboard.press('r');assert.equal(await gizmo(page),'rotate');await page.keyboard.press('s');assert.equal(await gizmo(page),'scale');await page.keyboard.press('g');assert.equal(await gizmo(page),'translate');await page.keyboard.press('r');assert.equal(await gizmo(page),'rotate');
  await page.locator('#modelOutliner button').first().focus();await page.keyboard.press('Delete');assert.equal(await objects(page),1,'Suppr from the Outliner');
  await page.keyboard.press('Control+z');assert.equal(await objects(page),2,'Ctrl+Z after the Outliner');
  await page.locator('#modelOutliner button').first().focus();await page.keyboard.press('Control+y');assert.equal(await objects(page),1);await page.keyboard.press('Control+z');assert.equal(await objects(page),2);
  check('G, R, S répondent après un clic sur un bouton ou une case ; G, R, S, Suppr, Ctrl+Z et Ctrl+Y répondent quand l’Outliner a le focus');
  // Typing in a field never reaches the 3D shortcuts.
  await page.keyboard.press('g');
  await field(page,'position.x').click();await page.keyboard.type('3');await page.keyboard.press('r');await page.keyboard.press('s');await page.keyboard.press('Delete');
  assert.deepEqual([await gizmo(page),await objects(page)],['translate',2]);await page.keyboard.press('Escape');await field(page,'position.x').press('Tab');
  await page.locator('#objectGroupName').evaluate(el=>{el.closest('details').open=true});await page.locator('#objectGroupName').click();
  await page.keyboard.type('grs');await page.keyboard.press('Delete');
  assert.deepEqual([await page.locator('#objectGroupName').inputValue(),await gizmo(page),await objects(page)],['grs','translate',2]);
  const undoable=await page.locator('#modelUndo').isDisabled();await page.keyboard.press('Control+z');
  assert.deepEqual([await objects(page),await page.locator('#modelUndo').isDisabled()],[2,undoable],'Ctrl+Z in a field leaves the scene alone');assert.notEqual(await page.locator('#objectGroupName').inputValue(),'grs','the field got its own undo');
  await page.locator('#meshMode').focus();await page.keyboard.press('s');assert.equal(await gizmo(page),'translate','a letter typed in a list is not a 3D shortcut');
  // Whether the letter picks an entry (S: Sommet) depends on the browser build; the list is either untouched or on that entry.
  assert.ok(['object','vertex'].includes(await page.locator('#meshMode').inputValue()));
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

 // ---- 5. IndexedDB missing, IndexedDB failing during the session, no storage at all ---------------------------------
 {const s=await session();await s.context.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:undefined})});const page=await s.open();
  await page.locator('#tab3d').click();await page.locator('[data-primitive="cube"]').click();await page.locator('[data-primitive="cone"]').click();
  await page.waitForFunction(()=>/^IndexedDB indisponible/.test(document.querySelector('#message').textContent));
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('warlike-modeliser.autosave.v1')).objects.length),2,'the fallback copy is written during editing');
  await reload(page);await restoreWork(page);assert.equal(await objects(page),2);
  check('IndexedDB absent : message clair, sauvegarde de secours pendant l’édition, récupération au retour');
  await s.context.close()}
 {const s=await session(),page=await s.open();
  await page.locator('#tab3d').click();await saved(page,()=>page.locator('[data-primitive="cube"]').click());
  await page.evaluate(()=>{IDBFactory.prototype.open=()=>{throw new DOMException('gone','UnknownError')}});
  await page.locator('[data-primitive="sphere"]').click();await page.locator('[data-primitive="plane"]').click();
  await page.waitForFunction(()=>/^IndexedDB indisponible/.test(document.querySelector('#message').textContent));
  await page.context().addInitScript(()=>{});await reload(page);await restoreWork(page);
  assert.equal(await objects(page),3,'the newest state wins over the older IndexedDB copy');
  check('IndexedDB en panne en cours de session : bascule sur la sauvegarde de secours, dernier état retrouvé');
  await s.context.close()}
 {const s=await session();await s.context.addInitScript(()=>{Object.defineProperty(window,'indexedDB',{value:undefined});Storage.prototype.setItem=()=>{throw new DOMException('refused','QuotaExceededError')}});const page=await s.open();
  await page.locator('#tab3d').click();await page.locator('[data-primitive="cube"]').click();
  await page.waitForFunction(()=>/^Sauvegarde automatique impossible/.test(document.querySelector('#message').textContent));
  assert.match(await message(page),/Enregistre ton travail dans un fichier\.$/);
  await reload(page);assert.deepEqual(s.dialogs,['beforeunload']);
  check('Aucun stockage local : message clair et confirmation avant de quitter');
  await s.context.close()}

 assert.deepEqual(errors,[],'unexpected JavaScript errors');
 console.log('PASS: MD.FIX.01b — '+checks.length+' vérifications');
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}
