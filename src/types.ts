export type CaseStatus='Filed'|'Pretrial'|'Hearing scheduled'|'Under advisement'|'Closed';
export const transitions:Record<CaseStatus,CaseStatus[]>={
  Filed:['Pretrial','Hearing scheduled','Closed'],Pretrial:['Hearing scheduled','Under advisement','Closed'],
  'Hearing scheduled':['Pretrial','Under advisement','Closed'],'Under advisement':['Pretrial','Hearing scheduled','Closed'],Closed:[]
};
export const caseTypes=['Criminal','Civil','Family','Probate','Municipal','Appeal'];
export interface Config {judgeName:string;jurisdiction:string;simulationDate:string;nextCaseSequence:number;nextDocumentSequence?:number}
export interface CaseRecord {id:string;number:string;type:string;courtId:string;title:string;summary:string;partyA:string;partyB:string;priority:string;status:CaseStatus;filedDate:string;updatedDate:string}
export type DocumentState='Draft'|'Signed'|'Filed'|'Issued'|'Recorded'|'Discarded'|'Withdrawn';
export interface Signature {name:string;date:string;revision:number}
export interface DocumentRecord {id:string;caseId:string;title:string;type:string;body:string;author:string;date:string;createdAt?:{seconds:number};updatedDate?:string;filedDate?:string;documentNumber?:string;templateId?:string;category?:string;state?:DocumentState;version?:number;revision?:number;sections?:Record<string,string>;disposition?:string;authorRole?:string;relatedDocumentId?:string|null;supersedesId?:string|null;supersededById?:string|null;signature?:Signature|null;sealed?:boolean;sealReason?:string;motionStatus?:string|null;rulingId?:string|null}
export interface DocumentRevision extends DocumentRecord {documentId:string;action:string;actor:string;reason:string}

export interface Proceeding {id:string;caseId:string;title:string;date:string;time:string;status:string;courtId:string;outcome?:string}
export interface Notice {id:string;caseId:string|null;title:string;body:string;date:string;read:boolean}
export interface Court {id:string;name:string;level:string;types:string[]}
export interface Person {id:string;name:string;role:string;office:string}
export interface Audit {id:string;date:string;action:string;detail:string;caseId:string|null;createdAt?:{seconds:number}}
export interface LegalCode {id:string;title:string;category:string;body:string;citation?:string}
export const niceDate=(s:string)=>s?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z')):'—';
