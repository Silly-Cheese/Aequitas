import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineString } from 'firebase-functions/params';
import { INITIAL_DAY, COURTS, PEOPLE, SEED_CASES, makeCase, advanceDate, dateOnly, bounded, canTransition } from './domain.js';

initializeApp();
const db=getFirestore();
const ownerUID=defineString('OWNER_UID',{description:'Firebase Authentication UID of the sole Aequitas owner'});
const ownerRef=db.doc('system/owner'), configRef=db.doc('system/config');
const options={region:'us-central1',maxInstances:2};
const now=()=>FieldValue.serverTimestamp();
function authorized(request){
  if(!request.auth) throw new HttpsError('unauthenticated','Sign in to continue.');
  const uid=ownerUID.value().trim();
  if(!uid || request.auth.uid!==uid) throw new HttpsError('permission-denied','This account is not the authorized Aequitas owner.');
  return uid;
}
function input(fn){try{return fn()}catch(e){throw new HttpsError('invalid-argument',e.message)}}
function required(snap,message='Record not found.'){if(!snap.exists)throw new HttpsError('not-found',message);return snap.data()}
function assertOwner(snap,uid){if(!snap.exists||snap.data().uid!==uid)throw new HttpsError('failed-precondition','Initialize the judicial system first, or verify the configured owner UID.')}
function audit(tx,uid,day,action,detail,caseId=null){
  tx.create(db.collection('auditLogs').doc(),{actorUid:uid,date:day,action,detail,caseId,createdAt:now()});
}
function notice(tx,day,title,body,caseId=null){
  tx.create(db.collection('notifications').doc(),{date:day,title,body,caseId,read:false,createdAt:now()});
}
function identifier(value){return input(()=>{if(typeof value!=='string'||! /^[A-Za-z0-9_-]{1,100}$/.test(value))throw Error('Invalid record identifier.');return value})}
function signed(fn){return onCall(options,async request=>{const uid=authorized(request);return fn(request.data??{},uid);})}
export const session = signed(async(_data,uid)=>{
  const o=await ownerRef.get();
  if(o.exists && o.data().uid!==uid)throw new HttpsError('permission-denied','The existing institution belongs to another UID. Do not reassign it without a migration.');
  return {initialized:o.exists};
});
export const initializeInstitution = signed(async(data,uid)=>{
  const judgeName=input(()=>bounded(data.judgeName??'Christopher Shelley','Judge name',100));
  return db.runTransaction(async tx=>{
    const existing=await tx.get(ownerRef);
    if(existing.exists){assertOwner(existing,uid);return {initialized:true,created:false};}
    // Prevent replacement of a partial or manually installed database.
    const config=await tx.get(configRef);
    if(config.exists)throw new HttpsError('failed-precondition','Existing configuration needs manual review.');
    tx.create(ownerRef,{uid,schemaVersion:1,createdAt:now()});
    tx.create(configRef,{judgeName,jurisdiction:'Commonwealth of Aequitas',simulationDate:INITIAL_DAY,nextCaseSequence:SEED_CASES.length+1,schemaVersion:1,createdAt:now()});
    for(const {id,...court} of COURTS)tx.create(db.doc('courts/'+id),court);
    for(const {id,...person} of PEOPLE)tx.create(db.doc('participants/'+id),person);
    tx.create(db.doc('legalCodes/foundation'),{title:'Foundational Charter',category:'Fictional jurisdiction',body:'The courts adjudicate disputes impartially. Allegations are not findings; parties are entitled to notice and opportunity to be heard. This introductory game charter is fictional and not real legal authority.'});
    tx.create(db.doc('documentTemplates/entry'),{title:'Clerk record entry',type:'Record entry',body:'Case caption\nDate\nDescription of filing or action\nRecord notes'});
    for(let i=0;i<SEED_CASES.length;i++){
      const seed=SEED_CASES[i], c=makeCase(seed,INITIAL_DAY,i+1), caseId=c.number;
      tx.create(db.doc('cases/'+caseId),{...c,status:seed.status,createdAt:now(),updatedAt:now()});
      tx.create(db.doc('caseDocuments/'+caseId+'-initial'),{caseId,title:seed.filing,type:'Initial filing',body:seed.body,author:seed.sender,date:INITIAL_DAY,createdAt:now()});
      tx.create(db.doc('dockets/'+caseId+'-hearing'),{caseId,title:seed.hearing,date:advanceDate(INITIAL_DAY,seed.offset),time:'09:00',status:'Scheduled',courtId:c.courtId,createdAt:now()});
      notice(tx,INITIAL_DAY,'New filing: '+c.number,seed.filing+' received from '+seed.sender+'.',caseId);
      audit(tx,uid,INITIAL_DAY,'Case opened',c.title,caseId);
    }
    audit(tx,uid,INITIAL_DAY,'Institution initialized','Created fictional courts and starter docket.');
    return {initialized:true,created:true};
  });
});
export const createCase = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const [owner,config]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);
  assertOwner(owner,uid); const cfg=required(config);
  const c=input(()=>makeCase(data,cfg.simulationDate,cfg.nextCaseSequence));
  const ref=db.doc('cases/'+c.number);
  tx.create(ref,{...c,createdAt:now(),updatedAt:now()});
  tx.create(db.collection('caseDocuments').doc(),{caseId:ref.id,title:'Case initiation',type:'Initial filing',body:c.summary,author:'Office of the Clerk',date:cfg.simulationDate,createdAt:now()});
  tx.update(configRef,{nextCaseSequence:cfg.nextCaseSequence+1});
  audit(tx,uid,cfg.simulationDate,'Case opened',c.title,ref.id);
  notice(tx,cfg.simulationDate,'Case opened: '+c.number,c.title,ref.id);
  return {id:ref.id};
}));
export const updateCaseStatus = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const caseId=identifier(data.caseId), ref=db.doc('cases/'+caseId);
  const [owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref)]);
  assertOwner(owner,uid);const cfg=required(config), c=required(record);
  if(!canTransition(c.status,data.status))throw new HttpsError('failed-precondition','That case status change is not available.');
  const reason=input(()=>bounded(data.reason,'Reason for change',3000));
  // Close only after all outstanding docket items have been resolved.
  if(data.status==='Closed'){
    const q=await tx.get(db.collection('dockets').where('caseId','==',caseId));
    if(q.docs.some(d=>d.data().status==='Scheduled'))throw new HttpsError('failed-precondition','Complete or cancel scheduled proceedings before closing this case.');
  }
  tx.update(ref,{status:data.status,updatedDate:cfg.simulationDate,updatedAt:now()});
  tx.create(db.collection('caseDocuments').doc(),{caseId,title:'Status change: '+data.status,type:'Clerk record',body:reason,author:cfg.judgeName,date:cfg.simulationDate,createdAt:now()});
  audit(tx,uid,cfg.simulationDate,'Case status changed',c.status+' → '+data.status,caseId);
  return {ok:true};
}));
export const addRecord = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const caseId=identifier(data.caseId), ref=db.doc('cases/'+caseId);
  const [owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref)]);
  assertOwner(owner,uid);const cfg=required(config),c=required(record);
  if(c.status==='Closed')throw new HttpsError('failed-precondition','Closed cases are read-only in Generation 1.');
  const title=input(()=>bounded(data.title,'Record title',180)), body=input(()=>bounded(data.body,'Record text',30000));
  if(!['Clerk record','Chambers note','Correspondence','Filing record'].includes(data.type))throw new HttpsError('invalid-argument','Choose a valid record type.');
  tx.create(db.collection('caseDocuments').doc(),{caseId,title,type:data.type,body,author:cfg.judgeName,date:cfg.simulationDate,createdAt:now()});
  tx.update(ref,{updatedDate:cfg.simulationDate,updatedAt:now()});
  audit(tx,uid,cfg.simulationDate,'Record added',title,caseId);
  return {ok:true};
}));
export const scheduleProceeding = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const caseId=identifier(data.caseId),ref=db.doc('cases/'+caseId);
  const [owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref)]);
  assertOwner(owner,uid);const cfg=required(config),c=required(record);
  if(c.status==='Closed')throw new HttpsError('failed-precondition','Cannot schedule a closed case.');
  const date=input(()=>dateOnly(data.date)),title=input(()=>bounded(data.title,'Proceeding',180));
  if(date<cfg.simulationDate || typeof data.time!=='string'||! /^([01]\d|2[0-3]):[0-5]\d$/.test(data.time))throw new HttpsError('invalid-argument','Select a valid future date and time.');
  tx.create(db.collection('dockets').doc(),{caseId,title,date,time:data.time,status:'Scheduled',courtId:c.courtId,createdAt:now()});
  tx.update(ref,{updatedDate:cfg.simulationDate,updatedAt:now()});
  audit(tx,uid,cfg.simulationDate,'Proceeding scheduled',title+' · '+date,caseId);
  notice(tx,cfg.simulationDate,'Proceeding scheduled',title+' on '+date+' at '+data.time+'.',caseId);
  return {ok:true};
}));
export const resolveProceeding = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const ref=db.doc('dockets/'+identifier(data.id));
  const [owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref)]);
  assertOwner(owner,uid);const cfg=required(config),d=required(record);
  if(d.status!=='Scheduled'||!['Completed','Cancelled'].includes(data.status))throw new HttpsError('failed-precondition','Only a scheduled proceeding may be completed or cancelled.');
  if(data.status==='Completed'&&d.date>cfg.simulationDate)throw new HttpsError('failed-precondition','Advance the simulation to the proceeding date first.');
  const reason=input(()=>bounded(data.reason,'Proceeding outcome',3000));
  tx.update(ref,{status:data.status,resolvedDate:cfg.simulationDate,outcome:reason});
  tx.create(db.collection('caseDocuments').doc(),{caseId:d.caseId,title:d.title+' — '+data.status,type:'Clerk record',body:reason,author:cfg.judgeName,date:cfg.simulationDate,createdAt:now()});
  audit(tx,uid,cfg.simulationDate,'Proceeding '+data.status.toLowerCase(),d.title,d.caseId);
  return {ok:true};
}));
export const markNotificationRead = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const ref=db.doc('notifications/'+identifier(data.id));
  const [owner,record]=await Promise.all([tx.get(ownerRef),tx.get(ref)]);
  assertOwner(owner,uid);required(record);tx.update(ref,{read:true});return {ok:true};
}));
export const advanceSimulation = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const [owner,config]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);
  assertOwner(owner,uid);const cfg=required(config),day=input(()=>advanceDate(cfg.simulationDate,data.days));
  tx.update(configRef,{simulationDate:day});
  audit(tx,uid,day,'Simulation advanced',cfg.simulationDate+' → '+day);
  return {date:day};
}));
export const updateProfile = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const [owner,config]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);
  assertOwner(owner,uid);const cfg=required(config);
  const judgeName=input(()=>bounded(data.judgeName,'Judge name',100));
  tx.update(configRef,{judgeName});audit(tx,uid,cfg.simulationDate,'Profile updated','Judicial display name updated.');
  return {ok:true};
}));
