// Shared packet parser and validation. The browser previews; the callable repeats
// the exact validation before it makes any authoritative Firestore writes.
import {bounded,makeCase,dateOnly} from './domain.js';
import {TEMPLATES,templateFor,validateDraft,verifyRelation} from './paperwork.js';
import {PROCEEDING_KINDS} from './simulation.js';
export const MAX_IMPORT_CHARS=300000;
export const MAX_IMPORT_ROWS=60;
const FIELDS={case:['type','title','partyA','partyB','summary','priority','courtId'],record:['title','body','side'],issue:['title','description'],filing:['key','template','title','side','related','s1','s2','s3','s4','s5','s6','s7','s8','s9','s10'],motion:['key','template','title','side','related','s1','s2','s3','s4','s5','s6','s7','s8','s9','s10'],evidence:['title','description','source','challenge','side'],witness:['name','role','statement','limitation','side'],hearing:['title','kind','date','time'],deadline:['title','date','side']};
export const IMPORT_TEMPLATES=TEMPLATES.filter(t=>['Party filing','Motion'].includes(t.category)&&!['plea-proposal','settlement-proposal','compliance-report'].includes(t.id));
const clean=(v)=>v.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
const fail=(s)=>{throw Error(s)};
function content(raw){if(typeof raw!=='string'||!raw.trim()||raw.length>MAX_IMPORT_CHARS)fail('Choose a nonempty packet of at most 300,000 characters.');return clean(raw);}
function validateFields(row){const allowed=FIELDS[row.record];if(!allowed)fail('Unknown record type: '+row.record+'.');for(const k of Object.keys(row.fields))if(!allowed.includes(k))fail('Unknown field '+k+' for ['+row.record+'].');return row;}
function stripFence(s){const m=s.trim().match(/^```(?:txt|text|csv)?\s*\n([\s\S]*)\n```$/i);return m?m[1]:s;}
export function parseTextPacket(raw){
 const rows=[];let row=null,field=null;
 for(const [i,line] of stripFence(content(raw)).split('\n').entries()){
  if(/^\s{2,}|^\t/.test(line)&&row&&field){row.fields[field]+='\n'+line.replace(/^(?: {2}|\t)/,'');continue;}
  const trimmed=line.trim();if(!trimmed||trimmed.startsWith('#')||(!rows.length&&trimmed==='AEQUITAS CASE PACKET 1'))continue;
  const heading=trimmed.match(/^\[([a-z]+)\]$/i);
  if(heading){row={record:heading[1].toLowerCase(),fields:Object.create(null),location:'Line '+(i+1)};rows.push(row);field=null;if(rows.length>MAX_IMPORT_ROWS+1)fail('A packet may contain at most 60 related items.');continue;}
  const pair=line.match(/^([A-Za-z][A-Za-z0-9]*):\s?(.*)$/);
  if(!row||!pair)fail('Line '+(i+1)+': use [record type], field: value, or indent continuation lines by two spaces.');
  field=pair[1];if(Object.hasOwn(row.fields,field))fail('Line '+(i+1)+': duplicate field '+field+'.');row.fields[field]=pair[2];
 }
 return rows.map(validateFields);
}
// RFC 4180-style quoted cells, including embedded newlines, doubled quotes and commas.
function csvRows(raw){
 const s=stripFence(content(raw));let rows=[],row=[],cell='',quoted=false,closed=false;
 function pushCell(){row.push(cell);cell='';closed=false;}
 function pushRow(){pushCell();if(row.some(x=>x.trim()))rows.push(row);row=[];if(rows.length>MAX_IMPORT_ROWS+2)fail('A packet may contain at most 60 related items.');}
 for(let i=0;i<s.length;i++){
  const ch=s[i];if(quoted){if(ch==='"'){if(s[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=ch;continue;}
  if(ch===','){pushCell();continue;}if(ch==='\n'){pushRow();continue;}
  if(closed)fail('Unexpected character after a quoted CSV cell.');
  if(ch==='"'){if(cell)fail('CSV quote must start a cell.');quoted=true;continue;}cell+=ch;
 }
 if(quoted)fail('CSV has an unclosed quoted cell.');if(cell||row.length||closed)pushRow();return rows;
}
export function parseCsvPacket(raw){
 const [header,...rows]=csvRows(raw);if(!header)fail('CSV is empty.');const columns=header.map(h=>h.trim());
 if(!columns.includes('record')||new Set(columns).size!==columns.length)fail('CSV needs a unique record column and unique field headers.');
 const allowed=new Set(['record',...Object.values(FIELDS).flat()]);if(columns.some(h=>!allowed.has(h)))fail('CSV has an unknown or blank column. Download the starter CSV for supported fields.');
 return rows.map((values,i)=>{
  if(values.length!==columns.length)fail('CSV row '+(i+2)+' has the wrong number of cells.');
  const fields=Object.create(null);let record='';for(let j=0;j<columns.length;j++){const v=values[j].trim(),k=columns[j];if(k==='record')record=v.toLowerCase();else if(v)fields[k]=v;}
  return validateFields({record,fields,location:'CSV row '+(i+2)});
 });
}
function side(value,allowCourt=false){if(!['partyA','partyB',...(allowCourt?['Court']:[])].includes(value))fail('Choose side: partyA, partyB'+(allowCourt?', or Court': '')+'.');return value;}
function key(value){if(typeof value!=='string'||! /^[A-Za-z0-9_-]{1,50}$/.test(value))fail('Use an alphanumeric filing key (up to 50 characters).');return value;}
function future(v,day){const date=dateOnly(v);if(date<day)fail('Date cannot precede the current simulation date ('+day+').');return date;}
const field=(f,n,max,label=n,min=1)=>bounded(f[n]??'',label,max,min);
function narrativeRows(data){
 const a=data.metadata;if(!a||typeof a!=='object'||Array.isArray(a))fail('Enter the case details first.');
 const source=content(data.text).trim(),parts=[];let rest=source;
 while(rest.length){let end=Math.min(30000,rest.length);if(end<rest.length){const split=rest.lastIndexOf('\n',end-1);if(split>20000)end=split+1;if(/[\uD800-\uDBFF]/.test(rest[end-1]))end--;}parts.push(rest.slice(0,end));rest=rest.slice(end);}
 return [{record:'case',fields:Object.fromEntries(FIELDS.case.map(k=>[k,a[k]??''])),location:'Case details'},...parts.map((body,i)=>({record:'record',fields:{title:'Imported case narrative'+(parts.length>1?' — part '+(i+1)+' of '+parts.length:''),body,side:'Court'},location:'Narrative part '+(i+1)}))];
}
export function prepareCaseImport(data,day,sequence=1){
 if(!data||typeof data!=='object')fail('Choose a case packet.');
 const rows=data.format==='txt'?parseTextPacket(data.text):data.format==='csv'?parseCsvPacket(data.text):data.format==='narrative'?narrativeRows(data):fail('Choose TXT, CSV, or narrative import.');
 if(rows.length<1||rows[0].record!=='case'||rows.slice(1).some(r=>r.record==='case'))fail('Each packet must start with exactly one [case] or case row.');
 if(rows.length>MAX_IMPORT_ROWS+1)fail('A packet may contain at most 60 related items.');
 const f=rows[0].fields,type=f.type;if(!['Criminal','Civil','Family','Probate','Municipal'].includes(type))fail('Case type must be Criminal, Civil, Family, Probate or Municipal. Register appeals through the Appeals workspace.');
 const c=makeCase({type,courtId:f.courtId||(type==='Municipal'?'municipal':'district'),title:f.title,summary:f.summary,partyA:f.partyA,partyB:f.partyB,priority:f.priority||'Standard'},day,sequence);
 const items=[],filings=new Map();
 for(const [i,row] of rows.slice(1).entries()){
  try{
   const f=row.fields,r=row.record;let item;
   if(r==='issue'){if(items.filter(x=>x.record==='issue').length>=10)fail('Import up to 10 individual charges, claims or issues.');item={record:r,title:field(f,'title',180),description:field(f,'description',3000)};}
   if(r==='record')item={record:r,title:field(f,'title',180),body:field(f,'body',30000),side:side(f.side||'Court',true)};
   if(r==='evidence')item={record:r,title:field(f,'title',180),description:field(f,'description',10000),source:field(f,'source',200),challenge:field(f,'challenge',1000,'challenge',0),side:side(f.side,true)};
   if(r==='witness')item={record:r,name:field(f,'name',100),role:field(f,'role',180),statement:field(f,'statement',8000),limitation:field(f,'limitation',3000),side:side(f.side,true)};
   if(r==='hearing'){
    if(!PROCEEDING_KINDS.includes(f.kind))fail('Choose a valid proceeding kind.');if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time))fail('Use a 24-hour time HH:MM.');
    item={record:r,title:field(f,'title',180),kind:f.kind,date:future(f.date,day),time:f.time};
   }
   if(r==='deadline')item={record:r,title:field(f,'title',180),date:future(f.date,day),side:side(f.side,true)};
   if(r==='filing'||r==='motion'){
    const t=templateFor(f.template||(r==='motion'?'motion-general':''));
    if(!t||!IMPORT_TEMPLATES.includes(t)||(r==='motion'&&t.category!=='Motion'))fail('Choose an eligible party-filing or motion template. Judicial instruments and appeals must use their normal workflow.');
    const k=key(f.key||'filing-'+(i+1));if(filings.has(k))fail('Duplicate filing key '+k+'.');
    const sections=Object.fromEntries(Object.entries(f).filter(([k])=>/^s\d+$/.test(k)));
    const v=validateDraft({title:f.title||t.title,authorRole:side(f.side),sections},t,c,true);
    const related=f.related?key(f.related):null;
    item={record:r,key:k,templateId:t.id,category:t.category,related,...v};filings.set(k,item);
   }
   if(!item)fail('Unsupported record.');items.push(item);
  }catch(e){fail(row.location+': '+e.message);}
 }
 for(const item of filings.values()){
  const related=item.related?filings.get(item.related):null;
  try{verifyRelation(templateFor(item.templateId),c.number,related?{caseId:c.number,category:related.category,state:'Filed',motionStatus:'Pending'}:null,item.related,true);}catch(e){fail('Filing '+item.key+': '+e.message);}
 }
 return {case:c,items};
}
