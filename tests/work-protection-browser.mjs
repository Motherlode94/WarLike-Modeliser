// MD.FIX.01 — real Chromium: primitives accepted by the mesh operations, shortcuts after a click, Delete, autosave,
// recovery after a reload and the leave-page warning. Needs the static server of the other browser tests (port 8765).
// THREE_LOCAL=<dir of the three package> serves three.js from disk when the CDN is not reachable.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const browser=await chromium.launch({executablePath:process.env.WARLIKE_CHROMIUM||undefined,headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
const checks=[];const ok=(c,m)=>{checks.push((c?'OK   ':'FAIL ')+m);if(!c)process.exitCode=1};
try{
 const context=await browser.newContext({viewport:{width:1280,height:850}});
 if(process.env.THREE_LOCAL)await context.route('https://cdn.jsdelivr.net/npm/three@0.186.1/**',async route=>{const rel=new URL(route.request().url()).pathname.replace('/npm/three@0.186.1/','');try{await route.fulfill({body:await readFile(path.join(process.env.THREE_LOCAL,rel)),contentType:'text/javascript'})}catch{await route.fulfill({status:404})}});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const messageText=()=>page.locator('#message').textContent();
 await page.goto('http://127.0.0.1:8765/',{waitUntil:'load'});
 await page.locator('#tab3d').click();
 const tabs=page.locator('.model-inspector-tabs');
 const rect=async()=>{const b=await page.locator('#scene').boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2}};
 // ---- 1. Mesh operations on every primitive.
 for(const kind of ['cube','cylinder','cone','sphere','plane']){
  await page.locator('[data-primitive="'+kind+'"]').click();
  await tabs.getByRole('button',{name:'Maillage',exact:true}).click();
  await page.locator('#meshMode').selectOption('face');
  const c=await rect();await page.mouse.click(c.x,c.y);await page.waitForTimeout(150);
  await page.locator('#meshExtrude').click();const extrude=await messageText();
  ok(!/multi-matériau/.test(extrude)&&/extrud|Sélectionne/.test(extrude),kind+' extrude: "'+extrude+'"');
  ok(/extrud/i.test(extrude),kind+' extrude is applied (a face was picked)');
  await page.mouse.click(c.x,c.y);await page.waitForTimeout(100);
  await page.locator('#meshInset').click();const inset=await messageText();ok(!/multi-matériau/.test(inset),kind+' inset: "'+inset+'"');
  await page.locator('#meshMode').selectOption('edge');await page.mouse.click(c.x+3,c.y+3);await page.waitForTimeout(100);
  await page.locator('details',{has:page.locator('summary',{hasText:'Bevel'})}).evaluate(d=>{d.open=true});await page.getByRole('button',{name:'Chanfreiner'}).click();const bevel=await messageText();ok(!/multi-matériau/.test(bevel),kind+' bevel: "'+bevel+'"');
  await page.locator('#meshMode').selectOption('object');await page.waitForTimeout(100);
  const lodButton=page.locator('button',{hasText:'Générer LOD'});const pageId=await lodButton.evaluate(b=>b.closest('[data-inspector-page]').dataset.inspectorPage);await tabs.getByRole('button',{name:{object:'Objet',mesh:'Maillage',surface:'Surface',animation:'Animation',files:'Fichiers'}[pageId],exact:true}).click();await lodButton.evaluate(b=>{for(let d=b.closest('details');d;d=d.parentElement?.closest('details'))d.open=true});ok(await lodButton.isVisible(),kind+' LOD button is reachable');await lodButton.click();const lod=await messageText();ok(!/multi-matériau/.test(lod),kind+' LOD: "'+lod+'"');
  await page.reload({waitUntil:'load'});await page.evaluate(()=>localStorage.clear());await page.reload({waitUntil:'load'});await page.locator('#tab3d').click();
 }
 // ---- 2. Shortcuts after a click on a button, Delete, and no shortcut while typing.
 await page.locator('[data-primitive="cube"]').click();await page.locator('[data-primitive="sphere"]').click();
 const pressed=g=>page.locator('[data-gizmo="'+g+'"]').getAttribute('aria-pressed');
 await page.locator('[data-gizmo="scale"]').click();ok(await pressed('scale')==='true','gizmo scale selected by click');
 await page.keyboard.press('g');ok(await pressed('translate')==='true','G works while a button has the focus');
 await page.keyboard.press('r');ok(await pressed('rotate')==='true','R works while a button has the focus');
 await page.keyboard.press('s');ok(await pressed('scale')==='true','S works while a button has the focus');
 await tabs.getByRole('button',{name:'Objet',exact:true}).click().catch(()=>{});
 const field=page.locator('[data-transform="position.x"]');
 if(await field.isVisible()){await field.focus();await page.keyboard.press('g');ok(await pressed('scale')==='true','G typed in a field does not change the gizmo');await page.locator('body').click({position:{x:5,y:300}}).catch(()=>{})}
 const count=()=>page.locator('#modelOutliner button').count();
 const before=await count();
 await page.locator('#modelOutliner button').first().click();await page.keyboard.press('Delete');
 ok(await count()===before-1,'Delete removes the selected object ('+before+' -> '+await count()+')');
 await page.keyboard.press('Control+z');ok(await count()===before,'Ctrl+Z brings it back');
 await page.keyboard.press('Control+y');ok(await count()===before-1,'Ctrl+Y removes it again');
 await page.keyboard.press('Control+z');
 // ---- 3. Autosave, recovery after a reload, leave-page warning.
 await page.locator('[data-primitive="cone"]').click();await page.waitForTimeout(1800);
 const stored=await page.evaluate(()=>{const t=localStorage.getItem('warlike-modeliser.autosave.v1');return t?JSON.parse(t).objects.length:0});
 ok(stored===await count(),'autosave holds the scene ('+stored+' objects)');
 await page.evaluate(()=>{localStorage.setItem('warlike.modeliser.panels.v1','{}');localStorage.setItem('warlike.hub.projects.v1','[\"keep\"]')});
 let dialog=null;page.once('dialog',d=>{dialog=d.type();d.dismiss()});
 await page.reload({waitUntil:'load'}).catch(()=>{});await page.waitForTimeout(300);
 ok(dialog==='beforeunload','unsaved work triggers the leave-page warning');
 await page.close();
 const second=await context.newPage();second.on('pageerror',e=>errors.push(e.message));
 await second.goto('http://127.0.0.1:8765/',{waitUntil:'load'});
 ok(await second.locator('#recoveryBar').isVisible(),'recovery bar is offered after the page was closed');
 await second.locator('#tab3d').click();await second.locator('#recoveryRestore').click();
 ok(await second.locator('#modelOutliner button').count()===stored,'restored scene has the same object count');
 const kept=await second.evaluate(()=>localStorage.getItem('warlike.hub.projects.v1'));ok(kept==='["keep"]','other stored data untouched');
 const [file]=await Promise.all([second.waitForEvent('download'),(async()=>{await second.locator('.model-inspector-tabs').getByRole('button',{name:'Fichiers',exact:true}).click();await second.locator('#modelSave').click()})()]);
 ok(file.suggestedFilename().endsWith('.modeliser3d.json'),'saving to a file still works');
 ok(await second.evaluate(()=>localStorage.getItem('warlike-modeliser.autosave.v1'))===null,'autosave is cleared once the work is in a file');
 // Old projects: a native file written before this change still opens.
 await second.locator('#modelFile').setInputFiles(await file.path());await second.waitForFunction(()=>document.querySelector('#message').textContent==='Modèle ouvert.');
 ok(await second.locator('#modelOutliner button').count()===stored,'saved file reopens');
 ok(errors.length===0,'no page error'+(errors.length?': '+errors.join(' | '):''));
}finally{console.log(checks.join('\n'));await browser.close()}
