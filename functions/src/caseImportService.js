import {createHash} from 'node:crypto';
import {advanceDate} from './domain.js';
import {documentNumber,authorFor,templateFor} from './paperwork.js';
import {makeEvent} from './simulation.js';
import {MAX_IMPORT_CHARS,prepareCaseImport} from './caseImport.js';

export function createCaseImportService({db,ownerRef,configRef,now,audit,notice,input,required,assertOwner,signed,saveRevision,counselIds}){
 const ref=(collection,id)=>db.doc(collection+'/'+id);
 const add=(tx,collection,value)=>tx.create(db.collection(collection).doc(),{...value,createdAt:now()});
 const importCase=signed(async(data,uid)=>{
  const hash=input(()=>{
   if(!['txt','csv','narrative'].includes(data.format)||typeof data.text!=='string'||!data.text.trim()||data.text.length>MAX_IMPORT_CHARS)throw Error('Choose a valid case packet within the import size limit.');
   const metadata=data.format==='narrative'?Object.fromEntries(['type','title','partyA','partyB','summary','priority','courtId'].map(k=>{
    const value=data.metadata?.[k]??'';if(typeof value!=='string'||value.length>8000)throw Error('Invalid case metadata.');return [k,value.trim()];
   })):null;
   return createHash('sha256').update(JSON.stringify([data.format,data.text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim(),metadata])).digest('hex');
  });
  return db.runTransaction(async tx=>{
   const receipt=ref('caseImportReceipts',hash);
   const [owner,config,prior]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(receipt)]);
   assertOwner(owner,uid);const cfg=required(config),day=cfg.simulationDate;
   if(prior.exists)return {id:prior.data().caseId,created:false};
   input(()=>{if(data.reviewedDay!==undefined&&data.reviewedDay!==day)throw Error('The simulation date changed after preview. Review the packet again before filing.');});
   const plan=input(()=>prepareCaseImport(data,day,cfg.nextCaseSequence));
   const importedIssues=plan.items.filter(x=>x.record==='issue').map(({title,description})=>({title,description}));
   const c={...plan.case,...counselIds(plan.case),imported:true,importFormat:data.format,importedIssues,...(plan.scheduleAdjustment?{importScheduleAdjustment:plan.scheduleAdjustment}:{})},caseId=c.number;
   const fileIds=new Map(plan.items.filter(x=>x.templateId).map((item,i)=>[item.key,caseId+'-import-F'+(i+1)]));
   let seq=cfg.nextDocumentSequence||1,ex=0;
   tx.create(ref('cases',caseId),{...c,createdAt:now(),updatedAt:now()});
   add(tx,'caseDocuments',{caseId,title:'Case initiation — imported packet',type:'Initial filing',body:c.summary+(importedIssues.length?'\n\nAlleged counts, claims or issues (not findings):\n'+importedIssues.map((x,i)=>(i+1)+'. '+x.title+' — '+x.description).join('\n'):''),author:'Office of the Clerk',date:day});
   if(plan.scheduleAdjustment){const a=plan.scheduleAdjustment;const changes=plan.items.filter(x=>x.originalDate).map(x=>x.title+': '+x.originalDate+' → '+x.date);add(tx,'caseDocuments',{caseId,title:'Certificate of imported calendar adjustment',type:'Clerk record',body:'The imported schedule was moved forward '+a.days+' day(s) so the earliest event is on '+a.adjustedFirstDate+'. Original dates are retained below; the chronological intervals are unchanged. The source filing narratives have not been altered.\n\n'+changes.join('\n'),author:'Office of the Clerk',date:day});}
   for(const item of plan.items){
    const {record,...v}=item;
    if(record==='record')add(tx,'caseDocuments',{caseId,title:v.title,body:v.body,type:'Filing record',author:v.side==='Court'?'Office of the Clerk':authorFor(v.side,c,cfg),date:day});
    if(record==='evidence'){
     ex++;add(tx,'evidence',{caseId,...v,code:'EX-'+String(ex).padStart(3,'0'),weight:1,status:'Disclosed'});
    }
    if(record==='witness')add(tx,'witnesses',{caseId,...v,status:'Listed'});
    if(record==='hearing')add(tx,'dockets',{caseId,...v,status:'Scheduled',courtId:c.courtId});
    if(record==='deadline'){
     const id='deadline-'+db.collection('caseDeadlines').doc().id;
     const {id:ignored,...event}=makeEvent(id,'deadline',advanceDate(v.date,1),caseId,{deadlineTitle:v.title,deadlineDueDate:v.date,party:v.side});
     tx.create(ref('simulationEvents',id),{...event,createdAt:now()});
     tx.create(ref('caseDeadlines',id),{caseId,title:v.title,dueDate:v.date,party:v.side,status:'Open',source:'Judicial',eventId:id,...(v.originalDate?{originalDate:v.originalDate}:{}),createdAt:now()});
    }
    if(v.templateId){
     const id=fileIds.get(v.key),relatedDocumentId=v.related?fileIds.get(v.related):null,number=documentNumber(day,seq++),author=authorFor(v.authorRole,c,cfg);
     const doc={id,caseId,documentNumber:number,templateId:v.templateId,category:v.category,type:templateFor(v.templateId).title,title:v.title,sections:v.sections,body:v.body,disposition:v.disposition,authorRole:v.authorRole,author,state:'Filed',version:1,revision:1,date:day,updatedDate:day,filedDate:day,relatedDocumentId,supersedesId:null,signature:null,sealed:false,motionStatus:v.category==='Motion'?'Pending':null,simulationSource:'Case packet import',simulated:true,submittedBy:author};
     const {id:omit,...stored}=doc;tx.create(ref('caseDocuments',id),{...stored,createdAt:now(),updatedAt:now()});
     saveRevision(tx,doc,'Imported party filing entered',day,author);
     audit(tx,uid,day,v.category==='Motion'?'Imported motion filed':'Imported party filing received',number+' · '+v.title,caseId);
    }
   }
   tx.update(configRef,{nextCaseSequence:cfg.nextCaseSequence+1,nextDocumentSequence:seq});
   tx.create(receipt,{caseId,format:data.format,itemCount:plan.items.length,...(plan.scheduleAdjustment?{scheduleAdjustment:plan.scheduleAdjustment}:{}),createdAt:now()});
   audit(tx,uid,day,'Case packet imported',c.title+' · '+plan.items.length+' related records',caseId);
   notice(tx,day,'Case packet imported: '+caseId,c.title+' · '+plan.items.length+' related records entered. Review the case record.',caseId);
   return {id:caseId,created:true};
  });
 });
 return {importCase};
}
