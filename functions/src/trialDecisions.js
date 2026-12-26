// Shared decision rules for the fictional court. Existing paperwork remains authoritative.
import {activeAppellateVerdict,requiresSentencing} from './verdictMandate.js';
export const penalCase=c=>['Criminal','Municipal'].includes(c?.type);
export const decisionTemplate=c=>({Criminal:'criminal-verdict',Municipal:'criminal-verdict',Civil:'civil-verdict',Family:'family-determination',Probate:'probate-determination'})[c?.type];
export const TRIAL_ENDING_TEMPLATES=['criminal-verdict','civil-verdict','family-determination','probate-determination','judgment','sentencing','case-dismissal'];
export const dismissalGrounds=['Granted motion to dismiss','Lack of jurisdiction','Procedural defect','Insufficient legal basis','Voluntary withdrawal / abandonment','Mootness','Other fictional legal ground'];
export const dismissalDispositions=['Dismissed with prejudice','Dismissed without prejudice'];
export const currentRecords=(c,docs,template)=>docs.filter(d=>d.caseId===c.number&&d.state==='Issued'&&!d.supersededById&&d.templateId===template);
export function trialState(c,docs){
 const verdicts=penalCase(c)?currentRecords(c,docs,'criminal-verdict'):[];
 const sentences=penalCase(c)?currentRecords(c,docs,'sentencing'):[];
 const verdict=verdicts.length===1?verdicts[0]:null;
 const directed=activeAppellateVerdict(c);
 const sentence=verdict&&sentences.length===1&&(directed?sentences[0].documentNumber===directed.sentencingNumber:referencesVerdict(sentences[0],verdict))?sentences[0]:null;
 return {verdict,sentence,conflict:verdicts.length>1||sentences.length>1,hasSentence:sentences.length>0,needsSentence:!!verdict&&requiresSentencing(verdict.disposition)&&!sentence};
}
export function referencesVerdict(sentence,verdict){
 const number=verdict?.documentNumber;
 return !!number&&(sentence.sections?.s1||'').split(/[^A-Za-z0-9-]+/).includes(number);
}
// For structured verdicts only; older free-text verdicts are reviewed manually.
export function verdictCounts(verdict){
 const lines=(verdict?.sections?.s3||'').split('\n').filter(s=>/^Count \d+ \|/.test(s));
 return lines.map(s=>{const m=s.match(/^Count (\d+) \| ([^|]+) \| (Guilty|Not guilty)$/);return m?{number:Number(m[1]),label:m[2].trim(),result:m[3]}:null}).filter(Boolean);
}
export function validateTrialInstrument(d,c,docs){
 if(!TRIAL_ENDING_TEMPLATES.includes(d.templateId))return;
 const current=docs.filter(x=>x.caseId===c.number&&x.state==='Issued'&&!x.supersededById&&TRIAL_ENDING_TEMPLATES.includes(x.templateId));
 if(d.templateId==='case-dismissal'){
  if(!decisionTemplate(c))throw Error('Use a trial case for an order of dismissal.');
  if(activeAppellateVerdict(c)||c.sentenceRemand&&c.remandMandateId===c.sentenceRemand.mandateId)throw Error('The controlling appellate verdict or sentencing mandate cannot be replaced by a dismissal.');
  if(current.length)throw Error('An issued trial decision already controls the matter. Use the appropriate appellate process rather than dismissing it.');
  if(d.supersedesId)throw Error('A dismissal must be a separate judicial instrument.');
  if(!dismissalDispositions.includes(d.disposition))throw Error('Select a dismissal disposition.');
  if(!d.sections?.s4?.toLowerCase().includes(d.disposition.toLowerCase())||!d.sections.s4.includes(c.number))throw Error('The operative order must expressly state the selected dismissal type and identify this case number.');
  return;
 }
 if(current.some(x=>x.templateId==='case-dismissal'))throw Error('An issued dismissal controls the case. Reversal through an appellate mandate is required before entering another trial decision.');
 if(!penalCase(c)||activeAppellateVerdict(c)||!['criminal-verdict','sentencing'].includes(d.templateId))return;
 const s=trialState(c,docs);
 const remand=c.sentenceRemand&&c.remandMandateId===c.sentenceRemand.mandateId?c.sentenceRemand:null;
 if(remand&&d.templateId==='criminal-verdict')throw Error('The existing verdict controls this sentencing remand. Only the sentence was reversed.');
 if(remand&&d.templateId==='sentencing'&&!(d.sections?.s1||'').split(/[^A-Za-z0-9-]+/).includes(remand.mandateNumber))throw Error('Identify the controlling resentencing mandate '+remand.mandateNumber+' in Convictions and verdict.');
 if(s.conflict)throw Error('Multiple current verdicts or sentences exist. Review the record before entering another decision.');
 if(d.templateId==='criminal-verdict'){
  if(s.verdict&&d.supersedesId!==s.verdict.id)throw Error('A current verdict already exists. Open it for an authorized amendment or appeal.');
  if(s.hasSentence)throw Error('An issued sentence already exists. Review or appeal the controlling decision before changing the verdict.');
  const rows=verdictCounts(d);
  if(rows.length){
   const guilty=rows.filter(r=>r.result==='Guilty').length;
   const disposition=guilty===rows.length?'Guilty':guilty===0?'Not guilty':'Mixed verdict';
   if(disposition!==d.disposition||new Set(rows.map(r=>r.number)).size!==rows.length)throw Error('Count-by-count decisions must match the selected overall verdict.');
  }
 }else{
  if(!s.verdict||!requiresSentencing(s.verdict.disposition))throw Error('Sentencing requires a current issued guilty or mixed verdict.');
  if(!referencesVerdict(d,s.verdict))throw Error('Identify the controlling verdict '+s.verdict.documentNumber+' in Convictions and verdict.');
  if(s.hasSentence&&!docs.some(x=>x.id===d.supersedesId&&x.templateId==='sentencing'&&x.state==='Issued'&&!x.supersededById))throw Error('A sentence already exists. Use its authorized amendment rather than a second sentence.');
 }
}
export function validateTrialClosure(c,docs,selected){
 const dismissals=currentRecords(c,docs,'case-dismissal');
 if(dismissals.length){
  if(dismissals.length!==1||selected!==dismissals[0].id||docs.some(d=>d.caseId===c.number&&d.state==='Issued'&&!d.supersededById&&d.templateId!=='case-dismissal'&&TRIAL_ENDING_TEMPLATES.includes(d.templateId)))throw Error('Close the case using the single controlling dismissal order; review any competing issued decisions first.');
  return;
 }
 if(!penalCase(c)||activeAppellateVerdict(c))return;
 const s=trialState(c,docs);
 if(s.conflict)throw Error('Resolve competing verdicts or sentences before closure.');
 if(s.verdict&&requiresSentencing(s.verdict.disposition)&&(!s.sentence||selected!==s.sentence.id))throw Error('Close this case using the issued sentence that references the current guilty verdict.');
 if(s.verdict?.disposition==='Not guilty'&&s.hasSentence)throw Error('Review the conflicting sentence and acquittal before closure.');
}
export function trialVerdictPatch(d,c){
 if(d.templateId==='case-dismissal')return {status:'Under advisement',awaitingSentencing:false};
 if(!penalCase(c)||activeAppellateVerdict(c))return null;
 if(d.templateId==='criminal-verdict')return {status:'Under advisement',awaitingSentencing:requiresSentencing(d.disposition)};
 if(d.templateId==='sentencing')return {awaitingSentencing:false};
 return null;
}

// The game's calculator does not recommend penalties or apply real-world law.
export function sentenceTotals(terms,mode,credit,municipal=false){
 const num=x=>Math.max(0,Number.isFinite(Number(x))?Number(x):0);
 const duration=k=>municipal?0:mode==='Concurrent'?Math.max(0,...terms.map(t=>num(t[k]))):terms.reduce((sum,t)=>sum+num(t[k]),0);
 const money=k=>terms.reduce((sum,t)=>sum+Math.round(num(t[k])*100),0)/100;
 const custody=duration('custody'),creditApplied=Math.min(custody,num(credit));
 return {custody,supervision:duration('supervision'),credit:creditApplied,remaining:custody-creditApplied,fine:money('fine'),restitution:money('restitution')};
}
