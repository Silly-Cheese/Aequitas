// Integration test for an ISOLATED demo project only. Never run against production.
// Run with emulators:exec and OWNER_UID=emulator-owner (see README).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInWithEmailAndPassword} from 'firebase/auth';
import {getFirestore,connectFirestoreEmulator,doc,getDoc,getDocs,collection,setDoc,query,where} from 'firebase/firestore';
import {getFunctions,connectFunctionsEmulator,httpsCallable} from 'firebase/functions';
import {templateFor} from '../functions/src/paperwork.js';
const projectId='demo-aequitas';
assert.ok(process.env.FIRESTORE_EMULATOR_HOST&&process.env.FIREBASE_AUTH_EMULATOR_HOST,'Emulators are required; no production fallback.');
assert.equal(process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT||projectId,projectId,'Only demo-aequitas is permitted.');
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const adminApp=require('firebase-admin/app').initializeApp({projectId},'demo-test');
const adminAuth=require('firebase-admin/auth').getAuth(adminApp);
const clients=[];
const cfg={apiKey:'demo-key',projectId,authDomain:projectId+'.firebaseapp.com'};
const password='test-pass-local-only';
async function client(uid){
  const app=initializeApp(cfg,uid||'anonymous');clients.push(app);
  const auth=getAuth(app),firestore=getFirestore(app),functions=getFunctions(app,'us-central1');
  connectAuthEmulator(auth,'http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST,{disableWarnings:true});
  const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');connectFirestoreEmulator(firestore,host,Number(port));
  connectFunctionsEmulator(functions,'127.0.0.1',5001);
  if(uid){const email=uid+'@example.test';await adminAuth.createUser({uid,email,password});await signInWithEmailAndPassword(auth,email,password);}
  return {db:firestore,call:async(name,data={})=>(await httpsCallable(functions,name)(data)).data};
}
try{
 const anon=await client(),other=await client('other-user'),owner=await client('emulator-owner');
 await assert.rejects(anon.call('session'));await assert.rejects(other.call('session'));
 await assert.rejects(other.call('initializeInstitution',{judgeName:'Other'}));
 assert.equal((await owner.call('session')).initialized,false);
 assert.equal((await owner.call('initializeInstitution',{judgeName:'Demo Judge'})).created,true);
 assert.equal((await owner.call('initializeInstitution',{judgeName:'Demo Judge'})).created,false);
 assert.equal((await getDocs(collection(owner.db,'courts'))).size,4);
 await assert.rejects(getDocs(collection(other.db,'caseDocuments')));
 await assert.rejects(setDoc(doc(owner.db,'system','owner'),{uid:'other-user'}));
 const motions=await getDocs(query(collection(owner.db,'caseDocuments'),where('motionStatus','==','Pending')));
 assert.equal(motions.size,2);
 const m=motions.docs[0],caseId=m.data().caseId,t=templateFor('motion-ruling');
 const make=(t,title=t.title)=>({title,sections:Object.fromEntries(t.sections.map(s=>[s.key,'Test text for '+s.label])),authorRole:'partyB',disposition:t.dispositions?.[0]||''});
 const payload={...make(t),caseId,templateId:t.id,relatedDocumentId:m.id,requestId:'demo-ruling-request-001'};
 const created=await owner.call('createFormalDocument',payload);
 assert.equal(created.version,1);assert.equal((await owner.call('createFormalDocument',payload)).id,created.id);
 await assert.rejects(owner.call('transitionFormalDocument',{id:created.id,version:1,action:'publish',confirm:true}));
 await owner.call('saveFormalDraft',{...payload,id:created.id,version:1,title:'Revised test ruling'});
 await assert.rejects(owner.call('saveFormalDraft',{...payload,id:created.id,version:1}));
 await owner.call('transitionFormalDocument',{id:created.id,version:2,action:'sign',confirm:true});
 await owner.call('transitionFormalDocument',{id:created.id,version:3,action:'publish',confirm:true});
 const issued=(await getDoc(doc(owner.db,'caseDocuments',created.id))).data();
 assert.equal(issued.state,'Issued');assert.equal(issued.title,'Revised test ruling');
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',m.id))).data().motionStatus,'Granted');
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',m.id))).data().rulingId,created.id);
 assert.equal((await getDocs(query(collection(owner.db,'documentRevisions'),where('documentId','==',created.id)))).size,4);
 await assert.rejects(owner.call('saveFormalDraft',{...payload,id:created.id,version:4}));
 await assert.rejects(setDoc(doc(owner.db,'caseDocuments',created.id),{title:'tampered'},{merge:true}));
 await owner.call('transitionFormalDocument',{id:created.id,version:4,action:'seal',reason:'Demo seal'});
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',created.id))).data().sealed,true);
 await assert.rejects(getDoc(doc(other.db,'caseDocuments',created.id)));
 const jt=templateFor('judgment'),j=await owner.call('createFormalDocument',{...make(jt),caseId,templateId:jt.id,requestId:'demo-judgment-request-001'});
 await owner.call('transitionFormalDocument',{id:j.id,version:1,action:'sign',confirm:true});
 await owner.call('transitionFormalDocument',{id:j.id,version:2,action:'publish',confirm:true});
 const amendment=await owner.call('createFormalDocument',{...make(jt,'Amended judgment'),caseId,templateId:jt.id,supersedesId:j.id,requestId:'demo-amendment-request-001'});
 await owner.call('transitionFormalDocument',{id:amendment.id,version:1,action:'sign',confirm:true});
 await owner.call('transitionFormalDocument',{id:amendment.id,version:2,action:'publish',confirm:true});
 assert.equal((await getDoc(doc(owner.db,'caseDocuments',j.id))).data().supersededById,amendment.id);
 console.log('PASS: demo-only bootstrap, authorization, immutable versions, motion ruling, seal, amendment and Firestore client-write denial.');
} finally{await Promise.all(clients.map(deleteApp));await require('firebase-admin/app').deleteApp(adminApp);}
