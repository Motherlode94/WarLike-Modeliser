// MD.FIX.03b — the bridge between three.js geometry and the polygonal model of mesh-polygons.js.
//
// The faces live next to the geometry, in geometry.userData.polygons = {loops, hash}. The hash is the one of the index buffer
// at the time the loops were written: a tool that rebuilds the index (weld, decimate, boolean…) makes it stale, and the mesh
// is then read triangle by triangle again — never re-assembled into polygons by guessing. A mesh without that field (an old
// project, an imported file) is read the same way, so it opens exactly as before.
import * as THREE from 'three';
import {triangulate,loopsFromIndex,ownerFromLoops,checkLoops,triangleCount} from './mesh-polygons.js';
export const indexHash=index=>{let h=2166136261;for(let i=0;i<index.length;i++){h^=index[i];h=Math.imul(h,16777619)>>>0}return (h^index.length)>>>0};
const indexOf=g=>g.index?Array.from(g.index.array):Array.from({length:g.attributes.position.count},(_,i)=>i);

// Loops written in loop order: the triangles of a loop are consecutive and use only its vertices.
export function loopsMatchIndex(loops,index,vertexCount){
 if(!checkLoops(loops,vertexCount)||triangleCount(loops)*3!==index.length)return false;
 let t=0;for(const l of loops){const set=new Set(l);for(let k=0;k<l.length-2;k++,t++){const tri=[index[3*t],index[3*t+1],index[3*t+2]];if(new Set(tri).size!==3||!tri.every(v=>set.has(v)))return false}}
 return true;
}
// The polygons of a geometry that carries a valid field, else null.
export function storedPolygons(g){
 const s=g.userData?.polygons;if(!s||!Array.isArray(s.loops)||!g.attributes?.position)return null;
 const idx=indexOf(g);return s.hash===indexHash(idx)&&loopsMatchIndex(s.loops,idx,g.attributes.position.count)?s.loops:null;
}
// three.js clones share geometry.userData by reference: it is always replaced, never edited in place.
const withoutPolygons=g=>{const {polygons,...rest}=g.userData||{};return rest};
export function attachPolygons(g,loops){
 if(!loops||loops.every(l=>l.length===3)){g.userData=withoutPolygons(g);return}
 const idx=indexOf(g);if(!loopsMatchIndex(loops,idx,g.attributes.position.count))throw Error('Polygones incohérents avec les triangles.');
 g.userData={...withoutPolygons(g),polygons:{loops:loops.map(l=>l.slice()),hash:indexHash(idx)}};
}
export const clearPolygons=g=>{g.userData=withoutPolygons(g)};
// The model of the geometry. Reading is lenient (picking works on anything); editing calls validateTopologyInput first.
export function polygonModel(g){
 const p=g.attributes.position,u=g.attributes.uv,loops=storedPolygons(g)||loopsFromIndex(indexOf(g));
 return {pos:Array.from(p.array),uv:u?Array.from(u.array):null,loops,owner:ownerFromLoops(loops)};
}
// Quads of a primitive that three.js builds as (a,b,d),(b,c,d): only used for the primitives the editor itself creates.
export function pairPrimitiveQuads(g){
 const idx=indexOf(g),loops=[];
 for(let i=0;i<idx.length;){
  const [a,b,d]=idx.slice(i,i+3),n=idx.slice(i+3,i+6);
  if(n.length===3&&n[0]===b&&n[2]===d&&n[1]!==a&&n[1]!==b&&n[1]!==d){loops.push([a,b,n[1],d]);i+=6}else{loops.push([a,b,d]);i+=3}
 }
 // triangles that came out of a pairing keep the loop order of the index, so the loops match it
 const flat=[];for(const l of loops){if(l.length===4){const [a,b,c,d]=l;flat.push(a,b,d,b,c,d)}else flat.push(...l)}
 if(flat.length===idx.length&&flat.every((v,k)=>v===idx[k]))attachPolygons(g,loops);
}
// A result of mesh-polygons.js → a new geometry. Vertices that the operation left alone keep their normal (smooth or hard);
// new and moved ones get the computed one.
export function geometryFromResult(result,old){
 const {model,vertexMap,touched}=result,g=new THREE.BufferGeometry(),{index}=triangulate(model);
 g.setAttribute('position',new THREE.Float32BufferAttribute(model.pos,3));if(model.uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(model.uv,2));
 g.setIndex(index);g.computeVertexNormals();
 const on=old.attributes.normal;
 if(on&&vertexMap){const n=g.attributes.normal,skip=new Set(touched);for(let i=0;i<vertexMap.length;i++){const j=vertexMap[i];if(j<0||skip.has(j))continue;n.setXYZ(j,on.getX(i),on.getY(i),on.getZ(i))}n.needsUpdate=true}
 g.computeBoundingBox();g.computeBoundingSphere();attachPolygons(g,model.loops);return g;
}
