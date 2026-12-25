import {createHash} from 'node:crypto';
import {HttpsError} from 'firebase-functions/v2/https';
import {advanceDate,bounded,dateOnly,makeCase} from './domain.js';
import {templateFor,validateDraft,verifyRelation,documentNumber,isPendingMotion,authorFor} from './paperwork.js';
import {CASE_GENERATION_TYPES,EVENT_LIMIT,PROCEEDING_KINDS,generateCaseInput,caseMaterial,plannedEvents,nextArrival,simulationSettings,filingForEvent,offerFor,makeEvent,validHearingMode,phaseAfter,witnessAnswer,juryPanel,juryAssessment,hearingCanAdvance,counselProfile,replaceJuror} from './simulation.js';
const keyOf=s=>createHash('sha256').update(String(s)).digest('hex').slice(0,24);
const fail=(message)=>{throw new HttpsError('failed-precondition',message)};
const allowedStatus=['Admitted','Excluded','Limited'];
const counselIds=c=>({attorneyAId:c.type==='Criminal'||c.type==='Municipal'?'prosecutor':c.type==='Family'?'family':'civil1',attorneyBId:c.type==='Criminal'||c.type==='Municipal'?'defense':'civil2'});

export function createLitigationService({db,ownerRef,configRef,now,audit,notice,input,required,assertOwner,identifier,signed,saveRevision}){
 const ref=(name,id)=>db.doc(name+'/'+id);
 const createEvent=(tx,e)=>{
   const {id,...data}=e;tx.create(ref('simulationEvents',id),{...data,createdAt:now()});
   if(e.deadlineTitle)tx.create(ref('caseDeadlines',id),{caseId:e.caseId,title:e.deadlineTitle,dueDate:e.deadlineDueDate||e.dueDate,party:e.party||'Court',status:'Open',source:e.kind==='deadline'?'Judicial':'Simulation',eventId:id,createdAt:now()});
 };
 function seed(tx,c,day,{starterMotion=null,scenarioId=null,sequence=1}={}){
   const {evidence,witnesses}=caseMaterial(c.number,scenarioId,sequence);
   for(const {id,...e} of evidence)tx.create(ref('evidence',id),{...e,caseId:c.number,createdAt:now()});
   for(const {id,...w} of witnesses)tx.create(ref('witnesses',id),{...w,caseId:c.number,createdAt:now()});
   for(const e of plannedEvents(c,day,starterMotion))createEvent(tx,e);
 }
 function seedArrival(tx,day,interval=3){createEvent(tx,nextArrival(day,interval))}
 function afterDecision(tx,d,day){
   const kind=d.category==='Judicial ruling'?'post-ruling':['criminal-verdict','civil-verdict','family-determination','probate-determination','judgment','sentencing'].includes(d.templateId)?'post-decision':null;
   if(kind)createEvent(tx,makeEvent(kind+'-'+keyOf(d.id),kind,advanceDate(day,1),d.caseId,{relatedDocumentId:d.id}));
 }
 // Only this server helper creates simulated formal filings. It follows Gen 2 validation and revision history.
 function fileInstrument(tx,uid,c,cfg,day,id,plan,seq,source){
   const t=templateFor(plan.templateId);
   if(!t)fail('Unknown simulation filing template.');
   const v=input(()=>validateDraft({...plan,disposition:plan.disposition||''},t,c,true));
   const number=documentNumber(day,seq),d={...v,id,caseId:c.number,documentNumber:number,templateId:t.id,category:t.category,type:t.title,state:'Filed',version:1,revision:1,author:authorFor(v.authorRole,c,cfg),date:day,updatedDate:day,filedDate:day,relatedDocumentId:plan.relatedDocumentId||null,supersedesId:null,signature:null,sealed:false,motionStatus:t.category==='Motion'?'Pending':null,simulationSource:source,simulated:true,submittedBy:counselProfile(c,v.authorRole)?.name||authorFor(v.authorRole,c,cfg)};
   const {id:discard,...stored}=d;tx.create(ref('caseDocuments',id),{...stored,createdAt:now(),updatedAt:now()});
   saveRevision(tx,d,'Simulated filing entered',day,d.author);
   audit(tx,uid,day,'Simulated filing received',number+' · '+d.title,c.number);
   notice(tx,day,'New simulated filing: '+number,d.title+' · '+c.title,c.number);
   return d;
 }
 function generate(tx,uid,cfg,day,type,caseSeq,docSeq){
   const args=generateCaseInput(caseSeq,type),c={...makeCase(args,day,caseSeq),scenarioId:args.scenarioId,attorneyAId:args.attorneyAId,attorneyBId:args.attorneyBId,generated:true};
   tx.create(ref('cases',c.number),{...c,createdAt:now(),updatedAt:now()});
   const criminal=['Criminal','Municipal'].includes(c.type);
   fileInstrument(tx,uid,c,cfg,day,'sim-'+c.number+'-initial',{templateId:criminal?'criminal-complaint':'complaint',title:criminal?'Initial criminal or municipal complaint':'Initiating civil or special-jurisdiction petition',authorRole:'partyA',sections:criminal?{s1:c.number+' · '+c.partyB,s2:c.summary,s3:'Fictional Charter and ACRP § 3.02; allegations remain unproven.',s4:'Set an initial proceeding and require appropriate notice.'}:{s1:c.partyA+' and '+c.partyB+' · '+c.number,s2:c.summary,s3:'Fictional procedural authority and the issues stated in this filing.',s4:'Review the disputed matter and issue appropriate relief only upon a supported record.'}},docSeq,'case-intake');
   tx.create(ref('dockets',c.number+'-initial-hearing'),{caseId:c.number,title:criminal?'Initial arraignment and scheduling':'Initial status conference',kind:criminal?'Arraignment':'Conference',date:advanceDate(day,5),time:'09:00',status:'Scheduled',courtId:c.courtId,createdAt:now()});
   seed(tx,c,day,{scenarioId:args.scenarioId,sequence:caseSeq});
   audit(tx,uid,day,'Generated case opened',c.title,c.number);notice(tx,day,'New case assigned: '+c.number,c.title,c.number);
   return c.number;
 }
 async function processOne(uid){
   return db.runTransaction(async tx=>{
     const [owner,config]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);
     assertOwner(owner,uid);const cfg=required(config);
     if(cfg.automationEnabled===false)return {paused:true,processed:false};
     const due=await tx.get(db.collection('simulationEvents').where('status','==','Pending').where('dueDate','<=',cfg.simulationDate).orderBy('dueDate').limit(1));
     if(due.empty)return {processed:false};
     const snap=due.docs[0],event={...snap.data(),id:snap.id},day=event.dueDate;
     let c=null,related=null,deadline=null,previousOffer=null;
     if(event.caseId){
       const rows=await Promise.all([tx.get(ref('cases',event.caseId)),event.relatedDocumentId?tx.get(ref('caseDocuments',event.relatedDocumentId)):null,event.deadlineTitle?tx.get(ref('caseDeadlines',event.id)):null,event.previousOfferId?tx.get(ref('caseOffers',event.previousOfferId)):null]);
       c=rows[0].exists?rows[0].data():null;related=rows[1]?.exists?rows[1].data():null;deadline=rows[2]?.exists?rows[2].data():null;previousOffer=rows[3]?.exists?rows[3].data():null;
     }
     let outcome='',status='Processed',seq=cfg.nextDocumentSequence||1;
     const skip=message=>{outcome=message;status='Skipped';};
     if(event.kind==='arrival'){
       if(cfg.autoIntake!==false){const newCase=generate(tx,uid,cfg,day,'Any',cfg.nextCaseSequence,seq);outcome='Generated '+newCase;tx.update(configRef,{nextCaseSequence:cfg.nextCaseSequence+1,nextDocumentSequence:seq+1})}
       else skip('Automatic case intake disabled.');
       createEvent(tx,nextArrival(day,cfg.intakeInterval||3));
     }else if(!c||c.status==='Closed'){
       skip('Case is closed or unavailable.');
       if(deadline&&['Open','Overdue'].includes(deadline.status))tx.update(ref('caseDeadlines',event.id),{status:'Cancelled',resolvedDate:cfg.simulationDate,reason:outcome});
     }else if(deadline&&['Completed','Waived','Cancelled'].includes(deadline.status)){
       skip('The deadline was already resolved.');
     }else if(event.kind==='deadline'){
       if(!deadline){skip('Deadline record unavailable.')}
       else{tx.update(ref('caseDeadlines',event.id),{status:'Overdue'});outcome='Deadline overdue: '+deadline.title;notice(tx,day,outcome,c.title,c.number)}
     }else if(['offer','offer-revision'].includes(event.kind)){
       if(event.kind==='offer-revision'&&previousOffer?.status!=='Revision requested')skip('The previous proposal is no longer awaiting revision.');
       else{
         const proposal=offerFor(c,event.revision||1,previousOffer?.reason||''),templateId=c.type==='Civil'?'settlement-proposal':'plea-proposal',docId='sim-'+event.id+'-filing';
         fileInstrument(tx,uid,c,cfg,day,docId,{templateId,title:proposal.kind,authorRole:'partyB',sections:{s1:c.summary,s2:proposal.terms,s3:'Request judicial review and a written record of the disposition.'}},seq,event.id);
         tx.create(ref('caseOffers',event.id),{caseId:c.number,documentId:docId,...proposal,status:'Pending',date:day,previousOfferId:event.previousOfferId||null,createdAt:now()});
         tx.update(configRef,{nextDocumentSequence:seq+1});outcome=proposal.kind+' filed';tx.update(ref('cases',c.number),{updatedDate:c.updatedDate>day?c.updatedDate:day,updatedAt:now()});
       }
     }else if(['opposition','reply'].includes(event.kind)&&(!related||!isPendingMotion(related)||related.caseId!==c.number)){
       skip('The linked motion is no longer awaiting disposition.');
       if(deadline)tx.update(ref('caseDeadlines',event.id),{status:'Cancelled',resolvedDate:cfg.simulationDate,reason:outcome});
     }else if(['post-ruling','post-decision'].includes(event.kind)&&(!related||related.state!=='Issued'||related.supersededById||related.caseId!==c.number)){
       skip('The related instrument is not issued.');
     }else{
       const plan=filingForEvent(event,c,related);
       if(!plan)skip('Unrecognized scheduled event.');
       else{
         const t=templateFor(plan.templateId);
         if(t.relation)input(()=>verifyRelation(t,c.number,related,plan.relatedDocumentId,true));
         const filing=fileInstrument(tx,uid,c,cfg,day,'sim-'+event.id+'-filing',plan,seq,event.id);
         tx.update(configRef,{nextDocumentSequence:seq+1});
         if(deadline)tx.update(ref('caseDeadlines',event.id),{status:'Completed',resolvedDate:day,documentId:filing.id,reason:'Simulated filing received.'});
         tx.update(ref('cases',c.number),{updatedDate:c.updatedDate>day?c.updatedDate:day,updatedAt:now(),...(event.kind==='response'&&c.status==='Filed'?{status:'Pretrial'}:{})});
         outcome=filing.documentNumber+' · '+filing.title;
       }
     }
     tx.update(snap.ref,{status,outcome,processedDate:cfg.simulationDate,processedAt:now()});
     audit(tx,uid,cfg.simulationDate,'Simulation '+status.toLowerCase(),event.kind+' · '+outcome,event.caseId);
     return {processed:true,status,outcome};
   });
 }
 async function process(uid){
   let processed=0,skipped=0,paused=false;
   for(let i=0;i<EVENT_LIMIT;i++){const result=await processOne(uid);if(!result.processed){paused=!!result.paused;return {processed,skipped,paused,backlog:false}}if(result.status==='Skipped')skipped++;else processed++;}
   // Bounded batch; the remaining persisted events can be processed on demand.
   return {processed,skipped,paused,backlog:true};
 }
 const configureSimulation=signed(async(data,uid)=>db.runTransaction(async tx=>{
   const [owner,config]=await Promise.all([tx.get(ownerRef),tx.get(configRef)]);assertOwner(owner,uid);const cfg=required(config),settings=input(()=>simulationSettings(data));
   tx.update(configRef,settings);audit(tx,uid,cfg.simulationDate,'Simulation settings changed',settings.automationEnabled?'Automatic event processing enabled':'Automatic event processing paused');return {ok:true};
 }));
 const processSimulationEvents=signed(async(_data,uid)=>process(uid));
 const generateSimulatedCases=signed(async(data,uid)=>db.runTransaction(async tx=>{
   const count=data.count, type=data.type||'Any',requestId=identifier(data.requestId);
   if(!Number.isInteger(count)||count<1||count>3||!CASE_GENERATION_TYPES.includes(type)||requestId.length<16)throw new HttpsError('invalid-argument','Generate 1–3 cases of a supported type.');
   const receipt=ref('simulationRequests',requestId);
   const [owner,config,prior]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(receipt)]);
   assertOwner(owner,uid);const cfg=required(config);
   if(prior.exists)return {caseIds:prior.data().caseIds};
   const ids=[];for(let i=0;i<count;i++)ids.push(generate(tx,uid,cfg,cfg.simulationDate,type,cfg.nextCaseSequence+i,(cfg.nextDocumentSequence||1)+i));
   tx.update(configRef,{nextCaseSequence:cfg.nextCaseSequence+count,nextDocumentSequence:(cfg.nextDocumentSequence||1)+count});
   tx.create(receipt,{caseIds:ids,createdAt:now()});return {caseIds:ids};
 }));
 const addCaseMaterial=signed(async(data,uid)=>db.runTransaction(async tx=>{
   const caseId=identifier(data.caseId),[owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref('cases',caseId))]);
   assertOwner(owner,uid);const cfg=required(config),c=required(record);if(c.status==='Closed')fail('Closed cases cannot receive new litigation material.');
   if(!['partyA','partyB','Court'].includes(data.side))throw new HttpsError('invalid-argument','Choose a filing side.');
   const day=cfg.simulationDate;
   if(data.kind==='evidence'){
     const title=input(()=>bounded(data.title,'Exhibit title',180)),description=input(()=>bounded(data.description,'Exhibit description',10000)),source=input(()=>bounded(data.source,'Source',200)),challenge=input(()=>bounded(data.challenge??'','Foundation or challenge',1000,0));
     const r=db.collection('evidence').doc();tx.create(r,{caseId,title,description,source,challenge,side:data.side,weight:1,code:'EX-'+r.id.slice(0,7).toUpperCase(),status:'Disclosed',createdAt:now()});audit(tx,uid,day,'Exhibit disclosed',title,caseId);
   }else if(data.kind==='witness'){
     const name=input(()=>bounded(data.name,'Witness name',100)),role=input(()=>bounded(data.role,'Witness role',180)),statement=input(()=>bounded(data.statement,'Listed statement',8000)),limitation=input(()=>bounded(data.limitation,'Limits of knowledge',3000));
     tx.create(db.collection('witnesses').doc(),{caseId,name,role,statement,limitation,side:data.side,status:'Listed',createdAt:now()});audit(tx,uid,day,'Witness listed',name,caseId);
   }else throw new HttpsError('invalid-argument','Invalid material type.');
   tx.update(ref('cases',caseId),{updatedDate:day,updatedAt:now()});return {ok:true};
 }));
 const createCaseDeadline=signed(async(data,uid)=>db.runTransaction(async tx=>{
   const caseId=identifier(data.caseId),[owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(ref('cases',caseId))]);assertOwner(owner,uid);const cfg=required(config),c=required(record);if(c.status==='Closed')fail('Cannot set a deadline on a closed case.');
   const day=input(()=>dateOnly(data.dueDate)),title=input(()=>bounded(data.title,'Deadline title',180));if(day<cfg.simulationDate||!['partyA','partyB','Court'].includes(data.party))throw new HttpsError('invalid-argument','Select a valid party and due date.');
   const id='deadline-'+db.collection('caseDeadlines').doc().id;
   createEvent(tx,makeEvent(id,'deadline',advanceDate(day,1),caseId,{deadlineTitle:title,deadlineDueDate:day,party:data.party}));
   audit(tx,uid,cfg.simulationDate,'Deadline set',title+' · '+day,caseId);return {ok:true};
 }));
 const resolveCaseDeadline=signed(async(data,uid)=>db.runTransaction(async tx=>{
   const id=identifier(data.id),r=ref('caseDeadlines',id),[owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(r)]);assertOwner(owner,uid);const cfg=required(config),d=required(record);
   if(!['Open','Overdue'].includes(d.status)||!['Completed','Waived'].includes(data.status))fail('Only an unresolved deadline may be completed or waived.');
   const reason=input(()=>bounded(data.reason,'Reason',3000));tx.update(r,{status:data.status,reason,resolvedDate:cfg.simulationDate});
   audit(tx,uid,cfg.simulationDate,'Deadline '+data.status.toLowerCase(),d.title+' · '+reason,d.caseId);return {ok:true};
 }));
 const resolveCaseOffer=signed(async(data,uid)=>db.runTransaction(async tx=>{
   const id=identifier(data.id),r=ref('caseOffers',id),[owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(r)]);assertOwner(owner,uid);const cfg=required(config),o=required(record),c=required(await tx.get(ref('cases',o.caseId)));
   if(c.status==='Closed'||o.status!=='Pending'||!['Accepted for review','Rejected','Revision requested'].includes(data.status))fail('This proposal is no longer available.');
   const reason=input(()=>bounded(data.reason,'Judicial explanation',3000)),day=cfg.simulationDate;
   if(data.status==='Revision requested'){if(o.revision>=3)fail('At most three simulated proposal versions are allowed.');createEvent(tx,makeEvent('offer-revision-'+keyOf(id),'offer-revision',advanceDate(day,2),o.caseId,{previousOfferId:id,revision:o.revision+1}))}
   tx.update(r,{status:data.status,reason,resolvedDate:day});tx.create(db.collection('caseDocuments').doc(),{caseId:o.caseId,title:'Proposal review: '+data.status,type:'Clerk record',body:reason+'\nThis is not an operative judgment, plea or sentence. A separate judicial instrument is required.',author:(c.assignedJudgeName||cfg.judgeName),date:day,createdAt:now()});
   tx.update(ref('cases',o.caseId),{updatedDate:day,updatedAt:now()});audit(tx,uid,day,'Proposal reviewed',o.kind+' · '+data.status,o.caseId);notice(tx,day,'Proposal '+data.status.toLowerCase(),reason,o.caseId);return {ok:true};
 }));

 // Courtroom: a persisted session and append-only, numbered transcript per proceeding.
 function transcript(tx,h,day,speaker,kind,text){
   const n=h.nextTranscriptSequence++;
   tx.create(ref('hearingTranscript',h.id+'-T'+String(n).padStart(5,'0')),{hearingId:h.id,caseId:h.caseId,sequence:n,date:day,phase:h.phase,speaker,kind,text,createdAt:now()});
 }
 const startHearing=signed(async(data,uid)=>db.runTransaction(async tx=>{
   const id=identifier(data.id),docket=ref('dockets',id),hr=ref('hearings',id);
   const [owner,config,ds,existing]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(docket),tx.get(hr)]);
   assertOwner(owner,uid);const cfg=required(config),d=required(ds),c=required(await tx.get(ref('cases',d.caseId)));
   if(existing.exists){if(existing.data().state==='Concluded')fail('This proceeding has concluded.');return {hearingId:id}}
   if(c.status==='Closed'||d.status!=='Scheduled'||d.date>cfg.simulationDate)fail('The case must be open and the proceeding date must have arrived.');
   const q=await tx.get(db.collection('hearings').where('caseId','==',d.caseId));if(q.docs.some(x=>['Active','Paused'].includes(x.data().state)))fail('Conclude or resume the existing session for this case first.');
   const kind=PROCEEDING_KINDS.includes(d.kind)?d.kind:/trial/i.test(d.title)?'Trial':'Conference',mode=data.mode||'Bench';
   if(!validHearingMode(kind,c.type,mode))throw new HttpsError('invalid-argument','That proceeding does not support the requested mode.');
   const h={id,caseId:d.caseId,docketId:id,title:d.title,kind,mode,state:'Active',phase:'Opening',version:1,nextTranscriptSequence:1,date:cfg.simulationDate,currentWitnessId:null,offeredEvidenceId:null,pendingObjection:null,heardWitnessIds:[],jurors:[],juryReplacements:0,juryResult:null};
   transcript(tx,h,cfg.simulationDate,'Bailiff','Opening','All rise. The fictional court is now in session.');
   transcript(tx,h,cfg.simulationDate,(c.assignedJudgeName||cfg.judgeName),'Bench','The matter of '+c.title+' is called. Allegations remain unproven. The record begins.');
   transcript(tx,h,cfg.simulationDate,'Office of the Clerk','Appearances',c.partyA+' appears by '+(counselProfile(c,'partyA')?.name||'simulated counsel')+'; '+c.partyB+' appears by '+(counselProfile(c,'partyB')?.name||'simulated counsel')+'.');
   const {id:discard,...fields}=h;tx.create(hr,{...fields,createdAt:now(),updatedAt:now()});
   tx.update(ref('cases',d.caseId),{status:'Hearing scheduled',updatedDate:cfg.simulationDate,updatedAt:now()});audit(tx,uid,cfg.simulationDate,'Proceeding opened',d.title,d.caseId);return {hearingId:id};
 }));
 const hearingAction=signed(async(data,uid)=>db.runTransaction(async tx=>{
   const id=identifier(data.id),hr=ref('hearings',id),[owner,config,record]=await Promise.all([tx.get(ownerRef),tx.get(configRef),tx.get(hr)]);assertOwner(owner,uid);
   const cfg=required(config),h={...required(record),id},day=cfg.simulationDate,c=required(await tx.get(ref('cases',h.caseId))),action=data.action;
   if(c.status==='Closed'||h.state==='Concluded'||data.version!==h.version)fail('Session changed or concluded; reload the current record.');
   if(h.state==='Paused'&&action!=='resume')fail('Resume the session before taking another action.');
   if(h.state==='Active'&&action==='resume')fail('The session is already active.');
   if(h.nextTranscriptSequence>950&&!['advance','release-witness','rule-evidence','rule-objection','jury-return','conclude'].includes(action))fail('The transcript is at its session limit; resolve outstanding items and conclude.');
   let evidence=null,witness=null;
   if(['offer-evidence','rule-evidence'].includes(action)){
     const eid=action==='offer-evidence'?identifier(data.evidenceId):identifier(h.offeredEvidenceId);
     evidence={...required(await tx.get(ref('evidence',eid))),id:eid};if(evidence.caseId!==h.caseId)fail('Exhibit is not part of this case.');
   }
   if(['call-witness','question','release-witness'].includes(action)){
     const wid=action==='call-witness'?identifier(data.witnessId):identifier(h.currentWitnessId);
     witness={...required(await tx.get(ref('witnesses',wid))),id:wid};if(witness.caseId!==h.caseId)fail('Witness is not listed in this case.');
   }
   const ee=action==='jury-return'?await tx.get(db.collection('evidence').where('caseId','==',h.caseId)):null;
   const docket=action==='conclude'?required(await tx.get(ref('dockets',h.docketId))):null;
   const note=(label,max=3000)=>input(()=>bounded(data.text,label,max));
   const add=(speaker,kind,text)=>transcript(tx,h,day,speaker,kind,text);
   const party=side=>side==='Court'?'Court':counselProfile(c,side)?.name||(side==='partyA'?c.partyA:c.partyB);
   let label='';
   switch(action){
     case 'pause':h.state='Paused';label='Session paused';add((c.assignedJudgeName||cfg.judgeName),'Recess','The court stands in recess; the record remains open.');break;
     case 'resume':h.state='Active';label='Session resumed';add('Bailiff','Recess','Court reconvenes.');break;
     case 'statement':label='Bench statement';add((c.assignedJudgeName||cfg.judgeName),'Bench',note('Bench statement',8000));break;
     case 'advance':{
       if(!hearingCanAdvance(h)||h.offeredEvidenceId)fail('Resolve any pending exhibits, witnesses, or objections before advancing.');
       if(h.mode==='Jury'&&h.phase==='Opening'&&!h.jurors.length)fail('Seat the jury before proceeding.');
       h.phase=phaseAfter(h.phase);label='Proceeding phase advanced';
       add((c.assignedJudgeName||cfg.judgeName),'Procedure','The court proceeds to '+h.phase.toLowerCase()+'.');
       if(h.phase==='Arguments'){
         add(party('partyA'),'Closing argument','The submitting party asks the court to evaluate the disputed matter and the admitted record. '+c.summary);
         add(party('partyB'),'Closing argument','The responding party contests unsupported allegations and asks the court to weigh the limitations and excluded material. Relief should follow only from established findings.');
       }break;
     }
     case 'offer-evidence':{
       if(h.phase!=='Evidence'||h.offeredEvidenceId||h.pendingObjection||evidence.status!=='Disclosed')fail('Offer one undisposed exhibit at a time during evidence.');
       h.offeredEvidenceId=evidence.id;tx.update(ref('evidence',evidence.id),{status:'Offered',offeredHearingId:id});label='Exhibit offered';
       add(party(evidence.side),'Exhibit',evidence.code+' · '+evidence.title+' — '+evidence.description);
       if(evidence.challenge){h.pendingObjection={kind:'Exhibit',ground:evidence.challenge,side:evidence.side==='partyA'?'partyB':'partyA'};add(party(h.pendingObjection.side),'Objection',evidence.challenge+'. The opposing party requests a foundation ruling.')}
       break;
     }
     case 'rule-evidence':{
       if(h.phase!=='Evidence'||evidence.status!=='Offered'||evidence.offeredHearingId!==id||!allowedStatus.includes(data.result))fail('Select a valid ruling on the offered exhibit.');
       const reason=note('Evidentiary findings');tx.update(ref('evidence',evidence.id),{status:data.result,ruling:reason,rulingDate:day,rulingHearingId:id});
       add((c.assignedJudgeName||cfg.judgeName),'Evidentiary ruling',evidence.code+' '+data.result.toLowerCase()+': '+reason);h.offeredEvidenceId=null;h.pendingObjection=null;label='Exhibit ruled';break;
     }
     case 'call-witness':
       if(h.phase!=='Testimony'||h.currentWitnessId||h.pendingObjection||h.heardWitnessIds.includes(witness.id))fail('Call one new listed witness during testimony.');
       h.currentWitnessId=witness.id;add('Office of the Clerk','Witness called',witness.name+' · '+witness.role+' appears and affirms the fictional testimony.');label='Witness called';break;
     case 'question':{
       if(h.phase!=='Testimony'||h.pendingObjection)fail('Resolve objections before examining the witness.');
       const question=note('Question',1000),side=data.examiner;if(!['Judge','Direct','Cross'].includes(side))throw new HttpsError('invalid-argument','Select an examiner.');
       add(side==='Judge'?cfg.judgeName:party(side==='Direct'?witness.side:witness.side==='partyA'?'partyB':'partyA'),'Question · '+side,question);
       add(witness.name,'Answer',input(()=>witnessAnswer(witness,question)));
       if(!h.heardWitnessIds.includes(witness.id)){if(h.heardWitnessIds.length>=100)fail('Witness limit reached.');h.heardWitnessIds.push(witness.id);tx.update(ref('witnesses',witness.id),{status:'Heard',lastHearingId:id})}
       label='Testimony recorded';break;
     }
     case 'release-witness':
       if(h.pendingObjection)fail('Resolve the objection before releasing the witness.');
       add((c.assignedJudgeName||cfg.judgeName),'Witness released',witness.name+' is excused.');h.currentWitnessId=null;label='Witness released';break;
     case 'raise-objection':
       if(!['Evidence','Testimony','Arguments'].includes(h.phase)||h.pendingObjection||h.offeredEvidenceId)fail('An objection cannot be entered at this stage.');
       if(!['partyA','partyB'].includes(data.side)||!['Relevance','Foundation','Hearsay','Speculation','Form of question','Scope of argument'].includes(data.ground))throw new HttpsError('invalid-argument','Choose a recognized fictional objection.');
       h.pendingObjection={kind:'General',side:data.side,ground:data.ground};add(party(data.side),'Objection',data.ground+' — counsel requests a ruling.');label='Objection entered';break;
     case 'rule-objection':
       if(!h.pendingObjection||h.pendingObjection.kind!=='General'||!['Sustained','Overruled','Limited'].includes(data.result))fail('No general objection awaits that ruling.');
       add((c.assignedJudgeName||cfg.judgeName),'Objection ruling',data.result+': '+note('Reason'));h.pendingObjection=null;label='Objection ruled';break;
     case 'seat-jury':
       if(h.mode!=='Jury'||h.phase!=='Opening'||h.jurors.length)fail('Only an unseated jury may be seated during opening.');
       h.jurors=juryPanel(parseInt(keyOf(h.caseId).slice(0,7),16));add('Office of the Clerk','Jury seated',h.jurors.map(j=>j.id+' '+j.name).join('; '));label='Jury seated';break;
     case 'replace-juror':{
       if(h.mode!=='Jury'||h.phase!=='Opening'||!h.jurors.length||(h.juryReplacements||0)>=6)fail('Jury replacement is available during opening, up to six times.');
       const jurorId=identifier(data.jurorId),old=h.jurors.find(j=>j.id===jurorId);if(!old)fail('The juror is not seated.');
       const reason=note('Reason for replacement');h.jurors=input(()=>replaceJuror(h.jurors,jurorId,parseInt(keyOf(id+':'+(h.juryReplacements||0)).slice(0,7),16)));h.juryReplacements=(h.juryReplacements||0)+1;
       add('Office of the Clerk','Jury replacement',old.name+' excused; '+h.jurors.find(j=>j.id===jurorId).name+' seated. Bench reason: '+reason);label='Juror replaced';break;
     }
     case 'jury-return':{
       if(h.mode!=='Jury'||h.phase!=='Deliberation'||!h.jurors.length||h.juryResult||h.currentWitnessId||h.offeredEvidenceId||h.pendingObjection)fail('A seated jury must be ready for deliberation.');
       const result=input(()=>juryAssessment(c.type,ee.docs.map(x=>x.data()),h.heardWitnessIds.length));
       h.juryResult=result;add('Jury foreperson','Simulated jury return',result.result+'. '+result.explanation);label='Jury recommendation recorded';
       const seq=cfg.nextDocumentSequence||1;fileInstrument(tx,uid,c,cfg,day,'jury-'+keyOf(id),{templateId:'jury-return',title:'Simulated jury return',authorRole:'clerk',sections:{s1:h.jurors.map(j=>j.name).join(', '),s2:result.result+' · '+result.admittedCount+' admitted/limited exhibits; '+result.testifiedCount+' witnesses heard.',s3:result.explanation}},seq,'courtroom');
       tx.update(configRef,{nextDocumentSequence:seq+1});break;
     }
     case 'conclude':{
       if(h.phase!=='Deliberation'||h.currentWitnessId||h.offeredEvidenceId||h.pendingObjection||h.mode==='Jury'&&!h.juryResult||docket.status!=='Scheduled')fail('Finish the required courtroom stages and pending rulings before concluding.');
       const conclusion=note('Proceeding conclusion',8000),next=h.kind==='Trial'?'Under advisement':data.nextStatus;
       if(!['Under advisement','Pretrial'].includes(next))throw new HttpsError('invalid-argument','Choose a post-hearing case status.');
       h.state='Concluded';h.concludedDate=day;h.outcome=conclusion;add((c.assignedJudgeName||cfg.judgeName),'Conclusion',conclusion);add('Bailiff','Adjournment','Court is adjourned. A separate judicial instrument is required for any operative decision.');
       tx.update(ref('dockets',h.docketId),{status:'Completed',resolvedDate:day,outcome:conclusion,hearingId:id});tx.update(ref('cases',h.caseId),{status:next,updatedDate:day,updatedAt:now()});
       const seq=cfg.nextDocumentSequence||1;fileInstrument(tx,uid,c,cfg,day,'minutes-'+keyOf(id),{templateId:h.kind==='Trial'?'trial-minutes':'hearing-minutes',title:h.title+' · minutes',authorRole:'clerk',sections:h.kind==='Trial'?{s1:c.title+' · '+h.mode+' trial',s2:'Permanent transcript: '+id+' · '+h.heardWitnessIds.length+' witnesses heard.',s3:conclusion,s4:'Case '+next.toLowerCase()+'. No verdict, sentence or judgment is automatically issued.'}:{s1:c.title+' · '+h.kind,s2:'Permanent transcript: '+id,s3:h.heardWitnessIds.length+' witnesses heard; review exhibit register.',s4:conclusion,s5:'Case '+next.toLowerCase()+'.'}},seq,'courtroom');
       tx.update(configRef,{nextDocumentSequence:seq+1});label='Proceeding concluded';notice(tx,day,'Proceeding concluded: '+c.number,h.title+' · '+next,c.number);break;
     }
     default:throw new HttpsError('invalid-argument','Unknown courtroom action.');
   }
   h.version++;const {id:ignored,...fields}=h;tx.update(hr,{...fields,updatedAt:now()});audit(tx,uid,day,label,h.title,h.caseId);return {hearingId:id,version:h.version,state:h.state};
 }));
 return {seed,seedArrival,afterDecision,process,counselIds,configureSimulation,processSimulationEvents,generateSimulatedCases,addCaseMaterial,createCaseDeadline,resolveCaseDeadline,resolveCaseOffer,startHearing,hearingAction};
}
