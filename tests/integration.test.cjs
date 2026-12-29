const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const html = readFileSync(join(__dirname,'../index.html'),'utf8');
function section(start,end) {
  const i = html.indexOf(start);
  const j = html.indexOf(end,i+1);
  assert.ok(i >= 0 && j > i, start);
  return html.slice(i,j);
}

test('Los scripts de la aplicación compilan sin conflictos pendientes', () => {
  const scripts = [...html.matchAll(/<script(?: id="leax-difusion-init")?>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,3);
  for (const [,src] of scripts) new vm.Script(src);
  assert.doesNotMatch(html,/^(<<<<<<<|>>>>>>>|=======$)/m);
  assert.doesNotMatch(html,/CREATE POLICY.*USING \(true\)/i);
});

test('Vercel conserva las cabeceras y las rutas de acceso de la aplicación', () => {
  const config = require('../vercel.json');
  assert.equal(config.routes,undefined);
  assert.equal(config.git.deploymentEnabled['integration/main-develop-20261211'],false);
  assert.equal(config.outputDirectory,'dist');
  assert.deepEqual(config.rewrites,[
    {source:'/connect',destination:'/connect/index.html'},
    {source:'/connect/',destination:'/connect/index.html'},
    {source:'/(.*)',destination:'/index.html'}]);
  const route = config.headers.find(r=>r.source==='/(.*)');
  assert.equal(config.buildCommand,'node scripts/build.cjs');
  assert.equal(route.headers.find(h=>h.key==='Referrer-Policy').value,'no-referrer');
  const policy = route.headers.find(h=>h.key==='Content-Security-Policy').value;
  assert.ok(policy.includes("object-src 'none'"));
  assert.ok(policy.includes("frame-ancestors 'self'"));
  assert.ok(policy.includes("frame-src https://cxjltgrlalezoxkbyvdt.supabase.co;"));
  assert.ok(route.headers.find(h=>h.key==='Cache-Control').value.includes('must-revalidate'));
});

test('Fechas civiles de RD, medianoche, año bisiesto, fin de semana y calendario manual', () => {
  const ctx = vm.createContext({});
  vm.runInContext(section('function _leaxHoyRD(', 'function _leaxPlazoBadge(') +
    section('function tiempoAudiencia(', 'let relojAudiencias'),ctx);
  assert.equal(ctx._leaxHoyRD(new Date('2026-12-15T03:59Z')),'2026-12-14');
  assert.equal(ctx._leaxHoyRD(new Date('2026-12-15T04:00Z')),'2026-12-15');
  assert.equal(ctx._leaxProponerFecha('2028-02-28',1,'calendario'),'2028-02-29');
  assert.equal(ctx._leaxProponerFecha('2026-12-11',1,'habiles'),'2026-12-14');
  assert.equal(ctx._leaxProponerFecha('2026-02-29',1,'calendario'),'');
  assert.equal(ctx._leaxProponerFecha('2026-12-11',1,'fecha_fija'),'');
  const now = Date.parse('2026-12-15T13:00Z');
  assert.equal(ctx.tiempoAudiencia('2026-12-15','08:30',now),'Hace 30 min');
  assert.equal(ctx.tiempoAudiencia('2026-12-15','10:15',now),'Faltan 1 h 15 min');
  assert.equal(ctx.tiempoAudiencia('2026-12-15','--:--',now),'Hora pendiente');
});

const code = [
  section('function _leaxContexto()', 'function _limpiarVistaPrivada()'),
  section('async function _supaGetConsultas()', 'function isConnectPrivateMode()'),
  section('let _inboxCache =', 'async function saveToInbox('),
  section('const _inboxPendientes =','function buildTimeline('),
  section('const _leaxConversionEnCurso =','/* LEAX | SJT · Plazos procesales'),
  section('function _notificacionPropia(', '/* ═'),
  section('async function saveAud()', 'function tiempoAudiencia(')
].join('\n');
function entorno() {
  const writes=[], avisos=[], timers=[], clientes=[], casos=[], alerts=[], auds={};
  const campos = new Map(), listeners = new Map(), intervals = new Map(), states = [];
  const events = {
    addEventListener(type,fn){assert.ok(!listeners.has(type)); listeners.set(type,fn);},
    removeEventListener(type,fn){if(listeners.get(type)===fn) listeners.delete(type);}
  };
  const normal = (id)=> {
    if(!campos.has(id)) campos.set(id,{value:'',classList:{contains:()=>false},remove(){campos.delete(id);}});
    return campos.get(id);
  };
  const ctx=vm.createContext({
    SESSION:{id:'persona'}, contextoVersion:0, oficina:'A', eliminar:false,
    _gestionSyncVersion:0, _audRevision:0, audDate:'2026-12-15',
    can:permiso=>permiso==='write'||ctx.eliminar, getEmpresaUuid:()=>ctx.oficina,
    document:{...events,getElementById:normal,querySelector:normal},
    window:events,navigator:{onLine:true},safeInterval(fn,ms){intervals.set(fn,ms);return fn;},
    safeClearInterval(fn){intervals.delete(fn);},
    renderInbox(){},renderInboxPage(){},updateInboxBadge(){},_rowToConsulta:r=>r,
    toast:(msg,tipo)=>avisos.push({msg,tipo}),_rowToGestionCliente:r=>r,_rowToGestionCaso:r=>r,
    getGestionClientes:()=>clientes,getGestionCasos:()=>casos,
    saveGestionClientes:rows=>clientes.splice(0,clientes.length,...rows),
    saveGestionCasos:rows=>casos.splice(0,casos.length,...rows),renderGestionClientes(){},renderGestionCasos(){},
    goPage(){},setTimeout:fn=>timers.push(fn), openCasoWorkspace:id=>avisos.push({abierto:id}),
    getAuds:()=>auds, addClienteHist(){}, closeModal(){}, buildCal(){},
    _leaxNotifications:[], _leaxNotifWatch:null, renderInternalNotifications(){},
    _supa:{
      channel(){return {on(type,opts,fn){alerts.push(fn);return this;},subscribe(fn){states.push(fn);}};},
      removeChannel(){},
      from(table) {
        const q={table,filters:{},select(){return this;},update(row){this.row=row;return this;},
          delete(){this.borrar=true;return this;},eq(k,v){this.filters[k]=v;return this;},
          single(){writes.push(this);return ctx.result;},order(){return this;},limit(){return this;},
          then(resolve){resolve(ctx.read);}};
        return q;
      }
    },
    result:{data:{id:'x',empresa_id:'A'}},read:{data:[]}
  });
  vm.runInContext(code,ctx);
  ctx.saveInboxCache([{id:'x',estadoInterno:'consulta_recibida',empresaId:'A'}]);
  return {ctx,avisos,writes,casos,clientes,timers,alerts,auds,normal,listeners,intervals,states};
}

test('Solo confirma cambios y borrados de la consulta al responder la oficina correcta', async () => {
  const {ctx,writes,avisos}=entorno();
  for (const fallo of [{error:{}},{data:null},{data:{id:'x',empresa_id:'B'}}]) {
    ctx.result=fallo;
    assert.equal(await ctx.cambiarEstadoInbox('x','contratado'),false);
    assert.equal(ctx.getInboxConsultas()[0].estado,'consulta_recibida');
    assert.equal(avisos.at(-1).tipo,'err');
  }
  ctx.result={data:{id:'x',empresa_id:'A'}};
  assert.equal(await ctx.cambiarEstadoInbox('x','contratado'),true);
  assert.equal(ctx.getInboxConsultas()[0].estado,'contratado');
  assert.equal(await ctx._mutarConsulta('x',null),false);
  ctx.eliminar=true;
  assert.equal(await ctx._mutarConsulta('x',null),true);
  assert.equal(ctx.getInboxConsultas().length,0);
  assert.equal(writes.length,5);
  for(const w of writes) assert.deepEqual(w.filters,{id:'x',empresa_id:'A'});
});

test('La bandeja conserva los datos ante fallos y los retira al confirmar una lista vacía', async () => {
  const {ctx}=entorno();
  ctx.read = {error:{message:'desconectado'}};
  await ctx._leaxRefrescarInboxEmpresa();
  assert.equal(ctx.getInboxConsultas().length,1);
  ctx.read = {data:[]};
  await ctx._leaxRefrescarInboxEmpresa();
  assert.equal(ctx.getInboxConsultas().length,0);
});

test('La respuesta anterior a un cambio A → B → A no actualiza la bandeja', async () => {
  const {ctx,avisos}=entorno();
  const wait=Promise.withResolvers();
  ctx.result=wait.promise;
  const pending=ctx.marcarConsultaLeida('x');
  ctx.contextoVersion+=2;
  wait.resolve({data:{id:'x',empresa_id:'A'}});
  assert.equal(await pending,false);
  assert.equal(ctx.getInboxConsultas()[0].leida,false);
  assert.equal(avisos.length,0);
});

test('Conversión de Connect descarta vínculos parciales, duplicados y respuestas tardías', async () => {
  const {ctx,avisos,clientes,casos,timers}=entorno();
  const cliente={id:'cliente',empresa_id:'A'}, caso={id:'caso',cliente_id:'cliente',empresa_id:'A'};
  for(const data of [{cliente},{cliente,caso:{...caso,empresa_id:'B'}},{cliente,caso:{...caso,cliente_id:'otro'}}]){
    ctx._supa.rpc=async()=>({data});
    await ctx.convertirConsultaEnCaso('x');
    assert.equal(avisos.at(-1).tipo,'err');
    assert.equal(clientes.length+casos.length,0);
  }
  let count=0;
  const wait=Promise.withResolvers();
  ctx._supa.rpc=()=>{count++;return wait.promise;};
  const first=ctx.convertirConsultaEnCaso('x');
  await ctx.convertirConsultaEnCaso('x');
  assert.equal(count,1);
  ctx.contextoVersion++;
  wait.resolve({data:{cliente,caso}});
  await first;
  assert.equal(clientes.length,0);
  await ctx.convertirConsultaEnCaso('x');
  await ctx.convertirConsultaEnCaso('x');
  assert.equal(clientes.length,1);
  assert.equal(casos.length,1);
  assert.equal(ctx.getInboxConsultas()[0].casoId,'caso');
  ctx.oficina='B';
  timers.forEach(fn=>fn());
  assert.equal(avisos.some(x=>x.abierto),false);
});

test('La conversión sin contratación actualiza la bandeja sin repetir la operación ni perder el borrador', async () => {
  const {ctx,avisos,clientes,casos,timers,normal,writes}=entorno();
  ctx.saveInboxCache([{id:'x',estadoInterno:'contratado',empresaId:'A'}]);
  ctx.read={data:[{id:'x',estado:'en_analisis',empresa_id:'A'}]};
  normal('conv-input').value='Respuesta pendiente';
  const operaciones=[];
  ctx._supa.rpc=async nombre=>{
    operaciones.push(nombre);
    return {error:{code:'PCT01'}};
  };
  await ctx.convertirConsultaEnCaso('x');
  assert.deepEqual(operaciones,['leax_convertir_consulta_atomica']);
  assert.equal(ctx.getInboxConsultas()[0].estadoInterno,'en_analisis');
  assert.equal(normal('conv-input').value,'Respuesta pendiente');
  assert.equal(clientes.length+casos.length+timers.length+writes.length,0);
  assert.equal(avisos.length,1);
  assert.equal(avisos[0].tipo,'err');
  assert.match(avisos[0].msg,/confirma la contratación/i);
});

test('Una contratación pendiente de otra sesión no refresca ni muestra avisos en la sesión nueva', async () => {
  const {ctx,avisos}=entorno();
  const respuesta=Promise.withResolvers();
  ctx._supa.rpc=()=>respuesta.promise;
  let lecturas=0;
  ctx._leaxRefrescarInboxEmpresa=async()=>{lecturas++;ctx.contextoVersion++;};
  const pendiente=ctx.convertirConsultaEnCaso('x');
  ctx.contextoVersion++;
  respuesta.resolve({error:{code:'PCT01'}});
  await pendiente;
  assert.equal(lecturas,0);
  await ctx.convertirConsultaEnCaso('x');
  assert.equal(lecturas,1);
  assert.equal(avisos.length,0);
});

test('Notificaciones filtra otra oficina, destinatario, evento repetido y canal anterior', async () => {
  const {ctx,alerts,avisos}=entorno();
  ctx.initInternalNotifications();
  const evento={id:'n',empresa_id:'A',usuario_id:null,titulo:'Prueba'};
  for (const n of [{...evento,empresa_id:'B'},{...evento,usuario_id:'otro'},evento,evento]) alerts[0]({new:n});
  ctx.contextoVersion++;
  alerts[0]({new:{...evento,id:'n2'}});
  assert.equal(ctx._leaxNotifications.length,1);
  assert.equal(avisos.length,1);
});

test('Connect recupera avisos sin Realtime al volver a la pestaña y no repite el histórico',async()=>{
  const {ctx,avisos,listeners,intervals}=entorno();
  ctx.SESSION.authUserId='auth';
  ctx._supa.channel=()=>{throw Error('Sin WebSocket');};
  const aviso={id:'n',tipo:'nueva_consulta',empresa_id:'A',usuario_id:'auth',titulo:'privado',mensaje:'confidencial',leida:false,created_at:'2024-01-01T00:00:00Z'};
  ctx.read={data:[aviso]};
  let inbox=0,queries=0;
  ctx._leaxRefrescarInboxEmpresa=async()=>{inbox++};
  const from=ctx._supa.from;
  ctx._supa.from=t=>{queries++;return from(t);};
  await ctx.initInternalNotifications();
  assert.equal(ctx._leaxNotifications.length,1);
  assert.equal(avisos.length,0);
  const [[tick,ms]]=intervals;
  assert.equal(ms,60000);
  ctx.document.hidden=true;
  await tick();
  ctx.document.hidden=false;
  ctx.navigator.onLine=false;
  await listeners.get('visibilitychange')();
  assert.equal(queries,1);
  ctx.navigator.onLine=true;
  ctx.read={data:[{...aviso,id:'otro',usuario_id:ctx.SESSION.id},{...aviso,id:'ajena',empresa_id:'B'},
    {...aviso,id:'mensaje',tipo:'mensaje_cliente'},aviso]};
  await listeners.get('online')();
  assert.equal(avisos.length,1);
  assert.match(avisos[0].msg,/mensaje en Connect/i);
  assert.doesNotMatch(avisos[0].msg,/privado|confidencial/);
  assert.equal(ctx._leaxNotifications.length,2);
  await listeners.get('focus')();
  assert.equal(avisos.length,1);
  ctx.read.data.push({...aviso,id:'nueva'});
  await tick();
  assert.equal(avisos.length,2);
  assert.match(avisos[1].msg,/consulta en Connect/i);
  assert.equal(inbox,2);
});

test('Los avisos de correo modificados se actualizan sin perder lecturas ni duplicarse al reconectar',async()=>{
  const {ctx,avisos,alerts,states,listeners}=entorno();
  let inbox=0;
  ctx._leaxRefrescarInboxEmpresa=async()=>{inbox++;};
  await ctx.initInternalNotifications();
  const n={id:'una',tipo:'nueva_consulta',empresa_id:'A',usuario_id:null,leida:false,mensaje:'Ver bandeja'};
  const pending=Promise.withResolvers();
  ctx.read=pending.promise;
  const carga=ctx.loadInternalNotifications();
  alerts[0]({new:n});
  assert.equal(inbox,1);
  pending.resolve({data:[]});
  await carga;
  assert.equal(ctx._leaxNotifications.length,1);
  ctx.read={data:[{...n,mensaje:'Correo no confirmado'}]};
  await listeners.get('visibilitychange')();
  assert.equal(ctx._leaxNotifications[0].mensaje,'Correo no confirmado');
  ctx._leaxNotifications[0].leida=true;
  ctx.read.data.push({...n,id:'nueva'});
  states[0]('SUBSCRIBED');
  await new Promise(resolve=>setImmediate(resolve));
  alerts[0]({new:ctx.read.data[1]});
  assert.equal(ctx._leaxNotifications.find(x=>x.id==='una').leida,true);
  assert.equal(avisos.length,2);
  assert.equal(inbox,2);
});

test('Connect conserva la campana durante una interrupción y recupera los avisos al volver la red',async()=>{
  const {ctx,avisos,listeners,intervals}=entorno();
  const n={id:'anterior',empresa_id:'A',usuario_id:null,tipo:'nueva_consulta'};
  ctx.read={data:[n]};
  ctx._leaxRefrescarInboxEmpresa=async()=>{};
  await ctx.initInternalNotifications(false);
  const [[tick]]=intervals;
  ctx.read={error:{}};
  await tick();
  await tick();
  assert.equal(avisos.length,1);
  assert.equal(avisos[0].tipo,'err');
  assert.equal(ctx._leaxNotifications[0].id,'anterior');
  ctx.read={data:[n,{...n,id:'nueva'}]};
  await listeners.get('online')();
  assert.equal(ctx._leaxNotifications.length,2);
  assert.equal(avisos.length,2);
  assert.match(avisos[1].msg,/consulta en Connect/i);
});

test('El sondeo no se solapa y se anula al cerrar la sesión o cambiar de oficina',async()=>{
  const {ctx,avisos,intervals,listeners,alerts}=entorno();
  const pending=Promise.withResolvers();
  ctx.read=pending.promise;
  let lecturas=0;
  const from=ctx._supa.from;
  ctx._supa.from=t=>{lecturas++;return from(t);};
  const carga=ctx.initInternalNotifications();
  const [[tick]]=intervals;
  await tick();
  assert.equal(lecturas,1);
  ctx.stopInternalNotifications();
  assert.equal(intervals.size,0);
  assert.equal(listeners.size,0);
  ctx.oficina='B';
  ctx.read={data:[]};
  await ctx.initInternalNotifications(false);
  const evento={id:'x',empresa_id:'A',usuario_id:null,tipo:'mensaje_cliente'};
  pending.resolve({data:[evento]});
  await carga;
  alerts[0]({new:evento});
  await tick();
  assert.equal(lecturas,2);
  assert.equal(ctx._leaxNotifications.length,0);
  assert.equal(avisos.length,0);
});

test('Audiencia conserva borrador si falla, espera confirmación y evita el doble clic', async () => {
  const {ctx,avisos,auds,normal}=entorno();
  normal('aud-cliente').value='Prueba';
  ctx._supaInsertAudiencia=async()=>null;
  await ctx.saveAud();
  assert.equal(normal('aud-cliente').value,'Prueba');
  assert.equal(avisos.at(-1).tipo,'err');
  assert.deepEqual(auds,{});
  const wait=Promise.withResolvers();
  let count=0;
  ctx._supaInsertAudiencia=()=>{count++;return wait.promise;};
  const primero=ctx.saveAud();
  await ctx.saveAud();
  assert.equal(count,1);
  wait.resolve('aud-1');
  await primero;
  assert.equal(auds[ctx.audDate].length,1);
  assert.equal(avisos.at(-1).tipo,'ok');
});
