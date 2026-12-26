import {HttpsError} from 'firebase-functions/v2/https';
import {bounded,dateOnly} from './domain.js';
import {activeAppellateVerdict} from './verdictMandate.js';

export const closingTypes=['judgment','case-dismissal','sentencing','civil-verdict','family-determination','probate-determination','case-closure-order','remand-order'];
export function eligibleClosingInstrument(d,c,id){
 if(!d||d.caseId!==id||d.state!=='Issued'||d.supersededById||!Number.isInteger(d.version))return false;
 const directed=activeAppellateVerdict(c);
 if(directed){
  if(directed.sentencingRequired)return !!directed.sentencingId&&d.templateId==='sentencing'&&d.documentNumber===directed.sentencingNumber;
  return d.templateId==='criminal-verdict'&&d.disposition==='Not guilty'&&d.documentNumber===directed.verdictNumber;
 }
 if(c.remandFromId){
  if(d.templateId==='criminal-verdict')return d.disposition==='Not guilty';
  if(!['judgment','case-dismissal','sentencing','case-closure-order','remand-order','civil-verdict','family-determination','probate-determination'].includes(d.templateId))return false;
  return d.templateId!=='remand-order'||d.disposition==='Proceedings concluded';
 }
 return closingTypes.filter(t=>t!=='remand-order').includes(d.templateId)||d.templateId==='criminal-verdict'&&d.disposition==='Not guilty';
}
export const TRACKABLE=['judgment','family-determination','probate-determination','sentencing','probation','injunction','general-order','scheduling-order','motion-ruling','postjudgment-enforcement','postjudgment-correction','remand-order'];
export const trackable=(d,caseId)=>d?.caseId===caseId&&d.state==='Issued'&&!d.supersededById&&TRACKABLE.includes(d.templateId)&&Number.isInteger(d.version);
export const terminal=s=>['Satisfied','Waived'].includes(s);
export function complianceTransition(state,action){
 if(terminal(state))return null;
 if(action==='Report received')return state;
 if(action==='Stayed'&&['Open','Noncompliant'].includes(state))return 'Stayed';
 if(action==='Resumed'&&state==='Stayed')return 'Open';
 if(action==='Satisfied'&&['Open','Noncompliant'].includes(state))return 'Satisfied';
 if(action==='Noncompliant'&&['Open','Noncompliant'].includes(state))return 'Noncompliant';
 if(action==='Waived')return 'Waived';
 return null;
}
const fail=m=>{throw new HttpsError('failed-precondition',m)};
const invalid=m=>{throw new HttpsError('invalid-argument',m)};
export function createAdministrationService({db,ownerRef,configRef,now,audit,notice,input,required,assertOwner,identifier,signed}){
 const ref=(n,id)=>db.doc(n+'/'+id);
 const read=async(tx,n,id)=>required(await tx.get(ref(n,id)));
 const ctx=async(tx,uid)=>{const [o,c]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);assertOwner(o,uid);return required(c)};
 const requestId=v=>{const id=identifier(v);if(id.length<16||id.length>80)invalid('Use a valid request identifier.');return id;};
 const reason=(text,label='Findings and reason')=>input(()=>bounded(text,label,6000));
 const version=(d,v)=>{if(d.version!==v)throw new HttpsError('aborted','This record changed. Reload the current version.');};
 const date=(d,day)=>{const v=input(()=>dateOnly(d));if(v<day)invalid('Choose a due date on or after the current judicial day.');return v;};
 const clerk=(tx,caseId,day,title,body)=>tx.create(db.collection('caseDocuments').doc(),{caseId,title,type:'Clerk record',body,author:'Office of the Clerk',date:day,createdAt:now()});
 const createChambersTask=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await ctx(tx,uid),day=cfg.simulationDate,id='task-'+requestId(data.requestId),r=ref('chambersTasks',id),existing=await tx.get(r);
  if(existing.exists)return {taskId:id};
  const caseId=data.caseId?identifier(data.caseId):null,documentId=data.documentId?identifier(data.documentId):null;
  if(caseId)await read(tx,'cases',caseId);
  if(documentId){const d=await read(tx,'caseDocuments',documentId);if(!caseId||d.caseId!==caseId)fail('The optional document must belong to the task case.');}
  const title=input(()=>bounded(data.title,'Task title',180)),detail=input(()=>bounded(data.detail??'','Private work note',6000,0)),dueDate=data.dueDate?date(data.dueDate,day):null;
  if(!['Routine','Priority','Urgent'].includes(data.priority))invalid('Select a task priority.');
  tx.create(r,{caseId,documentId,title,detail,dueDate,priority:data.priority,status:'Open',version:1,date:day,updatedDate:day,createdAt:now()});
  audit(tx,uid,day,'Chambers task created',title,caseId);return {taskId:id};
 }));
 const resolveChambersTask=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await ctx(tx,uid),id=identifier(data.taskId),r=ref('chambersTasks',id),d=await read(tx,'chambersTasks',id);version(d,data.version);
  if(d.status!=='Open'||!['Completed','Cancelled'].includes(data.status))fail('Only open tasks can be completed or cancelled.');
  const note=reason(data.reason,'Completion note');
  tx.update(r,{status:data.status,resolution:note,resolvedDate:cfg.simulationDate,updatedDate:cfg.simulationDate,version:d.version+1});
  audit(tx,uid,cfg.simulationDate,'Chambers task '+data.status.toLowerCase(),d.title,d.caseId);return {ok:true};
 }));
 const createComplianceItem=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await ctx(tx,uid),day=cfg.simulationDate,id='obligation-'+requestId(data.requestId),r=ref('complianceItems',id),existing=await tx.get(r);
  if(existing.exists)return {itemId:id};
  const caseId=identifier(data.caseId),orderId=identifier(data.orderId),[c,d]=await Promise.all([read(tx,'cases',caseId),read(tx,'caseDocuments',orderId)]);
  if(!trackable(d,caseId))fail('Select an issued, current judicial instrument in this case.');
  const title=input(()=>bounded(data.title,'Obligation title',180)),terms=reason(data.terms,'Required compliance'),dueDate=date(data.dueDate,day);
  if(!['partyA','partyB','Clerk'].includes(data.responsible))invalid('Choose the responsible party or clerk.');
  const responsible=data.responsible==='partyA'?c.partyA:data.responsible==='partyB'?c.partyB:'Office of the Clerk';
  tx.create(r,{caseId,orderId,orderNumber:d.documentNumber,orderVersion:d.version,title,terms,responsible,dueDate,status:'Open',version:1,date:day,updatedDate:day,createdAt:now()});
  tx.create(ref('complianceReviews',id+'-v1'),{itemId:id,caseId,status:'Open',action:'Obligation registered',reason:terms,orderId,orderNumber:d.documentNumber,date:day,version:1,createdAt:now()});
  clerk(tx,caseId,day,'Compliance obligation: '+title,d.documentNumber+' · '+responsible+' · Due '+dueDate+'\n'+terms+'\nTracking only; the issued instrument controls.');
  audit(tx,uid,day,'Compliance obligation registered',title+' · '+d.documentNumber,caseId);
  notice(tx,day,'Compliance obligation registered',title+' · due '+dueDate,caseId);return {itemId:id};
 }));
 const reviewComplianceItem=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await ctx(tx,uid),day=cfg.simulationDate,id=identifier(data.itemId),r=ref('complianceItems',id),d=await read(tx,'complianceItems',id);version(d,data.version);
  const next=complianceTransition(d.status,data.action);if(!next)fail('This compliance action is not available.');
  const note=reason(data.reason),authorityId=data.authorityId?identifier(data.authorityId):null;
  let authority=null;
  if(authorityId){authority=await read(tx,'caseDocuments',authorityId);if(authority.caseId!==d.caseId||authority.state!=='Issued'||authority.supersededById)fail('A supporting authority must be a current issued instrument in this case.');}
  if(['Stayed','Resumed','Waived'].includes(data.action)){
   const types=data.action==='Waived'?['postjudgment-enforcement','general-order','case-closure-order']:['postjudgment-stay'];
   if(!authority||!types.includes(authority.templateId)||!authority.body.includes(d.orderNumber))fail('Identify an issued order specifically referencing the tracked instrument.');
   if(data.action==='Stayed'&&authority.disposition!=='Stay granted'||data.action==='Resumed'&&authority.disposition!=='Stay lifted')fail('The stay or lifting disposition must match the requested action.');
  }
  const dueDate=data.action==='Resumed'?date(data.dueDate,day):d.dueDate;
  const v=d.version+1;
  tx.update(r,{status:next,version:v,dueDate,updatedDate:day,lastReview:note,lastReviewDate:day,lastAuthorityId:authorityId});
  tx.create(ref('complianceReviews',id+'-v'+v),{itemId:id,caseId:d.caseId,status:next,action:data.action,reason:note,orderId:authorityId,orderNumber:authority?.documentNumber||null,date:day,version:v,createdAt:now()});
  clerk(tx,d.caseId,day,'Compliance review: '+d.title,data.action+' · '+d.orderNumber+'\n'+note+(authority?'\nSupporting order: '+authority.documentNumber:'')+'\nRegister entry only; any further operative relief requires a written judicial instrument.');
  audit(tx,uid,day,'Compliance review entered',d.title+' · '+data.action,d.caseId);
  if(data.action!=='Report received')notice(tx,day,'Compliance review: '+data.action,d.title,d.caseId);
  return {ok:true};
 }));
 return {createChambersTask,resolveChambersTask,createComplianceItem,reviewComplianceItem};
}
