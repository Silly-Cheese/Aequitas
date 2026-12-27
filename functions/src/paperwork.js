import catalog from './paperworkCatalog.json' with {type:'json'};
import {bounded,dateOnly} from './domain.js';

export const TEMPLATES=catalog;
export const templateFor=id=>TEMPLATES.find(t=>t.id===id);
export const isJudicial=t=>['Judicial order','Judicial decision','Judicial ruling'].includes(t.category);
export const formal=d=>Boolean(d?.templateId && Number.isInteger(d.version));
export const published=d=>['Filed','Issued','Recorded'].includes(d?.state);
export const isPendingMotion=d=>d?.category==='Motion'&&d.state==='Filed'&&d.motionStatus==='Pending';
export const eligible=(t,c)=>!!t && !!c && (!t.caseTypes||t.caseTypes.includes(c.type)) && (c.status!=='Closed'||!!t.closedAllowed);
export const canAmend=d=>formal(d)&&published(d)&&!d.supersededById&&!d.appellateMandateId&&!['case-dismissal','notice-appeal','appellate-brief','appellate-opinion','appellate-mandate','appellate-concurrence','appellate-dissent'].includes(d.templateId)&&!['Motion','Judicial ruling','Chambers note'].includes(d.category);
export const versionMatches=(d,version)=>formal(d)&&Number.isInteger(version)&&d.version===version;
export function documentNumber(day,n){
  if(!Number.isSafeInteger(n)||n<1)throw Error('Invalid document sequence.');
  return 'DOC-'+dateOnly(day).slice(0,4)+'-'+String(n).padStart(6,'0');
}
export function validateDraft(input,t,c,complete=false){
  if(!eligible(t,c))throw Error('This document type is not available for the selected case.');
  const title=bounded(input.title,'Document title',180);
  if(!input.sections||typeof input.sections!=='object'||Array.isArray(input.sections))throw Error('Provide document sections.');
  const keys=t.sections.map(s=>s.key);
  if(Object.keys(input.sections).some(k=>!keys.includes(k)))throw Error('Unknown document section.');
  const sections={};
  for(const s of t.sections){
    const val=input.sections[s.key]??'';
    sections[s.key]=bounded(val,s.label,12000,complete&&s.required?1:0);
  }
  const body=t.sections.filter(s=>sections[s.key]).map(s=>s.label.toUpperCase()+'\n'+sections[s.key]).join('\n\n');
  if(body.length>60000)throw Error('The document exceeds the 60,000 character limit.');
  const disposition=input.disposition??'';
  if(typeof disposition!=='string'||(disposition&&!t.dispositions?.includes(disposition))||(complete&&t.dispositions&&!disposition))throw Error('Select a valid disposition.');
  let authorRole;
  if(isJudicial(t)||t.category==='Chambers note')authorRole='judge';
  else if(t.category==='Clerk record')authorRole='clerk';
  else{
    authorRole=input.authorRole;
    if(!['partyA','partyB'].includes(authorRole))throw Error('Choose the filing party.');
  }
  return {title,sections,body,disposition,authorRole};
}
export function verifyRelation(t,caseId,related,relatedId,complete=false){
  if(!t.relation){if(relatedId)throw Error('This template cannot link a motion.');return;}
  if(!relatedId){if(complete)throw Error('Select the motion addressed by this document.');return;}
  if(!related||related.caseId!==caseId||related.category!=='Motion'||related.state!=='Filed')throw Error('The related record must be a filed motion in the same case.');
  if(t.relation==='ruling'&&!isPendingMotion(related))throw Error('This motion no longer awaits a ruling.');
}
export function authorizeDocumentAction(d,action){
  if(!formal(d))throw Error('Legacy records cannot be changed.');
  if(action==='save'||action==='sign'||action==='discard'){
    if(d.state!=='Draft')throw Error('Only a draft can be '+(action==='sign'?'signed':action==='save'?'edited':'discarded')+'.');
  }else if(action==='return'){
    if(d.state!=='Signed')throw Error('Only an unissued signed document can return to draft.');
  }else if(action==='publish'){
    const t=templateFor(d.templateId);
    if(!t||d.state!==(isJudicial(t)?'Signed':'Draft'))throw Error('This document is not ready to be filed or issued.');
    if(isJudicial(t)&&(!d.signature||d.signature.revision!==d.revision))throw Error('The current revision must be signed.');
  }else if(action==='withdraw'){
    if(!isPendingMotion(d))throw Error('Only a pending filed motion may be withdrawn.');
  }else if(action==='seal'||action==='unseal'){
    if(!published(d)&&d.state!=='Withdrawn')throw Error('Only filed, issued or withdrawn records may be sealed.');
    if((action==='seal')===!!d.sealed)throw Error('The requested seal status is already in effect.');
  }else throw Error('Invalid document action.');
}
export function nextDocumentState(t){
  if(isJudicial(t))return 'Issued';
  if(t.category==='Chambers note')return 'Recorded';
  return 'Filed';
}
export function authorFor(role,c,cfg){
  return role==='judge'?(c.assignedJudgeName||cfg.judgeName):role==='clerk'?'Office of the Clerk':role==='partyA'?c.partyA:c.partyB;
}
export function revisionSnapshot(d,action,day,actor,reason=''){
  // Preserve the immutable text, signature and metadata at each version.
  return {documentId:d.id,caseId:d.caseId,...(d.reliefRecord?{reliefRecord:d.reliefRecord}:{}),version:d.version,revision:d.revision,state:d.state,title:d.title,type:d.type,category:d.category,templateId:d.templateId,author:d.author,authorRole:d.authorRole,submittedBy:d.submittedBy||null,simulationSource:d.simulationSource||null,sections:d.sections,body:d.body,disposition:d.disposition||'',relatedDocumentId:d.relatedDocumentId||null,supersedesId:d.supersedesId||null,supersededById:d.supersededById||null,restoredFromId:d.restoredFromId||null,appellateMandateId:d.appellateMandateId||null,appellateMandateNumber:d.appellateMandateNumber||null,appellateOpinionId:d.appellateOpinionId||null,supersededByMandateId:d.supersededByMandateId||null,signature:d.signature||null,sealed:!!d.sealed,motionStatus:d.motionStatus||null,rulingId:d.rulingId||null,documentNumber:d.documentNumber,filedDate:d.filedDate||null,recordDate:d.date,action,date:day,actor,reason};
}
