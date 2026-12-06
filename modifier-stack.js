import * as THREE from 'three';
import {subdivideTriangles} from './mesh-subdivision.js';
import {booleanGeometry} from './mesh-boolean.js';
import {validateTopologyInput,validateTopologyOutput} from './mesh-operation-guard.js';

function build(p,u,i){
 validateTopologyOutput(p,u,i);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));if(u)g.setAttribute('uv',new THREE.Float32BufferAttribute(u,2));g.setIndex(i);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
}
export function evaluateModifier(g,m,owner,objects){
 const idx=validateTopologyInput(g),p=Array.from(g.attributes.position.array),u=g.attributes.uv?Array.from(g.attributes.uv.array):null,n=p.length/3;
 if(m.type==='subdivision')return subdivideTriangles(g);
 if(m.type==='mirror'){
  const axis=['x','y','z'].indexOf(m.axis);if(axis<0)throw Error('Axe invalide.');
  const pos=p.slice();for(let i=0;i<n;i++)pos[i*3+axis]*=-1;
  const out=[];for(let i=0;i<idx.length;i+=3)out.push(idx[i],idx[i+2],idx[i+1]);
  return build(pos,u,out);
 }
 if(m.type==='array'){
  const count=Number(m.count),offset=Number(m.offset);
  if(!Number.isInteger(count)||count<2||count>32||!Number.isFinite(offset)||Math.abs(offset)>100||n*count>100000||idx.length*count>600000)throw Error('Budget Array dépassé ou paramètres invalides.');
  const pos=[],uv=u?[]:null,out=[];
  for(let k=0;k<count;k++){for(let i=0;i<n;i++)pos.push(p[i*3]+k*offset,p[i*3+1],p[i*3+2]);if(u)for(const v of u)uv.push(v);for(const i of idx)out.push(i+k*n);}
  return build(pos,uv,out);
 }
 if(m.type==='solidify'){
  const thickness=Number(m.thickness);if(!Number.isFinite(thickness)||thickness<=0||thickness>10||n*2>100000)throw Error('Épaisseur ou budget invalide.');
  const temp=g.clone();temp.computeVertexNormals();const normals=temp.attributes.normal;const pos=p.slice(),uv=u?u.concat(u):null,out=idx.slice(),edges=new Map();
  try{
   for(let i=0;i<n;i++)pos.push(p[3*i]-normals.getX(i)*thickness,p[3*i+1]-normals.getY(i)*thickness,p[3*i+2]-normals.getZ(i)*thickness);
   for(let i=0;i<idx.length;i+=3){const t=idx.slice(i,i+3);out.push(t[0]+n,t[2]+n,t[1]+n);for(let j=0;j<3;j++){const a=t[j],b=t[(j+1)%3],key=[Math.min(a,b),Math.max(a,b)].join(':');const e=edges.get(key);if(e){if(e.count!==1||e.a===a)throw Error('Surface non manifold ou orientation incohérente.');e.count++;}else edges.set(key,{a,b,count:1});}}
   for(const {a,b,count} of edges.values())if(count===1)out.push(b,a,a+n,b,a+n,b+n);
   return build(pos,uv,out);
  }finally{temp.dispose();}
 }
 if(m.type==='boolean'){
  const other=objects.find(o=>o.uuid===m.operand&&o!==owner);if(!other||other.userData.rig)throw Error('Opérande statique requis.');
  validateTopologyInput(other.geometry);const proxy=new THREE.Mesh(g);owner.updateWorldMatrix(true,false);proxy.matrixAutoUpdate=false;proxy.matrix.copy(owner.matrixWorld);proxy.updateMatrixWorld(true);try{return booleanGeometry(proxy,other,m.operation);}finally{proxy.material.dispose();}
 }
 if(m.type==='decimate')throw Error('Decimate non disponible : simplification préservant la topologie à implémenter.');
 throw Error('Modificateur inconnu.');
}
export function evaluateStack(owner,stack,objects){
 if(!owner||owner.userData.rig)throw Error('Maillage statique requis.');
 if(!Array.isArray(stack)||!stack.length||stack.length>8)throw Error('Pile de 1 à 8 modificateurs requise.');
 let current=owner.geometry.clone();
 try{for(const m of stack){if(m.enabled===false)continue;const next=evaluateModifier(current,m,owner,objects);current.dispose();current=next;}return current;}
 catch(error){current.dispose();throw error;}
}
