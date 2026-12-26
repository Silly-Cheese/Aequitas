import {HttpsError} from 'firebase-functions/v2/https';
import {advanceDate,bounded} from './domain.js';
import {documentNumber,templateFor,validateDraft} from './paperwork.js';
import {decisionTemplate,penalCase,referencesVerdict} from './trialDecisions.js';
import {requiresSentencing,VERDICT_DISPOSITIONS} from './verdictMandate.js';
import {HIERARCHY_EFFECTS,hierarchyChangingOutcomes,hierarchyScope,hierarchyScopeKey,hierarchyText} from './hierarchyPlan.js';
const fail=m=>{throw new HttpsError('failed-precondition',m)};
const invalid=m=>{throw new HttpsError('invalid-argument',m)};

export function createHierarchyService({db,configRef,now,audit,notice,input,required,saveRevision}){
 const ref=(n,id)=>db.doc(n+'/'+id),read=async(tx,n,id)=>({...required(await tx.get(ref(n,id))),id});
 const rows=async(tx,n,f,v)=>(await tx.get(db.collection(n).where(f,'==',v))).docs.map(s=>({...s.data(),id:s.id}));
 function validateMandate(a,op,m){
  if(m.caseId!==a.caseId||m.templateId!=='appellate-mandate'||m.state!=='Issued'||m.supersededById||m.documentNumber!==a.mandateNumber||!m.sections?.s1?.includes(op.documentNumber)||!m.signature?.name||m.signature.revision!==m.revision)fail('The exact signed current mandate is required.');
 }
 async function prepare(tx,a,op,data,{legacy=false}={}){
  const reconsideration=!!a.hierarchyParent&&a.courtId==='appeals';
  if(!reconsideration&&a.courtId!=='supreme')fail('This direction requires Supreme Court review of an intermediate appeal.');
  if(op.caseId!==a.caseId||op.id!==a.opinionId||op.templateId!=='appellate-opinion'||op.state!=='Issued'||op.supersededById||op.disposition!==a.outcome||(!reconsideration&&!hierarchyChangingOutcomes.includes(a.outcome)))fail('Use the current issued appellate opinion authorizing this hierarchy direction.');
  const lower=reconsideration?a:await read(tx,'appeals',a.sourceCaseId);
  const [middle,root,original,certified,lowerPrecedents]=await Promise.all([
   read(tx,'cases',lower.caseId),read(tx,'cases',lower.sourceCaseId),read(tx,'caseDocuments',lower.sourceDecisionId),
   rows(tx,'appealRecordItems','appealId',lower.caseId),rows(tx,'precedents','caseId',lower.caseId)
  ]);
  if(lower.courtId!=='appeals'||middle.courtId!=='appeals'||middle.sourceCaseId!==root.number||!['district','municipal'].includes(root.courtId)||original.caseId!==root.number)fail('The linked trial and intermediate appellate records do not match.');
  const frozen=certified.find(r=>r.collection==='caseDocuments'&&r.sourceId===original.id&&r.version===lower.sourceDecisionVersion);
  if(!frozen||frozen.documentNumber!==original.documentNumber)fail('The original trial decision is not in the certified record.');
  let oldOpinion=null,oldMandate=null,parent=null;
  if(!reconsideration){
   if(lower.stage!=='Mandate issued'||lower.opinionId!==a.sourceDecisionId||lower.hierarchyResolution)fail('The intermediate opinion has already been replaced or is no longer current.');
   [oldOpinion,oldMandate]=await Promise.all([read(tx,'caseDocuments',lower.opinionId),read(tx,'caseDocuments',lower.mandateId)]);
   const higherCertified=await rows(tx,'appealRecordItems','appealId',a.caseId);
   if(oldOpinion.caseId!==middle.number||oldOpinion.templateId!=='appellate-opinion'||oldOpinion.state!=='Issued'||oldOpinion.supersededById||oldOpinion.version!==a.sourceDecisionVersion||oldOpinion.documentNumber!==a.sourceDecisionNumber||!higherCertified.some(r=>r.collection==='caseDocuments'&&r.sourceId===oldOpinion.id&&r.version===oldOpinion.version))fail('The intermediate opinion is no longer the exact certified decision.');
   validateMandate(lower,oldOpinion,oldMandate);
   if(!higherCertified.some(r=>r.collection==='caseDocuments'&&r.sourceId===oldMandate.id&&r.version===oldMandate.version&&r.documentNumber===oldMandate.documentNumber))fail('The intermediate mandate no longer matches the certified Supreme Court record.');
   if(root.hierarchyPending||root.remandMandateId&&root.remandMandateId!==oldMandate.id)fail('A different or later mandate controls the original trial case.');
   if(legacy&&(middle.remandMandateId!==a.mandateId||middle.remandFromId!==a.caseId))fail('The intermediate case is no longer under the issued Supreme Court mandate.');
  }else{
   parent=await read(tx,'appeals',a.hierarchyParent.caseId);
   if(parent.hierarchyImplementation?.effect!=='Return to Court of Appeals'||root.hierarchyPending?.mandateId!==a.hierarchyParent.mandateId||parent.mandateId!==a.hierarchyParent.mandateId||middle.remandMandateId!==parent.mandateId)fail('The Supreme Court remand cycle is not current.');
   const [pOp,pMandate]=await Promise.all([read(tx,'caseDocuments',parent.opinionId),read(tx,'caseDocuments',parent.mandateId)]);
   validateMandate(parent,pOp,pMandate);
  }
  const [docs,appeals,middleAppeals,hearings,middleHearings,obligations,dockets,middleDockets]=await Promise.all([
   rows(tx,'caseDocuments','caseId',root.number),rows(tx,'appeals','sourceCaseId',root.number),rows(tx,'appeals','sourceCaseId',middle.number),
   rows(tx,'hearings','caseId',root.number),rows(tx,'hearings','caseId',middle.number),rows(tx,'complianceItems','caseId',root.number),rows(tx,'dockets','caseId',root.number),rows(tx,'dockets','caseId',middle.number)
  ]);
  if(appeals.some(x=>x.caseId!==lower.caseId&&x.stage!=='Mandate issued')||middleAppeals.some(x=>x.caseId!==a.caseId&&x.caseId!==parent?.caseId&&x.stage!=='Mandate issued'))fail('Resolve other pending appellate reviews before implementing this direction.');
  if(hearings.some(x=>x.state!=='Concluded')||middleHearings.some(x=>x.state!=='Concluded')||middleDockets.some(x=>x.status==='Scheduled'))fail('Resolve active trial or intermediate courtroom proceedings first.');
  if(!Object.hasOwn(HIERARCHY_EFFECTS,data.effect)||reconsideration&&data.effect==='Return to Court of Appeals')invalid('Choose an available mandate effect.');
  const scope=hierarchyScope(docs,root.number);
  if(scope.length>30||scope.some(d=>!Number.isInteger(d.version)||!d.number))fail('Review the excessive or incomplete current decision record first.');
  if(!Array.isArray(data.scope)||data.scope.some(r=>!r||typeof r.id!=='string'||!Number.isInteger(r.version))||hierarchyScopeKey(data.scope)!==hierarchyScopeKey(scope))fail('The current trial decisions changed. Refresh and confirm the exact affected record.');
  if(data.rootCaseId!==root.number||data.intermediateCaseId!==middle.number)fail('The selected appellate chain changed. Refresh the case.');
  const effect=data.effect,details=input(()=>bounded(data.details,'Precise mandate instructions',4000));
  const directive={rootCaseId:root.number,intermediateCaseId:middle.number,effect,details,disposition:'',scope};
  const current=scope.map(r=>docs.find(d=>d.id===r.id)),verdicts=current.filter(d=>d.templateId==='criminal-verdict'),sentences=current.filter(d=>d.templateId==='sentencing');
  let vacate=current,retainedVerdict=null,restored=null,tid=null;
  if(['Return to Court of Appeals','Preserve current trial record'].includes(effect))vacate=[];
  if(effect==='Order resentencing'){
   if(!penalCase(root)||verdicts.length!==1||!requiresSentencing(verdicts[0].disposition)||sentences.length!==1||!referencesVerdict(sentences[0],verdicts[0])||current.some(d=>!['criminal-verdict','sentencing','case-closure-order','remand-order'].includes(d.templateId)))fail('Resentencing requires one current convicted verdict and its linked sentence, without competing final decisions.');
   retainedVerdict=verdicts[0];vacate=current.filter(d=>d.id!==retainedVerdict.id);
  }
  if(effect==='Reinstate original decision'){
   tid=original.templateId;
   if(!['case-dismissal','criminal-verdict','civil-verdict','family-determination','probate-determination','judgment'].includes(tid)||original.body!==frozen.body||original.disposition!==(frozen.disposition||''))fail('Only the exact certified original dismissal or merits decision may be reinstated. A sentence must be addressed separately.');
   restored=original;directive.disposition=original.disposition||'';
  }
  if(effect==='Enter directed verdict'){
   if(!penalCase(root)||!VERDICT_DISPOSITIONS.includes(data.disposition))invalid('Choose the precise authorized criminal or municipal verdict.');
   tid='criminal-verdict';directive.disposition=data.disposition;
  }
  if(effect==='Enter directed civil determination'){
   tid=decisionTemplate(root);
   if(!tid||penalCase(root)||!templateFor(tid).dispositions.includes(data.disposition))invalid('Choose the precise authorized civil, family or probate result.');
   directive.disposition=data.disposition;
  }
  if(obligations.some(o=>vacate.some(d=>d.id===o.orderId)&&!['Satisfied','Waived'].includes(o.status)))fail('Resolve or waive outstanding compliance obligations on the affected orders before implementing the mandate.');
  if(effect==='Reopen for new trial'&&dockets.some(d=>d.status==='Scheduled'&&d.kind==='Trial'))fail('Cancel or complete the existing scheduled trial before ordering a new trial.');
  if(data.effect==='Return to Court of Appeals'&&(lower.reviewCycle||0)>=10)fail('The intermediate review cycle limit has been reached.');
  return {a,op,middle,root,lower,oldOpinion,oldMandate,parent,directive,vacate,retainedVerdict,restored,tid,lowerPrecedents};
 }
 function apply(tx,p,mandate,cfg,uid){
  const {a,op,middle,root,lower,oldOpinion,oldMandate,parent,directive:dir,vacate,retainedVerdict,restored,tid,lowerPrecedents}=p;
  const day=cfg.simulationDate,author=mandate.signature?.name;
  if(!author||mandate.signature.revision!==mandate.revision)fail('The controlling mandate must be signed.');
  const effect=dir.effect,review=effect==='Return to Court of Appeals',preserve=effect==='Preserve current trial record',seq=cfg.nextDocumentSequence??1;
  let nextSeq=seq,decision=null,transmission=null,docketId=null,sentenceRemand=null,appellateVerdict=null;
  const prefix='hierarchy-'+a.caseId+'-'+mandate.id;
  const createInstrument=(c,tId,title,sections,disposition,id,extra={})=>{
   const t=templateFor(tId),v=input(()=>validateDraft({title,sections,disposition},t,{...c,status:'Under advisement'},true));
   const d={...v,id,caseId:c.number,documentNumber:documentNumber(day,nextSeq++),templateId:tId,category:t.category,type:t.title,state:'Issued',version:1,revision:1,author,date:day,updatedDate:day,filedDate:day,signature:{name:author,date:mandate.signature.date,revision:1},sealed:!!mandate.sealed||!!restored?.sealed,relatedDocumentId:null,supersedesId:null,motionStatus:null,appellateMandateId:mandate.id,appellateMandateNumber:mandate.documentNumber,appellateOpinionId:a.opinionId,...extra};
   const {id:ignore,...stored}=d;tx.create(ref('caseDocuments',id),{...stored,createdAt:now(),updatedAt:now()});saveRevision(tx,d,'Instrument entered by controlling appellate mandate',day,author,mandate.documentNumber);return d;
  };
  const cite='Controlling mandate '+mandate.documentNumber+' · '+a.caseId+' · '+op.documentNumber+'.';
  function supersede(d,by){
   if(!d||d.supersededById)return;
   const old={...d,supersededById:by,supersededByMandateId:mandate.id,version:d.version+1,updatedDate:day};
   const {id,...stored}=old;tx.update(ref('caseDocuments',id),{...stored,updatedAt:now()});saveRevision(tx,old,'Superseded by higher appellate mandate',day,author,mandate.documentNumber);
  }
  const detail=cite+'\n'+hierarchyText(dir);
  if(tid){
   const sections=restored?{...restored.sections,s1:restored.sections.s1+'\n'+cite+' Original decision '+restored.documentNumber+' reinstated.'}:{s1:root.number+' · '+root.title+'\n'+cite,s2:'The appellate court, rather than a new trial finding, directs this result. '+dir.details,s3:dir.disposition+' · '+dir.details,s4:tid==='criminal-verdict'?(requiresSentencing(dir.disposition)?'Return for sentencing.':'No sentence authorized.'):dir.details,...(['family-determination','probate-determination'].includes(tid)?{s5:dir.details}: {})};
   decision=createInstrument(root,tid,restored?'Reinstated '+restored.title.slice(0,150):'Appellate-directed '+templateFor(tid).title.toLowerCase(),sections,dir.disposition,prefix+'-decision',restored?{restoredFromId:restored.id}:{});
  }
  for(const d of vacate)supersede(d,decision?.id||mandate.id);
  if(oldOpinion){
   // The reviewed opinion is superseded as an operative decision (text/signature retained).
   supersede(oldOpinion,mandate.id);supersede(oldMandate,mandate.id);
   const precedent=lowerPrecedents.find(x=>x.opinionId===oldOpinion.id&&x.authorityStatus==='Current');
   if(precedent)tx.update(ref('precedents',precedent.id),{authorityStatus:a.outcome==='Reversed'?'Overruled':'Limited',scope:'Review the controlling higher court mandate '+mandate.documentNumber+'; this opinion is not independently controlling.',history:[...(precedent.history||[]),{byId:a.caseId,citation:mandate.documentNumber,treatment:a.outcome==='Reversed'?'Overruled':'Limited by higher court',reason:dir.details,date:day}]});
   transmission=createInstrument(middle,'remand-order','Order transmitting higher-court mandate',{s1:cite,s2:'Original case '+root.number+'; reviewed appeal '+middle.number+'.',s3:hierarchyText(dir),s4:review?'Intermediate panel shall reconsider the submitted appeal.':'Transmit the operative effect to the trial court; this intermediate review is concluded.'},review?'Further proceedings scheduled':'Proceedings concluded',prefix+'-transmission');
   const middleClose=review?{status:'Under advisement',closedDate:null,closingDecisionId:null,closingDecisionNumber:null}:{status:'Closed',closedDate:day,closingDecisionId:transmission.id,closingDecisionNumber:transmission.documentNumber};
   tx.update(ref('cases',middle.number),{...middleClose,remandFromId:a.caseId,remandMandateId:mandate.id,updatedDate:day,updatedAt:now()});
   if(!review)tx.create(db.collection('caseClosures').doc(),{caseId:middle.number,decisionId:transmission.id,decisionNumber:transmission.documentNumber,decisionVersion:transmission.version,reason:'Higher court mandate transmitted',date:day,judgeName:author,createdAt:now()});
   const upper={caseId:a.caseId,mandateId:mandate.id,outcome:a.outcome,date:day};
   if(review){
    const history={opinionId:lower.opinionId,opinionNumber:lower.opinionNumber,mandateId:lower.mandateId,mandateNumber:lower.mandateNumber,outcome:lower.outcome,publication:lower.publication,votes:lower.votes,review:lower.review||null,separateOpinions:lower.separateOpinions||[],date:day};
    tx.update(ref('appeals',lower.caseId),{priorReviewCycles:[...(lower.priorReviewCycles||[]),history],reviewCycle:(lower.reviewCycle||0)+1,stage:'Submitted',votes:{},majorityDisposition:null,panelVersion:(lower.panelVersion||0)+1,review:null,opinionId:null,opinionNumber:null,outcome:null,mandateId:null,mandateNumber:null,publication:'Undecided',separateOpinions:[],verdictDirective:null,verdictImplementation:null,sentenceImplementation:null,dismissalReopen:false,dismissalImplementation:null,hierarchyDirective:null,hierarchyImplementation:null,higherReview:upper,hierarchyResolution:null,hierarchyParent:{caseId:a.caseId,mandateId:mandate.id,mandateNumber:mandate.documentNumber}});
   }else tx.update(ref('appeals',lower.caseId),{higherReview:upper,hierarchyResolution:{caseId:a.caseId,mandateId:mandate.id,effect}});
  }
  if(effect==='Reopen for new trial'){
   docketId=prefix+'-trial';tx.create(ref('dockets',docketId),{caseId:root.number,title:'New trial on appellate mandate',kind:'Trial',date:advanceDate(day,1),time:'09:00',status:'Scheduled',courtId:root.courtId,createdAt:now()});
  }
  if(retainedVerdict){
   const s=vacate.find(d=>d.templateId==='sentencing');
   sentenceRemand={appealId:a.caseId,mandateId:mandate.id,mandateNumber:mandate.documentNumber,priorSentenceId:s.id,priorSentenceNumber:s.documentNumber,verdictId:retainedVerdict.id,verdictNumber:retainedVerdict.documentNumber,date:day};
  }
  if(decision?.templateId==='criminal-verdict')appellateVerdict={appealId:a.caseId,mandateId:mandate.id,mandateNumber:mandate.documentNumber,verdictId:decision.id,verdictNumber:decision.documentNumber,priorVerdictId:lower.sourceDecisionId,priorVerdictNumber:lower.sourceDecisionNumber,disposition:decision.disposition,details:dir.details,date:day,sentencingRequired:requiresSentencing(decision.disposition),sentencingId:null,sentencingNumber:null};
  const result={effect,rootCaseId:root.number,intermediateCaseId:middle.number,appealId:a.caseId,mandateId:mandate.id,mandateNumber:mandate.documentNumber,transmissionId:transmission?.id||null,decisionId:decision?.id||null,decisionNumber:decision?.documentNumber||null,superseded:vacate.map(d=>({id:d.id,number:d.documentNumber})),docketId,date:day,awaitingSentencing:!!sentenceRemand||!!appellateVerdict?.sentencingRequired};
  tx.update(ref('appeals',a.caseId),{hierarchyDirective:dir,hierarchyImplementation:result});
  if(review)tx.update(ref('cases',root.number),{hierarchyPending:{caseId:a.caseId,mandateId:mandate.id,intermediateCaseId:middle.number},hierarchyEffect:result,updatedDate:day,updatedAt:now()});
  else if(preserve)tx.update(ref('cases',root.number),{hierarchyPending:null,hierarchyEffect:result,updatedDate:day,updatedAt:now()});
  else tx.update(ref('cases',root.number),{status:docketId?'Hearing scheduled':'Under advisement',closedDate:null,closingDecisionId:null,closingDecisionNumber:null,remandFromId:a.caseId,remandMandateId:mandate.id,appellateVerdict,sentenceRemand,awaitingSentencing:result.awaitingSentencing,hierarchyPending:null,hierarchyEffect:result,updatedDate:day,updatedAt:now()});
  // Receipt is a permanent linked clerk record; original documents and certificates are never deleted.
  tx.create(db.collection('caseDocuments').doc(),{caseId:root.number,title:'Certificate of higher appellate mandate transmission',type:'Clerk record',author:'Office of the Clerk',date:day,body:detail+'\n'+(transmission?'Intermediate transmission: '+transmission.documentNumber+'.\n':'')+(decision?'Controlling trial decision: '+decision.documentNumber+'.\n':'')+'Superseded trial instruments: '+(result.superseded.map(d=>d.number).join(', ')||'None')+'.',createdAt:now()});
  if(nextSeq!==seq)tx.update(configRef,{nextDocumentSequence:nextSeq});
  audit(tx,uid,day,'Appellate hierarchy mandate implemented',detail,root.number);notice(tx,day,'Higher appellate mandate · '+root.number,detail.slice(0,2000),root.number);
  return {...result,caseId:review?middle.number:root.number};
 }
 return {prepare,apply,validateMandate};
}
