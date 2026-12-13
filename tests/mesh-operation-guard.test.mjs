import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {validateTopologyInput,validateTopologyOutput}=await import('data:text/javascript;base64,'+readFileSync(new URL('../mesh-operation-guard.js',import.meta.url)).toString('base64'));
const attr=(array,itemSize)=>({array,itemSize,count:array.length/itemSize});
const fixture=()=>({attributes:{position:attr([0,0,0,1,0,0,0,1,0],3),uv:attr([0,0,1,0,0,1],2)},index:{array:[0,1,2]},groups:[]});
test('MD.08 accepts finite indexed triangle with matching UVs',()=>{
 assert.deepEqual(validateTopologyInput(fixture()),[0,1,2]);
 assert.doesNotThrow(()=>validateTopologyOutput([0,0,0,1,0,0,0,1,0],[0,0,1,0,0,1],[0,1,2]));
});
test('MD.08 rejects discarded attributes and invalid indices or UVs',()=>{
 const g=fixture();g.attributes.skinWeight=attr([1,0,0,0],4);
 assert.throws(()=>validateTopologyInput(g),/Attributs/);
 const bad=fixture();bad.index.array=[0,1,9];
 assert.throws(()=>validateTopologyInput(bad),/Indices/);
 assert.throws(()=>validateTopologyOutput([0,0,0,1,0,0,0,1,0],[0,0],[0,1,2]),/topologique/);
});
// MD.FIX.01 — face groups versus real multi-material meshes.
const {dropUnusedMaterialGroups}=await import('data:text/javascript;base64,'+readFileSync(new URL('../mesh-operation-guard.js',import.meta.url)).toString('base64'));
const grouped=()=>{const g=fixture();g.groups=[{start:0,count:3,materialIndex:0},{start:3,count:3,materialIndex:1}];g.clearGroups=()=>{g.groups=[]};return g};
test('MD.FIX.01 a real multi-material mesh is still refused',()=>{
 const g=grouped();
 assert.throws(()=>validateTopologyInput(g),/multi-matériau/);
 assert.equal(dropUnusedMaterialGroups(g,[{},{}]),false,'an array of materials keeps its groups');
 assert.equal(g.groups.length,2);
 assert.throws(()=>validateTopologyInput(g),/multi-matériau/);
});
test('MD.FIX.01 groups of a single-material mesh are dropped and the mesh is accepted',()=>{
 const g=grouped();
 assert.equal(dropUnusedMaterialGroups(g,{}),true);
 assert.deepEqual(g.groups,[]);
 assert.deepEqual(validateTopologyInput(g),[0,1,2]);
 assert.equal(dropUnusedMaterialGroups(g,{}),false,'nothing left to drop');
 assert.equal(dropUnusedMaterialGroups(null,{}),false);
 const zero=fixture();zero.groups=[{start:0,count:3,materialIndex:0}];
 assert.deepEqual(validateTopologyInput(zero),[0,1,2],'a single group on material 0 was never refused');
});
