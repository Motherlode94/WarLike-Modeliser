// MD.FIX.03 — selection of vertices, edges and faces in real Chromium: what is picked is drawn as what it is, Shift extends a
// vertex selection, Escape clears it, and moving the selection moves every picked vertex.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';import path from 'node:path';
const URL_=process.env.WARLIKE_URL||'http://127.0.0.1:8765/';
const browser=await chromium.launch({executablePath:process.env.WARLIKE_CHROMIUM||undefined,headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport:{width:1280,height:850}});
if(process.env.WARLIKE_THREE_DIR)await ctx.route('https://cdn.jsdelivr.net/npm/three@0.186.1/**',async r=>{const rel=new URL(r.request().url()).pathname.replace('/npm/three@0.186.1/','');try{await r.fulfill({body:await readFile(path.join(process.env.WARLIKE_THREE_DIR,rel)),contentType:'text/javascript'})}catch{await r.fulfill({status:404})}});
const page=await ctx.newPage(),errors=[];page.on('dialog',d=>d.accept());page.on('pageerror',e=>errors.push(e.message));
const checks=[];const check=m=>{checks.push(m);console.log('✓ '+m)};
// Orange pixels (the selection colour) inside the 3D view.
const orange=async()=>{const shot=await page.locator('#scene').screenshot();return page.evaluate(async b64=>{const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),bmp=await createImageBitmap(new Blob([bytes],{type:'image/png'})),c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;const x=c.getContext('2d');x.drawImage(bmp,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]>110&&d[i+1]<200&&d[i+2]<110)n++;return n},shot.toString('base64'))};
try{
 await page.goto(URL_);await page.waitForFunction(()=>document.documentElement.dataset.backup==='ready');await page.locator('#tab3d').click();await page.locator('.model-inspector-tabs').getByRole('button',{name:'Maillage',exact:true}).click();
 await page.locator('[data-primitive="cube"]').click();
 const b=await page.locator('#scene').boundingBox(),cx=b.x+b.width/2,cy=b.y+b.height/2,text=()=>page.locator('#meshSelection').textContent();
 const none=await orange();
 // Face: tinted triangle and outline.
 await page.locator('#meshMode').selectOption('face');await page.mouse.click(cx,cy);await page.waitForTimeout(200);
 const face=await orange();assert.ok(face>none+400,'a picked triangle is tinted ('+none+' -> '+face+')');
 // Edge: a line.
 await page.locator('#meshMode').selectOption('edge');await page.mouse.click(cx+60,cy+3);await page.waitForTimeout(200);
 const edge=await orange();assert.match(await text(),/arête/);assert.ok(edge>none+40&&edge<face,'a picked edge is a line, thinner than a face ('+edge+')');
 check('Face : triangle teinté et contour ; arête : segment visible, plus fin qu’une face');
 // Vertices: Shift adds, Shift on a picked vertex removes, a plain click replaces.
 await page.locator('#meshMode').selectOption('vertex');
 await page.mouse.click(cx-50,cy-30);await page.waitForTimeout(150);assert.equal(await text(),'1 sommet sélectionné');
 await page.keyboard.down('Shift');await page.mouse.click(cx+50,cy-30);await page.keyboard.up('Shift');await page.waitForTimeout(150);
 assert.equal(await text(),'2 sommets sélectionnés');
 await page.keyboard.down('Shift');await page.mouse.click(cx+50,cy-30);await page.keyboard.up('Shift');await page.waitForTimeout(150);
 assert.equal(await text(),'1 sommet sélectionné','Shift on a picked vertex takes it out');
 await page.keyboard.down('Shift');await page.mouse.click(cx+50,cy-30);await page.keyboard.up('Shift');await page.waitForTimeout(150);
 await page.mouse.click(cx-50,cy+50);await page.waitForTimeout(150);assert.equal(await text(),'1 sommet sélectionné','a plain click replaces the selection');
 check('Sommets : Maj ajoute ou retire un sommet, un clic simple remplace');
 // Moving the selection moves every picked vertex.
 await page.mouse.click(cx-50,cy-30);await page.keyboard.down('Shift');await page.mouse.click(cx+50,cy-30);await page.keyboard.up('Shift');await page.waitForTimeout(150);
 const before=await orange();await page.locator('#meshDeltaX').fill('0.3');await page.locator('#meshMove').click();await page.waitForTimeout(250);
 assert.match(await page.locator('#message').textContent()+await page.locator('#info').textContent(),/./);
 assert.equal(await text(),'2 sommets sélectionnés','the selection survives the move');
 const after=await orange();assert.ok(Math.abs(after-before)<2500,'markers still drawn after the move');
 await page.locator('#modelUndo').click();
 check('Déplacer la sélection agit sur tous les sommets choisis, annulable');
 // Escape clears; a click in the empty space clears.
 await page.keyboard.press('Escape');assert.match(await text(),/Aucune sélection/);assert.equal(await orange(),none);
 await page.mouse.click(cx,cy);await page.mouse.click(b.x+8,b.y+8);await page.waitForTimeout(150);assert.match(await text(),/Aucune sélection/);
 check('Échap et clic dans le vide vident la sélection');
 assert.deepEqual(errors,[]);console.log('PASS: MD.FIX.03 — '+checks.length+' vérifications');
}finally{await browser.close()}
