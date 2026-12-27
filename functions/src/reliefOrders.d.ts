import type {CaseRecord,DocumentRecord,AppealRecord} from '../../src/types';
export interface ReliefInput {issue:string;kind:string;from:string;to:string;amount:string;share:string;frequency:string;effective:string;duration:string;terms:string}
export interface ReliefAward {issue:string;kind:string;from:string;to:string;amountCents:number|null;sharePercent:number|null;frequency:string;effective:string;duration:string;terms:string}
export interface ReliefRecord {decisionId:string;decisionNumber:string;decisionRevision:number;awards:ReliefAward[]}
export const RELIEF_TYPES:Record<string,string[]>;
export const FREQUENCIES:string[];
export function reliefSource(c:CaseRecord,docs:DocumentRecord[],appeals?:AppealRecord[]):DocumentRecord|null;
export function reliefPaused(c:CaseRecord,appeals:AppealRecord[]):boolean;
export function sourceLine(d:DocumentRecord):string;
export function relevantOrder(d:DocumentRecord,source:DocumentRecord|null):boolean;
export function determinationIssues(d:DocumentRecord):{label:string;result:string;eligible:boolean}[];
export function money(cents:number):string;
export function amountCents(value:string):number;
export function validateAwards(rows:ReliefInput[],c:CaseRecord,source:DocumentRecord):ReliefAward[];
export function awardText(awards:ReliefAward[]):string;
export function parseAwards(text:string,c:CaseRecord,source:DocumentRecord):ReliefAward[];
export function validateReliefOrder(d:DocumentRecord,c:CaseRecord,docs:DocumentRecord[],appeals:AppealRecord[]):ReliefRecord;
