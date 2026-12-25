// Deterministic fictional litigation. No external AI, external data, or real cases.
import {advanceDate,bounded,dateOnly} from './domain.js';
export const PHASES=['Opening','Evidence','Testimony','Arguments','Deliberation'];
export const PROCEEDING_KINDS=['Conference','Motion hearing','Arraignment','Evidentiary hearing','Trial','Sentencing','Review'];
export const SIDES=['partyA','partyB','Court'];
export const EVENT_LIMIT=24;
export const COUNSEL_PROFILES={
 prosecutor:{name:'Adrian Vale',strategy:'Record-focused; requests foundation and reasoned findings.'},
 defense:{name:'Lauren Mercer',strategy:'Challenges unsupported inferences and preserves procedural objections.'},
 civil1:{name:'Elliot Ward',strategy:'Emphasizes contractual records and specific relief.'},
 civil2:{name:'Naomi Brooks',strategy:'Contests unverified records and seeks negotiated alternatives.'},
 family:{name:'Sofia Bennett',strategy:'Emphasizes notice, financial disclosures and documented conditions.'}
};
export function counselProfile(c,side){return ['partyA','partyB'].includes(side)?COUNSEL_PROFILES[side==='partyA'?c.attorneyAId:c.attorneyBId]||null:null;}

const first=['Mira','Everett','Nolan','Avery','Tessa','Julian','Leona','Emmett','Dorian','Iris','Riley','Soren'];
const last=['Ashford','Voss','Linden','Briar','Marlowe','Alden','Stone','Kerr','Cove','Merritt','Hart','Frost'];
export function fictionalName(seed,offset=0){
 return first[(seed+offset*5)%first.length]+' '+last[(Math.floor(seed/first.length)+seed*3+offset*7)%last.length];
}
const exhibits=(a,b,c)=>[
 {title:a[0],description:a[1],side:'partyA',source:a[2],challenge:a[3],weight:2},
 {title:b[0],description:b[1],side:'partyB',source:b[2],challenge:b[3],weight:2},
 {title:c[0],description:c[1],side:'Court',source:c[2],challenge:c[3],weight:1}
];
const scenarios=[
 {id:'entry',type:'Criminal',subject:'Unlawful entry',allegation:'The State alleges entry into a closed commercial office without authorization. The accused disputes whether permission was withdrawn.',dispute:'Whether authorization existed at the time of entry.',exhibits:exhibits(['Access log','The fictional access log shows an entry attributed to a credential, but not who held it.','Building custodian','Authentication and identity'],['Permission correspondence','A prior message indicates conditional authorization to enter; the parties dispute whether it remained effective.','Respondent','Timing and completeness'],['Notice record','A clerk-recorded copy of the posted access restrictions; date of posting is uncertain.','Court clerk','Foundation']),witness:['Office custodian','I recorded access entries and saw the office after the disputed entry. I did not personally see who used the credential.','The access log establishes recorded activity, not the identity of the person.'],defense:['Former office coordinator','I recall the permission conversation, but cannot confirm when or whether permission was withdrawn.','I did not witness the disputed entry.']},
 {id:'delivery',type:'Civil',subject:'Contract delivery dispute',allegation:'A supplier seeks payment under a written delivery agreement. The customer maintains that several items were incomplete or damaged.',dispute:'Whether contractual delivery obligations were satisfied and what amount is due.',exhibits:exhibits(['Delivery invoice','An invoice lists the claimed balance and delivery quantities.','Supplier records','Whether billed quantities match receipt'],['Receiving report','An inventory receiving sheet notes shortages and two disputed items.','Customer records','Whether report was prepared contemporaneously'],['Contract extract','A copy of the fictional contract sets out inspection and payment obligations.','Joint submission','Completeness of contract']),witness:['Dispatch coordinator','I reviewed the dispatch list and recorded quantities loaded. I was not present when the shipment was unloaded.','A dispatch entry alone does not establish receipt.'],defense:['Receiving supervisor','I checked the shipment against our intake list and noted a discrepancy. I cannot identify where the discrepancy arose.','The intake report was prepared during receiving.']},
 {id:'estate',type:'Probate',subject:'Estate administration',allegation:'A petitioner seeks appointment as representative of a fictional estate. An interested party requests a complete inventory and notice record before appointment.',dispute:'Whether notice, inventory and appointment prerequisites are satisfied.',exhibits:exhibits(['Appointment petition','Petitioner identifies the proposed representative and known estate property.','Petitioner','Completeness of disclosures'],['Interested-party objection','An objection identifies an apparently omitted account in the proposed inventory.','Interested party','Basis of the asserted omission'],['Notice certificate','The clerk received a notice certificate that lists known recipients.','Court clerk','Whether every interested party received notice']),witness:['Estate inventory preparer','I compiled the inventory from statements provided to me. I did not independently verify every account.','The list reflects documents supplied, not necessarily all property.'],defense:['Interested-party representative','I found a reference to an account not listed in the draft inventory. I have not seen an independent balance confirmation.','I can identify the reference, not its actual value.']},
 {id:'license',type:'Municipal',subject:'Business licensing citation',allegation:'The municipality alleges operation without a current license. The business contends a timely renewal was submitted and processing was delayed.',dispute:'Whether the cited license was current or a timely renewal remained pending.',exhibits:exhibits(['License register extract','The municipal register shows the license expiry and no recorded renewal on the inspection date.','Licensing office','Register update timing'],['Renewal receipt','A submission receipt records a renewal request before the disputed inspection date.','Business owner','Receipt does not establish approval'],['Inspection notice','The citation records a visit and observed business operations.','Municipal clerk','Scope and accuracy of the inspection record']),witness:['Licensing clerk','I can confirm the register entry at the time I checked. A submitted renewal may not immediately appear.','I cannot determine approval from the absence of an entry alone.'],defense:['Business manager','I submitted a renewal request and retained a receipt. I did not receive a final approval before the inspection.','I can verify the submission, not the agency decision.']},
 {id:'damage',type:'Civil',subject:'Property damage claim',allegation:'A property owner claims a neighboring maintenance project caused damage. The respondent disputes causation and the extent of repair costs.',dispute:'Whether the project caused the reported damage and whether repair estimates are reasonable.',exhibits:exhibits(['Repair estimate','A contractor estimates repair work, with itemized labor and materials.','Claimant','Whether repairs relate to disputed damage'],['Prior condition record','A prior inspection note identifies existing wear near the disputed area.','Respondent','Whether the prior condition is comparable'],['Site inspection summary','A neutral inspection describes the present condition without assigning responsibility.','Independent inspector','Expert scope and causation']),witness:['Repair estimator','I inspected the condition and prepared an estimate. I did not observe the event attributed as its cause.','The estimate describes proposed repairs, not legal responsibility.'],defense:['Maintenance coordinator','I reviewed the work log and prior condition notes. I did not observe the alleged damage occur.','I cannot rule out every possible source of damage.']},
 {id:'support',type:'Family',subject:'Support modification petition',allegation:'A fictional petitioner requests modification of an existing support arrangement after a change in reported circumstances. The responding party disputes the proposed amount.',dispute:'Whether circumstances changed and what arrangement is supported by the record.',exhibits:exhibits(['Financial disclosure','The petitioner reports income and recurring obligations.','Petitioner','Whether figures are current'],['Respondent disclosure','The respondent identifies obligations and disputes portions of the requested calculation.','Respondent','Completeness of disclosures'],['Prior order extract','The clerk identifies the prior fictional arrangement and review provisions.','Court clerk','Whether the extract reflects all amendments']),witness:['Financial records preparer','I organized submitted income records. I cannot independently confirm all reported obligations.','My work is a summary of records provided.'],defense:['Responding party representative','I reviewed the proposed calculation and believe it omits certain obligations. The supporting records are available to the court.','I cannot verify the other party’s private statements.']},
 {id:'records',type:'Criminal',subject:'Disputed records allegation',allegation:'The State alleges a knowingly false entry in a business record. The accused maintains that the entry was an inadvertent mistake made while reconciling accounts.',dispute:'Whether a false entry was knowing or accidental.',exhibits:exhibits(['Disputed ledger extract','The ledger contains a discrepancy between two recorded amounts.','Records custodian','Context of the surrounding entries'],['Correction note','A note records an attempted reconciliation of the disputed entry.','Respondent','Date and authorship of correction'],['Account reconciliation','An independent review identifies the discrepancy without determining intent.','Independent reviewer','Limits of reviewer opinion']),witness:['Ledger custodian','I identified an inconsistent ledger entry during review. I cannot determine the author’s intent from the number alone.','The records do not describe the author’s state of mind.'],defense:['Accounting assistant','I recall an attempt to reconcile the records. I do not know who originally entered the disputed figure.','I can describe the correction process but not intent.']},
 {id:'lease',type:'Civil',subject:'Lease deposit dispute',allegation:'A former tenant seeks return of a deposit. The property owner claims documented deductions for repairs and cleaning.',dispute:'Which deductions are supported by the lease and condition records.',exhibits:exhibits(['Deposit statement','Tenant provides proof of the initial deposit and a written request for its return.','Claimant','Scope of the requested refund'],['Deduction statement','Owner lists deductions with receipts for work allegedly performed.','Respondent','Whether work was necessary and attributable'],['Condition checklist','A jointly referenced checklist documents move-in and move-out conditions.','Joint submission','Incomplete entries and signatures']),witness:['Former tenant representative','I reviewed the condition checklist and requested the deposit. I did not observe all work later billed.','I can identify conditions at departure, not every later repair.'],defense:['Property manager','I collected the repair receipts and listed deductions. I cannot establish who caused every noted condition.','The receipts show work and charges, not necessarily entitlement.']},
 {id:'appointment',type:'Probate',subject:'Fiduciary accounting review',allegation:'A fiduciary has submitted a periodic fictional accounting. An interested party questions several expenditures and the absence of supporting documentation.',dispute:'Whether the accounting is supported and whether additional reporting is required.',exhibits:exhibits(['Accounting schedule','A schedule lists receipts and expenditures for the accounting period.','Fiduciary','Whether all transactions were supported'],['Objection to accounting','An interested party identifies entries for which supporting records are missing.','Interested party','Whether objections concern material entries'],['Bank summary','A neutral reconciliation compares totals but does not verify every purpose of expenditure.','Records custodian','Scope of reconciliation']),witness:['Accounting preparer','I reconciled submitted totals but did not receive documents explaining every expenditure.','The reconciliation is not a complete audit.'],defense:['Interested party representative','I identified several categories requiring clarification. I cannot state whether any expenditure was improper without records.','The objections seek further records rather than findings.']},
 {id:'permit',type:'Municipal',subject:'Administrative permit review',allegation:'The city alleges a property use required an additional permit. The respondent contends the use was covered by a previously issued authorization.',dispute:'Whether the existing authorization covered the use described in the citation.',exhibits:exhibits(['Citation description','The city identifies its interpretation of the observed use.','City inspector','Accuracy of the characterization'],['Existing permit','A previously issued permit lists conditions and approved uses.','Respondent','Meaning of the permit conditions'],['Administrative record','The clerk provides the prior decision and related correspondence.','Court clerk','Whether additional conditions were incorporated']),witness:['Permit inspector','I observed the described use during inspection. My interpretation depends on the permit language.','I cannot resolve the legal meaning of the authorization.'],defense:['Permit holder representative','I relied on the prior authorization and retained the correspondence. I did not receive a written change before the citation.','I cannot determine the city’s internal interpretation.']}
];
export const SCENARIOS=scenarios;
export const CASE_GENERATION_TYPES=['Any','Criminal','Civil','Family','Probate','Municipal'];
export function scenarioFor(sequence,type='Any'){
 if(!Number.isSafeInteger(sequence)||sequence<1||!CASE_GENERATION_TYPES.includes(type))throw Error('Invalid fictional case selection.');
 const pool=scenarios.filter(s=>type==='Any'||s.type===type);
 return pool[(sequence-1)%pool.length];
}
export function generateCaseInput(sequence,type='Any'){
 const s=scenarioFor(sequence,type),person=fictionalName(sequence,1),other=fictionalName(sequence,2);
 const partyA=s.type==='Criminal'?'State of Aequitas':s.type==='Municipal'?'City of Aequitas':s.type==='Probate'?'Estate of '+other:other;
 const partyB=s.type==='Municipal'?person+' Commercial Services':person;
 const title=s.type==='Probate'?'In re '+partyA:partyA+' v. '+partyB;
 return {scenarioId:s.id,type:s.type,courtId:s.type==='Municipal'?'municipal':'district',title,summary:s.allegation+' Issue in dispute: '+s.dispute+' These allegations are fictional and remain unproven.',partyA,partyB,priority:sequence%5===0?'Priority':'Standard',attorneyAId:s.type==='Criminal'||s.type==='Municipal'?'prosecutor':s.type==='Family'?'family':'civil1',attorneyBId:s.type==='Criminal'||s.type==='Municipal'?'defense':'civil2'};
}
export function caseMaterial(caseId,scenarioId,sequence){
 const s=scenarios.find(x=>x.id===scenarioId);if(!s)return {evidence:[],witnesses:[]};
 return {evidence:s.exhibits.map((e,i)=>({...e,id:caseId+'-E'+(i+1),code:'EX-'+String(i+1).padStart(3,'0'),status:'Disclosed'})),witnesses:[s.witness,s.defense].map((w,i)=>({id:caseId+'-W'+(i+1),name:fictionalName(sequence,i+4),role:w[0],side:i===0?'partyA':'partyB',statement:w[1],limitation:w[2],status:'Listed'}))};
}
export function makeEvent(id,kind,dueDate,caseId=null,extra={}){
 dateOnly(dueDate);return {id,kind,dueDate,caseId,status:'Pending',...extra};
}
export function plannedEvents(c,day,starterMotion=null){
 if(c.type==='Appeal')return [];
 const id=c.number, motionId=starterMotion||'sim-'+id+'-motion-filing';
 const result=[makeEvent(id+'-response','response',advanceDate(day,2),id,{deadlineTitle:'Initial response',party:'partyB'})];
 if(!starterMotion)result.push(makeEvent(id+'-motion','motion',advanceDate(day,4),id));
 const offset=starterMotion?3:6;
 result.push(makeEvent(id+'-opposition','opposition',advanceDate(day,offset),id,{relatedDocumentId:motionId,deadlineTitle:'Motion opposition',party:'partyA'}));
 result.push(makeEvent(id+'-reply','reply',advanceDate(day,offset+2),id,{relatedDocumentId:motionId,deadlineTitle:'Motion reply',party:'partyB'}));
 if(['Criminal','Civil','Municipal'].includes(c.type))result.push(makeEvent(id+'-offer','offer',advanceDate(day,11),id,{revision:1}));
 return result;
}
export function dueOrder(a,b){return a.dueDate.localeCompare(b.dueDate)||a.id.localeCompare(b.id)}
export function simulationSettings(data){
 if(typeof data.automationEnabled!=='boolean'||typeof data.autoIntake!=='boolean'||!Number.isInteger(data.intakeInterval)||data.intakeInterval<1||data.intakeInterval>14)throw Error('Use valid automation controls and an arrival interval from 1 to 14 days.');
 return {automationEnabled:data.automationEnabled,autoIntake:data.autoIntake,intakeInterval:data.intakeInterval};
}
export function nextArrival(day,interval){const due=advanceDate(day,interval);return makeEvent('arrival-'+due,'arrival',due)}
export function filingForEvent(event,c,related){
 const scenario=scenarios.find(s=>s.id===c.scenarioId), issue=scenario?.dispute||'The disputed matters identified in the existing case file.';
 const caseText=c.summary;
 const make=(templateId,title,authorRole,sections,relatedDocumentId=null)=>{const profile=counselProfile(c,authorRole);const last=Object.keys(sections).at(-1);return {templateId,title,authorRole,sections:profile&&last?{...sections,[last]:sections[last]+'\nCounsel position: '+profile.strategy}:sections,relatedDocumentId};};
 switch(event.kind){
 case 'response':
   if(c.type==='Criminal'||c.type==='Municipal')return make('appearance','Appearance and response to allegations','partyB',{s1:c.partyB+' appears through fictional counsel.',s2:'The allegations are contested. No admission of responsibility is made.',s3:'Counsel requests review of the existing case record, including '+issue});
   return make('answer','Answer to initiating petition','partyB',{s1:'Respondent acknowledges receipt but disputes the material allegations in '+c.title+'.',s2:'Respondent reserves defenses supported by the existing record; '+issue,s3:'Decline the requested final relief until the record is developed.'});
 case 'motion':
   return make(c.type==='Criminal'?'motion-suppress':'motion-general',c.type==='Criminal'?'Motion to exclude disputed record':'Motion for preliminary record review','partyB',c.type==='Criminal'?{s1:'The disputed record identified in the complaint.',s2:caseText,s3:'ACRP § 3.04 and ARE §§ 4.02–4.03; the defense requests a foundation determination.',s4:'Review the foundation and exclude or limit any unsupported material.'}:{s1:caseText,s2:'The moving party seeks clarification of the disputed matter: '+issue,s3:'ACP § 2.03 and the applicable fictional court procedure.',s4:'Order preliminary review of disputed records before final disposition.'});
 case 'opposition':
   return make('motion-response','Opposition to '+related.title,'partyA',{s1:related.title+' ('+related.documentNumber+')',s2:'The responding party disputes the requested relief and reserves its factual position. '+issue,s3:'Ask the court to review the actual record under the fictional procedural and evidence rules.',s4:'Deny the motion or narrow any relief to material shown to require it.'},event.relatedDocumentId);
 case 'reply':
   return make('motion-reply','Reply in support of motion','partyB',{s1:related.title+' ('+related.documentNumber+')',s2:'The moving party maintains that the disputed issue requires review before the court relies on the material.',s3:'Do not decide the merits based solely on this filing; the disputed material should be examined on its foundation.',s4:'Grant the motion or set an evidentiary hearing.'},event.relatedDocumentId);
 case 'post-ruling':
   return make('status-report','Status report following judicial ruling','partyB',{s1:'The court issued '+related.title+' ('+related.documentNumber+').',s2:'Recorded disposition: '+(related.disposition||'See issued order')+'. Counsel acknowledges the ruling and will proceed consistent with its operative terms.',s3:'Request a scheduling review if further proceedings are necessary.'});
 case 'post-decision':
   return make('status-report','Status report following judicial decision','partyB',{s1:'Judicial decision: '+related.title+' ('+related.documentNumber+').',s2:'Counsel acknowledges the written decision and reserves available procedural rights. No new finding is asserted.',s3:c.type==='Criminal'?'Request review of any remaining proceedings or sentencing if applicable.':'Request entry or review of any remaining operative relief, if applicable.'});
 default:return null;
 }
}
export function offerFor(c,revision=1,previousReason=''){
 const criminal=c.type==='Criminal'||c.type==='Municipal';
 const terms=criminal?'The simulated parties propose a negotiated disposition subject to a written judicial determination and review of voluntariness and the record. No admission, conviction, or sentence is automatically entered.':'The simulated parties propose a written compromise resolving disputed civil relief, subject to confirmation of terms and entry of an appropriate order. No judgment is automatically entered.';
 return {kind:criminal?'Proposed negotiated disposition':'Proposed settlement',terms:terms+(revision>1?' Revised proposal: the parties address the court’s recorded concerns and request an opportunity to submit an agreed written instrument. Prior judicial review: '+bounded(previousReason,'Prior review',3000,0)+'':''),revision};
}
export function validHearingMode(kind,type,mode){
 return PROCEEDING_KINDS.includes(kind)&&['Bench','Jury'].includes(mode)&&(mode==='Bench'||kind==='Trial'&&['Criminal','Civil'].includes(type));
}
export function phaseAfter(phase){const i=PHASES.indexOf(phase);return i>=0&&i<PHASES.length-1?PHASES[i+1]:null}
export function witnessAnswer(w,question){
 const q=bounded(question,'Question',1000).toLowerCase();
 if(/(limit|uncertain|sure|personally|independent|cannot|did you see|credib|know|conclu|verify)/.test(q))return w.limitation;
 if(/(what|describe|recall|observ|record|statement|remember|review|witness|experience|testimony)/.test(q))return w.statement;
 return 'I cannot answer that beyond the matters described in my listed statement and its limitations.';
}
export function juryPanel(seed){
 return Array.from({length:6},(_,i)=>({id:'J'+(i+1),name:fictionalName(seed,i+8),status:'Seated'}));
}
export function replaceJuror(jurors,jurorId,seed){
 if(!jurors.some(j=>j.id===jurorId))throw Error('Select a seated juror.');
 const used=new Set(jurors.map(j=>j.name));let name='';
 for(let offset=0;offset<144;offset++){const n=fictionalName(seed+offset,offset%12);if(!used.has(n)){name=n;break}}
 if(!name)throw Error('No replacement candidate is available.');
 return jurors.map(j=>j.id===jurorId?{...j,name}:j);
}
export function juryAssessment(type,evidence,testifiedCount){
 if(!['Criminal','Civil'].includes(type))throw Error('A jury is not available for this case type.');
 const admitted=evidence.filter(e=>['Admitted','Limited'].includes(e.status));
 const score=side=>admitted.filter(e=>e.side===side).reduce((n,e)=>n+(e.status==='Limited'?Math.min(e.weight||1,1):Math.min(e.weight||1,3)),0);
 const claimant=score('partyA'),respondent=score('partyB');
 // A game mechanic, not an estimate of real evidentiary sufficiency.
 const result=type==='Criminal'?(claimant>=4&&claimant-respondent>=3&&testifiedCount>0?'Guilty recommendation':'Not guilty recommendation'):(claimant>respondent&&claimant>=2?'For claimant recommendation':respondent>claimant?'For respondent recommendation':'Undecided recommendation');
 return {result,claimantWeight:claimant,respondentWeight:respondent,admittedCount:admitted.length,testifiedCount,explanation:'The scripted fictional jury considered only admitted or limited exhibits. Weights are a game mechanic, not legal proof. The judge must review the record and write any operative verdict or judgment.'};
}
export function hearingCanAdvance(h){return h.state==='Active'&&!h.currentWitnessId&&!h.pendingObjection&&!!phaseAfter(h.phase)}
