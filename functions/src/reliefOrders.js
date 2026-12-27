// Fictional monetary/implementation orders. The signed instrument is the source of truth.
import {dateOnly} from './domain.js';
export const RELIEF_TYPES={
 Civil:['Monetary damages','Refund / restitution','Costs and fees','Property allocation','Other payment','Nonfinancial direction'],
 Family:['Child support','Spousal support','Child-related expenses','Lump-sum award','Property allocation','Marital debt','Costs and fees','Other payment','Nonfinancial direction'],
 Probate:['Estate distribution','Fiduciary compensation','Reimbursement','Property allocation','Costs and fees','Other payment','Nonfinancial direction']
};
export const FREQUENCIES=['One time','Weekly','Biweekly','Monthly','Quarterly','Annually','Not applicable'];
const SOURCE_TYPES=['civil-verdict','family-determination','probate-determination','judgment'];
const CHANGED=['Reversed','Modified','Remanded','Affirmed in part'];
const current=d=>d.state==='Issued'&&!d.supersededById;
export const reliefSource=(c,docs,appeals=[])=>{
 if(!RELIEF_TYPES[c.type]||c.hierarchyPending||docs.some(d=>d.caseId===c.number&&current(d)&&d.templateId==='case-dismissal'))return null;
 const options=docs.filter(d=>d.caseId===c.number&&current(d)&&SOURCE_TYPES.includes(d.templateId)&&d.documentNumber&&Number.isInteger(d.revision));
 if(options.length!==1)return null;
 const source=options[0];
 // Some older appellate rulings signal remand without superseding the original document.
 if(appeals.some(a=>a.sourceCaseId===c.number&&a.sourceDecisionId===source.id&&a.stage==='Mandate issued'&&CHANGED.includes(a.outcome)))return null;
 return source;
};
export const reliefPaused=(c,appeals)=>!!c.hierarchyPending||appeals.some(a=>a.sourceCaseId===c.number&&a.stage!=='Mandate issued');
export const sourceLine=d=>'Determination: '+d.documentNumber+' · revision '+d.revision;
export const relevantOrder=(d,source)=>d?.templateId==='relief-order'&&!!source&&d.sections?.s1?.split('\n')[0]===sourceLine(source);
export function determinationIssues(source){
 return (source?.sections?.s3||'').split('\n').flatMap(line=>{
  const m=line.match(/^(Claim|Petition) (\d+) — (.+): (Granted in part|Granted|Denied|For claimant|For respondent)$/);
  return m?[{label:m[1]+' '+m[2]+' — '+m[3],result:m[4],eligible:m[4]!=='Denied'}]:[];
 });
}
export const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
export function amountCents(value){
 if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(value))throw Error('Enter a positive dollar amount (up to 999,999,999.99), with no more than two decimal places.');
 const [dollars,fraction='']=value.split('.'),n=Number(dollars)*100+Number(fraction.padEnd(2,'0'));
 if(n<=0)throw Error('Enter a positive dollar amount.');
 return n;
}
function percentage(value){
 if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(value)||Number(value)<=0||Number(value)>100)throw Error('Enter a percentage greater than 0 and at most 100.');
 return Number(value);
}
function line(value,label,max=240){if(typeof value!=='string'||!value.trim()||value.trim().length>max||/[\r\n]/.test(value))throw Error('Enter '+label+' on a single line (maximum '+max+' characters).');return value.trim()}
export function validateAwards(rows,c,source){
 if(!Array.isArray(rows)||!rows.length||rows.length>20)throw Error('Enter between 1 and 20 relief items.');
 const issues=determinationIssues(source);
 return rows.map(r=>{
  const issue=line(r.issue,'the decided issue',250),kind=line(r.kind,'the relief type'),from=line(r.from,'the responsible party'),to=line(r.to,'the recipient');
  if(!RELIEF_TYPES[c.type]?.includes(kind))throw Error('Choose a relief type for this case.');
  if(issues.length&&!issues.some(i=>i.eligible&&i.label===issue))throw Error('Relief must identify a decided issue in the controlling determination; denied or undecided petitions cannot receive an award.');
  const parties=[c.partyA,c.partyB,...(c.type==='Probate'?['Estate']:[]),'Office of the Clerk'].filter(Boolean);
  if(!parties.includes(from)||!parties.includes(to)||from===to)throw Error('Select distinct responsible and receiving parties.');
  const amount=r.amount===''?null:amountCents(r.amount);
  const share=r.share===''?null:percentage(r.share);
  if(share!==null&&kind!=='Property allocation'&&kind!=='Estate distribution')throw Error('A percentage share is available for property or estate distribution only.');
  if(!['Property allocation','Estate distribution','Nonfinancial direction'].includes(kind)&&amount===null)throw Error('Enter the monetary award for '+kind+'.');
  if(kind==='Nonfinancial direction'&&(amount!==null||share!==null))throw Error('Use a financial relief type for money or percentage awards.');
  if(!FREQUENCIES.includes(r.frequency)||amount!==null&&r.frequency==='Not applicable'||amount===null&&r.frequency!=='Not applicable')throw Error('Choose a payment frequency for monetary relief, or Not applicable for noncash relief.');
  if(['Child support','Spousal support'].includes(kind)&&r.frequency==='Not applicable')throw Error('Enter a support payment amount and schedule.');
  const effective=dateOnly(r.effective);
  const duration=line(r.duration,'the due date or duration',220),terms=line(r.terms,'the specific terms',500);
  return {issue,kind,from,to,amountCents:amount,sharePercent:share,frequency:r.frequency,effective,duration,terms};
 });
}
const labels=['Issue','Relief type','Responsible party','Recipient','Amount (USD)','Percentage share','Payment schedule','Effective date','Due date / duration','Specific terms'];
export function awardText(awards){
 return awards.map((a,i)=>['Relief item '+(i+1),...[
 a.issue,a.kind,a.from,a.to,a.amountCents===null?'Not applicable':(a.amountCents/100).toFixed(2),a.sharePercent===null?'Not applicable':String(a.sharePercent),a.frequency,a.effective,a.duration,a.terms
 ].map((v,j)=>labels[j]+': '+v)].join('\n')).join('\n\n');
}
export function parseAwards(text,c,source){
 const rows=(text||'').trim().split(/\n\s*\n/).map((block,i)=>{
  const lines=block.split('\n');
  if(lines.length!==11||lines[0]!=='Relief item '+(i+1)||labels.some((label,j)=>!lines[j+1].startsWith(label+': ')))throw Error('Preserve the numbered relief items and field labels prepared in Decisions.');
  const v=labels.map((label,j)=>lines[j+1].slice(label.length+2));
  return {issue:v[0],kind:v[1],from:v[2],to:v[3],amount:v[4]==='Not applicable'?'':v[4],share:v[5]==='Not applicable'?'':v[5],frequency:v[6],effective:v[7],duration:v[8],terms:v[9]};
 });
 return validateAwards(rows,c,source);
}
export function validateReliefOrder(d,c,docs,appeals){
 if(reliefPaused(c,appeals))throw Error('Resolve the pending appellate review before signing or issuing relief.');
 const source=reliefSource(c,docs,appeals);
 if(!source||!relevantOrder(d,source))throw Error('Relief requires the exact current issued determination. Review competing or reversed decisions first.');
 const currentOrders=docs.filter(x=>x.caseId===c.number&&current(x)&&relevantOrder(x,source));
 if(currentOrders.length>1||currentOrders.length===1&&currentOrders[0].id!==d.supersedesId||currentOrders.length===0&&d.supersedesId)throw Error('Use an amendment of the current relief order instead of creating a competing award.');
 const awards=parseAwards(d.sections?.s2,c,source);
 return {decisionId:source.id,decisionNumber:source.documentNumber,decisionRevision:source.revision,awards};
}
