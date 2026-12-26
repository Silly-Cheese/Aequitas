export type CaseStatus='Filed'|'Pretrial'|'Hearing scheduled'|'Under advisement'|'Closed';
export const transitions:Record<CaseStatus,CaseStatus[]>={
  Filed:['Pretrial','Hearing scheduled','Closed'],Pretrial:['Hearing scheduled','Under advisement','Closed'],
  'Hearing scheduled':['Pretrial','Under advisement','Closed'],'Under advisement':['Pretrial','Hearing scheduled','Closed'],Closed:[]
};
export const caseTypes=['Criminal','Civil','Family','Probate','Municipal','Appeal'];
export interface Config {judgeName:string;jurisdiction:string;simulationDate:string;nextCaseSequence:number;nextDocumentSequence?:number;automationEnabled?:boolean;autoIntake?:boolean;intakeInterval?:number;judicialTitle?:string;judicialCourtId?:string}
export type CriminalVerdictDisposition='Guilty'|'Not guilty'|'Mixed verdict';
export interface VerdictDirective {disposition:CriminalVerdictDisposition;details:string}
export interface AppellateVerdictRecord extends VerdictDirective {appealId:string;mandateId:string;mandateNumber:string;verdictId:string;verdictNumber:string;priorVerdictId:string;priorVerdictNumber:string;date:string;sentencingRequired:boolean;sentencingId:string|null;sentencingNumber:string|null;sentencingDate?:string}
export interface SentenceRemandRecord {appealId:string;mandateId:string;mandateNumber:string;priorSentenceId:string;priorSentenceNumber:string;verdictId:string;verdictNumber:string;date:string}
export interface CaseRecord {sentenceRemand?:SentenceRemandRecord;id:string;number:string;type:string;courtId:string;title:string;summary:string;partyA:string;partyB:string;priority:string;status:CaseStatus;filedDate:string;updatedDate:string;generated?:boolean;scenarioId?:string;attorneyAId?:string;attorneyBId?:string;appealId?:string;sourceCaseId?:string;assignedJudgeName?:string;remandFromId?:string;remandMandateId?:string;closedDate?:string|null;closingDecisionId?:string|null;closingDecisionNumber?:string|null;appellateVerdict?:AppellateVerdictRecord;awaitingSentencing?:boolean}
export type DocumentState='Draft'|'Signed'|'Filed'|'Issued'|'Recorded'|'Discarded'|'Withdrawn';
export interface Signature {name:string;date:string;revision:number}
export interface DocumentRecord {id:string;caseId:string;title:string;type:string;body:string;author:string;date:string;createdAt?:{seconds:number};updatedDate?:string;filedDate?:string;documentNumber?:string;templateId?:string;category?:string;state?:DocumentState;version?:number;revision?:number;sections?:Record<string,string>;disposition?:string;authorRole?:string;relatedDocumentId?:string|null;supersedesId?:string|null;supersededById?:string|null;signature?:Signature|null;sealed?:boolean;sealReason?:string;motionStatus?:string|null;rulingId?:string|null;simulated?:boolean;simulationSource?:string;submittedBy?:string;appellateMandateId?:string|null;appellateMandateNumber?:string|null;appellateOpinionId?:string|null;supersededByMandateId?:string|null}
export interface DocumentRevision extends DocumentRecord {documentId:string;action:string;actor:string;reason:string}

export interface Proceeding {id:string;caseId:string;title:string;date:string;time:string;status:string;courtId:string;outcome?:string;kind?:string;hearingId?:string}
export interface Notice {id:string;caseId:string|null;title:string;body:string;date:string;read:boolean}
export interface Court {id:string;name:string;level:string;types:string[]}
export interface Person {id:string;name:string;role:string;office:string;strategy?:string}
export interface Audit {id:string;date:string;action:string;detail:string;caseId:string|null;createdAt?:{seconds:number}}
export interface LegalCode {id:string;title:string;category:string;body:string;citation?:string}
export const niceDate=(s:string)=>s?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z')):'—';

export interface SimulationEvent {id:string;kind:string;dueDate:string;caseId:string|null;status:string;outcome?:string;processedDate?:string}
export interface Deadline {id:string;caseId:string;title:string;dueDate:string;party:string;status:string;source:string;reason?:string;documentId?:string}
export interface CaseOffer {id:string;caseId:string;documentId:string;kind:string;terms:string;revision:number;status:string;date:string;reason?:string;previousOfferId?:string|null}
export interface Evidence {id:string;caseId:string;title:string;description:string;code:string;side:string;source:string;challenge:string;status:string;ruling?:string;rulingDate?:string;rulingHearingId?:string}
export interface Witness {id:string;caseId:string;name:string;role:string;side:string;statement:string;limitation:string;status:string}
export interface Hearing {id:string;caseId:string;docketId:string;title:string;kind:string;mode:string;state:string;phase:string;version:number;date:string;concludedDate?:string;outcome?:string;currentWitnessId:string|null;offeredEvidenceId:string|null;pendingObjection:{kind:string;side:string;ground:string}|null;heardWitnessIds:string[];jurors:{id:string;name:string;status:string}[];juryReplacements?:number;juryResult:{result:string;admittedCount:number;testifiedCount:number;explanation:string}|null}
export interface TranscriptEntry {id:string;hearingId:string;caseId:string;sequence:number;date:string;phase:string;speaker:string;kind:string;text:string}
export interface AppealIssue {number:number;question:string;standard:string;relief:string}
export interface AppealFinding {number:number;result:string;reason:string;references:number[]}
export interface AppealReview {version:number;panelVersion:number;disposition:string;findings:AppealFinding[];overall:string;date:string}
export interface DismissalImplementation {appealId:string;mandateId:string;mandateNumber:string;priorDismissalId:string;priorDismissalNumber:string;date:string}
export interface AppealRecord {dismissalReopen?:boolean;dismissalImplementation?:DismissalImplementation;sentenceImplementation?:SentenceRemandRecord;issueList?:AppealIssue[];panelVersion?:number;review?:AppealReview;submittedDate?:string;submissionMode?:string;submissionNote?:string;argumentMinutesId?:string|null;submissionRecordId?:string|null;opinionDate?:string;mandateDate?:string;id:string;caseId:string;sourceCaseId:string;sourceDecisionId:string;sourceDecisionVersion:number;sourceDecisionNumber:string;sourceDecisionTitle:string;sourceDecisionAuthor:string;noticeId:string;courtId:string;appellant:string;respondent:string;issues:string;relief:string;standard:string;stage:string;dueDate:string|null;filedDate:string;recordCount:number;panel:string[];votes:Record<string,string>;majorityDisposition?:string|null;briefs:{opening?:string;response?:string};opinionId:string|null;opinionNumber?:string;outcome?:string;mandateId:string|null;mandateNumber?:string;publication:string;separateOpinions:{judge:string;type:string;documentId:string}[];verdictDirective?:VerdictDirective|null;verdictImplementation?:AppellateVerdictRecord;higherReview?:{caseId:string;mandateId:string;outcome:string;date:string}}
export interface AppealRecordItem {id:string;appealId:string;position:number;sourceId:string;collection:string;title:string;body:string;date:string;documentNumber:string|null;version:number|null;author:string|null;state:string|null;sealed:boolean;sequence:number|null;hearingId:string|null;disposition:string|null}
export interface Precedent {id:string;caseId:string;courtId:string;title:string;caption:string;citation:string;sequence?:number;holding:string;opinionId:string;opinionNumber:string;outcome:string;date:string;authorityStatus:string;scope:string;history:{byId:string;citation:string;treatment:string;reason:string;date:string}[]}
export interface Appointment {id:string;judgeName:string;courtId:string;title:string;date:string;reason:string;previousTitle:string}
export interface JudicialAssignment {id:string;caseId:string;previousJudge:string;assignedJudge:string;reason:string;date:string}
export interface ChambersTask {id:string;caseId:string|null;documentId:string|null;title:string;detail:string;dueDate:string|null;priority:string;status:string;version:number;date:string;updatedDate:string;resolution?:string;resolvedDate?:string}
export interface ComplianceItem {id:string;caseId:string;orderId:string;orderNumber:string;orderVersion:number;title:string;terms:string;responsible:string;dueDate:string;status:string;version:number;date:string;updatedDate:string;lastReview?:string;lastReviewDate?:string;lastAuthorityId?:string|null}
export interface ComplianceReview {id:string;itemId:string;caseId:string;status:string;action:string;reason:string;date:string;version:number;orderId:string|null;orderNumber:string|null}
export interface CaseClosure {id:string;caseId:string;decisionId:string;decisionNumber:string;decisionVersion:number;reason:string;date:string;judgeName:string}
