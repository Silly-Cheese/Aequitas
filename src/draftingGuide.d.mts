import type {CaseRecord,DocumentRecord} from './types';
export interface SectionGuide{question:string;include:string;example:string;warning:string}
export interface GuideTemplate{id:string;category:string;relation?:string;dispositions?:string[];sections:{key:string;label:string;required:boolean}[]}
export function guideFor(label:string):SectionGuide;
export function hasSpecificGuide(label:string):boolean;
export function templateGuide(t:GuideTemplate):{purpose:string;checks:string[]};
export function dispositionGuide(value:string):string;
export function hasDispositionGuide(value:string):boolean;
export function draftReadiness(t:GuideTemplate|undefined,fields:{caseId:string;title:string;relatedId:string;disposition:string;sections:Record<string,string>}):{total:number;completed:number;missing:{key:string;label:string}[]};
export function relatedRecordBackground(c:CaseRecord|undefined,docs:DocumentRecord[],relatedId:string,excludeId?:string):string;
export function backgroundEligible(label:string):boolean;
