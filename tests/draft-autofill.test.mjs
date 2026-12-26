import test from 'node:test';
import assert from 'node:assert/strict';
import {TEMPLATES,templateFor,validateDraft} from '../functions/src/paperwork.js';
import {LEGAL_CODES} from '../functions/src/legalCodes.js';
import {authorityOptions,authorityRank,buildAutoFill,applyAutoFill,undoAutoFill} from '../src/draftAutofill.mjs';

const c={id:'case-1',type:'Criminal',status:'Filed',number:'CR-2027-00001',title:'State v. Example',filedDate:'2027-01-01',partyA:'State',partyB:'Example'};
const motion={id:'m',caseId:c.id,templateId:'motion-suppress',title:'Motion to suppress evidence',category:'Motion',state:'Filed',motionStatus:'Pending',documentNumber:'DOC-1',date:'2027-01-02',author:'Defense',sections:{s4:'Exclude Exhibit A.'},body:'Unproven allegations'};
const response={...motion,id:'r',documentNumber:'DOC-2',title:'Response',templateId:'motion-response',category:'Party filing',relatedDocumentId:'m',author:'State',date:'2027-01-03'};
const t=templateFor('motion-ruling');
const input={template:t,caseRecord:c,docs:[motion,response],relatedId:'m',disposition:'Denied'};
const find=(output,key)=>output.find(s=>s.key===key);

test('one-click record auto-fill produces actual history and the selected simple order, not merits',()=>{
 const output=buildAutoFill(input);
 assert.match(find(output,'s1').text,/State v\. Example/);
 assert.match(find(output,'s1').text,/Defense filed DOC-1/);
 assert.match(find(output,'s1').text,/State filed DOC-2/);
 assert.match(find(output,'s1').text,/moving party states.*“Exclude Exhibit A\.”/);
 assert.match(find(output,'s5').text,/DOC-1.*DENIED/);
 assert.equal(find(output,'s2').text,'');
 assert.equal(find(output,'s3').text,'');
 assert.equal(find(output,'s4').text,'');
 assert.doesNotMatch(output.map(x=>x.text).join(' '),/Unproven allegations/);
});

test('confidential, superseded, nonpending and cross-case motion cannot generate ruling',()=>{
 for(const changed of [
  {...motion,sealed:true},{...motion,supersededById:'other'},
  {...motion,state:'Draft'},{...motion,state:'Withdrawn'},
  {...motion,caseId:'elsewhere'},{...motion,motionStatus:'Granted'}
 ]){
  const out=buildAutoFill({...input,docs:[changed,response]});
  assert.equal(find(out,'s1').text,'');assert.equal(find(out,'s5').text,'');
 }
 const out=buildAutoFill({...input,docs:[motion,response,{...response,id:'x',title:'SEALED RESPONSE',sealed:true}]});
 assert.doesNotMatch(find(out,'s1').text,/SEALED RESPONSE/);
});

test('complex and invalid dispositions do not generate invented scope, counts or sentence',()=>{
 for(const disposition of ['Granted in part','Invalid','']){
  assert.equal(find(buildAutoFill({...input,disposition}),'s5').text,'');
 }
 const verdict=buildAutoFill({template:templateFor('criminal-verdict'),caseRecord:c,disposition:'Guilty',docs:[motion]});
 assert.equal(verdict.find(s=>s.label==='Verdict for each count').text,'');
 assert.equal(verdict.find(s=>s.label==='Further proceedings').text,'');
});

test('short answers and explicitly selected actual fictional authority form a complete editable motion draft',()=>{
 const selected=authorityOptions(LEGAL_CODES).find(o=>o.title.startsWith('§ 4.02'));
 assert.ok(selected);
 const notes={s2:'Exhibit A was authenticated by the witness.',s3:'The foundation requirement is satisfied on this record.',s4:'The recorded authentication resolves the stated objection.',s5:'All other evidentiary objections remain reserved.'};
 const out=buildAutoFill({...input,notes,codes:LEGAL_CODES,authorityIds:[selected.id,'missing']});
 assert.match(find(out,'s2').text,/Exhibit A was authenticated/);
 assert.ok(find(out,'s3').text.includes(selected.body));
 assert.match(find(out,'s3').text,/foundation requirement is satisfied/);
 assert.doesNotMatch(find(out,'s3').text,/§ 4.03 Exclusion/);
 assert.match(find(out,'s4').text,/recorded authentication/);
 assert.match(find(out,'s5').text,/IT IS FURTHER ORDERED:/);
 const result=applyAutoFill(t,{},out,out.map(s=>s.key));
 assert.equal(result.error,'');
 assert.equal(Object.keys(result.applied).length,5);
 assert.doesNotThrow(()=>validateDraft({title:t.title,sections:result.sections,disposition:'Denied'},t,c,true));
});

test('only actual filed charges are quoted and attributed, never deemed proven',()=>{
 const charge={...response,id:'charge',title:'Indictment',templateId:'indictment',sections:{s2:'Count 1: alleged theft'},relatedDocumentId:null};
 const out=buildAutoFill({template:templateFor('criminal-verdict'),caseRecord:c,docs:[charge,{...charge,id:'private',title:'PRIVATE',sealed:true}],disposition:'Guilty'});
 assert.match(out[0].text,/alleges or asserts/);
 assert.match(out[0].text,/Count 1: alleged theft/);
 assert.doesNotMatch(out[0].text,/PRIVATE/);
 assert.equal(out[1].text,'');
});

test('explicit selected suggestions preserve written text; undo preserves later user edits',()=>{
 const sections={s1:'My original introduction',s5:''};
 const output=buildAutoFill({...input,sections});
 const selected=['s1','s5'];
 const safe=applyAutoFill(t,sections,output,selected);
 assert.equal(safe.sections.s1,sections.s1);
 assert.deepEqual(Object.keys(safe.applied),['s5']);
 const replace=applyAutoFill(t,sections,output,selected,true);
 assert.notEqual(replace.sections.s1,sections.s1);
 const later={...replace.sections,s5:'My later edited order'};
 const undone=undoAutoFill(later,replace.before,replace.applied);
 assert.equal(undone.s1,sections.s1);
 assert.equal(undone.s5,later.s5);
 assert.equal(undoAutoFill(safe.sections,safe.before,safe.applied).s5,'');
});

test('no template generates unknown keys or automatically certifies, signs or invents a judgment',()=>{
 for(const template of TEMPLATES){
  const out=buildAutoFill({template,caseRecord:c,docs:[motion,response],relatedId:template.relation?'m':'',codes:LEGAL_CODES});
  assert.deepEqual(out.map(s=>s.key),template.sections.map(s=>s.key));
  for(const s of out)if(/Certification|Attestation|Certificate of service|Verdict for each count|Sentence and conditions/.test(s.label))assert.equal(s.text,'');
 }
 assert.ok(authorityRank(t,c,motion,authorityOptions(LEGAL_CODES).find(o=>o.source==='Rules of Evidence'))===0);
});

test('auto-fill respects per-section and overall document limits',()=>{
 const longTemplate={...t,sections:Array.from({length:6},(_,i)=>({key:'s'+i,label:'Section '+i,required:true}))};
 const sections=Object.fromEntries(longTemplate.sections.slice(0,5).map(s=>[s.key,'x'.repeat(11900)]));
 const suggestions=[{key:'s5',text:'y'.repeat(1000)}];
 const result=applyAutoFill(longTemplate,sections,suggestions,['s5']);
 assert.match(result.error,/60,000/);assert.deepEqual(result.sections,sections);
 const tooLong=buildAutoFill({...input,notes:{s2:'a'.repeat(12001)}});
 assert.equal(find(tooLong,'s2').text,'');assert.match(find(tooLong,'s2').reason,/limit/);
});

test('dismissal drafting fills only the selected whole-case disposition, not the grounds or findings',()=>{
 const template=templateFor('case-dismissal');
 assert.equal(find(buildAutoFill({template,caseRecord:c}),'s4').text,'');
 const out=buildAutoFill({template,caseRecord:c,disposition:'Dismissed with prejudice',docs:[motion]});
 assert.match(find(out,'s4').text,/CR-2027-00001.*dismissed with prejudice/);
 assert.equal(find(out,'s2').text,'');assert.equal(find(out,'s3').text,'');
});
