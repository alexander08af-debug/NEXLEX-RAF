const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
function section(a, b) {
  const start = html.indexOf(a);
  const end = html.indexOf(b, start + 1);
  assert.ok(start >= 0 && end > start, a);
  return html.slice(start, end);
}

function page(invoke) {
  const elements = new Map(), history = new Map(), handlers = {}, messages = [];
  function get(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        value:'', style:{}, textContent:'', focus(){}, setAttribute(){},
        classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k)}
      });
    }
    return elements.get(id);
  }
  const storage = {getItem:key=>history.get(key), setItem:(key,value)=>history.set(key,value)};
  const ctx = vm.createContext({
    window:{addEventListener:(k,f)=>handlers[k]=f, localStorage:storage}, _storage:storage,
    document:{getElementById:get,querySelectorAll:()=>[]},
    crypto, SESSION:null, getEmpresaUuid:()=>null, escapeHtml:String,
    _supa:{functions:{invoke}}, _connectFile:null, _connectContacts:new Set(['tel']),
    _connectCaseType:'Civil', _connectAnonMode:false, toast:(...args)=>messages.push(args),
    confirm:()=>false,
  });
  vm.runInContext([
    section('function _consultaToRow(', '/* Convierte fila'),
    section('async function _supaInsertConsulta(', '/* ── Documentos privados'),
    section('const CONNECT_STORAGE_KEY', 'function isConnectPrivateMode'),
    section('function renderConnectFeed()', 'async function refreshPublicHistory()'),
    section('let _connectAttempt =', '/* ── Init Connect:'),
  ].join('\n'), ctx);
  get('cn-desc').value = 'Relato legal completamente ficticio.';
  get('cn-tel').value = '809-555-0101';
  get('cn-nombre').value = 'Identidad Ficticia';
  get('cn-email').value = 'inactivo@example.invalid';
  return {ctx, get, history, handlers, messages};
}

const receipt = body => ({data:{id:body.id,ok:true,tracking_token:'simulado'}});
test('Connect · doble clic, pérdida de respuesta y reintento con la misma referencia', async () => {
  const calls = [];
  const {ctx,get,history,handlers} = page(async (route,{body}) => {
    calls.push(body);
    if (calls.length===1) throw Error('Pérdida simulada');
    return receipt(body);
  });
  let warnings = 0;
  const leave=()=>handlers.beforeunload({preventDefault(){warnings++;}});
  leave();
  await Promise.all([ctx.submitConsulta(), ctx.submitConsulta()]);
  assert.equal(calls.length,1);
  assert.equal(get('btn-connect-submit').disabled,false);
  assert.match(get('cn-desc').value,/ficticio/);
  assert.equal(history.size,0);
  assert.ok(get('cn-error').textContent.includes(calls[0].id));
  await ctx.submitConsulta();
  await ctx.submitConsulta();
  assert.equal(calls.length,2);
  assert.equal(calls[0].request_nonce,calls[1].request_nonce);
  assert.match(calls[1].request_nonce,/^[a-f0-9]{64}$/);
  assert.equal(calls[0].id,calls[1].id);
  assert.match(calls[1].id,/^LX-[A-Z0-9]{12}$/);
  assert.equal(calls[1].email,'');
  assert.equal(get('suc-ref').textContent,calls[1].id);
  const [saved] = history.values();
  assert.doesNotMatch(saved,/Ficticia|ficticio|809-555|inactivo|request_nonce/);
  assert.equal(JSON.parse(saved)[0]._trackingToken,'simulado');
  leave();
  assert.equal(warnings,1);
});

test('Connect · no asume seguimiento ni sube adjuntos ante duplicado sin token', async () => {
  const {ctx,get,history} = page(async (route,{body})=>({data:{ok:true,id:body.id,duplicate:true}}));
  ctx._connectFile={name:'archivo.pdf',type:'application/pdf',size:123};
  await ctx.submitConsulta();
  assert.equal(history.size,0);
  assert.equal(get('connect-success').classList.contains('visible'),false);
  assert.ok(get('cn-error').textContent);
  assert.ok(ctx._connectFile);
});

test('Connect · después de un fallo de finalización se conserva el seguimiento y se advierte del adjunto', async () => {
  const calls = [];
  const {ctx,get,history,messages} = page(async (route,{body}) => {
    calls.push(route);
    if (route==='leax-connect-finalize') return {error:Error('simulado')};
    const ok = receipt(body);
    ok.data.upload={path:'ruta',token:'firma ficticia',finalize_token:'temporal'};
    return ok;
  });
  ctx._supa.storage={from:()=>({uploadToSignedUrl:async()=>({error:null})})};
  ctx._connectFile={name:'archivo.pdf',type:'application/pdf',size:123};
  await ctx.submitConsulta();
  assert.deepEqual(calls,['leax-connect-submit','leax-connect-finalize']);
  assert.equal(history.size,1);
  assert.equal(messages.at(-1)[1],'err');
  assert.match(get('suc-notice').textContent,/adjunto/);
  assert.equal(get('connect-success').classList.contains('visible'),true);
});

test('Connect · valida el correo activo y el MIME antes del envío',async()=>{
  let requests=0;
  const {ctx,get}=page(()=>requests++);
  ctx._connectContacts.add('email');
  get('cn-email').value='invalido';
  await ctx.submitConsulta();
  assert.equal(requests,0);
  assert.equal(ctx.validateConnectFile({name:'archivo.pdf',size:100,type:''}),false);
  assert.equal(ctx.validateConnectFile({name:'archivo.pdf',size:100,type:'image/png'}),false);
  assert.equal(ctx.validateConnectFile({name:'archivo.pdf',size:100,type:'application/pdf'}),true);
});

test('Connect · actualización tardía conserva nuevas solicitudes y respeta retiros', async () => {
  let respond;
  const {ctx,history} = page(()=>new Promise(resolve=>{respond=resolve;}));
  vm.runInContext(section('async function refreshPublicHistory()', 'function ensurePublicTrackingModal()'),ctx);
  const key=vm.runInContext('CONNECT_STORAGE_KEY',ctx);
  history.set(key,JSON.stringify([{id:'LX-PREVIO',_trackingToken:'simulado'}]));
  const pending=ctx.refreshPublicHistory();
  history.set(key,JSON.stringify([{id:'LX-RECIENTE',_trackingToken:'otro'}]));
  respond({data:{consulta:{estado:'cerrado'}}});
  await pending;
  const rows=JSON.parse(history.get(key));
  assert.equal(rows.length,1);
  assert.equal(rows[0].id,'LX-RECIENTE');
  assert.equal(rows[0]._trackingToken,'otro');
});

test('Connect · doble clic y cambio de conversación con una respuesta pendiente', async ()=>{
  let respond, calls=0;
  const {ctx,get,messages}=page(()=>new Promise(resolve=>{respond=resolve;calls++;}));
  vm.runInContext(section('let _publicTrackingCurrent =', 'function renderConnectList()'),ctx);
  vm.runInContext('_publicTrackingCurrent={id:"LX-PRIMERA",token:"simulado"}',ctx);
  get('pt-input').value='Mensaje para el primer equipo';
  const pending=ctx.sendPublicMessage();
  await ctx.sendPublicMessage();
  assert.equal(calls,1);
  vm.runInContext('_publicTrackingCurrent={id:"LX-SEGUNDA",token:"otro"}',ctx);
  get('pt-input').value='Nuevo borrador';
  respond({data:{ok:true}});
  await pending;
  assert.equal(get('pt-input').value,'Nuevo borrador');
  assert.equal(get('pt-send').disabled,false);
  assert.equal(messages.length,0);
});
