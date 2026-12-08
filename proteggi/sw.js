// Fortivo Run · service worker protetto (versione __VER__)
// L'app e i video sul sito sono cifrati. Questo service worker li apre solo se sul telefono
// c'è la chiave (data da Firebase a chi ha la prova attiva o il codice del libro).
const VER = '__VER__', SHELL = 'fr-shell-' + VER, ENC = 'fr-enc';
const SHELL_FILES = ['./', 'attiva.html', 'fr.js', 'logo.webp', 'manifest.webmanifest', 'icon-192-v3.png', 'icon-512-v3.png', 'icon-maskable-v3.png', 'apple-touch-icon-v3.png', 'Barlow-400.woff2', 'Barlow-600.woff2', 'BarlowCondensed-800.woff2'];
const BASE = new URL('./', self.location).href;
let KEY = null, MAN = null, manP = null;
const recent = new Map(); // ultimi file aperti (i video chiedono pezzi più volte)

function idb() { return new Promise((ok, ko) => { const r = indexedDB.open('fr', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); }
async function kvGet(k) { const db = await idb(); return new Promise(ok => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(undefined); }); }
async function key() { if (!KEY) { const k = await kvGet('k'); if (k && (await kvGet('kid')) === '__KID__') KEY = k; } return KEY; }
async function dec(buf) { const k = await key(); if (!k) throw new Error('nokey'); return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, k, buf.slice(12)); }

async function blob(url, store = true) {
  const c = await caches.open(ENC); let r = await c.match(url);
  if (!r) { r = await fetch(url); if (!r.ok) throw new Error('net ' + r.status); if (store) await c.put(url, r.clone()); }
  return r.arrayBuffer();
}
function manifest() {
  if (MAN) return Promise.resolve(MAN);
  if (!manP) manP = (async () => {
    const url = BASE + 'm.bin'; let buf;
    try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw 0; buf = await r.clone().arrayBuffer(); (await caches.open(ENC)).put(url, r); }
    catch (e) { const r = await (await caches.open(ENC)).match(url); if (!r) throw e; buf = await r.arrayBuffer(); }
    MAN = JSON.parse(new TextDecoder().decode(await dec(buf))); return MAN;
  })().catch(e => { manP = null; throw e; });
  return manP;
}
async function file(rel) {
  if (recent.has(rel)) { const v = recent.get(rel); recent.delete(rel); recent.set(rel, v); return v; }
  const m = (await manifest()).f[rel]; if (!m) return null;
  const v = { buf: await dec(await blob(BASE + 'd/' + m[0] + '.bin')), type: m[1] };
  recent.set(rel, v); if (recent.size > 6) recent.delete(recent.keys().next().value);
  return v;
}
function reply(v, req) {
  const len = v.buf.byteLength, range = req.headers.get('range');
  const h = { 'Content-Type': v.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range); let s, e;
    if (m && m[1] === '' && m[2]) { s = Math.max(0, len - +m[2]); e = len - 1; } else { s = m ? +m[1] || 0 : 0; e = m && m[2] ? Math.min(+m[2], len - 1) : len - 1; }
    if (s >= len) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + len } });
    return new Response(v.buf.slice(s, e + 1), { status: 206, headers: { ...h, 'Content-Range': `bytes ${s}-${e}/${len}`, 'Content-Length': String(e - s + 1) } });
  }
  return new Response(v.buf, { headers: { ...h, 'Content-Length': String(len) } });
}
async function app() { // index.html dell'app + controllo licenza
  const v = await file('index.html'); if (!v) throw new Error('noapp');
  const wm = (await kvGet('wm')) || '';
  // firma nascosta: identifica il codice/account di chi usa questa copia
  const z = [...wm].map(c => String.fromCharCode(0x200b + (parseInt(c, 16) & 3)) + String.fromCharCode(0x200b + ((parseInt(c, 16) >> 2) & 3))).join('');
  const html = new TextDecoder().decode(v.buf).replace(/<head>/i, '<head><script src="fr.js"></script><script>FR.guard()</script><!--' + z + '-->')
    .replace(/<\/body>/i, '<i hidden data-r="' + wm.split('').reverse().join('') + '"></i></body>');
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
async function shell(req) {
  const c = await caches.open(SHELL);
  try { const r = await fetch(req.url.split('#')[0], { cache: 'no-cache' }); if (r.ok) { c.put(req, r.clone()); return r; } } catch (e) {}
  return (await c.match(req, { ignoreSearch: true })) || (await c.match('./')) || Response.error();
}
async function precache(port) { // scarica tutto ciò che serve offline
  const m = await manifest(), c = await caches.open(ENC), list = Object.values(m.f).filter(x => x[2]);
  let done = 0; const tot = list.reduce((a, x) => a + x[3], 0), queue = list.slice();
  const say = () => port && port.postMessage({ t: 'prog', done, tot });
  async function worker() { while (queue.length) { const x = queue.shift(), u = BASE + 'd/' + x[0] + '.bin'; if (!(await c.match(u))) { for (let i = 0; i < 3; i++) { try { const r = await fetch(u); if (r.ok) { await c.put(u, r); break; } } catch (e) {} } } done += x[3]; say(); } }
  await Promise.all([worker(), worker(), worker(), worker()]);
  const keep = new Set(Object.values(m.f).map(x => BASE + 'd/' + x[0] + '.bin').concat(BASE + 'm.bin'));
  for (const r of await c.keys()) if (!keep.has(r.url)) c.delete(r);
  port && port.postMessage({ t: 'fatto' });
}

self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL && k !== ENC) await caches.delete(k);
  await self.clients.claim();
  if (await key()) precache().catch(() => {}); // aggiornamento: scarica in silenzio i file nuovi
})()); });
self.addEventListener('message', e => {
  const d = e.data || {}, port = e.ports && e.ports[0];
  if (d.t === 'chiave') { KEY = null; MAN = null; manP = null; recent.clear(); e.waitUntil(key().then(k => k ? precache(port) : port && port.postMessage({ t: 'nokey' })).catch(err => port && port.postMessage({ t: 'err', m: String(err) }))); }
  if (d.t === 'blocca') { KEY = null; MAN = null; manP = null; recent.clear(); port && port.postMessage({ t: 'ok' }); }
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url); if (u.origin !== location.origin || u.pathname.indexOf('/__/') === 0) return;
  let rel = decodeURIComponent(u.href.split(/[?#]/)[0].slice(BASE.length));
  if (req.mode === 'navigate') {
    if (rel === 'attiva.html') return e.respondWith(shell(req));
    return e.respondWith(key().then(k => k ? app() : shell(req)).catch(() => shell(req)));
  }
  if (SHELL_FILES.includes(rel) || rel === 'sw.js' || rel === 'm.bin' || rel.startsWith('d/')) {
    if (rel === 'fr.js' || SHELL_FILES.includes(rel)) e.respondWith(caches.open(SHELL).then(c => c.match(rel === '' ? './' : rel)).then(r => r || fetch(req)));
    return;
  }
  e.respondWith((async () => {
    if (await key()) { try { const v = await file(rel); if (v) return reply(v, req); } catch (err) {} }
    return new Response('', { status: 404 });
  })());
});
