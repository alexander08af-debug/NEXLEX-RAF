// Run: node --test tests/logout-isolation.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const source=html.slice(html.indexOf('async function doLogout() {'),html.indexOf('async function initSupabaseAuth()'));
for(const failure of ['none','returned','thrown']) test('logout clears office memory; remote failure='+failure,async()=>{
 const nodes=new Map(); let calls=0;
 const c={SESSION:{id:'fake'},window:{_saViewEmpresa:'fake',_saViewEmpresaUuid:'fake'},_supa:{auth:{signOut:async()=>{calls++;if(failure==='thrown')throw new Error('offline');return {error:failure==='returned'?new Error('offline'):null}}}},document:{getElementById(id){if(!nodes.has(id))nodes.set(id,{style:{},classList:{add(){},remove(){}},remove(){}});return nodes.get(id)}},stopInternalNotifications(){},clearAllIntervals(){},console:{warn(){}},_gestionClientesCache:[1],_gestionCasosCache:[1],_gestionCacheEmpresaUuid:'fake',_inboxCache:[1],_inboxCacheEmpresaUuid:'fake',_leaxPlazosData:[1],_leaxPlazosEmpresa:'fake'};
 c.document.getElementById('login-err').textContent='previous error';
 vm.createContext(c); await vm.runInContext(source+'\ndoLogout()',c);
 assert.equal(calls,1);assert.equal(c.SESSION,null);
 for(const k of ['_gestionClientesCache','_gestionCasosCache','_inboxCache','_leaxPlazosData'])assert.equal(c[k].length,0);
 for(const k of ['_gestionCacheEmpresaUuid','_inboxCacheEmpresaUuid','_leaxPlazosEmpresa'])assert.equal(c[k],null);
 assert.equal(c.window._saViewEmpresaUuid,null);
 assert.equal(c.window._saViewEmpresa,null);
 assert.equal(nodes.get('l-email').value,'');
 assert.equal(nodes.get('l-pass').value,'');
 assert.equal(Boolean(nodes.get('login-err').textContent),failure!=='none');
});
