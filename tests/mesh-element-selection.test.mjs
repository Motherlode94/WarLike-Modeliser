import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {pickTriangleElement,segmentDistanceSquared}=await import('data:text/javascript;base64,'+readFileSync(new URL('../mesh-element-selection.js',import.meta.url)).toString('base64'));
test('nearest segment differs from two nearest vertices on a long triangle',()=>{
 const ids=[8,2,7],positions=[[0,0,0],[10,0,0],[1,1,0]];
 assert.deepEqual(pickTriangleElement(ids,positions,[4,.01,0],'edge'),[8,2]);
 assert.deepEqual(pickTriangleElement(ids,positions,[4,.01,0],'vertex'),[7]);
 assert.deepEqual(pickTriangleElement(ids,positions,[4,.01,0],'face'),ids);
});
test('segment endpoints and degenerate segment remain finite',()=>{
 assert.equal(segmentDistanceSquared([3,0,0],[0,0,0],[1,0,0]),4);
 assert.equal(segmentDistanceSquared([3,0,0],[1,0,0],[1,0,0]),4);
});
