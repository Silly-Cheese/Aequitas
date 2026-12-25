import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';

const useEmulators=import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS==='true';
const app=initializeApp(useEmulators?{apiKey:'demo-key',projectId:'demo-aequitas',authDomain:'demo-aequitas.firebaseapp.com'}:{
  apiKey:'AIzaSyD3OSlBZjdG5_OnPFe_rfMa4ZCY0Jzva4A',
  authDomain:'aequitas-ae21e.firebaseapp.com',
  projectId:'aequitas-ae21e',
  messagingSenderId:'348440274643',
  appId:'1:348440274643:web:3f0f65f7130357f9949626'
});
export const auth=getAuth(app), db=getFirestore(app), functions=getFunctions(app,'us-central1');
if(useEmulators){
  connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  connectFirestoreEmulator(db,'127.0.0.1',8080);
  connectFunctionsEmulator(functions,'127.0.0.1',5001);
}
export async function call<T=Record<string,unknown>>(name:string,data:object={}):Promise<T>{
  return (await httpsCallable<object,T>(functions,name,{timeout:130000})(data)).data;
}
export function errorMessage(error:unknown){
  if(error instanceof Error)return error.message;
  return 'The operation could not be completed. Please try again.';
}
