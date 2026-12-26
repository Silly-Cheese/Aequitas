import {HttpsError} from 'firebase-functions/v2/https';
import {advanceDate,bounded,makeCase} from './domain.js';
import {authorFor,documentNumber,isPendingMotion,templateFor,validateDraft} from './paperwork.js';
import {VERDICT_CHANGE_OUTCOMES,VERDICT_DISPOSITIONS,requiresSentencing,verdictDirectiveText,dismissalReopenText} from './verdictMandate.js';

import {createHierarchyService} from './hierarchyService.js';
import {hierarchyChangingOutcomes,hierarchyText} from './hierarchyPlan.js';
import {referencesVerdict,TRIAL_ENDING_TEMPLATES,isCapitalSentence} from './trialDecisions.js';
import {REVIEW_STANDARDS,normalizeIssueList,issueQuestions,issueStandards,issueRelief,normalizeArgument,argumentText,normalizeAppealReview,validateReviewedOpinion,simulatedBrief} from './appellateReview.js';
export const STANDARDS=REVIEW_STANDARDS;
export const OUTCOMES=['Affirmed','Reversed','Modified','Remanded','Dismissed','Affirmed in part'];
export const APPELLATE_JUDGES={appeals:['Justice Arden Bell','Justice Mira Sloane','Justice Elias Chen','Justice Rhea Voss','Justice Julian Rowe'],supreme:['Chief Justice Helena Cross','Justice Samuel Hart','Justice Anika Wells','Justice Jonah Reed','Justice Celeste Quinn']};
export const APPEAL_TEMPLATES=['appellate-brief','appellate-opinion','appellate-mandate'];
export const LOCKED_TEMPLATES=['notice-appeal',...APPEAL_TEMPLATES,'appellate-concurrence','appellate-dissent'];
export const appealable=(d,c)=>d?.caseId===c.number&&d.state==='Issued'&&Number.isInteger(d.version)&&!d.supersededById&&(
 ['district','municipal'].includes(c.courtId)&&['judgment','case-dismissal','criminal-verdict','civil-verdict','family-determination','probate-determination','sentencing','injunction'].includes(d.templateId)||
 c.courtId==='appeals'&&d.templateId==='appellate-opinion');
export const reviewCourt=court=>['district','municipal'].includes(court)?'appeals':court==='appeals'?'supreme':null;
export function panelFor(court,excluded=[]){const result=(APPELLATE_JUDGES[court]||[]).filter(n=>!excluded.includes(n)).slice(0,3);if(result.length!==3)throw Error('A disinterested panel could not be assigned.');return result;}
export function majority(votes,panel){const selected=panel.map(j=>votes[j]);return OUTCOMES.find(o=>selected.filter(x=>x===o).length>=2)||null;}
export function recordItem(collection,s){
 const d=s.data();
 if(collection==='caseDocuments'&&(d.category==='Chambers note'||d.type==='Chambers note'||d.state&&!['Filed','Issued','Withdrawn'].includes(d.state)))return null;
 if(collection==='witnesses')return null; // Unsworn witness preparation is not the evidentiary transcript.
 const content=collection==='caseDocuments'?d.body:collection==='hearingTranscript'?d.text:collection==='evidence'?[d.description,d.source,d.ruling].filter(Boolean).join('\n'):collection==='dockets'?[d.kind,d.status,d.outcome].filter(Boolean).join('\n'):collection==='hearings'?[d.kind,d.state,d.outcome].filter(Boolean).join('\n'):'';
 return {sourceId:s.id,collection,title:d.title|| (collection==='hearingTranscript'?('Transcript '+d.sequence+' · '+d.speaker):s.id),body:content||'',date:d.filedDate||d.date||d.updatedDate||'',documentNumber:d.documentNumber||null,version:d.version||null,author:d.author||d.speaker||null,state:d.state||d.status||null,sequence:d.sequence||null,hearingId:d.hearingId||null,sealed:!!d.sealed,disposition:d.disposition||null};
}
const fail=m=>{throw new HttpsError('failed-precondition',m)};
const invalid=m=>{throw new HttpsError('invalid-argument',m)};
export function createAppellateService({db,ownerRef,configRef,now,audit,notice,input,required,assertOwner,identifier,signed,saveRevision}){
 const ref=(n,id)=>db.doc(n+'/'+id);
 const read=async(tx,n,id)=>required(await tx.get(ref(n,id)));
 const query=(n,id)=>db.collection(n).where('caseId','==',id);
 const hierarchy=createHierarchyService({db,configRef,now,audit,notice,input,required,saveRevision});
 const context=async(tx,uid)=>{const [o,c]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);assertOwner(o,uid);return required(c)};
 const clerk=(tx,id,day,title,body)=>{const r=db.collection('caseDocuments').doc();tx.create(r,{caseId:id,title,body,type:'Clerk record',author:'Office of the Clerk',date:day,createdAt:now()});return r.id;};
 function instrument(tx,c,cfg,id,t,payload,day,author,issued=false){
  const v=input(()=>validateDraft(payload,t,c,true)),seq=cfg.nextDocumentSequence??1;
  const d={...v,id,caseId:c.number,documentNumber:documentNumber(day,seq),templateId:t.id,category:t.category,type:t.title,state:issued?'Issued':'Filed',version:1,revision:1,author:author||authorFor(v.authorRole,c,cfg),date:day,updatedDate:day,filedDate:day,signature:issued?{name:author,date:day,revision:1}:null,sealed:false,relatedDocumentId:null,supersedesId:null,motionStatus:null};
  const {id:ignored,...stored}=d;
  tx.create(ref('caseDocuments',id),{...stored,createdAt:now(),updatedAt:now()});saveRevision(tx,d,issued?'Separate opinion issued':'Appellate filing entered',day,d.author);
  tx.update(configRef,{nextDocumentSequence:seq+1});
  return d;
 }
 // Read all registration dependencies before any writes. The prospective sentence
 // snapshot is the exact issued version being committed in the same transaction.
 async function prepareRegistration(tx,c,d,cfg,form,{mandatory=false,prospective=false,recover=false}={}){
  const day=cfg.simulationDate,sourceId=c.number,decisionId=d.id,court=reviewCourt(c.courtId);
  if(c.hierarchyPending)fail('Complete the Supreme Court remand cycle before registering another trial appeal.');
  if(!court||!appealable(d,c))fail('Select a current issued appealable decision in the originating case.');
  const [duplicate,sourceAppeals]=await Promise.all([tx.get(db.collection('appeals').where('sourceDecisionId','==',decisionId)),tx.get(db.collection('appeals').where('sourceCaseId','==',sourceId))]);
  if(duplicate.docs.length){
   if(mandatory&&!prospective&&duplicate.docs.length===1&&duplicate.docs[0].data().sourceCaseId===sourceId)return {existing:{caseId:duplicate.docs[0].id,created:false}};
   fail('This decision already has a registered appeal.');
  }
  if(sourceAppeals.docs.some(x=>x.data().stage!=='Mandate issued'))fail(mandatory?'Resolve the currently pending appeal before registering the mandatory capital review. A new capital sentence cannot issue without its review.':'Resolve the existing appeal of this case before registering another.');
  if(c.courtId==='appeals'){const a=await read(tx,'appeals',sourceId);if(a.opinionId!==decisionId||a.stage!=='Mandate issued')fail('The intermediate appeal must have a completed mandate.');}
  const groups=await Promise.all(['caseDocuments','dockets','hearings','hearingTranscript','evidence'].map(async n=>({n,q:await tx.get(query(n,sourceId).limit(301))})));
  if(groups.find(g=>g.n==='hearings').q.docs.some(h=>h.data().state!=='Concluded'))fail('Conclude active hearings before certifying an appellate record.');
  if(groups.some(g=>g.q.size>300))fail('The record exceeds the current 300-item review limit. No incomplete record was created.');
  const items=groups.flatMap(g=>g.q.docs.map(s=>{
   if(prospective&&g.n==='caseDocuments'){
    if(s.id===decisionId)return recordItem(g.n,{id:s.id,data:()=>d});
    if(d.supersedesId&&s.id===d.supersedesId){const old=s.data();return recordItem(g.n,{id:s.id,data:()=>({...old,supersededById:decisionId,version:old.version+1,updatedDate:day})});}
   }
   return recordItem(g.n,s);
  }).filter(Boolean));
  if(c.courtId==='appeals'){
   const prior=await tx.get(db.collection('appealRecordItems').where('appealId','==',sourceId).limit(301));
   if(prior.size>300)fail('Prior certified record exceeds the compilation limit.');
   for(const item of prior.docs){const {appealId,position,...snapshot}=item.data();items.push({...snapshot,title:'Prior certified record · '+snapshot.title});}
  }
  if(items.length>300||Buffer.byteLength(JSON.stringify(items))>5_000_000)fail('The record exceeds the current compilation limit (300 items / 5 MB). No incomplete record was created.');
  if(!items.some(item=>item.collection==='caseDocuments'&&item.sourceId===decisionId&&item.version===d.version&&item.state==='Issued'))fail('The issued decision could not be certified. No appeal was created.');
  const {side,issueList,issues,relief,standard}=form,appellant=side==='partyA'?c.partyA:c.partyB,respondent=side==='partyA'?c.partyB:c.partyA;
  const ap=makeCase({type:'Appeal',courtId:court,title:(appellant+' v. '+respondent).slice(0,180),summary:(mandatory?'Mandatory capital review. ':'')+'Review of '+sourceId+' · '+d.title+' ('+d.documentNumber+').\n'+issues,partyA:appellant,partyB:respondent,priority:mandatory?'Urgent':c.priority},day,cfg.nextCaseSequence);
  const panel=panelFor(court,[d.author,d.signature?.name,c.assignedJudgeName,cfg.judgeName]);
  return {c,d,ap,panel,items,form,appellant,respondent,mandatory,recover};
 }
 function applyRegistration(tx,p,cfg,uid){
  if(p.existing)return p.existing;
  const {c,d,ap,panel,items,form,appellant,respondent,mandatory,recover}=p;
  const day=cfg.simulationDate,sourceId=c.number,decisionId=d.id,court=ap.courtId,id=ap.number,noticeId=id+'-notice',{side,issueList,issues,relief,standard}=form;
  const title=mandatory?'Notice of mandatory capital appeal':'Notice of appeal to '+(court==='supreme'?'Supreme Court':'Court of Appeals');
  const filing=instrument(tx,c,cfg,noticeId,templateFor('notice-appeal'),{title,authorRole:side,sections:{s1:sourceId+' · '+d.documentNumber+' · '+d.title+' · version '+d.version,s2:mandatory?'The Clerk automatically registers mandatory capital review on behalf of '+appellant+' in the fictional Court of Appeals.':appellant+' appeals to '+court,s3:issues+'\n\nStandards of review:\n'+(issueList?issueStandards(issueList):standard)+'\n\nRelief: '+relief,s4:'Simulated service on '+respondent+'.'+(mandatory?' Capital sentence subject to mandatory judicial review.':'')}},day);
  tx.create(ref('cases',id),{...ap,appealId:id,sourceCaseId:sourceId,assignedJudgeName:panel[0],attorneyAId:side==='partyA'?c.attorneyAId||'civil1':c.attorneyBId||'civil2',attorneyBId:side==='partyA'?c.attorneyBId||'civil2':c.attorneyAId||'civil1',createdAt:now(),updatedAt:now()});
  tx.create(ref('appeals',id),{caseId:id,sourceCaseId:sourceId,sourceDecisionId:decisionId,sourceDecisionVersion:d.version,sourceDecisionNumber:d.documentNumber,sourceDecisionTitle:d.title,sourceDecisionAuthor:d.author,noticeId:filing.id,courtId:court,appellant,respondent,issues,relief,standard,...(issueList?{issueList}:{}),...(mandatory?{mandatoryCapitalReview:true,registrationMode:recover?'Recovered issued sentence':'Automatic at issuance'}:{}),panelVersion:0,stage:'Opening brief',dueDate:advanceDate(day,7),filedDate:day,recordCount:items.length,panel,votes:{},briefs:{},opinionId:null,mandateId:null,publication:'Undecided',separateOpinions:[],createdAt:now()});
  for(const [i,item] of items.entries())tx.create(ref('appealRecordItems',id+'-'+String(i+1).padStart(4,'0')),{...item,appealId:id,position:i+1});
  clerk(tx,id,day,'Certificate of appellate record','Certified snapshot of '+items.length+' record items from '+sourceId+'. Includes filed instruments, docket, transcript and exhibit status. Excludes draft/chambers records. '+(mandatory?'Mandatory capital review is docketed.':'Filing does not automatically stay the judgment.'));
  tx.update(configRef,{nextCaseSequence:cfg.nextCaseSequence+1});
  audit(tx,uid,day,mandatory?'Mandatory capital appeal registered':'Appeal registered',id+' · '+d.documentNumber,sourceId);audit(tx,uid,day,'Appellate record certified',items.length+' items · '+sourceId,id);
  notice(tx,day,mandatory?'Mandatory capital appeal docketed: '+id:'Appeal docketed: '+id,'Opening brief due '+advanceDate(day,7)+'. '+(mandatory?'Capital review is pending.':'No automatic stay.'),id);
  if(mandatory)notice(tx,day,'Capital review registered · '+sourceId,'Appeal '+id+' reviews '+d.documentNumber+'. Opening brief due '+advanceDate(day,7)+'.',sourceId);
  return {caseId:id,created:true};
 }
 async function prepareCapitalAppeal(tx,d,c,cfg,{prospective=false}={}){
  if(c.type!=='Criminal'||c.courtId!=='district'||!isCapitalSentence(d))fail('Select a current issued capital sentence in a fictional criminal District Court case.');
  const issueList=normalizeIssueList([
   {question:'Does the certified record establish the fictional authority for the capital sentence, including the controlling convictions?',standard:'De novo',relief:'Review the authority and set aside any unsupported disposition.'},
   {question:'Do the sentencing findings and record support the capital disposition, considering the stated aggravating and mitigating factors?',standard:'Clear error',relief:'Review the findings; direct appropriate further proceedings if necessary.'},
   {question:'Were the fictional sentencing safeguards and review directions satisfied?',standard:'Abuse of discretion',relief:'Affirm, reverse, modify or remand as supported by the certified record.'}
  ]);
  const form={side:'partyB',issueList,issues:issueQuestions(issueList),relief:issueRelief(issueList),standard:issueList[0].standard};
  return prepareRegistration(tx,c,d,cfg,form,{mandatory:true,prospective,recover:!prospective});
 }
 const recoverCapitalAppeal=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),sourceId=identifier(data.caseId),decisionId=identifier(data.decisionId);
  const [c,d]=await Promise.all([read(tx,'cases',sourceId),read(tx,'caseDocuments',decisionId)]);
  return applyRegistration(tx,await prepareCapitalAppeal(tx,{...d,id:decisionId},c,cfg),cfg,uid);
 }));
 const fileAppeal=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),sourceId=identifier(data.caseId),decisionId=identifier(data.decisionId),side=data.side;
  const [c,record]=await Promise.all([read(tx,'cases',sourceId),read(tx,'caseDocuments',decisionId)]),d={...record,id:decisionId};
  if(isCapitalSentence(d))return applyRegistration(tx,await prepareCapitalAppeal(tx,d,c,cfg),cfg,uid);
  if(!['partyA','partyB'].includes(side))invalid('Choose the appellant.');
  const issueList=data.issueList===undefined?null:input(()=>normalizeIssueList(data.issueList));
  const issues=input(()=>bounded(issueList?issueQuestions(issueList):data.issues,'Issues presented',6000)),relief=input(()=>bounded(issueList?issueRelief(issueList):data.relief,'Requested appellate relief',3000));
  const standard=issueList?issueList[0].standard:data.standard;
  if(!STANDARDS.includes(standard))invalid('Choose a standard of review.');
  return applyRegistration(tx,await prepareRegistration(tx,c,d,cfg,{side,issueList,issues,relief,standard}),cfg,uid);
 }));
 const stageBrief=(a)=>a.stage==='Opening brief'?'partyA':a.stage==='Response brief'?'partyB':null;
 function advanceBrief(tx,a,id,doc,day){
  const opening=a.stage==='Opening brief',stage=opening?'Response brief':'Ready for submission',dueDate=opening?advanceDate(day,7):null;
  tx.update(ref('appeals',id),{stage,dueDate,briefs:{...a.briefs,[opening?'opening':'response']:doc.id}});
  notice(tx,day,opening?'Opening brief filed':'Briefing complete',opening?'Response brief due '+dueDate+'.':'Review the frozen record and submit the appeal.',id);
 }
 async function generateBrief(id,uid,dueOnly=false,expectedStage=null){
  return db.runTransaction(async tx=>{
   const cfg=await context(tx,uid),day=cfg.simulationDate,[a,c]=await Promise.all([read(tx,'appeals',id),read(tx,'cases',id)]),side=stageBrief(a);
   if(!side||c.status==='Closed'||dueOnly&&(!cfg.automationEnabled||!a.dueDate||a.dueDate>day)){if(dueOnly)return false;fail('No brief is outstanding.');}
   if(expectedStage&&expectedStage!==a.stage)fail('The briefing stage changed. Refresh the appeal before generating another brief.');
   const opening=side==='partyA',p=opening?a.appellant:a.respondent;
   const certified=await tx.get(db.collection('appealRecordItems').where('appealId','==',id));
   const sections=simulatedBrief(a,certified.docs.map(x=>x.data()).sort((a,b)=>a.position-b.position),opening);
   const d=instrument(tx,c,cfg,id+(opening?'-opening':'-response'),templateFor('appellate-brief'),{title:opening?'Brief of appellant':'Brief of respondent',sections,authorRole:side},day,p);
   advanceBrief(tx,a,id,d,day);audit(tx,uid,day,'Simulated appellate brief filed',d.documentNumber+' · '+p,id);return true;
  });
 }
 const generateAppellateBrief=signed(async(data,uid)=>({filed:await generateBrief(identifier(data.caseId),uid,false,data.expectedStage||null)}));
 async function processDue(uid){
  let processed=0;
  for(const stage of ['Opening brief','Response brief']){
   const q=await db.runTransaction(async tx=>{const cfg=await context(tx,uid);if(!cfg.automationEnabled)return [];const s=await tx.get(db.collection('appeals').where('stage','==',stage).where('dueDate','<=',cfg.simulationDate).orderBy('dueDate').limit(10));return s.docs.map(d=>d.id)});
   for(const id of q)if(await generateBrief(id,uid,true))processed++;
  }return processed;
 }
 const submitAppeal=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(a.stage!=='Ready for submission')fail('Complete both briefs first.');
  const q=await tx.get(query('dockets',id));if(q.docs.some(x=>x.data().status==='Scheduled'))fail('Conclude or cancel scheduled appellate proceedings before submission.');
  const note=input(()=>bounded(data.note,'Submission note',3000)),day=cfg.simulationDate,argument=input(()=>normalizeArgument(a,data));
  const argumentMinutesId=argument.mode==='Oral argument'?clerk(tx,id,day,'Appellate oral argument minutes','Simulated argument on the certified record. Counsel positions are argument, not additional evidence.\n\n'+argumentText(argument)):null;
  const submissionRecordId=clerk(tx,id,day,'Order of submission',argument.mode+' · '+note);
  tx.update(ref('appeals',id),{stage:'Submitted',submittedDate:day,submissionNote:note,submissionMode:argument.mode,argumentMinutesId,submissionRecordId});
  tx.update(ref('cases',id),{status:'Under advisement',updatedDate:day});
  audit(tx,uid,day,'Appeal submitted',note,id);return {ok:true};
 }));
 const recordPanelVotes=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(a.stage!=='Submitted')fail('The panel may vote after submission and before issuance.');
  if(data.expectedPanelVersion!==undefined&&data.expectedPanelVersion!==(a.panelVersion||0))fail('Panel votes changed. Reload the appeal.');
  if(!Array.isArray(data.votes)||data.votes.length!==a.panel.length||data.votes.some(v=>!OUTCOMES.includes(v)))invalid('Record a disposition for each member.');
  const votes=Object.fromEntries(a.panel.map((n,i)=>[n,data.votes[i]])),winner=majority(votes,a.panel);
  if(!winner)fail('At least two members must agree on a disposition.');
  const author=a.panel.find(n=>votes[n]===winner),panel=[author,...a.panel.filter(n=>n!==author)];
  tx.update(ref('appeals',id),{votes,majorityDisposition:winner,panel,panelVersion:(a.panelVersion||0)+1});
  tx.update(ref('cases',id),{assignedJudgeName:author,updatedDate:cfg.simulationDate});
  audit(tx,uid,cfg.simulationDate,'Appellate panel vote recorded',Object.entries(votes).map(([n,v])=>n+': '+v).join('; ')+' · Opinion author: '+author,id);return {ok:true};
 }));
 const recordAppealReview=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(a.stage!=='Submitted'||!a.majorityDisposition)fail('Submit the appeal and record the panel majority before saving the judicial review.');
  const q=await tx.get(db.collection('appealRecordItems').where('appealId','==',id));
  const review=input(()=>normalizeAppealReview(a,data,q.docs.map(x=>x.data())));
  tx.update(ref('appeals',id),{review:{...review,date:cfg.simulationDate}});
  audit(tx,uid,cfg.simulationDate,'Appellate issue review saved','Review revision '+review.version+' · '+review.findings.length+' issues · '+review.disposition,id);
  return {version:review.version};
 }));
 // Read and validate all records before entering any verdict-change writes.
 function readDirection(data){
  if(!VERDICT_DISPOSITIONS.includes(data.disposition))invalid('Choose a new criminal verdict.');
  if(data.confirm!==true)invalid('Confirm that the appellate decision authorizes this exact verdict change.');
  return {disposition:data.disposition,details:input(()=>bounded(data.details,'Count-by-count verdict directed by the appellate court',4000))};
 }
 function checkDirectionOutcome(a,op){
  if(a.hierarchyResolution||a.hierarchyParent||a.higherReview)fail('Use the current hierarchy mandate workspace instead of the superseded lower-court direction.');
  if(!VERDICT_CHANGE_OUTCOMES.includes(op.disposition)||a.outcome!==op.disposition||op.state!=='Issued'||op.supersededById||op.caseId!==a.caseId||op.templateId!=='appellate-opinion')fail('A current issued opinion directing reversal, modification, remand or partial affirmance is required.');
 }
 async function prepareVerdictChange(tx,a,source,op,direction,{legacyMandateId=null}={}){
  checkDirectionOutcome(a,op);
  if(!['Criminal','Municipal'].includes(source.type)||!['district','municipal'].includes(source.courtId)||source.number!==a.sourceCaseId)fail('A verdict-changing direction must concern a direct appeal of a criminal or municipal verdict or dismissal.');
  if(legacyMandateId&&(source.remandMandateId!==legacyMandateId||source.remandFromId!==a.caseId||source.status==='Closed'))fail('The originating case is no longer open under this mandate. Review later proceedings before attempting a verdict change.');
  const [records,obligations,otherAppeals]=await Promise.all([tx.get(query('caseDocuments',source.number)),tx.get(query('complianceItems',source.number)),tx.get(db.collection('appeals').where('sourceCaseId','==',source.number))]);
  const priorSnap=records.docs.find(x=>x.id===a.sourceDecisionId),prior=priorSnap&&{...priorSnap.data(),id:priorSnap.id};
  if(!prior||!['criminal-verdict','case-dismissal'].includes(prior.templateId)||prior.caseId!==source.number||prior.state!=='Issued'||prior.supersededById||!Number.isInteger(prior.version)||prior.documentNumber!==a.sourceDecisionNumber)fail('The appealed decision is no longer the current issued trial decision.');
  if(prior.templateId==='case-dismissal')await prepareDismissalReversal(tx,a,source,op,prior,{legacyMandateId});
  else if(!VERDICT_DISPOSITIONS.includes(prior.disposition))fail('The appealed verdict does not have a recognized disposition.');
  if(prior.disposition===direction.disposition&&direction.disposition!=='Mixed verdict')fail('Choose a different verdict from the one under review.');
  if(otherAppeals.docs.some(x=>x.id!==a.caseId&&x.data().stage!=='Mandate issued'))fail('Resolve the other active appellate review of this case first.');
  const current=records.docs.filter(x=>x.data().state==='Issued'&&!x.data().supersededById);
  if(current.some(x=>x.id!==prior.id&&x.data().templateId==='criminal-verdict'))fail('A separate current verdict already exists. Resolve the competing trial verdict before implementing this mandate.');
  if(current.some(x=>x.data().templateId==='judgment'))fail('A separate issued judgment also controls this case. Address that instrument through the appropriate appellate process before replacing the verdict.');
  const sentences=current.filter(x=>x.data().templateId==='sentencing').map(x=>({...x.data(),id:x.id}));
  if(obligations.docs.some(x=>sentences.some(d=>d.id===x.data().orderId)&&!['Satisfied','Waived'].includes(x.data().status)))fail('Resolve outstanding compliance obligations from an existing sentence before replacing that sentence through this mandate.');
  if(legacyMandateId&&sentences.length){
   const certified=await tx.get(db.collection('appealRecordItems').where('appealId','==',a.caseId));
   if(sentences.some(d=>!certified.docs.some(x=>x.data().collection==='caseDocuments'&&x.data().sourceId===d.id&&x.data().version===d.version)))fail('A sentence was issued or changed after the certified appellate record. Review that later sentence before applying a retroactive verdict change.');
  }
  return {prior,sentences,direction};
 }
 const configureVerdictDirection=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(a.stage!=='Opinion issued'||!a.opinionId||a.mandateId||a.verdictImplementation)fail('Set the verdict direction after opinion issuance and before mandate issuance.');
  if(data.clear===true){
   tx.update(ref('appeals',id),{verdictDirective:null});
   audit(tx,uid,cfg.simulationDate,'Appellate verdict direction cleared','The mandate will use the ordinary remand workflow.',id);
   return {ok:true};
  }
  if(a.dismissalReopen)fail('Clear the recorded dismissal reopening direction before directing a verdict.');
  const direction=readDirection(data),[source,op]=await Promise.all([read(tx,'cases',a.sourceCaseId),read(tx,'caseDocuments',a.opinionId)]);
  await prepareVerdictChange(tx,a,source,op,direction);
  tx.update(ref('appeals',id),{verdictDirective:direction});
  audit(tx,uid,cfg.simulationDate,'Appellate verdict direction recorded',a.sourceDecisionNumber+' → '+direction.disposition,id);
  return {ok:true};
 }));
 function enterDirectedVerdict(tx,a,op,mandate,source,cfg,uid,prepared){
  const {prior,sentences,direction}=prepared,day=cfg.simulationDate,id=a.caseId+'-directed-verdict',t=templateFor('criminal-verdict'),seq=cfg.nextDocumentSequence??1;
  const needsSentence=requiresSentencing(direction.disposition),author=mandate.signature?.name;
  if(!author||!mandate.signature?.date||mandate.signature.revision!==mandate.revision)fail('The controlling mandate must bear its recorded simulated judicial signature.');
  const v=input(()=>validateDraft({title:'Appellate-directed criminal verdict',authorRole:'judge',disposition:direction.disposition,sections:{
   s1:'Prior '+(prior.templateId==='case-dismissal'?'dismissal':'verdict')+' '+prior.documentNumber+' in '+source.number+'. '+(prior.sections?.s1||'Refer to the original charge record.').slice(0,11000),
   s2:'Entered by authority of appellate opinion '+op.documentNumber+' and mandate '+mandate.documentNumber+' ('+op.disposition+'). The appellate direction, rather than a new trial finding, controls the verdict. Original records remain preserved.',
   s3:verdictDirectiveText(direction,source.number),
   s4:(needsSentence?'Sentencing is pending. The originating case is reopened for sentencing under mandate ':'No sentencing is authorized. The originating case may be concluded using this verdict under mandate ')+mandate.documentNumber+'.'
  }},t,{...source,status:'Under advisement'},true));
  const verdict={...v,id,caseId:source.number,documentNumber:documentNumber(day,seq),templateId:t.id,category:t.category,type:t.title,state:'Issued',version:1,revision:1,author,date:day,updatedDate:day,filedDate:day,signature:{name:author,date:mandate.signature.date,revision:1},sealed:!!prior.sealed||!!mandate.sealed,relatedDocumentId:null,supersedesId:prior.id,motionStatus:null,appellateMandateId:mandate.id,appellateMandateNumber:mandate.documentNumber,appellateOpinionId:op.id||a.opinionId};
  const {id:ignored,...stored}=verdict;
  tx.create(ref('caseDocuments',id),{...stored,createdAt:now(),updatedAt:now()});
  saveRevision(tx,verdict,'Verdict entered by appellate mandate',day,author,mandate.documentNumber);
  for(const original of [prior,...sentences]){
   const old={...original,supersededById:id,supersededByMandateId:mandate.id,version:original.version+1,updatedDate:day};
   const {id:oldId,...fields}=old;
   tx.update(ref('caseDocuments',oldId),{...fields,updatedAt:now()});
   saveRevision(tx,old,'Superseded by appellate verdict direction',day,author,mandate.documentNumber+' · '+verdict.documentNumber);
  }
  tx.update(configRef,{nextDocumentSequence:seq+1});
  const result={appealId:a.caseId,mandateId:mandate.id,mandateNumber:mandate.documentNumber,verdictId:id,verdictNumber:verdict.documentNumber,priorVerdictId:prior.id,priorVerdictNumber:prior.documentNumber,disposition:direction.disposition,details:direction.details,date:day,sentencingRequired:needsSentence,sentencingId:null,sentencingNumber:null};
  tx.update(ref('appeals',a.caseId),{verdictDirective:direction,verdictImplementation:result});
  tx.update(ref('cases',source.number),{status:'Under advisement',updatedDate:day,closedDate:null,closingDecisionId:null,closingDecisionNumber:null,remandFromId:a.caseId,remandMandateId:mandate.id,appellateVerdict:result,awaitingSentencing:needsSentence,updatedAt:now()});
  const detail=prior.documentNumber+' ('+prior.disposition+') → '+verdict.documentNumber+' ('+direction.disposition+') · Mandate '+mandate.documentNumber+'. '+(needsSentence?'Case reopened: sentencing pending.':'No sentencing authorized; case ready for closure review.');
  clerk(tx,source.number,day,'Appellate verdict entered',detail);
  audit(tx,uid,day,'Verdict changed by appellate mandate',detail,source.number);
  notice(tx,day,needsSentence?'Sentencing required: '+source.number:'Appellate verdict entered: '+source.number,detail,source.number);
  return {caseId:source.number,verdictId:id,verdictNumber:verdict.documentNumber,awaitingSentencing:needsSentence};
 }
 const applyIssuedVerdictMandate=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id),direction=readDirection(data);
  if(a.dismissalImplementation)fail('The dismissal mandate has already been implemented. Enter the next decision in the reopened case.');
  if(a.verdictImplementation){
   if(a.verdictImplementation.disposition!==direction.disposition||a.verdictImplementation.details!==direction.details)fail('This mandate already has an implemented verdict direction.');
   return {caseId:a.sourceCaseId,verdictId:a.verdictImplementation.verdictId,verdictNumber:a.verdictImplementation.verdictNumber,awaitingSentencing:a.verdictImplementation.sentencingRequired};
  }
  if(a.stage!=='Mandate issued'||!a.mandateId||!a.opinionId)fail('Issue the mandate before applying an existing verdict direction.');
  const [source,op,storedMandate]=await Promise.all([read(tx,'cases',a.sourceCaseId),read(tx,'caseDocuments',a.opinionId),read(tx,'caseDocuments',a.mandateId)]);
  const mandate={...storedMandate,id:a.mandateId};
  if(mandate.caseId!==id||mandate.templateId!=='appellate-mandate'||mandate.state!=='Issued'||mandate.supersededById||mandate.documentNumber!==a.mandateNumber||!mandate.sections?.s1?.includes(op.documentNumber))fail('The exact current issued appellate mandate is required.');
  const prepared=await prepareVerdictChange(tx,a,source,op,direction,{legacyMandateId:a.mandateId});
  return enterDirectedVerdict(tx,a,op,mandate,source,cfg,uid,prepared);
 }));

 // A sentencing reversal vacates the sentence, not the underlying conviction.
 async function prepareSentenceRemand(tx,a,source,op,{legacyMandateId=null}={}){
  checkDirectionOutcome(a,op);
  if(!['Criminal','Municipal'].includes(source.type)||!['district','municipal'].includes(source.courtId))fail('A sentencing remand requires a trial criminal or municipal case.');
  if(legacyMandateId&&(source.remandMandateId!==legacyMandateId||source.remandFromId!==a.caseId||source.status==='Closed'))fail('The originating case is no longer open under this mandate.');
  const [records,obligations,appeals,certified]=await Promise.all([tx.get(query('caseDocuments',source.number)),tx.get(query('complianceItems',source.number)),tx.get(db.collection('appeals').where('sourceCaseId','==',source.number)),tx.get(db.collection('appealRecordItems').where('appealId','==',a.caseId))]);
  const current=records.docs.map(x=>({...x.data(),id:x.id})).filter(d=>d.state==='Issued'&&!d.supersededById);
  const sentences=current.filter(d=>d.templateId==='sentencing'),verdicts=current.filter(d=>d.templateId==='criminal-verdict');
  const prior=sentences.find(d=>d.id===a.sourceDecisionId);
  if(sentences.length!==1||!prior||prior.documentNumber!==a.sourceDecisionNumber||prior.version!==a.sourceDecisionVersion)fail('The reversed sentence is no longer the exact current issued sentence.');
  if(verdicts.length!==1||!requiresSentencing(verdicts[0].disposition)||!referencesVerdict(prior,verdicts[0]))fail('A single controlling conviction linked to the reversed sentence is required.');
  const verdict=verdicts[0];
  if(![prior,verdict].every(d=>certified.docs.some(x=>x.data().collection==='caseDocuments'&&x.data().sourceId===d.id&&x.data().version===d.version)))fail('The conviction or sentence has changed since the certified appellate record.');
  if(current.some(x=>x.templateId==='judgment'))fail('Resolve any competing issued judgment before resentencing.');
  if(appeals.docs.some(x=>x.id!==a.caseId&&x.data().stage!=='Mandate issued'))fail('Resolve the other active appeal of this case first.');
  if(obligations.docs.some(x=>x.data().orderId===prior.id&&!['Satisfied','Waived'].includes(x.data().status)))fail('Resolve outstanding compliance obligations under the reversed sentence first.');
  return {prior,verdict};
 }
 function enterSentenceRemand(tx,a,mandate,source,cfg,uid,{prior,verdict}){
  const day=cfg.simulationDate,author=mandate.signature?.name;
  if(!author||!mandate.signature?.date||mandate.signature.revision!==mandate.revision)fail('The controlling mandate must have its recorded simulated judicial signature.');
  const old={...prior,version:prior.version+1,updatedDate:day,supersededById:mandate.id,supersededByMandateId:mandate.id};
  const {id,...fields}=old;
  tx.update(ref('caseDocuments',id),{...fields,updatedAt:now()});
  saveRevision(tx,old,'Sentence set aside by appellate mandate',day,author,mandate.documentNumber);
  const remand={appealId:a.caseId,mandateId:mandate.id,mandateNumber:mandate.documentNumber,priorSentenceId:prior.id,priorSentenceNumber:prior.documentNumber,verdictId:verdict.id,verdictNumber:verdict.documentNumber,date:day};
  tx.update(ref('appeals',a.caseId),{sentenceImplementation:remand});
  tx.update(ref('cases',source.number),{status:'Under advisement',updatedDate:day,updatedAt:now(),closedDate:null,closingDecisionId:null,closingDecisionNumber:null,remandFromId:a.caseId,remandMandateId:mandate.id,sentenceRemand:remand,awaitingSentencing:true});
  const detail='Sentence '+prior.documentNumber+' set aside by mandate '+mandate.documentNumber+'. Verdict '+verdict.documentNumber+' remains controlling. The originating court must enter a new sentence.';
  clerk(tx,source.number,day,'Sentence set aside on appeal',detail);
  audit(tx,uid,day,'Sentence reversed by appellate mandate',detail,source.number);
  notice(tx,day,'Resentencing required: '+source.number,detail,source.number);
  return {caseId:source.number,verdictId:verdict.id,awaitingSentencing:true};
 }
 const applyIssuedSentenceMandate=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(data.confirm!==true)invalid('Confirm that the issued mandate requires a new sentence.');
  if(a.sentenceImplementation)return {caseId:a.sourceCaseId,verdictId:a.sentenceImplementation.verdictId,awaitingSentencing:true};
  if(a.stage!=='Mandate issued'||!a.mandateId||!a.opinionId)fail('Issue the appellate mandate before implementing resentencing.');
  const [source,op,stored]=await Promise.all([read(tx,'cases',a.sourceCaseId),read(tx,'caseDocuments',a.opinionId),read(tx,'caseDocuments',a.mandateId)]);
  const mandate={...stored,id:a.mandateId};
  if(mandate.caseId!==id||mandate.templateId!=='appellate-mandate'||mandate.state!=='Issued'||mandate.supersededById||mandate.documentNumber!==a.mandateNumber||!mandate.sections?.s1?.includes(op.documentNumber))fail('The exact current issued mandate is required.');
  const prepared=await prepareSentenceRemand(tx,a,source,op,{legacyMandateId:a.mandateId});
  return enterSentenceRemand(tx,a,mandate,source,cfg,uid,prepared);
 }));
 // A reversing mandate concerning the whole-case dismissal nullifies the order,
 // not the historical record. The trial court can decide the returned matter.
 async function prepareDismissalReversal(tx,a,source,op,reviewed,{legacyMandateId=null}={}){
  checkDirectionOutcome(a,op);
  if(source.number!==a.sourceCaseId||!['district','municipal'].includes(source.courtId))fail('Use a direct appeal of a trial dismissal.');
  if(legacyMandateId&&(source.remandMandateId!==legacyMandateId||source.remandFromId!==a.caseId||source.status==='Closed'))fail('The originating case is no longer open under this mandate. Review later proceedings first.');
  if(reviewed.caseId!==source.number||reviewed.templateId!=='case-dismissal'||reviewed.state!=='Issued'||reviewed.supersededById||reviewed.documentNumber!==a.sourceDecisionNumber||reviewed.version!==a.sourceDecisionVersion)fail('The appealed dismissal is no longer the exact current issued order.');
  const [records,certified,appeals,hearings]=await Promise.all([tx.get(query('caseDocuments',source.number)),tx.get(db.collection('appealRecordItems').where('appealId','==',a.caseId)),tx.get(db.collection('appeals').where('sourceCaseId','==',source.number)),tx.get(query('hearings',source.number))]);
  if(hearings.docs.some(x=>x.data().state!=='Concluded'))fail('Conclude any active courtroom session before implementing this dismissal mandate.');
  if(records.docs.some(x=>x.id!==a.sourceDecisionId&&x.data().state==='Issued'&&!x.data().supersededById&&TRIAL_ENDING_TEMPLATES.includes(x.data().templateId)))fail('A competing trial decision exists. Review the originating record before reversing the dismissal.');
  if(!certified.docs.some(x=>x.data().collection==='caseDocuments'&&x.data().sourceId===a.sourceDecisionId&&x.data().version===reviewed.version))fail('The dismissal does not match the certified appellate record.');
  if(appeals.docs.some(x=>x.id!==a.caseId&&x.data().stage!=='Mandate issued'))fail('Resolve the other active appeal before reversing the dismissal.');
  return {...reviewed,id:a.sourceDecisionId};
 }
 function enterDismissalReversal(tx,a,mandate,source,cfg,uid,prior){
  const day=cfg.simulationDate,author=mandate.signature?.name;
  if(!author||!mandate.signature?.date||mandate.signature.revision!==mandate.revision)fail('The controlling mandate must have its recorded simulated judicial signature.');
  const old={...prior,version:prior.version+1,updatedDate:day,supersededById:mandate.id,supersededByMandateId:mandate.id};
  const {id,...fields}=old;
  tx.update(ref('caseDocuments',id),{...fields,updatedAt:now()});saveRevision(tx,old,'Dismissal set aside by appellate mandate',day,author,mandate.documentNumber);
  const detail='Dismissal '+prior.documentNumber+' set aside by mandate '+mandate.documentNumber+'. The originating case is reopened for further proceedings; no verdict or sentence is entered.';
  const effect={appealId:a.caseId,mandateId:mandate.id,mandateNumber:mandate.documentNumber,priorDismissalId:prior.id,priorDismissalNumber:prior.documentNumber,date:day};
  tx.update(ref('appeals',a.caseId),{dismissalImplementation:effect});
  tx.update(ref('cases',source.number),{status:'Under advisement',awaitingSentencing:false,updatedDate:day,updatedAt:now(),closedDate:null,closingDecisionId:null,closingDecisionNumber:null,remandFromId:a.caseId,remandMandateId:mandate.id});
  clerk(tx,source.number,day,'Dismissal set aside on appeal',detail);
  audit(tx,uid,day,'Dismissal set aside by appellate mandate',detail,source.number);
  notice(tx,day,'Dismissal set aside: '+source.number,detail,source.number);
  return {caseId:source.number,awaitingSentencing:false};
 }
 // An ambiguous disposition (e.g. Modified) does not by itself vacate a dismissal.
 // The player confirms the precise effect of the fictional opinion or existing mandate.
 const configureDismissalReopen=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(a.stage!=='Opinion issued'||!a.opinionId||a.mandateId)fail('Record the dismissal direction before issuing the mandate.');
  if(data.clear===true){tx.update(ref('appeals',id),{dismissalReopen:false});return {ok:true};}
  if(data.confirm!==true)invalid('Confirm that the appellate opinion sets aside the dismissal.');
  if(a.verdictDirective)fail('Clear the binding verdict direction before recording a reopening direction.');
  const [source,op,prior]=await Promise.all([read(tx,'cases',a.sourceCaseId),read(tx,'caseDocuments',a.opinionId),read(tx,'caseDocuments',a.sourceDecisionId)]);
  await prepareDismissalReversal(tx,a,source,op,prior);
  tx.update(ref('appeals',id),{dismissalReopen:true});
  audit(tx,uid,cfg.simulationDate,'Dismissal reopening direction recorded',a.sourceDecisionNumber,id);
  return {ok:true};
 }));
 const applyIssuedDismissalMandate=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(data.confirm!==true)invalid('Confirm that the issued mandate sets aside the dismissal.');
  if(a.verdictImplementation)fail('A replacement verdict has already been entered under this mandate.');
  if(a.dismissalImplementation)return {caseId:a.sourceCaseId,awaitingSentencing:false};
  if(a.stage!=='Mandate issued'||!a.mandateId||!a.opinionId)fail('Issue the appellate mandate first.');
  const [source,op,stored,prior]=await Promise.all([read(tx,'cases',a.sourceCaseId),read(tx,'caseDocuments',a.opinionId),read(tx,'caseDocuments',a.mandateId),read(tx,'caseDocuments',a.sourceDecisionId)]);
  const mandate={...stored,id:a.mandateId};
  if(mandate.caseId!==id||mandate.templateId!=='appellate-mandate'||mandate.state!=='Issued'||mandate.supersededById||mandate.documentNumber!==a.mandateNumber||!mandate.sections?.s1?.includes(op.documentNumber))fail('The exact current issued mandate is required.');
  const prepared=await prepareDismissalReversal(tx,a,source,op,prior,{legacyMandateId:a.mandateId});
  return enterDismissalReversal(tx,a,mandate,source,cfg,uid,prepared);
 }));
 // Explicit hierarchy directions may be configured before publication or applied to an exact legacy signed mandate.
 const configureHierarchyDirection=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(a.stage!=='Opinion issued'||!a.opinionId||a.mandateId)fail('Configure the hierarchy direction after opinion issuance and before issuing the mandate.');
  if(data.clear===true){tx.update(ref('appeals',id),{hierarchyDirective:null});return {ok:true};}
  if(data.confirm!==true)invalid('Confirm the exact effect directed by the issued opinion.');
  const op={...await read(tx,'caseDocuments',a.opinionId),id:a.opinionId};
  const plan=await hierarchy.prepare(tx,a,op,data);
  tx.update(ref('appeals',id),{hierarchyDirective:plan.directive});audit(tx,uid,cfg.simulationDate,'Hierarchy direction recorded',hierarchyText(plan.directive),id);return {ok:true};
 }));
 const applyIssuedHierarchyMandate=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(data.confirm!==true)invalid('Confirm the exact effect directed by the issued mandate.');
  if(a.hierarchyImplementation){
   if(a.hierarchyImplementation.effect!==data.effect||a.hierarchyDirective?.details!==data.details||a.hierarchyDirective?.disposition!==(data.disposition||''))fail('This mandate already has an implemented hierarchy direction.');
   return {...a.hierarchyImplementation,caseId:a.hierarchyImplementation.effect==='Return to Court of Appeals'?a.hierarchyImplementation.intermediateCaseId:a.hierarchyImplementation.rootCaseId};
  }
  if(a.stage!=='Mandate issued'||!a.mandateId||!a.opinionId)fail('Issue the controlling mandate first.');
  const [op0,m0]=await Promise.all([read(tx,'caseDocuments',a.opinionId),read(tx,'caseDocuments',a.mandateId)]);
  const op={...op0,id:a.opinionId},mandate={...m0,id:a.mandateId};hierarchy.validateMandate(a,op,mandate);
  const plan=await hierarchy.prepare(tx,a,op,data,{legacy:true});
  return hierarchy.apply(tx,plan,mandate,cfg,uid);
 }));
 // Read all dependencies before any general document lifecycle writes.
 async function preparePublication(tx,d,c,cfg){
  if(!APPEAL_TEMPLATES.includes(d.templateId))return null;
  if(!c.appealId||c.type!=='Appeal')fail('Use a registered appellate case.');
  const a=await read(tx,'appeals',c.number);
  if(d.supersedesId)fail('Appellate instruments cannot be silently amended.');
  if(d.templateId==='appellate-brief'){
   if(stageBrief(a)!==d.authorRole)fail('This filing party is not due to brief the appeal.');
   return {a};
  }
  if(d.templateId==='appellate-opinion'){
   if(a.stage!=='Submitted'||!a.majorityDisposition||a.majorityDisposition!==d.disposition)fail('Submit the appeal and record a matching majority vote before issuing an opinion.');
   if(d.signature?.name!==a.panel[0]||d.author!==a.panel[0])fail('The assigned panel author must sign the opinion.');
   input(()=>validateReviewedOpinion(a,d));
   return {a};
  }
  if(a.stage!=='Opinion issued'||!a.opinionId||a.publication==='Undecided')fail('Issue the opinion and designate its publication before issuing the mandate.');
  const [op,source,dockets,docs,offers,deadlines]=await Promise.all([read(tx,'caseDocuments',a.opinionId),read(tx,'cases',a.sourceCaseId),tx.get(query('dockets',c.number)),tx.get(query('caseDocuments',c.number)),tx.get(query('caseOffers',c.number)),tx.get(query('caseDeadlines',c.number))]);
  if(op.state!=='Issued'||op.supersededById||!d.sections.s1.includes(op.documentNumber))fail('Identify the exact issued opinion number in the mandate.');
  if(dockets.docs.some(x=>x.data().status==='Scheduled')||docs.docs.some(x=>isPendingMotion(x.data()))||offers.docs.some(x=>x.data().status==='Pending'))fail('Resolve pending appellate proceedings, motions and proposals before the mandate.');
  if(a.panel.some(n=>n!==a.panel[0]&&a.votes[n]!==a.majorityDisposition&&!a.separateOpinions.some(s=>s.judge===n)))fail('Enter dissenting opinions for the recorded dissenting panel members first.');
  let hierarchyPlan=null,underlying=null;
  const needsHierarchy=a.hierarchyParent||source.type==='Appeal'&&hierarchyChangingOutcomes.includes(op.disposition);
  if(needsHierarchy){
   if(!a.hierarchyDirective)fail('Record the hierarchy direction before issuing this mandate.');
   if(!d.sections?.s3?.includes(hierarchyText(a.hierarchyDirective)))fail('Include the exact recorded binding hierarchy direction in the operative mandate.');
   hierarchyPlan=await hierarchy.prepare(tx,a,{...op,id:a.opinionId},a.hierarchyDirective);
  }
  let verdictChange=null;
  if(!hierarchyPlan&&a.verdictDirective){
   if(!d.sections?.s3?.includes(verdictDirectiveText(a.verdictDirective,source.number)))fail('The operative mandate must include the exact recorded binding verdict direction. Return to draft and copy the direction from the Appeals workspace.');
   verdictChange=await prepareVerdictChange(tx,a,source,op,a.verdictDirective);
  }
  let sentenceRemand=null,dismissalReversal=null;
  if(!hierarchyPlan&&!verdictChange&&(op.disposition==='Reversed'||a.dismissalReopen)&&source.type!=='Appeal'){
   const reviewed=await read(tx,'caseDocuments',a.sourceDecisionId);
   if(op.disposition==='Reversed'&&reviewed.templateId==='sentencing'&&['Criminal','Municipal'].includes(source.type))sentenceRemand=await prepareSentenceRemand(tx,a,source,op);
   if(reviewed.templateId==='case-dismissal'){
    if(a.dismissalReopen&&!d.sections?.s3?.includes(dismissalReopenText(a.sourceDecisionNumber,source.number)))fail('The operative mandate must include the recorded binding dismissal direction.');
    dismissalReversal=await prepareDismissalReversal(tx,a,source,op,reviewed);
   }else if(a.dismissalReopen)fail('The reopening direction requires an appealed dismissal.');
  }
  return {a,op,source,deadlines,underlying,verdictChange,sentenceRemand,dismissalReversal,hierarchyPlan};
 }
 function applyPublication(tx,d,c,cfg,uid,p){
  if(!p)return;const {a,op,source,deadlines,underlying,verdictChange,sentenceRemand,dismissalReversal,hierarchyPlan}=p,id=c.number,day=cfg.simulationDate;
  if(d.templateId==='appellate-brief'){advanceBrief(tx,a,id,d,day);return;}
  if(d.templateId==='appellate-opinion'){
   tx.update(ref('appeals',id),{stage:'Opinion issued',opinionId:d.id,opinionNumber:d.documentNumber,outcome:d.disposition,opinionDate:day});
   notice(tx,day,'Appellate decision issued',d.disposition+' · Publication and mandate pending.',id);return;
  }
  const further=['Reversed','Remanded','Affirmed in part','Modified'].includes(op.disposition);
  tx.update(ref('appeals',id),{stage:'Mandate issued',mandateId:d.id,mandateDate:day,mandateNumber:d.documentNumber});
  tx.update(ref('cases',id),{status:'Closed',updatedDate:day,closedDate:day,closingDecisionId:d.id,closingDecisionNumber:d.documentNumber});
  tx.create(db.collection('caseClosures').doc(),{caseId:id,decisionId:d.id,decisionNumber:d.documentNumber,decisionVersion:d.version,reason:'Appellate mandate issued: '+op.disposition,date:day,judgeName:c.assignedJudgeName||cfg.judgeName,createdAt:now()});
  clerk(tx,id,day,'Certificate of appellate case closure','Mandate '+d.documentNumber+' · '+op.disposition+' · Transmitted to '+a.sourceCaseId+'.');
  for(const x of deadlines.docs)if(['Open','Overdue'].includes(x.data().status))tx.update(x.ref,{status:'Cancelled',reason:'Mandate issued.',resolvedDate:day});
  const body=id+' · '+op.documentNumber+' · '+op.disposition+'\n'+d.body+'\nOriginal instruments are retained. '+(verdictChange?'Binding verdict direction implemented in the originating record.':dismissalReversal?'Dismissal set aside; the originating case is reopened.':further?'Further proceedings required; review the instructions before issuing any new judgment.':'No automatic change to originating disposition.');
  clerk(tx,a.sourceCaseId,day,'Mandate received: '+op.disposition,body);
  if(further&&!hierarchyPlan){
   tx.update(ref('cases',a.sourceCaseId),{status:'Under advisement',updatedDate:day,closedDate:null,closingDecisionId:null,closingDecisionNumber:null,remandFromId:id,remandMandateId:d.id});
   // A higher-court remand is a new review cycle, not a deletion of the original appeal history.
   if(underlying)tx.update(ref('appeals',source.number),{higherReview:{caseId:id,mandateId:d.id,outcome:op.disposition,date:day}});
  }
  audit(tx,uid,day,'Mandate transmitted',d.documentNumber+' · '+op.disposition,a.sourceCaseId);
  notice(tx,day,'Appellate mandate received',body.slice(0,2500),a.sourceCaseId);
  if(hierarchyPlan)return hierarchy.apply(tx,hierarchyPlan,d,cfg,uid);
  if(verdictChange)return enterDirectedVerdict(tx,a,op,d,source,cfg,uid,verdictChange);
  if(sentenceRemand)return enterSentenceRemand(tx,a,d,source,cfg,uid,sentenceRemand);
  if(dismissalReversal)return enterDismissalReversal(tx,a,d,source,cfg,uid,dismissalReversal);
 }
 const issueSeparateOpinion=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),day=cfg.simulationDate,id=identifier(data.caseId),[a,c]=await Promise.all([read(tx,'appeals',id),read(tx,'cases',id)]);
  if(a.stage!=='Opinion issued'||!a.panel.slice(1).includes(data.judge)||a.separateOpinions.some(x=>x.judge===data.judge))fail('Choose an available non-author panel member after issuance of the majority opinion.');
  const dissent=a.votes[data.judge]!==a.majorityDisposition,t=templateFor(dissent?'appellate-dissent':'appellate-concurrence');
  if(data.confirm!==true)invalid('Confirm the separate opinion.');
  const text=input(()=>bounded(data.analysis,'Separate analysis',12000)),result=input(()=>bounded(data.result,'Proposed disposition',3000));
  const d=instrument(tx,c,cfg,id+'-separate-'+(a.reviewCycle?'cycle-'+a.reviewCycle+'-':'')+a.panel.indexOf(data.judge),t,{title:t.title+' of '+data.judge,sections:{s1:a.opinionNumber,s2:text,s3:result},authorRole:'judge'},day,data.judge,true);
  tx.update(ref('appeals',id),{separateOpinions:[...a.separateOpinions,{judge:data.judge,type:dissent?'Dissent':'Concurrence',documentId:d.id}]});
  audit(tx,uid,day,'Separate appellate opinion issued',d.documentNumber+' · '+data.judge,id);return {documentId:d.id};
 }));
 const designatePublication=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),day=cfg.simulationDate,id=identifier(data.caseId),a=await read(tx,'appeals',id);
  if(a.stage!=='Opinion issued'||a.publication!=='Undecided')fail('Publication must be designated once, after the opinion and before mandate.');
  if(!['Published','Unpublished'].includes(data.publication))invalid('Choose a publication designation.');
  const op=await read(tx,'caseDocuments',a.opinionId);
  if(data.publication==='Published'){
   if(op.sealed)fail('A sealed opinion cannot be designated as published precedent.');
   const holding=input(()=>bounded(data.holding,'Headnote and holding',6000)),seq=cfg.nextPrecedentSequence??1,citation=day.slice(0,4)+' AQ '+String(seq).padStart(3,'0');
   tx.create(ref('precedents',a.reviewCycle?id+'-cycle-'+a.reviewCycle:id),{caseId:id,courtId:a.courtId,title:op.title,caption:a.appellant+' v. '+a.respondent,citation,sequence:seq,holding,opinionId:a.opinionId,opinionNumber:op.documentNumber,outcome:a.outcome,date:day,authorityStatus:'Current',scope:a.courtId==='supreme'?'Binding on lower courts':'Binding on trial courts; persuasive elsewhere',history:[]});
   tx.update(configRef,{nextPrecedentSequence:seq+1});
  }
  tx.update(ref('appeals',id),{publication:data.publication});clerk(tx,id,day,'Publication designation',data.publication+' · '+op.documentNumber);
  audit(tx,uid,day,'Opinion publication designated',data.publication,id);return {ok:true};
 }));
 const treatPrecedent=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),id=identifier(data.precedentId),by=identifier(data.byId),[p,a]=await Promise.all([read(tx,'precedents',id),read(tx,'precedents',by)]);
  if(id===by||a.date<p.date||((a.sequence??0)<=(p.sequence??0))||a.authorityStatus!=='Current'||p.authorityStatus!=='Current'||!['Distinguished','Overruled'].includes(data.treatment))fail('Select a later current published opinion and valid treatment.');
  if(data.treatment==='Overruled'&&!(a.courtId==='supreme'||p.courtId===a.courtId))fail('A lower court cannot overrule higher authority.');
  const reason=input(()=>bounded(data.reason,'Treatment analysis',3000));if(p.history.length>=50)fail('Treatment history limit reached.');
  if(p.history.some(x=>x.byId===by&&x.treatment===data.treatment))fail('Treatment already recorded.');
  tx.update(ref('precedents',id),{authorityStatus:data.treatment==='Overruled'?'Overruled':'Current',history:[...p.history,{byId:by,citation:a.citation,treatment:data.treatment,reason,date:cfg.simulationDate}]});
  audit(tx,uid,cfg.simulationDate,'Precedent '+data.treatment,p.citation+' · by '+a.citation,id);return {ok:true};
 }));
 const recordJudicialAppointment=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),day=cfg.simulationDate;
  if(!['district','municipal','appeals','supreme'].includes(data.courtId))invalid('Select a court.');
  const reason=input(()=>bounded(data.reason,'Appointment instrument and qualifications',6000));
  const title={district:'District Judge',municipal:'Municipal Judge',appeals:'Appellate Justice',supreme:'Supreme Court Justice'}[data.courtId];
  tx.create(db.collection('judicialAppointments').doc(),{judgeName:cfg.judgeName,courtId:data.courtId,title,date:day,reason,previousTitle:cfg.judicialTitle||'Presiding Judge',createdAt:now()});
  tx.update(configRef,{judicialTitle:title,judicialCourtId:data.courtId});audit(tx,uid,day,'Judicial appointment entered',title+' · '+reason);return {ok:true};
 }));
 const reassignJudicialCase=signed(async(data,uid)=>db.runTransaction(async tx=>{
  const cfg=await context(tx,uid),day=cfg.simulationDate,id=identifier(data.caseId),c=await read(tx,'cases',id);
  if(c.status==='Closed')fail('The case is closed.');
  const hearings=await tx.get(query('hearings',id));
  if(hearings.docs.some(h=>h.data().state!=='Concluded'))fail('Conclude existing hearings before changing the assignment.');
  const reason=input(()=>bounded(data.reason,'Recusal or reassignment findings',6000)),prior=c.assignedJudgeName||cfg.judgeName;
  let next;
  if(c.appealId){const a=await read(tx,'appeals',id);if(!['Opening brief','Response brief','Ready for submission','Submitted'].includes(a.stage))fail('Panel assignments cannot change after opinion issuance.');
   next=(APPELLATE_JUDGES[a.courtId]||[]).find(n=>!a.panel.includes(n)&&n!==a.sourceDecisionAuthor&&n!==cfg.judgeName);if(!next)fail('No available alternate judge.');
   tx.update(ref('appeals',id),{panel:[next,...a.panel.slice(1)],votes:{},majorityDisposition:null,panelVersion:(a.panelVersion||0)+1});
  }else{next=input(()=>bounded(data.replacement,'Replacement fictional judge',100));if(next.toLowerCase()===prior.toLowerCase())fail('Assign a different fictional judge.');}
  tx.update(ref('cases',id),{assignedJudgeName:next,updatedDate:day});tx.create(db.collection('judicialAssignments').doc(),{caseId:id,previousJudge:prior,assignedJudge:next,reason,date:day,createdAt:now()});
  clerk(tx,id,day,'Judicial recusal and reassignment',prior+' → '+next+'\n'+reason);audit(tx,uid,day,'Judicial assignment changed',prior+' → '+next,id);return {ok:true};
 }));
 return {fileAppeal,recoverCapitalAppeal,prepareCapitalAppeal,applyRegistration,generateAppellateBrief,submitAppeal,recordPanelVotes,recordAppealReview,issueSeparateOpinion,designatePublication,treatPrecedent,recordJudicialAppointment,reassignJudicialCase,configureVerdictDirection,applyIssuedVerdictMandate,applyIssuedSentenceMandate,configureDismissalReopen,applyIssuedDismissalMandate,configureHierarchyDirection,applyIssuedHierarchyMandate,preparePublication,applyPublication,processDue};
}
