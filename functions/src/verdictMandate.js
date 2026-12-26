// Explicit, fictional appellate verdict directions. Free-form mandate prose is
// never interpreted as an operative change. A player must select the effect.
export const VERDICT_CHANGE_OUTCOMES=['Reversed','Modified','Remanded','Affirmed in part'];
export const VERDICT_DISPOSITIONS=['Guilty','Not guilty','Mixed verdict'];
export const requiresSentencing=disposition=>['Guilty','Mixed verdict'].includes(disposition);
export const activeAppellateVerdict=c=>c?.appellateVerdict&&c.remandMandateId===c.appellateVerdict.mandateId?c.appellateVerdict:null;
export function verdictDirectiveText(d,sourceCaseId){
 return 'BINDING VERDICT DIRECTION — '+sourceCaseId+'\nThe originating court shall enter the following verdict: '+d.disposition+'.\nCount-by-count decision: '+d.details+'\n'+(requiresSentencing(d.disposition)?'The originating case shall reopen immediately for sentencing. No sentence is imposed by this mandate.':'No sentencing is authorized under this verdict.');
}
export function sentencingVerdictReference(v){
 return 'Appellate-directed verdict: '+v.verdictNumber+' · '+v.disposition+'\nControlling appellate mandate: '+v.mandateNumber+'.';
}
export function validateAppellateSentencing(d,c){
 const v=activeAppellateVerdict(c);
 if(!v)return;
 if(d.templateId==='criminal-verdict')throw Error('The appellate-directed verdict controls this case. A new verdict requires a subsequent controlling appellate direction.');
 if(d.templateId!=='sentencing')return;
 if(!v.sentencingRequired)throw Error('The controlling appellate verdict does not authorize sentencing.');
 if(v.sentencingId&&d.supersedesId!==v.sentencingId)throw Error('A sentencing instrument has already been issued for this verdict. Use the existing record or its authorized amendment.');
 const first=d.sections?.s1||'';
 if(!first.includes(v.verdictNumber)||!first.includes(v.mandateNumber))throw Error('Identify the current appellate-directed verdict '+v.verdictNumber+' and mandate '+v.mandateNumber+' in Convictions and verdict.');
}

export const dismissalReopenText=(number,caseId)=>'BINDING DISMISSAL DIRECTION — '+caseId+'\nThe dismissal order '+number+' is set aside. Reopen the originating case for a new determination or further proceedings. No verdict or sentence is entered by this direction.';
