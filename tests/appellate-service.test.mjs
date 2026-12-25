import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryDB} from './memory-firestore.mjs';
import {createAppellateService,appealable,majority,panelFor,recordItem} from '../functions/src/appellateService.js';
import {makeCase} from '../functions/src/domain.js';
import {revisionSnapshot,authorFor,canAmend} from '../functions/src/paperwork.js';
function fixture(){
 const db=new MemoryDB(),uid='owner',ownerRef=db.doc('system/owner'),configRef=db.doc('system/config');
 const cfg={judgeName:'Judge Test',simulationDate:'2027-02-01',nextCaseSequence:2,nextDocumentSequence:2,nextPrecedentSequence:1,automationEnabled:true};
 const c={...makeCase({type:'Civil',courtId:'district',title:'Holt v. Lane',summary:'A fictional contract dispute',partyA:'Holt',partyB:'Lane',priority:'Standard'},cfg.simulationDate,1),status:'Closed'};
 const d={id:'judgment-1',caseId:c.number,templateId:'judgment',title:'Final judgment',type:'Final judgment',category:'Judicial decision',documentNumber:'DOC-2027-000001',version:3,revision:1,state:'Issued',author:cfg.judgeName,body:'ORIGINAL FINDING',signature:{name:cfg.judgeName,date:cfg.simulationDate,revision:1},sealed:false,date:cfg.simulationDate};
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
  const c=get('cases',id),a=get('appeals',id),d={id:id+'-'+templateId,caseId:id,templateId,documentNumber:'DOC-'+templateId+'-'+id,author:c.assignedJudgeName,signature:{name:c.assignedJudgeName},state:'Issued',version:3,revision:1,title:templateId,body:'Written operative instructions',sections:{s1:a.opinionNumber||'Opinion'},...doc};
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
