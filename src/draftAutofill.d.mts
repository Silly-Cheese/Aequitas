import type {CaseRecord,DocumentRecord,LegalCode} from './types';
import type {GuideTemplate} from './draftingGuide.mjs';
export interface AuthorityOption{id:string;title:string;source:string;citation:string;body:string}
export interface FillSuggestion{key:string;label:string;required:boolean;text:string;source:string;reason:string;existing:boolean}
export function allowsAuthority(label:string):boolean;
export function authorityOptions(codes?:LegalCode[]):AuthorityOption[];
export function authorityRank(template:GuideTemplate,caseRecord:CaseRecord|undefined,related:DocumentRecord|undefined,option:AuthorityOption):number;
export function buildAutoFill(input:{template:GuideTemplate;caseRecord?:CaseRecord;docs?:DocumentRecord[];relatedId?:string;excludeId?:string;disposition?:string;sections?:Record<string,string>;notes?:Record<string,string>;authorityIds?:string[];codes?:LegalCode[];courtName?:string}):FillSuggestion[];
export function applyAutoFill(template:GuideTemplate,sections:Record<string,string>,suggestions:FillSuggestion[],selected:string[],replace?:boolean):{sections:Record<string,string>;before:Record<string,string>;applied:Record<string,string>;error:string};
export function undoAutoFill(sections:Record<string,string>,before:Record<string,string>,applied:Record<string,string>):Record<string,string>;
