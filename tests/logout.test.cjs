// Run: node --test tests/logout.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const match=html.match(/async function doLogout\(forced = false\) \{[\s\S]*?(?=async function initSupabaseAuth\()/);
assert.ok(match,'logout function exists');
for(const mode of ['success','returned-error','rejection','no-client']){
 test('logout: '+mode,async()=>{
  const nodes=new Map();
  const get=id=>{if(!nodes.has(id)){const classes=new Set(['visible']);nodes.set(id,{value:'fake',replaceChildren(){this.textContent='';},style:{},textContent:'',classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)}});}return nodes.get(id);};
  let stopped=0,cleared=0,destroyed=0,calls=0;
  const ctx={
    contextoVersion:0, _tareaSinGuardar:()=>false, closeModal(){}, resetConnectForm(){}, _notificationDefaults:{},editorModificado:false,
    savedDocs:{},borradoresPorOficina:new Map(),_leaxPlazosAvisos:new Set(['fake']),
    _profesionalesInbox:[{nombre:'privado'}], _inboxCache:[{id:'secret'}], _gestionCasosCache:[{id:'secret'}],
    _adminDirectory:{loaded:true,profiles:['secret']}, DB_NOTAS:{secret:1},
    SESSION:{empresaUuid:'fictional-office-A'},window:{_saViewEmpresa:'fake',_saViewEmpresaUuid:'fictional-office-A',sChart:{destroy(){destroyed++;}}},document:{getElementById:get,querySelectorAll:()=>[],querySelector:get},stopInternalNotifications(){stopped++;},clearAllIntervals(){cleared++;},console:{warn(){}},_supa:mode==='no-client'?null:{auth:{async signOut(){calls++;if(mode==='rejection')throw Error('fake');return {error:mode==='returned-error'?Error('fake'):null};}}}};
  vm.createContext(ctx);
  const inicio = html.indexOf('function _limpiarVistaPrivada()');
  vm.runInContext(html.slice(inicio,html.indexOf('\n}', inicio)+2),ctx);
  const datos=['editor-area','inbox-page-referencias','inbox-page-materia','cn-insights'];
  for (const id of datos) get(id).textContent='privado';
  await vm.runInContext(match[0]+'\ndoLogout()',ctx);
  assert.equal(ctx.SESSION,null);
  assert.equal(ctx.contextoVersion,1);
  assert.equal(ctx._adminDirectory.loaded,false);
  assert.equal(ctx._adminDirectory.profiles.length,0);
  assert.equal(ctx._leaxPlazosAvisos.size,0);
  assert.equal(ctx._inboxCache.length,0);
  assert.equal(ctx._gestionCasosCache.length,0);
  assert.equal(Object.keys(ctx.DB_NOTAS).length,0);
  assert.equal(ctx._profesionalesInbox,null);
  for (const id of datos) assert.equal(get(id).textContent,'');
  assert.equal(ctx.window._saViewEmpresa,null);
  assert.equal(ctx.window._saViewEmpresaUuid,null);
  assert.equal(stopped,1);assert.equal(cleared,1);assert.equal(destroyed,1);
  assert.equal(ctx.window.sChart,null);
  assert.equal(get('main-app').classList.contains('visible'),false);
  assert.equal(get('auth-screen').style.display,'flex');
  assert.equal(get('l-email').value,'');assert.equal(get('l-pass').value,'');
  assert.equal(calls,mode==='no-client'?0:1);
  assert.equal(get('login-err').classList.contains('show'),['returned-error','rejection'].includes(mode));
 });
}
