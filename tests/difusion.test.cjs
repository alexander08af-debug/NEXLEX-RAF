const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = readFileSync(path.join(__dirname, '..','index.html'),'utf8');
const init = html.match(/<script id="leax-difusion-init">([\s\S]+?)<\/script>/)[1];
function llegada(path) {
  const ctx = {URLSearchParams, location:new URL(path,'https://prueba.invalid'),window:{},history:{
    replaceState(state,title,url){ctx.path=url;}
  }};
  vm.runInNewContext(init,ctx);
  return ctx;
}
test('Anuncios · sólo acepta un canal y una pieza del catálogo, sin conservar identificadores',()=>{
  const url='/connect/?utm_campaign=guia&utm_source=instagram';
  const origen=llegada(url+'&fbclid=privado&utm_term=detalle#comentario');
  assert.deepEqual({...origen.window.leaxProcedencia},{canal:'instagram',pieza:'guia'});
  assert.equal(origen.path,'/connect/');
  for (const params of ['&utm_source=facebook','&utm_campaign=guia','&utm_source=','&utm_campaign=privacidad']) {
    const {path,window}=llegada(url+params);
    assert.equal(path,'/connect/');
    assert.equal(window.leaxProcedencia,undefined);
  }
  for (const key of ['constructor','toString','__proto__','laboral','FACEBOOK']) {
    assert.equal(llegada('/?utm_source='+key+'&utm_campaign=guia').window.leaxProcedencia,undefined);
  }
  assert.equal(llegada('/connect?fbclid=privado').path,'/connect');
  assert.ok(html.indexOf('leax-difusion-init')<html.indexOf('<script src='));
});
test('Anuncios · no modifica la recuperación, el Portal ni los códigos de autenticación',()=>{
  for (const url of ['/app?reset=1&','/?portal=1&','/connect?type=recovery&','/?code=prueba&']) {
    const {path,window}=llegada(url+'utm_source=facebook&utm_campaign=guia');
    assert.equal(path,undefined);
    assert.equal(window.leaxProcedencia,undefined);
  }
  assert.equal(llegada('/?utm_source=web&utm_campaign=guia#type=recovery').path,undefined);
});
test('Anuncios · el enlace profesional respeta el origen público del build sin parámetros de sesión',()=>{
  const ctx = {URL, location:new URL('https://preview.invalid/app?sesion=interna#token'),
    document:{getElementById:()=>({content:'https://leax.example.test'})}};
  vm.runInNewContext(html.slice(html.indexOf('function enlacePublicoConnect()'),html.indexOf('function editarDifusionConnect()')),ctx);
  assert.equal(ctx.enlacePublicoConnect().href,'https://leax.example.test/connect');
  ctx.document.getElementById = ()=>null;
  assert.equal(ctx.enlacePublicoConnect().href,'https://preview.invalid/connect');
});
test('Anuncios · dimensiones y formatos de las siete piezas definitivas',()=>{
  function validar(nombre,ancho,alto) {
    const bytes = readFileSync(path.join(__dirname,'../media',nombre+'.png'));
    assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16),ancho);
    assert.equal(bytes.readUInt32BE(20),alto);
  }
  validar('portada',1200,630);
  for(const pieza of ['guia','contacto','privacidad']) {
    validar(pieza,1080,1350);
    validar(pieza+'-historia',1080,1920);
  }
});
