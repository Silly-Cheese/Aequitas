import type {AppellateVerdictRecord,CaseRecord,CriminalVerdictDisposition,DocumentRecord,VerdictDirective} from '../../src/types';
export const VERDICT_CHANGE_OUTCOMES:string[];
export const VERDICT_DISPOSITIONS:CriminalVerdictDisposition[];
export function requiresSentencing(disposition:string):boolean;
export function activeAppellateVerdict(c:CaseRecord|undefined):AppellateVerdictRecord|null;
export function verdictDirectiveText(d:VerdictDirective,sourceCaseId:string):string;
export function sentencingVerdictReference(v:AppellateVerdictRecord):string;
export function validateAppellateSentencing(d:DocumentRecord,c:CaseRecord):void;
export function dismissalReopenText(number:string,caseId:string):string;
