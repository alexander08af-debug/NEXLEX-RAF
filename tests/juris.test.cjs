// node --test tests/juris.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function section(start, end) {
  const i = html.indexOf(start);
  const j = html.indexOf(end, i);
  assert.ok(i >= 0 && j > i, start);
  return html.slice(i, j);
}

function entorno() {
  const elementos = new Map();
  const avisos = [], operaciones = [];
  const fichas = [{id:7, _dbId:'ficha', t:'Ficha <prueba>', texto:'Un ejemplo', kw:[], nuevo:true}];
  const notas = {}, vinculos = [];
  const campo = id => {
    if (!elementos.has(id)) elementos.set(id, {value:'', textContent:'', innerHTML:'', options:[], style:{}, classList:{add(){}, remove(){}}});
    return elementos.get(id);
  };
  campo('nota-sel').value = campo('ai-sel').value = '7';
  campo('nota-txt').value = 'Anotación de prueba';
  const ctx = {
    SESSION:{id:'persona', nombre:'Prueba'}, contextoVersion:0, oficina:'A', permitido:true,
    window:{_notaRapidaId:7}, document:{getElementById:campo}, curJTab:'notas', jNextId:100,
    getJuris:()=>fichas, getNotas:()=>notas, getVinculos:()=>vinculos, getEmpresaUuid:()=>ctx.oficina,
    getEmpresaId:()=>ctx.oficina, can:()=>ctx.permitido, _dateLabelFromISO:()=>'hoy',
    toast:(mensaje,tipo)=>avisos.push({mensaje,tipo}), closeModal:()=>{},
    responder:()=>({data:{id:'fila'},error:null}),
    _supa:{
      from(tabla) {
        const op = {tabla,filtros:{}};
        operaciones.push(op);
        return {
          insert(fila) { op.insert = {...fila}; return this; },
          update(fila) { op.update = {...fila}; return this; },
          delete() { op.delete = true; return this; },
          eq(k,v) { op.filtros[k] = v; return this; },
          select(campos) { op.campos = campos; return this; },
          single() { return ctx.responder(); },
        };
      },
    },
  };
  vm.runInNewContext([
    section('function _leaxContexto()', 'function _limpiarVistaPrivada()'),
    section('const _alertasLeidas =', '/* ── Permisos por rol'),
    section('function _jurisToRow(', 'async function _syncJurisSupabase()'),
    section('function updateJBadges()', 'function simImport()'),
    section('function escapeHtml(', '\n'),
  ].join('\n'), ctx);
  return {ctx,campo,fichas,notas,vinculos,avisos,operaciones};
}

test('Nota por fila, autor y oficina. Un doble clic solo genera una solicitud', async () => {
  const {ctx,operaciones,notas,campo} = entorno();
  await Promise.all([ctx.guardarNota(), ctx.guardarNota()]);
  assert.equal(operaciones.length,1);
  assert.deepEqual(operaciones[0].insert, {
    empresa_id:'A', usuario_id:'persona', usuario_nombre:'Prueba',
    jurisprudencia_legacy_id:7, texto:'Anotación de prueba',
  });
  assert.equal(campo('nota-txt').value, '');
  assert.equal(notas[7].length, 1);
  notas[7].unshift({_dbId:'otra', usuarioId:'tercero'});
  await ctx.elimNota(7,'otra');
  assert.equal(operaciones.length,1);
  await ctx.elimNota(7,'fila');
  assert.equal(operaciones[1].tabla, 'juris_notas');
  assert.equal(operaciones[1].delete, true);
  assert.deepEqual(operaciones[1].filtros, {
    empresa_id:'A', usuario_id:'persona', jurisprudencia_legacy_id:7, id:'fila',
  });
  assert.equal(notas[7].length, 1);
  assert.equal(notas[7][0]._dbId, 'otra');
});

test('Una respuesta tardía conserva el borrador rápido modificado y se descarta tras cambiar de contexto', async () => {
  const {ctx,notas,campo,avisos} = entorno();
  campo('nota-rapida-txt').value = 'primera';
  const pendiente = ctx.guardarNotaRapida();
  campo('nota-rapida-txt').value = 'segunda';
  await pendiente;
  assert.equal(notas[7][0].txt,'primera');
  assert.equal(campo('nota-rapida-txt').value, 'segunda');
  const tardia = ctx.guardarNotaRapida();
  ctx.contextoVersion++;
  await tardia;
  assert.equal(notas[7].length,1);
  assert.equal(avisos.length,1);
});

test('Fallo de escritura, sesión ausente y permisos insuficientes conservan los datos y el borrador', async () => {
  const {ctx,campo,operaciones,notas,avisos} = entorno();
  ctx.responder = () => ({error:new Error('Fallo ficticio')});
  await ctx.guardarNota();
  ctx.permitido = false;
  await ctx.guardarNota();
  ctx.permitido = true;
  ctx.oficina = null;
  await ctx.guardarNota();
  ctx.oficina = 'A';
  ctx.SESSION = null;
  await ctx.guardarNota();
  assert.equal(operaciones.length,1);
  assert.equal(campo('nota-txt').value,'Anotación de prueba');
  assert.deepEqual(notas,{});
  assert.equal(avisos.length,4);
  assert.ok(avisos.every(a => a.tipo === 'err'));
});

test('Vínculo por autor sin duplicados. Cero filas afectadas conserva la copia local', async () => {
  const {ctx,vinculos,operaciones} = entorno();
  await ctx.aplicarSug(7,'Procedimiento de prueba');
  await ctx.aplicarSug(7,'Procedimiento de prueba');
  assert.equal(operaciones.length,1);
  assert.equal(operaciones[0].insert.usuario_id,'persona');
  assert.equal(operaciones[0].insert.empresa_id,'A');
  assert.equal(vinculos.length,1);
  ctx.responder = () => ({data:null, error:null});
  await ctx.vinculos_del('fila');
  assert.equal(vinculos.length,1);
  assert.equal(operaciones[1].tabla,'juris_vinculos');
  assert.deepEqual(operaciones[1].filtros, {
    empresa_id:'A', usuario_id:'persona', jurisprudencia_legacy_id:7, id:'fila',
  });
});

test('Nueva sentencia requiere fecha explícita. El favorito solo cambia su columna', async () => {
  const {ctx,campo,fichas,operaciones} = entorno();
  campo('rt').value = 'Ficha de prueba';
  campo('rtrib').value = 'Tribunal ficticio';
  await ctx.guardarJuris();
  assert.equal(operaciones.length,0);
  campo('rfecha').value = '2026-12-14';
  await ctx.guardarJuris();
  assert.equal(operaciones[0].insert.fecha, '2026-12-14');
  assert.equal(fichas.length,2);
  await ctx.toggleFav(7);
  assert.deepEqual(operaciones[1].update,{favorito:true});
  assert.deepEqual(operaciones[1].filtros,{empresa_id:'A',id:'ficha',legacy_id:7});
});

test('Alertas de catálogo por sesión y oficina. Extractos, sugerencias y borradores sin invenciones ni red', () => {
  const {ctx,campo,fichas,operaciones} = entorno();
  ctx.renderJAlerts();
  assert.match(campo('jalert-list').innerHTML, /Ficha &lt;prueba&gt;/);
  ctx.marcarLeida(7);
  assert.ok(ctx._alertasJuris()[0].leida);
  ctx.oficina = 'B';
  assert.equal(ctx._alertasJuris()[0].leida,false);
  ctx.analizarIA();
  assert.match(campo('ai-result').innerHTML,/Sin verificación oficial/);
  assert.match(campo('ai-result').innerHTML,/Un ejemplo/);
  assert.equal(fichas[0].analisis,undefined);
  campo('rtexto').value = 'Extracto literal de ejemplo repetido repetido';
  ctx.genAI('res');
  assert.equal(campo('rresumen').value, campo('rtexto').value);
  ctx.genAI('kw');
  assert.match(campo('rkw').value,/^repetido/);
  ctx.window._usarId = 7;
  ctx.generarDoc('argumento');
  assert.match(campo('doc-output').innerHTML,/BORRADOR PARA REVISIÓN PROFESIONAL/);
  assert.doesNotMatch(campo('doc-output').innerHTML,/vinculante|arts\. 184/);
  assert.equal(operaciones.length,0);
  fichas.length = 0;
  assert.equal(ctx._alertasJuris().length,0);
});

function sincronizacion(respuestas) {
  const {ctx} = entorno();
  const consultas = [];
  Object.assign(ctx, {
    DB_JURIS:{A:[]}, DB_NOTAS:{A:{}}, DB_VINCULOS:{A:[]}, errores:[],
    console:{warn:mensaje=>ctx.errores.push(mensaje)},
  });
  ctx._supa.from = tabla => {
    const filtros = {};
    consultas.push({tabla,filtros});
    return {
      select() { return this; },
      eq(k,v) { filtros[k] = v; return this; },
      order() { return {data:respuestas[tabla], error:null}; },
    };
  };
  vm.runInNewContext(section('async function _syncJurisSupabase()', 'async function _syncLegalKnowledge()'), ctx);
  return {ctx, consultas};
}

test('Sincronización valida oficina y autor incluso si recibe filas adicionales', async () => {
  const propia = {id:'propia', empresa_id:'A', usuario_id:'persona', jurisprudencia_legacy_id:7};
  const ajena = {...propia, id:'ajena', usuario_id:'otra'};
  const externa = {...propia, id:'externa', empresa_id:'B'};
  const {ctx,consultas} = sincronizacion({
    jurisprudencia:[{...propia,legacy_id:7}, {...externa,legacy_id:8}],
    juris_notas:[propia,ajena,externa],
    juris_vinculos:[propia,externa],
  });
  await ctx._syncJurisSupabase();
  assert.deepEqual(ctx.errores,[]);
  assert.deepEqual(consultas.find(c => c.tabla === 'juris_notas').filtros, {empresa_id:'A',usuario_id:'persona'});
  assert.equal(ctx.DB_JURIS.A.length,1);
  assert.equal(ctx.DB_NOTAS.A[7].length,1);
  assert.equal(ctx.DB_NOTAS.A[7][0].usuarioId,'persona');
  assert.equal(ctx.DB_VINCULOS.A.length,1);
  assert.equal(ctx.DB_VINCULOS.A[0]._dbId,'propia');
});

test('Lista vacía del servidor limpia la caché sin volver a subir datos retirados', async () => {
  const {ctx,consultas} = sincronizacion({jurisprudencia:[],juris_notas:[],juris_vinculos:[]});
  ctx.DB_JURIS.A.push({id:7,t:'Antigua'});
  ctx.DB_NOTAS.A[7] = [{txt:'Anterior'}];
  ctx.DB_VINCULOS.A.push({jid:7,proc:'Anterior'});
  await ctx._syncJurisSupabase();
  assert.deepEqual(ctx.errores,[]);
  assert.equal(consultas.length,3);
  assert.equal(ctx.DB_JURIS.A.length,0);
  assert.equal(Object.keys(ctx.DB_NOTAS.A).length,0);
  assert.equal(ctx.DB_VINCULOS.A.length,0);
});
