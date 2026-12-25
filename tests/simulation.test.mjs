import test from 'node:test';
import assert from 'node:assert/strict';
import {SCENARIOS,CASE_GENERATION_TYPES,generateCaseInput,caseMaterial,plannedEvents,makeEvent,simulationSettings,nextArrival,filingForEvent,offerFor,validHearingMode,phaseAfter,witnessAnswer,juryPanel,replaceJuror,juryAssessment,hearingCanAdvance,counselProfile,EVENT_LIMIT} from '../functions/src/simulation.js';
import {makeCase,INITIAL_DAY} from '../functions/src/domain.js';
import {templateFor,validateDraft} from '../functions/src/paperwork.js';
test('all scenario inputs form valid distinct numbered fictional cases and material',()=>{
 const result=SCENARIOS.map((s,i)=>{const args=generateCaseInput(i+1),c=makeCase(args,INITIAL_DAY,i+1),m=caseMaterial(c.number,args.scenarioId,i+1);assert.equal(m.evidence.length,3);assert.equal(m.witnesses.length,2);assert.ok(m.evidence.every(e=>e.status==='Disclosed'));assert.ok(m.witnesses.every(w=>w.limitation));return c.number});
 assert.equal(new Set(result).size,SCENARIOS.length);
});
test('generation filters type and never auto-generates appeal jurisdiction',()=>{for(const type of CASE_GENERATION_TYPES.slice(1))assert.equal(generateCaseInput(10,type).type,type);assert.throws(()=>generateCaseInput(1,'Appeal'));assert.throws(()=>generateCaseInput(-1))});
test('event schedule uses deterministic IDs, correct dependency and dates',()=>{
 const c=makeCase(generateCaseInput(1),INITIAL_DAY,1),p=plannedEvents(c,INITIAL_DAY),motion=p.find(e=>e.kind==='motion');
 assert.equal(p.find(e=>e.kind==='opposition').relatedDocumentId,'sim-'+motion.id+'-filing');
 assert.equal(p.find(e=>e.kind==='reply').dueDate,'2027-01-12');assert.equal(plannedEvents(c,INITIAL_DAY,'seed-motion').filter(e=>e.kind==='motion').length,0);
 assert.equal(nextArrival(INITIAL_DAY,3).dueDate,'2027-01-07');assert.throws(()=>makeEvent('x','motion','2027-02-30'));
});
test('all scripted filings match formal Generation 2 templates',()=>{
 for(const type of CASE_GENERATION_TYPES.slice(1)){
  const args=generateCaseInput(5,type),c={...makeCase(args,INITIAL_DAY,5),...args};
  const related={title:'Motion to review',documentNumber:'DOC-2027-00001',disposition:'Denied'};
  for(const kind of ['response','motion','opposition','reply','post-ruling','post-decision']){
   const p=filingForEvent({kind,relatedDocumentId:'motion1'},c,related),t=templateFor(p.templateId);
   assert.ok(validateDraft(p,t,c,true).body);
  }
 }
});
test('simulation controls are bounded and counsel strategy persistent',()=>{
 assert.throws(()=>simulationSettings({automationEnabled:true,autoIntake:true,intakeInterval:15}));
 assert.throws(()=>simulationSettings({automationEnabled:'true',autoIntake:true,intakeInterval:2}));
 assert.equal(simulationSettings({automationEnabled:false,autoIntake:true,intakeInterval:5}).intakeInterval,5);
 assert.equal(counselProfile(generateCaseInput(1,'Criminal'),'partyB').name,'Lauren Mercer');
 assert.equal(counselProfile(generateCaseInput(1,'Criminal'),'clerk'),null);assert.equal(EVENT_LIMIT,24);
});
test('proposals are explicitly non-operative and revisions refer to prior review',()=>{for(const type of ['Criminal','Civil'])assert.match(offerFor({type}).terms,/automatically entered/);assert.match(offerFor({type:'Civil'},2,'Clarify payment').terms,/Clarify payment/)});
test('jury mode limited to trial jurisdiction and phase order',()=>{
 assert.equal(validHearingMode('Trial','Criminal','Jury'),true);assert.equal(validHearingMode('Trial','Probate','Jury'),false);assert.equal(validHearingMode('Conference','Civil','Jury'),false);
 assert.equal(phaseAfter('Opening'),'Evidence');assert.equal(phaseAfter('Deliberation'),null);
 assert.equal(hearingCanAdvance({state:'Active',phase:'Evidence',pendingObjection:{},currentWitnessId:null}),false);
 assert.equal(hearingCanAdvance({state:'Active',phase:'Testimony',currentWitnessId:'w'}),false);
});
test('witness answers only use listed knowledge or limitations',()=>{
 const w={statement:'Listed knowledge.',limitation:'No firsthand knowledge.'};
 assert.equal(witnessAnswer(w,'Describe your listed statement.'),w.statement);assert.equal(witnessAnswer(w,'What can you verify?'),w.limitation);
 assert.match(witnessAnswer(w,'Is the sky orange?'),/cannot answer/);assert.throws(()=>witnessAnswer(w,''));
});
test('jury panel deterministic and replacements preserve unique seats',()=>{
 const j=juryPanel(1234);assert.deepEqual(j,juryPanel(1234));assert.equal(new Set(j.map(x=>x.name)).size,6);
 const n=replaceJuror(j,j[0].id,200);assert.equal(n[0].id,j[0].id);assert.notEqual(n[0].name,j[0].name);assert.equal(new Set(n.map(x=>x.name)).size,6);
});
test('jury game mechanic never relies on excluded or unoffered exhibits',()=>{
 const e=[{side:'partyA',status:'Excluded',weight:3},{side:'partyA',status:'Disclosed',weight:3},{side:'partyB',status:'Admitted',weight:2},{side:'partyA',status:'Limited',weight:3}];
 const r=juryAssessment('Criminal',e,0);assert.equal(r.claimantWeight,1);assert.equal(r.respondentWeight,2);assert.equal(r.admittedCount,2);assert.equal(r.result,'Not guilty recommendation');
 assert.equal(juryAssessment('Civil',e,1).result,'For respondent recommendation');assert.throws(()=>juryAssessment('Probate',e,1));
});
