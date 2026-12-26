export const MAX_IMPORT_CHARS:number;
export const MAX_IMPORT_ROWS:number;
export const IMPORT_TEMPLATES:{id:string;title:string;category:string;caseTypes?:string[];relation?:string;sections:{key:string;label:string;required:boolean}[]}[];
export type ImportFormat='txt'|'csv'|'narrative';
export type ImportMetadata={type:string;title:string;partyA:string;partyB:string;summary:string;priority:string;courtId?:string};
export type ImportInput={format:ImportFormat;text:string;metadata?:ImportMetadata};
export type ImportItem={record:string;title?:string;name?:string;body?:string;description?:string;statement?:string;role?:string;side?:string;date?:string;time?:string;kind?:string;templateId?:string;category?:string;related?:string;key?:string;authorRole?:string;source?:string;challenge?:string;limitation?:string};
export function prepareCaseImport(data:ImportInput,day:string,sequence?:number):{case:ImportMetadata & {number:string;courtId:string;status:string};items:ImportItem[]};
