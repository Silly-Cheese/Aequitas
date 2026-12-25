import assert from 'node:assert/strict';
export class MemoryDB{
 constructor(){this.data=new Map();this.seq=0;}
 doc(path){return {path,id:path.split('/').at(-1)}}
 collection(name){
  const select=(filters=[],sort=null,max=null)=>({name,filters,sort,max,where:(f,op,v)=>select([...filters,[f,op,v]],sort,max),orderBy:f=>select(filters,f,max),limit:n=>select(filters,sort,n),doc:(id)=>this.doc(name+'/'+(id||'auto-'+(++this.seq)))});
  return select();
 }
 snapshot(ref,map){return {ref,id:ref.id,exists:map.has(ref.path),data:()=>structuredClone(map.get(ref.path))}}
 async runTransaction(fn){
  const map=new Map([...this.data].map(([k,v])=>[k,structuredClone(v)]));let wrote=false;
  const tx={get:async target=>{
   assert.equal(wrote,false,'Firestore does not allow transaction reads after writes');
   if(target.path)return this.snapshot(target,map);
   let docs=[...map.keys()].filter(k=>k.startsWith(target.name+'/')&&k.split('/').length===2).map(k=>this.snapshot(this.doc(k),map)).filter(d=>target.filters.every(([f,op,v])=>op==='=='?d.data()[f]===v:op==='<='?d.data()[f]<=v:false));
   docs.sort((a,b)=>target.sort?String(a.data()[target.sort]).localeCompare(String(b.data()[target.sort]))||a.id.localeCompare(b.id):a.id.localeCompare(b.id));if(target.max!==null)docs=docs.slice(0,target.max);return {docs,empty:docs.length===0,size:docs.length};
  },create:(r,v)=>{wrote=true;assert.equal(map.has(r.path),false,'Duplicate document '+r.path);map.set(r.path,structuredClone(v))},update:(r,v)=>{wrote=true;assert.ok(map.has(r.path),'Missing document '+r.path);map.set(r.path,{...map.get(r.path),...structuredClone(v)})}};
  const result=await fn(tx);this.data=map;return result;
 }
 records(name){return [...this.data].filter(([p])=>p.startsWith(name+'/')).map(([p,v])=>({...v,id:p.split('/').at(-1)}))}
}
