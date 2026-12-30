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
            if (window.testRole) {
              user.id = profile.user_id = '00000000-0000-4000-8000-000000000001';
              profile.rol = window.testRole;
              localStorage.setItem('nexlex_onboarding_v1_' + user.id, '{"completed":true}');
            }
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
        async rpc(name, params) {
          log.push(['rpc',name,params]);
          return {data:[]};
        },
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
              (window.publicBodies ||= []).push(structuredClone(body));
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

async function open(t, width, route, {campaign=false}={}) {
  const context = await browser.newContext({
    offline:true, serviceWorkers:'block', viewport:{width,height:844}, isMobile:width<600, hasTouch:width<600
  });
  const unexpected = [];
  await context.route('**/*', request => {
    const url = new URL(request.request().url());
    if (url.origin === origin && request.request().resourceType()==='document')
      return request.fulfill({headers,contentType:'text/html; charset=utf-8',body:html});
    if (url.origin === origin && /^\/media\/(?:portada|(?:guia|privacidad|contacto)(?:-historia)?)\.png$/.test(url.pathname) && !url.search) {
      const file = path.join(__dirname,'..',url.pathname);
      if (fs.existsSync(file)) return request.fulfill({path:file,contentType:'image/png'});
      unexpected.push(url.pathname);
      return request.abort();
    }
    if (campaign) {
      const kind = request.request().resourceType();
      const asset = (kind === 'script' && ['cdn.jsdelivr.net','cdnjs.cloudflare.com'].includes(url.hostname)) ||
        (kind === 'stylesheet' && url.hostname==='fonts.googleapis.com') ||
        (kind === 'font' && url.hostname==='fonts.gstatic.com');
      if (!asset || /fbclid|utm_|click-ficticio|detalle-ficticio/i.test(url.href)) unexpected.push([kind,url.origin]);
    }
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
      consultas:[{id,empresa_id,profesional_asignado_id:SESSION.authUserId,estado:'consulta_recibida',nombre:'Pilar Ficticia',tipo:'Civil',observaciones:'Horario de contacto: Mañana (8am – 12pm)'},
        {id:'LX-OTRAPRUEBA',empresa_id,profesional_asignado_id:SESSION.authUserId,estado:'cerrado',nombre:'Cerrada'}],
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

const campaignQuery = 'utm_source=facebook&utm_campaign=privacidad&fbclid=click-ficticio&utm_content=detalle-ficticio';
const trackingExtras = /fbclid|utm_|click-ficticio|detalle-ficticio/i;

async function noCampaignStorage(p) {
  assert.deepEqual(await p.context().cookies(),[]);
  const data = await p.evaluate(() => JSON.stringify([localStorage,sessionStorage,history.state]));
  assert.doesNotMatch(data,trackingExtras);
  assert.doesNotMatch(data,/facebook|instagram|privacidad|difusion/i);
}

test('Difusión · consentimiento separado, atribución mínima una sola vez y sin rastreo', async t=>{
  const p = await open(t,390,'/connect?' + campaignQuery,{campaign:true});
  await p.waitForSelector('#cn-measure');
  assert.equal(p.url(),origin+'/connect');
  assert.equal(await p.isChecked('#cn-measure'),false);
  assert.equal(await p.isVisible('#cn-campaign-open'),false);
  assert.equal(await p.isVisible('#cn-specialties-open'),false);
  await p.evaluate(() => document.getElementById('cn-campaign-open')?.click());
  assert.equal(await p.isVisible('#cn-campaign'),false);
  assert.equal(await p.evaluate(() => calls.length),0);
  await noCampaignStorage(p);
  await fillConnect(p);
  await p.check('#cn-measure');
  await p.check('#cn-remember');
  await p.click('#btn-connect-submit');
  assert.equal(await p.evaluate(() => calls.length),0,'Medición y contacto requieren decisiones separadas');
  await p.check('#cn-consent');
  await p.click('#btn-connect-submit');
  const first=await submittedRef(p);
  const body=await p.evaluate(() => publicBodies[0]);
  assert.deepEqual(body.difusion,{canal:'facebook',pieza:'privacidad'});
  assert.doesNotMatch(JSON.stringify(body),trackingExtras);
  await inspectStorage(p,first,true);
  await noCampaignStorage(p);

  await p.locator('#connect-success').getByRole('button',{name:'Nueva consulta'}).click();
  assert.equal(await p.isVisible('#cn-measure'),false);
  await fillConnect(p);
  await p.check('#cn-consent');
  await p.click('#btn-connect-submit');
  assert.notEqual(await submittedRef(p),first);
  const second=await p.evaluate(() => publicBodies[1]);
  assert.equal(second.difusion ?? null,null);
  assert.doesNotMatch(JSON.stringify(second),/facebook|privacidad|fbclid|utm_/i);
  await noCampaignStorage(p);
});

test('Difusión · enlaces válidos sin permiso de medición no comparten la campaña',async t=>{
  const p=await open(t,1280,'/connect?' + campaignQuery,{campaign:true});
  await p.waitForSelector('#cn-measure');
  await fillConnect(p);
  await p.check('#cn-consent');
  await p.click('#btn-connect-submit');
  await submittedRef(p);
  const body=await p.evaluate(() => publicBodies[0]);
  assert.equal(body.difusion ?? null,null);
  assert.doesNotMatch(JSON.stringify(body),/facebook|privacidad|fbclid|utm_/i);
  await noCampaignStorage(p);
});

test('Difusión · lista de canales y piezas, entradas incompletas y rutas protegidas',async t=>{
  const p=await open(t,390,'/connect',{campaign:true});
  for(const [query,valid] of [
    ['utm_source=instagram&utm_campaign=guia',true],
    ['utm_source=whatsapp&utm_campaign=contacto',true],
    ['utm_source=web&utm_campaign=privacidad',true],
    ['utm_source=facebook',false],
    ['utm_source=facebook&utm_source=web&utm_campaign=guia',false],
    ['utm_source=facebook&utm_campaign=guia&utm_campaign=contacto',false],
    ['utm_campaign=guia',false],
    ['utm_source=desconocido&utm_campaign=contacto',false],
    ['utm_source=web&utm_campaign=desconocida',false],
    ['utm_source=web&utm_campaign=guia&utm_id=00',false],
    ['utm_source=web&utm_campaign=guia&utm_id=04&utm_id=05',false],
    ['utm_source=%3Ciframe%3E&utm_campaign=privacidad',false],
  ]) {
    await p.goto(origin+'/connect?'+query);
    await p.waitForSelector('#cn-nombre');
    assert.equal(p.url(),origin+'/connect');
    assert.equal(await p.isVisible('#cn-measure'),valid,query);
    if (valid) assert.equal(await p.isChecked('#cn-measure'),false);
    assert.equal(await p.evaluate(() => calls.length),0);
  }
  await p.goto(origin+'/app?reset=1&'+campaignQuery);
  await p.waitForSelector('#leax-recovery-email');
  assert.equal(await p.evaluate(() => authOptions.detectSessionInUrl),true);
  assert.equal(await p.isVisible('#cn-measure'),false);
  await p.goto(origin+'/?portal=1&'+campaignQuery);
  await p.waitForSelector('#cp-email');
  assert.equal(await p.isVisible('#main-app'),false);
  assert.equal(await p.isVisible('#cn-measure'),false);
  await noCampaignStorage(p);
});

async function openOffice(t, width, role) {
  const p=await open(t,width,'/app',{campaign:true});
  await p.evaluate(role=>window.testRole=role,role);
  await p.fill('#l-email','profesional@example.test');
  await p.fill('#l-pass','clave-ficticia');
  await p.press('#l-pass','Enter');
  await p.waitForSelector('#page-inicio.active');
  return p;
}

for(const width of [1280,390]) test('Difusión ' + width + ' · enlace y texto de LEAX, inserción segura y métricas del mes dominicano',async t=>{
  const p=await openOffice(t,width,'admin');
  // En Santo Domingo aún es 31 de diciembre.
  await p.clock.setFixedTime(new Date('2027-01-01T02:00:00Z'));
  await p.evaluate(()=>{
    window.metricRequests=[];
    const original = _supa.rpc;
    _supa.rpc=async(name,params)=>{
      if(name!=='leax_connect_estadisticas') return original(name,params);
      metricRequests.push({name,params});
      return {data:{mes:'2026-12-01',recibidas:8,convertidas:2,anuncios:[
        {mes:'2026-12-01',canal:'facebook',pieza:'guia',campana:'04',total:3},
        {mes:'2026-11-01',canal:'web',pieza:'contacto',total:817},
        {mes:'2027-01-01',canal:'instagram',pieza:'privacidad',total:919}
      ]}};
    };
    goPage('inbox');
  });
  await p.click('#page-inbox #cn-campaign-open');
  const panel=p.locator('#cn-campaign');
  await panel.waitFor();
  assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  const insights=p.locator('#cn-insights');
  await p.waitForFunction(()=>/\b3\b/.test(document.getElementById('cn-insights')?.innerText || ''));
  assert.deepEqual(await p.evaluate(()=>metricRequests),[{
    name:'leax_connect_estadisticas',params:{p_empresa_id:'00000000-0000-4000-8000-00000000000a'}
  }]);
  assert.match(await insights.innerText(),/facebook/i);
  assert.match(await insights.innerText(),/25\s*%/);
  assert.match(await insights.innerText(),/04/);
  assert.equal(await p.inputValue('#cn-campaign-code'),'');
  assert.doesNotMatch(await insights.innerText(),/817|919/);
  await p.selectOption('#cn-channel','facebook');
  for(const piece of ['guia','contacto','privacidad']) {
    await p.selectOption('#cn-piece',piece);
    const preview=p.locator('#cn-preview');
    await preview.evaluate(el=>el.decode());
    assert.equal(await preview.getAttribute('src'),'/media/'+piece+'.png');
    assert.equal(await p.getAttribute('#cn-feed','href'),'/media/'+piece+'.png');
    assert.equal(await p.getAttribute('#cn-story','href'),'/media/'+piece+'-historia.png');
  }
  assert.equal(await p.isVisible('#cn-embed'),false);
  for (const channel of ['facebook','web']) {
    await p.selectOption('#cn-channel',channel);
    const link=await p.inputValue('#cn-link');
    const url=new URL(link);
    assert.equal(url.origin+url.pathname,origin+'/connect');
    assert.equal(url.hash,'');
    assert.equal(url.searchParams.size,2);
    assert.equal(url.searchParams.get('utm_source'),channel);
    assert.equal(url.searchParams.get('utm_campaign'),'privacidad');
    for (const selector of ['#cn-link','#cn-copy',...(channel==='web'?['#cn-embed']:[])]) {
      assert.equal(await p.isVisible(selector),true);
      assert.equal(await p.locator(selector).evaluate(el=>el.readOnly),true);
      const content=await p.inputValue(selector);
      assert.ok(content.trim());
      assert.doesNotMatch(content,/iframe|<script|@example\.test|00000000-0000|Alba Simulada|profesional-prueba|fbclid|utm_content/i);
    }
  }
  await p.selectOption('#cn-campaign-code','04');
  const coded = new URL(await p.inputValue('#cn-link'));
  assert.equal(coded.searchParams.get('utm_id'),'04');
  assert.equal(coded.searchParams.size,3);
  const embed=await p.inputValue('#cn-embed');
  assert.ok(embed.replaceAll('&amp;','&').includes(await p.inputValue('#cn-link')));
  assert.equal(await panel.locator('iframe,script').count(),0);
  await p.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
});

const officeId='00000000-0000-4000-8000-00000000000a';
const ownId='00000000-0000-4000-8000-000000000001';
const colleagueId='00000000-0000-4000-8000-000000000002';

async function openAssignments(t, role, {office,submission}={}) {
  const p=office || await openOffice(t,1280,role);
  await p.evaluate(({officeId,ownId,colleagueId,submission})=>{
    // Las filas fuera de alcance comprueban la vista defensiva. RLS requiere pruebas separadas.
    const base={empresa_id:officeId,estado:'consulta_recibida',tipo:'Civil',leida:false,
      provincia:'Duarte',urgencia:'normal',decision:'pendiente',
      fecha_creacion:'2026-12-01T12:00:00Z',profesional_asignado_id:null,abogado_asignado:'Sin asignar'};
    const rows=[
      {...base,id:'LX-PRUEBA',nombre:'Paula Disponible'},
      {...base,id:'LX-SEGUNDA',nombre:'Samuel Pendiente',tipo:'Laboral'},
      {...base,id:'LX-TERCERA',nombre:'Marcela Asignada',tipo:'Penal',estado:'asignado',
        profesional_asignado_id:ownId,abogado_asignado:'Alba Simulada'},
      {...base,id:'LX-CUARTA',nombre:'Elena Derivada',estado:'en_analisis',
        profesional_asignado_id:colleagueId,abogado_asignado:'Andrea Ficticia'},
      {...base,id:'LX-QUINTA',nombre:'Camila Cerrada',estado:'cerrado'},
      {...base,id:'LX-AJENA',nombre:'Otra Oficina',empresa_id:'00000000-0000-4000-8000-00000000000b'}
    ];
    if (submission) {
      const {id,nombre,provincia,urgencia,tipo,descripcion,telefono}=submission;
      rows.push({...base,id,nombre,provincia,urgencia,tipo,descripcion,telefono});
      rows.push({...base,id:'LX-INCIDENTE',nombre:'Urgencia distinta',provincia});
      rows.push({...base,id:'LX-OTROORIGEN',nombre:'Provincia distinta',urgencia});
    }
    window.officeRows = rows;
    const staff=[{user_id:ownId,nombre:'Alba Simulada',especialidades:[]},
      {user_id:colleagueId,nombre:'Andrea Ficticia',especialidades:['Civil']}];
    window.assignments=[];
    window.decisions=[];
    window.specialtyUpdates=[];
    const from=_supa.from.bind(_supa);
    _supa.from=table=>{
      const query=from(table);
      if (table==='consultas') query.data=structuredClone(rows);
      return query;
    };
    const original=_supa.rpc.bind(_supa);
    _supa.rpc=async(name,params)=>{
      if(name==='leax_connect_profesionales') return {data:structuredClone(staff)};
      if(name==='leax_connect_especialidades') {
        specialtyUpdates.push(params);
        const target=staff.find(person=>person.user_id===params.p_profesional_id);
        if(params.p_empresa_id!==officeId || !target) return {error:new Error('Oficina incorrecta')};
        target.especialidades=[...params.p_especialidades];
        return {data:target.especialidades};
      }
      if(name==='leax_connect_decidir') {
        decisions.push(params);
        const row=rows.find(item=>item.id===params.p_consulta_id && item.empresa_id===params.p_empresa_id);
        if (!row) return {error:new Error('No disponible')};
        row.decision=params.p_decision;
        if (row.decision!=='aceptada') row.estado='cerrado';
        return {data:structuredClone(row)};
      }
      if(name!=='leax_connect_asignar') return original(name,params);
      assignments.push(params);
      const row=rows.find(item=>item.id===params.p_consulta_id);
      const target=staff.find(user=>user.user_id===params.p_profesional_id);
      if (!row || !target || row.empresa_id!==params.p_empresa_id ||
          row.profesional_asignado_id!==params.p_asignado_anterior) return {error:new Error('Conflicto')};
      Object.assign(row,{profesional_asignado_id:target.user_id,abogado_asignado:target.nombre,
        fecha_asignacion:'2026-12-12T13:00:00Z',leida:true,estado:'asignado'});
      return {data:structuredClone(row)};
    };
  },{officeId,ownId,colleagueId,submission});
  if (office) await p.tap('#inbox-page-refresh');
  else await p.evaluate(()=>goPage('inbox'));
  return p;
}

test('Bandeja · selección por materia, toma y reasignación con rol administrador',async t=>{
  const p=await openAssignments(t,'admin');
  const list=p.locator('#inbox-page-list');
  const available=list.locator('article').filter({hasText:'Paula Disponible'});
  await available.waitFor();
  assert.doesNotMatch(await list.innerText(),/Otra Oficina/);
  const closed=list.locator('article').filter({hasText:'Camila Cerrada'});
  assert.equal(await closed.getByRole('button',{name:'Tomar consulta'}).count(),0);
  await p.selectOption('#inbox-page-disposicion','pendientes');
  assert.equal(await list.locator('article').count(),2);
  await p.selectOption('#inbox-page-materia','Civil');
  assert.equal(await list.locator('article').count(),1);
  p.once('dialog',d=>d.accept());
  await available.getByRole('button',{name:'Tomar consulta'}).click();
  await available.waitFor({state:'hidden'});
  await p.selectOption('#inbox-page-disposicion','mias');
  await available.waitFor();
  assert.match(await available.innerText(),/Alba Simulada/);
  assert.deepEqual(await p.evaluate(()=>assignments),[{
    p_empresa_id:officeId,p_consulta_id:'LX-PRUEBA',p_profesional_id:ownId,p_asignado_anterior:null
  }]);
  await available.locator('details summary').click();
  await p.selectOption('#page-reassign-LX-PRUEBA',colleagueId);
  p.once('dialog',d=>d.accept());
  await available.getByRole('button',{name:'Reasignar',exact:true}).click();
  await available.waitFor({state:'hidden'});
  await p.selectOption('#inbox-page-disposicion','asignadas');
  await available.waitFor();
  assert.match(await available.innerText(),/Andrea Ficticia/);
  assert.deepEqual(await p.evaluate(()=>assignments.slice(1)),[{
    p_empresa_id:officeId,p_consulta_id:'LX-PRUEBA',p_profesional_id:colleagueId,p_asignado_anterior:ownId
  }]);
});

test('Bandeja · abogado solo ve sus consultas sin controles de asignación ni difusión',async t=>{
  const p=await openAssignments(t,'abogado');
  const list=p.locator('#inbox-page-list');
  await list.getByText(/Marcela Asignada/).first().waitFor();
  assert.equal(await list.locator('article').count(),1);
  assert.doesNotMatch(await list.innerText(),/Disponible|Samuel|Elena|Camila|Otra Oficina/);
  assert.equal(await list.locator('select[id^="page-reassign-"]').count(),0);
  assert.equal(await list.getByRole('button',{name:'Tomar consulta'}).count(),0);
  assert.equal(await list.locator('.inbox-decisions').count(),0);
  assert.equal(await p.isVisible('#cn-campaign-open'),false);
  assert.equal(await p.isVisible('#cn-specialties-open'),false);
  await p.evaluate(()=>document.getElementById('cn-campaign-open')?.click());
  assert.equal(await p.isVisible('#cn-campaign'),false);
  assert.equal(await p.evaluate(()=>calls.some(c=>c[1]==='leax_connect_estadisticas')),false);
  assert.deepEqual(await p.evaluate(()=>assignments),[]);
});


test('Bandeja móvil · acceso y filtros al alcance de la pantalla',async t=>{
  const p=await openOffice(t,390,'admin');
  await p.tap('#nav-inbox');
  await p.waitForSelector('#page-inbox.active');
  const filters=p.locator('#page-inbox .inbox-tools');
  const misplaced=await filters.locator('select:visible,button:visible').evaluateAll(nodes=>nodes.filter(el=>{
    const box=el.getBoundingClientRect();
    return box.left < -1 || box.right > innerWidth+1 || box.width < 24 || box.height < 24;
  }).map(el=>el.id || el.textContent));
  assert.deepEqual(misplaced,[],'El usuario debe poder pulsar los filtros desde su teléfono');
});

test('Bandeja · rechazar y archivar cierran sin convertir ni permitir nuevos envíos',async t=>{
  const p=await openAssignments(t,'admin');
  const list=p.locator('#inbox-page-list');
  for (const [name,action,decision] of [
    ['Paula Disponible','Rechazar','rechazada'],
    ['Samuel Pendiente','Archivar','archivada']
  ]) {
    const row=list.locator('article').filter({hasText:name});
    p.once('dialog',dialog=>dialog.accept());
    await row.getByRole('button',{name:action,exact:true}).click();
    await p.selectOption('#inbox-page-decision',decision);
    await row.waitFor();
    assert.equal(await list.locator('article').count(),1);
    assert.equal(await row.getByLabel('Estado de la consulta').inputValue(),'cerrado');
    assert.equal(await row.getByLabel('Estado de la consulta').isDisabled(),true);
    assert.equal(await row.getByRole('button',{name:/Asignar|Tomar consulta|Convertir/}).count(),0);
    await row.getByRole('button',{name:'Conversación'}).click();
    await p.waitForSelector('#modal-conversacion.open');
    const send=p.locator('#modal-conversacion .conv-input-wrap .btn');
    assert.ok(await send.isHidden() || await send.isDisabled());
    await p.click('#modal-conversacion .close-btn');
    await p.selectOption('#inbox-page-decision','');
  }
});

test('LEAX móvil · anuncio, consulta prioritaria, asignación, respuesta y expediente',async t=>{
  const office=await openOffice(t,390,'admin');
  await office.tap('#nav-inbox');
  await office.tap('#cn-campaign-open');
  await office.selectOption('#cn-channel','facebook');
  await office.selectOption('#cn-piece','privacidad');
  await office.selectOption('#cn-campaign-code','04');
  const link=new URL(await office.inputValue('#cn-link'));
  assert.equal(link.pathname,'/connect');
  assert.equal(link.searchParams.get('utm_id'),'04');
  await office.locator('#cn-campaign').getByRole('button',{name:'Cerrar',exact:true}).tap();

  // Contexto limpio para el solicitante. Solo el cuerpo enviado conecta ambas sesiones.
  const client=await open(t,390,link.pathname+link.search,{campaign:true});
  await fillConnect(client);
  await client.selectOption('#cn-urgencia','prioritaria');
  await client.check('#cn-consent');
  await client.check('#cn-measure');
  await client.tap('#btn-connect-submit');
  const id=await submittedRef(client);
  const submission=await client.evaluate(()=>publicBodies[0]);
  assert.equal(submission.id,id);
  assert.equal(submission.urgencia,'prioritaria');
  assert.deepEqual(submission.difusion,{canal:'facebook',pieza:'privacidad',campana:'04'});
  await noCampaignStorage(client);

  await openAssignments(t,'admin',{office,submission});
  await office.evaluate(id=>{
    const row=officeRows.find(item=>item.id===id);
    const state={consulta_mensajes:[],clientes:[],casos:[]};
    window.outbox=[];
    window.conversions=[];
    const from=_supa.from.bind(_supa);
    _supa.from=table=>{
      const query=from(table);
      if (state[table]) query.data=structuredClone(state[table]);
      if (table==='consultas') query.update=fields=>{
        const filters={};
        return {
          eq(key,value){ filters[key]=value; return this; },
          select(){ return this; },
          async single(){
            if (filters.id!==id || filters.empresa_id!==row.empresa_id) return {error:new Error('Fuera de alcance')};
            Object.assign(row,fields);
            return {data:{id,empresa_id:row.empresa_id}};
          }
        };
      };
      return query;
    };
    const invoke=_supa.functions.invoke.bind(_supa.functions);
    _supa.functions.invoke=async(name,options)=>{
      if (name!=='leax-consulta-message') return invoke(name,options);
      const {body}=options;
      const duplicate=outbox.some(a=>a.request_nonce===body.request_nonce);
      outbox.push(structuredClone(body));
      if (!duplicate) {
        state.consulta_mensajes.push({empresa_id:row.empresa_id,consulta_id:id,autor_tipo:'abogado',
          mensaje:body.mensaje,created_at:'2026-12-12T14:00:00Z'});
        // Se guardó el mensaje pero no llegó la confirmación.
        return {error:new Error('Respuesta perdida')};
      }
      return {data:{ok:true,canal:body.canal,duplicate,email_sent:false,email_provider:'none'}};
    };
    const rpc=_supa.rpc.bind(_supa);
    _supa.rpc=async(name,params)=>{
      if (name!=='leax_convertir_consulta_atomica') return rpc(name,params);
      conversions.push(params);
      if (row.estado!=='contratado' || row.decision!=='aceptada' || row.id!==params.p_consulta_id ||
          row.empresa_id!==params.p_empresa_id) return {error:new Error('Conversión no válida')};
      const shared={empresa_id:row.empresa_id,origen_connect_id:id};
      const cliente={...shared,id:'CLI-TEST',nombre:row.nombre,abogado_responsable_user_id:row.profesional_asignado_id};
      const caso={...shared,id:'CAS-TEST',cliente_id:cliente.id,materia:row.tipo,estado:'activo',
        abogado:row.abogado_asignado,abogado_user_id:row.profesional_asignado_id};
      state.clientes=[cliente];
      state.casos=[caso];
      Object.assign(row,{convertida_en_caso:true,cliente_id:cliente.id,caso_id:caso.id});
      return {data:{cliente,caso,ya_convertida:false}};
    };
  },id);
  const list=office.locator('#inbox-page-list');
  const card=list.locator('article').filter({hasText:id});
  await card.waitFor();
  await office.selectOption('#inbox-page-provincia','Santiago');
  assert.equal(await list.locator('article').count(),2);
  await office.selectOption('#inbox-page-urgencia','prioritaria');
  await office.selectOption('#inbox-page-decision','pendiente');
  assert.equal(await list.locator('article').count(),1);
  assert.match(await card.locator('.inbox-meta').innerText(),/Prioritaria/);
  assert.equal(await office.locator('#inbox-page-body').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await card.locator('.inbox-secondary summary').tap();
  const team=card.getByLabel('Profesional de la oficina');
  assert.match(await team.locator('option').filter({hasText:'Andrea Ficticia'}).innerText(),/Civil/);
  await team.selectOption(colleagueId);
  office.once('dialog',dialog=>dialog.accept());
  await card.getByRole('button',{name:'Asignar',exact:true}).tap();
  assert.deepEqual(await office.evaluate(()=>assignments),[
    {p_empresa_id:officeId,p_consulta_id:id,p_profesional_id:colleagueId,p_asignado_anterior:null}
  ]);
  office.once('dialog',dialog=>dialog.accept());
  await card.getByRole('button',{name:'Aceptar consulta'}).tap();
  await office.selectOption('#inbox-page-decision','aceptada');
  assert.deepEqual(await office.evaluate(()=>decisions),[
    {p_empresa_id:officeId,p_consulta_id:id,p_decision:'aceptada'}
  ]);
  assert.equal(await card.getByLabel('Estado de la consulta').inputValue(),'asignado');
  assert.equal(await card.getByRole('button',{name:'Convertir en caso'}).count(),0);
  await card.getByRole('button',{name:'Conversación'}).tap();
  await office.selectOption('#conv-canal-sel','portal');
  const reply='Confirmamos la recepción de su solicitud.';
  await office.fill('#conv-input',reply);
  const send=office.locator('#modal-conversacion .conv-input-wrap .btn');
  await send.tap();
  assert.equal(await office.inputValue('#conv-input'),reply);
  await send.tap();
  await office.locator('#conv-thread').getByText(reply).waitFor();
  const messages=await office.evaluate(()=>outbox);
  assert.equal(messages.length,2);
  assert.equal(messages[0].consulta_id,id);
  assert.equal(messages[0].canal,'portal');
  assert.match(messages[0].request_nonce,/^[a-f0-9]{64}$/);
  assert.deepEqual(messages[0],messages[1]);
  assert.equal(await office.locator('#conv-thread .conv-msg').count(),1);
  await office.tap('#modal-conversacion .close-btn');
  office.once('dialog',dialog=>dialog.accept());
  await card.getByLabel('Estado de la consulta').selectOption('contratado');
  await card.getByRole('button',{name:'Convertir en caso'}).tap();
  await office.waitForSelector('#modal-caso-ws');
  assert.match(await office.innerText('#modal-caso-ws'),/Andrea Ficticia/);
  assert.deepEqual(await office.evaluate(()=>conversions),[{p_empresa_id:officeId,p_consulta_id:id}]);
  const stored=await office.evaluate(()=>getGestionCasos().map(c=>[c.id,c.origenConnectId,c.abogadoUserId]));
  assert.deepEqual(stored,[['CAS-TEST',id,colleagueId]]);
});


test('Bandeja · el administrador guarda especialidades de un profesional de su oficina',async t=>{
  const p=await openAssignments(t,'admin');
  const panel=p.locator('#cn-specialties');
  await p.click('#cn-specialties-open');
  await panel.waitFor();
  await p.selectOption('#cn-professional',colleagueId);
  const civil=panel.locator('input[type=checkbox][value=Civil]');
  const penal=panel.locator('input[type=checkbox][value=Penal]');
  assert.equal(await civil.isChecked(),true);
  assert.equal(await penal.isChecked(),false);
  await civil.uncheck();
  await penal.check();
  await p.click('#cn-save-specialties');
  assert.deepEqual(await p.evaluate(()=>specialtyUpdates),[{
    p_empresa_id:officeId,p_profesional_id:colleagueId,p_especialidades:['Penal']
  }]);
  if (await panel.isVisible()) await p.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
  await p.click('#inbox-page-refresh');
  const assigned=p.locator('#page-reassign-LX-PRUEBA option').filter({hasText:'Andrea Ficticia'});
  assert.match(await assigned.textContent(),/Penal/);
  assert.doesNotMatch(await assigned.textContent(),/Civil/);
});
