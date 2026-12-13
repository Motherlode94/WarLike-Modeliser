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
test('MD.FIX.01 primitive face groups are one material; real multi-material meshes stay refused',()=>{
 const box=fixture();box.groups=[{start:0,count:3,materialIndex:0},{start:3,count:3,materialIndex:1}];
 assert.throws(()=>validateTopologyInput(box),/multi-matériau/,'unmarked geometry with several slots is multi-material');
 box.userData={materialSlots:1};
 assert.deepEqual(validateTopologyInput(box),[0,1,2],'a workspace primitive (single material) passes');
 const real=fixture();real.userData={materialSlots:2};real.groups=[{materialIndex:0},{materialIndex:1}];
 assert.throws(()=>validateTopologyInput(real),/multi-matériau/);
});
