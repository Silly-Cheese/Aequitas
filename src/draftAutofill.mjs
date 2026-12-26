// Local, deterministic drafting assistance. Nothing is saved or issued by this module.
// Only actual filing metadata, attributed excerpts, selected fictional rules and
// the player's own short answers are used. The player decides every disputed issue.
import {backgroundEligible,relatedRecordBackground} from './draftingGuide.mjs';

const clean=value=>typeof value==='string'?value.trim():'';
const join=(...parts)=>parts.filter(Boolean).join('\n\n');
const ref=d=>[d.documentNumber,d.title].filter(Boolean).join(' · ');
const date=d=>d.filedDate||d.date;
const usable=(d,c,excludeId)=>d.caseId===c.id&&d.id!==excludeId&&!d.sealed&&!d.supersededById&&d.category!=='Chambers note'&&d.type!=='Chambers note'&&['Filed','Issued'].includes(d.state);
const legalLabels=new Set(['Conclusions of law','Legal grounds','Grounds for dismissal','Grounds and authorities','Supporting authority','Applicable provisions','Statutory grounds','Legal basis','Record and authorities','Research and considerations','Grounds for reconsideration','Claims and legal grounds','Legal argument','Findings and legal grounds','Findings and conclusions','Basis for closure','Standard of review','Legal analysis']);
const findingLabels=new Set(['Findings of fact','Findings','Findings or reasons','Findings and basis','Findings and conclusions','Considerations and findings','Findings and legal grounds','Outstanding issues and findings','Findings on compliance','Findings and relief']);
const orderLabels=new Set(['Operative order','Operative direction','Operative directions','Operative mandate','Disposition','Disposition and relief','Entry of judgment','Verdict for each count','Liability determination']);
const judicial=t=>['Judicial order','Judicial ruling','Judicial decision'].includes(t.category);

export const allowsAuthority=label=>legalLabels.has(label);

export function authorityOptions(codes=[]){
 return codes.flatMap(c=>clean(c.body).split(/\n\s*\n/).filter(Boolean).map((body,i)=>{
  const section=body.match(/^§\s*([\d.]+)\s+([^\n.]+)\./);
  return {id:c.id+':'+i,title:section?'§ '+section[1]+' '+section[2]:c.title,source:c.title,citation:c.citation||'',body};
 })).filter(x=>x.body.length<=4500);
}

// The suggested law is a convenience for finding rules, not a choice on the merits.
export function authorityRank(template,caseRecord,related,option){
 const motion=related?.templateId||template.id;
 const source=option.source;
 if(template.id.startsWith('appellate')||caseRecord?.type==='Appeal')return source==='Appellate Procedure Code'?0:source==='Charter of the Commonwealth'?1:2;
 if(motion==='motion-suppress')return source==='Rules of Evidence'?0:source==='Criminal Procedure Code'?1:2;
 if(motion==='motion-recuse')return source==='Judicial Conduct Rules'?0:2;
 if(source==='Civil Procedure Code'&&caseRecord?.type==='Civil'||source==='Criminal Procedure Code'&&caseRecord?.type==='Criminal'||source==='Family and Probate Procedure'&&['Family','Probate'].includes(caseRecord?.type))return 0;
 if(source==='Charter of the Commonwealth'||source==='Judicial Records and Filing Rules')return 1;
 return 2;
}

function filedSections(records,ids,labels){
 // Only reproduce actual source excerpts under their original filing's attribution.
 // Do not silently truncate excerpts or present allegations as facts.
 const docs=records.filter(d=>ids.includes(d.templateId)&&d.state==='Filed');
 return docs.slice(0,4).flatMap(d=>{
  const existing=Object.entries(d.sections||{}).filter(([key])=>labels.includes(key)).map(([,v])=>clean(v)).filter(v=>v&&v.length<=3500);
  return existing.length?['The filed '+ref(d)+' ('+date(d)+') alleges or asserts the following:\n“'+existing.join('”\n“')+'”']:[];
 }).join('\n\n');
}
function directOrder(template,related,disposition,caseRecord){
 if(template.id==='case-dismissal'&&['Dismissed with prejudice','Dismissed without prejudice'].includes(disposition))return 'IT IS ORDERED that the entire matter in '+caseRecord.number+' is '+disposition.toLowerCase()+'.';
 if(template.id!=='motion-ruling'||!related||related.category!=='Motion'||related.state!=='Filed'||related.motionStatus!=='Pending')return '';
 if(!['Granted','Denied','Dismissed as moot'].includes(disposition))return '';
 return 'IT IS ORDERED that the motion entitled '+related.title+(related.documentNumber?' ('+related.documentNumber+')':'')+', filed '+date(related)+', is '+disposition.toUpperCase()+'.';
}
function formatNotes(template,label,note,hasOrder){
 if(!note)return '';
 if(!judicial(template))return note;
 if(findingLabels.has(label))return 'The Court makes the following findings based on its review of the record:\n'+note;
 if(label==='Conclusions of law')return 'The Court concludes as follows:\n'+note;
 if(label==='Analysis'||label==='Legal analysis')return 'The Court’s reasoning is as follows:\n'+note;
 if(orderLabels.has(label)&&label.startsWith('Operative'))return (hasOrder?'IT IS FURTHER ORDERED:':'IT IS ORDERED:')+'\n'+note;
 return note;
}

export function buildAutoFill({template,caseRecord,docs=[],relatedId='',excludeId,disposition='',sections={},notes={},authorityIds=[],codes=[],courtName=''}){
 if(!template||!caseRecord)return [];
 const records=docs.filter(d=>usable(d,caseRecord,excludeId)).sort((a,b)=>(date(a)||'').localeCompare(date(b)||''));
 const related=records.find(d=>d.id===relatedId&&d.category==='Motion'&&d.state==='Filed'&&(template.relation!=='ruling'||d.motionStatus==='Pending'));
 const relationshipSafe=!template.relation||!!related;
 const background=relationshipSafe?relatedRecordBackground(caseRecord,records,relatedId,excludeId):'';
 const caption='The matter is registered as '+caseRecord.title+' (Case No. '+caseRecord.number+'), filed '+caseRecord.filedDate+(courtName?' in '+courtName:'')+'. The recorded parties are '+caseRecord.partyA+' and '+caseRecord.partyB+'.';
 const authority=authorityOptions(codes).filter(a=>authorityIds.includes(a.id));
 const firstLegal=template.sections.find(s=>allowsAuthority(s.label))?.key;
 const availableOutcome=template.dispositions?.includes(disposition)?disposition:'';
 return template.sections.map(s=>{
  let automatic='',source='';
  if(backgroundEligible(s.label)&&background){automatic=background;source='Filing history';}
  else if(['Parties and jurisdiction','Jurisdiction and accused','Accused and jurisdiction','Case and record range'].includes(s.label)){
   automatic=caption;source='Case register'; // no claim as to legal jurisdiction
  }else if(s.label==='Motion addressed'&&related){
   automatic='This filing addresses '+ref(related)+', filed by '+related.author+' on '+date(related)+'.';source='Linked motion';
  }else if(s.label==='Judicial assignment'&&caseRecord.assignedJudgeName){
   automatic='The recorded judicial assignment for '+caseRecord.number+' is '+caseRecord.assignedJudgeName+'.';source='Case register';
  }else if(s.label==='Charges before the court'){
   automatic=filedSections(records,['criminal-complaint','indictment'],['s2']);
   if(automatic)source='Attributed charge filings';
  }else if(s.label==='Claims considered'){
   automatic=filedSections(records,['complaint'],['s3']);
   if(automatic)source='Attributed civil complaint';
  }else if(s.label==='Operative order'){
   automatic=directOrder(template,related,availableOutcome,caseRecord);if(automatic)source='Your chosen ruling';
  }
  // For the related motion, quote the actual relief requested in procedural history—not as findings.
  if(s.label==='Procedural history'&&related&&automatic){
   // Find the relief section for the specific filed motion from its known catalog layout.
   const keys={'motion-dismiss':'s4','motion-suppress':'s4','motion-compel':'s4','motion-continue':'s3','motion-summary':'s4','motion-reconsider':'s4','motion-recuse':'s4','motion-general':'s4'};
   const relief=clean(related.sections?.[keys[related.templateId]]);
   if(relief&&relief.length<=1800)automatic=join(automatic,'The moving party states the requested relief as follows: “'+relief+'”');
  }
  if(s.key===firstLegal&&authority.length){
   const quoted=authority.map(a=>a.source+(a.citation?' ('+a.citation+')':'')+':\n“'+a.body+'”').join('\n\n');
   automatic=join(automatic,'The following fictional authority is identified for consideration:\n'+quoted);
   source=source?source+' · Selected authorities':'Selected authorities';
  }
  const note=clean(notes[s.key]);
  const extra=note?formatNotes(template,s.label,note,!!automatic):'';
  // A partial ruling, count-by-count verdict, mandate, sentence, etc. needs
  // player-supplied specifics. Never manufacture them from the disposition.
  const text=join(automatic,extra);
  if(text.length>12000)return {key:s.key,label:s.label,required:s.required,text:'',source:'',reason:'Suggestion exceeds the section limit. Shorten the notes or selected authorities.',existing:!!clean(sections[s.key])};
  return {key:s.key,label:s.label,required:s.required,text,source:[source,note?'Your short answer':''].filter(Boolean).join(' · '),reason:text?'':!relationshipSafe&&backgroundEligible(s.label)?'Select an available filed motion first.':'Your own decision, record detail or explanation is needed.',existing:!!clean(sections[s.key])};
 });
}

// Apply selected suggestions only; existing text is protected by default.
// The total body limit is the same as the existing server validation.
export function applyAutoFill(template,sections,suggestions,selected,replace=false){
 const next={...sections},before={},applied={};
 for(const s of suggestions){
  if(!selected.includes(s.key)||!s.text?.trim()||s.text.length>12000||!template.sections.some(x=>x.key===s.key))continue;
  if(!replace&&clean(next[s.key]))continue;
  if(next[s.key]===s.text)continue;
  before[s.key]=next[s.key]??'';
  applied[s.key]=s.text;
  next[s.key]=s.text;
 }
 const body=template.sections.filter(s=>clean(next[s.key])).map(s=>s.label.toUpperCase()+'\n'+clean(next[s.key])).join('\n\n');
 if(body.length>60000)return {sections,before:{},applied:{},error:'The selected suggestions would exceed the 60,000-character document limit.'};
 return {sections:next,before,applied,error:''};
}
export function undoAutoFill(sections,before,applied){
 const next={...sections};
 for(const [key,value] of Object.entries(applied))if(next[key]===value)next[key]=before[key]??'';
 return next;
}
