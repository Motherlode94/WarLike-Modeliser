// MD.FIX.02 — interface and ergonomics, checked in Chromium with real interactions: update pill in the top bar, tools
// greyed by mode, selection wording, Outliner focus, fading messages, panel widths, small windows, saved preferences.
// Same environment as tests/browser-md-fix01b.mjs (server on 8765; WARLIKE_THREE_DIR and WARLIKE_CHROMIUM offline).
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const URL_=process.env.WARLIKE_URL||'http://127.0.0.1:8765/',threeDir=process.env.WARLIKE_THREE_DIR||'';
const browser=await chromium.launch({headless:true,executablePath:process.env.WARLIKE_CHROMIUM||undefined,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const checks=[],errors=[],check=name=>{checks.push(name);console.log('✓ '+name)};
try{
 const context=await browser.newContext({viewport:{width:1366,height:820}});
 if(threeDir)await context.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\//,async route=>{const rel=new URL(route.request().url()).pathname.replace(/^\/npm\/three@[^/]+\//,'');try{await route.fulfill({status:200,contentType:'text/javascript',body:await readFile(path.join(threeDir,rel))})}catch{await route.fulfill({status:404,body:''})}});
 // Preferences saved by an earlier version of Modeliser: theme and panel widths.
 await context.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('warlike.modeliser.panels.v1',JSON.stringify({left:300,right:380}));localStorage.setItem('warlike-modeliser.theme','midnight')}});
 const page=await context.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto(URL_,{waitUntil:'load'});await page.waitForFunction(()=>document.documentElement.dataset.backup==='ready');
 const widths=()=>page.evaluate(()=>{const c=getComputedStyle(document.querySelector('.layout'));return [c.getPropertyValue('--model-left'),c.getPropertyValue('--model-right'),localStorage.getItem('warlike.modeliser.panels.v1')]});
 const tab=name=>page.locator('.model-inspector-tabs').getByRole('button',{name,exact:true}).click();
 const message=()=>page.locator('#message').textContent();
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'midnight');
 assert.deepEqual(await widths(),['300px','380px','{"left":300,"right":380}']);
 check('Préférences enregistrées reprises : thème et largeurs des panneaux');

 // ---- update notice: a pill in the top bar ----
 await page.locator('#tab3d').click();await page.locator('[data-primitive="cube"]').click();
 const pill=await page.locator('.warlike-update-notice').evaluate(e=>{const r=e.getBoundingClientRect(),h=document.querySelector('header').getBoundingClientRect(),a=document.querySelector('aside.right').getBoundingClientRect();return {inHeader:e.parentElement.tagName==='HEADER'&&r.bottom<=h.bottom+1,overInspector:!(r.right<=a.left||r.left>=a.right||r.bottom<=a.top||r.top>=a.bottom),height:Math.round(r.height),position:getComputedStyle(e).position,label:e.querySelector('summary').getAttribute('aria-label')}});
 assert.deepEqual(pill,{inHeader:true,overInspector:false,height:28,position:'relative',label:'Mises à jour en cours'});
 await page.locator('.warlike-update-notice summary').focus();await page.keyboard.press('Enter');
 assert.equal(await page.locator('.warlike-update-notice p').isVisible(),true);assert.match(await page.locator('.warlike-update-notice p').textContent(),/^WarLike évolue/);
 await page.keyboard.press('Enter');assert.equal(await page.locator('.warlike-update-notice').evaluate(e=>e.open),false);
 check('Mises à jour : pastille dans la barre supérieure, ouvrable au clavier, plus rien par-dessus l’Inspector');

 // ---- tools greyed by mode, never a mode change ----
 await tab('Maillage');await page.evaluate(()=>{for(const d of document.querySelectorAll('aside.right details'))d.open=true});
 const tools=()=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('[data-needs-mode]')].map(b=>[b.id||b.textContent.trim(),[b.getAttribute('aria-disabled')==='true',b.title]])));
 let t=await tools();
 assert.deepEqual(t.meshExtrude,[true,'Disponible en mode Triangle (mode actuel : Objet)']);assert.deepEqual(t.Chanfreiner,[true,'Disponible en mode Arête (mode actuel : Objet)']);
 assert.deepEqual(t.meshMove,[true,'Disponible en mode Sommet, Arête, Triangle (mode actuel : Objet)']);assert.deepEqual([t.meshSubdivide,t.modelMirror,t['Fusionner sommets identiques']],[[false,''],[false,''],[false,'']]);
 await page.locator('#meshExtrude').focus();assert.equal(await page.evaluate(()=>document.activeElement.id),'meshExtrude','a greyed tool stays reachable with the keyboard');
 await page.keyboard.press('Enter');
 assert.equal(await message(),'« Extruder la face » fonctionne en mode Triangle. Choisis ce mode dans la liste « Mode ».');assert.equal(await page.locator('#meshMode').inputValue(),'object','the mode is not changed for the user');
 await page.locator('#meshMode').selectOption('face');t=await tools();
 assert.deepEqual([t.meshExtrude,t.meshInset,t.meshMove,t.Chanfreiner[0],t.meshSubdivide],[[false,''],[false,''],[false,''],true,[true,'Disponible en mode Objet (mode actuel : Triangle)']]);
 assert.deepEqual(await page.evaluate(()=>['sculptBrush','sculptRadius','sculptStrength'].map(id=>document.getElementById(id).disabled)),[true,true,true]);
 await page.locator('#meshMode').selectOption('sculpt');assert.deepEqual(await page.evaluate(()=>['sculptBrush','sculptRadius'].map(id=>document.getElementById(id).disabled)),[false,false]);
 check('Outils incompatibles grisés avec le mode nécessaire en infobulle ; un clic explique, sans changer de mode');

 // ---- selection wording ----
 const box=await page.locator('#scene').boundingBox(),pick=async mode=>{await page.locator('#meshMode').selectOption(mode);await page.mouse.click(box.x+box.width/2,box.y+box.height/2);await page.waitForTimeout(150);return page.locator('#meshSelection').textContent()};
 assert.deepEqual([await pick('face'),await pick('edge'),await pick('vertex')],['1 triangle sélectionné (3 sommets)','1 arête sélectionnée (2 sommets)','1 sommet sélectionné']);
 await page.locator('#meshMode').selectOption('object');assert.equal(await page.locator('#meshSelection').textContent(),'Aucune sélection');
 check('Sélection : « 1 triangle sélectionné », « 1 arête sélectionnée », « 1 sommet sélectionné »');

 // ---- Outliner: one line per object, keyboard focus kept ----
 await page.locator('[data-primitive="sphere"]').click();
 const rows=await page.locator('#modelOutliner button').evaluateAll(b=>b.map(x=>x.offsetHeight));assert.ok(rows.every(h=>h<=40),'rows '+rows);
 await page.locator('#modelOutliner button').first().focus();await page.keyboard.press('Enter');
 assert.deepEqual(await page.evaluate(()=>[document.activeElement.closest('#modelOutliner')!==null,document.activeElement.getAttribute('aria-pressed')]),[true,'true']);
 await page.keyboard.press('Tab');await page.keyboard.press('Enter');assert.deepEqual(await page.locator('#modelOutliner button').evaluateAll(b=>b.map(x=>x.getAttribute('aria-pressed'))),['false','true']);
 check('Outliner : une ligne par objet, le focus clavier reste dans la liste après un choix');

 // ---- messages, zoom buttons, title bar ----
 await tab('Maillage');await page.locator('#meshInspect').click();assert.match(await message(),/^Maillage analysé : \d+ triangles/);
 assert.equal(await page.locator('#message').evaluate(e=>e.classList.contains('toast-idle')),false);
 await page.waitForFunction(()=>document.querySelector('#message').classList.contains('toast-idle')&&getComputedStyle(document.querySelector('#message')).opacity==='0',null,{timeout:12000});
 assert.match(await page.locator('#info').textContent(),/^Maillage analysé/,'the last message stays in the title bar');
 const bar=await page.evaluate(()=>{const t=document.querySelector('.toolbar').getBoundingClientRect(),inside=id=>{const r=document.getElementById(id).getBoundingClientRect();return r.top>=t.top-1&&r.bottom<=t.bottom+1&&r.right<=t.right+1};return {buttons:['minus','plus','fit'].map(inside),text:[document.getElementById('minus').textContent,document.getElementById('plus').textContent],labels:[document.getElementById('minus').getAttribute('aria-label'),document.getElementById('plus').getAttribute('aria-label')],oneLine:document.getElementById('info').getBoundingClientRect().height<24}});
 assert.deepEqual(bar,{buttons:[true,true,true],text:['',''],labels:['Zoom arrière','Zoom avant'],oneLine:true});
 check('Messages : affichés puis effacés de la vue, conservés dans la barre de titre ; boutons de zoom nets et dans la barre');

 // ---- panels: resize with mouse and keyboard, narrow window keeps the saved choice ----
 const left=page.locator('.model-splitter-left');await left.focus();await page.keyboard.press('ArrowRight');assert.deepEqual(await widths(),['312px','380px','{"left":312,"right":380}']);
 const r=await page.locator('.model-splitter-right').boundingBox();await page.mouse.move(r.x+r.width/2,r.y+200);await page.mouse.down();await page.mouse.move(r.x+r.width/2+40,r.y+200,{steps:4});await page.mouse.up();
 assert.deepEqual(await widths(),['312px','340px','{"left":312,"right":340}']);
 await page.setViewportSize({width:1000,height:640});await page.waitForTimeout(250);
 const narrow=await widths();assert.deepEqual([narrow[1]!=='340px',narrow[2]],[true,'{"left":312,"right":340}'],'a narrow window shows narrower panels without rewriting the saved widths');
 await left.focus();await page.keyboard.press('ArrowLeft');await page.setViewportSize({width:1366,height:820});await page.waitForTimeout(250);
 const back=await widths();assert.equal(back[1],'340px','the right panel finds its width again');assert.ok(parseFloat(back[0])<312,'the left panel was resized from what was shown');
 await left.dblclick();assert.equal((await widths())[0],'225px','double-click restores the default width');
 check('Panneaux : redimensionnement souris et clavier ; une fenêtre étroite ne réécrit plus les largeurs enregistrées');

 // ---- small windows: nothing off-screen, no sideways scroll, panels scroll ----
 const sizes=[];
 for(const [w,h] of [[1024,640],[800,600],[420,800],[360,640]]){await page.setViewportSize({width:w,height:h});await page.waitForTimeout(250);
  const s=await page.evaluate(()=>{const d=document.documentElement;return {sideways:d.scrollWidth>innerWidth,off:[...document.querySelectorAll('header *,aside button,aside input,aside select,.toolbar *')].filter(e=>e.offsetParent&&(e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().left<-1)).length,panels:['aside.left','aside.right'].map(q=>{const e=document.querySelector(q);return /auto|scroll/.test(getComputedStyle(e).overflowY)&&e.clientHeight>60}),stage:Math.round(document.querySelector('#scene').getBoundingClientRect().height)}});
  assert.deepEqual([s.sideways,s.off,s.panels],[false,0,[true,true]],w+'×'+h+' '+JSON.stringify(s));assert.ok(s.stage>=200,w+'×'+h+' viewport height '+s.stage);sizes.push(w+'×'+h);
  await page.locator('aside.right').evaluate(e=>{e.scrollTop=e.scrollHeight});assert.ok(await page.locator('aside.right').evaluate(e=>e.scrollTop>0),'the Inspector scrolls at '+w+'×'+h);}
 check('Petites fenêtres ('+sizes.join(', ')+') : aucun contrôle hors écran, pas de défilement horizontal, panneaux défilables');

 // ---- keyboard: visible focus everywhere on the way ----
 await page.setViewportSize({width:1366,height:820});await page.waitForTimeout(200);await page.locator('#theme').focus();const walk=[];
 for(let i=0;i<16;i++){await page.keyboard.press('Tab');walk.push(await page.evaluate(()=>{const e=document.activeElement,c=getComputedStyle(e);return [e.id||e.textContent.trim().slice(0,16)||e.tagName,c.outlineStyle!=='none'&&parseFloat(c.outlineWidth)>0]}))}
 assert.ok(walk.every(([,ring])=>ring),'focus ring missing: '+JSON.stringify(walk.filter(([,ring])=>!ring)));assert.ok(walk.some(([name])=>name==='Mises à jour')&&walk.some(([name])=>name==='tab3d'));
 check('Clavier : '+walk.length+' arrêts de tabulation consécutifs, tous avec un contour de focus visible');

 // ---- preferences still there after a reload ----
 await page.reload({waitUntil:'load'});
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'midnight');assert.deepEqual(Object.keys(JSON.parse((await widths())[2])),['left','right']);
 assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage).filter(k=>/theme|panels/.test(k)).sort()),['warlike-modeliser.theme','warlike.modeliser.panels.v1'],'same storage keys as before');
 check('Après rechargement : thème et disposition conservés, mêmes clés de stockage');
 assert.deepEqual(errors,[],'unexpected JavaScript errors');
 console.log('PASS: MD.FIX.02 — '+checks.length+' vérifications');
}finally{await browser.close()}
