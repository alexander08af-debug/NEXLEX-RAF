'use strict';
// Plantillas propias, exportables sin conexión. Conservar tipografías y emblema de Connect.
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const courthouse = fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<svg class="cn-art"[\s\S]*?<\/svg>/)[0];
const illustrations = {
  guia:courthouse,
  privacidad:diagram(`
    <path stroke="#85a9ff" fill="url(#stone)" d="M126 40q30-3 64-24 34 21 64 24v48q0 58-64 92-64-34-64-92Z"/>
    <path stroke="#9fbfff" fill="#111e39" d="M134 47q30-5 56-22 26 17 56 22v41q0 53-56 83-56-30-56-83Z"/>
    <g stroke="#f2d1a1" stroke-width="2"><path d="M169 87V75a21 21 0 0 1 42 0v12h-6V75a15 15 0 0 0-30 0v12Z"/>
    <rect x="159" y="87" rx="6" width="62" height="45" fill="#1a2d4e"/>
    <path fill="#f2d1a1" d="M187 109a5 5 0 1 1 6 0l1 11h-8Z"/></g>`),
  contacto:diagram(`
    <path fill="#1b2d52" stroke="#93b5ff" stroke-width="1.5" d="M184 74h90a13 13 0 0 1 13 13v49a13 13 0 0 1-13 13h-9v25l-31-25h-50a13 13 0 0 1-13-13V87a13 13 0 0 1 13-13Z"/>
    <path fill="url(#stone)" stroke="#b3caff" stroke-width="1.5" d="M107 33h98a15 15 0 0 1 15 15v53a15 15 0 0 1-15 15h-53l-33 27v-27h-12a15 15 0 0 1-15-15V48a15 15 0 0 1 15-15Z"/>
    <path d="M117 61h77m-77 14h77m-77 14h43" stroke="#e2ebff" stroke-width="2"/>
    <path d="m234 111 10 10 21-24" stroke="#f2d1a1" stroke-width="4"/>`)
};
function diagram(subject) {
  return `<svg viewBox="0 0 380 200" fill="none" stroke-linejoin="round" stroke-linecap="round">
  <defs><linearGradient id="stone" x2=".9" y2=".65"><stop stop-color="#5778c5"/><stop offset="1" stop-color="#203768"/></linearGradient></defs>
  <g stroke="#638ee1" opacity=".58">
  <path d="M4 183h372M35 190h310M40 176v-62a150 101 0 1 1 300 0v62M52 176v-62a138 90 0 1 1 276 0v62" />
  <circle cx="190" cy="98" r="95" stroke-dasharray="2 4"/><circle cx="190" cy="98" r="85"/>
  <path d="M30 105h36m-41 7h44m-43 64h41m-33-58v54m25-54v54m-14-54v54m271-67h36m-40 7h44m-43 64h41m-33-58v54m25-54v54m-14-54v54"/>
  </g>${subject}
  <g fill="#f5d7a4"><path d="M80 58q0 12-10 12 10 0 10 12 0-12 10-12-10 0-10-12M303 120q0 9-7 9 7 0 7 9 0-9 7-9-7 0-7-9"/></g></svg>`;
}
const messages = {
  guia:['Orientación jurídica','en línea.','Describe tu situación. LEAX revisará tu consulta<br>para identificar al abogado adecuado.'],
  privacidad:['Tu consulta legal,','en privado.','Comparte los detalles en LEAX Connect.<br>Tu relato no se publica.'],
  contacto:['Tú eliges cómo','recibir respuesta.','Indica si prefieres teléfono, WhatsApp<br>o correo electrónico.']
};
function render(piece,story,cover) {
  const [headline,emphasis,body] = messages[piece];
  return `<!doctype html><html lang="es"><meta charset="utf-8"><style>
  *{box-sizing:border-box}
  body{margin:0;color:#f8f9ff;font:400 36px/1.42 'Liberation Sans',Arial,sans-serif;
  background:radial-gradient(ellipse at 80% 56%,#1a346b99,transparent 68%),linear-gradient(135deg,#15254a,#0b1020 59%,#101c3b);height:100vh}
  main{position:absolute;inset:76px 82px 64px;display:flex;flex-direction:column;justify-content:space-between}
  header,footer,.mark{display:flex;align-items:center}
  header,footer{justify-content:space-between}
  .mark{font-size:43px;color:#aec4ff;gap:25px;letter-spacing:-1px;line-height:1}
  b,h1{font-family:'Liberation Serif',Georgia,serif}
  b{color:#fff;letter-spacing:.07em;font-size:53px;border-right:2px solid #6982b6;padding-right:25px}
  small{color:#edcfa5;font-weight:700;font-size:19px;text-transform:uppercase;letter-spacing:.12em}
  h1{font-size:112px;font-weight:400;letter-spacing:-.045em;line-height:1.01;margin:0}
  em{color:#adc6ff}
  p{color:#d6e0f8;margin:35px 0 0;letter-spacing:-.45px}
  svg{width:100%;display:block;max-height:495px}
  footer{border-top:1px solid #64789e;padding-top:34px;font-size:31px;letter-spacing:.01em}
  footer span{color:#b1c8ff;font-size:28px}
  .story main{inset:258px 82px 316px}
  .story svg{max-height:550px}
  .cover main{inset:68px 74px}
  .cover h1{font-size:81px}
  .cover svg{position:absolute;width:47%;right:-27px;top:122px}
  .cover p,.cover footer span{display:none}
  .cover footer{font-size:27px;padding-top:24px}
  </style><body class="${cover?'cover':story?'story':''}"><main>
    <header><div class="mark"><b>LEAX</b>Connect</div><small>República Dominicana</small></header>
    <div><h1>${cover?'Consultas jurídicas':headline}<br><em>${emphasis}</em></h1><p>${body}</p></div>
    ${illustrations[piece]}
    <footer>Solicita orientación en LEAX Connect<span>Sin crear una cuenta</span></footer>
  </main></body></html>`;
}
(async () => {
  const executablePath = process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
  const browser = await chromium.launch({executablePath,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    const page = await browser.newPage({offline:true,serviceWorkers:'block'});
    await page.route('**/*', route=>route.abort());
    fs.mkdirSync(path.join(root,'media'),{recursive:true});
    for (const piece of Object.keys(messages)) {
      for (const layout of piece==='guia'?['cover','feed','story']:['feed','story']) {
        const story=layout==='story', cover=layout==='cover';
        const name = (cover?'portada':piece+(story?'-historia':''))+'.png';
        await page.setViewportSize({width:cover?1200:1080,height:cover?630:story?1920:1350});
        await page.setContent(render(piece,story,cover));
        const valid = await page.evaluate(async()=>{
          await document.fonts.ready;
          const title=document.querySelector('h1');
          return title.offsetHeight<2.1*parseFloat(getComputedStyle(title).lineHeight) &&
            document.documentElement.scrollWidth===innerWidth && document.documentElement.scrollHeight===innerHeight;
        });
        if (!valid) throw new Error('Revisa las fuentes y los márgenes en '+name);
        await page.screenshot({path:path.join(root,'media',name)});
        console.log(name);
      }
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
