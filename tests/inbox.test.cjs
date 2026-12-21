// node tests/inbox.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function seccion(inicio,fin) {
  const i = html.indexOf(inicio), j = html.indexOf(fin,i);
  assert.ok(i>=0 && j>i, inicio);
  return html.slice(i,j);
}
const code = [
  seccion('function _leaxContexto()', 'function _limpiarVistaPrivada()'),
  seccion('function _rowToConsulta(', '/* Insertar consulta'),
  seccion('async function _supaGetConsultas()', 'function applyConnectVisibility()'),
  seccion('function formatCRMDate(', 'function getLawyerOptionsHtml('),
  seccion('function renderEstadoOptions(', 'function initConnect()'),
  seccion('let _inboxCache =', 'async function saveToInbox('),
  seccion('const _inboxPendientes =','function buildTimeline('),
  seccion('function _porAtender(', 'async function guardarEstadoConv(')
].join('\n');
function bandeja() {
  const campos = new Map();
  function element(id) {
    if (!campos.has(id)) campos.set(id, {
      dataset:{}, value:'', innerHTML:'', textContent:'', attrs:{},
      setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k];},
      querySelector(){return element(id+'-count');},querySelectorAll(){return [];},
      classList:{contains(){return false;}}
    });
    return campos.get(id);
  }
  const filas = {consultas:[
    {id:'LX-A',empresa_id:'A',estado:'consulta_recibida',nombre:'Ana ficticia'},
    {id:'LX-B',empresa_id:'A',estado:'en_analisis'},
    {id:'LX-C',empresa_id:'A',estado:'respuesta_emitida'},
    {id:'LX-D',empresa_id:'B',estado:'consulta_recibida',nombre:'Otra oficina'}
  ],consulta_mensajes:[
    {consulta_id:'LX-A',empresa_id:'B',autor_tipo:'abogado'},
    {consulta_id:'LX-B',empresa_id:'A',autor_tipo:'abogado'},
    {consulta_id:'LX-C',empresa_id:'A',autor_tipo:'cliente'},
    {consulta_id:'LX-C',empresa_id:'A',autor_tipo:'abogado'}
  ]};
  const avisos=[],lecturas=[];
  const ctx=vm.createContext({
    SESSION:{id:'P'},contextoVersion:0,oficina:'A',
    document:{getElementById:element,querySelector:element},
    getEmpresaUuid:()=>ctx.oficina,can:p=>p==='write',updateInboxBadge(){},
    toast:(mensaje,tipo)=>avisos.push({mensaje,tipo}),getLawyerOptionsHtml:()=>'',
    _supa:{from(tabla){
      return {
        select(campos){this.campos=campos;return this;},
        eq(k,v){this[k]=v;return this;},order(){return this;},limit(){return this;},
        then(resolve){lecturas.push(this);resolve(filas[tabla]);}
      };
    }}
  });
  for (const tabla of Object.keys(filas)) filas[tabla]={data:filas[tabla]};
  vm.runInContext(code,ctx);
  return {ctx,element,filas,avisos,lecturas};
}

test('Ambas vistas usan el último autor, filtran localmente y no descargan cuerpos de mensajes',async()=>{
  const {ctx,element,lecturas}=bandeja();
  await ctx._leaxRefrescarInboxEmpresa();
  for(const prefijo of ['inbox','inbox-page']) {
    ctx.filtrarPorAtender(element(prefijo+'-pending'));
    const contenido=element(prefijo+'-list').innerHTML;
    assert.match(contenido,/LX-A/);
    assert.match(contenido,/LX-C/);
    assert.doesNotMatch(contenido,/LX-B|Otra oficina/);
    assert.match(contenido,/abrirConversacion/);
    assert.doesNotMatch(contenido,/eliminarDeInbox/);
  }
  assert.equal(lecturas.length,2);
  assert.ok(lecturas.every(q=>q.empresa_id==='A'));
  assert.doesNotMatch(lecturas[1].campos,/mensaje/);
});

test('Contactos, referencias y fechas no inyectan HTML ni parámetros de correo',()=>{
  const {ctx}=bandeja();
  const tarjeta=ctx._tarjetaInbox({id:"X');malicioso('",nombre:'<script>',tipo:'constructor',
    fechaRecepcion:'<img src=x>',contactos:{wa:{},tel:'<b>',email:'usuario@example.test?bcc=tercero'}});
  assert.doesNotMatch(tarjeta,/<script|<img|<b>|href=|onclick=|Invalid Date/i);
  const contactos=ctx._contactosInbox({tel:'809-555-0101',wa:'+1 829 555 0123',email:'cliente@example.test'});
  assert.match(contactos,/tel:\+18095550101/);
  assert.match(contactos,/wa.me\/18295550123/);
  assert.match(contactos,/mailto:cliente@example.test/);
});

test('Actualizar distingue errores, carga y vacío real sin mezclar respuestas de oficinas',async()=>{
  const {ctx,element,filas}=bandeja();
  const estado=element('inbox-page-status'),lista=element('inbox-page-list');
  await ctx._leaxRefrescarInboxEmpresa();
  filas.consultas={error:{}};
  await ctx._leaxRefrescarInboxEmpresa();
  assert.match(estado.textContent,/No se pudo actualizar/);
  assert.match(lista.innerHTML,/Ana ficticia/);
  const espera=Promise.withResolvers();
  filas.consultas=espera.promise;
  const previa=ctx._leaxRefrescarInboxEmpresa();
  assert.match(estado.textContent,/Actualizando/);
  await Promise.resolve();
  ctx.oficina='B';
  ctx.contextoVersion++;
  filas.consultas={data:[]};
  await ctx._leaxRefrescarInboxEmpresa();
  espera.resolve({data:[{id:'LX-A',empresa_id:'A'}]});
  await previa;
  assert.match(estado.textContent,/Aún no hay consultas/);
  assert.equal(lista.innerHTML,'');
  assert.equal(element('inbox-list').innerHTML,'');
});

test('La respuesta se confirma una vez y respeta el borrador que se sigue escribiendo',async()=>{
  const {ctx,element,avisos}=bandeja();
  await ctx._leaxRefrescarInboxEmpresa();
  vm.runInContext("_convConsultaId='LX-A'",ctx);
  element('conv-canal-sel').value='portal';
  const input=element('conv-input');
  input.value='Respuesta de prueba';
  let llamadas=0;
  const respuesta=Promise.withResolvers();
  ctx._supa.functions={invoke(){llamadas++;return respuesta.promise;}};
  const envio=ctx.enviarMensajeConv();
  await ctx.enviarMensajeConv();
  input.value='Nuevo borrador';
  respuesta.resolve({data:{ok:true}});
  await envio;
  assert.equal(llamadas,1);
  assert.equal(input.value,'Nuevo borrador');
  assert.equal(avisos.at(-1).tipo,'ok');
  ctx._supa.functions.invoke=async()=>({error:{}});
  await ctx.enviarMensajeConv();
  assert.equal(input.value,'Nuevo borrador');
  assert.equal(avisos.at(-1).tipo,'err');
});

const yo = '00000000-0000-4000-8000-000000000001';
const colega = '00000000-0000-4000-8000-000000000002';
const externo = '00000000-0000-4000-8000-000000000003';
const inactivo = '00000000-0000-4000-8000-000000000004';

function distribucion(rol='admin') {
  const entorno=bandeja();
  const {ctx,filas}=entorno;
  ctx.SESSION={rol,id:yo,authUserId:yo,empresaUuid:'A'};
  const equipo=[
    {user_id:yo,nombre:'Alba Prueba'},
    {user_id:colega,nombre:'Colega <prueba>'},
    {user_id:externo,nombre:'Externo',empresa_id:'B'},
    {user_id:inactivo,nombre:'Inactivo',activo:false}
  ];
  ctx._adminDirectory={loaded:true,profiles:[{nombre:'Referencia externa',empresa_id:'B',activo:true,rol:'abogado'}]};
  ctx._adminRoleKey=rol=>rol;
  const llamadas=[];
  ctx.confirm=()=>true;
  ctx._supa.rpc=async(nombre,args)=>{
    llamadas.push({nombre,...args});
    if (nombre==='leax_connect_profesionales') return {data:equipo};
    assert.equal(nombre,'leax_connect_asignar');
    return ctx.resultado;
  };
  const [a,b,c]=filas.consultas.data;
  a.tipo='Civil';
  b.tipo='Penal';
  b.profesional_asignado_id=yo;
  b.abogado_asignado='Alba Prueba';
  c.profesional_asignado_id=colega;
  c.abogado_asignado='Colega';
  c.tipo='Civil';
  filas.consultas.data.push({id:'LX-CERRADA',empresa_id:'A',tipo:'Penal',estado:'cerrado'});
  return {...entorno,llamadas};
}

test('Bandeja cruza materia y disposición y confirma antes de tomar la consulta',async()=>{
  const {ctx,element,llamadas}=distribucion();
  await ctx._leaxRefrescarInboxEmpresa();
  const lista=element('inbox-page-list');
  assert.equal(element('cn-campaign-open').hidden,false);
  assert.match(lista.innerHTML,/Colega &lt;prueba&gt;/);
  assert.doesNotMatch(lista.innerHTML,/Externo|Inactivo|Otra oficina/);
  element('inbox-page-disposicion').value='pendientes';
  ctx.renderInboxPage();
  assert.match(lista.innerHTML,/Tomar consulta/);
  assert.doesNotMatch(lista.innerHTML,/LX-CERRADA|LX-B|LX-C/);
  ctx.confirm=()=>false;
  assert.equal(await ctx.asignarmeCaso('LX-A'),false);
  assert.equal(llamadas.length,1);
  ctx.confirm=()=>true;
  ctx.resultado={data:{id:'LX-A',empresa_id:'A',estado:'asignado',leida:true,
    profesional_asignado_id:yo,abogado_asignado:'Alba Prueba',fecha_asignacion:'2026-12-01T01:00Z'}};
  assert.equal(await ctx.asignarmeCaso('LX-A'),true);
  assert.equal(lista.innerHTML,'');
  assert.deepEqual(llamadas[1],{nombre:'leax_connect_asignar',p_empresa_id:'A',p_consulta_id:'LX-A',
    p_profesional_id:yo,p_asignado_anterior:null});
  element('inbox-page-disposicion').value='mias';
  element('inbox-page-materia').value='Civil';
  ctx.renderInboxPage();
  assert.match(lista.innerHTML,/LX-A/);
  assert.doesNotMatch(lista.innerHTML,/LX-B|LX-C/);
  element('inbox-page-disposicion').value='asignadas';
  ctx.renderInboxPage();
  assert.match(lista.innerHTML,/LX-C/);
  assert.equal(llamadas.length,2);
});

test('Bandeja del abogado muestra solo filas con su UUID, sin directorio ni asignación',async()=>{
  const {ctx,element,lecturas,llamadas}=distribucion('abogado');
  await ctx._leaxRefrescarInboxEmpresa();
  assert.equal(lecturas[0].profesional_asignado_id,yo);
  assert.equal(element('cn-campaign-open').hidden,true);
  for(const id of ['inbox-list','inbox-page-list']) {
    const vista=element(id).innerHTML;
    assert.match(vista,/LX-B/);
    assert.doesNotMatch(vista,/LX-A|LX-C|LX-D|reassign-|Tomar consulta/);
  }
  assert.equal(await ctx.asignarCaso('LX-B',colega),false);
  assert.equal(llamadas.length,0);
});

test('Asignación rechaza terceros, inactivos, cierres y asignaciones por nombre',async()=>{
  const {ctx,element,llamadas}=distribucion('superadmin');
  await ctx._leaxRefrescarInboxEmpresa();
  assert.match(element('inbox-page-referencias').innerHTML,/Referencia externa/);
  assert.doesNotMatch(element('inbox-page-list').innerHTML,/Referencia externa/);
  for(const destino of [externo,inactivo,'Alba Prueba']) assert.equal(await ctx.asignarCaso('LX-A',destino),false);
  assert.equal(await ctx.asignarCaso('LX-CERRADA',yo),false);
  assert.equal(await ctx.cambiarEstadoInbox('LX-A','asignado'),false);
  assert.equal(await ctx.asignarmeCaso('LX-C'),false);
  ctx.oficina='B';
  await ctx._leaxRefrescarInboxEmpresa();
  assert.equal(element('inbox-page-list').innerHTML,'');
  assert.equal(element('inbox-page-referencias').innerHTML,'');
  assert.equal(element('cn-campaign-open').hidden,true);
  assert.equal(llamadas.length,1);
});

test('La reasignación exige respuesta de la oficina, profesional y estado correctos y bloquea el doble clic',async()=>{
  const {ctx,llamadas,avisos}=distribucion();
  await ctx._leaxRefrescarInboxEmpresa();
  const data={id:'LX-B',empresa_id:'A',profesional_asignado_id:colega,
    abogado_asignado:'Colega',estado:'en_analisis',leida:false};
  for(const cambio of [{empresa_id:'B'},{id:'LX-C'},{profesional_asignado_id:externo},{estado:'asignado'}]) {
    ctx.resultado={data:{...data,...cambio}};
    assert.equal(await ctx.asignarCaso('LX-B',colega),false);
    assert.equal(avisos.at(-1).tipo,'err');
    assert.equal(ctx.getInboxConsultas()[1].profesionalId,yo);
  }
  const espera=Promise.withResolvers();
  ctx.resultado=espera.promise;
  const primera=ctx.asignarCaso('LX-B',colega);
  assert.equal(await ctx.asignarCaso('LX-B',colega),false);
  assert.equal(llamadas.length,6);
  assert.equal(llamadas.at(-1).p_asignado_anterior,yo);
  espera.resolve({data});
  assert.equal(await primera,true);
  assert.equal(ctx.getInboxConsultas()[1].estado,'en_analisis');
  assert.equal(ctx.getInboxConsultas()[1].profesionalId,colega);
});

test('Conflicto de asignación refresca, aviso seguro y ninguna respuesta posterior al cambio de oficina',async()=>{
  const {ctx,llamadas,avisos}=distribucion();
  await ctx._leaxRefrescarInboxEmpresa();
  ctx.resultado={error:{code:'40001',message:'interno'}};
  assert.equal(await ctx.asignarmeCaso('LX-A'),false);
  assert.equal(llamadas.at(-1).nombre,'leax_connect_profesionales');
  assert.doesNotMatch(avisos.at(-1).mensaje,/interno/);
  const espera=Promise.withResolvers();
  ctx.resultado=espera.promise;
  const toma=ctx.asignarmeCaso('LX-A');
  ctx.contextoVersion++;
  ctx.oficina='B';
  espera.resolve({data:{empresa_id:'A',id:'LX-A',profesional_asignado_id:yo,abogado_asignado:'Prueba',estado:'asignado'}});
  assert.equal(await toma,false);
  assert.equal(avisos.length,1);
  assert.equal(ctx.getInboxConsultas().length,0);
});

test('Al perder la asignación se retiran el hilo, el borrador y los adjuntos del abogado',async()=>{
  const {ctx,element,filas}=distribucion('abogado');
  await ctx._leaxRefrescarInboxEmpresa();
  let cerrado=false;
  ctx.closeModal=id=>{cerrado=id==='modal-conversacion';};
  element('conv-input').value='Borrador de prueba';
  for(const id of ['conv-titulo','conv-ref','conv-caso-info','conv-thread','conv-docs-list']) {
    const nodo=element(id);
    nodo.innerHTML='Dato del primer abogado';
    nodo.replaceChildren=()=>{nodo.innerHTML='';};
  }
  vm.runInContext("_convConsultaId='LX-B'",ctx);
  filas.consultas.data[1].profesional_asignado_id=colega;
  await ctx._leaxRefrescarInboxEmpresa();
  assert.equal(cerrado,true);
  assert.equal(element('conv-input').value,'');
  assert.equal(element('conv-thread').innerHTML,'');
  assert.equal(element('conv-docs-list').innerHTML,'');
  assert.equal(ctx.getInboxConsultas().length,0);
});

test('Un directorio no confirmado conserva la lectura administrativa y bloquea la asignación',async()=>{
  const {ctx,element}=distribucion();
  ctx._supa.rpc=async()=>({error:{code:'42501',message:'interno'}});
  await ctx._leaxRefrescarInboxEmpresa();
  assert.match(element('inbox-page-status').textContent,/Asignación no disponible/);
  assert.doesNotMatch(element('inbox-page-status').textContent,/interno/);
  assert.match(element('inbox-page-list').innerHTML,/LX-A/);
  assert.doesNotMatch(element('inbox-page-list').innerHTML,/reassign-|Tomar consulta/);
  assert.equal(await ctx.asignarmeCaso('LX-A'),false);
});
