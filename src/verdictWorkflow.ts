import {activeAppellateVerdict,sentencingVerdictReference} from '../functions/src/verdictMandate.js';
import type {CaseRecord,DocumentRecord} from './types';
import type {PaperSelection} from './paperwork';
export {activeAppellateVerdict};
export function awaitingSentencing(c:CaseRecord|undefined){
 const v=activeAppellateVerdict(c);
 return !!c&&c.status!=='Closed'&&!!v?.sentencingRequired&&!v.sentencingId;
}
export function sentencingSections(c:CaseRecord|undefined){
 const v=activeAppellateVerdict(c);
 return v?.sentencingRequired?{s1:sentencingVerdictReference(v)+'\n'+v.details}:undefined;
}
export function sentencingSelection(c:CaseRecord,docs:DocumentRecord[]):PaperSelection{
 const v=activeAppellateVerdict(c);
 const existing=v&&docs.find(d=>d.caseId===c.id&&d.templateId==='sentencing'&&['Draft','Signed'].includes(d.state||'')&&!d.supersededById&&d.sections?.s1?.includes(v.verdictNumber)&&d.sections.s1.includes(v.mandateNumber));
 return existing?{id:existing.id}:{caseId:c.id,templateId:'sentencing',sections:sentencingSections(c)};
}
