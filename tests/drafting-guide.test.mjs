import test from 'node:test';
import assert from 'node:assert/strict';
import {TEMPLATES,templateFor} from '../functions/src/paperwork.js';
import {guideFor,hasSpecificGuide,templateGuide,hasDispositionGuide,dispositionGuide,draftReadiness,relatedRecordBackground,backgroundEligible} from '../src/draftingGuide.mjs';

test('every catalog heading and disposition has beginner-specific guidance',()=>{
  for(const t of TEMPLATES){
    const guide=templateGuide(t);
    assert.ok(guide.purpose.length>20,t.id);
    assert.ok(guide.checks.length>1,t.id);
    for(const s of t.sections){
      assert.ok(hasSpecificGuide(s.label),s.label);
      const help=guideFor(s.label);
      for(const field of ['question','include','example'])assert.ok(help[field].trim().length>10,s.label);
      assert.ok(help.example.includes('['),s.label);
    }
    for(const d of t.dispositions||[]){assert.ok(hasDispositionGuide(d),d);assert.ok(dispositionGuide(d).length>15);}
  }
});

test('guided review distinguishes the record, facts, law, reasoning and order',()=>{
  const t=templateFor('motion-ruling');
  const prompts=t.sections.map(s=>guideFor(s.label).question);
  assert.equal(new Set(prompts).size,5);
  assert.match(guideFor('Findings of fact').warning,/allegation/i);
  assert.match(guideFor('Conclusions of law').include,/Aequitas/i);
  assert.match(guideFor('Analysis').include,/findings of fact/i);
  assert.match(guideFor('Operative order').include,/selected result/i);
});

test('draft readiness requires case, title, valid outcome, linked motion and required sections',()=>{
  const t=templateFor('motion-ruling');
  let r=draftReadiness(t,{caseId:'',title:' ',relatedId:'',disposition:'Not a valid outcome',sections:{s1:'History',s2:'   '}});
  assert.equal(r.total,5);assert.equal(r.completed,1);
  assert.deepEqual(r.missing.map(m=>m.key),['case','title','relation','disposition','s2','s3','s4','s5']);
  const complete={caseId:'c',title:'Order',relatedId:'m',disposition:'Denied',sections:Object.fromEntries(t.sections.map(s=>[s.key,'Reviewed text']))};
  r=draftReadiness(t,complete);assert.equal(r.completed,5);assert.deepEqual(r.missing,[]);
  assert.deepEqual(draftReadiness(undefined,{caseId:'c'}).missing.map(m=>m.key),['template']);
});

test('optional text is not required to finalize and examples do not populate the form',()=>{
  const t=templateFor('complaint');
  const sections=Object.fromEntries(t.sections.filter(s=>s.required).map(s=>[s.key,'Filled']));
  assert.deepEqual(draftReadiness(t,{caseId:'c',title:'Complaint',sections}).missing,[]);
  assert.equal(draftReadiness(t,{caseId:'c',title:'Complaint',sections:{}}).completed,0);
  assert.equal(backgroundEligible('Statement of case and facts'),false);
  assert.equal(backgroundEligible('Findings of fact'),false);
  assert.equal(backgroundEligible('Procedural history'),true);
});

const c={id:'c',title:'State v. Example',number:'CR-2027-00001',filedDate:'2027-01-01'};
const motion={id:'m',caseId:'c',title:'Motion to suppress evidence',documentNumber:'DOC-1',author:'Defense',category:'Motion',state:'Filed',date:'2027-01-02',body:'UNVERIFIED ALLEGATION'};
const response={...motion,id:'r',title:'Response',documentNumber:'DOC-2',author:'State',relatedDocumentId:'m',date:'2027-01-03'};
test('record background includes only actual allowed metadata of the linked motion and response',()=>{
  const docs=[motion,response,
    {...response,id:'draft',title:'DRAFT CONTENT',state:'Draft'},
    {...response,id:'private',title:'SEALED CONTENT',sealed:true},
    {...response,id:'superseded',title:'SUPERSEDED CONTENT',supersededById:'r'},
    {...response,id:'withdrawn',title:'WITHDRAWN CONTENT',state:'Withdrawn'},
    {...response,id:'other',title:'OTHER CASE CONTENT',caseId:'other'},
    {...response,id:'chambers',title:'CHAMBERS CONTENT',category:'Chambers note'},
    {...response,id:'unlinked',title:'UNRELATED CONTENT',relatedDocumentId:'elsewhere'},
    {...response,id:'excluded',title:'EXCLUDED CONTENT'}
  ];
  const actual=relatedRecordBackground(c,docs,'m','excluded');
  assert.match(actual,/State v\. Example/);
  assert.match(actual,/2027-01-02, Defense filed DOC-1/);
  assert.match(actual,/2027-01-03, State filed DOC-2/);
  assert.doesNotMatch(actual,/CONTENT|UNVERIFIED ALLEGATION|granted|denied/i);
  assert.equal(relatedRecordBackground(c,docs,'missing'), '');
  assert.equal(relatedRecordBackground(c,docs,'private'), '');
  assert.equal(relatedRecordBackground(undefined,docs,'m'), '');
});
