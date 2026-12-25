import test from 'node:test';
import assert from 'node:assert/strict';
import {dateOnly,advanceDate,caseNumber,makeCase,canTransition,SEED_CASES,INITIAL_DAY,bounded,validJurisdiction} from '../functions/src/domain.js';
test('case identifiers are unique and include type, year and sequence',()=>{
  const nums=SEED_CASES.map((x,i)=>caseNumber(x.type,INITIAL_DAY,i+1));
  assert.equal(new Set(nums).size,4);assert.equal(nums[0],'CR-2027-00001');
});
test('jurisdiction is enforced',()=>{
  assert.equal(validJurisdiction('Appeal','district'),false);
  assert.equal(validJurisdiction('Appeal','supreme'),true);
  assert.throws(()=>makeCase({...SEED_CASES[0],courtId:'municipal'},INITIAL_DAY,1));
});
test('seed records validate and start filed',()=>{
  for(const seed of SEED_CASES)assert.equal(makeCase(seed,INITIAL_DAY,1).status,'Filed');
});
test('validate calendar dates and clock advance',()=>{
  assert.throws(()=>dateOnly('2027-02-29'));assert.throws(()=>advanceDate(INITIAL_DAY,0));
  assert.throws(()=>advanceDate(INITIAL_DAY,31));assert.equal(advanceDate('2027-12-31',1),'2028-01-01');
});
test('closed files cannot reopen and invalid statuses rejected',()=>{
  assert.equal(canTransition('Closed','Filed'),false);assert.equal(canTransition('Filed','bogus'),false);
  assert.equal(canTransition('Pretrial','Under advisement'),true);
});
test('text inputs reject empty, oversized, non-string values',()=>{
  for(const x of ['', '    ',{},'x'.repeat(181)])assert.throws(()=>bounded(x,'Title',180));
  assert.equal(bounded('  case  ','Title',180),'case');
});
