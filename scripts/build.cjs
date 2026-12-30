'use strict';

// Generación estática. Sólo se publican el HTML, las siete piezas y los
// valores validados de la configuración pública de LEAX.
const fs = require('node:fs');
const path = require('node:path');
const { domainToASCII } = require('node:url');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');
const files = [
  'portada.png', 'guia.png', 'privacidad.png', 'contacto.png',
  'guia-historia.png', 'privacidad-historia.png', 'contacto-historia.png',
];
const title = 'LEAX Connect | Consultas jurídicas en línea';
const description = 'Describe tu situación en privado. LEAX revisará tu solicitud para identificar al profesional adecuado en República Dominicana.';
const coverAlt = 'LEAX Connect, consultas jurídicas en línea en República Dominicana';

function validHost(host) {
  const labels = host.split('.');
  return host.length <= 253 && labels.length > 1 && domainToASCII(host) === host &&
    !['localhost', 'local', 'internal', 'lan', 'home'].includes(labels.at(-1)) &&
    /^[a-z]{2,}$|^xn--[a-z0-9-]+$/.test(labels.at(-1)) &&
    labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function publicOrigin(env) {
  // Las variables de Vercel contienen el nombre de host sin protocolo.
  // Un origen explícito incorrecto nunca se sustituye por una URL de preview.
  for (const key of ['LEAX_PUBLIC_ORIGIN', 'VERCEL_PROJECT_PRODUCTION_URL', 'VERCEL_URL']) {
    const raw = env[key];
    if (!raw) continue;
    const match = key === 'LEAX_PUBLIC_ORIGIN'
      ? /^https:\/\/([a-z0-9.-]+)(?::443)?\/?$/i.exec(raw)
      : /^([a-z0-9.-]+)$/i.exec(raw);
    const host = match?.[1].toLowerCase();
    if (!host || !validHost(host)) throw new Error('Dominio público inválido en ' + key);
    return 'https://' + host;
  }
  if (env.VERCEL === '1' || env.VERCEL_ENV || env.VERCEL_TARGET_ENV) {
    throw new Error('Configura LEAX_PUBLIC_ORIGIN o habilita las variables de dominio de Vercel.');
  }
  return '';
}

function socialTags(origin) {
  const tags = [
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="LEAX Connect">',
    '<meta property="og:locale" content="es_DO">',
    '<meta property="og:title" content="' + title + '">',
    '<meta property="og:description" content="' + description + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + title + '">',
    '<meta name="twitter:description" content="' + description + '">',
  ];
  if (origin) {
    const url = origin + '/connect';
    const image = origin + '/media/portada.png';
    tags.push(
      '<link rel="canonical" href="' + url + '">',
      '<meta property="og:url" content="' + url + '">',
      '<meta property="og:image" content="' + image + '">',
      '<meta property="og:image:secure_url" content="' + image + '">',
      '<meta property="og:image:type" content="image/png">',
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta property="og:image:alt" content="' + coverAlt + '">',
      '<meta name="twitter:image" content="' + image + '">',
      '<meta name="twitter:image:alt" content="' + coverAlt + '">',
    );
  }
  return tags.join('\n');
}

function pages(source, env) {
  const origin = publicOrigin(env);
  const meta = '<meta id="leax-public-origin" name="leax-public-origin" content="' + origin + '">';
  const charset = /<meta charset="UTF-8">/i;
  if (!charset.test(source)) throw new Error('Falta el charset del documento.');
  const app = source.replace(charset, tag => tag + '\n' + meta);
  // Limitar las sustituciones al encabezado anterior a los scripts.
  const end = app.search(/<script\b|<\/head>/i);
  const og = /<!-- Open Graph \/ redes sociales -->[\t\r\n ]*(?:<meta property="og:[^>]+>\s*)+/;
  const summary = /<meta name="description" content="[^"]*">/;
  const head = app.slice(0, end);
  if (end < 0 || !og.test(head) || !summary.test(head)) throw new Error('Revisa los metadatos de la plantilla.');
  const connect = (head.replace(og, socialTags(origin) + '\n\n')
    .replace(summary, '<meta name="description" content="' + description + '">') +
    app.slice(end)).replace(/^<title>[^<]*<\/title>/im, '<title>' + title + '</title>');
  return {app, connect};
}

function readMedia(name) {
  const file = path.join(root, 'media', name);
  if (!fs.lstatSync(file).isFile()) throw new Error('Se esperaba un archivo regular en media/' + name);
  const image = fs.readFileSync(file);
  if (image.length < 33 || image.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452') {
    throw new Error('Cabecera PNG inválida en media/' + name);
  }
  if (name === 'portada.png' && (image.readUInt32BE(16) !== 1200 || image.readUInt32BE(20) !== 630)) {
    throw new Error('La portada debe tener 1200 × 630 píxeles.');
  }
  return image;
}

function build(env) {
  const { app, connect } = pages(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), env);
  if (!fs.lstatSync(path.join(root, 'media')).isDirectory()) throw new Error('Directorio media inválido.');
  const images = files.map(name => [name, readMedia(name)]);
  // Reconstruir únicamente el directorio generado tras validar todas las entradas.
  fs.rmSync(out, {recursive:true, force:true});
  fs.mkdirSync(path.join(out, 'media'), {recursive:true});
  fs.mkdirSync(path.join(out, 'connect'));
  fs.writeFileSync(path.join(out, 'index.html'), app);
  fs.writeFileSync(path.join(out, 'connect', 'index.html'), connect);
  for (const [name, image] of images) fs.writeFileSync(path.join(out, 'media', name), image);
}

if (require.main === module) build(process.env);
module.exports = build;
