import {useMemo,useState} from 'react';
import {CheckCircle2,ChevronDown,FileText,Info,Search,Sparkles,Undo2} from 'lucide-react';
import {allowsAuthority,applyAutoFill,authorityOptions,authorityRank,buildAutoFill,undoAutoFill} from './draftAutofill.mjs';
import {guideFor,type GuideTemplate} from './draftingGuide.mjs';
import type {CaseRecord,DocumentRecord,LegalCode} from './types';

interface Props{
 template:GuideTemplate;caseRecord?:CaseRecord;docs:DocumentRecord[];relatedId:string;excludeId?:string;disposition:string;sections:Record<string,string>;codes:LegalCode[];courtName?:string;onChange:(sections:Record<string,string>)=>void;working:boolean;
}
export function DraftAutofillPanel({template,caseRecord,docs,relatedId,excludeId,disposition,sections,codes,courtName,onChange,working}:Props){
 const [open,setOpen]=useState(false),[notes,setNotes]=useState<Record<string,string>>({}),[authorityIds,setAuthorityIds]=useState<string[]>([]),[search,setSearch]=useState(''),[replace,setReplace]=useState(false),[exclude,setExclude]=useState<string[]>([]),[includeExisting,setIncludeExisting]=useState<string[]>([]),[status,setStatus]=useState(''),[error,setError]=useState(''),[last,setLast]=useState<{before:Record<string,string>;applied:Record<string,string>}|null>(null);
 const related=docs.find(d=>d.id===relatedId&&d.caseId===caseRecord?.id&&!d.sealed&&!d.supersededById&&d.state==='Filed'&&d.category==='Motion');
 const responses=related?docs.filter(d=>d.caseId===caseRecord?.id&&d.id!==excludeId&&d.relatedDocumentId===related.id&&d.state==='Filed'&&!d.sealed&&!d.supersededById&&d.category!=='Chambers note'&&d.type!=='Chambers note'):[];
 const options=useMemo(()=>authorityOptions(codes).sort((a,b)=>authorityRank(template,caseRecord,related,a)-authorityRank(template,caseRecord,related,b)||a.source.localeCompare(b.source)),[codes,template,caseRecord,related]);
 const matches=options.filter(o=>authorityIds.includes(o.id)||[o.title,o.source,o.citation,o.body].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 const suggestions=useMemo(()=>buildAutoFill({template,caseRecord,docs,relatedId,excludeId,disposition,sections,notes,authorityIds,codes,courtName}),[template,caseRecord,docs,relatedId,excludeId,disposition,sections,notes,authorityIds,codes,courtName]);
 const selected=suggestions.filter(s=>s.text&&s.text!==sections[s.key]&&(s.existing?replace&&includeExisting.includes(s.key):!exclude.includes(s.key))).map(s=>s.key);
 const available=suggestions.filter(s=>s.text&&!s.existing).length;
 const missing=suggestions.filter(s=>s.required&&!s.text&&!s.existing).length;
 const hasLegal=template.sections.some(s=>allowsAuthority(s.label));
 function toggleAuthority(id:string){setAuthorityIds(prev=>prev.includes(id)?prev.filter(x=>x!==id):prev.length<3?[...prev,id]:prev)}
 function apply(){
  const result=applyAutoFill(template,sections,suggestions,selected,replace);
  if(result.error){setError(result.error);return;}
  const count=Object.keys(result.applied).length;
  if(!count)return;
  onChange(result.sections);setLast({before:result.before,applied:result.applied});setStatus(count+' '+(count===1?'section':'sections')+' filled. Review and edit the draft before saving.');setError('');setOpen(false);setReplace(false);setIncludeExisting([]);setExclude([]);
 }
 function undo(){
  if(!last)return;
  const count=Object.entries(last.applied).filter(([key,value])=>sections[key]===value).length;
  onChange(undoAutoFill(sections,last.before,last.applied));setLast(null);setStatus(count?count+' unchanged '+(count===1?'section restored':'sections restored')+'. Later manual edits were preserved.':'No unchanged auto-filled text to restore.');setError('');
 }
 return <section className="autofill-panel" aria-label="Auto-fill document">
  <div className="autofill-head"><div className="autofill-title"><span className="autofill-icon"><Sparkles size={19}/></span><div><h3>Auto-fill draft</h3><p>{!caseRecord?'Select a case first.':available?available+' blank '+(available===1?'section has':'sections have')+' ready-to-use suggestions.':'Build a draft from short answers and actual case records.'}</p></div></div><button type="button" className={'btn '+(open?'secondary':'primary')} aria-expanded={open} disabled={!caseRecord||working} onClick={()=>{setOpen(v=>!v);setError('')}}>{open?'Close':'Auto-fill'}<ChevronDown size={15} className={open?'autofill-rotated':''}/></button></div>
  {status&&<div className="autofill-status" role="status"><CheckCircle2 size={16}/><span>{status}</span>{last&&<button type="button" className="link" disabled={working} onClick={undo}><Undo2 size={14}/> Undo</button>}</div>}
  {open&&caseRecord&&<div className="autofill-body">
   <div className="autofill-context"><strong>{caseRecord.number} · {caseRecord.title}</strong><small>{related?'Motion: '+related.title:template.relation?'Select a filed motion in Document Details.':courtName||caseRecord.type}{disposition?' · '+disposition:''}</small><p>Suggestions use the case register and actual filing excerpts. Your selection of rules, facts, reasoning and instructions controls the draft. Nothing is filed or signed automatically.</p></div>
   {caseRecord.summary&&<details className="autofill-motion"><summary>Read case summary</summary><p className="muted">This may contain allegations; it is not a finding of fact.</p><p>{caseRecord.summary}</p></details>}
   {related&&<details className="autofill-motion"><summary><FileText size={16}/> Read the linked motion and responses</summary><div className="autofill-source-record"><strong>{related.title} · {related.documentNumber||'Filed motion'}</strong><p>{related.body||'No filing text is available.'}</p></div>{responses.map(d=><div className="autofill-source-record" key={d.id}><strong>{d.title} · {d.documentNumber||'Filed response'}</strong><p>{d.body}</p></div>)}</details>}
   {hasLegal&&<div className="autofill-step">
    <div className="autofill-step-title"><span>1</span><div><strong>Choose relevant fictional law</strong><small>Optional · select up to three provisions to cite.</small></div></div>
    <details className="autofill-authorities"><summary>Browse in-game law <span>{authorityIds.length}/3 selected</span></summary><label className="search-box"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search provision or topic" aria-label="Search fictional provisions"/></label><div className="autofill-law-list">{matches.map(o=><label key={o.id} className="autofill-law"><input type="checkbox" checked={authorityIds.includes(o.id)} disabled={!authorityIds.includes(o.id)&&authorityIds.length>=3} onChange={()=>toggleAuthority(o.id)}/><span><strong>{o.title}</strong><small>{o.source}</small><span>{o.body}</span></span></label>)}{!matches.length&&<p className="muted">No matching fictional provisions.</p>}</div></details>
   </div>}
   <div className="autofill-step">
    <div className="autofill-step-title"><span>{hasLegal?'2':'1'}</span><div><strong>Give short answers</strong><small>Optional, but necessary for findings, conclusions, reasons and specific instructions. A few words or sentences are enough to start.</small></div></div>
    <details className="autofill-answers"><summary>Enter your answers <span>{Object.values(notes).filter(n=>n.trim()).length} added</span></summary>
     {template.sections.map(s=><label className="autofill-note" key={s.key}><span>{guideFor(s.label).question} <small>{s.required?'':'Optional'}</small></span><small>{s.label} · {guideFor(s.label).include}</small><textarea rows={3} maxLength={6000} value={notes[s.key]||''} placeholder="Type a short answer here…" onChange={e=>setNotes(prev=>({...prev,[s.key]:e.target.value}))}/></label>)}
    </details>
   </div>
   <div className="autofill-step">
    <div className="autofill-step-title"><span>{hasLegal?'3':'2'}</span><div><strong>Review and insert</strong><small>{selected.length} selected · {missing} required {missing===1?'section still needs':'sections still need'} your input</small></div></div>
    <div className="autofill-replace"><label><input type="checkbox" checked={replace} onChange={e=>{setReplace(e.target.checked);setIncludeExisting([])}}/> Allow replacing existing section text</label><small>Off by default. When enabled, select each written section you want to replace.</small></div>
    <div className="autofill-preview-list">{suggestions.map(s=>{
     const checked=selected.includes(s.key),same=!!s.text&&s.text===sections[s.key];
     return <div className={'autofill-preview-item '+(checked?'autofill-selected':'')} key={s.key}>
      <div className="autofill-preview-heading"><label><input type="checkbox" disabled={!s.text||same||s.existing&&!replace} checked={checked} onChange={e=>{if(s.existing)setIncludeExisting(prev=>e.target.checked?[...prev,s.key]:prev.filter(x=>x!==s.key));else setExclude(prev=>e.target.checked?prev.filter(x=>x!==s.key):[...prev,s.key])}}/><span><strong>{s.label}</strong><small>{same?'Already inserted':s.existing&&!replace?'Existing text preserved':s.text?s.source:s.required?'Needs your input':'Optional · not generated'}</small></span></label>{s.text&&<span className={'badge '+(s.existing?'amber':'blue')}>{s.existing?'Written':'Suggestion'}</span>}</div>
      {s.text?<details><summary>Preview proposed text</summary><p>{s.text}</p></details>:<p className="autofill-reason">{s.reason}</p>}
     </div>
    })}</div>
    {error&&<p className="alert" role="alert">{error}</p>}
    <div className="autofill-footer"><span><Info size={15}/> Review all generated text, especially legal conclusions and the scope of an order.</span><button type="button" className="btn primary" disabled={!selected.length||working} onClick={apply}><Sparkles size={16}/> Fill {selected.length||''} {selected.length===1?'section':'sections'}</button></div>
   </div>
  </div>}
 </section>
}
