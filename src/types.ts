export type CaseStatus='Filed'|'Pretrial'|'Hearing scheduled'|'Under advisement'|'Closed';
export const transitions:Record<CaseStatus,CaseStatus[]>={
  Filed:['Pretrial','Hearing scheduled','Closed'],Pretrial:['Hearing scheduled','Under advisement','Closed'],
  'Hearing scheduled':['Pretrial','Under advisement','Closed'],'Under advisement':['Pretrial','Hearing scheduled','Closed'],Closed:[]
};
export const caseTypes=['Criminal','Civil','Family','Probate','Municipal','Appeal'];
export interface Config {judgeName:string;jurisdiction:string;simulationDate:string;nextCaseSequence:number}
export interface CaseRecord {id:string;number:string;type:string;courtId:string;title:string;summary:string;partyA:string;partyB:string;priority:string;status:CaseStatus;filedDate:string;updatedDate:string}
export interface DocumentRecord {id:string;caseId:string;title:string;type:string;body:string;author:string;date:string;createdAt?:{seconds:number}}
export interface Proceeding {id:string;caseId:string;title:string;date:string;time:string;status:string;courtId:string;outcome?:string}
export interface Notice {id:string;caseId:string|null;title:string;body:string;date:string;read:boolean}
export interface Court {id:string;name:string;level:string;types:string[]}
export interface Person {id:string;name:string;role:string;office:string}
export interface Audit {id:string;date:string;action:string;detail:string;caseId:string|null;createdAt?:{seconds:number}}
export interface LegalCode {id:string;title:string;category:string;body:string}
export const niceDate=(s:string)=>s?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z')):'—';
