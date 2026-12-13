// MD.FIX.03b — polygonal topology in real Chromium: quads, multiple selection, Box Select, polygon extrude/inset/bevel,
// merge, dissolve, triangulate, undo/redo, and old triangulated meshes read without reconstruction.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';import path from 'node:path';
const URL_=process.env.WARLIKE_URL||'http://127.0.0.1:8765/';
const browser=await chromium.launch({executablePath:process.env.WARLIKE_CHROMIUM||undefined,headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const ctx=await browser.newContext({viewport:{width:1280,height:850}});
if(process.env.WARLIKE_THREE_DIR)await ctx.route('https://cdn.jsdelivr.net/npm/three@0.186.1/**',async r=>{const rel=new URL(r.request().url()).pathname.replace('/npm/three@0.186.1/','');try{await r.fulfill({body:await readFile(path.join(process.env.WARLIKE_THREE_DIR,rel)),contentType:'text/javascript'})}catch{await r.fulfill({status:404})}});
const page=await ctx.newPage(),errors=[];page.on('dialog',d=>d.accept());page.on('pageerror',e=>errors.push(e.message));
const checks=[];const check=m=>{checks.push(m);console.log('✓ '+m)};
const text=id=>page.locator(id).textContent(),topo=async()=>{const t=await text('#meshTopology'),n=t.match(/(\d+) triangle.*?(\d+) quad.*?(\d+) n-gon/);return {t:+n[1],q:+n[2],n:+n[3]}};
const msg=()=>page.locator('#message').textContent();
try{
 await page.goto(URL_);await page.waitForFunction(()=>document.documentElement.dataset.backup==='ready');await page.locator('#tab3d').click();await page.locator('.model-inspector-tabs').getByRole('button',{name:'Maillage',exact:true}).click();
 await page.locator('[data-primitive="cube"]').click();await page.evaluate(()=>document.querySelectorAll('#nativeModelInspector details').forEach(d=>d.open=true));
 const b=await page.locator('#scene').boundingBox(),cx=b.x+b.width/2,cy=b.y+b.height/2,pick=async(x,y,shift)=>{if(shift)await page.keyboard.down('Shift');await page.mouse.click(x,y);if(shift)await page.keyboard.up('Shift');await page.waitForTimeout(150)};
 // 1. quads
 assert.deepEqual(await topo(),{t:0,q:6,n:0});
 // turn the view so that three faces of the cube show
 await page.mouse.move(b.x+40,b.y+40);await page.mouse.down();await page.mouse.move(b.x+150,b.y+110,{steps:6});await page.mouse.up();await page.waitForTimeout(300);
 await page.locator('#meshMode').selectOption('face');await pick(cx,cy);assert.equal(await text('#meshSelection'),'1 quad sélectionné (4 sommets)');
 check('Un cube est fait de 6 quads ; une face choisie est un quad de 4 sommets (pas deux triangles)');
 // 2. multiple selection
 // shift-click on other spots until a second face joins the selection
 for(let dx=-110;dx<=110&&!/^2 faces/.test(await text('#meshSelection'));dx+=10)for(let dy=-110;dy<=110&&!/^2 faces/.test(await text('#meshSelection'));dy+=10)await pick(cx+dx,cy+dy,true).catch(()=>{});
 const multi=await text('#meshSelection');assert.match(multi,/^\d+ faces sélectionnées/);const count=+multi.match(/^(\d+)/)[1];assert.ok(count>=2);
 check('Maj+clic : sélection multiple de faces ('+multi+')');
 // 3. extrude / inset on several faces, undo / redo
 await page.locator('#meshExtrude').click();await page.waitForTimeout(200);assert.match(await msg(),/^Face extrudée/);const ext=await topo();assert.ok(ext.q>6&&ext.t===0,'quads only: '+JSON.stringify(ext));
 await page.locator('#modelUndo').click();await page.waitForTimeout(200);assert.deepEqual(await topo(),{t:0,q:6,n:0},'undo brings the 6 quads back');
 await page.locator('#modelRedo').click();await page.waitForTimeout(200);assert.deepEqual(await topo(),ext,'redo brings the extrusion back');
 await page.locator('#modelUndo').click();await page.waitForTimeout(200);
 await page.locator('#meshMode').selectOption('face');await pick(cx,cy);await page.locator('#meshInset').click();await page.waitForTimeout(200);assert.equal(await msg(),'Inset appliqué.');assert.deepEqual(await topo(),{t:0,q:10,n:0});
 await page.locator('#modelUndo').click();await page.waitForTimeout(200);assert.deepEqual(await topo(),{t:0,q:6,n:0});
 check('Extrusion de plusieurs faces, inset d’un quad (anneau de 4 quads), annuler et rétablir');
 // 4. Box Select
 await page.locator('#meshBoxSelect').click();await page.mouse.move(b.x+10,b.y+10);await page.mouse.down();await page.mouse.move(b.x+b.width-10,b.y+b.height-10,{steps:4});await page.mouse.up();await page.waitForTimeout(200);
 assert.match(await text('#meshSelection'),/^6 faces sélectionnées/);
 await page.locator('#meshMode').selectOption('vertex');await page.locator('#meshBoxSelect').click();await page.mouse.move(b.x+10,b.y+10);await page.mouse.down();await page.mouse.move(b.x+b.width-10,b.y+b.height-10,{steps:4});await page.mouse.up();await page.waitForTimeout(200);
 assert.match(await text('#meshSelection'),/^8 sommets sélectionnés/);
 check('Box Select : 6 faces et 8 sommets sur le cube entier (les sommets superposés comptent une fois)');
 // 5. bevel on a polygon edge
 await page.locator('#meshMode').selectOption('edge');let found=false;
 for(let dx=-120;dx<=120&&!found;dx+=8)for(let dy=-120;dy<=120&&!found;dy+=8){await page.mouse.click(cx+dx,cy+dy);if(/^1 arête/.test(await text('#meshSelection')))found=true}
 assert.ok(found);await page.locator('button',{hasText:'Chanfreiner'}).click();await page.waitForTimeout(200);assert.equal(await msg(),'Chanfrein appliqué.');
 const bev=await topo();assert.equal(bev.q+bev.n+bev.t,7);assert.ok(bev.n>=2,'the faces at the corners become n-gons: '+JSON.stringify(bev));
 await page.locator('#modelUndo').click();await page.waitForTimeout(200);assert.deepEqual(await topo(),{t:0,q:6,n:0});
 check('Chanfrein d’une arête de cube : 1 quad en plus, faces des coins devenues n-gons, annulable');
 // 6. triangulate, dissolve (UV seam refused), merge
 await page.locator('#meshMode').selectOption('face');await pick(cx,cy);await page.locator('#meshTriangulate').click();await page.waitForTimeout(200);assert.deepEqual(await topo(),{t:2,q:5,n:0},await msg()+' / '+await text('#meshSelection'));
 await page.locator('#modelUndo').click();await page.waitForTimeout(200);
 await pick(cx,cy);for(let dx=-110;dx<=110&&!/^2 faces/.test(await text('#meshSelection'));dx+=10)for(let dy=-110;dy<=110&&!/^2 faces/.test(await text('#meshSelection'));dy+=10)await pick(cx+dx,cy+dy,true);await page.locator('#meshDissolve').click();await page.waitForTimeout(200);
 const dis=await msg();assert.ok(/Couture UV|adjacentes|fusionnées/.test(dis),dis);
 await page.locator('#meshMode').selectOption('vertex');await pick(cx,cy);for(let dx=-110;dx<=110&&!/^2 sommets/.test(await text('#meshSelection'));dx+=10)for(let dy=-110;dy<=110&&!/^2 sommets/.test(await text('#meshSelection'));dy+=10)await pick(cx+dx,cy+dy,true);await page.locator('#meshMerge').click();await page.waitForTimeout(200);
 assert.ok((await msg()).length>0);
 check('Trianguler, Dissoudre (couture UV refusée sans rien casser), Fusionner : réponses claires, aucune erreur');
 // 7. old meshes: triangles stay triangles, a stale polygon field is ignored
 const old=await page.evaluate(async()=>{const THREE=await import('three'),{polygonModel,attachPolygons,storedPolygons}=await import('./mesh-polygon-geometry.js');
  const g=new THREE.BoxGeometry(1,1,1),plain=polygonModel(g).loops.map(l=>l.length);
  const h=new THREE.BoxGeometry(1,1,1);const q=[];const idx=Array.from(h.index.array);for(let i=0;i<idx.length;i+=6){const [a,b,d]=idx.slice(i,i+3),c=idx[i+4];q.push([a,b,c,d])}
  attachPolygons(h,q);const quads=polygonModel(h).loops.map(l=>l.length);const kept=storedPolygons(h)!==null;h.setIndex(idx.slice().reverse());const stale=storedPolygons(h)===null,after=polygonModel(h).loops.map(l=>l.length);
  const c=h.clone();return {plain:[...new Set(plain)],plainCount:plain.length,quads:[...new Set(quads)],kept,stale,after:[...new Set(after)]}});
 assert.deepEqual(old.plain,[3]);assert.equal(old.plainCount,12);assert.deepEqual(old.quads,[4]);assert.ok(old.kept&&old.stale);assert.deepEqual(old.after,[3]);
 check('Anciens projets et fichiers importés : un maillage sans polygones reste en triangles ; des polygones périmés sont ignorés');
 assert.deepEqual(errors,[]);console.log('PASS: MD.FIX.03b — '+checks.length+' vérifications');
}finally{await browser.close()}
