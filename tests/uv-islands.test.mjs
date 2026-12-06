import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {uvIslands,transformUVIsland}=await import('data:text/javascript;base64,'+readFileSync(new URL('../uv-islands.js',import.meta.url)).toString('base64'));
test('shared indices connect faces and split seam indices remain separate',()=>{
 assert.deepEqual(uvIslands([0,1,2,2,1,3,4,5,6],7),[[0,1,2,3],[4,5,6]]);
 assert.throws(()=>uvIslands([0,1,8],7),/Indice/);
});
test('island transform preserves other UV coordinates and source array',()=>{
 const uv=[0,0,1,0,0,1,2,2,3,2,2,3],before=uv.slice();
 const next=transformUVIsland(uv,[0,1,2],{du:.25,dv:.5});
 assert.deepEqual(next,[.25,.5,1.25,.5,.25,1.5,2,2,3,2,2,3]);
 assert.deepEqual(uv,before);
 assert.throws(()=>transformUVIsland(uv,[0,0],{}),/Îlot/);
});
