// Original fictional appellate review rules. No real-world legal guidance.
import {bounded} from './domain.js';
export const REVIEW_STANDARDS=['De novo','Clear error','Abuse of discretion','Substantial evidence','Harmless error'];
export const STANDARD_GUIDANCE={
 'De novo':'Examine the legal question independently. Identify the rule, the lower court’s interpretation, and your own conclusion.',
 'Clear error':'Identify the specific factual finding under challenge, the certified support or conflict, and whether the finding is clearly erroneous.',
 'Abuse of discretion':'Identify the decision left to the lower court, the permissible bounds of discretion, and the reasons for or against disturbing it.',
 'Substantial evidence':'Examine whether the certified record adequately supports the challenged finding, including the limitations of the evidence.',
 'Harmless error':'Identify any error and explain whether it affected the result or can be treated as harmless in the fictional jurisdiction.'
};
export const ISSUE_RESULTS=['No error','Harmless error','Material error','Further review required','Not reached'];
export const REVIEW_OUTCOMES=['Affirmed','Reversed','Modified','Remanded','Dismissed','Affirmed in part'];
export function normalizeIssueList(list){
 if(!Array.isArray(list)||list.length<1||list.length>5)throw Error('Enter between one and five separately identified issues.');
 return list.map((i,n)=>{
  if(!i||!REVIEW_STANDARDS.includes(i.standard))throw Error('Select a review standard for every issue.');
  return {number:n+1,question:bounded(i.question,'Question presented',650),standard:i.standard,relief:bounded(i.relief,'Requested issue relief',300)};
 });
}
export const issuesFor=a=>a.issueList?.length?a.issueList:[{number:1,question:a.issues,standard:a.standard,relief:a.relief}];
export const issueQuestions=issues=>issues.map(i=>'Issue '+i.number+' — '+i.question).join('\n\n');
export const issueStandards=issues=>issues.map(i=>'Issue '+i.number+' — '+i.standard).join('\n');
export const issueRelief=issues=>issues.map(i=>'Issue '+i.number+' — '+i.relief).join('\n');
export function normalizeArgument(a,data){
 const mode=data.submissionMode||'On briefs';
 if(!['On briefs','Oral argument'].includes(mode))throw Error('Select a recognized submission method.');
 if(mode==='On briefs')return {mode,questions:[]};
 if(!Array.isArray(data.questions)||data.questions.length<1||data.questions.length>5)throw Error('Enter one to five bench questions and both counsel positions.');
 const nums=issuesFor(a).map(i=>i.number);
 const questions=data.questions.map(q=>{
  if(!q||!nums.includes(q.issueNumber))throw Error('Identify a question presented in the appeal.');
  return {issueNumber:q.issueNumber,question:bounded(q.question,'Bench question',500),appellant:bounded(q.appellant,'Appellant position',1000),respondent:bounded(q.respondent,'Respondent position',1000)};
 });
 return {mode,questions};
}
export const argumentText=argument=>argument.questions.map((q,i)=>'Question '+(i+1)+' · Issue '+q.issueNumber+'\nBench: '+q.question+'\nAppellant: '+q.appellant+'\nRespondent: '+q.respondent).join('\n\n');
export function normalizeAppealReview(a,data,record){
 if(!a.majorityDisposition||!REVIEW_OUTCOMES.includes(a.majorityDisposition))throw Error('Record the panel majority first.');
 if(data.panelVersion!==(a.panelVersion||0)||data.expectedReviewVersion!==(a.review?.version||0))throw Error('The panel or review changed. Reload before saving.');
 const issues=issuesFor(a);
 if(!Array.isArray(data.findings)||data.findings.length!==issues.length)throw Error('Enter a determination for every issue.');
 const positions=new Set(record.map(r=>r.position));
 const findings=issues.map((issue,i)=>{
  const item=data.findings[i];
  if(!item||item.number!==issue.number||!ISSUE_RESULTS.includes(item.result))throw Error('Select a finding for every issue in the notice.');
  if(!Array.isArray(item.references)||item.references.length>8||new Set(item.references).size!==item.references.length||item.references.some(p=>!Number.isInteger(p)||!positions.has(p)))throw Error('Select only existing certified record entries (up to eight per issue).');
  return {number:issue.number,result:item.result,reason:bounded(item.reason,'Issue '+issue.number+' reasoning',900),references:[...item.references].sort((x,y)=>x-y)};
 });
 const overall=bounded(data.overall,'Overall disposition and instructions',1800);
 return {version:(a.review?.version||0)+1,panelVersion:a.panelVersion||0,disposition:a.majorityDisposition,findings,overall};
}
export const reviewCurrent=a=>!!a.review&&a.review.panelVersion===(a.panelVersion||0)&&a.review.disposition===a.majorityDisposition;
export function reviewAnalysis(a){
 if(!a.review)return '';
 return issuesFor(a).map((issue,i)=>{
  const f=a.review.findings[i];
  return 'Issue '+issue.number+' — '+f.result+'\nStandard: '+issue.standard+'\n'+f.reason+(f.references.length?'\nCertified record: '+f.references.map(n=>'R-'+String(n).padStart(3,'0')).join(', '):'');
 }).join('\n\n');
}
export const reviewDisposition=a=>a.review?'Panel disposition: '+a.review.disposition+'\n'+a.review.overall:'';
export function validateReviewedOpinion(a,d){
 // Pre-existing free-form appeals/imports remain compatible unless a structured review was saved.
 if(!a.issueList?.length&&!a.review)return;
 if(!reviewCurrent(a))throw Error('Save the current issue-by-issue review after recording the panel votes.');
 if(!d.sections?.s4?.includes(reviewAnalysis(a))||!d.sections?.s5?.includes(reviewDisposition(a)))throw Error('Include the current recorded issue review and disposition in the opinion. Use Populate from recorded appeal review in the draft editor.');
}
export function opinionSections(a){
 const issues=issuesFor(a);
 return {s1:'Appeal from '+a.sourceCaseId+' · '+a.sourceDecisionNumber+' · version '+a.sourceDecisionVersion+'. Notice registered '+a.filedDate+'. '+(a.submittedDate?'Submitted '+a.submittedDate+' '+(a.submissionMode==='Oral argument'?'after simulated oral argument.':'on the briefs.'):'')+' The reviewing court considers the certified record ('+a.recordCount+' entries).',s2:issueQuestions(issues),s3:issueStandards(issues),s4:reviewCurrent(a)?reviewAnalysis(a):'',s5:reviewCurrent(a)?reviewDisposition(a):'',s6:a.panel.filter(n=>n!==a.panel[0]).map(n=>n+' · '+(a.votes[n]||'Not recorded')+(a.votes[n]&&a.votes[n]!==a.majorityDisposition?' (dissent to be entered separately)':'')).join('\n')};
}
export function mandateInstructions(a){
 if(a.outcome==='Affirmed')return 'The challenged decision remains in effect. No new trial verdict or sentence is entered by this mandate.';
 if(a.outcome==='Dismissed')return 'This appeal is dismissed. The mandate does not alter the originating decision.';
 return 'Return the originating matter for further proceedings consistent with the issued opinion.'+(reviewCurrent(a)?'\n'+a.review.overall:'');
}
export function simulatedBrief(a,record,opening){
 const issues=issuesFor(a),target=record.find(r=>r.sourceId===a.sourceDecisionId&&r.collection==='caseDocuments');
 const ref=r=>'R-'+String(r.position).padStart(3,'0');
 const body=(target?.body||'').slice(0,1000);
 // Include only certified, clearly labelled excerpts; never assert new facts.
 const other=record.filter(r=>r.sourceId!==a.sourceDecisionId&&r.collection==='evidence'&&['Admitted','Limited'].includes(r.state)).slice(0,2);
 const context=target?'\nChallenged decision (certified '+ref(target)+'): '+target.title+'\nRecorded text excerpt: '+body:'';
 const evidence=other.length?'\nAdditional certified exhibit entries (status included; not new findings):\n'+other.map(r=>ref(r)+' · '+r.title+' · '+r.state+'\n'+(r.body||'').slice(0,300)).join('\n'):'';
 const argument=issues.map(i=>'Issue '+i.number+' — '+i.question+'\n'+(opening?'Appellant requests '+i.relief+'. Appellant asks the court to test the challenged decision against the identified issue and the certified record.':'Respondent contests the requested relief (“'+i.relief+'”). Respondent asks the court to preserve the decision unless the certified record and applicable standard establish a material error.')+' '+STANDARD_GUIDANCE[i.standard]+(target?' Begin with '+ref(target)+'.':'')+' Counsel’s position is argument, not evidence.').join('\n\n');
 return {s1:issueQuestions(issues).slice(0,12000),s2:'Appeal of '+a.sourceDecisionTitle+' ('+a.sourceDecisionNumber+') in '+a.sourceCaseId+'. The certified record contains '+a.recordCount+' entries.'+context+evidence,s3:issueStandards(issues)+'\n'+[...new Set(issues.map(i=>i.standard))].map(s=>s+': '+STANDARD_GUIDANCE[s]).join('\n'),s4:argument.slice(0,12000),s5:opening?issueRelief(issues).slice(0,12000):'Affirm the challenged decision, or limit any relief to a material error established on the certified record.'};
}
