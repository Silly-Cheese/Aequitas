import test from 'node:test';
import assert from 'node:assert/strict';
import {reliefSource,reliefPaused,sourceLine,determinationIssues,validateAwards,awardText,parseAwards,validateReliefOrder,amountCents,relevantOrder} from '../functions/src/reliefOrders.js';
import {templateFor,eligible,revisionSnapshot} from '../functions/src/paperwork.js';

const c={id:'FAMILY',number:'FAMILY',type:'Family',status:'Closed',partyA:'Applicant',partyB:'Respondent'};
const source={id:'source',caseId:c.number,state:'Issued',templateId:'family-determination',documentNumber:'DOC-2027-000101',revision:1,sections:{s3:'Petition 1 — Support: Granted\nPetition 2 — Other relief: Denied\nPetition 3 — Property: Granted in part',s4:'Support to be specified.'}};
const input={issue:'Petition 1 — Support',kind:'Child support',from:'Respondent',to:'Applicant',amount:'1234.56',share:'',frequency:'Monthly',effective:'2027-02-05',duration:'Until modified by further order',terms:'Payment due on the fifth day of each month.'};
const order=(rows=[input])=>({id:'order',caseId:c.number,templateId:'relief-order',state:'Signed',sections:{s1:sourceLine(source)+'\nImplement existing determination',s2:awardText(validateAwards(rows,c,source)),s3:'Implement the issued findings.'}});
test('validates and round-trips permanent support, one-time dollar awards and shares exactly',()=>{
 const rows=[input,{...input,kind:'Lump-sum award',amount:'18500',frequency:'One time'},{...input,issue:'Petition 3 — Property',kind:'Property allocation',share:'50.25',amount:'',frequency:'Not applicable'}];
 const awards=validateAwards(rows,c,source),record=validateReliefOrder(order(rows),c,[source],[]);
 assert.deepEqual(awardText(awards),order(rows).sections.s2);
 assert.equal(record.decisionId,source.id);
 assert.equal(record.awards[0].amountCents,123456);
 assert.equal(record.awards[1].amountCents,1850000);
 assert.equal(record.awards[2].sharePercent,50.25);
 assert.deepEqual(parseAwards(awardText(awards),c,source),awards);
 assert.equal(eligible(templateFor('relief-order'),c),true);
 assert.equal(eligible(templateFor('relief-order'),{...c,type:'Criminal'}),false);
});
test('invalid numbers, unsupported issues, wrong parties, and incomplete schedules are rejected',()=>{
 for(const amount of ['0','-5','1.001','Infinity','1e2','1000000000',''])assert.throws(()=>validateAwards([{...input,amount}],c,source));
 assert.equal(amountCents('0.01'),1);
 assert.equal(amountCents('999999999.99'),99999999999);
 for(const patch of [{issue:'Petition 2 — Other relief'},{issue:'Petition 4 — Undecided'},{from:'Other'},{to:input.from},{frequency:'Not applicable'},{duration:''},{share:'40'},{effective:'2027-02-30'},{terms:'a\nRelief item 9'}])assert.throws(()=>validateAwards([{...input,...patch}],c,source));
 assert.equal(determinationIssues(source)[1].eligible,false);
});
test('issue requires exact current determination and no competing relief order',()=>{
 const d=order();assert.ok(relevantOrder(d,source));assert.equal(reliefSource(c,[source],[]),source);
 assert.throws(()=>validateReliefOrder(d,c,[{...source,revision:2}],[]));
 assert.throws(()=>validateReliefOrder(d,c,[{...source,supersededById:'new'}],[]));
 const old={...d,id:'old',state:'Issued'};
 assert.throws(()=>validateReliefOrder(d,c,[source,old],[]));
 assert.doesNotThrow(()=>validateReliefOrder({...d,supersedesId:'old'},c,[source,old],[]));
 assert.throws(()=>validateReliefOrder({...d,supersedesId:'missing'},c,[source],[]));
 assert.throws(()=>parseAwards(d.sections.s2.replace('Payment schedule:','Wrong label:'),c,source));
});
test('active appeal pauses issuance and reversal makes old relief noncontrolling',()=>{
 const pending={sourceCaseId:c.number,sourceDecisionId:source.id,stage:'Submitted'};
 assert.equal(reliefPaused(c,[pending]),true);
 assert.throws(()=>validateReliefOrder(order(),c,[source],[pending]));
 const reversed={...pending,stage:'Mandate issued',outcome:'Reversed'};
 assert.equal(reliefSource(c,[source],[reversed]),null);
 assert.equal(reliefSource(c,[source],[{...reversed,outcome:'Affirmed'}]),source);
});
test('revision history keeps signed award metadata',()=>{
 const d={...order(),reliefRecord:validateReliefOrder(order(),c,[source],[]),version:3,revision:1};
 assert.equal(revisionSnapshot(d,'Issued','2027-02-05','Judge').reliefRecord.awards[0].amountCents,123456);
});
