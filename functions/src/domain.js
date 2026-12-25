// Pure domain rules shared by callable handlers and regression tests.
export const CASE_TYPES = ['Criminal', 'Civil', 'Family', 'Probate', 'Municipal', 'Appeal'];
export const STATUS = ['Filed', 'Pretrial', 'Hearing scheduled', 'Under advisement', 'Closed'];
export const TRANSITIONS = {
  Filed: ['Pretrial', 'Hearing scheduled', 'Closed'],
  Pretrial: ['Hearing scheduled', 'Under advisement', 'Closed'],
  'Hearing scheduled': ['Pretrial', 'Under advisement', 'Closed'],
  'Under advisement': ['Pretrial', 'Hearing scheduled', 'Closed'],
  Closed: []
};
export const PREFIX = {Criminal:'CR', Civil:'CV', Family:'FA', Probate:'PR', Municipal:'MC', Appeal:'AP'};
export const COURTS = [
  {id:'district', name:'District Court of Aequitas', level:'Trial court', types:['Criminal','Civil','Family','Probate']},
  {id:'municipal', name:'Municipal Court of Aequitas', level:'Limited jurisdiction', types:['Municipal']},
  {id:'appeals', name:'Court of Appeals', level:'Intermediate appellate court', types:['Appeal']},
  {id:'supreme', name:'Supreme Court of Aequitas', level:'Court of last resort', types:['Appeal']}
];
export const PEOPLE = [
  {id:'clerk',name:'Marian Holt',role:'Clerk of Court',office:'Office of the Clerk'},
  {id:'prosecutor',name:'Adrian Vale',role:'Prosecutor',office:'Office of the Prosecutor'},
  {id:'defense',name:'Lauren Mercer',role:'Defense Counsel',office:'Public Defender Office'},
  {id:'civil1',name:'Elliot Ward',role:'Civil Counsel',office:'Ward Legal'},
  {id:'civil2',name:'Naomi Brooks',role:'Civil Counsel',office:'Brooks & Fields'},
  {id:'family',name:'Sofia Bennett',role:'Family Counsel',office:'Bennett Legal'},
  {id:'bailiff',name:'Daniel Reed',role:'Bailiff',office:'Court Services'}
];
export const INITIAL_DAY = '2027-01-04';
export function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Use a valid date (YYYY-MM-DD).');
  const d = new Date(value+'T00:00:00Z');
  if (!Number.isFinite(+d) || d.toISOString().slice(0,10)!==value) throw new Error('Invalid calendar date.');
  return value;
}
export function advanceDate(day, n) {
  if (!Number.isInteger(n) || n < 1 || n > 30) throw new Error('Advance between 1 and 30 days.');
  const d = new Date(dateOnly(day)+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export function caseNumber(type, day, sequence) {
  if (!CASE_TYPES.includes(type) || !Number.isSafeInteger(sequence) || sequence < 1) throw new Error('Invalid case number parameters.');
  return PREFIX[type]+'-'+dateOnly(day).slice(0,4)+'-'+String(sequence).padStart(5,'0');
}
export function canTransition(from, to) { return !!TRANSITIONS[from]?.includes(to); }
export function validJurisdiction(type, courtId) { return COURTS.some(c=>c.id===courtId && c.types.includes(type)); }
export function bounded(value, label, max, min=1) {
  if(typeof value!=='string' || value.trim().length<min || value.trim().length>max) throw new Error(label+' must have '+min+'–'+max+' characters.');
  return value.trim();
}
export function makeCase({type,courtId,title,summary,partyA,partyB,priority}, day, sequence) {
  if(!validJurisdiction(type,courtId)) throw new Error('Select a court with jurisdiction over this case type.');
  if(!['Standard','Priority','Urgent'].includes(priority)) throw new Error('Invalid priority.');
  const number=caseNumber(type,day,sequence);
  return {number,type,courtId,title:bounded(title,'Caption',180),summary:bounded(summary,'Summary',8000),partyA:bounded(partyA,'First party',100),partyB:bounded(partyB,'Second party',100),priority,status:'Filed',filedDate:day,updatedDate:day};
}
export const SEED_CASES = [
  {type:'Criminal',courtId:'district',title:'State v. Rowan Pierce',summary:'The prosecution alleges unlawful entry into a commercial property. Defense counsel has requested disclosure of supporting witness statements. No findings have been made.',partyA:'State of Aequitas',partyB:'Rowan Pierce',priority:'Priority',status:'Pretrial',filing:'Criminal complaint',body:'The State files a fictional complaint alleging unlawful entry under the preliminary law of Aequitas. The allegations remain unproven.',sender:'Adrian Vale',hearing:'Arraignment and scheduling',offset:2},
  {type:'Civil',courtId:'district',title:'Hawthorne Supply Co. v. Ellis Freight',summary:'A fictional commercial dispute regarding an unpaid delivery contract. The defendant disputes the amount claimed and contends that the delivery was incomplete.',partyA:'Hawthorne Supply Co.',partyB:'Ellis Freight',priority:'Standard',status:'Filed',filing:'Civil petition',body:'Plaintiff seeks contractual damages. Defendant has not yet answered. The clerk refers the matter to chambers for initial review.',sender:'Elliot Ward',hearing:'Initial status conference',offset:5},
  {type:'Probate',courtId:'district',title:'In re Estate of Avery Lawson',summary:'A petition requests appointment of a personal representative. The court must review notice and the proposed inventory before acting.',partyA:'Estate of Avery Lawson',partyB:'Morgan Lawson, petitioner',priority:'Standard',status:'Under advisement',filing:'Petition for appointment',body:'Petitioner requests appointment as personal representative. Notice and inventory remain subject to judicial review.',sender:'Naomi Brooks',hearing:'Inventory review',offset:8},
  {type:'Municipal',courtId:'municipal',title:'City of Aequitas v. Cedar Lane Market',summary:'The fictional city alleges a licensing infraction. The business requests a hearing and indicates that renewal documents were submitted.',partyA:'City of Aequitas',partyB:'Cedar Lane Market',priority:'Standard',status:'Hearing scheduled',filing:'Municipal citation',body:'The city requests adjudication of an alleged administrative licensing violation. The citation is contested.',sender:'Marian Holt',hearing:'Contested citation hearing',offset:10}
];
