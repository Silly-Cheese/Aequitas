import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryDB} from './memory-firestore.mjs';
import {createAdministrationService,eligibleClosingInstrument,complianceTransition,trackable} from '../functions/src/administrationService.js';
import {recordItem} from '../functions/src/appellateService.js';
const day='2027-02-01',caseId='CV-2027-00001',orderId='judgment-001';
function fixture(){
 const db=new MemoryDB(),uid='owner',ownerRef=db.doc('system/owner'),configRef=db.doc('system/config'),c={number:caseId,partyA:'Holt',partyB:'Lane',courtId:'district',status:'Closed'};
 const order={caseId,templateId:'judgment',documentNumber:'DOC-2027-000001',state:'Issued',version:3,body:'Judgment of the fictional court',title:'Final judgment'};
 db.data.set(ownerRef.path,{uid});db.data.set(configRef.path,{simulationDate:day,judgeName:'Judge Demo'});db.data.set('cases/'+caseId,c);db.data.set('caseDocuments/'+orderId,order);db.data.set('cases/other-case',{number:'other-case',partyA:'Other',partyB:'Other'});
 const service=createAdministrationService({db,ownerRef,configRef,now:()=>0,input:f=>f(),required:s=>{if(!s.exists)throw Error('Not found');return s.data()},assertOwner:(s,u)=>assert.equal(s.data().uid,u),identifier:v=>{if(typeof v!=='string'||!v)throw Error('Invalid ID');return v},signed:fn=>(data,u=uid)=>{if(u!==uid)throw Error('Unauthorized');return fn(data,u)},audit:(tx,u,date,action,detail,caseId=null)=>tx.create(db.collection('auditLogs').doc(),{u,date,action,detail,caseId}),notice:(tx,date,title,body,caseId=null)=>tx.create(db.collection('notifications').doc(),{date,title,body,caseId})});
 const get=(n,id)=>db.data.get(n+'/'+id),create=()=>service.createComplianceItem({requestId:'compliance-request-001',caseId,orderId,title:'Submit proof of performance',terms:'Submit a fictional report describing performance.',responsible:'partyB',dueDate:'2027-02-10'});
 return {db,c,order,service,get,create};
}
test('private chambers tasks are linked, idempotent, version-checked and owner-only',async()=>{
 const {db,service,get}=fixture();const payload={requestId:'chambers-task-request-001',caseId,documentId:orderId,title:'Review judgment',detail:'Private work note.',priority:'Priority',dueDate:'2027-02-02'};
 const r=await service.createChambersTask(payload);assert.deepEqual(await service.createChambersTask(payload),r);assert.equal(db.records('chambersTasks').length,1);
 assert.equal(db.records('caseDocuments').length,1,'private tasks do not enter the filed record');
 await assert.rejects(service.createChambersTask({...payload,requestId:'different-request-001',caseId:'other-case'}));
 await assert.rejects(async()=>service.resolveChambersTask({taskId:r.taskId,status:'Completed',version:1,reason:'Done'},'other'));
 await service.resolveChambersTask({taskId:r.taskId,status:'Completed',version:1,reason:'Reviewed final judgment.'});
 assert.equal(get('chambersTasks',r.taskId).status,'Completed');
 await assert.rejects(service.resolveChambersTask({taskId:r.taskId,status:'Cancelled',version:1,reason:'Stale'}));
});
test('compliance continues after case closure, preserves reviews and prevents unsupported stays and waivers',async()=>{
 const {db,service,get,create}=fixture();const {itemId:id}=await create();assert.deepEqual(await create(),{itemId:id});
 assert.equal(get('complianceItems',id).responsible,'Lane');assert.equal(get('complianceItems',id).status,'Open');assert.equal(get('cases',caseId).status,'Closed');
 await assert.rejects(service.reviewComplianceItem({itemId:id,version:1,action:'Stayed',reason:'No operative order.'}));
 await assert.rejects(service.reviewComplianceItem({itemId:id,version:1,action:'Waived',reason:'No operative order.'}));
 await service.reviewComplianceItem({itemId:id,version:1,action:'Report received',reason:'Received a fictional report.'});assert.equal(get('complianceItems',id).status,'Open');
 await service.reviewComplianceItem({itemId:id,version:2,action:'Noncompliant',reason:'Report does not show performance.'});
 db.data.set('caseDocuments/stay-denied',{caseId,templateId:'postjudgment-stay',state:'Issued',disposition:'Stay denied',documentNumber:'DOC-2027-000002',body:'DOC-2027-000001'});
 await assert.rejects(service.reviewComplianceItem({itemId:id,version:3,action:'Stayed',authorityId:'stay-denied',reason:'Order denied.'}));
 db.data.set('caseDocuments/stay',{caseId,templateId:'postjudgment-stay',state:'Issued',disposition:'Stay granted',documentNumber:'DOC-2027-000003',body:'Stay DOC-2027-000001'});
 await service.reviewComplianceItem({itemId:id,version:3,action:'Stayed',authorityId:'stay',reason:'Stay ordered.'});
 assert.equal(get('complianceItems',id).status,'Stayed');
 await assert.rejects(service.reviewComplianceItem({itemId:id,version:4,action:'Satisfied',reason:'Cannot terminate while stayed.'}));
 db.data.set('caseDocuments/lift',{caseId,templateId:'postjudgment-stay',state:'Issued',disposition:'Stay lifted',documentNumber:'DOC-2027-000004',body:'Lift stay of DOC-2027-000001'});
 await service.reviewComplianceItem({itemId:id,version:4,action:'Resumed',authorityId:'lift',reason:'Stay lifted.',dueDate:'2027-02-15'});
 await service.reviewComplianceItem({itemId:id,version:5,action:'Satisfied',reason:'Performance recorded.'});
 assert.equal(get('complianceItems',id).status,'Satisfied');assert.equal(get('complianceItems',id).dueDate,'2027-02-15');assert.equal(db.records('complianceReviews').length,6);
 assert.equal(get('caseDocuments',orderId).body,'Judgment of the fictional court');
 await assert.rejects(service.reviewComplianceItem({itemId:id,version:6,action:'Noncompliant',reason:'Terminal obligation.'}));
});
test('reject cross-case and unsigned compliance sources; pure closure and compliance rules distinguish dispositions',async()=>{
 const {db,service,c,order}=fixture();
 assert.equal(trackable(order,caseId),true);assert.equal(eligibleClosingInstrument(order,c,caseId),true);
 assert.equal(eligibleClosingInstrument({...order,templateId:'criminal-verdict',disposition:'Guilty'},c,caseId),false);
 assert.equal(eligibleClosingInstrument({...order,templateId:'criminal-verdict',disposition:'Not guilty'},c,caseId),true);
 assert.equal(eligibleClosingInstrument({...order,state:'Signed'},c,caseId),false);
 assert.equal(eligibleClosingInstrument({...order,supersededById:'next'},c,caseId),false);
 assert.equal(eligibleClosingInstrument({...order,templateId:'remand-order',disposition:'Further proceedings scheduled'},{...c,remandFromId:'appeal'},caseId),false);
 assert.equal(complianceTransition('Satisfied','Report received'),null);
 db.data.set('caseDocuments/draft',{...order,state:'Draft'});
 await assert.rejects(service.createComplianceItem({requestId:'compliance-request-002',caseId,orderId:'draft',title:'Unsigned',terms:'Invalid',responsible:'partyA',dueDate:day}));
 await assert.rejects(service.createComplianceItem({requestId:'compliance-request-003',caseId:'other-case',orderId,title:'Cross case',terms:'Invalid',responsible:'partyA',dueDate:day}));
});
test('legacy informal chambers note is excluded from certified appellate record',()=>assert.equal(recordItem('caseDocuments',{id:'legacy',data:()=>({type:'Chambers note',body:'Private note'})}),null));
