import test from 'node:test';
import assert from 'node:assert/strict';
import {createLitigationService} from '../functions/src/litigationService.js';
import {revisionSnapshot} from '../functions/src/paperwork.js';
// In-memory Firestore transaction adapter for behavior tests, not a Firebase rules emulator.
// It deliberately rejects reads after the first write, duplicate creates and missing updates.
class MemoryDB{
 constructor(){this.data=new Map();this.seq=0;}
 doc(path){return {path,id:path.split('/').at(-1)}}
 collection(name){
  const select=(filters=[],sort=null,max=null)=>({name,filters,sort,max,where:(f,op,v)=>select([...filters,[f,op,v]],sort,max),orderBy:f=>select(filters,f,max),limit:n=>select(filters,sort,n),doc:(id)=>this.doc(name+'/'+(id||'auto-'+(++this.seq)))});
  return select();
 }
 snapshot(ref,map){return {ref,id:ref.id,exists:map.has(ref.path),data:()=>structuredClone(map.get(ref.path))}}
 async runTransaction(fn){
  const map=new Map([...this.data].map(([k,v])=>[k,structuredClone(v)]));let wrote=false;
  const tx={get:async target=>{
   assert.equal(wrote,false,'Firestore does not allow transaction reads after writes');
   if(target.path)return this.snapshot(target,map);
   let docs=[...map.keys()].filter(k=>k.startsWith(target.name+'/')&&k.split('/').length===2).map(k=>this.snapshot(this.doc(k),map)).filter(d=>target.filters.every(([f,op,v])=>op==='=='?d.data()[f]===v:op==='<='?d.data()[f]<=v:false));
   docs.sort((a,b)=>target.sort?String(a.data()[target.sort]).localeCompare(String(b.data()[target.sort]))||a.id.localeCompare(b.id):a.id.localeCompare(b.id));if(target.max!==null)docs=docs.slice(0,target.max);return {docs,empty:docs.length===0,size:docs.length};
  },create:(r,v)=>{wrote=true;assert.equal(map.has(r.path),false,'Duplicate document '+r.path);map.set(r.path,structuredClone(v))},update:(r,v)=>{wrote=true;assert.ok(map.has(r.path),'Missing document '+r.path);map.set(r.path,{...map.get(r.path),...structuredClone(v)})}};
  const result=await fn(tx);this.data=map;return result;
 }
 records(name){return [...this.data].filter(([p])=>p.startsWith(name+'/')).map(([p,v])=>({...v,id:p.split('/').at(-1)}))}
}
function fixture(){
 const db=new MemoryDB(),uid='owner',ownerRef=db.doc('system/owner'),configRef=db.doc('system/config');
 db.data.set(ownerRef.path,{uid});db.data.set(configRef.path,{judgeName:'Fictional Judge',simulationDate:'2027-01-04',nextCaseSequence:1,nextDocumentSequence:1,automationEnabled:true,autoIntake:false,intakeInterval:3});
 const service=createLitigationService({db,ownerRef,configRef,now:()=>0,input:f=>f(),required:s=>{if(!s.exists)throw Error('Not found');return s.data()},assertOwner:(s,u)=>assert.equal(s.data().uid,u),identifier:v=>{if(typeof v!=='string'||!v)throw Error('Invalid ID');return v},signed:fn=>(data,u=uid)=>{if(u!==uid)throw Error('Unauthorized');return fn(data,u)},audit:(tx,u,day,action,detail,caseId=null)=>tx.create(db.collection('auditLogs').doc(),{u,day,action,detail,caseId}),notice:(tx,day,title,body,caseId=null)=>tx.create(db.collection('notifications').doc(),{day,title,body,caseId}),saveRevision:(tx,d,action,day,actor)=>tx.create(db.doc('documentRevisions/'+d.id+'-v'+d.version),revisionSnapshot(d,action,day,actor))});
 const advance=day=>db.data.set(configRef.path,{...db.data.get(configRef.path),simulationDate:day});
 const config=()=>db.data.get(configRef.path);
 return {db,service,uid,advance,config};
}
test('service generates a complete case, preserves idempotence and processes litigation on simulated clock',async()=>{
 const {db,service,uid,advance,config}=fixture();
 const data={count:1,type:'Criminal',requestId:'idempotent-case-001'};
 const r=await service.generateSimulatedCases(data),id=r.caseIds[0];
 assert.deepEqual(await service.generateSimulatedCases(data),r);
 assert.equal(db.records('cases').length,1);assert.equal(db.records('caseDocuments').length,1);assert.equal(db.records('evidence').length,3);assert.equal(db.records('witnesses').length,2);assert.equal(config().nextDocumentSequence,2);
 await db.runTransaction(tx=>service.seedArrival(tx,'2027-01-04'));
 advance('2027-01-15');const done=await service.process(uid);
 assert.equal(done.processed,5);assert.ok(done.skipped>=1);
 const docs=db.records('caseDocuments'),motion=docs.find(d=>d.category==='Motion');
 assert.ok(motion);assert.equal(motion.motionStatus,'Pending');
 assert.equal(docs.filter(d=>d.relatedDocumentId===motion.id).length,2);
 assert.equal(db.records('caseOffers').length,1);
 assert.equal(db.records('caseDeadlines').filter(d=>d.status==='Completed').length,3);
 assert.equal(db.records('documentRevisions').length,docs.length);
 assert.equal(db.records('cases')[0].status,'Pretrial');
 const after=await service.process(uid);assert.equal(after.processed,0);
 const proposal=db.records('caseOffers')[0];
 await service.resolveCaseOffer({id:proposal.id,status:'Revision requested',reason:'Clarify proposed terms.'});
 advance('2027-01-17');await service.process(uid);
 assert.ok(db.records('caseOffers').some(o=>o.revision===2&&o.previousOfferId===proposal.id&&o.terms.includes('Clarify proposed terms.')));
 assert.ok(db.records('caseDocuments').some(d=>d.caseId===id));
});
test('service pauses processing, handles manual deadlines, and preserves recurring arrivals',async()=>{
 const {db,service,uid,advance}=fixture();
 await db.runTransaction(tx=>service.seedArrival(tx,'2027-01-04'));
 await service.configureSimulation({automationEnabled:false,autoIntake:true,intakeInterval:3});
 advance('2027-01-07');assert.equal((await service.process(uid)).paused,true);assert.equal(db.records('cases').length,0);
 await service.configureSimulation({automationEnabled:true,autoIntake:true,intakeInterval:3});
 await service.process(uid);assert.equal(db.records('cases').length,1);
 const c=db.records('cases')[0];
 await service.createCaseDeadline({caseId:c.id,title:'Provide inventory',dueDate:'2027-01-07',party:'partyA'});
 advance('2027-01-08');await service.process(uid);
 const d=db.records('caseDeadlines').find(x=>x.title==='Provide inventory');assert.equal(d.status,'Overdue');
 await service.resolveCaseDeadline({id:d.id,status:'Waived',reason:'No longer necessary.'});
 assert.equal(db.data.get('caseDeadlines/'+d.id).status,'Waived');
});
test('full jury courtroom lifecycle records evidence, objections, testimony, jury return and filed minutes',async()=>{
 const {db,service,advance}=fixture();const result=await service.generateSimulatedCases({count:1,type:'Criminal',requestId:'trial-fixture-0001'}),caseId=result.caseIds[0];
 const docket=db.records('dockets')[0];db.data.set('dockets/'+docket.id,{...docket,kind:'Trial',title:'Fictional trial'});
 await assert.rejects(service.startHearing({id:docket.id,mode:'Jury'}));
 advance(docket.date);const {hearingId:id}=await service.startHearing({id:docket.id,mode:'Jury'});const read=()=>db.data.get('hearings/'+id);
 const act=(action,data={})=>service.hearingAction({id,version:read().version,action,...data});
 await assert.rejects(act('advance'));await act('seat-jury');
 const former=read().jurors[0];await act('replace-juror',{jurorId:former.id,text:'Excused for simulated scheduling conflict.'});assert.notEqual(read().jurors[0].name,former.name);
 await act('advance');assert.equal(read().phase,'Evidence');
 const ex=db.records('evidence');
 await act('offer-evidence',{evidenceId:ex[0].id});assert.ok(read().pendingObjection);
 await assert.rejects(act('advance'));await act('rule-evidence',{result:'Admitted',text:'Foundation sufficient for limited fictional issue.'});assert.equal(db.data.get('evidence/'+ex[0].id).status,'Admitted');
 await act('offer-evidence',{evidenceId:ex[1].id});await act('rule-evidence',{result:'Excluded',text:'Insufficient foundation.'});
 await act('advance');const w=db.records('witnesses')[0];
 await act('call-witness',{witnessId:w.id});await act('raise-objection',{side:'partyB',ground:'Foundation'});await assert.rejects(act('question',{examiner:'Judge',text:'Describe your listed statement.'}));await act('rule-objection',{result:'Overruled',text:'Question is foundation inquiry.'});
 await act('question',{examiner:'Direct',text:'Describe your listed statement.'});await act('question',{examiner:'Cross',text:'What limits your personal knowledge?'});await act('release-witness');
 await act('advance');await act('advance');assert.equal(read().phase,'Deliberation');await assert.rejects(act('conclude',{text:'Not yet.'}));
 await act('jury-return');assert.equal(read().juryResult.admittedCount,1);
 await act('conclude',{text:'Take the case under advisement.',nextStatus:'Under advisement'});assert.equal(read().state,'Concluded');
 assert.equal(db.data.get('dockets/'+docket.id).status,'Completed');assert.equal(db.data.get('cases/'+caseId).status,'Under advisement');
 const transcript=db.records('hearingTranscript').sort((a,b)=>a.sequence-b.sequence);assert.deepEqual(transcript.map(t=>t.sequence),Array.from({length:transcript.length},(_,i)=>i+1));
 assert.ok(db.records('caseDocuments').some(d=>d.templateId==='trial-minutes'));assert.ok(db.records('caseDocuments').some(d=>d.templateId==='jury-return'));
 assert.equal(db.records('caseDocuments').filter(d=>d.state==='Issued').length,0);
 await assert.rejects(act('statement',{text:'Closed transcript.'}));
});
test('post-ruling event files responsive report and closed case events are skipped',async()=>{
 const {db,service,uid,advance}=fixture();const {caseIds:[id]}=await service.generateSimulatedCases({count:1,type:'Civil',requestId:'civil-fixture-0001'});
 const d={id:'ruling-0001',caseId:id,category:'Judicial ruling',templateId:'motion-ruling',title:'Order on motion',documentNumber:'DOC-2027-99999',disposition:'Denied',state:'Issued'};
 db.data.set('caseDocuments/'+d.id,d);await db.runTransaction(tx=>service.afterDecision(tx,d,'2027-01-04'));
 advance('2027-01-05');await service.process(uid);
 assert.ok(db.records('caseDocuments').some(d=>d.templateId==='status-report'&&d.body.includes('Denied')));
 db.data.set('cases/'+id,{...db.data.get('cases/'+id),status:'Closed'});advance('2027-01-15');await service.process(uid);
 assert.ok(db.records('simulationEvents').some(e=>e.caseId===id&&e.status==='Skipped'));
 assert.ok(db.records('caseDeadlines').every(d=>d.status==='Cancelled'));
});
