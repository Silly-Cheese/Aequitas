// Shared decision rules for the fictional court. Existing paperwork remains authoritative.
import {activeAppellateVerdict,requiresSentencing} from './verdictMandate.js';
export const penalCase=c=>['Criminal','Municipal'].includes(c?.type);
export const decisionTemplate=c=>({Criminal:'criminal-verdict',Municipal:'criminal-verdict',Civil:'civil-verdict',Family:'family-determination',Probate:'probate-determination'})[c?.type];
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
 if(!penalCase(c)||activeAppellateVerdict(c))return;
 const s=trialState(c,docs);
 if(s.conflict)throw Error('Resolve competing verdicts or sentences before closure.');
 if(s.verdict&&requiresSentencing(s.verdict.disposition)&&(!s.sentence||selected!==s.sentence.id))throw Error('Close this case using the issued sentence that references the current guilty verdict.');
 if(s.verdict?.disposition==='Not guilty'&&s.hasSentence)throw Error('Review the conflicting sentence and acquittal before closure.');
}
export function trialVerdictPatch(d,c){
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
