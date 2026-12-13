import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeAutosave,decodeAutosave,AUTOSAVE_SCHEMA} from '../work-protection.js';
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
