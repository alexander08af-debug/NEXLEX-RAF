'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { crc32, deflateSync } = require('node:zlib');

const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const assets = ['portada', 'guia', 'privacidad', 'contacto',
  'guia-historia', 'privacidad-historia', 'contacto-historia'].map(name => name + '.png');

// Genera PNG de prueba sin depender de las piezas gráficas ni de servicios de red.
function png(width, height) {
  function chunk(type, data) {
    const result = Buffer.alloc(12 + data.length);
    result.writeUInt32BE(data.length);
    result.write(type, 4);
    data.copy(result, 8);
    result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
    return result;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc((width + 1) * height))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function project(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leax-build-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = name => path.join(dir, name);
  const read = name => fs.readFileSync(file('dist/' + name), 'utf8');
  fs.mkdirSync(file('scripts'));
  fs.mkdirSync(file('media'));
  fs.copyFileSync(path.join(root, 'scripts/build.cjs'), file('scripts/build.cjs'));
  fs.writeFileSync(file('index.html'), app);
  assets.forEach((name, i) => {
    fs.writeFileSync(file('media/' + name), i ? png(2, i) : png(1200, 630));
  });

  const generate = require(file('scripts/build.cjs'));
  function build(env = {}, expectFailure = false) {
    if (expectFailure) {
      let message;
      assert.throws(() => generate(env), error => {
        message = error.message;
        return true;
      });
      return message;
    }
    generate(env);
    return { app: read('index.html'), connect: read('connect/index.html') };
  }
  return { file, build, read };
}

function meta(html, key) {
  const tags = [...html.split('</head>')[0].matchAll(/<meta [^>]*?(?:property|name)="([^"]+)"\s+content="([^"]*)">/gi)];
  const matches = tags.filter(tag => tag[1] === key);
  assert.equal(matches.length, 1, 'Se esperaba una única etiqueta ' + key);
  return matches[0][2];
}

test('Build · /connect muestra la ficha de LEAX Connect sin modificar scripts ni la aplicación general', t => {
  const { build } = project(t);
  const origin = 'https://consulta.example.org';
  const pages = build({
    LEAX_PUBLIC_ORIGIN: 'https://CONSULTA.example.org/',
    VERCEL_PROJECT_PRODUCTION_URL: 'otra.example.org',
    VERCEL_URL: 'previa.vercel.app',
    PRIVATE_VALUE: 'valor-no-publicable',
  });
  const originTag = '<meta id="leax-public-origin" name="leax-public-origin" content="' + origin + '">';
  for (const html of Object.values(pages)) {
    assert.doesNotMatch(html, /dev-banner|<div[^>]*>LEAX \| SJT · Pruebas<\/div>/);
    assert.equal(meta(html, 'leax-public-origin'), origin);
    assert.ok(html.includes(originTag));
    assert.ok(html.indexOf(originTag) < html.indexOf('<script'));
    assert.doesNotMatch(html, /valor-no-publicable|otra\.example\.org|previa\.vercel\.app/);
  }
  assert.equal(pages.app.replace('\n' + originTag, ''), app);
  const { connect } = pages;
  const scripts = html => html.match(/<script\b[\s\S]*?<\/script>/gi);
  assert.deepEqual(scripts(connect), scripts(app));
  assert.equal(connect.slice(connect.indexOf('<body')), app.slice(app.indexOf('<body')));

  const title = 'LEAX Connect | Consultas jurídicas en línea';
  const description = 'Describe tu situación en privado. LEAX revisará tu solicitud para identificar al profesional adecuado en República Dominicana.';
  assert.ok(connect.includes('<title>' + title + '</title>'));
  assert.equal(meta(connect, 'description'), description);
  assert.deepEqual(connect.match(/<link rel="canonical"[^>]*>/g), ['<link rel="canonical" href="' + origin + '/connect">']);
  assert.equal(meta(connect, 'og:url'), origin + '/connect');
  assert.equal(meta(connect, 'og:site_name'), 'LEAX Connect');
  assert.equal(meta(connect, 'og:type'), 'website');
  assert.equal(meta(connect, 'og:locale'), 'es_DO');
  assert.equal(meta(connect, 'og:image:type'), 'image/png');
  assert.equal(meta(connect, 'og:image:width'), '1200');
  assert.equal(meta(connect, 'og:image:height'), '630');
  assert.equal(meta(connect, 'og:image:secure_url'), origin + '/media/portada.png');
  assert.equal(meta(connect, 'twitter:card'), 'summary_large_image');
  for (const platform of ['og', 'twitter']) {
    assert.equal(meta(connect, platform + ':title'), title);
    assert.equal(meta(connect, platform + ':description'), description);
    assert.equal(meta(connect, platform + ':image'), origin + '/media/portada.png');
    assert.equal(meta(connect, platform + ':image:alt'), 'LEAX Connect, consultas jurídicas en línea en República Dominicana');
  }
});

test('Build · prefiere el dominio de producción y permite desarrollo local sin inventar URLs', t => {
  const { build } = project(t);
  const preview = { VERCEL: '1', VERCEL_URL: 'demo-preview.vercel.app' };
  const prod = build({ ...preview, VERCEL_PROJECT_PRODUCTION_URL: 'consulta.example.org' });
  assert.equal(meta(prod.connect, 'og:url'), 'https://consulta.example.org/connect');
  assert.equal(meta(build(preview).connect, 'og:url'), 'https://demo-preview.vercel.app/connect');
  const offline = build();
  assert.equal(meta(offline.app, 'leax-public-origin'), '');
  assert.equal(meta(offline.connect, 'leax-public-origin'), '');
  assert.doesNotMatch(offline.connect.split('</head>')[0], /rel="canonical"|property="og:(?:url|image)|name="twitter:image/);
  assert.match(build({ VERCEL: '1' }, true), /LEAX_PUBLIC_ORIGIN/);
});

test('Build · rechaza orígenes inseguros sin filtrar variables ni sustituir la configuración elegida', t => {
  const { build } = project(t);
  for (const origin of [
    'http://no-seguro.example.org', 'https://usuario:privado@example.org', 'https://127.0.0.1',
    'https://localhost', 'https://example.org:8080', 'https://example.org/subruta',
    'https://example.org/?consulta=privada', 'https://example.org#fragmento',
    'https://example.org"><script>alert(1)</script>', 'https://example.org\nmalicioso',
  ]) {
    const error = build({ LEAX_PUBLIC_ORIGIN: origin, VERCEL_URL: 'preview.vercel.app' }, true);
    assert.match(error, /Dominio público inválido/);
    assert.ok(!error.includes(origin));
  }
  assert.match(build({ VERCEL_URL: 'preview.vercel.app?x' }, true), /Dominio público inválido/);
  assert.match(build({ VERCEL_PROJECT_PRODUCTION_URL: 'falso@host.test' }, true), /Dominio público inválido/);
});

test('Build · sólo distribuye los dos HTML y las siete piezas PNG validadas', t => {
  const { file, build, read } = project(t);
  fs.writeFileSync(file('media/borrador.png'), 'no publicar');
  fs.writeFileSync(file('media/.env'), 'privado');
  fs.mkdirSync(file('dist'));
  fs.writeFileSync(file('dist/obsoleto.html'), 'anterior');
  const previous = build();
  assert.deepEqual(fs.readdirSync(file('dist')).sort(), ['connect', 'index.html', 'media']);
  assert.deepEqual(fs.readdirSync(file('dist/connect')), ['index.html']);
  assert.deepEqual(fs.readdirSync(file('dist/media')).sort(), assets.slice().sort());
  for (const asset of assets) {
    assert.deepEqual(fs.readFileSync(file('dist/media/' + asset)), fs.readFileSync(file('media/' + asset)));
  }
  fs.writeFileSync(file('media/portada.png'), png(1199, 630));
  assert.match(build({}, true), /1200 × 630/);
  assert.equal(read('connect/index.html'), previous.connect);
  fs.writeFileSync(file('media/portada.png'), png(1200, 630));
  fs.writeFileSync(file('media/guia.png'), '<svg/>');
  assert.match(build({}, true), /Cabecera PNG inválida/);
  fs.unlinkSync(file('media/guia.png'));
  fs.symlinkSync('contacto.png', file('media/guia.png'));
  assert.match(build({}, true), /archivo regular/);
});
