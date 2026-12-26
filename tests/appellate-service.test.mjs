import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryDB} from './memory-firestore.mjs';
import {createAppellateService,appealable,majority,panelFor,recordItem} from '../functions/src/appellateService.js';
import {makeCase} from '../functions/src/domain.js';
import {revisionSnapshot,authorFor,canAmend} from '../functions/src/paperwork.js';
import {verdictDirectiveText,dismissalReopenText,validateAppellateSentencing,activeAppellateVerdict,sentencingVerdictReference} from '../functions/src/verdictMandate.js';
import {eligibleClosingInstrument} from '../functions/src/administrationService.js';
import {opinionSections,reviewCurrent} from '../functions/src/appellateReview.js';
import {trialState,validateTrialInstrument,validateTrialClosure} from '../functions/src/trialDecisions.js';
import {hierarchyScope,hierarchyText} from '../functions/src/hierarchyPlan.js';
function fixture(type='Civil',priorDisposition='Not guilty'){
 const db=new MemoryDB(),uid='owner',ownerRef=db.doc('system/owner'),configRef=db.doc('system/config');
 const cfg={judgeName:'Judge Test',simulationDate:'2027-02-01',nextCaseSequence:2,nextDocumentSequence:2,nextPrecedentSequence:1,automationEnabled:true};
 const c={...makeCase({type,courtId:'district',title:type==='Civil'?'Holt v. Lane':'State v. Lane',summary:type==='Civil'?'A fictional contract dispute':'A fictional criminal matter',partyA:type==='Civil'?'Holt':'State',partyB:'Lane',priority:'Standard'},cfg.simulationDate,1),status:'Closed'};
 const d={id:'judgment-1',caseId:c.number,templateId:type==='Civil'?'judgment':'criminal-verdict',title:type==='Civil'?'Final judgment':'Criminal verdict',type:type==='Civil'?'Final judgment':'Criminal verdict',category:'Judicial decision',documentNumber:'DOC-2027-000001',version:3,revision:1,state:'Issued',author:cfg.judgeName,authorRole:'judge',body:'ORIGINAL FINDING',sections:{s1:'Count 1: fictional theft',s2:'ORIGINAL FINDING',s3:priorDisposition},disposition:type==='Civil'?'':priorDisposition,signature:{name:cfg.judgeName,date:cfg.simulationDate,revision:1},sealed:false,date:cfg.simulationDate};
 db.data.set(ownerRef.path,{uid});db.data.set(configRef.path,cfg);db.data.set('cases/'+c.number,c);db.data.set('caseDocuments/'+d.id,d);
 db.data.set('caseDocuments/draft',{caseId:c.number,title:'Draft',state:'Draft',body:'Unfiled'});
 db.data.set('caseDocuments/memo',{caseId:c.number,title:'Chambers memo',category:'Chambers note',state:'Recorded',body:'Private notes'});
 db.data.set('caseDocuments/sealed',{caseId:c.number,title:'Sealed filing',state:'Filed',body:'Sealed record',sealed:true});
 db.data.set('evidence/ex1',{caseId:c.number,title:'Invoice',description:'Original invoice',status:'Admitted'});
 db.data.set('hearingTranscript/t1',{caseId:c.number,hearingId:'hearing1',sequence:1,speaker:'Witness',text:'Original testimony'});
 const service=createAppellateService({db,ownerRef,configRef,now:()=>0,input:f=>f(),required:s=>{if(!s.exists)throw Error('Not found');return s.data()},assertOwner:(s,u)=>assert.equal(s.data().uid,u),identifier:v=>{if(typeof v!=='string'||!v)throw Error('Invalid ID');return v},signed:fn=>(data,u=uid)=>{if(u!==uid)throw Error('Unauthorized');return fn(data,u)},audit:(tx,u,day,action,detail,caseId=null)=>tx.create(db.collection('auditLogs').doc(),{u,day,action,detail,caseId}),notice:(tx,day,title,body,caseId=null)=>tx.create(db.collection('notifications').doc(),{day,title,body,caseId}),saveRevision:(tx,d,action,day,actor)=>tx.create(db.doc('documentRevisions/'+d.id+'-v'+d.version),revisionSnapshot(d,action,day,actor))});
 const get=(n,id)=>db.data.get(n+'/'+id),advance=day=>db.data.set(configRef.path,{...get('system','config'),simulationDate:day});
 const file=()=>service.fileAppeal({caseId:c.number,decisionId:d.id,side:'partyB',issues:'Was contractual relief supported by the record?',relief:'Reverse and remand',standard:'De novo'});
 async function publish(id,templateId,doc){
  const c=get('cases',id),a=get('appeals',id),d={id:id+'-'+templateId,caseId:id,templateId,documentNumber:'DOC-'+templateId+'-'+id,author:c.assignedJudgeName,signature:{name:c.assignedJudgeName,date:get('system','config').simulationDate,revision:1},state:'Issued',version:3,revision:1,date:get('system','config').simulationDate,filedDate:get('system','config').simulationDate,title:templateId,body:'Written operative instructions',sections:{s1:a.opinionNumber||'Opinion'},...doc};
  return db.runTransaction(async tx=>{const ctx=await service.preparePublication(tx,d,c,get('system','config'));tx.create(db.doc('caseDocuments/'+d.id),d);service.applyPublication(tx,d,c,get('system','config'),uid,ctx);return d;});
 }
 return {db,c,d,service,get,advance,file,publish};
}
test('appeal is linked, freezes only the certified record, avoids duplicate and outsider registration',async()=>{
 const {db,c,d,service,get,file}=fixture();
 assert.equal(appealable(d,c),true);assert.equal(appealable({...d,state:'Draft'},c),false);
 const {caseId:id}=await file();const a=get('appeals',id);
 assert.equal(a.sourceDecisionId,d.id);assert.equal(a.sourceDecisionVersion,3);assert.equal(a.courtId,'appeals');assert.equal(a.appellant,'Lane');assert.equal(a.recordCount,4);assert.equal(get('cases',c.number).status,'Closed');
 assert.equal(get('caseDocuments',a.noticeId).state,'Filed');assert.equal(get('caseDocuments',a.noticeId).caseId,c.number);
 assert.ok(!a.panel.includes(d.author));assert.equal(get('cases',id).assignedJudgeName,a.panel[0]);
 db.data.set('caseDocuments/'+d.id,{...d,body:'Later changed live source'});const items=db.records('appealRecordItems');assert.equal(items.find(i=>i.sourceId===d.id).body,'ORIGINAL FINDING');assert.ok(items.some(i=>i.sealed));assert.ok(!items.some(i=>i.sourceId==='draft'||i.sourceId==='memo'));
 await assert.rejects(file());await assert.rejects(async()=>service.generateAppellateBrief({caseId:id},'outsider'));
 assert.equal(db.records('appeals').length,1);
});
test('clock briefs, submission, majority author reassignment, dissent, publication and remand are transactional',async()=>{
 const {db,c,service,get,advance,file,publish}=fixture();const {caseId:id}=await file();
 assert.equal(await service.processDue('owner'),0);
 await assert.rejects(service.submitAppeal({caseId:id,note:'Not yet'}));
 advance('2027-02-08');assert.equal(await service.processDue('owner'),1);assert.equal(get('appeals',id).stage,'Response brief');
 assert.equal(await service.processDue('owner'),0);
 advance('2027-02-15');assert.equal(await service.processDue('owner'),1);assert.equal(get('appeals',id).stage,'Ready for submission');
 await service.submitAppeal({caseId:id,note:'Briefs reviewed and matter submitted.'});const originalPanel=get('appeals',id).panel;
 await assert.rejects(service.recordPanelVotes({caseId:id,votes:['Affirmed','Reversed','Modified']}));
 await service.recordPanelVotes({caseId:id,votes:['Affirmed','Remanded','Remanded']});const panel=get('appeals',id).panel;assert.equal(panel[0],originalPanel[1]);
 await assert.rejects(publish(id,'appellate-opinion',{disposition:'Affirmed'}));
 const opinion=await publish(id,'appellate-opinion',{disposition:'Remanded'});assert.equal(get('appeals',id).opinionId,opinion.id);assert.equal(get('cases',c.number).status,'Closed');
 await assert.rejects(publish(id,'appellate-mandate',{}));
 await service.designatePublication({caseId:id,publication:'Published',holding:'Written findings must address the disputed contractual record.'});
 assert.equal(get('precedents',id).citation,'2027 AQ 001');assert.equal(get('precedents',id).authorityStatus,'Current');
 await assert.rejects(publish(id,'appellate-mandate',{}));
 await service.issueSeparateOpinion({caseId:id,judge:originalPanel[0],analysis:'The record supports the trial judgment.',result:'Affirm.',confirm:true});
 assert.equal(get('appeals',id).separateOpinions[0].type,'Dissent');
 await assert.rejects(service.issueSeparateOpinion({caseId:id,judge:originalPanel[0],analysis:'Duplicate.',result:'Affirm.',confirm:true}));
 await publish(id,'appellate-mandate',{});
 assert.equal(get('appeals',id).stage,'Mandate issued');assert.equal(get('cases',id).status,'Closed');assert.equal(get('cases',c.number).status,'Under advisement');
 assert.equal(get('caseDocuments','judgment-1').body,'ORIGINAL FINDING');assert.ok(db.records('caseDocuments').some(d=>d.caseId===c.number&&d.title==='Mandate received: Remanded'));
 // Further review receives the previous frozen record, with a different reviewing panel.
 const higher=await service.fileAppeal({caseId:id,decisionId:opinion.id,side:'partyA',issues:'Review remand scope.',relief:'Affirm',standard:'De novo'});
 const h=get('appeals',higher.caseId);assert.equal(h.courtId,'supreme');assert.ok(!h.panel.includes(opinion.author));assert.ok(db.records('appealRecordItems').some(i=>i.appealId===h.caseId&&i.body==='ORIGINAL FINDING'));
});
test('appointments and recusal produce persistent records and invalidate panel voting',async()=>{
 const {db,service,get,file}=fixture();const {caseId:id}=await file();const former=get('appeals',id).panel[0];
 await service.recordJudicialAppointment({courtId:'appeals',reason:'Fictional commission entered for role play.'});
 assert.equal(get('system','config').judicialTitle,'Appellate Justice');assert.equal(db.records('judicialAppointments').length,1);
 await service.reassignJudicialCase({caseId:id,reason:'Prior association disclosed.'});const a=get('appeals',id),c=get('cases',id);
 assert.notEqual(a.panel[0],former);assert.equal(authorFor('judge',c,get('system','config')),a.panel[0]);assert.deepEqual(a.votes,{});assert.equal(db.records('judicialAssignments').length,1);
 assert.equal(canAmend({templateId:'appellate-opinion',state:'Issued',version:3}),false);
});
test('authority treatment records subsequent opinion, rejects lower overrule and retains prior history',async()=>{
 const {db,service,get}=fixture();
 db.data.set('precedents/p1',{caseId:'p1',citation:'2027 AQ 001',sequence:1,courtId:'supreme',date:'2027-01-01',authorityStatus:'Current',history:[]});
 db.data.set('precedents/p2',{caseId:'p2',citation:'2027 AQ 002',sequence:2,courtId:'appeals',date:'2027-01-03',authorityStatus:'Current',history:[]});
 db.data.set('precedents/p3',{caseId:'p3',citation:'2027 AQ 003',sequence:3,courtId:'supreme',date:'2027-01-05',authorityStatus:'Current',history:[]});
 await assert.rejects(service.treatPrecedent({precedentId:'p1',byId:'p2',treatment:'Overruled',reason:'Lower court cannot overrule.'}));
 await service.treatPrecedent({precedentId:'p1',byId:'p2',treatment:'Distinguished',reason:'Different material facts.'});
 assert.equal(get('precedents','p1').authorityStatus,'Current');
 await service.treatPrecedent({precedentId:'p1',byId:'p3',treatment:'Overruled',reason:'Supreme Court expressly supersedes holding.'});
 assert.equal(get('precedents','p1').authorityStatus,'Overruled');assert.equal(get('precedents','p1').history.length,2);
});
test('oversized record compilation aborts without losing originals or consuming case number',async()=>{
 const {db,c,service,file,get}=fixture();
 for(let i=0;i<301;i++)db.data.set('hearingTranscript/large-'+i,{caseId:c.number,text:'Recorded text',sequence:i});
 await assert.rejects(file(),/compilation limit|300-item/);assert.equal(db.records('appeals').length,0);assert.equal(get('system','config').nextCaseSequence,2);
});

async function readyVerdictAppeal(f,outcome='Modified'){
 const {service,file,publish,get}=f,{caseId:id}=await file();
 await service.generateAppellateBrief({caseId:id});
 await service.generateAppellateBrief({caseId:id});
 await service.submitAppeal({caseId:id,note:'Submitted on the certified fictional record.'});
 await service.recordPanelVotes({caseId:id,votes:[outcome,outcome,outcome]});
 const opinion=await publish(id,'appellate-opinion',{disposition:outcome});
 await service.designatePublication({caseId:id,publication:'Unpublished'});
 return {id,opinion,mandate:async(direction)=>publish(id,'appellate-mandate',{sections:{s1:opinion.documentNumber,s2:'Follow the appellate directions.',s3:direction?verdictDirectiveText(direction,f.c.number):'Enter the directed verdict and undertake appropriate further proceedings.'}})};
}
const guiltyDirection={disposition:'Guilty',details:'Count 1: Guilty under the appellate decision.'};
test('explicit direction in newly issued mandate atomically replaces verdict and opens original case for sentencing',async()=>{
 const f=fixture('Criminal'),{db,c,d,service,get,publish}=f,{id,opinion,mandate}=await readyVerdictAppeal(f);
 const original={...get('caseDocuments',d.id)};
 await assert.rejects(service.configureVerdictDirection({caseId:id,...guiltyDirection,confirm:false}));
 await assert.rejects(async()=>service.configureVerdictDirection({caseId:id,...guiltyDirection,confirm:true},'outsider'));
 await service.configureVerdictDirection({caseId:id,...guiltyDirection,confirm:true});
 assert.equal(get('cases',c.number).status,'Closed');assert.deepEqual(get('caseDocuments',d.id),original);
 await assert.rejects(publish(id,'appellate-mandate',{sections:{s1:opinion.documentNumber,s2:'Instructions',s3:'Different text.'}}),/exact recorded binding verdict direction/);
 const issuedMandate=await mandate(guiltyDirection),a=get('appeals',id),trial=get('cases',c.number),effect=a.verdictImplementation;
 assert.equal(a.stage,'Mandate issued');assert.equal(get('cases',id).status,'Closed');
 assert.equal(trial.status,'Under advisement');assert.equal(trial.awaitingSentencing,true);
 assert.equal(trial.closingDecisionId,null);assert.equal(trial.remandMandateId,issuedMandate.id);
 assert.equal(effect.disposition,'Guilty');assert.equal(activeAppellateVerdict(trial).verdictId,effect.verdictId);
 const entered={...get('caseDocuments',effect.verdictId),id:effect.verdictId},old=get('caseDocuments',d.id);
 assert.equal(entered.state,'Issued');assert.equal(entered.templateId,'criminal-verdict');assert.equal(entered.disposition,'Guilty');
 assert.equal(entered.supersedesId,d.id);assert.equal(entered.appellateMandateId,issuedMandate.id);
 assert.match(entered.sections.s3,/Count 1: Guilty/);
 assert.equal(old.body,original.body);assert.equal(old.disposition,'Not guilty');assert.equal(old.supersededById,entered.id);
 assert.equal(canAmend(entered),false);assert.equal(old.version,original.version+1);
 assert.ok(db.records('documentRevisions').some(r=>r.documentId===entered.id&&r.appellateMandateId===issuedMandate.id));
 assert.ok(db.records('documentRevisions').some(r=>r.documentId===d.id&&r.supersededById===entered.id));
 assert.ok(db.records('notifications').some(n=>n.title.startsWith('Sentencing required:')));
 assert.equal(eligibleClosingInstrument(entered,trial,c.number),false);
 const ordinary={...entered,templateId:'sentencing',documentNumber:'SENTENCE-1',id:'sentence1'};
 assert.equal(eligibleClosingInstrument(ordinary,trial,c.number),false);
 assert.throws(()=>validateAppellateSentencing({...ordinary,sections:{s1:'old verdict'}},trial),/current appellate-directed verdict/);
 assert.doesNotThrow(()=>validateAppellateSentencing({...ordinary,sections:{s1:sentencingVerdictReference(effect)}},trial));
 assert.throws(()=>validateAppellateSentencing(entered,trial),/appellate-directed verdict controls/);
 const sentenced={...trial,awaitingSentencing:false,appellateVerdict:{...effect,sentencingId:'sentence1',sentencingNumber:'SENTENCE-1'}};
 assert.equal(eligibleClosingInstrument(ordinary,sentenced,c.number),true);
 assert.throws(()=>validateAppellateSentencing({...ordinary,sections:{s1:sentencingVerdictReference(effect)}},sentenced),/already been issued/);
 assert.doesNotThrow(()=>validateAppellateSentencing({...ordinary,supersedesId:'sentence1',sections:{s1:sentencingVerdictReference(effect)}},sentenced));
});
test('already issued mandate supports confirmed legacy verdict implementation once without rewriting the mandate',async()=>{
 const f=fixture('Criminal'),{db,c,d,service,get}=f,{id,mandate}=await readyVerdictAppeal(f);
 const previousMandate=await mandate(),originalMandate=get('caseDocuments',previousMandate.id),seq=get('system','config').nextDocumentSequence;
 assert.equal(get('cases',c.number).status,'Under advisement');
 assert.equal(get('caseDocuments',d.id).supersededById,undefined);
 const first=await service.applyIssuedVerdictMandate({caseId:id,...guiltyDirection,confirm:true});
 assert.equal(first.awaitingSentencing,true);assert.equal(first.caseId,c.number);
 const retry=await service.applyIssuedVerdictMandate({caseId:id,...guiltyDirection,confirm:true});
 assert.deepEqual(retry,first);assert.equal(get('system','config').nextDocumentSequence,seq+1);
 assert.deepEqual(get('caseDocuments',previousMandate.id),originalMandate);
 await assert.rejects(service.applyIssuedVerdictMandate({caseId:id,...guiltyDirection,details:'Different outcome.',confirm:true}),/already has an implemented/);
 assert.equal(db.records('caseDocuments').filter(x=>x.appellateMandateId===previousMandate.id).length,1);
});
test('acquittal direction does not enable sentencing and the entered verdict can conclude the case',async()=>{
 const f=fixture('Criminal','Guilty'),{c,service,get}=f,{id,mandate}=await readyVerdictAppeal(f,'Reversed');
 const direction={disposition:'Not guilty',details:'Count 1: Not guilty.'};
 await service.configureVerdictDirection({caseId:id,...direction,confirm:true});
 await mandate(direction);
 const trial=get('cases',c.number),v=trial.appellateVerdict,doc=get('caseDocuments',v.verdictId);
 assert.equal(trial.awaitingSentencing,false);assert.equal(v.sentencingRequired,false);
 assert.equal(eligibleClosingInstrument(doc,trial,c.number),true);
 assert.throws(()=>validateAppellateSentencing({templateId:'sentencing',sections:{s1:sentencingVerdictReference(v)}},trial),/does not authorize sentencing/);
});
test('a verdict direction cannot be applied to affirmation, unrelated judgment, or a superseded or stale case',async()=>{
 for(const [type,outcome] of [['Criminal','Affirmed'],['Civil','Modified']]){
  const f=fixture(type),{id}=await readyVerdictAppeal(f,outcome);
  await assert.rejects(f.service.configureVerdictDirection({caseId:id,...guiltyDirection,confirm:true}));
 }
 const f=fixture('Criminal'),{id,mandate}=await readyVerdictAppeal(f);
 await mandate();
 f.db.data.set('cases/'+f.c.number,{...f.get('cases',f.c.number),remandMandateId:'later-mandate'});
 await assert.rejects(f.service.applyIssuedVerdictMandate({caseId:id,...guiltyDirection,confirm:true}),/no longer open under this mandate/);
 assert.equal(f.get('caseDocuments',f.d.id).supersededById,undefined);
});
test('existing sentences captured in the certified record are superseded; unresolved compliance blocks replacement',async()=>{
 const f=fixture('Criminal','Guilty'),{db,c,service,get}=f;
 const sentence={id:'old-sentence',caseId:c.number,templateId:'sentencing',state:'Issued',version:3,revision:1,author:'Judge Test',authorRole:'judge',title:'Old sentence',type:'Sentencing order',category:'Judicial decision',documentNumber:'DOC-2027-000090',sections:{s1:'Original verdict'},body:'Old sentence',date:'2027-02-01',signature:{name:'Judge Test',date:'2027-02-01',revision:1}};
 db.data.set('caseDocuments/'+sentence.id,sentence);
 db.data.set('complianceItems/old',{caseId:c.number,orderId:sentence.id,status:'Open'});
 const {id,mandate}=await readyVerdictAppeal(f);
 const direction={disposition:'Mixed verdict',details:'Count 1: Guilty; Count 2: Not guilty.'};
 await assert.rejects(service.configureVerdictDirection({caseId:id,...direction,confirm:true}),/outstanding compliance/);
 db.data.set('complianceItems/old',{caseId:c.number,orderId:sentence.id,status:'Satisfied'});
 await service.configureVerdictDirection({caseId:id,...direction,confirm:true});
 await mandate(direction);
 const v=get('cases',c.number).appellateVerdict;
 assert.equal(v.sentencingRequired,true);
 assert.equal(get('caseDocuments',sentence.id).supersededById,v.verdictId);
 assert.equal(get('caseDocuments',sentence.id).body,'Old sentence');
});

test('structured appeal: issue-specific briefs, oral minutes, certified references and current review control issuance',async()=>{
 const {db,c,d,service,get,publish}=fixture();
 const {caseId:id}=await service.fileAppeal({caseId:c.number,decisionId:d.id,side:'partyB',issueList:[{question:'Was the legal rule applied correctly?',standard:'De novo',relief:'Affirm or clarify.'},{question:'Does the invoice support the finding?',standard:'Clear error',relief:'Affirm the finding.'}]});
 const initial=get('appeals',id);
 assert.equal(initial.issueList.length,2);
 assert.equal(initial.standard,'De novo');
 assert.equal(initial.issueList[1].number,2);
 const entries=db.records('appealRecordItems').filter(r=>r.appealId===id);
 const pos=entries.find(r=>r.sourceId===d.id).position;
 await service.generateAppellateBrief({caseId:id,expectedStage:'Opening brief'});
 await assert.rejects(service.generateAppellateBrief({caseId:id,expectedStage:'Opening brief'}),/stage changed/);
 const brief=get('caseDocuments',get('appeals',id).briefs.opening);
 assert.match(brief.sections.s4,/Issue 2/);
 assert.match(brief.sections.s2,/ORIGINAL FINDING/);
 assert.match(brief.sections.s2,/R-\d{3}/);
 await service.generateAppellateBrief({caseId:id,expectedStage:'Response brief'});
 const submission={caseId:id,note:'Record and arguments reviewed.',submissionMode:'Oral argument',questions:[{issueNumber:2,question:'What does the invoice establish?',appellant:'The finding requires independent review.',respondent:'The invoice supports the finding.'}]};
 await assert.rejects(service.submitAppeal({...submission,questions:[{...submission.questions[0],issueNumber:99}]}),/question presented/);
 await assert.rejects(service.submitAppeal({...submission,questions:[{...submission.questions[0],respondent:''}]}));
 await service.submitAppeal(submission);
 const submitted=get('appeals',id);
 assert.equal(submitted.submissionMode,'Oral argument');
 assert.match(get('caseDocuments',submitted.argumentMinutesId).body,/What does the invoice establish/);
 assert.equal(db.records('appealRecordItems').filter(r=>r.appealId===id).length,initial.recordCount);
 const votes={caseId:id,votes:['Affirmed','Affirmed','Affirmed'],expectedPanelVersion:0};
 await service.recordPanelVotes(votes);
 await assert.rejects(service.recordPanelVotes(votes),/Panel votes changed/);
 await assert.rejects(publish(id,'appellate-opinion',{disposition:'Affirmed'}),/Save the current issue-by-issue review/);
 const payload={caseId:id,panelVersion:1,expectedReviewVersion:0,overall:'Affirm the challenged decision; no additional proceedings.',findings:[{number:1,result:'No error',reason:'The challenged legal conclusion is supported.',references:[pos]},{number:2,result:'No error',reason:'The invoice is admitted and supports the finding.',references:[entries.find(r=>r.collection==='evidence').position]}]};
 await assert.rejects(service.recordAppealReview({...payload,findings:payload.findings.slice(0,1)}),/every issue/);
 await assert.rejects(service.recordAppealReview({...payload,findings:[{...payload.findings[0],references:[999]},payload.findings[1]]}),/certified record entries/);
 await assert.rejects(async()=>service.recordAppealReview(payload,'outsider'),/Unauthorized/);
 await service.recordAppealReview(payload);
 assert.ok(reviewCurrent(get('appeals',id)));
 await assert.rejects(service.recordAppealReview(payload),/review changed/);
 await assert.rejects(publish(id,'appellate-opinion',{disposition:'Affirmed',sections:{s4:'Unrelated reasoning',s5:'Affirm'}}),/recorded issue review/);
 await service.recordPanelVotes({...votes,expectedPanelVersion:1,votes:['Affirmed','Affirmed','Modified']});
 assert.equal(reviewCurrent(get('appeals',id)),false);
 await assert.rejects(publish(id,'appellate-opinion',{disposition:'Affirmed',sections:opinionSections(get('appeals',id))}),/Save the current/);
 await service.recordAppealReview({...payload,panelVersion:2,expectedReviewVersion:1});
 const sections=opinionSections(get('appeals',id));
 assert.match(sections.s4,/Issue 2 — No error/);assert.match(sections.s5,/Affirm the challenged decision/);
 await publish(id,'appellate-opinion',{disposition:'Affirmed',sections});
 await assert.rejects(service.recordAppealReview({...payload,panelVersion:2,expectedReviewVersion:2}),/before saving/);
 await service.designatePublication({caseId:id,publication:'Unpublished'});
 const dissenter=get('appeals',id).panel[2];
 await service.issueSeparateOpinion({caseId:id,judge:dissenter,analysis:'I would modify the finding.',result:'Modified',confirm:true});
 await publish(id,'appellate-mandate',{});
 assert.equal(get('appeals',id).stage,'Mandate issued');
 assert.equal(get('cases',c.number).status,'Closed');
 assert.equal(get('caseDocuments',d.id).body,'ORIGINAL FINDING');
});

async function sentencingAppeal(outcome){
 const f=fixture('Criminal','Guilty'),{db,c,d,service}=f;
 const s={...d,id:'sentence-1',templateId:'sentencing',title:'Judgment of sentence',type:'Sentencing order',documentNumber:'DOC-2027-000091',disposition:'',body:'Original sentence',sections:{s1:'Controlling verdict: '+d.documentNumber,s2:'Reasons',s3:'Sentence'}};
 db.data.set('caseDocuments/'+s.id,s);
 const ready=await readyVerdictAppeal({...f,file:()=>service.fileAppeal({caseId:c.number,decisionId:s.id,side:'partyB',issues:'Review sentence.',standard:'De novo',relief:'New sentence.'})},outcome);
 return {...f,s,...ready};
}
test('a new reversed sentencing mandate sets aside only the sentence and enables a new linked sentence',async()=>{
 const {db,c,d,s,id,mandate,get,service}=await sentencingAppeal('Reversed');
 const original=get('caseDocuments',d.id);
 db.data.set('complianceItems/open',{caseId:c.number,orderId:s.id,status:'Open'});
 await assert.rejects(mandate(),/outstanding compliance/);
 db.data.set('complianceItems/open',{caseId:c.number,orderId:s.id,status:'Satisfied'});
 const m=await mandate(),trial=get('cases',c.number),prior=get('caseDocuments',s.id);
 assert.equal(prior.supersededById,m.id);assert.equal(prior.body,s.body);assert.deepEqual(get('caseDocuments',d.id),original);
 assert.equal(trial.awaitingSentencing,true);assert.equal(trial.status,'Under advisement');assert.equal(get('appeals',id).sentenceImplementation.priorSentenceId,s.id);
 const docs=[original,prior],state=trialState(trial,docs);
 assert.equal(state.needsSentence,true);assert.equal(state.sentence,null);
 assert.throws(()=>validateTrialInstrument({templateId:'sentencing',sections:{s1:d.documentNumber}},trial,docs),/resentencing mandate/);
 const newSentence={...s,id:'new-sentence',documentNumber:'DOC-2027-000099',sections:{s1:d.documentNumber+' Mandate '+m.documentNumber}};
 assert.doesNotThrow(()=>validateTrialInstrument(newSentence,trial,docs));
 assert.throws(()=>validateTrialClosure(trial,docs,s.id),/current guilty verdict/);
 assert.doesNotThrow(()=>validateTrialClosure(trial,[...docs,newSentence],newSentence.id));
 assert.throws(()=>validateTrialInstrument({...d,supersedesId:d.id},trial,docs),/Only the sentence/);
 await assert.rejects(async()=>service.applyIssuedSentenceMandate({caseId:id,confirm:true},'outsider'));
});
test('already issued sentencing remand has a guarded one-time implementation and retains the original mandate',async()=>{
 const {db,c,d,s,id,mandate,get,service}=await sentencingAppeal('Remanded');
 const m=await mandate(),priorMandate=get('caseDocuments',m.id);
 assert.equal(get('caseDocuments',s.id).supersededById,undefined);
 await assert.rejects(service.applyIssuedSentenceMandate({caseId:id,confirm:false}));
 db.data.set('cases/'+c.number,{...get('cases',c.number),remandMandateId:'later'});
 await assert.rejects(service.applyIssuedSentenceMandate({caseId:id,confirm:true}),/no longer open/);
 db.data.set('cases/'+c.number,{...get('cases',c.number),remandMandateId:m.id});
 const result=await service.applyIssuedSentenceMandate({caseId:id,confirm:true});
 assert.deepEqual(await service.applyIssuedSentenceMandate({caseId:id,confirm:true}),result);
 assert.equal(get('caseDocuments',s.id).supersededById,m.id);
 assert.equal(get('caseDocuments',d.id).supersededById,undefined);
 assert.deepEqual(get('caseDocuments',m.id),priorMandate);
});

test('reversing a whole-case dismissal reopens the trial without overwriting historical paperwork',async()=>{
 for(const outcome of ['Reversed','Affirmed']){
  const f=fixture('Civil'),{db,c,d,service,get,publish}=f;
  const dismissal={...d,templateId:'case-dismissal',title:'Order of dismissal',disposition:'Dismissed without prejudice',body:'ORIGINAL DISMISSAL',sections:{s1:'Original case',s2:'Procedural defect',s3:'Findings',s4:'The entire '+c.number+' is dismissed without prejudice.',s5:'Review for closure.'}};
  db.data.set('caseDocuments/'+d.id,dismissal);
  const {id,opinion}=await readyVerdictAppeal(f,outcome);
  const m=await publish(id,'appellate-mandate',{sections:{s1:opinion.documentNumber,s2:'Follow the appellate disposition',s3:'Disposition: '+outcome}});
  const trial=get('cases',c.number),prior=get('caseDocuments',d.id);
  assert.equal(prior.body,'ORIGINAL DISMISSAL');
  assert.deepEqual(prior.signature,dismissal.signature);
  if(outcome==='Reversed'){
   assert.equal(prior.supersededById,m.id);assert.equal(trial.status,'Under advisement');assert.equal(trial.awaitingSentencing,false);
   assert.doesNotThrow(()=>validateTrialInstrument({templateId:'civil-verdict'},c,[prior]));
  }else{assert.equal(prior.supersededById,undefined);assert.equal(trial.status,'Closed');assert.throws(()=>validateTrialInstrument({templateId:'civil-verdict'},c,[prior]),/issued dismissal/)}
 }
});

function dismissalFixture(type='Criminal'){
 const f=fixture(type);const {db,c,d}=f;
 const dismissal={...d,templateId:'case-dismissal',title:'Order dismissing case',disposition:'Dismissed with prejudice',body:'ORIGINAL DISMISSAL',sections:{s1:'Original proceedings',s2:'Procedural defect',s3:'Findings',s4:'The case '+c.number+' is dismissed with prejudice.',s5:'Review closure.'}};
 db.data.set('caseDocuments/'+d.id,dismissal);return {...f,dismissal};
}
test('already issued Modified dismissal mandate can safely reopen the case once with confirmation',async()=>{
 const f=dismissalFixture(),{db,c,d,dismissal,service,get,publish}=f,{id,opinion}=await readyVerdictAppeal(f,'Modified');
 const m=await publish(id,'appellate-mandate',{sections:{s1:opinion.documentNumber,s2:'Reopen for new ruling',s3:'Set aside dismissal.'}});
 const original=get('caseDocuments',m.id);
 assert.equal(get('caseDocuments',d.id).supersededById,undefined);
 await assert.rejects(service.applyIssuedDismissalMandate({caseId:id,confirm:false}));
 await assert.rejects(async()=>service.applyIssuedDismissalMandate({caseId:id,confirm:true},'outsider'));
 db.data.set('cases/'+c.number,{...get('cases',c.number),remandMandateId:'later'});
 await assert.rejects(service.applyIssuedDismissalMandate({caseId:id,confirm:true}),/no longer open/);
 db.data.set('cases/'+c.number,{...get('cases',c.number),remandMandateId:m.id});
 const r=await service.applyIssuedDismissalMandate({caseId:id,confirm:true});
 assert.deepEqual(await service.applyIssuedDismissalMandate({caseId:id,confirm:true}),r);
 assert.equal(get('caseDocuments',d.id).supersededById,m.id);
 assert.equal(get('caseDocuments',d.id).body,dismissal.body);
 assert.deepEqual(get('caseDocuments',m.id),original);
 assert.equal(get('appeals',id).dismissalImplementation.priorDismissalId,d.id);
 assert.equal(get('cases',c.number).awaitingSentencing,false);
 assert.doesNotThrow(()=>validateTrialInstrument({templateId:'criminal-verdict',disposition:'Not guilty'},get('cases',c.number),[get('caseDocuments',d.id)]));
 await assert.rejects(service.applyIssuedVerdictMandate({caseId:id,...guiltyDirection,confirm:true}),/already been implemented/);
});
test('future Modified dismissal mandate implements an expressly recorded reopening direction atomically',async()=>{
 const f=dismissalFixture('Civil'),{c,d,service,get,publish}=f,{id,opinion}=await readyVerdictAppeal(f,'Modified');
 await service.configureDismissalReopen({caseId:id,confirm:true});
 assert.equal(get('appeals',id).dismissalReopen,true);
 await assert.rejects(publish(id,'appellate-mandate',{sections:{s1:opinion.documentNumber,s3:'Missing direction'}}),/binding dismissal direction/);
 const m=await publish(id,'appellate-mandate',{sections:{s1:opinion.documentNumber,s3:dismissalReopenText(d.documentNumber,c.number)}});
 assert.equal(get('caseDocuments',d.id).supersededById,m.id);
 assert.equal(get('cases',c.number).status,'Under advisement');
 assert.equal(get('appeals',id).dismissalImplementation.mandateId,m.id);
});
test('penal dismissal can be replaced by a binding verdict, including a legacy Modified mandate',async()=>{
 for(const legacy of [false,true]){
  const f=dismissalFixture(),{c,d,dismissal,service,get,publish}=f,{id,opinion}=await readyVerdictAppeal(f,'Modified');
  if(!legacy)await service.configureVerdictDirection({caseId:id,...guiltyDirection,confirm:true});
  const m=await publish(id,'appellate-mandate',{sections:{s1:opinion.documentNumber,s3:legacy?'Enter the specified guilty verdict.':verdictDirectiveText(guiltyDirection,c.number)}});
  if(legacy)await service.applyIssuedVerdictMandate({caseId:id,...guiltyDirection,confirm:true});
  const trial=get('cases',c.number),effect=get('appeals',id).verdictImplementation,prior=get('caseDocuments',d.id),current=get('caseDocuments',effect.verdictId);
  assert.equal(trial.awaitingSentencing,true);assert.equal(trial.status,'Under advisement');
  assert.equal(current.disposition,'Guilty');assert.equal(prior.supersededById,current.id||effect.verdictId);assert.equal(prior.body,dismissal.body);
  assert.equal(trial.remandMandateId,m.id);
  await assert.rejects(service.applyIssuedDismissalMandate({caseId:id,confirm:true}),/replacement verdict/);
 }
});
test('affirmed dismissal and later or competing trial decisions cannot be overridden by dismissal implementation',async()=>{
 for(const outcome of ['Affirmed','Modified']){
  const f=dismissalFixture(),{db,c,d,service,get,publish}=f,{id,opinion}=await readyVerdictAppeal(f,outcome);
  await publish(id,'appellate-mandate',{sections:{s1:opinion.documentNumber,s3:outcome}});
  if(outcome==='Modified')db.data.set('caseDocuments/new-verdict',{...d,id:'new-verdict',disposition:'Guilty'});
  await assert.rejects(service.applyIssuedDismissalMandate({caseId:id,confirm:true}));
  assert.equal(get('caseDocuments',d.id).supersededById,undefined);
 }
});

async function hierarchyFixture(type='Civil',outcome='Reversed'){
 const f=fixture(type),{db,c,d,service,get,publish}=f;
 // Use a complete original signed trial instrument, suitable for reinstatement.
 const orig={...d,sections:type==='Civil'?{s1:'Case history',s2:'Certified findings',s3:'Judgment for claimant',s4:'No further costs',s5:'Judgment entered'}:{s1:'Count 1',s2:'Certified findings',s3:'Count 1 | Charge | Not guilty',s4:'Release'},body:'ORIGINAL CERTIFIED TRIAL DECISION'};
 db.data.set('caseDocuments/'+d.id,orig);
 const mid=await readyVerdictAppeal(f,'Modified');
 const lowerMandate=await mid.mandate();
 const upper=await readyVerdictAppeal({...f,file:()=>service.fileAppeal({caseId:mid.id,decisionId:mid.opinion.id,side:'partyA',issues:'Was the intermediate decision correct?',relief:'Direct relief to the original court.',standard:'De novo'})},outcome);
 const scope=()=>hierarchyScope(db.records('caseDocuments'),c.number);
 const payload=(effect,disposition='')=>({caseId:upper.id,rootCaseId:c.number,intermediateCaseId:mid.id,effect,details:'The reviewing court directs this specific fictional disposition.',disposition,scope:scope(),confirm:true});
 const issue=async()=>publish(upper.id,'appellate-mandate',{sections:{s1:upper.opinion.documentNumber,s2:'Transmit binding direction.',s3:hierarchyText(get('appeals',upper.id).hierarchyDirective)}});
 return {...f,orig,mid,upper,lowerMandate,payload,issue,scope};
}
test('new Supreme Court mandate cascades through the intermediate appeal to order a new trial',async()=>{
 const f=await hierarchyFixture(),{db,c,d,mid,upper,lowerMandate,service,get,payload,issue,publish}=f;
 await assert.rejects(publish(upper.id,'appellate-mandate',{sections:{s1:upper.opinion.documentNumber,s3:'No structured direction.'}}),/hierarchy direction/);
 const p=payload('Reopen for new trial');
 await assert.rejects(service.configureHierarchyDirection({...p,scope:[]}),/current trial decisions changed/);
 await assert.rejects(async()=>service.configureHierarchyDirection(p,'stranger'));
 await service.configureHierarchyDirection(p);
 const m=await issue(),root=get('cases',c.number),effect=get('appeals',upper.id).hierarchyImplementation;
 assert.equal(root.status,'Hearing scheduled');assert.equal(root.remandMandateId,m.id);assert.equal(root.hierarchyEffect.docketId,effect.docketId);
 assert.equal(get('dockets',effect.docketId).kind,'Trial');assert.equal(get('caseDocuments',d.id).supersededById,m.id);
 assert.equal(get('caseDocuments',mid.opinion.id).supersededById,m.id);assert.equal(get('caseDocuments',lowerMandate.id).supersededById,m.id);
 assert.equal(get('cases',mid.id).status,'Closed');assert.equal(get('caseDocuments',effect.transmissionId).appellateMandateId,m.id);
 assert.equal(get('caseDocuments',d.id).body,f.orig.body);assert.equal(get('appeals',mid.id).hierarchyResolution.caseId,upper.id);
});
test('already issued higher mandate repairs closed originating case once, preserving signed original and mandate',async()=>{
 const f=await hierarchyFixture(),{db,c,d,mid,upper,service,get,payload}=f,p=payload('Reinstate original decision');
 // Reproduce persisted v1 higher-court mandate, where only the intermediate case reopened.
 const m={id:'legacy-upper-mandate',caseId:upper.id,templateId:'appellate-mandate',documentNumber:'DOC-LEGACY',state:'Issued',version:3,revision:1,signature:{name:'Chief Justice',date:'2027-02-01',revision:1},sections:{s1:upper.opinion.documentNumber,s3:'Reinstate original decision.'},body:'Original signed mandate'};
 db.data.set('caseDocuments/'+m.id,m);
 db.data.set('appeals/'+upper.id,{...get('appeals',upper.id),stage:'Mandate issued',mandateId:m.id,mandateNumber:m.documentNumber});
 db.data.set('cases/'+mid.id,{...get('cases',mid.id),status:'Under advisement',remandFromId:upper.id,remandMandateId:m.id});
 db.data.set('cases/'+c.number,{...get('cases',c.number),status:'Closed'});
 const r=await service.applyIssuedHierarchyMandate(p);
 assert.deepEqual(await service.applyIssuedHierarchyMandate(p),r);
 assert.equal(get('caseDocuments',d.id).body,f.orig.body);assert.equal(get('caseDocuments',r.decisionId).restoredFromId,d.id);
 assert.match(get('caseDocuments',r.decisionId).body,/DOC-LEGACY/);assert.deepEqual(get('caseDocuments',m.id),m);
 assert.equal(get('cases',c.number).status,'Under advisement');
});
test('Supreme Court binding guilty verdict immediately opens the original trial case for sentencing',async()=>{
 const f=await hierarchyFixture('Criminal'),{c,d,service,get,payload,issue,upper}=f;
 await service.configureHierarchyDirection(payload('Enter directed verdict','Guilty'));const m=await issue();
 const root=get('cases',c.number),effect=get('appeals',upper.id).hierarchyImplementation,verdict=get('caseDocuments',effect.decisionId);
 assert.equal(root.awaitingSentencing,true);assert.equal(root.appellateVerdict.verdictId,effect.decisionId);assert.equal(verdict.disposition,'Guilty');assert.equal(root.remandMandateId,m.id);
 assert.equal(get('caseDocuments',d.id).supersededById,effect.decisionId);
 assert.equal(trialState(root,[{...verdict,id:effect.decisionId}]).needsSentence,true);
});
test('intermediate appellate reconsideration preserves old review cycle, then transmits new binding decision',async()=>{
 const f=await hierarchyFixture(),{db,c,d,mid,upper,service,get,payload,issue,publish,scope}=f;
 await service.configureHierarchyDirection(payload('Return to Court of Appeals'));const m=await issue();
 let lower=get('appeals',mid.id);assert.equal(lower.stage,'Submitted');assert.equal(lower.reviewCycle,1);assert.equal(lower.priorReviewCycles[0].opinionId,mid.opinion.id);
 assert.equal(get('cases',c.number).hierarchyPending.mandateId,m.id);assert.equal(get('caseDocuments',d.id).supersededById,undefined);
 await service.recordPanelVotes({caseId:mid.id,votes:['Modified','Modified','Modified']});
 const newOpinion=await publish(mid.id,'appellate-opinion',{id:'second-intermediate-opinion',disposition:'Modified',documentNumber:'DOC-CYCLE-OPINION'});
 await service.designatePublication({caseId:mid.id,publication:'Published',holding:'New fictional holding'});
 const p={...payload('Enter directed civil determination','For respondent'),caseId:mid.id,scope:scope()};
 await service.configureHierarchyDirection(p);
 await publish(mid.id,'appellate-mandate',{id:'second-intermediate-mandate',documentNumber:'DOC-CYCLE-MANDATE',sections:{s1:newOpinion.documentNumber,s3:hierarchyText(get('appeals',mid.id).hierarchyDirective)}});
 const root=get('cases',c.number),r=get('appeals',mid.id).hierarchyImplementation;
 assert.equal(root.hierarchyPending,null);assert.equal(root.remandMandateId,'second-intermediate-mandate');
 assert.equal(get('caseDocuments',r.decisionId).disposition,'For respondent');assert.equal(get('cases',mid.id).status,'Closed');
 assert.ok(db.records('precedents').some(p=>p.opinionId===newOpinion.id));
});
test('hierarchy directions refuse stale current scope and unresolved obligations at issuance',async()=>{
 const f=await hierarchyFixture(),{db,c,d,service,payload,issue,get,upper}=f;
 const p=payload('Reopen for new determination');await service.configureHierarchyDirection(p);
 db.data.set('complianceItems/obligation',{caseId:c.number,orderId:d.id,status:'Open'});
 await assert.rejects(issue(),/outstanding compliance/);
 db.data.delete('complianceItems/obligation');
 db.data.set('caseDocuments/'+d.id,{...get('caseDocuments',d.id),version:4});
 await assert.rejects(issue(),/current trial decisions changed/);
 assert.equal(get('appeals',upper.id).stage,'Opinion issued');assert.equal(get('caseDocuments',d.id).supersededById,undefined);
});


function capitalFixture(state='Signed'){
 const f=fixture('Criminal','Guilty'),{c,db,get}=f;
 const d={...f.d,id:'capital-order',templateId:'sentencing',title:'Judgment of sentence — death penalty',documentNumber:'DOC-2027-000002',version:state==='Issued'?3:2,state,body:'Fictional capital sentence.',sections:{s1:f.d.documentNumber,s3:'Count 1: fictional charge\nSentence type: Death penalty',s5:'Controlling custodial disposition: Death penalty.'},filedDate:state==='Issued'?'2027-02-01':null};
 db.data.set('caseDocuments/'+d.id,d);db.data.set('system/config',{...get('system','config'),nextDocumentSequence:3});return {...f,capital:d};
}
test('capital issuance registers a separate urgent appellate case and freezes the exact prospective issued version',async()=>{
 const {db,c,capital,service,get}=capitalFixture();
 const issued={...capital,state:'Issued',version:3,filedDate:'2027-02-01'};
 const result=await db.runTransaction(async tx=>{
  const cfg=get('system','config'),p=await service.prepareCapitalAppeal(tx,issued,c,cfg,{prospective:true});
  tx.update(db.doc('caseDocuments/'+capital.id),issued);
  return service.applyRegistration(tx,p,cfg,'owner');
 });
 assert.equal(result.created,true);const a=get('appeals',result.caseId);
 assert.equal(a.mandatoryCapitalReview,true);assert.equal(a.registrationMode,'Automatic at issuance');assert.equal(a.sourceDecisionId,capital.id);assert.equal(a.sourceDecisionVersion,3);assert.equal(a.stage,'Opening brief');assert.equal(a.appellant,c.partyB);assert.equal(a.issueList.length,3);
 assert.equal(get('cases',result.caseId).priority,'Urgent');
 const frozen=db.records('appealRecordItems').find(x=>x.appealId===result.caseId&&x.sourceId===capital.id);
 assert.equal(frozen.state,'Issued');assert.equal(frozen.version,3);assert.equal(frozen.body,issued.body);
 assert.equal(get('caseDocuments',a.noticeId).title,'Notice of mandatory capital appeal');
 assert.deepEqual(await service.recoverCapitalAppeal({caseId:c.number,decisionId:capital.id}),{caseId:result.caseId,created:false});
 assert.equal(db.records('appeals').length,1);
});
test('missing capital review can be recovered for a previously closed trial without changing the signed sentence or closure',async()=>{
 const {db,c,capital,service,get}=capitalFixture('Issued'),before=structuredClone(capital);
 await assert.rejects(async()=>service.recoverCapitalAppeal({caseId:c.number,decisionId:capital.id},'outsider'));
 const result=await service.recoverCapitalAppeal({caseId:c.number,decisionId:capital.id});
 assert.equal(get('appeals',result.caseId).registrationMode,'Recovered issued sentence');
 assert.equal(get('cases',c.number).status,'Closed');assert.deepEqual(get('caseDocuments',capital.id),before);
 assert.deepEqual(await service.recoverCapitalAppeal({caseId:c.number,decisionId:capital.id}),{caseId:result.caseId,created:false});
 assert.equal(db.records('appeals').length,1);
 await assert.rejects(service.recoverCapitalAppeal({caseId:c.number,decisionId:'judgment-1'}),/capital sentence/);
});
test('capital issuance cannot partially commit when an active appeal or oversized record prevents certification',async()=>{
 const {db,c,capital,service,get,file}=capitalFixture();
 await file();
 const prospective={...capital,state:'Issued',version:3,filedDate:'2027-02-01'};
 await assert.rejects(db.runTransaction(async tx=>{const cfg=get('system','config'),p=await service.prepareCapitalAppeal(tx,prospective,c,cfg,{prospective:true});tx.update(db.doc('caseDocuments/'+capital.id),prospective);return service.applyRegistration(tx,p,cfg,'owner')}),/pending appeal/);
 assert.equal(get('caseDocuments',capital.id).state,'Signed');assert.equal(db.records('appeals').length,1);
 const other=capitalFixture();
 for(let i=0;i<301;i++)other.db.data.set('hearingTranscript/many-'+i,{caseId:other.c.number,text:'Test',sequence:i});
 await assert.rejects(other.db.runTransaction(tx=>other.service.prepareCapitalAppeal(tx,prospective,other.c,other.get('system','config'),{prospective:true})),/300-item/);
 assert.equal(other.get('caseDocuments',capital.id).state,'Signed');assert.equal(other.db.records('appeals').length,0);
});
