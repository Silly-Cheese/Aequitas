// Integration test for an ISOLATED demo project only. Never run against production.
// Run with emulators:exec and OWNER_UID=emulator-owner (see README).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInWithEmailAndPassword} from 'firebase/auth';
import {getFirestore,connectFirestoreEmulator,doc,getDoc,getDocs,collection,setDoc,query,where} from 'firebase/firestore';
import {getFunctions,connectFunctionsEmulator,httpsCallable} from 'firebase/functions';
import {opinionSections} from '../functions/src/appellateReview.js';
import {hierarchyScope,hierarchyText} from '../functions/src/hierarchyPlan.js';
import {SPECIAL_SENTENCE_CONFIRMATION,sentenceDispositionLine,controllingCustodyLine} from '../functions/src/trialDecisions.js';
import {sourceLine,validateAwards,awardText} from '../functions/src/reliefOrders.js';
import {templateFor} from '../functions/src/paperwork.js';
import {verdictDirectiveText,sentencingVerdictReference} from '../functions/src/verdictMandate.js';
const projectId='demo-aequitas';
assert.ok(process.env.FIRESTORE_EMULATOR_HOST&&process.env.FIREBASE_AUTH_EMULATOR_HOST,'Emulators are required; no production fallback.');
assert.equal(process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT||projectId,projectId,'Only demo-aequitas is permitted.');
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const adminApp=require('firebase-admin/app').initializeApp({projectId},'demo-test');
const adminAuth=require('firebase-admin/auth').getAuth(adminApp);
const clients=[];
const cfg={apiKey:'demo-key',projectId,authDomain:projectId+'.firebaseapp.com'};
const password='test-pass-local-only';
async function client(uid){
  const app=initializeApp(cfg,uid||'anonymous');clients.push(app);
  const auth=getAuth(app),firestore=getFirestore(app),functions=getFunctions(app,'us-central1');
  connectAuthEmulator(auth,'http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST,{disableWarnings:true});
  const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');connectFirestoreEmulator(firestore,host,Number(port));
  connectFunctionsEmulator(functions,'127.0.0.1',5001);
  if(uid){const email=uid+'@example.test';await adminAuth.createUser({uid,email,password});await signInWithEmailAndPassword(auth,email,password);}
  return {db:firestore,call:async(name,data={})=>(await httpsCallable(functions,name)(data)).data};
}
try{
 const anon=await client(),other=await client('other-user'),owner=await client('emulator-owner');
 await assert.rejects(anon.call('session'));await assert.rejects(other.call('session'));
 await assert.rejects(other.call('initializeInstitution',{judgeName:'Other'}));
 assert.equal((await owner.call('session')).initialized,false);
 assert.equal((await owner.call('initializeInstitution',{judgeName:'Demo Judge'})).created,true);
 assert.equal((await owner.call('initializeInstitution',{judgeName:'Demo Judge'})).created,false);
 assert.equal((await getDocs(collection(owner.db,'courts'))).size,4);
 await assert.rejects(getDocs(collection(other.db,'caseDocuments')));
 await assert.rejects(setDoc(doc(owner.db,'system','owner'),{uid:'other-user'}));
 const motions=await getDocs(query(collection(owner.db,'caseDocuments'),where('motionStatus','==','Pending')));
 assert.equal(motions.size,2);
 const m=motions.docs[0],caseId=m.data().caseId,t=templateFor('motion-ruling');
 const make=(t,title=t.title)=>({title,sections:Object.fromEntries(t.sections.map(s=>[s.key,'Test text for '+s.label])),authorRole:'partyB',disposition:t.dispositions?.[0]||''});
 const payload={...make(t),caseId,templateId:t.id,relatedDocumentId:m.id,requestId:'demo-ruling-request-001'};
 const created=await owner.call('createFormalDocument',payload);
 assert.equal(created.version,1);assert.equal((await owner.call('createFormalDocument',payload)).id,created.id);
 await assert.rejects(owner.call('transitionFormalDocument',{id:created.id,version:1,action:'publish',confirm:true}));
 await owner.call('saveFormalDraft',{...payload,id:created.id,version:1,title:'Revised test ruling'});
 await assert.rejects(owner.call('saveFormalDraft',{...payload,id:created.id,version:1}));
 await owner.call('transitionFormalDocument',{id:created.id,version:2,action:'sign',confirm:true});
 await owner.call('transitionFormalDocument',{id:created.id,version:3,action:'publish',confirm:true});
 const issued=(await getDoc(doc(owner.db,'caseDocuments',created.id))).data();
 assert.equal(issued.state,'Issued');assert.equal(issued.title,'Revised test ruling');
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',m.id))).data().motionStatus,'Granted');
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',m.id))).data().rulingId,created.id);
 assert.equal((await getDocs(query(collection(owner.db,'documentRevisions'),where('documentId','==',created.id)))).size,4);
 await assert.rejects(owner.call('saveFormalDraft',{...payload,id:created.id,version:4}));
 await assert.rejects(setDoc(doc(owner.db,'caseDocuments',created.id),{title:'tampered'},{merge:true}));
 await owner.call('transitionFormalDocument',{id:created.id,version:4,action:'seal',reason:'Demo seal'});
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',created.id))).data().sealed,true);
 await assert.rejects(getDoc(doc(other.db,'caseDocuments',created.id)));
 const jt=templateFor('judgment'),j=await owner.call('createFormalDocument',{...make(jt),caseId,templateId:jt.id,requestId:'demo-judgment-request-001'});
 await owner.call('transitionFormalDocument',{id:j.id,version:1,action:'sign',confirm:true});
 await owner.call('transitionFormalDocument',{id:j.id,version:2,action:'publish',confirm:true});
 const amendment=await owner.call('createFormalDocument',{...make(jt,'Amended judgment'),caseId,templateId:jt.id,supersedesId:j.id,requestId:'demo-amendment-request-001'});
 await owner.call('transitionFormalDocument',{id:amendment.id,version:1,action:'sign',confirm:true});
 await owner.call('transitionFormalDocument',{id:amendment.id,version:2,action:'publish',confirm:true});
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',j.id))).data().supersededById,amendment.id);
 const issuedFinal=(await getDoc(doc(owner.db,'caseDocuments',amendment.id))).data();
 const task=await owner.call('createChambersTask',{requestId:'demo-task-request-001',caseId,documentId:amendment.id,title:'Review judgment',detail:'Private work note.',priority:'Priority',dueDate:'2027-01-05'});
 assert.ok(task.taskId);await assert.rejects(other.call('resolveChambersTask',{taskId:task.taskId,status:'Completed',version:1,reason:'Unauthorized'}));
 await assert.rejects(getDoc(doc(other.db,'chambersTasks',task.taskId)));
 await assert.rejects(setDoc(doc(owner.db,'chambersTasks',task.taskId),{status:'Completed'},{merge:true}));
 await owner.call('resolveChambersTask',{taskId:task.taskId,status:'Completed',version:1,reason:'Reviewed.'});
 const obligation=await owner.call('createComplianceItem',{requestId:'demo-obligation-request-001',caseId,orderId:amendment.id,title:'Submit report',terms:'Submit fictional proof of satisfaction',responsible:'partyB',dueDate:'2027-01-15'});
 await assert.rejects(owner.call('reviewComplianceItem',{itemId:obligation.itemId,version:1,action:'Stayed',reason:'No supporting instrument'}));
 await owner.call('reviewComplianceItem',{itemId:obligation.itemId,version:1,action:'Satisfied',reason:'Reviewed proof.'});
 assert.equal((await getDoc(doc(owner.db,'complianceItems',obligation.itemId))).data().status,'Satisfied');
 await assert.rejects(getDocs(collection(other.db,'complianceItems')));
 const appeal=await owner.call('fileAppeal',{caseId,decisionId:amendment.id,side:'partyB',issueList:[{question:'Review the legal conclusion.',standard:'De novo',relief:'Affirm or remand as appropriate.'},{question:'Review the factual findings.',standard:'Clear error',relief:'Retain supported findings.'}]});
 assert.ok(appeal.caseId);await assert.rejects(getDocs(collection(other.db,'appealRecordItems')));
 await owner.call('generateAppellateBrief',{caseId:appeal.caseId,expectedStage:'Opening brief'});await owner.call('generateAppellateBrief',{caseId:appeal.caseId,expectedStage:'Response brief'});
 await owner.call('submitAppeal',{caseId:appeal.caseId,note:'Submitted after argument.',submissionMode:'Oral argument',questions:[{issueNumber:1,question:'What supports the legal conclusion?',appellant:'The court should review the rule.',respondent:'The rule supports the judgment.'}]});
 const submitted=(await getDoc(doc(owner.db,'appeals',appeal.caseId))).data();
 assert.equal(submitted.submissionMode,'Oral argument');
 assert.match((await getDoc(doc(owner.db,'caseDocuments',submitted.argumentMinutesId))).data().body,/What supports the legal conclusion/);
 await owner.call('recordPanelVotes',{caseId:appeal.caseId,votes:['Affirmed','Affirmed','Affirmed'],expectedPanelVersion:0});
 const frozen=await getDocs(query(collection(owner.db,'appealRecordItems'),where('appealId','==',appeal.caseId)));
 const position=frozen.docs.find(d=>d.data().sourceId===amendment.id).data().position;
 const review={caseId:appeal.caseId,panelVersion:1,expectedReviewVersion:0,findings:[{number:1,result:'No error',reason:'The certified decision supports the legal conclusion.',references:[position]},{number:2,result:'No error',reason:'The factual findings support affirmation.',references:[position]}],overall:'Affirm the challenged judgment.'};
 await assert.rejects(other.call('recordAppealReview',review));
 await assert.rejects(owner.call('recordAppealReview',{...review,findings:[{...review.findings[0],references:[99999]},review.findings[1]]}));
 await owner.call('recordAppealReview',review);
 assert.equal((await getDoc(doc(owner.db,'appeals',appeal.caseId))).data().review.version,1);
 const structured=(await getDoc(doc(owner.db,'appeals',appeal.caseId))).data();
 const issue=async(tid,key,sections={},disposition='')=>{const t=templateFor(tid),draft=await owner.call('createFormalDocument',{...make(t),caseId:appeal.caseId,templateId:tid,requestId:key,sections:{...make(t).sections,...sections},disposition});await owner.call('transitionFormalDocument',{id:draft.id,version:1,action:'sign',confirm:true});await owner.call('transitionFormalDocument',{id:draft.id,version:2,action:'publish',confirm:true});return (await getDoc(doc(owner.db,'caseDocuments',draft.id))).data()};
 const opinion=await issue('appellate-opinion','demo-opinion-request-001',opinionSections(structured),'Affirmed');await owner.call('designatePublication',{caseId:appeal.caseId,publication:'Published',holding:'Fictional holding on the legal issue.'});
 await issue('appellate-mandate','demo-mandate-request-001',{s1:opinion.documentNumber});assert.equal((await getDoc(doc(owner.db,'cases',appeal.caseId))).data().status,'Closed');
 assert.ok((await getDocs(query(collection(owner.db,'caseClosures'),where('caseId','==',appeal.caseId)))).size===1);
 // Administrative resolution/case closure requires an issued concluding instrument.
 const scheduled=await getDocs(query(collection(owner.db,'dockets'),where('caseId','==',caseId)));
 for(const d of scheduled.docs)if(d.data().status==='Scheduled')await owner.call('resolveProceeding',{id:d.id,status:'Cancelled',reason:'Demo only; certify closure.'});
 await assert.rejects(owner.call('updateCaseStatus',{caseId,status:'Closed',reason:'Missing concluding instrument.'}));
 await owner.call('updateCaseStatus',{caseId,status:'Closed',reason:'Issued amended judgment resolves the matter.',closingDecisionId:amendment.id});
 assert.equal((await getDoc(doc(owner.db,'cases',caseId))).data().closingDecisionNumber,issuedFinal.documentNumber);
 assert.equal((await getDocs(query(collection(owner.db,'caseClosures'),where('caseId','==',caseId)))).size,1);
 // End-to-end new and previously issued verdict-changing mandates, owner-only.
 const issueIn=async(caseId,tid,key,sections={},disposition='')=>{
  const tm=templateFor(tid),draft=await owner.call('createFormalDocument',{...make(tm),caseId,templateId:tid,requestId:key,sections:{...make(tm).sections,...sections},disposition});
  await owner.call('transitionFormalDocument',{id:draft.id,version:1,action:'sign',confirm:true});
  const result=await owner.call('transitionFormalDocument',{id:draft.id,version:2,action:'publish',confirm:true});
  return {id:draft.id,doc:(await getDoc(doc(owner.db,'caseDocuments',draft.id))).data(),result};
 };
 // A whole-case dismissal has its own paperwork, closure and appeal-reversal lifecycle.
 const dismissedCase=(await owner.call('createCase',{type:'Criminal',courtId:'district',title:'State v. Dismissal demo',summary:'Fictional procedural dismissal.',partyA:'State',partyB:'Respondent',priority:'Standard'})).id;
 const competing=await owner.call('createFormalDocument',{...make(templateFor('criminal-verdict')),caseId:dismissedCase,templateId:'criminal-verdict',requestId:'demo-dismissal-competing-verdict',disposition:'Not guilty'});
 await owner.call('transitionFormalDocument',{id:competing.id,version:1,action:'sign',confirm:true});
 const dt=templateFor('case-dismissal'),dismissalSections={s1:'Procedural case record.',s2:'Procedural defect.',s3:'The record establishes the fictional grounds.',s4:'IT IS ORDERED that the entire '+dismissedCase+' is dismissed without prejudice.',s5:'Review closure.'};
 const mismatch=await owner.call('createFormalDocument',{...make(dt),caseId:dismissedCase,templateId:dt.id,requestId:'demo-dismissal-mismatched-draft',sections:dismissalSections,disposition:'Dismissed with prejudice'});
 await assert.rejects(owner.call('transitionFormalDocument',{id:mismatch.id,version:1,action:'sign',confirm:true}));
 const dismissal=await issueIn(dismissedCase,dt.id,'demo-dismissal-issued-order',dismissalSections,'Dismissed without prejudice');
 assert.equal((await getDoc(doc(owner.db,'cases',dismissedCase))).data().awaitingSentencing,false);
 await assert.rejects(owner.call('transitionFormalDocument',{id:competing.id,version:2,action:'publish',confirm:true}));
 await owner.call('updateCaseStatus',{caseId:dismissedCase,status:'Closed',reason:'Dismissal entered and reviewed.',closingDecisionId:dismissal.id});
 assert.equal((await getDoc(doc(owner.db,'cases',dismissedCase))).data().closingDecisionId,dismissal.id);
 const dismissalAppeal=await owner.call('fileAppeal',{caseId:dismissedCase,decisionId:dismissal.id,side:'partyA',standard:'De novo',issues:'Was dismissal justified?',relief:'Reverse dismissal and return for further proceedings.'});
 await owner.call('generateAppellateBrief',{caseId:dismissalAppeal.caseId});await owner.call('generateAppellateBrief',{caseId:dismissalAppeal.caseId});
 await owner.call('submitAppeal',{caseId:dismissalAppeal.caseId,note:'Submitted on both briefs.'});await owner.call('recordPanelVotes',{caseId:dismissalAppeal.caseId,votes:['Modified','Modified','Modified']});
 const dismissalOpinion=await issueIn(dismissalAppeal.caseId,'appellate-opinion','demo-dismissal-appeal-opinion',{s5:'Modify the ruling by setting aside dismissal and reopen the case.'},'Modified');
 await owner.call('designatePublication',{caseId:dismissalAppeal.caseId,publication:'Unpublished'});
 const dismissalMandate=await issueIn(dismissalAppeal.caseId,'appellate-mandate','demo-dismissal-appeal-mandate',{s1:dismissalOpinion.doc.documentNumber,s2:'Set aside the dismissal.',s3:'Set aside dismissal for further proceedings.'});
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',dismissal.id))).data().supersededById,undefined);
 await assert.rejects(owner.call('applyIssuedDismissalMandate',{caseId:dismissalAppeal.caseId,confirm:false}));
 const repaired=await owner.call('applyIssuedDismissalMandate',{caseId:dismissalAppeal.caseId,confirm:true});
 assert.deepEqual(await owner.call('applyIssuedDismissalMandate',{caseId:dismissalAppeal.caseId,confirm:true}),repaired);
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',dismissal.id))).data().supersededById,dismissalMandate.id);
 assert.equal((await getDoc(doc(owner.db,'cases',dismissedCase))).data().status,'Under advisement');
 const revivedVerdict=await issueIn(dismissedCase,'criminal-verdict','demo-dismissal-reopened-acquittal',{s1:'Controlling mandate: '+dismissalMandate.doc.documentNumber,s3:'Count 1 | Fictional charge | Not guilty'},'Not guilty');
 await owner.call('updateCaseStatus',{caseId:dismissedCase,status:'Closed',reason:'New acquittal entered under mandate.',closingDecisionId:revivedVerdict.id});
 // Ordinary mixed verdict must lead to a linked sentence, not an unrelated judgment.
 const ordinary=(await owner.call('createCase',{type:'Criminal',courtId:'district',title:'State v. Ordinary demo',summary:'Fictional multi-count case.',partyA:'State',partyB:'Respondent',priority:'Standard'})).id;
 const ordinaryVerdict=await issueIn(ordinary,'criminal-verdict','demo-ordinary-mixed-001',{s1:'Count 1: fictional charge; Count 2: fictional charge',s3:'Count 1 | First fictional charge | Guilty\nCount 2 | Second fictional charge | Not guilty'},'Mixed verdict');
 assert.equal((await getDoc(doc(owner.db,'cases',ordinary))).data().awaitingSentencing,true);
 const invalidDismissal=await owner.call('createFormalDocument',{...make(dt),caseId:ordinary,templateId:dt.id,requestId:'demo-dismissal-after-conviction',sections:{...dismissalSections,s4:'The case '+ordinary+' is dismissed without prejudice.'},disposition:'Dismissed without prejudice'});
 await assert.rejects(owner.call('transitionFormalDocument',{id:invalidDismissal.id,version:1,action:'sign',confirm:true}));
 const unrelated=await issueIn(ordinary,'judgment','demo-unrelated-judgment-001');
 await assert.rejects(owner.call('updateCaseStatus',{caseId:ordinary,status:'Closed',reason:'Premature',closingDecisionId:unrelated.id}));
 const ordinaryBad=await owner.call('createFormalDocument',{...make(templateFor('sentencing')),caseId:ordinary,templateId:'sentencing',requestId:'demo-ordinary-bad-sentence'});
 await assert.rejects(owner.call('transitionFormalDocument',{id:ordinaryBad.id,version:1,action:'sign',confirm:true}));
 const ordinarySentence=await issueIn(ordinary,'sentencing','demo-ordinary-sentence-001',{s1:'Controlling verdict: '+ordinaryVerdict.doc.documentNumber,s3:'Count 1: fictional supervision; Count 2 not sentenced.'});
 assert.equal((await getDoc(doc(owner.db,'cases',ordinary))).data().awaitingSentencing,false);
 await owner.call('updateCaseStatus',{caseId:ordinary,status:'Closed',reason:'Sentence issued',closingDecisionId:ordinarySentence.id});
 // A sentence-only reversal retains the conviction and immediately opens a new sentence.
 const sentenceCase=(await owner.call('createCase',{type:'Criminal',courtId:'district',title:'State v. Sentencing demo',summary:'Fictional sentence appeal.',partyA:'State',partyB:'Respondent',priority:'Standard'})).id;
 const sentenceVerdict=await issueIn(sentenceCase,'criminal-verdict','demo-sentence-source-verdict',{s1:'Count 1: fictional charge',s3:'Count 1 | Fictional charge | Guilty'},'Guilty');
 const specialSections=(kind,mandate='')=>{
  const label='Count 1: Fictional charge',line=controllingCustodyLine(kind);
  return {s1:'Controlling verdict: '+sentenceVerdict.doc.documentNumber+(mandate?' · Mandate '+mandate:'')+'\n'+label,s2:'Special sentencing authority and findings: The fictional record authorizes this particular disposition.',s3:label+'\nSentence type: '+kind+'\nFine: $0.00; restitution: $100.00.',s4:line+'\nReview the fictional judgment.'+(kind==='Death penalty'?'\nCapital review directions: Preserve the record for appellate review.':''),s5:sentenceDispositionLine(label,kind)+'\n'+line+'\n'+SPECIAL_SENTENCE_CONFIRMATION};
 };
 const capSections=specialSections('Death penalty');
 const incomplete=await owner.call('createFormalDocument',{...make(templateFor('sentencing')),caseId:sentenceCase,templateId:'sentencing',requestId:'demo-incomplete-capital-draft',sections:{...capSections,s4:controllingCustodyLine('Death penalty')}});
 await assert.rejects(owner.call('transitionFormalDocument',{id:incomplete.id,version:1,action:'sign',confirm:true}),/capital-case review/);
 const appealedSentence=await issueIn(sentenceCase,'sentencing','demo-sentence-source-order',capSections);
 assert.match(appealedSentence.doc.body,/Death penalty/);
 const sentenceAppeal=appealedSentence.result.capitalAppeal;
 assert.ok(sentenceAppeal?.caseId);assert.equal(sentenceAppeal.created,true);
 const registered=(await getDoc(doc(owner.db,'appeals',sentenceAppeal.caseId))).data();
 assert.equal(registered.mandatoryCapitalReview,true);assert.equal(registered.registrationMode,'Automatic at issuance');assert.equal(registered.sourceDecisionId,appealedSentence.id);assert.equal(registered.sourceDecisionVersion,appealedSentence.doc.version);
 assert.equal((await getDoc(doc(owner.db,'cases',sentenceAppeal.caseId))).data().priority,'Urgent');
 const capitalRecord=await getDocs(query(collection(owner.db,'appealRecordItems'),where('appealId','==',sentenceAppeal.caseId)));
 const certifiedSentence=capitalRecord.docs.find(x=>x.data().sourceId===appealedSentence.id).data();
 assert.equal(certifiedSentence.state,'Issued');assert.equal(certifiedSentence.version,appealedSentence.doc.version);assert.equal(certifiedSentence.body,appealedSentence.doc.body);
 await assert.rejects(other.call('recoverCapitalAppeal',{caseId:sentenceCase,decisionId:appealedSentence.id}));
 assert.deepEqual(await owner.call('recoverCapitalAppeal',{caseId:sentenceCase,decisionId:appealedSentence.id}),{caseId:sentenceAppeal.caseId,created:false});
 await assert.rejects(owner.call('updateCaseStatus',{caseId:sentenceCase,status:'Closed',reason:'Premature case closure.',closingDecisionId:appealedSentence.id}),/mandatory capital appeal/);

 await owner.call('generateAppellateBrief',{caseId:sentenceAppeal.caseId});
 await owner.call('generateAppellateBrief',{caseId:sentenceAppeal.caseId});
 await owner.call('submitAppeal',{caseId:sentenceAppeal.caseId,note:'Submitted on the briefs.'});
 await owner.call('recordPanelVotes',{caseId:sentenceAppeal.caseId,votes:['Reversed','Reversed','Reversed']});
 const capitalVoted=(await getDoc(doc(owner.db,'appeals',sentenceAppeal.caseId))).data();
 await owner.call('recordAppealReview',{caseId:sentenceAppeal.caseId,panelVersion:capitalVoted.panelVersion,expectedReviewVersion:0,findings:capitalVoted.issueList.map(issue=>({number:issue.number,result:'Material error',reason:'Fictional finding requires further proceedings.',references:[certifiedSentence.position]})),overall:'Reverse the sentence, preserve the verdict and return for resentencing.'});
 const capitalReviewed=(await getDoc(doc(owner.db,'appeals',sentenceAppeal.caseId))).data();
 const sentenceOpinion=await issueIn(sentenceAppeal.caseId,'appellate-opinion','demo-sentence-appeal-opinion',opinionSections(capitalReviewed),'Reversed');
 await owner.call('designatePublication',{caseId:sentenceAppeal.caseId,publication:'Unpublished'});
 const sentenceMandate=await issueIn(sentenceAppeal.caseId,'appellate-mandate','demo-sentence-appeal-mandate',{s1:sentenceOpinion.doc.documentNumber,s2:'Set aside the sentence and resentence under the same verdict.',s3:'Reversed and returned for resentencing.'});
 const reopened=(await getDoc(doc(owner.db,'cases',sentenceCase))).data();
 assert.equal(reopened.awaitingSentencing,true);assert.equal(reopened.status,'Under advisement');
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',appealedSentence.id))).data().supersededById,sentenceMandate.id);
 assert.ok(!(await getDoc(doc(owner.db,'caseDocuments',sentenceVerdict.id))).data().supersededById);
 await assert.rejects(other.call('applyIssuedSentenceMandate',{caseId:sentenceAppeal.caseId,confirm:true}));
 const replacement=await issueIn(sentenceCase,'sentencing','demo-replacement-sentence',specialSections('Life imprisonment (without parole)',sentenceMandate.doc.documentNumber));
 assert.match(replacement.doc.body,/Life imprisonment \(without parole\)/);
 assert.equal(replacement.result.capitalAppeal,undefined);
 assert.equal((await getDoc(doc(owner.db,'cases',sentenceCase))).data().awaitingSentencing,false);
 await owner.call('updateCaseStatus',{caseId:sentenceCase,status:'Closed',reason:'Replacement sentence issued',closingDecisionId:replacement.id});

 for(const type of ['Family','Probate']){
  const id=(await owner.call('createCase',{type,courtId:'district',title:'In re '+type+' demo',summary:'Fictional petition.',partyA:'Applicant',partyB:'Interested party',priority:'Standard'})).id;
  const decision=await issueIn(id,type==='Family'?'family-determination':'probate-determination','demo-special-'+type.toLowerCase()+'-001',{},'For claimant');
  await owner.call('updateCaseStatus',{caseId:id,status:'Closed',reason:'Written determination issued',closingDecisionId:decision.id});
  assert.equal((await getDoc(doc(owner.db,'cases',id))).data().status,'Closed');
  if(type==='Family'){
   const family=(await getDoc(doc(owner.db,'cases',id))).data(),source={...decision.doc,id:decision.id};
   const reliefSections=amount=>({s1:sourceLine(source),s2:awardText(validateAwards([{issue:'Support',kind:'Child support',from:'Interested party',to:'Applicant',amount,share:'',frequency:'Monthly',effective:'2027-02-05',duration:'Until modified by further order',terms:'Payment on the fifth day of each month.'}],family,source)),s3:'Implements the existing determination.'});
   const relief=await issueIn(id,'relief-order','demo-permanent-relief-order',reliefSections('1250.25'));
   assert.equal(relief.doc.reliefRecord.awards[0].amountCents,125025);
   assert.equal(relief.doc.reliefRecord.decisionId,decision.id);
   assert.equal((await getDoc(doc(owner.db,'documentRevisions',relief.id+'-v3'))).data().reliefRecord.awards[0].amountCents,125025);
   const payload={...make(templateFor('relief-order')),caseId:id,templateId:'relief-order',sections:reliefSections('1500')};
   const duplicate=await owner.call('createFormalDocument',{...payload,requestId:'demo-duplicate-relief-order'});
   await assert.rejects(owner.call('transitionFormalDocument',{id:duplicate.id,version:1,action:'sign',confirm:true}),/amendment/);
   const amendment=await owner.call('createFormalDocument',{...payload,supersedesId:relief.id,requestId:'demo-amended-relief-order'});
   await assert.rejects(other.call('transitionFormalDocument',{id:amendment.id,version:1,action:'sign',confirm:true}));
   await owner.call('transitionFormalDocument',{id:amendment.id,version:1,action:'sign',confirm:true});
   await owner.call('transitionFormalDocument',{id:amendment.id,version:2,action:'publish',confirm:true});
   assert.equal((await getDoc(doc(owner.db,'caseDocuments',amendment.id))).data().reliefRecord.awards[0].amountCents,150000);
   const prior=(await getDoc(doc(owner.db,'caseDocuments',relief.id))).data();
   assert.equal(prior.supersededById,amendment.id);assert.equal(prior.reliefRecord.awards[0].amountCents,125025);
   assert.equal((await getDoc(doc(owner.db,'cases',id))).data().status,'Closed');
   assert.equal((await getDoc(doc(owner.db,'caseDocuments',decision.id))).data().version,decision.doc.version);
  }
 }
 for(const legacy of [false,true]){
  const tag=legacy?'existing':'new',trialCase=(await owner.call('createCase',{type:'Criminal',courtId:'district',title:'State v. Demo '+tag,summary:'Fictional verdict implementation test.',partyA:'State',partyB:'Demo '+tag,priority:'Standard'})).id;
  const original=await issueIn(trialCase,'criminal-verdict','demo-verdict-'+tag,{s1:'Count 1: fictional charge',s3:'Count 1: Not guilty.'},'Not guilty');
  await owner.call('updateCaseStatus',{caseId:trialCase,status:'Closed',reason:'Original acquittal.',closingDecisionId:original.id});
  const review=(await owner.call('fileAppeal',{caseId:trialCase,decisionId:original.id,side:'partyA',issues:'Review the fictional verdict.',standard:'De novo',relief:'Enter a replacement verdict and return for sentencing.'})).caseId;
  await owner.call('generateAppellateBrief',{caseId:review});await owner.call('generateAppellateBrief',{caseId:review});
  await owner.call('submitAppeal',{caseId:review,note:'Submitted.'});
  await owner.call('recordPanelVotes',{caseId:review,votes:['Modified','Modified','Modified']});
  const op=await issueIn(review,'appellate-opinion','demo-directed-opinion-'+tag,{},'Modified');
  await owner.call('designatePublication',{caseId:review,publication:'Unpublished'});
  const direction={disposition:'Guilty',details:'Count 1: Guilty under the fictional appellate opinion.'};
  if(!legacy){
   await assert.rejects(other.call('configureVerdictDirection',{caseId:review,...direction,confirm:true}));
   await owner.call('configureVerdictDirection',{caseId:review,...direction,confirm:true});
  }
  const md=await issueIn(review,'appellate-mandate','demo-directed-mandate-'+tag,{s1:op.doc.documentNumber,s2:'Reopen for sentencing.',s3:legacy?'The appellate court directs that Count 1 be entered guilty.':verdictDirectiveText(direction,trialCase)});
  if(legacy){
   await assert.rejects(other.call('applyIssuedVerdictMandate',{caseId:review,...direction,confirm:true}));
   const effect=await owner.call('applyIssuedVerdictMandate',{caseId:review,...direction,confirm:true});
   assert.equal(effect.awaitingSentencing,true);
   assert.deepEqual(await owner.call('applyIssuedVerdictMandate',{caseId:review,...direction,confirm:true}),effect);
  }else assert.equal(md.result.mandateEffect.awaitingSentencing,true);
  const reopened=(await getDoc(doc(owner.db,'cases',trialCase))).data(),v=reopened.appellateVerdict;
  assert.equal(reopened.status,'Under advisement');assert.equal(reopened.awaitingSentencing,true);
  assert.equal((await getDoc(doc(owner.db,'caseDocuments',original.id))).data().supersededById,v.verdictId);
  assert.equal((await getDoc(doc(owner.db,'caseDocuments',v.verdictId))).data().disposition,'Guilty');
  assert.equal((await getDoc(doc(owner.db,'cases',review))).data().status,'Closed');
  await assert.rejects(owner.call('updateCaseStatus',{caseId:trialCase,status:'Closed',reason:'Premature closure',closingDecisionId:v.verdictId}));
  const wrongDraft=await owner.call('createFormalDocument',{...make(templateFor('sentencing')),caseId:trialCase,templateId:'sentencing',requestId:'demo-wrong-sentence-'+tag});
  await assert.rejects(owner.call('transitionFormalDocument',{id:wrongDraft.id,version:1,action:'sign',confirm:true}));
  const sentence=await issueIn(trialCase,'sentencing','demo-directed-sentence-'+tag,{s1:sentencingVerdictReference(v),s3:'Fictional sentence terms reviewed by the player.',s5:'Sentence imposed in the fictional simulation.'});
  const sentenced=(await getDoc(doc(owner.db,'cases',trialCase))).data();
  assert.equal(sentenced.awaitingSentencing,false);assert.equal(sentenced.appellateVerdict.sentencingId,sentence.id);
  await owner.call('updateCaseStatus',{caseId:trialCase,status:'Closed',reason:'Appellate-directed sentence issued.',closingDecisionId:sentence.id});
  assert.equal((await getDoc(doc(owner.db,'cases',trialCase))).data().status,'Closed');
 }
 // Further appeal of the issued intermediate opinion; make its effect reach the closed trial file.
 const lower=(await getDoc(doc(owner.db,'appeals',appeal.caseId))).data();
 const supreme=(await owner.call('fileAppeal',{caseId:appeal.caseId,decisionId:lower.opinionId,side:'partyA',issues:'Review the intermediate disposition.',standard:'De novo',relief:'Return the original case for a new determination.'})).caseId;
 await owner.call('generateAppellateBrief',{caseId:supreme});await owner.call('generateAppellateBrief',{caseId:supreme});
 await owner.call('submitAppeal',{caseId:supreme,note:'Submitted on the certified record.'});
 await owner.call('recordPanelVotes',{caseId:supreme,votes:['Reversed','Reversed','Reversed']});
 const supremeOpinion=await issueIn(supreme,'appellate-opinion','demo-hierarchy-supreme-opinion',{s5:'Reverse the intermediate result and return the original case for a new determination.'},'Reversed');
 await owner.call('designatePublication',{caseId:supreme,publication:'Unpublished'});
 const live=await getDocs(query(collection(owner.db,'caseDocuments'),where('caseId','==',caseId)));
 const direction={caseId:supreme,rootCaseId:caseId,intermediateCaseId:appeal.caseId,effect:'Reopen for new determination',details:'The Supreme Court directs a new determination in the original case.',scope:hierarchyScope(live.docs.map(s=>({...s.data(),id:s.id})),caseId),confirm:true};
 await assert.rejects(other.call('configureHierarchyDirection',direction));
 await owner.call('configureHierarchyDirection',direction);
 const configured=(await getDoc(doc(owner.db,'appeals',supreme))).data().hierarchyDirective;
 const supremeMandate=await issueIn(supreme,'appellate-mandate','demo-hierarchy-supreme-mandate',{s1:supremeOpinion.doc.documentNumber,s2:'Return original file.',s3:hierarchyText(configured)});
 const originalCase=(await getDoc(doc(owner.db,'cases',caseId))).data();
 const effect=(await getDoc(doc(owner.db,'appeals',supreme))).data().hierarchyImplementation;
 assert.equal(originalCase.status,'Under advisement');assert.equal(originalCase.remandMandateId,supremeMandate.id);
 assert.equal(effect.rootCaseId,caseId);assert.ok(effect.transmissionId);
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',amendment.id))).data().supersededById,supremeMandate.id);
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',lower.opinionId))).data().supersededById,supremeMandate.id);
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',lower.mandateId))).data().supersededById,supremeMandate.id);
 assert.equal((await getDoc(doc(owner.db,'precedents',appeal.caseId))).data().authorityStatus,'Overruled');
 assert.equal((await getDoc(doc(owner.db,'cases',appeal.caseId))).data().status,'Closed');
 // Reproduce a pre-update issued capital record in this disposable emulator only.
 const historical=(await owner.call('createCase',{type:'Criminal',courtId:'district',title:'State v. Historical capital demo',summary:'Fictional historical case without mandatory review.',partyA:'State',partyB:'Respondent',priority:'Standard'})).id;
 const historicalVerdict=await issueIn(historical,'criminal-verdict','demo-historical-capital-verdict',{s1:'Count 1: fictional charge',s3:'Count 1 | Fictional charge | Guilty'},'Guilty');
 const historicalSections={...capSections,s1:capSections.s1.replace(sentenceVerdict.doc.documentNumber,historicalVerdict.doc.documentNumber)};
 const historicalDraft=await owner.call('createFormalDocument',{...make(templateFor('sentencing')),caseId:historical,templateId:'sentencing',requestId:'demo-historical-capital-order',sections:historicalSections});
 await owner.call('transitionFormalDocument',{id:historicalDraft.id,version:1,action:'sign',confirm:true});
 // Simulate issuance by the older software. Admin writes are strictly demo-only.
 const adminDb=require('firebase-admin/firestore').getFirestore(adminApp);
 const historicalRef=adminDb.doc('caseDocuments/'+historicalDraft.id),signedHistorical=(await historicalRef.get()).data();
 const historicalDay=signedHistorical.signature.date;
 await historicalRef.update({state:'Issued',version:3,filedDate:historicalDay,updatedDate:historicalDay});
 await adminDb.doc('cases/'+historical).update({status:'Closed',awaitingSentencing:false,closedDate:historicalDay,closingDecisionId:historicalDraft.id,closingDecisionNumber:signedHistorical.documentNumber});
 const beforeHistorical=(await historicalRef.get()).data();
 const recovered=await owner.call('recoverCapitalAppeal',{caseId:historical,decisionId:historicalDraft.id});
 assert.equal(recovered.created,true);assert.equal((await getDoc(doc(owner.db,'appeals',recovered.caseId))).data().registrationMode,'Recovered issued sentence');
 assert.equal((await getDoc(doc(owner.db,'cases',historical))).data().status,'Closed');
 assert.deepEqual((await historicalRef.get()).data(),beforeHistorical);
 assert.deepEqual(await owner.call('recoverCapitalAppeal',{caseId:historical,decisionId:historicalDraft.id}),{caseId:recovered.caseId,created:false});
 // Import full fictional TXT and CSV case packets through the owner-only callable.
 const importDay=(await getDoc(doc(owner.db,'system','config'))).data().simulationDate;
 const importPacket=`AEQUITAS CASE PACKET 1
[case]
type: Family
title: Hart v. Hart
partyA: Rowan Hart
partyB: Morgan Hart
summary: The parties dispute a fictional parenting schedule.
[issue]
title: Parenting schedule
description: Whether the requested parenting schedule is supported.
[motion]
key: temp
title: Temporary schedule
side: partyA
s1: Pending petition.
s2: Alleged scheduling dispute.
s4: Request interim arrangements.
[filing]
template: motion-response
title: Opposition
side: partyB
related: temp
s1: Motion for temporary schedule.
s2: The schedule is disputed.
s3: Review both positions.
s4: Deny or set hearing.
[evidence]
title: Calendar
description: Proposed calendar.
source: Petitioner
side: partyA
[witness]
name: Avery Lane
role: Coordinator
statement: Describes business hours.
limitation: No personal knowledge of home life.
side: Court
[hearing]
title: Scheduling conference
kind: Conference
date: ${importDay}
time: 10:00
[deadline]
title: Exchange calendars
date: ${importDay}
side: Court
[record]
title: Background chronology
body: Disputed fictional history.
side: Court`;
 const importPayload={format:'txt',text:importPacket};
 await assert.rejects(other.call('importCase',importPayload));
 const configBefore=(await getDoc(doc(owner.db,'system','config'))).data();
 await assert.rejects(owner.call('importCase',{...importPayload,text:importPacket+'\n[evidence]\ntitle: Missing details'}));
 assert.equal((await getDoc(doc(owner.db,'system','config'))).data().nextCaseSequence,configBefore.nextCaseSequence);
 const imported=await owner.call('importCase',importPayload);
 assert.equal(imported.created,true);
 const importedCase=(await getDoc(doc(owner.db,'cases',imported.id))).data();
 assert.equal(importedCase.type,'Family');assert.equal(importedCase.importedIssues[0].title,'Parenting schedule');
 const caseRows=async(name)=>(await getDocs(query(collection(owner.db,name),where('caseId','==',imported.id)))).docs;
 const importedDocs=await caseRows('caseDocuments'),importedMotion=importedDocs.find(x=>x.data().category==='Motion'),importedResponse=importedDocs.find(x=>x.data().templateId==='motion-response');
 assert.equal(importedMotion.data().motionStatus,'Pending');assert.equal(importedResponse.data().relatedDocumentId,importedMotion.id);
 assert.equal((await getDoc(doc(owner.db,'documentRevisions',importedMotion.id+'-v1'))).data().state,'Filed');
 assert.equal((await caseRows('evidence'))[0].data().status,'Disclosed');assert.equal((await caseRows('witnesses'))[0].data().status,'Listed');
 assert.equal((await caseRows('dockets'))[0].data().status,'Scheduled');assert.equal((await caseRows('caseDeadlines'))[0].data().status,'Open');
 assert.equal((await caseRows('simulationEvents')).length,1);
 assert.deepEqual(await owner.call('importCase',importPayload),{id:imported.id,created:false});
 // Imported motions go through the same sign/issue lifecycle, rather than being inert notes.
 const importedRuling=await owner.call('createFormalDocument',{...make(templateFor('motion-ruling')),caseId:imported.id,templateId:'motion-ruling',relatedDocumentId:importedMotion.id,requestId:'demo-import-motion-ruling'});
 await owner.call('transitionFormalDocument',{id:importedRuling.id,version:1,action:'sign',confirm:true});
 await owner.call('transitionFormalDocument',{id:importedRuling.id,version:2,action:'publish',confirm:true});
 assert.notEqual((await getDoc(doc(owner.db,'caseDocuments',importedMotion.id))).data().motionStatus,'Pending');
 const csvImported=await owner.call('importCase',{format:'csv',text:'record,type,title,partyA,partyB,summary,priority,body,side\ncase,Civil,"Lane, Inc. v. Bell",Lane,Bell,Disputed bill,Standard,,\nrecord,,History,,,,,"Line one\nLine ""two""",Court'});
 assert.equal(csvImported.created,true);
 assert.equal((await getDoc(doc(owner.db,'cases',csvImported.id))).data().title,'Lane, Inc. v. Bell');
 // File uploaded later in the game: preserve the schedule intervals and original dates.
 const lateCsv='record,type,title,partyA,partyB,summary,side,kind,date,time\ncase,Family,Late packet,A,B,Disputed parenting issues,,,,\nhearing,,Scheduling conference,,,,,Conference,2026-12-01,09:30\ndeadline,,Exchange schedules,,,,Court,,2026-12-03,';
 const latePayload={format:'csv',text:lateCsv,schedulePolicy:'shift-past',reviewedDay:importDay};
 await assert.rejects(owner.call('importCase',{...latePayload,reviewedDay:'2026-12-01'}),/simulation date changed/);
 const late=(await owner.call('importCase',latePayload)).id;
 const lateCase=(await getDoc(doc(owner.db,'cases',late))).data();assert.equal(lateCase.importScheduleAdjustment.originalFirstDate,'2026-12-01');
 const lateDocket=(await getDocs(query(collection(owner.db,'dockets'),where('caseId','==',late)))).docs[0].data();
 assert.equal(lateDocket.date,importDay);assert.equal(lateDocket.originalDate,'2026-12-01');
 const lateDeadline=(await getDocs(query(collection(owner.db,'caseDeadlines'),where('caseId','==',late)))).docs[0].data();
 assert.equal(lateDeadline.originalDate,'2026-12-03');
 const lateRecords=(await getDocs(query(collection(owner.db,'caseDocuments'),where('caseId','==',late)))).docs;
 assert.ok(lateRecords.some(d=>d.data().title==='Certificate of imported calendar adjustment'));
 assert.deepEqual(await owner.call('importCase',latePayload),{id:late,created:false});
 await assert.rejects(setDoc(doc(owner.db,'caseImportReceipts','fake'),{caseId:imported.id}));
 console.log('PASS: demo-only bootstrap, authorization, immutable versions, motion ruling, seal, amendment, appellate linkage, mandate, closure, chambers tasks, compliance, prospective and already-issued verdict mandates, sentencing, automatic and recovered mandatory capital review, TXT/CSV case import with motion ruling, cascading higher-court mandate and Firestore client-write denial.');
} finally{await Promise.all(clients.map(deleteApp));await require('firebase-admin/app').deleteApp(adminApp);}
