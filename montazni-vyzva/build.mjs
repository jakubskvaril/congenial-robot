// Sestaví jediný samostatný HTML soubor: node build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const rd = (p, enc = 'utf8') => fs.readFileSync(path.join(dir, p), enc);
const b64 = p => rd(p, null).toString('base64');

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2212';
const EXT = 'U+0100-0130,U+0132-0151,U+0154-017F';
const face = (file, range) => `@font-face{font-family:'Roboto';font-style:normal;font-weight:100 900;font-stretch:75% 100%;font-display:block;src:url(data:font/woff2;base64,${b64('src/fonts/' + file)}) format('woff2');unicode-range:${range}}`;
const fonts = face('roboto-latin.woff2', LATIN) + '\n' + face('roboto-latin-ext-a.woff2', EXT);

// Logo Roto: vlož soubor src/logo.svg (nebo .png/.jpg/.webp). Vloží se beze změny jako data URI.
const mimes = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
let logo = '<span class="logo-ph">Zde patří logo Roto</span>';
for (const ext of Object.keys(mimes)) {
  const f = path.join(dir, 'src', 'logo.' + ext);
  if (fs.existsSync(f)) {
    logo = `<img class="logo" data-embedded="1" alt="Roto" src="data:${mimes[ext]};base64,${fs.readFileSync(f).toString('base64')}">`;
    console.log('Logo:', 'src/logo.' + ext);
    break;
  }
}
if (logo.includes('logo-ph')) console.warn('POZOR: src/logo.* nenalezeno, v souboru je zástupný rámeček. Logo lze vložit i v Obsluha > Nastavení.');

let html = rd('src/template.html');
const js = rd('src/app.js');
if (/<\/script/i.test(js)) throw new Error('JS obsahuje </script');
html = html.replace('/*FONTS*/', () => fonts).replace('/*CSS*/', () => rd('src/app.css'))
  .replaceAll('{{LOGO}}', () => logo).replace('/*JS*/', () => js);
const out = path.join(dir, 'Montážní výzva ZRO.html');
fs.writeFileSync(out, html);
console.log('Hotovo:', out, (html.length / 1024).toFixed(0) + ' kB');
