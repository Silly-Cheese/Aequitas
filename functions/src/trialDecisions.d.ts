import type {CaseRecord,DocumentRecord} from '../../src/types';
export function penalCase(c?:CaseRecord):boolean;
export function decisionTemplate(c?:CaseRecord):string|undefined;
export function currentRecords(c:CaseRecord,docs:DocumentRecord[],template:string):DocumentRecord[];
export function trialState(c:CaseRecord,docs:DocumentRecord[]):{verdict:DocumentRecord|null;sentence:DocumentRecord|null;conflict:boolean;hasSentence:boolean;needsSentence:boolean};
export function referencesVerdict(sentence:DocumentRecord,verdict:DocumentRecord):boolean;
export function verdictCounts(verdict:DocumentRecord|null):{number:number;label:string;result:'Guilty'|'Not guilty'}[];
export function sentenceTotals(terms:{custody:string;supervision:string;fine:string;restitution:string}[],mode:string,credit:string,municipal?:boolean):{custody:number;supervision:number;credit:number;remaining:number;fine:number;restitution:number};
