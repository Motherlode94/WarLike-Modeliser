import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {normalizeSkinWeights}=await import('data:text/javascript;base64,'+readFileSync(new URL('../weight-normalization.js',import.meta.url)).toString('base64'));
test('normalizes duplicate influences without mutating input',()=>{
 const data={indices:[1,1,2,0],weights:[.2,.3,.25,0]},before=structuredClone(data);
 const result=normalizeSkinWeights(data,1,3);
 assert.deepEqual(result.indices,[1,2,0,0]);assert.ok(Math.abs(result.weights[0]-2/3)<1e-8);
 assert.ok(Math.abs(result.weights.reduce((a,b)=>a+b,0)-1)<1e-8);assert.deepEqual(data,before);
});
test('rejects invalid indices and unweighted vertices',()=>{
 assert.throws(()=>normalizeSkinWeights({indices:[0,1,2,9],weights:[1,0,0,0]},1,3));
 assert.throws(()=>normalizeSkinWeights({indices:[0,0,0,0],weights:[0,0,0,0]},1,3),/sans influence/);
});
