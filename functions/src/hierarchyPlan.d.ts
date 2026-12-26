import type {DocumentRecord,HierarchyDirective,HierarchyScope} from '../../src/types';
export const HIERARCHY_EFFECTS:Record<string,string>;
export const hierarchyChangingOutcomes:string[];
export const HIERARCHY_TRIAL_TEMPLATES:string[];
export function hierarchyScope(docs:DocumentRecord[],caseId:string):HierarchyScope[];
export function hierarchyScopeKey(rows:HierarchyScope[]):string;
export function hierarchyText(p:HierarchyDirective):string;
