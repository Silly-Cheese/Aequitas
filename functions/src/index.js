import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineString } from 'firebase-functions/params';
import { TEMPLATES,templateFor,isJudicial,formal,published,isPendingMotion,eligible,canAmend,versionMatches,documentNumber,validateDraft,verifyRelation,authorizeDocumentAction,nextDocumentState,authorFor,revisionSnapshot } from './paperwork.js';
import {createAdministrationService,eligibleClosingInstrument} from './administrationService.js';
import {createAppellateService,LOCKED_TEMPLATES} from './appellateService.js';
import {validateTrialInstrument,validateTrialClosure,trialVerdictPatch,TRIAL_ENDING_TEMPLATES,isCapitalSentence} from './trialDecisions.js';
import {activeAppellateVerdict,validateAppellateSentencing} from './verdictMandate.js';
import {validateReliefOrder} from './reliefOrders.js';
import {createCaseImportService} from './caseImportService.js';
import {createLitigationService} from './litigationService.js';
import {PROCEEDING_KINDS,COUNSEL_PROFILES} from './simulation.js';
import { LEGAL_CODES } from './legalCodes.js';
import { INITIAL_DAY, COURTS, PEOPLE, SEED_CASES, makeCase, advanceDate, dateOnly, bounded, canTransition } from './domain.js';

initializeApp();
const db=getFirestore();
const ownerUID=defineString('OWNER_UID',{description:'Firebase Authentication UID of the sole Aequitas owner'});
const ownerRef=db.doc('system/owner'), configRef=db.doc('system/config');
const options={region:'us-central1',maxInstances:2,timeoutSeconds:120};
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
const litigation=createLitigationService({db,ownerRef,configRef,now,audit,notice,input,required,assertOwner,identifier,signed,saveRevision});
const appellate=createAppellateService({db,ownerRef,configRef,now,audit,notice,input,required,assertOwner,identifier,signed,saveRevision});
const administration=createAdministrationService({db,ownerRef,configRef,now,audit,notice,input,required,assertOwner,identifier,signed});
export const {importCase}=createCaseImportService({db,ownerRef,configRef,now,audit,notice,input,required,assertOwner,signed,saveRevision,counselIds:litigation.counselIds});
export const {createChambersTask,resolveChambersTask,createComplianceItem,reviewComplianceItem}=administration;
export const {fileAppeal,recoverCapitalAppeal,generateAppellateBrief,submitAppeal,recordPanelVotes,recordAppealReview,issueSeparateOpinion,designatePublication,treatPrecedent,recordJudicialAppointment,reassignJudicialCase,configureVerdictDirection,applyIssuedVerdictMandate,applyIssuedSentenceMandate,configureDismissalReopen,applyIssuedDismissalMandate,configureHierarchyDirection,applyIssuedHierarchyMandate}=appellate;
export const {configureSimulation,generateSimulatedCases,addCaseMaterial,createCaseDeadline,resolveCaseDeadline,resolveCaseOffer,startHearing,hearingAction}=litigation;
export const processSimulationEvents=signed(async(_data,uid)=>{const result=await litigation.process(uid);return {...result,appellateBriefs:await appellate.processDue(uid)};});
export const session = signed(async(_data,uid)=>{
  const o=await ownerRef.get();
  if(o.exists && o.data().uid!==uid)throw new HttpsError('permission-denied','The existing institution belongs to another UID. Do not reassign it without a migration.');
  if(o.exists&&!(await configRef.get()).exists)throw new HttpsError('failed-precondition','Institution configuration is missing. Do not recreate ownership; restore the configuration.');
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
    tx.create(ownerRef,{uid,schemaVersion:5,createdAt:now()});
    tx.create(configRef,{judgeName,jurisdiction:'Commonwealth of Aequitas',simulationDate:INITIAL_DAY,nextCaseSequence:SEED_CASES.length+1,nextDocumentSequence:3,nextPrecedentSequence:1,judicialTitle:'District Judge',judicialCourtId:'district',automationEnabled:true,autoIntake:true,intakeInterval:3,schemaVersion:5,createdAt:now()});
    for(const {id,...court} of COURTS)tx.create(db.doc('courts/'+id),court);
    for(const {id,...person} of PEOPLE)tx.create(db.doc('participants/'+id),{...person,...(COUNSEL_PROFILES[id]?{strategy:COUNSEL_PROFILES[id].strategy}:{})});
    for(const {id,...code} of LEGAL_CODES)tx.create(db.doc('legalCodes/'+id),code);
    for(const {id,...template} of TEMPLATES)tx.create(db.doc('documentTemplates/'+id),template);
    for(let i=0;i<SEED_CASES.length;i++){
      const seed=SEED_CASES[i], base=makeCase(seed,INITIAL_DAY,i+1), c={...base,scenarioId:['entry','delivery','estate','license'][i],...litigation.counselIds(base)}, caseId=c.number;
      tx.create(db.doc('cases/'+caseId),{...c,status:seed.status,createdAt:now(),updatedAt:now()});
      tx.create(db.doc('caseDocuments/'+caseId+'-initial'),{caseId,title:seed.filing,type:'Initial filing',body:seed.body,author:seed.sender,date:INITIAL_DAY,createdAt:now()});
      tx.create(db.doc('dockets/'+caseId+'-hearing'),{caseId,title:seed.hearing,kind:i===0?'Arraignment':i===1?'Conference':'Review',date:advanceDate(INITIAL_DAY,seed.offset),time:'09:00',status:'Scheduled',courtId:c.courtId,createdAt:now()});
      notice(tx,INITIAL_DAY,'New filing: '+c.number,seed.filing+' received from '+seed.sender+'.',caseId);
      audit(tx,uid,INITIAL_DAY,'Case opened',c.title,caseId);
      litigation.seed(tx,c,INITIAL_DAY,{starterMotion:i<2?'starter-motion-'+(i+1):null,scenarioId:c.scenarioId,sequence:i+1});
      if(i<2){
        const t=templateFor(i===0?'motion-suppress':'motion-continue');
        const sections=i===0?{s1:'A written statement attributed to the accused.',s2:'The defense contests the circumstances in which the statement was obtained. The record does not establish all relevant facts.',s3:'The defense requests review under fictional ACRP § 3.04 and ARE § 4.02.',s4:'Exclude the statement or set a hearing for consideration.'}:{s1:'Initial status conference.',s2:'Counsel asks for additional time to review the delivery and billing records.',s3:'Continue the conference to a later date.'};
        const draft=validateDraft({title:t.title,sections,authorRole:'partyB'},t,c,true);
        const id='starter-motion-'+(i+1), number=documentNumber(INITIAL_DAY,i+1);
        const filing={...draft,id,caseId,documentNumber:number,templateId:t.id,category:t.category,type:t.title,state:'Filed',version:1,revision:1,author:c.partyB,date:INITIAL_DAY,updatedDate:INITIAL_DAY,filedDate:INITIAL_DAY,motionStatus:'Pending',relatedDocumentId:null,supersedesId:null,signature:null,sealed:false};
        const {id:ignored,...stored}=filing;
        tx.create(db.doc('caseDocuments/'+id),{...stored,createdAt:now(),updatedAt:now()});
        saveRevision(tx,filing,'Starter motion filed',INITIAL_DAY,c.partyB);
        notice(tx,INITIAL_DAY,'Pending motion: '+number,t.title+' in '+c.title,caseId);
        audit(tx,uid,INITIAL_DAY,'Motion filed',number+' · '+t.title,caseId);
      }
    }
    litigation.seedArrival(tx,INITIAL_DAY);
    audit(tx,uid,INITIAL_DAY,'Institution initialized','Created fictional courts and starter docket.');
    return {initialized:true,created:true};
  });
});
export const createCase = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const [owner,config]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);
  assertOwner(owner,uid); const cfg=required(config);
  if(data.type==='Appeal')throw new HttpsError('failed-precondition','Register appeals from an issued decision in the Appeals workspace.');
  const base=input(()=>makeCase(data,cfg.simulationDate,cfg.nextCaseSequence));const c={...base,...litigation.counselIds(base)};
  const ref=db.doc('cases/'+c.number);
  tx.create(ref,{...c,createdAt:now(),updatedAt:now()});
  tx.create(db.collection('caseDocuments').doc(),{caseId:ref.id,title:'Case initiation',type:'Initial filing',body:c.summary,author:'Office of the Clerk',date:cfg.simulationDate,createdAt:now()});
  litigation.seed(tx,c,cfg.simulationDate,{sequence:cfg.nextCaseSequence});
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
  let closure=null;
  if(data.status==='Closed'){
    if(c.hierarchyPending)throw new HttpsError('failed-precondition','The higher appellate review is still pending.');
    if(c.hierarchyEffect?.docketId){const hearing=await tx.get(db.doc('hearings/'+c.hierarchyEffect.docketId));if(!hearing.exists||hearing.data().state!=='Concluded')throw new HttpsError('failed-precondition','Complete the new trial ordered by the higher court before closing the case.');}
    const directed=activeAppellateVerdict(c);
    if(directed?.sentencingRequired&&!directed.sentencingId)throw new HttpsError('failed-precondition','Issue the required sentence for the appellate-directed verdict before closing this case.');
    if(c.appealId&&!c.remandFromId)throw new HttpsError('failed-precondition','Registered appeals close through issuance of a mandate.');
    const q=await tx.get(db.collection('dockets').where('caseId','==',caseId));
    if(q.docs.some(d=>d.data().status==='Scheduled'))throw new HttpsError('failed-precondition','Complete or cancel scheduled proceedings before closing this case.');
    const records=await tx.get(db.collection('caseDocuments').where('caseId','==',caseId));
    if(records.docs.some(d=>isPendingMotion(d.data())))throw new HttpsError('failed-precondition','Resolve or withdraw pending motions before closing this case.');
    const selected=identifier(data.closingDecisionId),instrument=records.docs.find(d=>d.id===selected);
    if(!instrument||!eligibleClosingInstrument(instrument.data(),c,caseId))throw new HttpsError('failed-precondition','Select an issued current concluding instrument. A guilty verdict alone is not a final sentencing order.');
    input(()=>validateTrialClosure(c,records.docs.map(x=>({...x.data(),id:x.id})),selected));
    const capital=records.docs.find(x=>{const d=x.data();return d.state==='Issued'&&!d.supersededById&&isCapitalSentence(d);});
    if(capital)await requireCapitalReviewMandate(tx,caseId,capital.id);
    const closing=instrument.data();
    if(c.remandMandateId){
      const mandate=required(await tx.get(db.doc('caseDocuments/'+c.remandMandateId)));
      if((closing.filedDate||closing.date)<(mandate.filedDate||mandate.date)||!closing.body.includes(mandate.documentNumber))throw new HttpsError('failed-precondition','Closure after remand requires a new concluding instrument expressly identifying the controlling mandate.');
    }
    closure={caseId,decisionId:selected,decisionNumber:closing.documentNumber,decisionVersion:closing.version,reason,date:cfg.simulationDate,judgeName:c.assignedJudgeName||cfg.judgeName};
    const [deadlines,offers]=await Promise.all([tx.get(db.collection('caseDeadlines').where('caseId','==',caseId)),tx.get(db.collection('caseOffers').where('caseId','==',caseId))]);
    if(offers.docs.some(d=>d.data().status==='Pending'))throw new HttpsError('failed-precondition','Review outstanding proposed dispositions before closing the case.');
    for(const d of deadlines.docs)if(['Open','Overdue'].includes(d.data().status))tx.update(d.ref,{status:'Cancelled',reason:'Case closed. Outstanding operative obligations may be tracked separately in Compliance.',resolvedDate:cfg.simulationDate});
    tx.create(db.collection('caseClosures').doc(),{...closure,createdAt:now()});
    tx.create(db.collection('caseDocuments').doc(),{caseId,title:'Certificate of case closure',type:'Clerk record',body:'Concluding instrument: '+closure.decisionNumber+' · version '+closure.decisionVersion+'\n'+reason+'\nFinal closure does not automatically satisfy or waive any separately tracked compliance obligations.',author:'Office of the Clerk',date:cfg.simulationDate,createdAt:now()});
    notice(tx,cfg.simulationDate,'Case closed: '+caseId,closure.decisionNumber+' · Certificate of closure entered.',caseId);
  }
  tx.update(ref,{status:data.status,updatedDate:cfg.simulationDate,updatedAt:now(),...(closure?{closedDate:closure.date,closingDecisionId:closure.decisionId,closingDecisionNumber:closure.decisionNumber}:{})});
  tx.create(db.collection('caseDocuments').doc(),{caseId,title:'Status change: '+data.status,type:'Clerk record',body:reason,author:c.assignedJudgeName||cfg.judgeName,date:cfg.simulationDate,createdAt:now()});
  audit(tx,uid,cfg.simulationDate,'Case status changed',c.status+' → '+data.status,caseId);
  return {ok:true};
}));
export const addRecord = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const caseId=identifier(data.caseId), ref=db.doc('cases/'+caseId);
  const [owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref)]);
  assertOwner(owner,uid);const cfg=required(config),c=required(record);
  if(c.status==='Closed')throw new HttpsError('failed-precondition','Closed cases do not accept ordinary record entries; use an eligible post-judgment document.');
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
  const kind=data.kind??'Conference';if(!PROCEEDING_KINDS.includes(kind))throw new HttpsError('invalid-argument','Choose a valid proceeding type.');
  tx.create(db.collection('dockets').doc(),{caseId,title,kind,date,time:data.time,status:'Scheduled',courtId:c.courtId,createdAt:now()});
  tx.update(ref,{updatedDate:cfg.simulationDate,updatedAt:now()});
  audit(tx,uid,cfg.simulationDate,'Proceeding scheduled',title+' · '+date,caseId);
  notice(tx,cfg.simulationDate,'Proceeding scheduled',title+' on '+date+' at '+data.time+'.',caseId);
  return {ok:true};
}));
export const resolveProceeding = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const id=identifier(data.id),ref=db.doc('dockets/'+id);
  const [owner,config,record,hearing]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref),tx.get(db.doc('hearings/'+id))]);
  if(hearing.exists&&hearing.data().state!=='Concluded')throw new HttpsError('failed-precondition','Complete the active courtroom session first.');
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
export const advanceSimulation = signed(async(data,uid)=>{
  const day=await db.runTransaction(async tx=>{
    const [owner,config]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);assertOwner(owner,uid);const cfg=required(config),day=input(()=>advanceDate(cfg.simulationDate,data.days));
    tx.update(configRef,{simulationDate:day});audit(tx,uid,day,'Simulation advanced',cfg.simulationDate+' → '+day);return day;
  });
  try{return {date:day,...await litigation.process(uid),appellateBriefs:await appellate.processDue(uid)}}catch(e){console.error('Due event processing interrupted',e);return {date:day,warning:'Clock advanced. Some scheduled events could not be processed; use Process due events to retry safely.',backlog:true};}
});
export const updateProfile = signed(async(data,uid)=>db.runTransaction(async tx=>{
  const [owner,config]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);
  assertOwner(owner,uid);const cfg=required(config);
  const judgeName=input(()=>bounded(data.judgeName,'Judge name',100));
  tx.update(configRef,{judgeName});audit(tx,uid,cfg.simulationDate,'Profile updated','Judicial display name updated.');
  return {ok:true};
}));

// Generation 2. The browser reads records but never writes them directly.
// Every lifecycle transition and associated motion/supersession change is atomic.
function saveRevision(tx,d,action,day,actor,reason=''){
  tx.create(db.doc('documentRevisions/'+d.id+'-v'+d.version),{...revisionSnapshot(d,action,day,actor,reason),createdAt:now()});
}
function saveRecord(tx,ref,d,action,day,actor,reason=''){
  const {id,...fields}=d;
  tx.update(ref,{...fields,updatedAt:now()});
  saveRevision(tx,d,action,day,actor,reason);
}
function versionGuard(d,version){
  if(!versionMatches(d,version))throw new HttpsError('aborted','This record changed. Reload the current version before editing.');
}
function optionalId(value){return value===undefined||value===null||value===''?null:identifier(value);}
async function readRelated(tx,id){if(!id)return null; const s=await tx.get(db.doc('caseDocuments/'+id));return required(s,'Related document not found.');}
function getTemplate(id){const t=templateFor(id);if(!t)throw new HttpsError('invalid-argument','Choose a recognized document template.');return t;}
function checkAmendment(previous,caseId,t,role){
  if(!previous||!canAmend(previous)||previous.caseId!==caseId||previous.templateId!==t.id||previous.authorRole!==role)throw new HttpsError('failed-precondition','The source document cannot be amended with this instrument.');
}
export const createFormalDocument=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const caseId=identifier(data.caseId), requestId=identifier(data.requestId);
  if(!/^[a-zA-Z0-9_-]{16,80}$/.test(requestId))throw new HttpsError('invalid-argument','Invalid draft request.');
  const id='formal-'+requestId, ref=db.doc('caseDocuments/'+id), caseRef=db.doc('cases/'+caseId), t=getTemplate(data.templateId);
  const [owner,config,cs,existing]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(caseRef),tx.get(ref)]);
  assertOwner(owner,uid);const cfg=required(config),c=required(cs);
  if(existing.exists){
    if(existing.data().caseId!==caseId||existing.data().templateId!==t.id)throw new HttpsError('already-exists','Draft request ID is already used.');
    return {id,version:existing.data().version};
  }
  if(['notice-appeal','appellate-concurrence','appellate-dissent'].includes(t.id))throw new HttpsError('failed-precondition','Use the Appeals workspace to enter this linked instrument.');
  if(LOCKED_TEMPLATES.includes(t.id)&&data.supersedesId)throw new HttpsError('failed-precondition','Appellate instruments cannot be amended through the general editor.');
  const v=input(()=>validateDraft(data,t,c)), relatedDocumentId=optionalId(data.relatedDocumentId), supersedesId=optionalId(data.supersedesId);
  const [related,previous]=await Promise.all([readRelated(tx,relatedDocumentId),readRelated(tx,supersedesId)]);
  input(()=>verifyRelation(t,caseId,related,relatedDocumentId));
  if(supersedesId)checkAmendment(previous,caseId,t,v.authorRole);
  const seq=cfg.nextDocumentSequence??1, number=input(()=>documentNumber(cfg.simulationDate,seq));
  const d={...v,id,caseId,documentNumber:number,templateId:t.id,category:t.category,type:t.title,state:'Draft',version:1,revision:1,author:authorFor(v.authorRole,c,cfg),date:cfg.simulationDate,updatedDate:cfg.simulationDate,relatedDocumentId,supersedesId,signature:null,sealed:!!previous?.sealed,motionStatus:null};
  const {id:ignored,...stored}=d;
  tx.create(ref,{...stored,createdAt:now(),updatedAt:now()});
  tx.update(configRef,{nextDocumentSequence:seq+1});
  saveRevision(tx,d,'Draft created',cfg.simulationDate,cfg.judgeName);
  audit(tx,uid,cfg.simulationDate,'Draft created',number+' · '+d.title,caseId);
  return {id,version:1};
}));
export const saveFormalDraft=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const id=identifier(data.id),ref=db.doc('caseDocuments/'+id);
  const [owner,config,ds]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref)]);
  assertOwner(owner,uid);const cfg=required(config),d={...required(ds),id};
  versionGuard(d,data.version);input(()=>authorizeDocumentAction(d,'save'));
  const caseRef=db.doc('cases/'+identifier(d.caseId)),t=getTemplate(d.templateId),relatedDocumentId=optionalId(data.relatedDocumentId);
  const [cs,related,previous]=await Promise.all([tx.get(caseRef),readRelated(tx,relatedDocumentId),readRelated(tx,d.supersedesId)]);
  const c=required(cs),v=input(()=>validateDraft(data,t,c));
  input(()=>verifyRelation(t,d.caseId,related,relatedDocumentId));
  if(d.supersedesId)checkAmendment(previous,d.caseId,t,v.authorRole);
  const updated={...d,...v,author:authorFor(v.authorRole,c,cfg),relatedDocumentId,version:d.version+1,revision:d.revision+1,updatedDate:cfg.simulationDate,signature:null};
  saveRecord(tx,ref,updated,'Draft revised',cfg.simulationDate,cfg.judgeName);
  audit(tx,uid,cfg.simulationDate,'Draft revised',d.documentNumber+' · Revision '+updated.revision,d.caseId);
  return {id,version:updated.version};
}));
async function requireCapitalReviewMandate(tx,caseId,decisionId){
  const q=await tx.get(db.collection('appeals').where('sourceDecisionId','==',decisionId));
  if(!q.docs.some(a=>a.data().sourceCaseId===caseId&&a.data().stage==='Mandate issued'))throw new HttpsError('failed-precondition','Complete the mandatory capital appeal and issue its mandate before closing the trial matter or amending the capital sentence.');
}
export const transitionFormalDocument=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const id=identifier(data.id),ref=db.doc('caseDocuments/'+id);
  const [owner,config,ds]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref)]);
  assertOwner(owner,uid);const cfg=required(config),d={...required(ds),id};
  versionGuard(d,data.version);
  const action=data.action;
  input(()=>authorizeDocumentAction(d,action));
  const caseRef=db.doc('cases/'+identifier(d.caseId)),t=getTemplate(d.templateId);
  const [cs,related,previous]=await Promise.all([tx.get(caseRef),readRelated(tx,d.relatedDocumentId),readRelated(tx,d.supersedesId)]);
  const c=required(cs), day=cfg.simulationDate;
  const reason=['return','discard','withdraw','seal','unseal'].includes(action)?input(()=>bounded(data.reason,'Reason',3000)):'';
  let reliefRecord=null;
  if(['sign','publish'].includes(action)){
    if(data.confirm!==true)throw new HttpsError('invalid-argument','Confirm the saved document before proceeding.');
    input(()=>validateDraft(d,t,c,true));
    input(()=>verifyRelation(t,d.caseId,related,d.relatedDocumentId,true));
    if(d.supersedesId){checkAmendment(previous,d.caseId,t,d.authorRole);if(isCapitalSentence(previous))await requireCapitalReviewMandate(tx,d.caseId,d.supersedesId);}
    const directed=activeAppellateVerdict(c);
    input(()=>validateAppellateSentencing(d,c));
    if(TRIAL_ENDING_TEMPLATES.includes(t.id)){
      if(c.hierarchyPending)throw new HttpsError('failed-precondition','The higher appellate review is still pending.');
      if(c.hierarchyEffect?.docketId){const hearing=await tx.get(db.doc('hearings/'+c.hierarchyEffect.docketId));if(!hearing.exists||hearing.data().state!=='Concluded')throw new HttpsError('failed-precondition','Conclude the new trial ordered by the higher court before entering a final decision.');}
      if(c.hierarchyEffect&&c.hierarchyEffect.mandateId===c.remandMandateId&&!(d.sections?.s1||'').includes(c.hierarchyEffect.mandateNumber))throw new HttpsError('failed-precondition','Identify the controlling hierarchy mandate '+c.hierarchyEffect.mandateNumber+' in the first section.');
      const records=await tx.get(db.collection('caseDocuments').where('caseId','==',c.number));
      input(()=>validateTrialInstrument(d,c,records.docs.map(x=>({...x.data(),id:x.id}))));
    }
    if(t.id==='relief-order'){
      const [records,appeals,hearings]=await Promise.all([tx.get(db.collection('caseDocuments').where('caseId','==',c.number)),tx.get(db.collection('appeals').where('sourceCaseId','==',c.number)),tx.get(db.collection('hearings').where('caseId','==',c.number))]);
      if(hearings.docs.some(h=>h.data().state!=='Concluded'))throw new HttpsError('failed-precondition','Conclude active courtroom sessions before issuing relief.');
      reliefRecord=input(()=>validateReliefOrder(d,c,records.docs.map(x=>({...x.data(),id:x.id})),appeals.docs.map(x=>x.data())));
    }
    if(t.id==='case-dismissal'){
      const [hearings,appeals]=await Promise.all([tx.get(db.collection('hearings').where('caseId','==',c.number)),tx.get(db.collection('appeals').where('sourceCaseId','==',c.number))]);
      if(hearings.docs.some(h=>h.data().state!=='Concluded'))throw new HttpsError('failed-precondition','Conclude the active courtroom session before issuing a dismissal.');
      if(appeals.docs.some(a=>a.data().stage!=='Mandate issued'))throw new HttpsError('failed-precondition','Resolve the active appellate review before dismissing the case.');
      if(c.remandMandateId){
        const mandate=required(await tx.get(db.doc('caseDocuments/'+c.remandMandateId)));
        if(mandate.state!=='Issued'||!d.sections.s1.split(/[^A-Za-z0-9-]+/).includes(mandate.documentNumber))throw new HttpsError('failed-precondition','Identify the current appellate mandate in the procedural history.');
      }
    }
    if(directed&&t.id==='sentencing'){
      const currentVerdict=required(await tx.get(db.doc('caseDocuments/'+directed.verdictId)));
      if(currentVerdict.caseId!==c.number||currentVerdict.state!=='Issued'||currentVerdict.supersededById||currentVerdict.documentNumber!==directed.verdictNumber||currentVerdict.disposition!==directed.disposition)throw new HttpsError('failed-precondition','The recorded appellate verdict is not current. Review the controlling mandate.');
    }
  }
  if(action==='publish'&&isJudicial(t)&&d.signature?.name!==(c.assignedJudgeName||cfg.judgeName))throw new HttpsError('failed-precondition','Judicial assignment has changed. Return to draft and sign under the current assignment.');
  if(action==='seal'&&d.templateId==='appellate-opinion'){const a=await tx.get(db.doc('appeals/'+c.number));if(a.exists&&a.data().publication==='Published')throw new HttpsError('failed-precondition','Published precedent cannot be sealed through this action.');}
  if(['sign','publish'].includes(action)&&['postjudgment-stay','postjudgment-enforcement','postjudgment-correction','postjudgment-review','remand-order'].includes(t.id)){
    if(t.id==='remand-order'){
      if(!c.remandMandateId)throw new HttpsError('failed-precondition','A received appellate mandate is required.');
      const mandate=required(await tx.get(db.doc('caseDocuments/'+c.remandMandateId)));
      if(mandate.state!=='Issued'||!d.sections.s1.includes(mandate.documentNumber))throw new HttpsError('failed-precondition','Identify the exact received mandate number in the first section.');
    }else{
      const records=await tx.get(db.collection('caseDocuments').where('caseId','==',c.number));
      if(!records.docs.some(x=>{const r=x.data();return r.state==='Issued'&&!r.supersededById&&['judgment','case-dismissal','criminal-verdict','civil-verdict','family-determination','probate-determination','sentencing','injunction','appellate-opinion'].includes(r.templateId)&&d.sections.s1.includes(r.documentNumber)}))throw new HttpsError('failed-precondition','Identify the exact current issued decision number in the first section.');
    }
  }
  const appellatePublication=action==='publish'?await appellate.preparePublication(tx,d,c,cfg):null;
  const next={...d,version:d.version+1,updatedDate:day,...(reliefRecord?{reliefRecord}:{})};
  const capitalRegistration=action==='publish'&&isCapitalSentence(d)?await appellate.prepareCapitalAppeal(tx,{...next,state:'Issued',filedDate:day},c,cfg,{prospective:true}):null;
  let label='',mandateEffect=null,capitalAppeal=null;
  switch(action){
    case 'sign':
      if(!isJudicial(t))throw new HttpsError('failed-precondition','Only a judicial instrument is signed by the judge.');
      next.state='Signed';next.signature={name:c.assignedJudgeName||cfg.judgeName,date:day,revision:d.revision};next.author=c.assignedJudgeName||cfg.judgeName;label='Judicial instrument signed';break;
    case 'return':
      next.state='Draft';next.signature=null;if(t.id==='relief-order')next.reliefRecord=null;label='Returned to draft';break;
    case 'discard':
      next.state='Discarded';label='Draft discarded';break;
    case 'publish':
      next.state=nextDocumentState(t);next.filedDate=day;
      if(t.category==='Motion')next.motionStatus='Pending';
      label=next.state==='Issued'?'Judicial instrument issued':next.state==='Recorded'?'Chambers memorandum recorded':'Document filed';
      if(t.relation==='ruling'){
        // The pending check above plus transaction read protects against simultaneous rulings.
        const motion={...related,id:d.relatedDocumentId,motionStatus:d.disposition,rulingId:id,version:related.version+1,updatedDate:day};
        saveRecord(tx,db.doc('caseDocuments/'+motion.id),motion,'Motion decided',day,cfg.judgeName,d.disposition);
        audit(tx,uid,day,'Motion decided',motion.documentNumber+' · '+d.disposition,d.caseId);
      }
      if(d.supersedesId){
        const old={...previous,id:d.supersedesId,supersededById:id,version:previous.version+1,updatedDate:day};
        saveRecord(tx,db.doc('caseDocuments/'+old.id),old,'Superseded by amendment',day,cfg.judgeName,next.documentNumber);
        audit(tx,uid,day,'Document superseded',old.documentNumber+' → '+next.documentNumber,d.caseId);
      }
      if(next.state==='Issued')litigation.afterDecision(tx,next,day);
      mandateEffect=appellate.applyPublication(tx,next,c,cfg,uid,appellatePublication)||null;
      if(capitalRegistration)capitalAppeal=appellate.applyRegistration(tx,capitalRegistration,cfg,uid);
      const directed=activeAppellateVerdict(c);
      if(t.id==='sentencing'&&directed){
        tx.update(caseRef,{awaitingSentencing:false,appellateVerdict:{...directed,sentencingId:id,sentencingNumber:next.documentNumber,sentencingDate:day}});
        audit(tx,uid,day,'Appellate-directed sentencing completed',next.documentNumber+' · '+directed.verdictNumber,d.caseId);
        notice(tx,day,'Sentence issued: '+d.caseId,'The appellate-directed verdict has been sentenced. Review the case for closure.',d.caseId);
      }
      const trialPatch=trialVerdictPatch(next,c);
      if(trialPatch){
        tx.update(caseRef,trialPatch);
        if(t.id==='case-dismissal')notice(tx,day,'Dismissal issued: '+d.caseId,'Review remaining motions, proceedings and proposals, then close the case using '+next.documentNumber+'.',d.caseId);
        if(t.id==='criminal-verdict'&&trialPatch.awaitingSentencing)notice(tx,day,'Sentencing required: '+d.caseId,'Verdict '+next.documentNumber+' is issued. Open Decisions to prepare sentencing.',d.caseId);
      }
      if(next.state!=='Recorded')notice(tx,day,label+': '+d.documentNumber,d.title+' in '+c.title,d.caseId);
      tx.update(caseRef,{updatedDate:day,updatedAt:now()});
      break;
    case 'withdraw':
      next.state='Withdrawn';next.motionStatus='Withdrawn';label='Motion withdrawn';break;
    case 'seal':case 'unseal':
      next.sealed=action==='seal';next.sealReason=reason;label=next.sealed?'Record sealed':'Record unsealed';break;
    default:throw new HttpsError('invalid-argument','Unknown document action.');
  }
  saveRecord(tx,ref,next,label,day,cfg.judgeName,reason);
  audit(tx,uid,day,label,next.documentNumber+' · '+next.title+(reason?' · '+reason:''),d.caseId);
  return {id,version:next.version,state:next.state,...(mandateEffect?{mandateEffect}:{}),...(capitalAppeal?{capitalAppeal}:{})};
}));
