// node --test tests/gestion.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { webcrypto } = require('node:crypto');
const path = require('node:path');
const vm = require('node:vm');
const html = readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const gestion = html.slice(html.indexOf('const GESTION_CLIENTES_KEY'), html.indexOf('/* ── Convertir consulta Connect'));
const actuaciones = html.slice(html.indexOf('const TIPOS_ACTUACION'), html.indexOf('function generarInformeCaso'));

function oficina() {
  const avisos = [], cambios = [], movimientos = [], correos = [];
  const filas = { clientes:[], casos:[] };
  const elementos = {};
  for (const id of ['modal-gc','modal-nuevo-caso','modal-editar-cli','modal-caso-ws']) {
    elementos[id] = { dataset:{}, querySelectorAll:()=>[], remove(){ delete elementos[id]; } };
  }
  elementos['gc-nombre'] = {value:'Persona ficticia'};
  elementos['nc-materia'] = {value:'Civil'};
  const ctx = {
    console, crypto:webcrypto, SESSION:{id:'prueba',empresa:'A'}, permiso:true,
    getEmpresaUuid:()=>ctx.SESSION?.empresa, can:()=>ctx.permiso,
    toast:(mensaje,tipo)=>avisos.push({mensaje,tipo}),
    document:{getElementById:id=>elementos[id] || null},
    _supa:{
      from(tabla) {
        const filtros = {};
        let valores;
        return {
          select(){ return this; },
          eq(campo,valor){ filtros[campo]=valor; return this; },
          is(campo,valor){ filtros[campo]=valor; return this; },
          order(){ return {data:filas[tabla]}; },
          upsert(datos){ valores=datos; return this; },
          update(datos){ valores=datos; return this; },
          async single(){
            cambios.push({tabla,valores,filtros});
            if (ctx.espera) await ctx.espera;
            if (ctx.error) return {error:Error('offline')};
            let fila = filas[tabla].find(x=>x.id===(filtros.id || valores.id));
            if (filtros.id && !Object.entries(filtros).every(([k,v])=>fila?.[k]===v)) {
              return {data:null,error:null};
            }
            if (!fila) { fila={}; filas[tabla].push(fila); }
            Object.assign(fila,valores);
            return {data:{...fila}};
          },
          insert(datos) {
            movimientos.push(datos);
            return {error:ctx.errorMovimiento};
          }
        };
      },
      functions:{invoke(nombre,{body}){
        correos.push({nombre,body});
        return ctx.resultadoCorreo || {data:{ok:true,email_sent:true}};
      }}
    }
  };
  vm.runInNewContext(gestion+'\n'+actuaciones,ctx);
  ctx.renderGestionClientes=ctx.renderGestionCasos=ctx.openCasoWorkspace=ctx.openClienteWorkspace=()=>{};
  function seleccionar(tipo='fallo_emitido',visible=true) {
    vm.runInContext(`_tipoActSeleccionado.X = ${JSON.stringify(tipo)};`,ctx);
    elementos['act-desc-X'] = {value:'privado'};
    elementos['act-resultado-X'] = {value:'privado'};
    elementos['act-proximo-X'] = {value:'privado'};
    elementos['act-cliente-X'] = {value:''};
    elementos['act-visible-X'] = {checked:visible};
  }
  async function prepararCaso() {
    filas.casos.push({empresa_id:'A',id:'X',estado:'activo',ultima_actualizacion:'original'});
    await ctx._syncGestionSupabase();
    seleccionar();
  }
  return {ctx,avisos,cambios,filas,elementos,movimientos,correos,seleccionar,prepararCaso};
}

test('Gestión confirma altas antes de cerrar, conserva el ID al reintentar y evita el doble clic', async()=>{
  const {ctx,avisos,cambios,elementos,filas}=oficina();
  ctx.error=true;
  await ctx.saveGestionNuevoCliente();
  assert.equal(avisos.at(-1).tipo,'err');
  assert.equal(ctx.getGestionClientes().length,0);
  assert.ok(elementos['modal-gc']);
  ctx.error=false;
  await Promise.all([ctx.saveGestionNuevoCliente(),ctx.saveGestionNuevoCliente()]);
  const id=ctx.getGestionClientes()[0].id;
  assert.equal(cambios.length,2);
  assert.equal(cambios[0].valores.id,id);
  assert.equal(avisos.at(-1).tipo,'ok');
  assert.equal(elementos['modal-gc'],undefined);
  await ctx.saveNuevoCaso('cliente-ajeno');
  assert.equal(cambios.length,2);
  ctx.error=true;
  await ctx.saveNuevoCaso(id);
  assert.equal(ctx.getGestionCasos().length,0);
  assert.ok(elementos['modal-nuevo-caso']);
  ctx.error=false;
  await Promise.all([ctx.saveNuevoCaso(id),ctx.saveNuevoCaso(id)]);
  assert.equal(cambios.length,4);
  assert.equal(filas.casos[0].id,cambios[2].valores.id);
  assert.equal(filas.casos[0].empresa_id,'A');
  await ctx._syncGestionSupabase();
  assert.equal(ctx.getGestionCasos()[0].clienteId,id);
});

test('Gestión descarta respuestas tardías al cambiar de oficina y al volver a iniciar sesión',async()=>{
  for (const cambio of ['oficina','sesión']) {
    const {ctx,avisos}=oficina();
    const enCurso=ctx.saveGestionNuevoCliente();
    if (cambio==='oficina') ctx.SESSION.empresa='B';
    else ctx.SESSION={...ctx.SESSION};
    await enCurso;
    assert.equal(ctx.getGestionClientes().length,0);
    assert.equal(avisos.length,0);
  }
});

test('Gestión no vuelve a publicar filas borradas ni guarda con permisos de lectura',async()=>{
  const {ctx,cambios,filas}=oficina();
  filas.clientes.push({empresa_id:'A',id:'C'},{empresa_id:'B',id:'B'});
  await ctx._syncGestionSupabase();
  assert.equal(ctx.getGestionClientes().length,1);
  ctx.permiso=false;
  await ctx.toggleFavoritoCliente('C');
  ctx.permiso=true;
  filas.clientes=[];
  await ctx._syncGestionSupabase();
  assert.equal(cambios.length,0);
  assert.equal(ctx.getGestionClientes().length,0);
});

test('Gestión conserva la edición fallida y limita las actualizaciones a la oficina y los campos editados',async()=>{
  const {ctx,filas,elementos,cambios}=oficina();
  filas.clientes.push({empresa_id:'A',id:'C',nombre:'Ficticio'});
  await ctx._syncGestionSupabase();
  elementos['ec-nombre']={value:'Ficticio editado'};
  ctx.error=true;
  await ctx.saveEditarCliente('C');
  assert.equal(ctx.getGestionClientes()[0].nombre,'Ficticio');
  assert.ok(elementos['modal-editar-cli']);
  ctx.error=false;
  await ctx.saveEditarCliente('C');
  assert.equal(ctx.getGestionClientes()[0].nombre,'Ficticio editado');
  assert.deepEqual(cambios[1].filtros,{empresa_id:'A',id:'C'});
  assert.ok(!('portal_activo' in cambios[1].valores));
});

test('Una versión desactualizada conserva el borrador sin sobrescribir el expediente ni avisar',async()=>{
  const {ctx,filas,movimientos,correos,prepararCaso,elementos,avisos}=oficina();
  await prepararCaso();
  filas.casos[0].ultima_actualizacion='otra edición';
  await ctx.guardarActuacion('X');
  assert.equal(movimientos.length,0);
  assert.equal(correos.length,0);
  assert.equal(ctx.getGestionCasos()[0].estado,'activo');
  assert.equal(ctx.getGestionCasos()[0].actuaciones.length,0);
  assert.equal(elementos['act-desc-X'].value,'privado');
  assert.equal(avisos.at(-1).tipo,'err');
});

test('Una actuación visible publica solo su resumen y genera un único aviso sin notas internas',async()=>{
  const {ctx,filas,movimientos,correos,prepararCaso,seleccionar}=oficina();
  await prepararCaso();
  await Promise.all([ctx.guardarActuacion('X'),ctx.guardarActuacion('X')]);
  assert.equal(correos.length,1);
  assert.equal(correos[0].nombre,'leax-case-progress');
  assert.equal(movimientos.length,1);
  assert.equal(movimientos[0].descripcion_interna,'privado');
  assert.equal(movimientos[0].descripcion_cliente,'Se falló');
  const visibles=filas.casos[0].actuaciones.filter(a=>a.visible);
  assert.equal(visibles.length,1);
  assert.doesNotMatch(JSON.stringify([visibles,correos]),/privado/);
  await ctx._syncGestionSupabase();
  assert.equal(ctx.getGestionCasos()[0].estado,'cerrado');
  assert.equal(ctx.getGestionCasos()[0].actuaciones.length,1);
  assert.equal(ctx.getGestionCasos()[0].actuaciones[0].resultado,'privado');
  seleccionar('nota_interna',true);
  await ctx.guardarActuacion('X');
  assert.equal(correos.length,1);
  assert.equal(movimientos[1].visible_cliente,false);
  assert.equal(filas.casos[0].actuaciones.filter(a=>a.visible).length,1);
  assert.equal(ctx.getGestionCasos()[0].actuaciones.length,2);
});

test('Gestión diferencia el guardado del movimiento y el resultado de correo', async()=>{
  for (const fallo of ['movimiento','correo','pendiente','omitido']) {
    const {ctx,prepararCaso,avisos,correos}=oficina();
    await prepararCaso();
    ctx.errorMovimiento=fallo==='movimiento';
    ctx.resultadoCorreo=fallo==='correo' ? {error:Error('offline')}
      : {data:{ok:true,email_queued:fallo==='pendiente',skipped:fallo==='omitido'}};
    await ctx.guardarActuacion('X');
    assert.equal(avisos.at(-1).tipo,'err');
    assert.match(avisos.at(-1).mensaje,/Actuación guardada/);
    assert.equal(correos.length,fallo==='movimiento' ? 0 : 1);
    assert.equal(ctx.getGestionCasos()[0].actuaciones.length,1);
  }
});
