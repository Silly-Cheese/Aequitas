import test from 'node:test';
import assert from 'node:assert/strict';
import {TEMPLATES,templateFor,isJudicial,isPendingMotion,eligible,canAmend,versionMatches,documentNumber,validateDraft,verifyRelation,authorizeDocumentAction,nextDocumentState,authorFor,revisionSnapshot} from '../functions/src/paperwork.js';
import {LEGAL_CODES} from '../functions/src/legalCodes.js';
const c={type:'Criminal',status:'Filed',partyA:'State',partyB:'Respondent'};
const fill=t=>({title:t.title,sections:Object.fromEntries(t.sections.map(s=>[s.key,'Text for '+s.label])),authorRole:'partyB',disposition:t.dispositions?.[0]||''});
const t=templateFor('motion-suppress'), ruling=templateFor('motion-ruling'), judgment=templateFor('judgment');
const d={id:'motion1',caseId:'case1',templateId:t.id,category:'Motion',state:'Filed',motionStatus:'Pending',version:3,revision:2,documentNumber:'DOC-2027-000001',author:'Respondent',authorRole:'partyB',sections:{s1:'Evidence'},body:'Evidence',title:t.title,date:'2027-01-04',filedDate:'2027-01-05'};
test('template catalog has unique IDs, sections, and valid categories',()=>{
  assert.ok(TEMPLATES.length>=30);assert.equal(new Set(TEMPLATES.map(x=>x.id)).size,TEMPLATES.length);
  for(const t of TEMPLATES){assert.ok(t.sections.length>=3);assert.equal(new Set(t.sections.map(x=>x.key)).size,t.sections.length);assert.ok(t.sections.some(x=>x.required))}
});
test('every template can validate a complete document in an eligible case',()=>{
  for(const t of TEMPLATES){const cc={...c,type:t.caseTypes?.[0]||'Criminal'};const x=validateDraft(fill(t),t,cc,true);assert.ok(x.body.length>0);assert.equal(x.authorRole,isJudicial(t)||t.category==='Chambers note'?'judge':t.category==='Clerk record'?'clerk':'partyB')}
});
test('template jurisdiction and post-judgment eligibility',()=>{
  assert.equal(eligible(t,{...c,type:'Civil'}),false);
  assert.equal(eligible(t,{...c,status:'Closed'}),false);
  assert.equal(eligible(templateFor('notice-appeal'),{...c,status:'Closed'}),true);
  assert.equal(eligible(templateFor('appellate-opinion'),c),false);
});
test('incomplete drafts allowed; finalization requires fields and disposition',()=>{
  const v=validateDraft({title:'Draft ruling',sections:{},authorRole:'partyA'},ruling,c);
  assert.equal(v.body,'');assert.equal(v.authorRole,'judge');
  assert.throws(()=>validateDraft({title:'Draft ruling',sections:{}},ruling,c,true));
  assert.throws(()=>validateDraft({...fill(ruling),disposition:''},ruling,c,true));
  assert.throws(()=>validateDraft({...fill(ruling),disposition:'Arbitrary'},ruling,c,true));
});
test('unexpected content keys and oversized text rejected',()=>{
  assert.throws(()=>validateDraft({...fill(t),sections:{s1:'Valid',extra:'Injected'}},t,c));
  assert.throws(()=>validateDraft({...fill(t),sections:{s1:'x'.repeat(12001)}},t,c));
  assert.throws(()=>validateDraft({...fill(t),sections:{s1:55}},t,c));
  assert.throws(()=>validateDraft({...fill(t),authorRole:'judge'},t,c));
});
test('motion ruling must address a pending filed motion of the same case',()=>{
  assert.doesNotThrow(()=>verifyRelation(ruling,'case1',d,d.id,true));
  assert.throws(()=>verifyRelation(ruling,'case2',d,d.id,true));
  assert.throws(()=>verifyRelation(ruling,'case1',{...d,motionStatus:'Granted'},d.id,true));
  assert.throws(()=>verifyRelation(ruling,'case1',{...d,state:'Draft'},d.id,true));
  assert.throws(()=>verifyRelation(ruling,'case1',null,null,true));
  assert.doesNotThrow(()=>verifyRelation(ruling,'case1',null,null,false));
});
test('responses can reference filed motion; unrelated docs cannot inject motion link',()=>{
  const response=templateFor('motion-response');
  assert.doesNotThrow(()=>verifyRelation(response,'case1',d,d.id,true));
  assert.throws(()=>verifyRelation(judgment,'case1',d,d.id,true));
});
test('signed judicial documents require matching signature revision before issuance',()=>{
  const draft={...d,templateId:ruling.id,category:ruling.category,state:'Draft',signature:null};
  assert.doesNotThrow(()=>authorizeDocumentAction(draft,'sign'));
  assert.throws(()=>authorizeDocumentAction(draft,'publish'));
  const signed={...draft,state:'Signed',signature:{name:'Judge',date:'2027-01-04',revision:2}};
  assert.doesNotThrow(()=>authorizeDocumentAction(signed,'publish'));
  assert.throws(()=>authorizeDocumentAction({...signed,revision:3},'publish'));
  assert.throws(()=>authorizeDocumentAction(signed,'save'));
  assert.doesNotThrow(()=>authorizeDocumentAction(signed,'return'));
});
test('filed and issued text cannot be edited or discarded; motion withdraw only pending',()=>{
  assert.throws(()=>authorizeDocumentAction(d,'save'));assert.throws(()=>authorizeDocumentAction(d,'discard'));
  assert.doesNotThrow(()=>authorizeDocumentAction(d,'withdraw'));
  assert.throws(()=>authorizeDocumentAction({...d,motionStatus:'Denied'},'withdraw'));
  assert.throws(()=>authorizeDocumentAction({...d,state:'Issued'},'withdraw'));
  assert.throws(()=>authorizeDocumentAction({...d,state:'Discarded'},'publish'));
});
test('record sealing is only an eligible filed record metadata transition',()=>{
  assert.doesNotThrow(()=>authorizeDocumentAction(d,'seal'));
  assert.throws(()=>authorizeDocumentAction({...d,state:'Draft'},'seal'));
  assert.throws(()=>authorizeDocumentAction({...d,sealed:true},'seal'));
  assert.doesNotThrow(()=>authorizeDocumentAction({...d,sealed:true},'unseal'));
});
test('amendments prohibited for motions, rulings, drafts and previously superseded instruments',()=>{
  const j={...d,templateId:'judgment',category:'Judicial decision',state:'Issued'};
  assert.equal(canAmend(j),true);assert.equal(canAmend(d),false);
  assert.equal(canAmend({...j,state:'Draft'}),false);assert.equal(canAmend({...j,supersededById:'new'}),false);
  assert.equal(canAmend({...j,category:'Judicial ruling'}),false);
});
test('document numbers and concurrency version checks',()=>{
  assert.equal(documentNumber('2027-01-04',1),'DOC-2027-000001');
  assert.throws(()=>documentNumber('2027-01-04',-1));
  assert.equal(versionMatches(d,3),true);assert.equal(versionMatches(d,2),false);
  assert.equal(versionMatches(d,'3'),false);assert.equal(versionMatches({version:3},3),false);
});
test('publication types and author names are authoritative',()=>{
  assert.equal(nextDocumentState(ruling),'Issued');assert.equal(nextDocumentState(t),'Filed');
  assert.equal(nextDocumentState(templateFor('chambers-memo')),'Recorded');
  assert.equal(authorFor('partyB',c,{judgeName:'Judge'}),'Respondent');
  assert.equal(authorFor('judge',c,{judgeName:'Judge'}),'Judge');
});
test('revision snapshot retains prior state, version, original signature and content',()=>{
  const snapshot=revisionSnapshot({...d,sealed:true,signature:{name:'Judge',revision:2,date:'2027-01-04'}},'Sealed','2027-01-06','Judge','Confidential');
  assert.equal(snapshot.version,3);assert.equal(snapshot.body,d.body);assert.equal(snapshot.filedDate,d.filedDate);
  assert.equal(snapshot.recordDate,d.date);assert.equal(snapshot.signature.revision,2);assert.equal(snapshot.sealed,true);assert.equal(snapshot.reason,'Confidential');
});
test('fictional legal library has unique codes and citations',()=>{
 assert.ok(LEGAL_CODES.length>=8);assert.equal(new Set(LEGAL_CODES.map(c=>c.id)).size,LEGAL_CODES.length);
 assert.ok(LEGAL_CODES.every(c=>c.citation&&c.body.includes('§')));
});
