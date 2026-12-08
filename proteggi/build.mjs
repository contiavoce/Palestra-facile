// Fortivo Run · costruisce il sito protetto in dist/
// Uso: FR_KEY=<chiave base64 di 32 byte> node proteggi/build.mjs
// Tutto ciò che non è nella lista PUBBLICI viene cifrato (AES-256-GCM) e messo in dist/d/<nome>.bin
// con un nome che non dice cosa contiene. La chiave la dà solo Firebase a chi ha la prova attiva o il codice.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'dist');
const P = path.join(ROOT, 'proteggi');
const keyB64 = process.env.FR_KEY || '';
const K = Buffer.from(keyB64, 'base64');
if (K.length !== 32) { console.error('FR_KEY mancante o non valida (servono 32 byte in base64)'); process.exit(1); }
// file pubblici (servono alla schermata di sblocco o sono solo icone)
const PUBLIC = new Set(['manifest.webmanifest','icon-192-v3.png','icon-512-v3.png','icon-maskable-v3.png','apple-touch-icon-v3.png']);
const SKIP = /^(\.|dist\/|proteggi\/|functions\/|node_modules\/|firestore\.rules$|package(-lock)?\.json$|sw\.js$|README|LICENSE$|.*\.md$|icon-192\.png$|icon-512\.png$|icon-maskable\.png$|apple-touch-icon\.png$)/;
// scaricati subito per l'uso offline (gli altri al primo uso: video con voce g-*, ocr/)
const LATER = /^(g-.*\.mp4|ocr\/)/;
const TYPES = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.mp4':'video/mp4','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.wasm':'application/wasm','.gz':'application/gzip','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.svg':'image/svg+xml'};
function walk(d, base='') { let r=[]; for (const e of fs.readdirSync(d,{withFileTypes:true})) { const rel = base+e.name; if (e.isDirectory()) { if (!SKIP.test(rel+'/')) r=r.concat(walk(path.join(d,e.name), rel+'/')); } else if (!SKIP.test(rel)) r.push(rel); } return r; }
const hm = (tag, buf) => crypto.createHmac('sha256', K).update(tag).update(buf).digest();
function enc(buf) { // iv deterministico: stesso contenuto = stesso file (resta in cache tra un aggiornamento e l'altro)
  const iv = hm('iv', buf).subarray(0,12); const c = crypto.createCipheriv('aes-256-gcm', K, iv);
  return Buffer.concat([iv, c.update(buf), c.final(), c.getAuthTag()]); }
fs.rmSync(OUT, {recursive:true, force:true}); fs.mkdirSync(path.join(OUT,'d'), {recursive:true});
const man = {}; let n=0, bytes=0;
for (const rel of walk(ROOT).sort()) {
  const src = fs.readFileSync(path.join(ROOT, rel));
  if (PUBLIC.has(rel)) { fs.mkdirSync(path.dirname(path.join(OUT,rel)),{recursive:true}); fs.copyFileSync(path.join(ROOT,rel), path.join(OUT,rel)); continue; }
  const name = hm('nm', src).toString('hex').slice(0,24);
  fs.writeFileSync(path.join(OUT,'d',name+'.bin'), enc(src));
  man[rel] = [name, TYPES[path.extname(rel)] || 'application/octet-stream', LATER.test(rel)?0:1, src.length];
  n++; bytes += src.length;
}
const ver = crypto.createHash('sha256').update(JSON.stringify(man)).update(fs.readFileSync(path.join(P,'sw.js'))).update(fs.readFileSync(path.join(P,'fr.js'))).update(fs.readFileSync(path.join(P,'sblocco.html'))).digest('hex').slice(0,12);
const kid = crypto.createHash('sha256').update('kid').update(K).digest('hex').slice(0,8); // impronta della chiave (non la chiave)
fs.writeFileSync(path.join(OUT,'m.bin'), enc(Buffer.from(JSON.stringify({v:ver, f:man}))));
let obf = null; try { obf = (await import('javascript-obfuscator')).default; } catch (e) { console.warn('ATTENZIONE: javascript-obfuscator non installato, codice non offuscato'); }
const O = code => !obf ? code : obf.obfuscate(code, { compact: true, stringArray: true, stringArrayEncoding: ['base64'], stringArrayThreshold: 0.8,
  controlFlowFlattening: true, controlFlowFlatteningThreshold: 0.3, deadCodeInjection: true, deadCodeInjectionThreshold: 0.1,
  identifierNamesGenerator: 'hexadecimal', renameGlobals: false, selfDefending: false, transformObjectKeys: false, splitStrings: true, splitStringsChunkLength: 8 }).getObfuscatedCode();
const fill = s => s.replaceAll('__VER__', ver).replaceAll('__KID__', kid);
fs.writeFileSync(path.join(OUT,'sw.js'), O(fill(fs.readFileSync(path.join(P,'sw.js'),'utf8'))));
fs.writeFileSync(path.join(OUT,'fr.js'), O(fill(fs.readFileSync(path.join(P,'fr.js'),'utf8'))));
let shell = fill(fs.readFileSync(path.join(P,'sblocco.html'),'utf8'));
{ const a = shell.lastIndexOf('<script>') + 8, b = shell.lastIndexOf('</script>'); shell = shell.slice(0, a) + O(shell.slice(a, b)) + shell.slice(b); }
fs.writeFileSync(path.join(OUT,'index.html'), shell); fs.writeFileSync(path.join(OUT,'attiva.html'), shell);
for (const f of ['logo.webp','Barlow-400.woff2','Barlow-600.woff2','BarlowCondensed-800.woff2']) if (fs.existsSync(path.join(P,f))) fs.copyFileSync(path.join(P,f), path.join(OUT,f));
fs.writeFileSync(path.join(OUT,'_headers'), "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: same-origin\n/sw.js\n  Cache-Control: no-cache\n/index.html\n  Cache-Control: no-cache\n/attiva.html\n  Cache-Control: no-cache\n/fr.js\n  Cache-Control: no-cache\n/m.bin\n  Cache-Control: no-cache\n/d/*\n  Cache-Control: public, max-age=31536000, immutable\n");
console.log(`Fortivo Run protetto: ${n} file cifrati (${(bytes/1048576).toFixed(1)} MB), versione ${ver}, chiave ${kid}`);
