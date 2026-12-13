import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeAutosave,decodeAutosave,isTextEntry,AUTOSAVE_SCHEMA} from '../work-protection.js';
test('MD.FIX.01 autosave round trip and refusals',()=>{
 const text=encodeAutosave([{kind:'cube'}],1234);
 assert.deepEqual(decodeAutosave(text),{savedAt:1234,objects:[{kind:'cube'}]});
 assert.equal(encodeAutosave([]),null,'an empty scene is not worth keeping');
 assert.equal(decodeAutosave(null),null);
 assert.equal(decodeAutosave('{oops'),null);
 assert.equal(decodeAutosave(JSON.stringify({schema:'other',objects:[{}]})),null);
 assert.equal(decodeAutosave(JSON.stringify({schema:AUTOSAVE_SCHEMA,objects:[]})),null);
 assert.equal(decodeAutosave(JSON.stringify({schema:AUTOSAVE_SCHEMA,objects:new Array(501).fill({})})),null);
 assert.throws(()=>encodeAutosave([{big:'x'.repeat(5*1024*1024)}]),/volumineuse/);
});
const el=(tag,type)=>({type,closest:sel=>{const list=sel.split(',').map(s=>s.trim());const match=s=>s===tag||s==='input'&&tag==='input'||s.startsWith('[contenteditable')&&false;return list.some(match)?el(tag,type):null}});
test('MD.FIX.01 shortcuts stay off in text fields, but not after a button click',()=>{
 assert.equal(isTextEntry(el('input','text')),true);
 assert.equal(isTextEntry(el('input','number')),true);
 assert.equal(isTextEntry(el('textarea')),true);
 assert.equal(isTextEntry(el('select')),true);
 assert.equal(isTextEntry(el('input','checkbox')),false);
 assert.equal(isTextEntry(el('input','range')),false);
 assert.equal(isTextEntry(el('button')),false,'a focused button is not a text field');
 assert.equal(isTextEntry(null),false);
});
