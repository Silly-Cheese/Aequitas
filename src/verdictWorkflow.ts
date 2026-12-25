import {activeAppellateVerdict,sentencingVerdictReference} from '../functions/src/verdictMandate.js';
import {trialState} from '../functions/src/trialDecisions.js';
import type {CaseRecord,DocumentRecord} from './types';
import type {PaperSelection} from './paperwork';
export {activeAppellateVerdict};
export function awaitingSentencing(c:CaseRecord|undefined,docs?:DocumentRecord[]){
 const v=activeAppellateVerdict(c);
 return !!c&&c.status!=='Closed'&&(v?!!v.sentencingRequired&&!v.sentencingId:docs?trialState(c,docs).needsSentence:!!c.awaitingSentencing);
}
export function sentencingSections(c:CaseRecord|undefined,docs:DocumentRecord[]=[]){
 const v=activeAppellateVerdict(c);
 if(v?.sentencingRequired)return {s1:sentencingVerdictReference(v)+'\n'+v.details};
 const trial=c&&trialState(c,docs).verdict;
 return trial&&trial.disposition!=='Not guilty'?{s1:'Controlling verdict: '+trial.documentNumber+' · '+trial.disposition+(c?.sentenceRemand&&c.remandMandateId===c.sentenceRemand.mandateId?'\nControlling resentencing mandate: '+c.sentenceRemand.mandateNumber:'')+'\n'+(trial.sections?.s3||'')}:undefined;
}
export function sentencingSelection(c:CaseRecord,docs:DocumentRecord[]):PaperSelection{
 const v=activeAppellateVerdict(c);
 const existing=v&&docs.find(d=>d.caseId===c.id&&d.templateId==='sentencing'&&['Draft','Signed'].includes(d.state||'')&&!d.supersededById&&d.sections?.s1?.includes(v.verdictNumber)&&d.sections.s1.includes(v.mandateNumber));
 return existing?{id:existing.id}:{caseId:c.id,templateId:'sentencing',sections:sentencingSections(c,docs)};
}
