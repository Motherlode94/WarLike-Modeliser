import {typingTarget} from './model-workspace.js';
const layout=document.querySelector('.layout'),left=layout.querySelector('.left'),right=layout.querySelector('.right'),stage=layout.querySelector('.stage');
const defaults={left:225,right:300};let sizes={...defaults};
try{const saved=JSON.parse(localStorage.getItem('warlike.modeliser.panels.v1')||'{}');for(const key of Object.keys(defaults))if(Number.isFinite(saved[key]))sizes[key]=saved[key]}catch{}
const desktop=matchMedia('(min-width:951px)');const handles=new Map();
// MD.FIX.02 — `sizes` is the width the user chose and is what gets saved; `shown` is that width fitted to the window.
// A narrow window used to overwrite the saved choice with the narrower width it had to display.
const shown={...defaults},limit=key=>key==='left'?360:440;
function apply(){const w=layout.clientWidth;for(const key of Object.keys(defaults)){sizes[key]=Math.max(170,Math.min(limit(key),sizes[key]));shown[key]=Math.max(170,Math.min(w*.32,sizes[key]));layout.style.setProperty('--model-'+key,shown[key]+'px');handles.get(key)?.setAttribute('aria-valuenow',String(Math.round(shown[key])))}}
function save(){try{localStorage.setItem('warlike.modeliser.panels.v1',JSON.stringify(sizes))}catch{}}
for(const [key,before,label] of [['left',stage,'Largeur Outliner'],['right',right,'Largeur Inspector']]){
 const el=document.createElement('div');el.className='model-splitter model-splitter-'+key;el.tabIndex=0;el.setAttribute('role','separator');el.setAttribute('aria-label',label);el.setAttribute('aria-orientation','vertical');el.setAttribute('aria-valuemin','170');el.setAttribute('aria-valuemax',key==='left'?'360':'440');layout.insertBefore(el,before);handles.set(key,el);let drag=null;
 el.onpointerdown=e=>{if(!desktop.matches||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,size:shown[key]};el.setPointerCapture(e.pointerId);e.preventDefault()};
 el.onpointermove=e=>{if(drag?.id!==e.pointerId)return;sizes[key]=drag.size+(e.clientX-drag.x)*(key==='left'?1:-1);apply()};
 for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,()=>{if(drag){drag=null;save()}});
 el.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();sizes[key]=shown[key]+(e.key==='ArrowRight'?12:-12)*(key==='left'?1:-1);apply();save()};el.ondblclick=()=>{sizes[key]=defaults[key];apply();save()};
}
new ResizeObserver(()=>{if(desktop.matches)apply()}).observe(layout);apply();
document.addEventListener('keydown',e=>{if(document.getElementById('nativeModelTools').classList.contains('hidden')||e.repeat||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||typingTarget(e.target)||document.querySelector('dialog[open]'))return;const map={g:'translate',r:'rotate',s:'scale'};const key=e.key.toLowerCase();if(map[key]){const b=document.querySelector('[data-gizmo="'+map[key]+'"]');if(b){e.preventDefault();b.click()}}});
const menu=document.createElement('div');menu.className='model-context-menu';menu.hidden=true;menu.setAttribute('role','group');menu.setAttribute('aria-label','Actions objet');for(const [id,name] of [['modelRename','Renommer'],['modelDuplicate','Dupliquer'],['modelDelete','Supprimer']]){const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=()=>{menu.hidden=true;document.getElementById(id).click()};menu.append(b)}document.body.append(menu);
document.getElementById('modelOutliner').addEventListener('contextmenu',e=>{const b=e.target.closest('button');if(!b)return;e.preventDefault();b.click();menu.hidden=false;menu.style.left=Math.max(0,Math.min(e.clientX,innerWidth-menu.offsetWidth-5))+'px';menu.style.top=Math.max(0,Math.min(e.clientY,innerHeight-menu.offsetHeight-5))+'px';menu.firstElementChild.focus()});document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))menu.hidden=true});document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.hidden=true});window.addEventListener('blur',()=>menu.hidden=true);
