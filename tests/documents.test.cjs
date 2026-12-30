// node --test tests/documents.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function section(start,end) {
  const a=html.indexOf(start), b=html.indexOf(end,a+1);
  assert.ok(a>=0 && b>a,start);
  return html.slice(a,b);
}
const code = [
  section('function validateConnectFile(', 'function handleFileSelect('),
  section('function _safeStorageName(', '/* Leer todas las consultas'),
  section('async function loadCaseDocuments(', 'function showClientPortalEntry('),
  section('async function openClientPortalDocument(', 'async function clientPortalLogout('),
].join('\n');

const file = {name:'Acto de prueba.pdf',type:'application/pdf',size:1200,lastModified:1};
const dest = {modulo:'expediente',casoId:'c1',clienteId:'p1'};
function setup() {
  const events=[], notes=[], queries=[];
  const elements = {
    'doc-file-c1':{files:[file],value:file.name},
    'doc-visible-c1':{checked:true},
    'doc-cat-c1':{value:'acto'},
    'doc-submit-c1':{},
    'client-portal-shell':{isConnected:true}
  };
  const bucket = {
    async upload(key,body,options) {
      events.push(['upload',key,body,options.upsert]);
      return {};
    },
    async remove(keys) {
      events.push(['remove',...keys]);
      return {data:keys.map(name=>({name}))};
    },
  };
  const db = {
    storage:{from(name){assert.equal(name,'leax-documentos');return bucket;}},
    from(table) {
      assert.equal(table,'documentos');
      const q = {
        op:'select', filters:{},
        insert(row){this.row=row;this.op='insert';return this;},
        update(row){this.row=row;this.op='update';return this;},
        delete(){this.op='delete';return this;},
        select(){return this;},
        eq(name,value){this.filters[name]=value;return this;},
        async single(){queries.push(this);return db.reply(this);},
        async maybeSingle(){return this.single();},
      };
      return q;
    },
    reply(q){return {data:{id:'doc',...q.row}};},
  };
  const ctx = {
    _supa:db, _SUPA_URL:'https://prueba.invalid', URL,
    crypto:{randomUUID:()=>'unique'},
    SESSION:{authUserId:'persona'},office:'empresaA',
    _clientPortalData:{}, _clientPortalCase:'c1',
    getEmpresaUuid:()=>ctx.office, can:()=>true,
    document:{getElementById:key=>elements[key]},
    getGestionCasos:()=>[{id:'c1',clienteId:'p1'}],
    getGestionClientes:()=>[{id:'p1'}],
    toast:(...args)=>notes.push(args), alert:msg=>notes.push([msg,'err']),
  };
  vm.runInNewContext(code,ctx);
  return {ctx,db,bucket,events,notes,queries,elements};
}

test('Subir dos veces guarda un solo objeto con metadatos y vuelve a privacidad interna', async()=>{
  const {ctx,events,notes,queries,elements}=setup();
  await Promise.all([ctx.subirDocumentoCaso('c1'),ctx.subirDocumentoCaso('c1')]);
  assert.equal(events.length,1);
  assert.equal(queries.length,1);
  const row=queries[0].row;
  assert.equal(row.empresa_id,'empresaA');
  assert.equal(row.caso_id,'c1');
  assert.equal(row.cliente_id,'p1');
  assert.equal(row.subido_por,'persona');
  assert.equal(row.visible_cliente,true);
  assert.equal(row.categoria,'acto');
  assert.match(row.storage_path,/^empresaA\/cases\/c1\//);
  assert.deepEqual(events[0],['upload',row.storage_path,file,false]);
  assert.equal(elements['doc-visible-c1'].checked,false);
  assert.equal(elements['doc-file-c1'].value,'');
  assert.equal(elements['doc-submit-c1'].disabled,false);
  assert.deepEqual(notes.map(n=>n[1]),['ok']);
});

test('Rechazo al insertar metadatos retira el objeto y conserva el archivo seleccionado', async()=>{
  const {ctx,db,events,elements,notes}=setup();
  db.reply=()=>({error:{code:'42501'},status:403});
  await ctx.subirDocumentoCaso('c1');
  assert.deepEqual(events[1],['remove',events[0][1]]);
  assert.equal(elements['doc-file-c1'].value,file.name);
  assert.equal(elements['doc-file-c1'].disabled,false);
  assert.deepEqual(notes.map(n=>n[1]),['err']);
});

test('Si falla la compensación, avisa de limpieza pendiente', async()=>{
  const {ctx,db,bucket}=setup();
  db.reply=()=>({error:{},status:400});
  bucket.remove=async()=>({error:{},data:null});
  await assert.rejects(ctx.uploadLegalDocument(file,dest),/limpieza/);
});

test('Tras una respuesta perdida, verificar por oficina y ruta sin repetir la escritura ni borrar', async()=>{
  const {ctx,db,events,queries}=setup();
  db.reply=()=>{throw new Error('Sin conexión');};
  await assert.rejects(ctx.uploadLegalDocument(file,dest),/sin confirmar/);
  db.reply=()=>({data:{id:'guardado'}});
  const confirmed=await ctx.uploadLegalDocument(file,dest);
  assert.equal(confirmed.id,'guardado');
  assert.deepEqual(events.map(x=>x[0]),['upload']);
  assert.deepEqual(queries.map(q=>q.op),['insert','select','select']);
  for (const q of queries.slice(1)) {
    assert.deepEqual(q.filters,{empresa_id:'empresaA',storage_path:events[0][1]});
  }
});

test('Cambiar de oficina durante la subida impide registrar el objeto en otra oficina',async()=>{
  const {ctx,events,queries}=setup();
  const op=ctx.uploadLegalDocument(file,dest);
  ctx.office='empresaB';
  await assert.rejects(op,/oficina/);
  assert.deepEqual(events[1],['remove',events[0][1]]);
  assert.equal(queries.length,0);
});

test('Sin fila confirmada, no anuncia publicación ni elimina el objeto',async()=>{
  const {ctx,db,events,queries,notes}=setup();
  db.reply=()=>({data:null});
  await ctx.toggleDocumentoCliente('doc','c1',true);
  assert.deepEqual(queries[0].filters,{empresa_id:'empresaA',caso_id:'c1',id:'doc'});
  assert.deepEqual(notes.map(n=>n[1]),['err']);
  const doc={id:'doc',storage_path:'empresaA/cases/c1/example.pdf'};
  await assert.rejects(ctx.deleteLegalDocument(doc),/eliminación/);
  assert.deepEqual(queries[1].filters,{empresa_id:'empresaA',id:'doc',storage_path:doc.storage_path});
  assert.equal(events.length,0);
});

test('Rechaza archivos ajenos, rutas ambiguas y eliminaciones sin permiso',async()=>{
  const {ctx,events,queries}=setup();
  for (const storage_path of ['empresaB/example.pdf','empresaA/../empresaB/f','empresaA/%2e%2e/f']) {
    await assert.rejects(ctx.downloadLegalDocument({storage_path}),/no disponible/);
    await assert.rejects(ctx.deleteLegalDocument({id:'doc',storage_path}),/permiso/);
  }
  ctx.can=op=>op==='write';
  await assert.rejects(ctx.deleteLegalDocument({id:'doc',storage_path:'empresaA/file.pdf'}),/permiso/);
  assert.equal(events.length+queries.length,0);
});

test('El visor acepta únicamente enlaces firmados del bucket privado del proyecto',()=>{
  const {ctx}=setup();
  const path='/storage/v1/object/sign/leax-documentos/empresaA/test.pdf';
  const valid=ctx._SUPA_URL+path+'?token=ficticio';
  assert.equal(ctx._enlaceDocumento(valid).href,valid);
  for (const url of [ctx._SUPA_URL+path,valid.replace('prueba','otra'),valid.replace('/sign/','/public/'),valid.replace('leax-documentos','otro'), 'data:text/plain,test']) {
    assert.throws(()=>ctx._enlaceDocumento(url));
  }
});

test('Una respuesta tardía del Portal no abre documentos tras el cierre de sesión', async()=>{
  const {ctx,db,elements,notes}=setup();
  db.functions={invoke:async()=>({data:{signed_url:'ficticio'}})};
  let opened=false;
  ctx.abrirVisorDocumento=()=>{opened=true;};
  const op=ctx.openClientPortalDocument('doc');
  elements['client-portal-shell'].isConnected=false;
  await op;
  assert.equal(opened,false);
  assert.deepEqual(notes,[]);
});
