// MD.FIX.02 — interface and ergonomics, real Chromium: single zoom signs, a corner badge that stays small, a one-row outliner,
// selection messages in the words of the mode, element tools off until something is picked, and a message that does not stay forever.
// Needs the local server of the other browser tests (port 8765). WARLIKE_THREE_DIR / WARLIKE_CHROMIUM work as in browser-md-fix01.mjs.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';import path from 'node:path';
const URL_=process.env.WARLIKE_URL||'http://127.0.0.1:8765/';
const browser=await chromium.launch({executablePath:process.env.WARLIKE_CHROMIUM||undefined,headless:true,args:['--enable-webgl','--use-angle=swiftshader']});
const ctx=await browser.newContext({viewport:{width:1280,height:850}});
if(process.env.WARLIKE_THREE_DIR)await ctx.route('https://cdn.jsdelivr.net/npm/three@0.186.1/**',async r=>{const rel=new URL(r.request().url()).pathname.replace('/npm/three@0.186.1/','');try{await r.fulfill({body:await readFile(path.join(process.env.WARLIKE_THREE_DIR,rel)),contentType:'text/javascript'})}catch{await r.fulfill({status:404})}});
const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const checks=[];const check=m=>{checks.push(m);console.log('✓ '+m)};
try{
 await page.goto(URL_);await page.locator('#tab3d').click();
 const text=()=>page.locator('#meshSelection').textContent();
 await page.locator('.model-inspector-tabs').getByRole('button',{name:'Maillage',exact:true}).click();
 assert.equal(await text(),'Aucun objet sélectionné');assert.ok(await page.locator('#meshExtrude').isDisabled(),'extrude is off with no object');
 await page.locator('[data-primitive="cube"]').click();
 assert.match(await text(),/Mode Objet/);assert.ok(await page.locator('#meshExtrude').isDisabled());
 await page.locator('#meshMode').selectOption('face');assert.match(await text(),/Aucun élément/);assert.ok(await page.locator('#meshExtrude').isDisabled());
 const b=await page.locator('#scene').boundingBox();await page.mouse.click(b.x+b.width/2,b.y+b.height/2);await page.waitForTimeout(200);
 assert.equal(await text(),'1 triangle sélectionné (3 sommets)');assert.ok(await page.locator('#meshExtrude').isEnabled(),'extrude is on once a triangle is picked');
 await page.locator('#meshMode').selectOption('vertex');await page.mouse.click(b.x+b.width/2,b.y+b.height/2);await page.waitForTimeout(200);assert.equal(await text(),'1 sommet sélectionné');
 await page.locator('#meshMode').selectOption('object');assert.ok(await page.locator('#meshExtrude').isDisabled(),'back in Object mode the element tools are off again');
 check('Maillage : le texte suit le mode (objet, sommet, triangle) et les outils d’éléments restent éteints tant que rien n’est choisi');
 assert.deepEqual([await page.locator('#minus').textContent(),await page.locator('#plus').textContent()],['','']);assert.equal(await page.locator('#minus svg').count(),1);assert.equal(await page.locator('#plus svg').count(),1);
 assert.equal(await page.locator('#minus').getAttribute('aria-label'),'Zoom arrière');
 check('Zoom : un seul signe par bouton, nom accessible conservé');
 const rows=await page.locator('#modelOutliner button').count(),row=await page.locator('#modelOutliner button').first().boundingBox(),box=await page.locator('#modelOutliner').boundingBox();
 assert.equal(rows,1);assert.ok(row.height<50,'one object does not fill the outliner ('+row.height+'px)');assert.ok(box.height>row.height);
 check('Outliner : un seul objet occupe une seule ligne');
 const badge=await page.locator('.warlike-update-notice').boundingBox();assert.ok(badge.height<=34&&badge.y+badge.height<=850,'closed badge is a small pill ('+badge.height+'px)');
 check('Badge « Mises à jour » : réduit à une pastille tant qu’il est fermé');
 await page.waitForTimeout(6500);assert.equal(await page.locator('#message').isVisible(),false,'the first message goes away');
 await page.locator('[data-primitive="sphere"]').click();await page.locator('#modelUndo').click();
 await page.waitForTimeout(6500);assert.equal(await page.locator('#message').isVisible(),false,'a message disappears after a few seconds');
 check('Messages : le bandeau disparaît au bout de quelques secondes');
 assert.deepEqual(errors,[]);console.log('PASS: MD.FIX.02 — '+checks.length+' vérifications');
}finally{await browser.close()}
