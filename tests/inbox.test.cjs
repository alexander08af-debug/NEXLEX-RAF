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
