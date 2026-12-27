import {useState,type FormEvent} from 'react';
import {ArrowRight,CheckCircle2,FileText,Plus,Trash2,Scale} from 'lucide-react';
import {RELIEF_TYPES,FREQUENCIES,determinationIssues,sourceLine,reliefSource,reliefPaused,relevantOrder,validateAwards,awardText,money,type ReliefInput,type ReliefAward} from '../functions/src/reliefOrders.js';
import type {CaseRecord,DocumentRecord,AppealRecord} from './types';
import {niceDate} from './types';
import type {PaperSelection} from './paperwork';

type Open=(s:PaperSelection)=>void;
const newRow=(day:string):ReliefInput=>({issue:'',kind:'',from:'',to:'',amount:'',share:'',frequency:'One time',effective:day,duration:'',terms:''});
const rowFromAward=(a:ReliefAward):ReliefInput=>({issue:a.issue,kind:a.kind,from:a.from,to:a.to,amount:a.amountCents===null?'':(a.amountCents/100).toFixed(2),share:a.sharePercent===null?'':String(a.sharePercent),frequency:a.frequency,effective:a.effective,duration:a.duration,terms:a.terms});
const partyOptions=(c:CaseRecord)=>[...new Set([c.partyA,c.partyB,...(c.type==='Probate'?['Estate']:[]),'Office of the Clerk'].filter(Boolean))];

export function ReliefDesk({c,docs,appeals,day,open,blocked}:{c:CaseRecord;docs:DocumentRecord[];appeals:AppealRecord[];day:string;open:Open;blocked:boolean}){
 const source=reliefSource(c,docs,appeals),paused=blocked||reliefPaused(c,appeals),orders=docs.filter(d=>d.templateId==='relief-order'&&d.caseId===c.id);
 const issued=orders.filter(d=>d.state==='Issued'&&!d.supersededById&&relevantOrder(d,source));
 const active=issued.length===1?issued[0]:undefined;
 const draft=orders.find(d=>['Draft','Signed'].includes(d.state||'')&&relevantOrder(d,source));
 const historical=orders.filter(d=>d.state==='Issued'&&!issued.includes(d));
 const [editing,setEditing]=useState(false);
 if(!RELIEF_TYPES[c.type]||!source&&!orders.length)return null;
 return <section className="panel relief-panel"><div className="panel-head"><h2><Scale size={19}/> Final relief register</h2><span className={'badge '+(active&&!paused?'green':'amber')}>{paused?'Review pending':active?'Issued':draft?'Draft pending':'Not recorded'}</span></div><div className="panel-body">
 {source?<><p className="muted">Set exact amounts, payment schedules, shares and other obligations under <button className="link" onClick={()=>open({id:source.id})}>{source.documentNumber}</button>. The signed relief order supplements the determination; it does not replace the findings.</p>
 {source.sections?.s4&&<details className="reference-panel"><summary>Read relief already stated in the determination</summary><p className="relief-prose">{source.sections.s4}</p></details>}</>:<p className="ap-note">The former determination no longer clearly controls. Review the appellate record or enter a current determination before issuing new relief.</p>}
 {paused&&<p className="ap-note">New or amended relief is unavailable while courtroom proceedings or appellate review are pending.</p>}
 {issued.length>1&&<p className="alert">Multiple issued relief orders require review. No competing order may be entered.</p>}
 {active&&<><div className="decision-complete"><CheckCircle2 size={23}/><div><strong>{active.documentNumber} · {paused?'Issued record — review pending':'Relief entered in the permanent record'}</strong><p>Issued {niceDate(active.filedDate||active.date)}. Changes require an amended order.</p></div><button className="btn secondary" onClick={()=>open({id:active.id})}>Read order</button></div>
 <div className="relief-awards">{active.reliefRecord?.awards.map((a,i)=><article className="relief-award" key={i}><div className="decision-result"><div><strong>{a.kind}</strong><small>{a.issue}</small></div><div className="relief-value">{a.amountCents!==null?money(a.amountCents):a.sharePercent!==null?a.sharePercent+'%':'Noncash'}<small>{a.frequency==='Not applicable'?'':a.frequency}{a.amountCents!==null&&a.sharePercent!==null?' · '+a.sharePercent+'% share':''}</small></div></div><p>{a.from} → {a.to}</p><small>Effective {niceDate(a.effective)} · {a.duration}</small><p>{a.terms}</p></article>)}</div></>}
 {draft&&<div className="decision-result"><div><strong>{draft.title}</strong><small>{draft.documentNumber} · {draft.state} — not operative yet</small></div><button className="btn primary" onClick={()=>open({id:draft.id})}>Continue relief order</button></div>}
 {source&&!paused&&!draft&&issued.length<=1&&(!active||editing)&&<ReliefBuilder key={source.id+':'+(active?.id||'new')} c={c} source={source} day={day} active={active} open={open} onCancel={active?()=>setEditing(false):undefined}/>}
 {active&&!paused&&!draft&&!editing&&<button className="btn secondary" onClick={()=>setEditing(true)}>Prepare amended relief order <ArrowRight size={16}/></button>}
 {historical.length>0&&<details className="reference-panel"><summary>Earlier or noncontrolling relief orders ({historical.length})</summary>{historical.map(d=><button className="decision-file" key={d.id} onClick={()=>open({id:d.id})}><FileText size={16}/><span>{d.documentNumber} · {d.title}<small>{d.supersededById?'Superseded':'Review against current determination'}</small></span></button>)}</details>}
 </div></section>
}
function ReliefBuilder({c,source,day,active,open,onCancel}:{c:CaseRecord;source:DocumentRecord;day:string;active?:DocumentRecord;open:Open;onCancel?:()=>void}){
 const issues=determinationIssues(source);
 const [rows,setRows]=useState(()=>active?.reliefRecord?.awards.map(rowFromAward)||[newRow(day)]),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[error,setError]=useState('');
 const change=(index:number,patch:Partial<ReliefInput>)=>{setRows(rs=>rs.map((r,i)=>i===index?{...r,...patch}:r));setConfirmed(false)};
 function submit(e:FormEvent){
  e.preventDefault();setError('');
  try{
   const awards=validateAwards(rows,c,source);
   if(awardText(awards).length>12000)throw Error('The relief schedule is too long. Shorten the individual terms.');
   if(!confirmed||!reason.trim())throw Error('Explain implementation and confirm the terms reflect the issued decision.');
   open({caseId:c.id,templateId:'relief-order',title:active?'Amended final relief and implementation order':'Final relief and implementation order',amendmentId:active?.id,sections:{s1:sourceLine(source)+'\n'+source.title+' · '+c.number+'\nThis order implements the controlling determination; its findings remain in effect.',s2:awardText(awards),s3:reason.trim()+'\nThe specified relief is ordered as stated. Any alteration requires a further issued judicial instrument.'}});
  }catch(e){setError(e instanceof Error?e.message:'Review all relief entries.')}
 }
 return <form className="relief-builder" onSubmit={submit}>
 <div className="decision-result"><div><strong>{active?'Amend relief':'Set permanent relief'}</strong><small>Enter each award separately. Use the actual amounts and directions you decided.</small></div><button className="btn secondary" type="button" disabled={rows.length>=20} onClick={()=>{setRows(r=>[...r,newRow(day)]);setConfirmed(false)}}><Plus size={16}/> Add award</button></div>
 {issues.length&&!issues.some(i=>i.eligible)?<p className="ap-note">No eligible decided issue is available for relief.</p>:null}
 {rows.map((r,i)=><section className="decision-count" key={i}><div className="decision-count-head"><strong>Relief item {i+1}</strong>{rows.length>1&&<button type="button" className="icon-btn" aria-label={'Remove relief item '+(i+1)} onClick={()=>{setRows(v=>v.filter((_,j)=>i!==j));setConfirmed(false)}}><Trash2 size={16}/></button>}</div>
 <label>Decided issue{issues.length?<select required value={r.issue} onChange={e=>change(i,{issue:e.target.value})}><option value="">Choose from issued determination</option>{issues.filter(x=>x.eligible).map(x=><option key={x.label} value={x.label}>{x.label} ({x.result})</option>)}</select>:<input required value={r.issue} maxLength={250} onChange={e=>change(i,{issue:e.target.value})} placeholder="Identify the issue resolved by the issued decision"/>}</label>
 <label>Type of relief<select required value={r.kind} onChange={e=>{const kind=e.target.value;change(i,{kind,share:'',...(kind==='Nonfinancial direction'?{amount:'',frequency:'Not applicable'}:['Property allocation','Estate distribution'].includes(kind)&&!r.amount?{frequency:'Not applicable'}:r.frequency==='Not applicable'?{frequency:'One time'}:{})})}}><option value="">Choose relief type</option>{RELIEF_TYPES[c.type].map(k=><option key={k}>{k}</option>)}</select></label>
 <div className="relief-grid"><label>Responsible party<select required value={r.from} onChange={e=>change(i,{from:e.target.value})}><option value="">Who must pay / act?</option>{partyOptions(c).map(p=><option key={p}>{p}</option>)}</select></label><label>Recipient<select required value={r.to} onChange={e=>change(i,{to:e.target.value})}><option value="">Who receives relief?</option>{partyOptions(c).filter(p=>p!==r.from).map(p=><option key={p}>{p}</option>)}</select></label></div>
 {r.kind!=='Nonfinancial direction'&&<div className="relief-grid"><label>Amount (USD){['Property allocation','Estate distribution'].includes(r.kind)?' · optional':''}<input type="number" inputMode="decimal" min="0.01" max="999999999.99" step="0.01" required={!['Property allocation','Estate distribution'].includes(r.kind)} value={r.amount} onChange={e=>change(i,{amount:e.target.value,frequency:e.target.value?(r.frequency==='Not applicable'?'One time':r.frequency):'Not applicable'})} placeholder="0.00"/></label><label>Payment schedule<select required value={r.frequency} onChange={e=>change(i,{frequency:e.target.value})}>{FREQUENCIES.map(f=><option key={f}>{f}</option>)}</select></label></div>}
 {['Property allocation','Estate distribution'].includes(r.kind)&&<label>Percentage share (optional)<input type="number" min="0.01" max="100" step="0.01" value={r.share} onChange={e=>change(i,{share:e.target.value,frequency:r.amount?r.frequency:'Not applicable'})} placeholder="e.g. 50"/></label>}
 <div className="relief-grid"><label>Effective date<input type="date" required value={r.effective} onChange={e=>change(i,{effective:e.target.value})}/></label><label>Due date or duration<input required maxLength={220} value={r.duration} placeholder="e.g. Until modified; due March 1" onChange={e=>change(i,{duration:e.target.value})}/><button className="link" type="button" onClick={()=>change(i,{duration:'Until modified by further order'})}>Until modified by further order</button></label></div>
 <label>Specific terms<input required maxLength={500} value={r.terms} placeholder="Payment dates, allocation details, termination conditions…" onChange={e=>change(i,{terms:e.target.value})}/></label></section>)}
 <label>Findings and implementation directions<textarea required maxLength={2500} rows={3} value={reason} onChange={e=>{setReason(e.target.value);setConfirmed(false)}} placeholder="Explain how these exact awards implement the determination; state any conditions or review." /></label>
 <label className="relief-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm these terms implement the issued determination, without changing its findings.</label>
 {error&&<p className="alert" role="alert">{error}</p>}
 <div className="decision-result">{onCancel&&<button className="btn secondary" type="button" onClick={onCancel}>Cancel amendment</button>}<button className="btn primary" type="submit" disabled={!confirmed}>Prepare relief order <ArrowRight size={16}/></button></div>
 </form>
}
