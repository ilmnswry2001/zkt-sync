import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcileRoster} from './day-roster.ts';
const line={specialty:'عامل',cid:'one',actual:2};
test('two shifts, one day, keep leading zeros and normalize keyboard digits',()=>{
 const r=reconcileRoster([line],{one:'٠٠١، 001 ۲;2'});
 assert.deepEqual(r.errors,[]);assert.equal(r.count,2);assert.equal(r.people[0].number,'001');
});
test('duplicate across specialties requires review',()=>{
 const r=reconcileRoster([line,{cid:'two',specialty:'فني',actual:1}],{one:'101 102',two:'102'});
 assert.equal(r.count,2);assert.equal(r.errors.length,1);
});
test('explicit zero accepted, missing and repeated-only counts rejected',()=>{
 assert.deepEqual(reconcileRoster([{...line,actual:0}],{}).errors,[]);
 assert.ok(reconcileRoster([{...line,actual:null}],{}).errors.length);
 assert.ok(reconcileRoster([line],{one:'111 111'}).errors.length);
});