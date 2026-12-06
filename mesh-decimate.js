import * as THREE from 'three';
import {validateTopologyInput,validateTopologyOutput} from './mesh-operation-guard.js';
// Conservative coplanar interior vertex removal. Retain boundary and UV seams.
// Never discard arbitrary triangles to meet a requested ratio.
export function decimateGeometry(g,ratio=.5){
 const idx=validateTopologyInput(g),p=g.attributes.position,u=g.attributes.uv;
 if(!Number.isFinite(ratio)||ratio<=0||ratio>1)throw Error('Ratio entre 0 et 1 requis.');
 const faces=[];for(let i=0;i<idx.length;i+=3)faces.push(idx.slice(i,i+3));
 const target=Math.max(1,Math.ceil(faces.length*ratio)),pos=Array.from(p.array),uv=u?Array.from(u.array):null;
 const point=i=>new THREE.Vector3().fromBufferAttribute(p,i);
 // A removable degree-three vertex must lie inside a coplanar triangle,
 // with matching interpolated UVs. Rebuild adjacency after each removal.
 for(let pass=0;faces.length>target+1&&pass<512;pass++){
  const adjacent=new Map();
  faces.forEach((f,i)=>f.forEach(v=>{if(!adjacent.has(v))adjacent.set(v,[]);adjacent.get(v).push(i)}));
  let found=false;
  for(const [v,ids] of adjacent){
   if(ids.length!==3||new Set(ids).size!==3)continue;
   const ring=new Map();let valid=true;
   for(const i of ids){const f=faces[i],k=f.indexOf(v),a=f[(k+1)%3],b=f[(k+2)%3];if(a===b||a===v||b===v||ring.has(a)){valid=false;break;}ring.set(a,b);}
   if(!valid||ring.size!==3)continue;
   const a=ring.keys().next().value,b=ring.get(a),c=ring.get(b);
   if(c===undefined||ring.get(c)!==a||new Set([a,b,c]).size!==3)continue;
   const A=point(a),B=point(b),C=point(c),V=point(v),tri=new THREE.Triangle(A,B,C),normal=tri.getNormal(new THREE.Vector3());
   if(normal.lengthSq()<.5||Math.abs(V.clone().sub(A).dot(normal))>1e-6)continue;
   const w=tri.getBarycoord(V,new THREE.Vector3());if(!w||Math.min(w.x,w.y,w.z)<=1e-6)continue;
   if(u){const expected=[u.getX(a)*w.x+u.getX(b)*w.y+u.getX(c)*w.z,u.getY(a)*w.x+u.getY(b)*w.y+u.getY(c)*w.z];if(Math.abs(expected[0]-u.getX(v))>1e-6||Math.abs(expected[1]-u.getY(v))>1e-6)continue;}
   if(faces.some((f,i)=>!ids.includes(i)&&f.every(x=>[a,b,c].includes(x))))continue;
   for(const i of ids.sort((x,y)=>y-x))faces.splice(i,1);
   faces.push([a,b,c]);found=true;break;
  }
  if(!found)break;
 }
 const used=[...new Set(faces.flat())],remap=new Map(used.map((v,i)=>[v,i])),outP=used.flatMap(v=>pos.slice(v*3,v*3+3)),outU=uv?used.flatMap(v=>uv.slice(v*2,v*2+2)):null,outI=faces.flat().map(v=>remap.get(v));
 validateTopologyOutput(outP,outU,outI);
 const result=new THREE.BufferGeometry();result.setAttribute('position',new THREE.Float32BufferAttribute(outP,3));if(outU)result.setAttribute('uv',new THREE.Float32BufferAttribute(outU,2));result.setIndex(outI);result.computeVertexNormals();result.computeBoundingBox();result.computeBoundingSphere();return result;
}
export function generateLodGeometries(g,ratios=[.5,.25]){
 if(!Array.isArray(ratios)||ratios.length>4)throw Error('Quatre LOD maximum.');
 const result=[];try{for(const ratio of ratios)result.push(decimateGeometry(g,ratio));return result;}catch(e){result.forEach(g=>g.dispose());throw e;}
}
