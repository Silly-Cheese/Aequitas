import test from 'node:test';
import assert from 'node:assert/strict';
import {trialState,validateTrialInstrument,validateTrialClosure,trialVerdictPatch,decisionTemplate,verdictCounts,referencesVerdict,SENTENCE_KINDS,SPECIAL_SENTENCE_CONFIRMATION,sentenceDispositionLine,controllingCustodyLine,sentenceTotals,validateSentenceKinds,isCapitalSentence} from '../functions/src/trialDecisions.js';
import {templateFor,validateDraft} from '../functions/src/paperwork.js';
import {eligibleClosingInstrument} from '../functions/src/administrationService.js';
import {appealable} from '../functions/src/appellateService.js';
const c={number:'CR-2027-00001',type:'Criminal',courtId:'district',status:'Under advisement'};
const verdict={caseId:c.number,id:'v',templateId:'criminal-verdict',state:'Issued',version:3,documentNumber:'DOC-2027-000001',disposition:'Mixed verdict',sections:{s3:'Count 1 | Unlawful entry | Guilty\nCount 2 | Disputed record | Not guilty'}};
const sentence={caseId:c.number,id:'s',templateId:'sentencing',state:'Issued',version:3,documentNumber:'DOC-2027-000002',sections:{s1:'Controlling verdict: DOC-2027-000001 · Mixed verdict'}};
test('structured counts preserve acquittals and calculate pending sentencing from the current record',()=>{
 assert.equal(verdictCounts(verdict).filter(x=>x.result==='Guilty').length,1);
 assert.equal(trialState(c,[verdict]).needsSentence,true);
 assert.equal(trialState(c,[verdict,sentence]).needsSentence,false);
 assert.deepEqual(trialVerdictPatch(verdict,c),{status:'Under advisement',awaitingSentencing:true});
 assert.deepEqual(trialVerdictPatch(sentence,c),{awaitingSentencing:false});
 assert.throws(()=>validateTrialInstrument({...verdict,disposition:'Guilty'},c,[]),/match/);
});
test('ordinary sentencing requires the exact current convicted verdict; no sentence for an acquittal',()=>{
 assert.throws(()=>validateTrialInstrument(sentence,c,[]),/requires/);
 assert.throws(()=>validateTrialInstrument(sentence,c,[{...verdict,disposition:'Not guilty'}]),/requires/);
 assert.throws(()=>validateTrialInstrument({...sentence,sections:{s1:'DOC-2027-0000010'}},c,[verdict]),/Identify/);
 assert.equal(referencesVerdict(sentence,verdict),true);
 assert.doesNotThrow(()=>validateTrialInstrument(sentence,c,[verdict]));
 assert.throws(()=>validateTrialInstrument(sentence,c,[verdict,{...sentence,id:'prev'}]),/already exists/);
 assert.doesNotThrow(()=>validateTrialInstrument({...sentence,supersedesId:'prev'},c,[verdict,{...sentence,id:'prev'}]));
});
test('closure cannot bypass a pending conviction, and old verdicts cannot be quietly replaced',()=>{
 assert.throws(()=>validateTrialClosure(c,[verdict],'unrelated-judgment'),/issued sentence/);
 assert.throws(()=>validateTrialClosure(c,[verdict,sentence],'v'),/issued sentence/);
 assert.doesNotThrow(()=>validateTrialClosure(c,[verdict,sentence],'s'));
 assert.throws(()=>validateTrialInstrument({...verdict,id:'new'},c,[verdict]),/already exists/);
 assert.throws(()=>validateTrialInstrument({...verdict,id:'new',supersedesId:'v'},c,[verdict,sentence]),/issued sentence/);
 assert.equal(trialState(c,[verdict,{...verdict,id:'second'}]).conflict,true);
});
test('distinct family and probate decisions are jurisdiction limited, appealable and eligible concluding instruments',()=>{
 for(const type of ['Family','Probate']){
  const cc={...c,type,number:type+'-1'},t=templateFor(decisionTemplate(cc));
  const d={...validateDraft({title:t.title,sections:Object.fromEntries(t.sections.map(x=>[x.key,'Recorded fictional determination'])),disposition:'For claimant'},t,cc,true),caseId:cc.number,templateId:t.id,state:'Issued',version:3};
  assert.equal(eligibleClosingInstrument(d,cc,cc.number),true);
  assert.equal(appealable(d,cc),true);
  assert.throws(()=>validateDraft(d,t,c,true),/not available/);
 }
});

test('sentence totals distinguish concurrent and consecutive terms, cap credit, and add money to the cent',async()=>{
 const {sentenceTotals}=await import('../functions/src/trialDecisions.js');
 const terms=[{custody:'12',supervision:'6',fine:'3.10',restitution:'12.99'},{custody:'6',supervision:'9',fine:'0.20',restitution:'0.01'}];
 assert.deepEqual(sentenceTotals(terms,'Concurrent','2'),{kind:'Fixed term',custody:12,supervision:9,credit:2,remaining:10,fixedCustody:12,fixedRemaining:10,fine:3.3,restitution:13});
 assert.deepEqual(sentenceTotals(terms,'Consecutive','30'),{kind:'Fixed term',custody:18,supervision:15,credit:18,remaining:0,fixedCustody:18,fixedRemaining:0,fine:3.3,restitution:13});
 assert.equal(sentenceTotals(terms,'Consecutive','1',true).custody,0);
});

test('whole-case dismissal is a distinct appealable terminal order for all five trial case types',()=>{
 const t=templateFor('case-dismissal');
 for(const [type,courtId] of [['Criminal','district'],['Municipal','municipal'],['Civil','district'],['Family','district'],['Probate','district']]){
  const cc={...c,type,courtId};
  const sections={s1:'Case record',s2:'Procedural defect',s3:'Fictional findings.',s4:'IT IS ORDERED that '+cc.number+' is dismissed without prejudice.',s5:'Review for closure.'};
  const d={...validateDraft({title:t.title,sections,disposition:'Dismissed without prejudice'},t,cc,true),id:'dismissal',caseId:cc.number,templateId:t.id,state:'Issued',version:3};
  assert.equal(eligibleClosingInstrument(d,cc,cc.number),true);
  assert.equal(appealable(d,cc),true);
  assert.doesNotThrow(()=>validateTrialInstrument(d,cc,[]));
  assert.deepEqual(trialVerdictPatch(d,cc),{status:'Under advisement',awaitingSentencing:false});
  assert.doesNotThrow(()=>validateTrialClosure(cc,[d],d.id));
  assert.throws(()=>validateTrialClosure(cc,[d],'other'),/controlling dismissal/);
  assert.throws(()=>validateTrialInstrument(d,cc,[d]),/already controls/);
  assert.throws(()=>validateTrialInstrument({...verdict,templateId:decisionTemplate(cc)},cc,[d]),/issued dismissal/);
  assert.throws(()=>validateTrialInstrument({...d,disposition:'Dismissed with prejudice'},cc,[]),/operative order/);
  assert.throws(()=>validateTrialInstrument(d,cc,[{...d,templateId:'judgment'}]),/already controls/);
 }
 assert.throws(()=>validateDraft({title:t.title,sections:{},disposition:'Dismissed without prejudice'},t,{...c,type:'Appeal'}),/not available/);
 assert.throws(()=>validateTrialInstrument({templateId:'case-dismissal'},c,[verdict]),/already controls/);
 assert.throws(()=>validateTrialInstrument({templateId:'case-dismissal'},c,[sentence]),/already controls/);
});


test('life and capital sentences have no finite custody or release balance; fixed components and money remain separate',()=>{
 const finite={custody:'18',supervision:'6',fine:'10.25',restitution:'49.75'};
 const life={custodyKind:SENTENCE_KINDS[1],custody:'1200',supervision:'300',fine:'3.25',restitution:'50.25'};
 const without={...life,custodyKind:SENTENCE_KINDS[2]};
 const capital={...life,custodyKind:SENTENCE_KINDS[3]};
 for(const [terms,kind] of [[[finite,life],SENTENCE_KINDS[1]],[[life,without,finite],SENTENCE_KINDS[2]],[[life,capital,finite],SENTENCE_KINDS[3]]]){
  const result=sentenceTotals(terms,'Consecutive','30');
  assert.equal(result.kind,kind);assert.equal(result.custody,null);assert.equal(result.remaining,null);
  assert.equal(result.fixedCustody,18);assert.equal(result.fixedRemaining,0);assert.equal(result.credit,18);assert.equal(result.supervision,6);
 }
 const only=sentenceTotals([life],'Concurrent','25');
 assert.equal(only.credit,0);assert.equal(only.custody,null);assert.equal(only.restitution,50.25);
 const municipal=sentenceTotals([life],'Concurrent','25',true);
 assert.equal(municipal.kind,'Fixed term');assert.equal(municipal.custody,0);
});
const specialSentence=(kind,overrides={})=>{
 const label='Count 1: Unlawful entry',controlling=controllingCustodyLine(kind);
 return {...sentence,sections:{s1:'Controlling verdict: '+verdict.documentNumber+'\n'+label,s2:'Special sentencing authority and findings: Fictional case-specific authorization confirmed.',s3:label+'\nSentence type: '+kind+'\n'+(kind===SENTENCE_KINDS[1]?'Parole eligibility and review: Formal review required.\n':'')+'Fine: $10.00; restitution: $20.00.',s4:controlling+'\nReview directions.'+(kind===SENTENCE_KINDS[3]?'\nCapital review directions: Preserve the record for appellate review.':''),s5:sentenceDispositionLine(label,kind)+'\n'+controlling+'\n'+SPECIAL_SENTENCE_CONFIRMATION,...overrides}};
};
test('special sentences are signed fictional criminal orders for exact convicted counts only',()=>{
 for(const kind of SENTENCE_KINDS.slice(1)){
  const d=specialSentence(kind);
  assert.doesNotThrow(()=>validateTrialInstrument(d,c,[verdict]));
  assert.equal(appealable(d,c),true);
  assert.doesNotThrow(()=>validateTrialClosure(c,[verdict,d],d.id));
  assert.throws(()=>validateTrialInstrument(d,{...c,type:'Municipal',courtId:'municipal'},[verdict]),/only in fictional criminal/);
  assert.throws(()=>validateTrialInstrument(d,c,[{...verdict,disposition:'Not guilty'}]),/convicted verdict/);
  assert.throws(()=>validateTrialInstrument(specialSentence(kind,{s2:'Generic reasons.'}),c,[verdict]),/authority/);
  assert.throws(()=>validateTrialInstrument(specialSentence(kind,{s5:'Missing operative terms.'}),c,[verdict]),/operative order/);
  assert.throws(()=>validateTrialInstrument({...d,sections:{...d.sections,s3:d.sections.s3.replace('Count 1: Unlawful entry','Count 2: Disputed record')}},c,[verdict]),/convicted counts/);
 }
 const parole=specialSentence(SENTENCE_KINDS[1]);
 assert.throws(()=>validateTrialInstrument({...parole,sections:{...parole.sections,s3:parole.sections.s3.replace('Parole eligibility and review: Formal review required.','')}},c,[verdict]),/parole eligibility/);
 const cap=specialSentence(SENTENCE_KINDS[3]);
 assert.throws(()=>validateTrialInstrument({...cap,sections:{...cap.sections,s4:controllingCustodyLine('Death penalty')}},c,[verdict]),/capital-case review/);
 assert.throws(()=>validateSentenceKinds({...cap,sections:{...cap.sections,s5:cap.sections.s5.replace(SPECIAL_SENTENCE_CONFIRMATION,'')}},c,[verdict]),/confirmation/);
});
test('appellate-directed life and death sentencing also validates the special findings',()=>{
 const appellateCase={...c,remandMandateId:'mandate',appellateVerdict:{mandateId:'mandate',verdictId:verdict.id,verdictNumber:verdict.documentNumber,disposition:'Mixed verdict',sentencingRequired:true}};
 const d=specialSentence('Death penalty');
 assert.doesNotThrow(()=>validateTrialInstrument(d,appellateCase,[verdict]));
 assert.throws(()=>validateTrialInstrument({...d,sections:{...d.sections,s4:controllingCustodyLine('Death penalty')}},appellateCase,[verdict]),/capital-case review/);
});

test('capital review detection recognizes operative structured death sentences only, not discussion or life terms',()=>{
 assert.equal(isCapitalSentence(specialSentence('Death penalty')),true);
 assert.equal(isCapitalSentence(specialSentence(SENTENCE_KINDS[2])),false);
 assert.equal(isCapitalSentence({templateId:'sentencing',title:'Death penalty discussed',sections:{s2:'Death penalty was requested and denied.',s3:'Custody: 12 months.'}}),false);
 assert.equal(isCapitalSentence({...specialSentence('Death penalty'),templateId:'appellate-opinion'}),false);
});
