import test from 'node:test';
import assert from 'node:assert/strict';
import {trialState,validateTrialInstrument,validateTrialClosure,trialVerdictPatch,decisionTemplate,verdictCounts,referencesVerdict} from '../functions/src/trialDecisions.js';
import {templateFor,validateDraft} from '../functions/src/paperwork.js';
import {eligibleClosingInstrument} from '../functions/src/administrationService.js';
import {appealable} from '../functions/src/appellateService.js';
const c={number:'CR-2027-00001',type:'Criminal',courtId:'district',status:'Under advisement'};
const verdict={caseId:c.number,id:'v',templateId:'criminal-verdict',state:'Issued',version:3,documentNumber:'DOC-2027-000001',disposition:'Mixed verdict',sections:{s3:'Count 1 | Unlawful entry | Guilty\nCount 2 | Disputed record | Not guilty'}};
const sentence={caseId:c.number,id:'s',templateId:'sentencing',state:'Issued',version:3,documentNumber:'DOC-2027-000002',sections:{s1:'Controlling verdict: DOC-2027-000001 · Mixed verdict'}};
test('structured counts preserve acquittals and calculate pending sentencing from the current record',()=>{
 assert.equal(verdictCounts(verdict).filter(x=>x.result==='Guilty').length,1);
 assert.equal(trialState(c,[verdict]).needsSentence,true);
 assert.equal(trialState(c,[verdict,sentence]).needsSentence,false);
 assert.deepEqual(trialVerdictPatch(verdict,c),{status:'Under advisement',awaitingSentencing:true});
 assert.deepEqual(trialVerdictPatch(sentence,c),{awaitingSentencing:false});
 assert.throws(()=>validateTrialInstrument({...verdict,disposition:'Guilty'},c,[]),/match/);
});
test('ordinary sentencing requires the exact current convicted verdict; no sentence for an acquittal',()=>{
 assert.throws(()=>validateTrialInstrument(sentence,c,[]),/requires/);
 assert.throws(()=>validateTrialInstrument(sentence,c,[{...verdict,disposition:'Not guilty'}]),/requires/);
 assert.throws(()=>validateTrialInstrument({...sentence,sections:{s1:'DOC-2027-0000010'}},c,[verdict]),/Identify/);
 assert.equal(referencesVerdict(sentence,verdict),true);
 assert.doesNotThrow(()=>validateTrialInstrument(sentence,c,[verdict]));
 assert.throws(()=>validateTrialInstrument(sentence,c,[verdict,{...sentence,id:'prev'}]),/already exists/);
 assert.doesNotThrow(()=>validateTrialInstrument({...sentence,supersedesId:'prev'},c,[verdict,{...sentence,id:'prev'}]));
});
test('closure cannot bypass a pending conviction, and old verdicts cannot be quietly replaced',()=>{
 assert.throws(()=>validateTrialClosure(c,[verdict],'unrelated-judgment'),/issued sentence/);
 assert.throws(()=>validateTrialClosure(c,[verdict,sentence],'v'),/issued sentence/);
 assert.doesNotThrow(()=>validateTrialClosure(c,[verdict,sentence],'s'));
 assert.throws(()=>validateTrialInstrument({...verdict,id:'new'},c,[verdict]),/already exists/);
 assert.throws(()=>validateTrialInstrument({...verdict,id:'new',supersedesId:'v'},c,[verdict,sentence]),/issued sentence/);
 assert.equal(trialState(c,[verdict,{...verdict,id:'second'}]).conflict,true);
});
test('distinct family and probate decisions are jurisdiction limited, appealable and eligible concluding instruments',()=>{
 for(const type of ['Family','Probate']){
  const cc={...c,type,number:type+'-1'},t=templateFor(decisionTemplate(cc));
  const d={...validateDraft({title:t.title,sections:Object.fromEntries(t.sections.map(x=>[x.key,'Recorded fictional determination'])),disposition:'For claimant'},t,cc,true),caseId:cc.number,templateId:t.id,state:'Issued',version:3};
  assert.equal(eligibleClosingInstrument(d,cc,cc.number),true);
  assert.equal(appealable(d,cc),true);
  assert.throws(()=>validateDraft(d,t,c,true),/not available/);
 }
});

test('sentence totals distinguish concurrent and consecutive terms, cap credit, and add money to the cent',async()=>{
 const {sentenceTotals}=await import('../functions/src/trialDecisions.js');
 const terms=[{custody:'12',supervision:'6',fine:'3.10',restitution:'12.99'},{custody:'6',supervision:'9',fine:'0.20',restitution:'0.01'}];
 assert.deepEqual(sentenceTotals(terms,'Concurrent','2'),{custody:12,supervision:9,credit:2,remaining:10,fine:3.3,restitution:13});
 assert.deepEqual(sentenceTotals(terms,'Consecutive','30'),{custody:18,supervision:15,credit:18,remaining:0,fine:3.3,restitution:13});
 assert.equal(sentenceTotals(terms,'Consecutive','1',true).custody,0);
});

test('whole-case dismissal is a distinct appealable terminal order for all five trial case types',()=>{
 const t=templateFor('case-dismissal');
 for(const [type,courtId] of [['Criminal','district'],['Municipal','municipal'],['Civil','district'],['Family','district'],['Probate','district']]){
  const cc={...c,type,courtId};
  const sections={s1:'Case record',s2:'Procedural defect',s3:'Fictional findings.',s4:'IT IS ORDERED that '+cc.number+' is dismissed without prejudice.',s5:'Review for closure.'};
  const d={...validateDraft({title:t.title,sections,disposition:'Dismissed without prejudice'},t,cc,true),id:'dismissal',caseId:cc.number,templateId:t.id,state:'Issued',version:3};
  assert.equal(eligibleClosingInstrument(d,cc,cc.number),true);
  assert.equal(appealable(d,cc),true);
  assert.doesNotThrow(()=>validateTrialInstrument(d,cc,[]));
  assert.deepEqual(trialVerdictPatch(d,cc),{status:'Under advisement',awaitingSentencing:false});
  assert.doesNotThrow(()=>validateTrialClosure(cc,[d],d.id));
  assert.throws(()=>validateTrialClosure(cc,[d],'other'),/controlling dismissal/);
  assert.throws(()=>validateTrialInstrument(d,cc,[d]),/already controls/);
  assert.throws(()=>validateTrialInstrument({...verdict,templateId:decisionTemplate(cc)},cc,[d]),/issued dismissal/);
  assert.throws(()=>validateTrialInstrument({...d,disposition:'Dismissed with prejudice'},cc,[]),/operative order/);
  assert.throws(()=>validateTrialInstrument(d,cc,[{...d,templateId:'judgment'}]),/already controls/);
 }
 assert.throws(()=>validateDraft({title:t.title,sections:{},disposition:'Dismissed without prejudice'},t,{...c,type:'Appeal'}),/not available/);
 assert.throws(()=>validateTrialInstrument({templateId:'case-dismissal'},c,[verdict]),/already controls/);
 assert.throws(()=>validateTrialInstrument({templateId:'case-dismissal'},c,[sentence]),/already controls/);
});
