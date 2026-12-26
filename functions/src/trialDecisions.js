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
 if(d.templateId==='sentencing')validateSentenceKinds(d,c,docs);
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

// Fictional sentencing choices, ranked only for describing the controlling
// custodial disposition. Life and capital sentences are never months or infinity.
export const SENTENCE_KINDS=['Fixed term','Life imprisonment (parole eligible)','Life imprisonment (without parole)','Death penalty'];
export const SPECIAL_SENTENCE_CONFIRMATION='The Court confirms the selected special sentence is authorized by the fictional case record and its stated findings.';
export const sentenceKind=term=>SENTENCE_KINDS.includes(term.custodyKind)?term.custodyKind:'Fixed term';
export function controllingCustody(kinds){
 return SENTENCE_KINDS[Math.max(0,...kinds.map(k=>SENTENCE_KINDS.indexOf(k)))];
}
export const sentenceDispositionLine=(label,kind)=>label+' — '+kind;
export const controllingCustodyLine=kind=>'Controlling custodial disposition: '+kind+'.';
// Detect express operative capital sentencing, not a mere mention of capital punishment.
export const isCapitalSentence=d=>d?.templateId==='sentencing'&&(
 (d.sections?.s3||'').split('\n').some(line=>line.trim()==='Sentence type: Death penalty')||
 (d.sections?.s5||'').split('\n').some(line=>line.trim()===controllingCustodyLine('Death penalty'))
);

// Newly structured sentencing orders are checked against the actual conviction record
// at signature and again on issuance. Legacy free-form sentences remain supported.
export function validateSentenceKinds(d,c,docs){
 const sections=d.sections||{},lines=(sections.s3||'').split('\n');
 const rows=lines.flatMap((line,i)=>line.startsWith('Sentence type:')?[{label:lines[i-1]?.trim(),kind:line.slice('Sentence type:'.length).trim(),start:i}]:[]);
 if(!rows.length)return;
 if(rows.some(r=>!r.label||!SENTENCE_KINDS.includes(r.kind))||new Set(rows.map(r=>r.label)).size!==rows.length)throw Error('Review the distinct convicted counts and their selected sentence types.');
 const specials=rows.filter(r=>r.kind!=='Fixed term');
 if(specials.length&&(c.type!=='Criminal'||c.courtId!=='district'))throw Error('Life imprisonment and the death penalty are available only in fictional criminal district-court proceedings.');
 const verdicts=currentRecords(c,docs,'criminal-verdict');
 const v=verdicts.length===1?verdicts[0]:null;
 if(!v||!requiresSentencing(v.disposition)||!referencesVerdict(d,v))throw Error('Structured sentencing requires the exact current issued convicted verdict.');
 const counts=verdictCounts(v);
 const expected=counts.filter(r=>r.result==='Guilty').map(r=>'Count '+r.number+': '+r.label);
 if(counts.length&&(rows.length!==expected.length||rows.some(r=>!expected.includes(r.label))))throw Error('Selected sentence types must cover exactly the convicted counts; acquitted counts cannot be sentenced.');
 const first=(sections.s1||'').split('\n').map(x=>x.trim()),operative=(sections.s5||'').split('\n'),implementation=(sections.s4||'').split('\n');
 if(rows.some(r=>!first.includes(r.label)||!operative.includes(sentenceDispositionLine(r.label,r.kind))))throw Error('Identify each selected count and its sentence type in the convictions and operative order.');
 if(!specials.length)return;
 const kind=controllingCustody(rows.map(r=>r.kind)),controlling=controllingCustodyLine(kind);
 if(!operative.includes(controlling)||!implementation.includes(controlling))throw Error('State the controlling special custodial disposition in both the implementation and operative sections.');
 if(!/^Special sentencing authority and findings:[ \t]*\S/m.test(sections.s2||'')||!operative.includes(SPECIAL_SENTENCE_CONFIRMATION))throw Error('Record the fictional authority, specific findings and express confirmation for a life or capital sentence.');
 for(const [i,r] of rows.entries()){
  const end=rows[i+1]?.start===undefined?lines.length:rows[i+1].start-1;
  const block=lines.slice(r.start+1,end).join('\n');
  if(r.kind===SENTENCE_KINDS[1]&&!/^Parole eligibility and review:[ \t]*\S/m.test(block))throw Error('Specify parole eligibility and review terms for each parole-eligible life sentence.');
 }
 if(rows.some(r=>r.kind==='Death penalty')&&!/^Capital review directions:[ \t]*\S/m.test(sections.s4||''))throw Error('Record capital-case review directions before signing this fictional sentence.');
}

// The game's calculator does not recommend penalties or apply real-world law.
export function sentenceTotals(terms,mode,credit,municipal=false){
 const num=x=>Math.max(0,Number.isFinite(Number(x))?Number(x):0);
 const kind=municipal?'Fixed term':controllingCustody(terms.map(sentenceKind));
 const finite=terms.filter(t=>sentenceKind(t)==='Fixed term');
 const duration=k=>municipal?0:mode==='Concurrent'?Math.max(0,...finite.map(t=>num(t[k]))):finite.reduce((sum,t)=>sum+num(t[k]),0);
 const money=k=>terms.reduce((sum,t)=>sum+Math.round(num(t[k])*100),0)/100;
 const fixedCustody=duration('custody'),creditApplied=Math.min(fixedCustody,num(credit)),fixedRemaining=fixedCustody-creditApplied;
 return {kind,custody:kind==='Fixed term'?fixedCustody:null,supervision:duration('supervision'),credit:creditApplied,remaining:kind==='Fixed term'?fixedRemaining:null,fixedCustody,fixedRemaining,fine:money('fine'),restitution:money('restitution')};
}
