import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryDB} from './memory-firestore.mjs';
import {prepareCaseImport,parseCsvPacket,decodePacketFile,detectPacketFormat} from '../functions/src/caseImport.js';
import {createCaseImportService} from '../functions/src/caseImportService.js';
import {revisionSnapshot,isPendingMotion} from '../functions/src/paperwork.js';

const day='2027-02-01';
const base=`AEQUITAS CASE PACKET 1
[case]
type: Family
title: Hart v. Hart
partyA: Rowan Hart
partyB: Morgan Hart
summary: Petitioner alleges a changed parenting schedule.
  Respondent contests the proposal.
priority: Priority
`;
const packet=base+`
[issue]
title: Parenting arrangement
description: Whether the arrangement should be modified.
[issue]
title: Childcare costs
description: Whether the requested costs are supported.
[filing]
key: petition
template: complaint
title: Petition for modification
side: partyA
s1: Parties and fictional court.
s2: Alleged facts.
s3: Grounds for modification.
s4: Requested change.
[motion]
key: temporary
title: Temporary schedule
side: partyA
s1: Pending petition.
s2: Alleged change in work hours.
s4: Set interim schedule.
[filing]
key: opposition
template: motion-response
title: Opposition
side: partyB
related: temporary
s1: Temporary schedule motion.
s2: Contested childcare.
s3: Review both positions.
s4: Deny requested relief.
[evidence]
title: Work calendar
description: An alleged schedule, not a finding.
source: Petitioner
side: partyA
challenge: Timing is disputed.
[witness]
name: Avery Lane
role: Coordinator
statement: Can describe pickup hours.
limitation: Did not observe home life.
side: Court
[hearing]
title: Review
kind: Conference
date: 2027-02-03
time: 09:30
[deadline]
title: Exchange calendar
date: 2027-02-02
side: Court
[record]
title: Chronology
body: Initial allegation.
  Separate disputed fact.
side: Court
`;
const input={format:'txt',text:packet};
test('structured TXT imports separate case issues, motion, response, evidence, witness, hearing and deadline',()=>{
 const plan=prepareCaseImport(input,day,7);
 assert.equal(plan.case.number,'FA-2027-00007');assert.equal(plan.case.status,'Filed');
 assert.match(plan.case.summary,/schedule\.\nRespondent/);
 assert.equal(plan.items.length,10);assert.equal(plan.items.filter(i=>i.record==='issue').length,2);
 assert.equal(plan.items.find(i=>i.key==='temporary').category,'Motion');
 assert.equal(plan.items.find(i=>i.key==='opposition').related,'temporary');
 assert.equal(plan.items.find(i=>i.record==='record').body,'Initial allegation.\nSeparate disputed fact.');
});
test('CSV supports typed rows, quoted commas, doubled quotes, embedded newlines and CRLF',()=>{
 const txt='\uFEFFrecord,type,title,partyA,partyB,summary,priority,body,side\r\ncase,Civil,"Lane, Inc. v. Bell",Lane,Bell,"Alleged invoice, contested",Standard,,\r\nrecord,,"Contract history",,,,,"Line one\r\nLine ""two"", disputed",Court\r\n';
 const plan=prepareCaseImport({format:'csv',text:txt},day);
 assert.equal(plan.case.type,'Civil');assert.equal(plan.case.title,'Lane, Inc. v. Bell');assert.equal(plan.items[0].body,'Line one\nLine "two", disputed');
 assert.equal(parseCsvPacket(txt).length,2);
 assert.throws(()=>parseCsvPacket('record,title\ncase,"broken'),/unclosed/);
 assert.throws(()=>parseCsvPacket('record,title,title\ncase,A,B'),/unique/);
 assert.throws(()=>parseCsvPacket('record,title\ncase'),/wrong number/);
});
test('packet rejects unknown fields, invalid case type/date, improper links, judicial decisions and unsupported evidence state',()=>{
 const bad=(s,pattern)=>assert.throws(()=>prepareCaseImport({format:'txt',text:s},day),pattern);
 bad(packet.replace('type: Family','type: Appeal'),/Register appeals/);
 bad(packet.replace('kind: Conference','kind: Invalid'),/proceeding/);
 bad(packet.replace('date: 2027-02-03','date: 2027-01-03'),/cannot precede/);
 bad(packet.replace('related: temporary','related: petition'),/filed motion/);
 bad(packet.replace('related: temporary','related: missing'),/filed motion/);
 bad(packet.replace('template: complaint','template: judgment'),/Judicial instruments/);
 bad(packet.replace('challenge: Timing is disputed.','status: Admitted'),/Unknown field status/);
 bad(packet.replace('key: opposition','key: temporary'),/Duplicate filing key/);
 bad(packet+base.replace('AEQUITAS CASE PACKET 1',''),/exactly one/);
 bad(base+'\n'+Array(61).fill('[record]\ntitle: A\nbody: B').join('\n'),/60 related/);
 bad(base+'\n'+Array(11).fill('[issue]\ntitle: Issue\ndescription: Details').join('\n'),/up to 10/);
});
test('plain narrative uses guided metadata and preserves extensive source without inventing separate facts',()=>{
 const text='A'.repeat(29999)+'🙂'+('B'.repeat(31000));
 const plan=prepareCaseImport({format:'narrative',text,metadata:{type:'Probate',title:'Estate of Lane',partyA:'Estate',partyB:'Petitioner',summary:'Disputed appointment.',priority:'Standard'}},day);
 assert.equal(plan.case.type,'Probate');assert.equal(plan.items.length,3);assert.equal(plan.items.map(i=>i.body).join(''),text);
 assert.ok(plan.items.every(i=>i.record==='record'));
});
function fixture(){
 const db=new MemoryDB(),ownerRef=db.doc('system/owner'),configRef=db.doc('system/config');
 db.data.set(ownerRef.path,{uid:'owner'});db.data.set(configRef.path,{judgeName:'Test Judge',simulationDate:day,nextCaseSequence:7,nextDocumentSequence:19});
 const {importCase}=createCaseImportService({db,ownerRef,configRef,now:()=>0,audit:(tx,uid,date,action,detail,caseId)=>tx.create(db.collection('auditLogs').doc(),{uid,date,action,detail,caseId}),notice:(tx,date,title,body,caseId)=>tx.create(db.collection('notifications').doc(),{date,title,body,caseId}),input:fn=>fn(),required:s=>s.data(),assertOwner:(s,uid)=>assert.equal(s.data().uid,uid),signed:fn=>(data,uid='owner')=>fn(data,uid),saveRevision:(tx,d,action,date,actor)=>tx.create(db.doc('documentRevisions/'+d.id+'-v'+d.version),revisionSnapshot(d,action,date,actor)),counselIds:()=>({attorneyAId:'family',attorneyBId:'civil2'})});
 return {db,importCase,configRef};
}
test('transaction creates authoritative records, immutable filing revisions, pending motion links and only explicit deadline events',async()=>{
 const {db,importCase,configRef}=fixture();
 const r=await importCase(input);assert.deepEqual(r,{id:'FA-2027-00007',created:true});
 const c=db.records('cases')[0];assert.equal(c.imported,true);assert.equal(c.importedIssues.length,2);
 const docs=db.records('caseDocuments'),motion=docs.find(d=>d.category==='Motion'),response=docs.find(d=>d.templateId==='motion-response');
 assert.equal(docs.length,5);assert.equal(isPendingMotion(motion),true);assert.equal(response.relatedDocumentId,motion.id);assert.equal(response.author,'Morgan Hart');
 assert.equal(db.records('documentRevisions').length,3);
 assert.equal(db.records('evidence')[0].status,'Disclosed');assert.equal(db.records('witnesses')[0].status,'Listed');
 assert.equal(db.records('dockets')[0].status,'Scheduled');assert.equal(db.records('caseDeadlines')[0].status,'Open');
 assert.equal(db.records('simulationEvents').length,1);assert.equal(db.records('simulationEvents')[0].kind,'deadline');
 assert.equal(db.data.get(configRef.path).nextDocumentSequence,22);assert.equal(db.data.get(configRef.path).nextCaseSequence,8);
 assert.deepEqual(await importCase(input),{id:r.id,created:false});assert.equal(db.records('cases').length,1);
 await assert.rejects(importCase(input,'outsider'));assert.equal(db.records('cases').length,1);
});
test('invalid later record rejects entire batch, leaves counters unchanged',async()=>{
 const {db,importCase,configRef}=fixture(),before=structuredClone(db.data);
 await assert.rejects(importCase({...input,text:packet+'\n[evidence]\ntitle: Broken\nside: Court'}));
 assert.deepEqual(db.data,before);assert.equal(db.data.get(configRef.path).nextCaseSequence,7);
});

test('file decoder and content detection support direct CSV/TSV upload, BOM, Excel separator markers and legacy encodings',()=>{
 const csv='record;type;title;partyA;partyB;summary\r\ncase;Family;Family case;A;B;Disputed matters\r\n';
 const bytes=Buffer.concat([Buffer.from([255,254]),Buffer.from('sep=;\r\n'+csv,'utf16le')]);
 const text=decodePacketFile(bytes);assert.equal(detectPacketFormat(text,'case.csv'),'csv');assert.equal(detectPacketFormat(text),'csv');
 assert.equal(prepareCaseImport({format:'csv',text},day).case.title,'Family case');
 const tab=csv.replaceAll(';','\t');assert.equal(detectPacketFormat(tab),'csv');assert.equal(prepareCaseImport({format:'csv',text:tab},day).case.type,'Family');
 const win=Buffer.from('record,type,title,partyA,partyB,summary\ncase,Civil,Caf\xe9,A,B,Disputed', 'latin1');
 assert.equal(prepareCaseImport({format:'csv',text:decodePacketFile(win)},day).case.title,'Café');
 const quotes='"Record","Type","Title","PartyA","PartyB","Summary"\n"case","Civil","Quoted", "A" ,"B","Contested"';
 assert.equal(detectPacketFormat(quotes),'csv');assert.equal(prepareCaseImport({format:'csv',text:quotes},day).case.title,'Quoted');
 assert.equal(detectPacketFormat(base),'txt');assert.equal(detectPacketFormat('Ordinary narrative'),'narrative');
 assert.throws(()=>decodePacketFile(Uint8Array.from([65,0,66,0])),/text or CSV/);
});
test('full 56-item reordered-header CSV packet opens and shifts all calendar rows together without altering text',()=>{
 const header=['record','type','title','partyA','partyB','summary','priority','courtId','key','template','side','related','s1','s2','s3','s4','s5','s6','s7','s8','s9','s10','description','source','challenge','name','role','statement','limitation','kind','date','time','body'];
 const rows=[{record:'case',type:'Family',title:'Complex fictional family matter',partyA:'A',partyB:'B',summary:'Contested family matters, with a schedule prepared January 26, 2027.',priority:'Priority',courtId:'district'}];
 for(let i=1;i<=9;i++)rows.push({record:'issue',title:'Issue '+i,description:'Contested issue '+i});
 for(let i=1;i<=4;i++){
  rows.push({record:'motion',title:'Motion '+i,key:'motion'+i,template:'motion-general',side:'partyA',s1:'Case pending',s2:'Disputed matter',s4:'Requested relief'});
  rows.push({record:'filing',title:'Opposition '+i,key:'response'+i,template:'motion-response',side:'partyB',related:'motion'+i,s1:'Motion '+i,s2:'Denied allegation',s3:'Argument',s4:'Deny or hear'});
 }
 for(let i=1;i<=7;i++)rows.push({record:'filing',title:'Affidavit '+i,key:'affidavit'+i,template:'affidavit',side:'partyA',s1:'Affiant',s2:'Fictional statement, dated January 26, 2027.\n'+'Disputed detail. '.repeat(120),s3:'Attestation'});
 for(let i=1;i<=12;i++)rows.push({record:'evidence',title:'Exhibit '+i,description:'Contested exhibit with "quotes", commas and detail. '+('Fictional content. '.repeat(50)),source:'A',side:'partyA',challenge:'Disputed'});
 for(let i=1;i<=9;i++)rows.push({record:'witness',name:'Witness '+i,role:'Observer',statement:'Listed statement',limitation:'Limited observations',side:'Court'});
 for(let i=1;i<=4;i++)rows.push({record:'hearing',title:'Hearing '+i,kind:'Conference',date:'2027-02-0'+i,time:'09:30'});
 for(let i=1;i<=5;i++)rows.push({record:'deadline',title:'Deadline '+i,date:'2027-02-0'+(i+2),side:'Court'});
 for(let i=1;i<=2;i++)rows.push({record:'record',title:'Chronology '+i,body:'Source chronology.',side:'Court'});
 const quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
 const text=header.join(',')+'\r\n'+rows.map(r=>header.map(k=>quote(r[k])).join(',')).join('\r\n');
 assert.equal(rows.length,57);assert.ok(text.length>25000);
 const raw=prepareCaseImport({format:'csv',text},'2027-01-26');
 const preview=prepareCaseImport({format:'csv',text,schedulePolicy:'shift-past'},'2027-04-01');
 assert.equal(preview.items.length,56);assert.equal(preview.scheduleAdjustment.affectedCount,9);
 assert.equal(preview.scheduleAdjustment.days,59);
 const hearings=preview.items.filter(x=>x.record==='hearing');
 assert.equal(hearings[0].originalDate,'2027-02-01');assert.equal(hearings[0].date,'2027-04-01');assert.equal(hearings[3].date,'2027-04-04');
 assert.deepEqual(preview.items.filter(x=>x.record==='filing'),raw.items.filter(x=>x.record==='filing'));
 assert.equal(raw.scheduleAdjustment,null);
});
test('transaction preserves source dates and adjustment certificate, rejects stale previews, keeps exact import deduplication',async()=>{
 const {db,importCase,configRef}=fixture();
 const advanced='2027-03-01';db.data.set(configRef.path,{...db.data.get(configRef.path),simulationDate:advanced});
 const shifted={...input,schedulePolicy:'shift-past',reviewedDay:advanced};
 await assert.rejects(importCase({...shifted,reviewedDay:day}),/simulation date changed/);
 assert.equal(db.records('cases').length,0);
 const r=await importCase(shifted);
 const d=db.records('dockets')[0],deadline=db.records('caseDeadlines')[0];
 assert.equal(deadline.dueDate,advanced);assert.equal(deadline.originalDate,'2027-02-02');
 assert.equal(d.date,'2027-03-02');assert.equal(d.originalDate,'2027-02-03');
 assert.equal(db.records('simulationEvents')[0].deadlineDueDate,advanced);
 const cert=db.records('caseDocuments').find(x=>x.title==='Certificate of imported calendar adjustment');
 assert.match(cert.body,/2027-02-03 → 2027-03-02/);
 assert.equal(db.records('cases')[0].importScheduleAdjustment.days,27);
 assert.deepEqual(await importCase({...shifted,reviewedDay:day}),{id:r.id,created:false});
});
