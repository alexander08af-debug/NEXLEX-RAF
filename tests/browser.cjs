// node tests/browser.cjs · Playwright 1.62 + Chromium. Sin servidor ni tráfico real.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const headers = Object.fromEntries(require('../vercel.json').headers[0].headers.map(h => [h.key,h.value]));
const origin = 'https://leax.test';
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let browser;
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ||
      (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND']
  });
});
after(async () => browser?.close());

// Dobles locales con contratos limitados. Los datos no corresponden a personas reales.
function installFixtures() {
  if (window !== window.top) return;
  window.Chart = class { destroy() {} };
  const log = window.calls = [];
  const messages = [];
  const user = { id:'profesional-prueba', email:'profesional@example.test' };
  const profile = { user_id:user.id, empresa_id:'00000000-0000-4000-8000-00000000000a', nombre:'Alba Simulada', rol:'abogado', activo:true };
  localStorage.setItem('nexlex_onboarding_v1_' + user.id, '{"completed":true}');
  window.supabase = {
    createClient(url, key, options) {
      window.authOptions = options.auth;
      return {
        auth: {
          onAuthStateChange() {},
          async getSession() { return {data:{session:null}}; },
          async signInWithPassword({email, password}) {
            log.push(['login',email]);
            if (password === 'invalida') return { error:new Error('Credenciales no válidas') };
            profile.activo = email !== 'inactivo@example.test';
            return { data:{user:{...user,email}} };
          },
          async resetPasswordForEmail(email, {redirectTo}) {
            log.push(['recover',email,redirectTo]);
            return {};
          },
          async signOut() { log.push(['logout']); return {}; }
        },
        channel() { return { on(){return this;}, subscribe(){return this;} }; },
        removeChannel() {},
        from(table) {
          log.push(['query',table]);
          return {
            data:[], select(){return this;}, eq(){return this;}, order(){return this;}, limit(){return this;},
            async maybeSingle() {
              return {data:table==='perfiles' ? profile : {id:profile.empresa_id,nombre:'Oficina de prueba',activo:true}};
            }
          };
        },
        functions: {
          async invoke(name, {body}) {
            log.push([name, body.action || body.id]);
            if (name === 'leax-connect-submit') {
              const attempts = window.submissions ||= [];
              attempts.push({id:body.id, nonce:body.request_nonce});
              if (window.loseFirstReply && attempts.length===1) return {error:new Error('Respuesta perdida')};
              if (window.deferSubmit) await new Promise(resolve=>window.finishSubmit=resolve);
              return {data:{ok:true, tracking_token:'seguimiento-ficticio', id:body.id,
                duplicate:attempts.slice(0,-1).some(a=>a.id===body.id && a.nonce===body.request_nonce)}};
            }
            if (name === 'leax-connect-portal') return {data:{consulta:{estado:'consulta_recibida'}}};
            if (name === 'leax-client-portal-activate' && body.action==='verify_activation' && body.otp!=='123456')
              return {data:{error:'Código no válido'}};
            if (name === 'leax-client-portal-activate')
              return {data:{ok:true,code_sent:true,activated:true}};
            if (name === 'leax-client-portal') {
              if (body.action === 'dashboard' && window.denyAccess) return {error:new Error('Acceso denegado')};
              if (body.action === 'message' && window.delayMessage) await new Promise(resolve => window.completeMessage=resolve);
              if (body.action === 'document') return {data:{
                ok:true, documento:{nombre:'Prueba.pdf',mime_type:'application/pdf'},
                signed_url:url + '/storage/v1/object/sign/leax-documentos/test/file.pdf?token=simulado'
              }};
              if (body.action === 'message') messages.push({caso_id:body.caso_id, mensaje:body.mensaje, autor_tipo:'cliente'});
              if (body.action === 'dashboard' || body.action === 'message') return {data:{ok:true,
                cliente:{nombre:'Pilar Ficticia',numero_seguimiento:'LEAX-ABCD12'},
                casos:[{id:'CASO-A', materia:'Civil', documentos:[{id:'doc-1',titulo:'Prueba.pdf'}], movimientos:[{
                  titulo:'Revisión', created_at:'2026-11-01T14:00:00Z',
                  descripcion_interna:'Reservado', descripcion_cliente:'Actuación visible'
                }]}, {id:'CASO-B', materia:'Laboral'}], mensajes:messages
              }};
            }
            return {data:{ok:true}};
          }
        }
      };
    }
  };
}

async function open(t, width, route) {
  const context = await browser.newContext({
    offline:true, serviceWorkers:'block', viewport:{width,height:844}, isMobile:width<600, hasTouch:width<600
  });
  const unexpected = [];
  await context.route('**/*', request => {
    const url = new URL(request.request().url());
    if (url.origin === origin && request.request().resourceType()==='document')
      return request.fulfill({headers,contentType:'text/html; charset=utf-8',body:html});
    if (['xhr','fetch'].includes(request.request().resourceType())) unexpected.push(url.origin);
    return request.abort();
  });
  await context.addInitScript(installFixtures);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', err => unexpected.push(err.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(unexpected, [], 'Errores JS o solicitudes inesperadas');
  });
  await page.goto(origin + route);
  assert.equal(await page.evaluate(() => window.authOptions.persistSession), false);
  return page;
}

const story = 'Solicitud completamente ficticia para la prueba.';
async function fillConnect(p) {
  await p.fill('#cn-nombre','Pilar Ficticia');
  await p.selectOption('#cn-provincia',{label:'Santiago'});
  await p.click('#case-type-grid [data-type=Civil]');
  await p.fill('#cn-desc',story);
  await p.fill('#cn-tel','809-555-0101');
}

async function inspectStorage(p, ref, remember) {
  const [disk,tab] = await p.evaluate(() => [JSON.stringify(localStorage),JSON.stringify(sessionStorage)]);
  for (const [store,expected] of [[disk,remember],[tab,false]]) {
    assert.doesNotMatch(store, /Pilar|Ficticia|Santiago|Civil|Solicitud completamente|809[ -]?555[ -]?0101/i);
    assert.equal(store.includes(ref),expected);
    assert.doesNotMatch(store, /[a-f0-9]{64}/i, 'El nonce del reintento no debe persistir');
    assert.equal(store.includes('seguimiento-ficticio'),expected);
  }
}

async function submittedRef(p) {
  await p.waitForSelector('#connect-success.visible');
  const ref = (await p.textContent('#suc-ref')).trim();
  assert.match(ref,/^LX-[A-Z0-9]{6,20}$/);
  assert.equal(await p.isChecked('#cn-consent'),false);
  assert.equal(await p.isChecked('#cn-remember'),false);
  return ref;
}

for (const width of [1280,390]) {
  test('Connect ' + width + ' · consentimiento, validación de contacto y envío sin persistencia', async t => {
    const p = await open(t,width,'/connect');
    await p.waitForSelector('#cn-nombre');
    assert.equal(await p.isVisible('#ctab-inbox'),false);
    assert.equal(await p.isVisible('#auth-screen'),false);
    assert.equal(await p.isChecked('#cn-consent'),false);
    assert.equal(await p.isChecked('#cn-remember'),false);
    const submits = await p.locator('#connect-form-wrap button').evaluateAll(buttons =>
      buttons.filter(el => el.type==='submit').map(el=>el.id));
    assert.deepEqual(submits,['btn-connect-submit'], 'Solo Enviar debe poder remitir el formulario');
    await fillConnect(p);
    const send = p.locator('#btn-connect-submit');
    await send.click();
    assert.equal(await p.evaluate(() => calls.length),0);
    await p.check('#cn-consent');
    await p.fill('#cn-tel','123');
    await send.click();
    assert.equal(await p.evaluate(() => calls.length),0);
    assert.equal(await p.inputValue('#cn-desc'),story);
    await p.fill('#cn-tel','809-555-0101');
    await p.evaluate(() => window.deferSubmit=true);
    await send.click();
    await p.waitForFunction(() => typeof window.finishSubmit==='function');
    assert.ok(await send.isDisabled());
    await send.evaluate(button => button.click());
    await p.evaluate(() => window.finishSubmit());
    const ref = await submittedRef(p);
    assert.deepEqual(await p.evaluate(() => calls.filter(c => c[0]==='leax-connect-submit')), [['leax-connect-submit',ref]]);
    await p.click('#ctab-list');
    assert.ok((await p.innerText('#consultations-list')).includes(ref));
    await inspectStorage(p, ref, false);
    await p.reload();
    await p.click('#ctab-list');
    assert.ok(!(await p.innerText('#consultations-list')).includes(ref));
    assert.equal(await p.evaluate(() => calls.length),0);
    await p.click('#connect-public-login');
    await p.waitForURL(origin + '/app');
    await p.waitForSelector('#l-email');
  });

  test('Connect ' + width + ' · seguimiento opcional mínimo y olvido del dispositivo', async t => {
    const p = await open(t,width,'/connect');
    await fillConnect(p);
    await p.check('#cn-consent');
    await p.check('#cn-remember');
    await p.click('#btn-connect-submit');
    const ref = await submittedRef(p);
    await inspectStorage(p, ref, true);
    await p.reload();
    await p.click('#ctab-list');
    assert.ok((await p.innerText('#consultations-list')).includes(ref));
    assert.equal(await p.evaluate(() => calls.some(c => ['query','login'].includes(c[0]))),false);
    await inspectStorage(p, ref, true);
    p.once('dialog',dialog=>dialog.accept());
    await p.click('#cn-forget-all');
    await inspectStorage(p, ref, false);
    assert.ok(!(await p.innerText('#consultations-list')).includes(ref));
    assert.ok(await p.evaluate(() => !!localStorage.getItem('nexlex_onboarding_v1_profesional-prueba')));
    await p.reload();
    await p.click('#ctab-list');
    assert.equal(await p.evaluate(() => calls.length),0);
    assert.ok(!(await p.innerText('#consultations-list')).includes(ref));
  });

  test('Oficina ' + width + ' · recuperación, validación de perfil, acceso y salida', async t => {
    const p = await open(t,width,'/app');
    await p.waitForSelector('#l-email');
    assert.equal(await p.isVisible('#page-connect'),false);
    await p.getByText('¿Olvidaste tu contraseña?').click();
    await p.fill('#leax-recovery-email','incorrecto');
    await p.click('#form-leax-recuperar .auth-btn');
    assert.equal(await p.evaluate(() => calls.length),0);
    await p.fill('#leax-recovery-email','PROFESIONAL@example.test');
    await p.click('#form-leax-recuperar .auth-btn');
    assert.deepEqual(await p.evaluate(() => calls[0]),['recover','profesional@example.test',origin + '/app?reset=1']);
    await p.locator('#form-leax-recuperar').getByText('Volver al inicio de sesión').click();
    await p.fill('#l-email','inactivo@example.test');
    await p.fill('#l-pass','invalida');
    await p.click('#form-login .auth-btn');
    assert.match(await p.innerText('#login-err'), /incorrectos/);
    await p.fill('#l-pass','clave-ficticia');
    await p.click('#form-login .auth-btn');
    assert.match(await p.innerText('#login-err'), /desactivada/);
    assert.equal(await p.isVisible('#main-app'),false);
    await p.fill('#l-email','profesional@example.test');
    await p.fill('#l-pass','clave-ficticia');
    await p.press('#l-pass','Enter');
    await p.waitForSelector('#page-inicio.active');
    assert.equal(await p.textContent('#user-name-display'), 'Alba');
    assert.equal(await p.evaluate(() => calls.some(c=>c[0]==='query' && c[1]==='consultas')),true);
    assert.equal(await p.isVisible('#nav-group-admin'), false);
    await p.click('#user-avatar');
    await p.click('#user-menu .danger');
    await p.waitForSelector('#l-email');
    assert.equal(await p.isVisible('#main-app'),false);
    assert.equal(await p.inputValue('#l-pass'),'');
    assert.equal(await p.inputValue('#l-email'),'');
    assert.equal(await p.evaluate(() => calls.filter(c => c[0]==='logout').length),2);
  });

  test('Portal ' + width + ' · activación simulada, mensajes por expediente y cierre', async t => {
    const p = await open(t,width,'/?portal=1');
    await p.fill('#cp-track','LEAX-ABCD12');
    assert.equal(await p.isVisible('#auth-screen'),false);
    assert.equal(await p.isVisible('#main-app'),false);
    await p.fill('#cp-act-email','pilar@example.test');
    await p.fill('#cp-act-pass','clave-ficticia');
    await p.click('#client-portal-content .btn-green');
    await p.fill('#cp-act-otp','555555');
    await p.click('#client-portal-content .btn-green');
    assert.match(await p.innerText('#cp-error'), /activar/);
    assert.equal(await p.evaluate(() => calls.some(c => c[0]==='login')),false);
    assert.equal(await p.isVisible('#cp-message'),false);
    await p.fill('#cp-act-otp','123456');
    await p.click('#client-portal-content .btn-green');
    await p.waitForSelector('#cp-message');
    const portal = p.locator('#client-portal-shell');
    assert.match(await portal.innerText(),/Actuación visible/);
    assert.doesNotMatch(await portal.innerText(),/Reservado/);
    await portal.getByRole('button',{name:'Ver',exact:true}).click();
    const viewer = p.getByRole('dialog',{name:'Prueba.pdf'});
    await viewer.waitFor();
    assert.equal(await viewer.locator('iframe').getAttribute('title'),'Prueba.pdf');
    assert.equal(await viewer.getByRole('button',{name:'Cerrar visor'}).evaluate(el => el === document.activeElement),true);
    await p.keyboard.press('Escape');
    await viewer.waitFor({state:'detached'});
    await p.fill('#cp-message','Mensaje <b>de prueba</b>');
    await portal.getByRole('button',{name:'Enviar'}).click();
    await portal.getByText('Mensaje <b>de prueba</b>').waitFor();
    await portal.getByRole('button',{name:/CASO-B/}).click();
    assert.doesNotMatch(await portal.innerText(),/Mensaje <b>/);
    assert.equal(await p.evaluate(() => calls.some(c => c[0]==='query')),false);
    const overflow = await portal.evaluate(el => el.scrollWidth - el.clientWidth);
    await portal.getByRole('button',{name:'Cerrar sesión'}).click();
    await p.waitForSelector('#cp-email');
    assert.equal(await p.inputValue('#cp-email'),'');
    assert.doesNotMatch(await portal.innerText(), /Pilar Ficticia/);
    assert.equal(await p.evaluate(() => _clientPortalData===null && _clientPortalCase===null),true);
    assert.equal(overflow,0,'El portal debe caber en el ancho de pantalla');
  });
}

test('Portal · acceso rechazado, reintento y mensaje demorado después de salir', async t => {
  const p = await open(t,390,'/?portal=1');
  const shell = p.locator('#client-portal-shell');
  await p.evaluate(() => window.denyAccess=true);
  await p.fill('#cp-email','oficina@example.test');
  await p.fill('#cp-pass','clave-ficticia');
  await shell.getByRole('button',{name:'Entrar'}).click();
  assert.equal(await p.evaluate(() => calls.filter(c => c[0]==='logout').length),1);
  assert.equal(await p.isVisible('#cp-message'),false);
  assert.equal(await p.inputValue('#cp-pass'),'');
  await p.evaluate(() => { window.denyAccess=false; window.delayMessage=true; });
  await p.fill('#cp-email','pilar@example.test');
  await p.fill('#cp-pass','clave-ficticia');
  await shell.getByRole('button',{name:'Entrar'}).click();
  await p.fill('#cp-message','Mensaje demorado');
  await shell.getByRole('button',{name:'Enviar'}).click();
  assert.ok(await p.isDisabled('#cp-send'));
  await shell.getByRole('button',{name:'Cerrar sesión'}).click();
  await p.waitForSelector('#cp-email');
  await p.evaluate(() => window.completeMessage());
  assert.equal(await p.evaluate(() => _clientPortalData===null && _clientPortalCase===null),true);
  assert.equal(await p.isVisible('#cp-message'),false);
  assert.equal(await p.evaluate(() => calls.filter(c => c[1]==='message').length),1);
});

test('Oficina · borrador separado de la plantilla y guardado concurrente',async t=>{
  const p = await open(t,1280,'/app');
  await p.fill('#l-email','profesional@example.test');
  await p.fill('#l-pass','clave-ficticia');
  await p.press('#l-pass','Enter');
  await p.waitForSelector('#page-inicio.active');
  await p.evaluate(async()=>{
    window.pruebaModelo = '<h3 id="externo">Modelo</h3><p>Base</p>';
    window.guardados = [];
    _supa.functions.invoke=async(name,{body})=>{
      if (body.action==='task_detail')
        return {data:{task:{titulo:'Borrador ficticio'},model:{contenido_html:pruebaModelo}}};
      if (body.action==='save_task_draft') {
        guardados.push(body.contenido_html);
        await new Promise(resolve=>window.terminarGuardado=resolve);
        return {data:{version:2}};
      }
      return {data:{}};
    };
    await abrirTareaBorrador('tarea-ficticia');
  });
  const editor=p.locator('#task-draft-editor');
  assert.equal(await editor.locator('h3').textContent(),'Modelo');
  assert.equal(await editor.locator('#externo').count(),0);
  await editor.fill('Versión uno');
  const versionUno = await editor.innerHTML();
  assert.match(versionUno,/Versión uno/);
  await p.evaluate(()=>{
    window.pendiente = guardarBorradorTarea('tarea-ficticia');
    guardarBorradorTarea('tarea-ficticia');
  });
  await editor.fill('Cambios posteriores');
  await p.evaluate(async()=>{terminarGuardado();await pendiente;});
  assert.deepEqual(await p.evaluate(()=>guardados),[versionUno]);
  assert.equal(await p.evaluate(()=>_tareaSinGuardar()),true);
  assert.equal(await editor.innerText(),'Cambios posteriores');
  p.once('dialog', dialog=>dialog.dismiss());
  await p.locator('#modal-task-draft').getByText('Cerrar').click();
  assert.equal(await editor.isVisible(),true);
  assert.equal(await p.evaluate(()=>pruebaModelo),'<h3 id="externo">Modelo</h3><p>Base</p>');
});

test('Calendario · acceso por teclado, ausencia de hora y limpieza del reloj',async t=>{
  const p=await open(t,1280,'/app');
  await p.fill('#l-email','profesional@example.test');
  await p.fill('#l-pass','clave-ficticia');
  await p.press('#l-pass','Enter');
  await p.waitForSelector('#page-inicio.active');
  await p.evaluate(()=>{
    getAuds()[_leaxHoyRD()]=[{cliente:'Prueba',hora:'--:--',tipo:'Ficticia',estado:'Pendiente'}];
    goPage('audiencias');
  });
  await p.locator('.cal-day.today').press('Enter');
  assert.equal(await p.innerText('[data-reloj-aud]'),'Hora pendiente');
  await p.locator('#modal-ver-aud').getByText('Cerrar').click();
  assert.equal(await p.evaluate(()=>relojAudiencias===null),true);
});

test('Connect · tras perder la respuesta, el reintento conserva borrador, referencia y nonce',async t=>{
  const p = await open(t,390,'/connect');
  await fillConnect(p);
  await p.check('#cn-consent');
  await p.evaluate(() => window.loseFirstReply=true);
  await p.click('#btn-connect-submit');
  await p.waitForSelector('#cn-error');
  assert.equal(await p.isVisible('#connect-success'),false);
  assert.ok(await p.isEnabled('#btn-connect-submit'));
  assert.equal(await p.inputValue('#cn-desc'),story);
  assert.equal(await p.inputValue('#cn-tel'),'809-555-0101');
  const first = await p.evaluate(() => submissions[0]);
  assert.match(first.nonce,/^[a-f0-9]{64}$/);
  await inspectStorage(p,first.id,false);
  await p.click('#btn-connect-submit');
  assert.equal(await submittedRef(p),first.id);
  assert.deepEqual(await p.evaluate(() => submissions),[first,first]);
  await p.click('#ctab-list');
  assert.equal((await p.innerText('#consultations-list')).split(first.id).length,2);
});

test('Connect · retira el seguimiento local después de 30 días', async t=>{
  const p = await open(t,390,'/connect');
  await p.clock.setFixedTime(new Date('2026-10-01T12:00:00Z'));
  await fillConnect(p);
  await p.check('#cn-consent');
  await p.check('#cn-remember');
  await p.click('#btn-connect-submit');
  const ref = await submittedRef(p);
  await inspectStorage(p,ref,true);
  await p.clock.setFixedTime(new Date('2026-11-01T12:00:00Z'));
  await p.reload();
  await p.click('#ctab-list');
  assert.ok(!(await p.innerText('#consultations-list')).includes(ref));
  assert.equal(await p.evaluate(() => calls.length),0);
  await inspectStorage(p,ref,false);
});

test('Connect · el resumen no solicita el hilo, una respuesta perdida conserva el identificador y Escape cierra el seguimiento', async t=>{
  const p=await open(t,390,'/connect');
  await fillConnect(p);
  await p.check('#cn-consent');
  await p.click('#btn-connect-submit');
  const ref=await submittedRef(p);
  await p.evaluate(ref=>{
    window.trackingCalls=[];
    const mensajes=[{autor_tipo:'abogado',mensaje:'Mensaje de prueba <b>texto</b>'}];
    _supa.functions.invoke=async(name,{body})=>{
      if (name!=='leax-connect-portal' || body.consulta_id!==ref || body.token!=='seguimiento-ficticio') return {error:{context:{status:403}}};
      trackingCalls.push({action:body.action,nonce:body.request_nonce});
      const consulta={id:ref,estado:'en_analisis'};
      if(body.action==='summary') return {data:{ok:true,consulta}};
      if(body.action==='message' && trackingCalls.filter(c=>c.action==='message').length===1) {
        mensajes.push({autor_tipo:'cliente',mensaje:body.mensaje});
        return {error:new Error('respuesta perdida')};
      }
      return {data:{ok:true,consulta,mensajes}};
    };
  },ref);
  await p.click('#ctab-list');
  await p.waitForFunction(()=>trackingCalls.length===1);
  assert.deepEqual(await p.evaluate(()=>trackingCalls.map(x=>x.action)),['summary']);
  await p.fill('#track-code','LX-DISTINTA');
  await p.press('#track-code','Enter');
  assert.equal(await p.evaluate(()=>trackingCalls.length),1);
  await p.click('#consultations-list .btn-accent');
  await p.waitForSelector('#pt-thread .conv-msg');
  assert.equal(await p.locator('#pt-thread b').count(),0);
  assert.match(await p.innerText('#pt-thread'),/<b>texto<\/b>/);
  await p.fill('#pt-input','Respuesta ficticia');
  await p.click('#pt-send');
  assert.equal(await p.inputValue('#pt-input'),'Respuesta ficticia');
  await p.click('#pt-send');
  await p.waitForSelector('#pt-thread .cliente');
  const nonces=await p.evaluate(()=>trackingCalls.filter(x=>x.action==='message').map(x=>x.nonce));
  assert.equal(nonces.length,2);
  assert.ok(nonces[0] && nonces[0]===nonces[1]);
  assert.equal(await p.inputValue('#pt-input'),'');
  await p.press('#pt-input','Escape');
  assert.equal(await p.locator('#public-track-modal').count(),0);
  await inspectStorage(p,ref,false);
});

test('Connect · bandeja privada, horario, adjuntos de la consulta y firma temporal',async t=>{
  const p=await open(t,1280,'/app');
  await p.fill('#l-email','profesional@example.test');
  await p.fill('#l-pass','clave-ficticia');
  await p.press('#l-pass','Enter');
  await p.waitForSelector('#page-inicio.active');
  await p.evaluate(()=>{
    const empresa_id=getEmpresaUuid(), id='LX-PRUEBA';
    const ruta=empresa_id+'/connect/'+id+'/prueba.pdf';
    const valido={modulo:'connect',empresa_id,consulta_id:id,storage_path:ruta,nombre_original:'Adjunto ficticio.pdf',mime_type:'application/pdf'};
    const rows={
      consultas:[{id,empresa_id,estado:'consulta_recibida',nombre:'Pilar Ficticia',tipo:'Civil',observaciones:'Horario de contacto: Mañana (8am – 12pm)'},
        {id:'LX-OTRAPRUEBA',empresa_id,estado:'cerrado',nombre:'Cerrada'}],
      consulta_mensajes:[],
      documentos:[valido,{...valido,consulta_id:'LX-OTRA'},{...valido,empresa_id:'B'},{...valido,storage_path:empresa_id+'/connect/LX-OTRA/otra.pdf'}]
    };
    _supa.from=tabla=>({data:rows[tabla] || [],select(){return this;},eq(){return this;},order(){return this;},limit(){return this;}});
    window.firmas=[];
    _supa.storage={from:bucket=>({createSignedUrl(path,seconds){
      firmas.push([bucket,path,seconds]);
      return {data:{signedUrl:_SUPA_URL+'/storage/v1/object/sign/'+bucket+'/'+path+'?token=simulado'}};
    }})};
    goPage('inbox');
  });
  const list=p.locator('#inbox-page-list');
  await list.getByText(/Pilar Ficticia/).waitFor();
  await p.click('#inbox-page-pending');
  assert.equal(await list.locator('article').count(),1);
  assert.match(await list.innerText(),/Mañana/);
  await list.getByRole('button',{name:'Conversación'}).click();
  await p.click('#conv-docs summary');
  await p.waitForSelector('#conv-docs-list button');
  assert.equal(await p.locator('#conv-docs-list button').count(),1);
  assert.equal(await p.evaluate(()=>firmas.length),0);
  await p.click('#conv-docs-list button');
  await p.waitForSelector('#leax-doc-viewer');
  assert.equal(await p.textContent('#leax-doc-title'),'Adjunto ficticio.pdf');
  assert.deepEqual(await p.evaluate(()=>firmas),[['leax-documentos','00000000-0000-4000-8000-00000000000a/connect/LX-PRUEBA/prueba.pdf',60]]);
});

test('Connect · al retirar el archivo no se envía el formulario, incluso con todos los datos completos',async t=>{
  const p=await open(t,320,'/connect');
  await fillConnect(p);
  await p.check('#cn-consent');
  await p.click('.cn-attachment summary');
  await p.setInputFiles('#cn-file',{name:'ejemplo.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 prueba')});
  await p.click('#cn-remove');
  assert.equal(await p.evaluate(()=>calls.length),0);
  assert.equal(await p.inputValue('#cn-desc'),story);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
});
