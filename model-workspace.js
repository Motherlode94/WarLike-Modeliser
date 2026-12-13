import {generateLodGeometries} from './mesh-decimate.js';
import {bindPbrMaps,validPbrMaps} from './pbr-maps.js';
import {uvIslands,transformUVIsland} from './uv-islands.js';
import {pickTriangleElement} from './mesh-element-selection.js';
import * as THREE from 'three';
import {cutQuadStrip} from './mesh-quad-cut.js';
import {bevelEdge} from './mesh-bevel.js';
import {weldStatic} from './mesh-weld.js';
import {edgeSlide} from './mesh-edge-slide.js';
import {bindRigPlayback} from './rig-playback.js';
import {validWeights} from './skin-core.js';
import {triangleAtlas} from './uv-atlas.js';
import {splitSelectedEdges} from './mesh-strip-refinement.js';
import {booleanGeometry} from './mesh-boolean.js';
import {bindBoneKeys,validBoneKeys} from './bone-keyframes.js';
import {splitEdge} from './mesh-edge-split.js';
import {bindSkinPreview} from './skin-preview.js';
import {bindModifierPreview} from './modifier-preview.js';
import {faceOperation} from './mesh-face-operations.js';
import {bindRigPreview,validRig} from './rig-guide.js';
import {subdivideTriangles} from './mesh-subdivision.js';
import {bindTimeline,validKeys} from './model-timeline.js';
import {bindObjectGroups} from './object-groups.js';
import {meshStats,cleanTriangles} from './mesh-diagnostics.js';
import {sculptGeometry} from './sculpt-tools.js';
import {readModel,exportStatic} from './model-formats.js';
import {bindTexturePaint,validTexture} from './texture-paint.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import {dropUnusedMaterialGroups,validateTopologyInput} from './mesh-operation-guard.js';
import {polygonModel,geometryFromResult,attachPolygons,clearPolygons,pairPrimitiveQuads,storedPolygons,loopsMatchIndex} from './mesh-polygon-geometry.js';
import {extrudeFaces,insetFaces,bevelPolygonEdge,mergeVertices,dissolveEdges,dissolveVertices,dissolveFaces,triangulateFaces,nearestFaceEdge,nearestFaceVertex,keyOf,triangulateLoop,polygonStats} from './mesh-polygons.js';
// MD.FIX.01 — a key typed in a text field or a number field belongs to that field, never to the 3D shortcuts.
// A list keeps its letters (type-ahead) but has no use for Ctrl+Z, Ctrl+Y or Suppr: pass {lists:false} for those.
export const typingTarget=(t,{lists=true}={})=>{const el=t?.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"]');if(!el)return false;if(el.tagName==='SELECT')return lists;return !(el.tagName==='INPUT'&&['checkbox','radio','range','button','submit','reset','file','color'].includes(el.type))};
export function createModelWorkspace({scene,camera,renderer,orbit,notify}){
 const group=new THREE.Group();group.name='Modeliser';scene.add(group);
 const transform=new TransformControls(camera,renderer.domElement);scene.add(transform.getHelper());transform.setSpace('local');
 let selected=null,enabled=false,serial=0,editMode='object',picked=[],selFaces=[],selEdges=[],faceSizes=[],boxMode=false;
 const past=[],future=[];let restoring=false,gesture=null;
 // MD.FIX.01 — listeners told after every change of the scene (edit, undo, redo, file opened): the automatic backup.
 const changeListeners=[];let dirty=false;const changed=()=>{dirty=true;for(const fn of changeListeners)try{fn()}catch{}};
 function updateHistory(){document.getElementById('modelUndo').disabled=!past.length;document.getElementById('modelRedo').disabled=!future.length}
 function checkpoint(before=serialize()){rigPlayback.clear();modifierPreview.clear();if(restoring)return;past.push(before);if(past.length>24)past.shift();future.length=0;updateHistory();changed()}
 function travel(source,target){if(!source.length)return;const current=serialize(),next=source.pop();restoring=true;try{restore(next);target.push(current)}finally{restoring=false;updateHistory();changed()}}
 document.getElementById('modelUndo').onclick=()=>travel(past,future);document.getElementById('modelRedo').onclick=()=>travel(future,past);
 document.getElementById('modelSnap').onchange=e=>{const on=e.target.checked;transform.setTranslationSnap(on ? .25 : null);transform.setRotationSnap(on?Math.PI/12:null);transform.setScaleSnap(on ? .1 : null)};
 document.getElementById('modelPivotSpace').onchange=e=>transform.setSpace(e.target.value);
 document.addEventListener('keydown',e=>{
  if(!enabled||typingTarget(e.target,{lists:false})||document.querySelector('dialog[open]'))return;
  const key=e.key.toLowerCase();
  if(key==='escape'&&editMode!=='object'&&picked.length){e.preventDefault();showSelection([]);return}
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&['z','y'].includes(key)){e.preventDefault();e.stopImmediatePropagation();const redo=e.shiftKey||key==='y';travel(redo?future:past,redo?past:future);return}
  // Suppr removes the selected object, in Object mode only: in the mesh modes it would be mistaken for « delete the selection ».
  if(e.key==='Delete'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat&&selected&&editMode==='object'){e.preventDefault();const name=selected.name;remove();notify('« '+name+' » supprimé. Ctrl+Z pour annuler.')}
 },true);
 const uvCanvas=document.getElementById('uvCanvas'),uvCtx=uvCanvas.getContext('2d');
 function drawUV(){uvCtx.clearRect(0,0,256,256);uvCtx.fillStyle='#20242b';uvCtx.fillRect(0,0,256,256);uvCtx.strokeStyle='#52616c';for(let i=0;i<=256;i+=32){uvCtx.beginPath();uvCtx.moveTo(i,0);uvCtx.lineTo(i,256);uvCtx.moveTo(0,i);uvCtx.lineTo(256,i);uvCtx.stroke()}const g=selected?.geometry,u=g?.attributes.uv;if(!u)return;const n=g.index?g.index.count:u.count;const highlighted=typeof islandGeometry!=='undefined'&&islandGeometry===g?new Set(islandGroups[Number(islandSelect.value)]||[]):new Set();for(let i=0;i<n;i+=3){const first=g.index?g.index.getX(i):i;uvCtx.strokeStyle=highlighted.has(first)?'#ffb75e':'#8de0cc';uvCtx.beginPath();for(let j=0;j<3;j++){const k=g.index?g.index.getX(i+j):i+j;const x=u.getX(k)*256,y=(1-u.getY(k))*256;j?uvCtx.lineTo(x,y):uvCtx.moveTo(x,y)}uvCtx.closePath();uvCtx.stroke()}}
 document.getElementById('uvProject').onclick=()=>{if(!selected)return;checkpoint();const g=selected.geometry,p=g.attributes.position,axis=document.getElementById('uvAxis').value;g.computeBoundingBox();const a=axis==='x'?1:0,b=axis==='z'?1:2,lo=g.boundingBox.min.toArray(),hi=g.boundingBox.max.toArray(),uv=[];for(let i=0;i<p.count;i++){const v=[p.getX(i),p.getY(i),p.getZ(i)];uv.push((v[a]-lo[a])/Math.max(1e-8,hi[a]-lo[a]),(v[b]-lo[b])/Math.max(1e-8,hi[b]-lo[b]))}g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));drawUV()};
 const atlasButton=document.createElement('button');atlasButton.type='button';atlasButton.className='full';atlasButton.textContent='UV Atlas automatique (faces séparées)';document.getElementById('uvProject').after(atlasButton);atlasButton.onclick=()=>{if(!selected||editMode!=='object'||selected.userData.rig)return notify('Sélectionne un maillage statique en mode Objet.');if(selected.material.map)return notify('Atlas réservé aux maillages non texturés pour préserver le mapping existant.');try{const next=triangleAtlas(selected.geometry);checkpoint();selected.geometry.dispose();selected.geometry=next;refresh();notify('Atlas UV créé.')}catch(e){notify(e.message)}};
 document.getElementById('uvApply').onclick=()=>{const u=selected?.geometry.attributes.uv;if(!u)return notify('Projette les UV d’abord.');const values=['uvOffsetU','uvOffsetV','uvScale','uvAngle'].map(id=>Number(document.getElementById(id).value));if(!values.every(Number.isFinite)||values[2]<=0||values[2]>100)return notify('Paramètres UV invalides.');const [du,dv,scale,degrees]=values,r=degrees*Math.PI/180,c=Math.cos(r),s=Math.sin(r);checkpoint();for(let i=0;i<u.count;i++){const x=(u.getX(i)-.5)*scale,y=(u.getY(i)-.5)*scale;u.setXY(i,x*c-y*s+.5+du,x*s+y*c+.5+dv)}u.needsUpdate=true;drawUV()};
 const islandPanel=document.createElement('details');islandPanel.innerHTML='<summary>UV Islands · îlots indexés</summary><button type="button">Analyser les îlots</button><label>Îlot<select aria-label="Îlot UV"></select></label><button type="button">Transformer l’îlot sélectionné</button><output role="status"></output><p>Utilise les valeurs U/V, échelle et angle ci-dessus. Les coutures à indices séparés restent distinctes.</p>';
 document.getElementById('uvCanvas').after(islandPanel);
 const islandSelect=islandPanel.querySelector('select'),[analyzeIslands,applyIsland]=islandPanel.querySelectorAll('button'),islandStatus=islandPanel.querySelector('output');
 let islandGeometry=null,islandGroups=[];
 function analyzeUVIslands(){
  const g=selected?.geometry,u=g?.attributes.uv;
  islandGeometry=null;islandGroups=[];islandSelect.replaceChildren();
  if(!u)throw Error('Projette les UV d’abord.');
  const indices=g.index?Array.from(g.index.array):Array.from({length:u.count},(_,i)=>i);
  islandGroups=uvIslands(indices,u.count);islandGeometry=g;
  islandGroups.forEach((ids,i)=>islandSelect.add(new Option('Îlot '+(i+1)+' · '+ids.length+' sommets',String(i))));
  islandStatus.textContent=islandGroups.length+' îlot(s) indexé(s).';
 }
 analyzeIslands.onclick=()=>{try{analyzeUVIslands();drawUV()}catch(e){islandStatus.textContent=e.message}};
 islandSelect.onchange=drawUV;
 applyIsland.onclick=()=>{try{
  const g=selected?.geometry;if(!g||g!==islandGeometry)throw Error('Analyse de nouveau le maillage sélectionné.');
  const u=g.attributes.uv,ids=islandGroups[Number(islandSelect.value)];if(!u||!ids)throw Error('Îlot absent.');
  const [du,dv,scale,degrees]=['uvOffsetU','uvOffsetV','uvScale','uvAngle'].map(id=>Number(document.getElementById(id).value));
  const result=transformUVIsland(u.array,ids,{du,dv,scale,degrees});checkpoint();u.array.set(result);u.needsUpdate=true;drawUV();islandStatus.textContent='Transformation de l’îlot appliquée.';
 }catch(e){islandStatus.textContent=e.message}};
 let sculptStroke=null;
 function endSculpt(){if(!sculptStroke)return;const stroke=sculptStroke;sculptStroke=null;orbit.enabled=true;if(stroke.changed)checkpoint(stroke.before)}
 function sculptHit(e){const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);return selected?ray.intersectObject(selected,false)[0]:null}
 renderer.domElement.addEventListener('pointerdown',e=>{if(!enabled||editMode!=='sculpt'||!selected||selected.userData.rig||e.button!==0)return;const hit=sculptHit(e);if(!hit?.face)return;const center=selected.worldToLocal(hit.point.clone());sculptStroke={before:serialize(),center,normal:hit.face.normal.clone().normalize(),changed:false,x:e.clientX,y:e.clientY};orbit.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);e.preventDefault();e.stopImmediatePropagation();applySculpt(e)},true);
 function applySculpt(e){if(!sculptStroke||!selected)return;const mode=document.getElementById('sculptBrush').value,radius=Number(document.getElementById('sculptRadius').value),strength=Number(document.getElementById('sculptStrength').value),hit=sculptHit(e);let center=sculptStroke.center,normal=sculptStroke.normal,delta=new THREE.Vector3();
 if(mode==='grab'){const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1),factor=camera.position.distanceTo(selected.getWorldPosition(new THREE.Vector3()))*.0015;const world=right.multiplyScalar((e.clientX-sculptStroke.x)*factor).addScaledVector(up,-(e.clientY-sculptStroke.y)*factor),origin=selected.worldToLocal(selected.getWorldPosition(new THREE.Vector3()));delta=selected.worldToLocal(selected.getWorldPosition(new THREE.Vector3()).add(world)).sub(origin)}else{if(!hit?.face)return;center=selected.worldToLocal(hit.point.clone());normal=hit.face.normal.clone().normalize()}
 sculptStroke.x=e.clientX;sculptStroke.y=e.clientY;sculptStroke.changed=sculptGeometry(selected.geometry,center,normal,mode,radius,['grab','smooth','clay','flatten','crease'].includes(mode)?strength:strength*.08,delta)||sculptStroke.changed}
 renderer.domElement.addEventListener('pointermove',e=>{if(!sculptStroke)return;e.preventDefault();e.stopImmediatePropagation();applySculpt(e)},true);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])renderer.domElement.addEventListener(type,e=>{if(sculptStroke){endSculpt();e.stopImmediatePropagation()}},true);
 const markers=new THREE.Group();scene.add(markers);
 function clearMarkers(){for(const o of [...markers.children]){markers.remove(o);o.geometry.dispose();o.material.dispose()}}
 // MD.FIX.02 — the Mesh tab says what is selected in the words of the mode, and the tools that act on picked elements stay off until there are some.
 // MD.FIX.03b — faces are polygons: the text says triangle, quad or n-gon, and counts what is picked in the words of the mode.
 const selectionText=()=>{const el=document.getElementById('meshSelection');if(!el)return;
  const info=document.getElementById('meshTopology');if(info){try{const t=selected?polygonStats(polygonModel(selected.geometry).loops):null;info.textContent=t?'Faces : '+t.triangles+' triangle(s) · '+t.quads+' quad(s) · '+t.ngons+' n-gon(s)':'Aucun objet sélectionné'}catch{info.textContent=''}}
  if(!selected){el.textContent='Aucune sélection';return}
  if(editMode==='object'||editMode==='sculpt'){el.textContent='Aucune sélection';return}
  const plural=(k,one,many)=>k+' '+(k>1?many:one),nF=selFaces.length,nE=selEdges.length,nV=picked.length;
  el.textContent=editMode==='face'?(!nF?'Aucune sélection':nF===1?'1 '+(faceSizes[0]===3?'triangle':faceSizes[0]===4?'quad':'n-gon')+' sélectionné ('+faceSizes[0]+' sommets)':nF+' faces sélectionnées ('+nV+' sommets)')
   :editMode==='edge'?(!nE?'Aucune sélection':nE===1?'1 arête sélectionnée (2 sommets)':nE+' arêtes sélectionnées')
   :(!nV?'Aucune sélection':plural(nV,'sommet sélectionné','sommets sélectionnés'))};
 const refreshMeshTools=()=>{
  // MD.FIX.02 keeps incompatible tools keyboard-reachable and explains their mode.
  // Do not disable existing tools just because nothing is selected: their handlers explain the requirement.
  const box=document.getElementById('meshBoxSelect');if(box){const can=!!selected&&['vertex','edge','face'].includes(editMode);if(!can)boxMode=false;box.toggleAttribute('disabled',!can);box.setAttribute('aria-pressed',String(boxMode))}};
 function setEditMode(mode){stopWeights();stopUV();modifierPreview.clear();endSculpt();editMode=mode;picked=[];selFaces=[];selEdges=[];boxMode=false;clearMarkers();transform.detach();if(enabled&&selected&&mode==='object'&&!paintToggle.checked)transform.attach(selected);selectionText(0);refreshMeshTools();syncToolModes()}
 // The selection is {vertices, edges, faces} (faces = polygon indices). `picked` stays the flat list of vertex ids that Move, weights and the like use.
 function setSelection(sel={}){
  const m=selected?polygonModel(selected.geometry):null,count=m?m.pos.length/3:0;
  selFaces=m&&editMode==='face'?[...new Set(sel.faces||[])].filter(f=>Number.isInteger(f)&&f>=0&&f<m.loops.length):[];
  selEdges=m&&editMode==='edge'?(sel.edges||[]).filter(e=>e.length===2&&e.every(i=>Number.isInteger(i)&&i>=0&&i<count)):[];
  picked=!m?[]:editMode==='face'?[...new Set(selFaces.flatMap(f=>m.loops[f]))]:editMode==='edge'?[...new Set(selEdges.flat())]:(sel.vertices||[]).filter(i=>Number.isInteger(i)&&i>=0&&i<count);
  faceSizes=m?selFaces.map(f=>m.loops[f].length):[];clearMarkers();
  if(selected&&m){
   const world=i=>selected.localToWorld(new THREE.Vector3(m.pos[3*i],m.pos[3*i+1],m.pos[3*i+2])),mark=o=>{o.renderOrder=999;o.userData.selectionMarker=editMode;markers.add(o)},orange=()=>({color:0xffaa22,depthTest:false});
   // MD.FIX.03 — each element is drawn as what it is: a tinted polygon and its outline, a line for an edge, points for vertices.
   if(selFaces.length){const fill=[],outline=[];for(const f of selFaces){const loop=m.loops[f];try{for(const t of triangulateLoop(m.pos,loop))fill.push(...t.map(world))}catch{}loop.forEach((a,k)=>outline.push(world(a),world(loop[(k+1)%loop.length])))}
    mark(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(fill),new THREE.MeshBasicMaterial({...orange(),transparent:true,opacity:.35,side:THREE.DoubleSide})));mark(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(outline),new THREE.LineBasicMaterial(orange())))}
   if(selEdges.length)mark(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(selEdges.flatMap(e=>e.map(world))),new THREE.LineBasicMaterial(orange())));
   if(picked.length&&editMode!=='face')mark(new THREE.Points(new THREE.BufferGeometry().setFromPoints(picked.map(world)),new THREE.PointsMaterial({...orange(),size:9,sizeAttenuation:false})));
  }
  selectionText();refreshMeshTools()}
 const redrawSelection=()=>setSelection({vertices:picked,edges:selEdges,faces:selFaces});
 // Older callers hand over vertex ids: they are read in the words of the current mode.
 function showSelection(ids){
  if(editMode==='face'){const m=selected&&ids.length?polygonModel(selected.geometry):null,f=m?m.loops.findIndex(l=>ids.every(i=>l.includes(i))):-1;return setSelection({faces:f>=0?[f]:[]})}
  if(editMode==='edge'){const pairs=[];for(let i=0;i+1<ids.length;i+=2)pairs.push([ids[i],ids[i+1]]);return setSelection({edges:pairs})}
  setSelection({vertices:ids})}
 // Shift adds an element to the selection, or takes it out when it is already there, in every mode.
 function pickMesh(hit,extend=false){
  if(!hit?.face||hit.faceIndex==null){if(!extend)setSelection({});return}
  const m=polygonModel(selected.geometry),f=m.owner[hit.faceIndex];if(f===undefined){if(!extend)setSelection({});return}
  const point=selected.worldToLocal(hit.point.clone()).toArray(),same=(a,b)=>keyOf(m.pos,a)===keyOf(m.pos,b);
  if(editMode==='face')return setSelection({faces:extend?(selFaces.includes(f)?selFaces.filter(x=>x!==f):[...selFaces,f]):[f]});
  if(editMode==='edge'){const e=nearestFaceEdge(m,f,point),has=x=>(same(x[0],e[0])&&same(x[1],e[1]))||(same(x[0],e[1])&&same(x[1],e[0]));return setSelection({edges:extend?(selEdges.some(has)?selEdges.filter(x=>!has(x)):[...selEdges,e]):[e]})}
  const one=nearestFaceVertex(m,f,point);setSelection({vertices:extend?(picked.some(x=>same(x,one))?picked.filter(x=>!same(x,one)):[...picked,one]):[one]})}
 document.getElementById('meshMode').onchange=e=>setEditMode(e.target.value);
 document.getElementById('meshMove').onclick=()=>{if(!selected||!picked.length)return;if(selected.userData.rig)return notify('Déplacement de sommets réservé aux maillages statiques.');const delta=['X','Y','Z'].map(a=>Number(document.getElementById('meshDelta'+a).value));if(!delta.every(v=>Number.isFinite(v)&&Math.abs(v)<=1000))return notify('Déplacement invalide.');if(delta.every(v=>v===0))return;checkpoint();const p=selected.geometry.attributes.position;const originals=picked.map(i=>new THREE.Vector3().fromBufferAttribute(p,i));for(let i=0;i<p.count;i++){const v=new THREE.Vector3().fromBufferAttribute(p,i);if(originals.some(o=>o.distanceToSquared(v)<1e-12))p.setXYZ(i,v.x+delta[0],v.y+delta[1],v.z+delta[2])}p.needsUpdate=true;selected.geometry.computeVertexNormals();selected.geometry.computeBoundingSphere();selected.geometry.computeBoundingBox();redrawSelection()};
 // Every operation on polygons goes through here: validate, compute on the polygonal model, checkpoint, swap the geometry, follow the selection.
 function applyPolygonOp(message,run,after){
  if(!selected||selected.userData.rig)return notify('Opération réservée aux maillages statiques.');
  try{validateTopologyInput(selected.geometry);const result=run(polygonModel(selected.geometry)),old=selected.geometry,next=geometryFromResult(result,old);checkpoint();selected.geometry=next;old.dispose();setSelection(after(result));drawUV();refresh();notify(message)}catch(e){notify(e.message)}}
 function applyFaceOperation(mode,amount){
  if(!selected||editMode!=='face'||!selFaces.length||selected.userData.rig)return notify('Sélectionne une ou plusieurs faces sur un maillage statique.');
  applyPolygonOp(mode==='inset'?'Inset appliqué.':'Face extrudée. UV existants conservés ; déplie les côtés si nécessaire.',m=>(mode==='inset'?insetFaces:extrudeFaces)(m,selFaces.slice(),amount),r=>({faces:r.selection.faces}))}
 document.getElementById('meshExtrude').onclick=()=>applyFaceOperation('extrude',Number(document.getElementById('extrudeDistance').value));
 const insetLabel=document.createElement('label');insetLabel.textContent='Inset (%)';const insetAmount=document.createElement('input');insetAmount.type='number';insetAmount.min='1';insetAmount.max='99';insetAmount.value='25';insetLabel.append(insetAmount);const insetButton=document.createElement('button');insetButton.type='button';insetButton.id='meshInset';insetButton.className='full';insetButton.textContent='Inset de la face';insetButton.onclick=()=>applyFaceOperation('inset',Number(insetAmount.value)/100);document.getElementById('meshExtrude').after(insetLabel,insetButton);
 const splitButton=document.createElement('button');splitButton.type='button';splitButton.className='full';splitButton.textContent='Couper arête au milieu';document.getElementById('meshExtrude').after(splitButton);splitButton.onclick=()=>{if(!selected||editMode!=='edge'||picked.length!==2||selected.userData.rig)return notify('Sélectionne une arête statique.');try{const result=splitEdge(selected.geometry,picked);checkpoint();selected.geometry.dispose();selected.geometry=result.geometry;showSelection(result.selection);drawUV();notify('Arête coupée.')}catch(e){notify(e.message)}};
 const boolPanel=document.createElement('details');boolPanel.innerHTML='<summary>Boolean · solides fermés</summary><label>Opérande<select></select></label><label>Opération<select><option value="union">Union</option><option value="difference">Difference</option><option value="intersection">Intersection</option></select></label><button type="button" class="full">Appliquer</button><p>Modifie le premier objet, conserve le second. Matériau du premier objet.</p>';document.getElementById('meshExtrude').after(boolPanel);const [operand,operation]=boolPanel.querySelectorAll('select');function refreshBoolean(){const old=operand.value;operand.replaceChildren();for(const o of group.children)if(o!==selected)operand.add(new Option(o.name,o.uuid));if([...operand.options].some(x=>x.value===old))operand.value=old}boolPanel.querySelector('button').onclick=()=>{const other=group.children.find(o=>o.uuid===operand.value);if(!selected||!other||editMode!=='object')return notify('Sélectionne deux solides en mode Objet.');if(selected.userData.rig||other.userData.rig)return notify('Boolean réservé aux maillages statiques.');try{const next=booleanGeometry(selected,other,operation.value);checkpoint();selected.geometry.dispose();selected.geometry=next;refresh();notify('Boolean appliqué.')}catch(e){notify(e.message)}};
 const stripButton=document.createElement('button');stripButton.type='button';stripButton.className='full';stripButton.textContent='Raffiner bande triangulaire';document.getElementById('meshExtrude').after(stripButton);stripButton.onclick=()=>{if(!selected||editMode!=='edge'||picked.length!==2)return notify('Sélectionne une arête.');if(selected.userData.rig)return notify('Raffinement réservé aux maillages statiques.');try{const result=splitSelectedEdges(selected.geometry,picked);checkpoint();selected.geometry.dispose();selected.geometry=result.geometry;showSelection(result.selection);drawUV();notify(result.edgeCount+' arêtes raffinées.')}catch(e){notify(e.message)}};
 const slidePanel=document.createElement('details');slidePanel.innerHTML='<summary>Déplacement local d’arête</summary><label>Facteur<input type="number" min="-.9" max=".9" step=".05" value=".25"></label><button type="button" class="full">Déplacer arête</button>';document.getElementById('meshExtrude').after(slidePanel);slidePanel.querySelector('button').onclick=()=>{if(!selected||editMode!=='edge'||picked.length!==2||selected.userData.rig)return notify('Sélectionne une arête sur un objet statique.');try{const next=edgeSlide(selected.geometry,picked,Number(slidePanel.querySelector('input').value));checkpoint();selected.geometry.dispose();selected.geometry=next;showSelection(picked.slice());drawUV();notify('Arête déplacée.')}catch(e){notify(e.message)}};
 const weldButton=document.createElement('button');weldButton.type='button';weldButton.textContent='Fusionner sommets identiques';document.getElementById('meshExtrude').after(weldButton);weldButton.onclick=()=>{if(!selected||editMode!=='object'||selected.userData.rig)return notify('Sélectionne un objet statique.');try{const next=weldStatic(selected.geometry);checkpoint();selected.geometry.dispose();selected.geometry=next;refresh();notify('Sommets fusionnés.')}catch(e){notify(e.message)}};
 const bevelPanel=document.createElement('details');bevelPanel.innerHTML='<summary>Bevel · arête intérieure</summary><label>Fraction<input type="number" min=".01" max=".48" step=".01" value=".1"></label><button type="button">Chanfreiner</button>';document.getElementById('meshExtrude').after(bevelPanel);bevelPanel.querySelector('button').dataset.needsElements='1';refreshMeshTools();bevelPanel.querySelector('button').onclick=()=>{if(!selected||editMode!=='edge'||selEdges.length!==1||selected.userData.rig)return notify('Sélectionne une arête statique.');try{const fraction=Number(bevelPanel.querySelector('input').value),m=polygonModel(selected.geometry);
  // A mesh with quads or n-gons is bevelled on its polygons; a purely triangulated one keeps the triangle chamfer it always had.
  let next;if(m.loops.some(l=>l.length>3)){validateTopologyInput(selected.geometry);next=geometryFromResult(bevelPolygonEdge(m,selEdges[0],fraction),selected.geometry)}else next=bevelEdge(selected.geometry,selEdges[0],fraction);checkpoint();selected.geometry.dispose();selected.geometry=next;showSelection([]);refresh();notify('Chanfrein appliqué.')}catch(e){notify(e.message)}};
 const quadCut=document.createElement('button');quadCut.type='button';quadCut.textContent='Loop Cut · bande rectangulaire';document.getElementById('meshExtrude').after(quadCut);quadCut.onclick=()=>{if(!selected||editMode!=='edge'||picked.length!==2||selected.userData.rig)return notify('Sélectionne une arête statique.');try{const result=cutQuadStrip(selected.geometry,picked);checkpoint();selected.geometry.dispose();selected.geometry=result.geometry;showSelection([]);refresh();notify(result.count+' quadrilatères divisés.')}catch(e){notify(e.message)}};
 // MD.FIX.03b — topology tools on polygons: Box Select, merge, dissolve, triangulate.
 const topoPanel=document.createElement('details');topoPanel.id='meshTopologyPanel';
 topoPanel.innerHTML='<summary>Topologie · polygones, fusion, dissolution</summary><p id="meshTopology"></p><button type="button" class="full" id="meshBoxSelect" aria-pressed="false" disabled>Box Select (glisser un rectangle)</button><label>Fusion<select id="meshMergeMode"><option value="center">Au centre</option><option value="first">Au premier sommet</option><option value="last">Au dernier sommet</option></select></label><button type="button" class="full" id="meshMerge" data-needs-elements="1">Fusionner les sommets</button><button type="button" class="full" id="meshDissolve" data-needs-elements="1">Dissoudre la sélection</button><button type="button" class="full" id="meshTriangulate" data-needs-elements="1">Trianguler les faces</button><p>Box Select traverse l’objet. Maj ajoute au rectangle ou à la sélection.</p>';
 document.getElementById('meshExtrude').after(topoPanel);refreshMeshTools();
 const $topo=id=>topoPanel.querySelector('#'+id);
 $topo('meshBoxSelect').onclick=()=>{boxMode=!boxMode;refreshMeshTools();notify(boxMode?'Box Select : glisse un rectangle sur l’objet (Maj pour ajouter).':'Box Select désactivé.')};
 $topo('meshMerge').onclick=()=>{if(editMode!=='vertex'||picked.length<2)return notify('Sélectionne au moins deux sommets (Maj+clic ou Box Select).');applyPolygonOp('Sommets fusionnés.',m=>mergeVertices(m,picked.slice(),$topo('meshMergeMode').value),r=>({vertices:r.selection.vertices}))};
 $topo('meshDissolve').onclick=()=>{
  if(editMode==='vertex')return applyPolygonOp('Sommets dissous.',m=>dissolveVertices(m,picked.slice()),()=>({}));
  if(editMode==='edge')return applyPolygonOp('Arêtes dissoutes.',m=>dissolveEdges(m,selEdges.map(e=>e.slice())),()=>({}));
  if(editMode==='face')return applyPolygonOp('Faces fusionnées en un polygone.',m=>dissolveFaces(m,selFaces.slice()),r=>({faces:r.selection.faces}));
  notify('Choisis le mode Sommet, Arête ou Face.')};
 $topo('meshTriangulate').onclick=()=>{if(editMode!=='face'||!selFaces.length)return notify('Sélectionne des faces.');applyPolygonOp('Faces triangulées.',m=>triangulateFaces(m,selFaces.slice()),r=>({faces:r.selection.faces}))};
 // Box Select: a rectangle dragged over the view selects what lies inside it, in the current mode (vertices, edges whose two ends are inside, faces whose centre is inside).
 const boxEl=document.createElement('div');boxEl.className='model-box-select';boxEl.hidden=true;document.body.append(boxEl);let box=null;
 const boxRect=e=>({x0:Math.min(box.x,e.clientX),x1:Math.max(box.x,e.clientX),y0:Math.min(box.y,e.clientY),y1:Math.max(box.y,e.clientY)});
 const showBox=r=>{boxEl.hidden=false;Object.assign(boxEl.style,{left:r.x0+'px',top:r.y0+'px',width:(r.x1-r.x0)+'px',height:(r.y1-r.y0)+'px'})};
 function boxSelect(r,add){
  const m=polygonModel(selected.geometry),cr=renderer.domElement.getBoundingClientRect(),v=new THREE.Vector3(),cache=new Map();
  const at=i=>{if(!cache.has(i)){v.set(m.pos[3*i],m.pos[3*i+1],m.pos[3*i+2]).applyMatrix4(selected.matrixWorld).project(camera);cache.set(i,[cr.left+(v.x+1)/2*cr.width,cr.top+(1-v.y)/2*cr.height,v.z])}return cache.get(i)};
  const inside=p=>p[2]>-1&&p[2]<1&&p[0]>=r.x0&&p[0]<=r.x1&&p[1]>=r.y0&&p[1]<=r.y1,key=i=>keyOf(m.pos,i);
  if(editMode==='face'){const found=m.loops.map((l,f)=>[l,f]).filter(([l])=>{const c=l.map(at);return inside([c.reduce((s,p)=>s+p[0],0)/c.length,c.reduce((s,p)=>s+p[1],0)/c.length,Math.min(...c.map(p=>p[2]))])}).map(([,f])=>f);return setSelection({faces:add?[...new Set([...selFaces,...found])]:found})}
  if(editMode==='edge'){const seen=new Map();m.loops.forEach(l=>l.forEach((a,k)=>{const b=l[(k+1)%l.length],id=[key(a),key(b)].sort().join('|');if(!seen.has(id)&&inside(at(a))&&inside(at(b)))seen.set(id,[a,b])}));const old=new Map(selEdges.map(e=>[[key(e[0]),key(e[1])].sort().join('|'),e]));return setSelection({edges:[...(add?old:new Map()).values(),...[...seen].filter(([id])=>!(add&&old.has(id))).map(([,e])=>e)]})}
  const found=new Map();for(const i of new Set(m.loops.flat()))if(inside(at(i))&&!found.has(key(i)))found.set(key(i),i);
  const old=add?picked.filter(i=>!found.has(key(i))):[];setSelection({vertices:[...old,...found.values()]})}
 renderer.domElement.addEventListener('pointerdown',e=>{if(!enabled||!boxMode||!selected||!['vertex','edge','face'].includes(editMode)||e.button!==0)return;e.preventDefault();e.stopImmediatePropagation();box={x:e.clientX,y:e.clientY,add:e.shiftKey,id:e.pointerId};orbit.enabled=false;try{renderer.domElement.setPointerCapture(e.pointerId)}catch{}showBox(boxRect(e))},true);
 renderer.domElement.addEventListener('pointermove',e=>{if(box){e.stopImmediatePropagation();showBox(boxRect(e))}},true);
 const endBox=(e,commit)=>{if(!box)return;e.stopImmediatePropagation();const r=boxRect(e),add=box.add||e.shiftKey;box=null;boxEl.hidden=true;orbit.enabled=true;if(commit&&r.x1-r.x0>3&&r.y1-r.y0>3)boxSelect(r,add)};
 renderer.domElement.addEventListener('pointerup',e=>endBox(e,true),true);renderer.domElement.addEventListener('pointercancel',e=>endBox(e,false),true);
 const list=document.getElementById('modelOutliner'),fields=[...document.querySelectorAll('[data-transform]')];
 const geometries={imported:()=>new THREE.PlaneGeometry(1,1),cube:()=>new THREE.BoxGeometry(1,1,1),sphere:()=>new THREE.SphereGeometry(.6,24,16),cylinder:()=>new THREE.CylinderGeometry(.5,.5,1,24),plane:()=>new THREE.PlaneGeometry(1,1),cone:()=>new THREE.ConeGeometry(.6,1,24)};
 function refresh(){refreshBoolean();boneKeys.render();timeline.render();objectGroups.render();drawUV();refreshPBR();pbrMaps.refresh();
  // The list is rebuilt: the keyboard focus, when it was on an entry, goes back to the entry at the same place.
  const focused=list.contains(document.activeElement)?[...list.children].indexOf(document.activeElement):-1;
  list.replaceChildren();for(const object of group.children){const b=document.createElement('button');b.textContent=object.userData.collection?'['+object.userData.collection+'] '+object.name:object.name;b.setAttribute('aria-pressed',String(object===selected));b.onclick=()=>select(object);list.append(b)}
  if(focused>=0&&list.children.length)list.children[Math.min(focused,list.children.length-1)].focus({preventScroll:true});
  for(const f of fields){const [key,axis]=f.dataset.transform.split('.');f.disabled=!selected;f.value=selected?Number((key==='rotation'?THREE.MathUtils.radToDeg(selected[key][axis]):selected[key][axis]).toFixed(4)):''}document.getElementById('modelColor').disabled=!selected;if(selected)document.getElementById('modelColor').value='#'+selected.material.color.getHexString();}
 function select(o){stopWeights();rigPlayback.clear();stopUV();skinPreview.clear();modifierPreview.clear();endSculpt();selected=o||null;rigPreview.sync();texturePaint.refresh();picked=[];selFaces=[];selEdges=[];faceSizes=[];clearMarkers();transform.detach();if(enabled&&selected&&editMode==='object'&&!paintToggle.checked)transform.attach(selected);selectionText(0);refreshMeshTools();refresh()}
 function add(kind){if(!geometries[kind]||group.children.length>=500)return;checkpoint();const o=new THREE.Mesh(geometries[kind](),new THREE.MeshStandardMaterial({color:0x9ab6cf,roughness:.65,side:kind==='plane'?THREE.DoubleSide:THREE.FrontSide}));dropUnusedMaterialGroups(o.geometry,o.material);if(kind==='cube'||kind==='plane')pairPrimitiveQuads(o.geometry);o.name=kind+' '+(++serial);o.userData.kind=kind;group.add(o);select(o);return o}
 function remove(){if(!selected)return;checkpoint();const o=selected;select(null);group.remove(o);texturePaint.release(o);pbrMaps.release(o);o.geometry.dispose();o.material.dispose();refresh()}
 function duplicate(){if(!selected||group.children.length>=500)return;checkpoint();const source=selected,o=source.clone(false);o.geometry=source.geometry.clone();o.material=source.material.clone();texturePaint.cloneTexture(source,o);pbrMaps.clone(source,o);o.name=selected.userData.kind+' '+(++serial);o.position.x+=.25;group.add(o);select(o)}
 const texturePaint=bindTexturePaint({getSelected:()=>selected,notify,checkpoint});
 const pbrMaps=bindPbrMaps({getSelected:()=>selected,notify,checkpoint});
 const paintLabel=document.createElement('label'),paintToggle=document.createElement('input');paintToggle.type='checkbox';paintToggle.id='viewportTexturePaint';paintLabel.append(paintToggle,' Peindre directement dans la vue 3D');document.getElementById('textureCanvas').before(paintLabel);
 let uvStroke=null;
 function stopUV(){if(uvStroke===null)return;uvStroke=null;texturePaint.endUV();orbit.enabled=true}
 paintToggle.onchange=()=>{stopUV();transform.detach();if(!paintToggle.checked&&enabled&&selected&&editMode==='object')transform.attach(selected)};
 let weightStroke=null;
 function stopWeights(){if(weightStroke===null)return;const id=weightStroke;weightStroke=null;skinPreview.end();if(renderer.domElement.hasPointerCapture(id))renderer.domElement.releasePointerCapture(id);orbit.enabled=true}
 renderer.domElement.addEventListener('pointerdown',e=>{if(!enabled||!selected||e.button!==0||!skinPreview.painting()||paintToggle.checked||editMode!=='object')return;const hit=sculptHit(e);if(!hit)return;if(skinPreview.begin(selected.worldToLocal(hit.point.clone()).toArray())){weightStroke=e.pointerId;orbit.enabled=false;renderer.domElement.setPointerCapture(e.pointerId);e.preventDefault();e.stopImmediatePropagation()}},true);
 renderer.domElement.addEventListener('pointermove',e=>{if(weightStroke!==e.pointerId)return;const hit=sculptHit(e);if(hit)skinPreview.move(selected.worldToLocal(hit.point.clone()).toArray());e.preventDefault();e.stopImmediatePropagation()},true);
 for(const type of ['pointerup','pointercancel','lostpointercapture'])renderer.domElement.addEventListener(type,e=>{if(weightStroke===e.pointerId){stopWeights();e.stopImmediatePropagation()}},true);
 function uvHit(e){const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);return selected?ray.intersectObject(selected,false)[0]?.uv:null}
 renderer.domElement.addEventListener('pointerdown',e=>{if(!enabled||!paintToggle.checked||editMode!=='object'||e.button!==0||!selected)return;e.preventDefault();e.stopImmediatePropagation();const uv=uvHit(e);if(uv&&texturePaint.beginUV(uv)){uvStroke=e.pointerId;orbit.enabled=false;renderer.domElement.setPointerCapture(e.pointerId)}},true);
 renderer.domElement.addEventListener('pointermove',e=>{if(uvStroke!==e.pointerId)return;e.preventDefault();e.stopImmediatePropagation();const uv=uvHit(e);if(uv)texturePaint.moveUV(uv)},true);
 for(const event of ['pointerup','pointercancel','lostpointercapture'])renderer.domElement.addEventListener(event,e=>{if(uvStroke===e.pointerId){stopUV();e.stopImmediatePropagation()}},true);


 function setEnabled(v){stopWeights();rigPlayback.clear();stopUV();skinPreview.clear();modifierPreview.clear();rigPreview.setEnabled(v);if(!v)endSculpt();enabled=v;group.visible=v;transform.detach();markers.visible=v;if(v&&selected&&editMode==='object'&&!paintToggle.checked)transform.attach(selected);refresh()}
 transform.addEventListener('dragging-changed',e=>{orbit.enabled=!e.value;if(e.value)gesture=serialize();else if(gesture){if(JSON.stringify(gesture)!==JSON.stringify(serialize()))checkpoint(gesture);gesture=null}});transform.addEventListener('objectChange',refresh);
 const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();let down=null;
 renderer.domElement.addEventListener('pointerdown',e=>{down=e.button===0&&!transform.axis?{x:e.clientX,y:e.clientY}:null});
 renderer.domElement.addEventListener('pointerup',e=>{if(!enabled||editMode==='sculpt'||!down||transform.dragging||Math.hypot(e.clientX-down.x,e.clientY-down.y)>4){down=null;return}down=null;const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);const hit=ray.intersectObjects(group.children,false)[0];if(editMode==='object')select(hit?.object);else if(!hit){if(!e.shiftKey)showSelection([])}else if(hit.object===selected)pickMesh(hit,e.shiftKey);else{select(hit?.object);if(hit)pickMesh(hit)}});
 document.querySelectorAll('[data-primitive]').forEach(b=>b.onclick=()=>add(b.dataset.primitive));
 document.querySelectorAll('[data-gizmo]').forEach(b=>b.onclick=()=>{transform.setMode(b.dataset.gizmo);document.querySelectorAll('[data-gizmo]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
 for(const f of fields)f.onchange=()=>{if(!selected)return;const [key,axis]=f.dataset.transform.split('.'),v=Number(f.value);if(!Number.isFinite(v)||f.value.trim()===''||(key==='scale'&&v<=0)){refresh();return}checkpoint();selected[key][axis]=key==='rotation'?THREE.MathUtils.degToRad(v):v;refresh()};
 const pbrFields={pbrRoughness:'roughness',pbrMetalness:'metalness',pbrEmissionPower:'emissiveIntensity',pbrOpacity:'opacity'};
 function refreshPBR(){for(const [id,key] of Object.entries(pbrFields)){const el=document.getElementById(id);el.disabled=!selected;el.value=selected?selected.material[key]:el.defaultValue}const c=document.getElementById('pbrEmission');c.disabled=!selected;c.value=selected?'#'+selected.material.emissive.getHexString():'#000000'}
 for(const [id,key] of Object.entries(pbrFields))document.getElementById(id).onchange=e=>{if(!selected)return;const v=Number(e.target.value);if(!Number.isFinite(v))return;checkpoint();selected.material[key]=THREE.MathUtils.clamp(v,0,key==='emissiveIntensity'?10:1);if(key==='opacity'){selected.material.transparent=v<1;selected.material.depthWrite=v>=1}selected.material.needsUpdate=true;refreshPBR()};
 document.getElementById('pbrEmission').onchange=e=>{if(selected){checkpoint();selected.material.emissive.set(e.target.value);refreshPBR()}};
 document.getElementById('pbrPreset').onchange=e=>{if(!selected)return;const values={plastic:[.35,0],metal:[.25,1],matte:[.9,0],rubber:[.95,0]}[e.target.value];if(!values)return;checkpoint();selected.material.roughness=values[0];selected.material.metalness=values[1];selected.material.needsUpdate=true;refreshPBR();e.target.value=''};
 document.getElementById('modelColor').onchange=e=>{if(selected){checkpoint();selected.material.color.set(e.target.value)}};
 // Bake explicit modeling operations; these do not pretend to be a live modifier stack.
 document.getElementById('modelArray').onclick=()=>{
  if(!selected||editMode!=='object')return notify('Sélectionne un objet.');
  const count=Number(document.getElementById('arrayCount').value),offset=Number(document.getElementById('arrayOffset').value);
  if(!Number.isInteger(count)||count<2||count>32||!Number.isFinite(offset)||Math.abs(offset)>100||group.children.length+count-1>500)return notify('Paramètres Array invalides.');
  checkpoint();const source=selected;
  for(let i=1;i<count;i++){const o=source.clone(false);o.geometry=source.geometry.clone();o.material=source.material.clone();pbrMaps.clone(source,o);texturePaint.cloneTexture(source,o);o.name=source.name+' Array '+(++serial);o.position.x+=offset*i;group.add(o)}refresh();notify('Réseau créé.');
 };
 document.getElementById('modelMirror').onclick=()=>{
  if(!selected||editMode!=='object')return notify('Sélectionne un objet.');
  const axis=document.getElementById('mirrorAxis').value;if(!['x','y','z'].includes(axis))return;
  checkpoint();const g=selected.geometry,p=g.attributes.position,component={x:0,y:1,z:2}[axis];
  for(let i=0;i<p.count;i++){const j=i*3+component;p.array[j]=-p.array[j]}p.needsUpdate=true;
  if(g.index){const a=g.index.array;for(let i=0;i<a.length;i+=3){const t=a[i+1];a[i+1]=a[i+2];a[i+2]=t}g.index.needsUpdate=true}
  else{for(const attr of Object.values(g.attributes)){const a=attr.array,n=attr.itemSize;for(let i=0;i<attr.count;i+=3)for(let k=0;k<n;k++){const j=(i+1)*n+k,l=(i+2)*n+k,t=a[j];a[j]=a[l];a[l]=t}attr.needsUpdate=true}}
  g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();refresh();notify('Miroir appliqué sur '+axis.toUpperCase()+'.');
 };
 document.getElementById('formatImport').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;try{const items=await readModel(file);if(group.children.length+items.length>500)throw Error('Limite de 500 objets.');checkpoint();const outer=restoring;restoring=true;try{for(const item of items){const o=add('imported');o.geometry.dispose();o.geometry=item.geometry;dropUnusedMaterialGroups(o.geometry,o.material);o.material.color.setHex(item.color);o.name=item.name.slice(0,80)}refresh()}finally{restoring=outer}notify('Import géométrique terminé : '+items.length+' objet(s). Les textures et animations ne sont pas importées.')}catch(error){notify('Import : '+error.message)}finally{e.target.value=''}};
 for(const format of ['obj','stl'])document.getElementById('export_'+format).onclick=()=>{try{if(!group.children.length)throw Error('Aucun objet.');group.updateMatrixWorld(true);const data=exportStatic(group,format),url=URL.createObjectURL(new Blob([data.content],{type:data.type})),a=document.createElement('a');a.href=url;a.download='model.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Modèle '+format.toUpperCase()+' exporté.')}catch(error){notify(error.message)}};
 const lodButton=document.createElement('button');lodButton.type='button';lodButton.className='full';lodButton.textContent='Générer LOD1 / LOD2 (50 % / 25 %)';document.getElementById('meshInspect').after(lodButton);
 lodButton.onclick=()=>{const source=selected;if(!source||source.userData.rig||editMode!=='object'||group.children.length+2>500)return notify('Sélectionne un objet statique ; deux places requises.');let levels=[];try{levels=generateLodGeometries(source.geometry);checkpoint();const outer=restoring;restoring=true;try{for(const [i,g] of levels.entries()){const o=source.clone(false);o.geometry=g;o.material=source.material.clone();texturePaint.cloneTexture(source,o);pbrMaps.clone(source,o);o.name=source.name+' LOD'+(i+1);o.visible=true;group.add(o);}levels=[];refresh();notify('LOD créés au même emplacement ; objets indépendants, pas de commutation automatique.')}finally{restoring=outer}}catch(e){levels.forEach(g=>g.dispose());notify(e.message)}};
 document.getElementById('meshInspect').onclick=()=>{if(!selected)return notify('Sélectionne un objet.');const t=meshStats(selected.geometry);document.getElementById('meshReport').textContent=t.vertices+' sommets · '+t.unique+' positions uniques · '+t.triangles+' triangles · '+t.degenerate+' dégénérés';notify('Maillage analysé : '+t.triangles+' triangles, '+t.degenerate+' dégénéré(s).')};
 document.getElementById('meshClean').onclick=()=>{if(!selected||editMode!=='object')return notify('Sélectionne un objet en mode Objet.');const g=selected.geometry,r=cleanTriangles(g);if(!r.removed)return notify('Aucun triangle à nettoyer.');if(!r.indices.length)return notify('Le nettoyage supprimerait tout le maillage.');checkpoint();g.setIndex(r.indices);g.clearGroups();g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();notify(r.removed+' triangles supprimés.');document.getElementById('meshInspect').click()};
 document.getElementById('meshSubdivide').onclick=()=>{if(!selected||editMode!=='object')return notify('Sélectionne un objet en mode Objet.');try{const next=subdivideTriangles(selected.geometry);checkpoint();selected.geometry.dispose();selected.geometry=next;refresh();notify('Subdivision appliquée.')}catch(e){notify(e.message)}};
 document.getElementById('modelDuplicate').onclick=duplicate;document.getElementById('modelDelete').onclick=remove;
 document.getElementById('modelRename').onclick=()=>{if(!selected)return;const value=prompt('Nom de l’objet',selected.name);if(value?.trim()){checkpoint();selected.name=value.trim().slice(0,80);refresh()}};
 function serialize(){return group.children.map(o=>({kind:o.userData.kind,name:o.name,skinWeights:validWeights(o.userData.skinWeights,o.geometry.attributes.position.count,o.userData.rig?.length)?structuredClone(o.userData.skinWeights||null):null,boneKeys:structuredClone(o.userData.boneKeys||null),rig:structuredClone(o.userData.rig||null),keyframes:structuredClone(o.userData.keyframes||[]),collection:o.userData.collection||'',position:o.position.toArray(),rotation:[o.rotation.x,o.rotation.y,o.rotation.z],scale:o.scale.toArray(),color:o.material.color.getHex(),pbr:{roughness:o.material.roughness,metalness:o.material.metalness,emissive:o.material.emissive.getHex(),emissiveIntensity:o.material.emissiveIntensity,opacity:o.material.opacity},vertices:Array.from(o.geometry.attributes.position.array),indices:o.geometry.index?Array.from(o.geometry.index.array):null,polygons:storedPolygons(o.geometry)?.map(l=>l.slice())||null,pbrMaps:pbrMaps.serialize(o),textureRGBA:texturePaint.serialize(o),uv:o.geometry.attributes.uv?Array.from(o.geometry.attributes.uv.array):null}))}
 function vertexCount(kind){const g=geometries[kind]();const n=g.attributes.position.array.length;g.dispose();return n}
 function restore(items){if(!Array.isArray(items)||items.length>500||items.some(x=>!x||!Object.hasOwn(geometries,x.kind)||!['position','rotation','scale'].every(k=>Array.isArray(x[k])&&x[k].length===3&&x[k].every(Number.isFinite))||x.scale.some(v=>v<=0)||(x.vertices!==undefined&&(!Array.isArray(x.vertices)||x.vertices.length%3!==0||x.vertices.length>300000||x.vertices.length<9||(x.indices==null&&x.vertices.length!==vertexCount(x.kind))||!x.vertices.every(Number.isFinite)))||(x.indices!=null&&(!Array.isArray(x.indices)||!x.vertices||x.indices.length%3!==0||x.indices.length>600000||!x.indices.every(i=>Number.isInteger(i)&&i>=0&&i<x.vertices.length/3)))||(x.uv!=null&&(!Array.isArray(x.uv)||!x.vertices||x.uv.length!==x.vertices.length/3*2||!x.uv.every(Number.isFinite)))||(x.pbr!==undefined&&(!x.pbr||typeof x.pbr!=='object'||!['roughness','metalness','opacity'].every(k=>Number.isFinite(x.pbr[k])&&x.pbr[k]>=0&&x.pbr[k]<=1)||!Number.isInteger(x.pbr.emissive)||x.pbr.emissive<0||x.pbr.emissive>0xffffff||!Number.isFinite(x.pbr.emissiveIntensity)||x.pbr.emissiveIntensity<0||x.pbr.emissiveIntensity>10))||!validPbrMaps(x.pbrMaps)||!validTexture(x.textureRGBA)||(x.collection!==undefined&&(typeof x.collection!=='string'||x.collection.length>80))||(x.keyframes!==undefined&&!validKeys(x.keyframes))||!validBoneKeys(x.boneKeys,x.rig)||!validWeights(x.skinWeights,x.vertices?.length/3,x.rig?.length)||!validRig(x.rig)||typeof x.name!=='string'||!Number.isInteger(x.color)||x.color<0||x.color>0xffffff))throw Error('Modèle invalide');const outer=restoring;if(!outer){past.length=0;future.length=0}restoring=true;try{for(const o of [...group.children]){select(o);remove()}for(const x of items){const o=add(x.kind);o.name=x.name.slice(0,80);if(x.rig)o.userData.rig=structuredClone(x.rig);if(x.skinWeights)o.userData.skinWeights=structuredClone(x.skinWeights);if(x.boneKeys)o.userData.boneKeys=structuredClone(x.boneKeys);if(x.keyframes)o.userData.keyframes=structuredClone(x.keyframes);if(x.collection)o.userData.collection=x.collection;o.position.fromArray(x.position);o.rotation.set(...x.rotation);o.scale.fromArray(x.scale);o.material.color.setHex(x.color);if(x.pbr){const p=x.pbr,m=o.material;m.roughness=p.roughness;m.metalness=p.metalness;m.emissive.setHex(p.emissive);m.emissiveIntensity=p.emissiveIntensity;m.opacity=p.opacity;m.transparent=p.opacity<1;m.depthWrite=p.opacity>=1;m.needsUpdate=true}if(x.vertices){if(x.indices&&x.vertices.length!==o.geometry.attributes.position.array.length){o.geometry.dispose();o.geometry=new THREE.BufferGeometry();o.geometry.setAttribute('position',new THREE.Float32BufferAttribute(x.vertices,3));o.geometry.setIndex(x.indices)}else{o.geometry.attributes.position.array.set(x.vertices);if(x.indices)o.geometry.setIndex(x.indices)}o.geometry.attributes.position.needsUpdate=true;o.geometry.computeVertexNormals();o.geometry.computeBoundingSphere();o.geometry.computeBoundingBox()}clearPolygons(o.geometry);if(x.polygons&&x.indices&&x.vertices&&loopsMatchIndex(x.polygons,x.indices,x.vertices.length/3))attachPolygons(o.geometry,x.polygons);if(x.uv)o.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(x.uv,2));else if(x.uv===null)o.geometry.deleteAttribute('uv');if(x.textureRGBA)texturePaint.restore(o,x.textureRGBA);pbrMaps.restore(o,x.pbrMaps)}select(group.children.at(-1));}finally{restoring=outer;updateHistory();if(!outer)changed()}}
 const objectGroups=bindObjectGroups({group,getSelected:()=>selected,checkpoint,refresh,notify});
 const timeline=bindTimeline({group,getSelected:()=>selected,checkpoint,refresh,notify});
 const rigPreview=bindRigPreview({scene,getSelected:()=>selected,notify,checkpoint});
 const modifierPreview=bindModifierPreview({scene,getSelected:()=>selected,checkpoint,refresh,notify});
 const skinPreview=bindSkinPreview({scene,getSelected:()=>selected,notify,checkpoint,getPicked:()=>picked.slice()});
 const boneKeys=bindBoneKeys({getSelected:()=>selected,checkpoint,notify,onPose:(o,pose)=>skinPreview.previewPose(o,pose)});
 const rigPlayback=bindRigPlayback({scene,getSelected:()=>selected,notify});
 // MD.FIX.02 — each mesh tool names the modes in which it can work. Outside them it is greyed (aria-disabled, so it
 // stays reachable and its tooltip is read), and a click explains which mode to pick. The mode is never changed for the user.
 const MODE_NAMES={object:'Objet',vertex:'Sommet',edge:'Arête',face:'Face',sculpt:'Sculpture'};
 const modeTools=[
  [document.getElementById('meshMove'),['vertex','edge','face']],[document.getElementById('meshExtrude'),['face']],[insetButton,['face']],
  [$topo('meshMerge'),['vertex']],[$topo('meshDissolve'),['vertex','edge','face']],[$topo('meshTriangulate'),['face']],
  [splitButton,['edge']],[stripButton,['edge']],[slidePanel.querySelector('button'),['edge']],[bevelPanel.querySelector('button'),['edge']],[quadCut,['edge']],
  [weldButton,['object']],[boolPanel.querySelector('button'),['object']],[lodButton,['object']],[atlasButton,['object']],
  [document.getElementById('meshClean'),['object']],[document.getElementById('meshSubdivide'),['object']],[document.getElementById('modelMirror'),['object']],[document.getElementById('modelArray'),['object']]
 ].filter(([el])=>el);
 const needs=modes=>modes.map(m=>MODE_NAMES[m]).join(modes.length>2?', ':' ou ');
 for(const [el,modes] of modeTools){
  el.dataset.needsMode=modes.join(' ');el.dataset.baseTitle=el.title||'';
  el.addEventListener('click',e=>{if(el.getAttribute('aria-disabled')!=='true')return;e.preventDefault();e.stopImmediatePropagation();notify('« '+el.textContent.trim()+' » fonctionne en mode '+needs(modes)+'. Choisis ce mode dans la liste « Mode ».')},true);
 }
 function syncToolModes(){for(const [el,modes] of modeTools){const ok=modes.includes(editMode);el.setAttribute('aria-disabled',String(!ok));el.title=ok?el.dataset.baseTitle:'Disponible en mode '+needs(modes)+' (mode actuel : '+MODE_NAMES[editMode]+')'}
  for(const id of ['sculptBrush','sculptRadius','sculptStrength']){const el=document.getElementById(id);if(el){el.disabled=editMode!=='sculpt';el.title=editMode==='sculpt'?'':'Disponible en mode Sculpture'}}}
 syncToolModes();
 setEnabled(false);updateHistory();return {group,add,select,setEnabled,serialize,restore,onChange:fn=>{changeListeners.push(fn)},onDirty:fn=>{changeListeners.push(fn)},touch:changed,isDirty:()=>dirty,markClean:()=>{dirty=false},assertTexturesReady:()=>{texturePaint.assertReady(group.children);pbrMaps.assertReady(group.children)}};
}
