import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
 base:'/Aequitas/',
 plugins:[react()],
 build:{rollupOptions:{output:{manualChunks(id){
  if(id.includes('/node_modules/firebase/')||id.includes('/node_modules/@firebase/')){
   if(id.includes('/firestore/'))return 'firebase-firestore';
   if(id.includes('/auth/'))return 'firebase-auth';
   return 'firebase-core';
  }
  if(id.includes('/node_modules/react/')||id.includes('/node_modules/react-dom/')||id.includes('/node_modules/scheduler/'))return 'react';
 }}}}
});
