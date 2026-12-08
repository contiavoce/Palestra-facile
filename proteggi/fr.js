// Fortivo Run · licenza (prova 30 giorni + codice del libro). Versione __VER__
(function () {
  const CFG = { apiKey: 'AIzaSyDDR7v6Sfc-zDuUBpb1iFyrybR3sQpOcQg', authDomain: 'fortivo-run.firebaseapp.com', projectId: 'fortivo-run',
    storageBucket: 'fortivo-run.firebasestorage.app', messagingSenderId: '851662747472', appId: '1:851662747472:web:3c5ebfaee80a3f3df85e55' };
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const KID = '__KID__', DAY = 864e5, PROVA = 30 * DAY, CONTROLLO = 3 * DAY, OFFLINE_MAX = 60 * DAY, SPOSTA = 30 * DAY, MAX_SPOSTA = 5;
  const ALFA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // niente 0 O 1 I L: non si confondono
  const EMU = localStorage.getItem('fr-emu') === '1';
  // Il dominio del sito fa da "ponte" per l'accesso Google (serve per iPhone app installata)
  const host = location.hostname;
  if (!EMU && host && !/^(localhost|127\.|.*\.github\.io$|.*firebaseapp\.com$|.*web\.app$)/.test(host)) CFG.authDomain = location.host;

  const FR = window.FR = {};
  FR.KID = KID; FR.ALFA = ALFA;
  // ---------- archivio locale ----------
  function idb() { return new Promise((ok, ko) => { const r = indexedDB.open('fr', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); }
  async function kv(k, v, del) { const db = await idb(); return new Promise((ok, ko) => { const tx = db.transaction('kv', v === undefined && !del ? 'readonly' : 'readwrite'), st = tx.objectStore('kv');
    const q = del ? st.delete(k) : v === undefined ? st.get(k) : st.put(v, k); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); }); }
  FR.kv = kv;
  const stato = () => { try { return JSON.parse(localStorage.getItem('fr-stato') || '{}'); } catch (e) { return {}; } };
  const salva = s => localStorage.setItem('fr-stato', JSON.stringify(Object.assign(stato(), s)));
  FR.stato = stato;
  async function dev() { // identificativo di questo telefono
    let d = await kv('dev').catch(() => null) || localStorage.getItem('fr-dev');
    if (!d) { const a = crypto.getRandomValues(new Uint8Array(16)); d = Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
    await kv('dev', d).catch(() => {}); localStorage.setItem('fr-dev', d); return d;
  }
  FR.dev = dev;
  FR.haChiave = async () => (await kv('kid').catch(() => null)) === KID && !!(await kv('k').catch(() => null));
  async function salvaChiave(b64, kid) {
    if (kid !== KID) throw new Error('chiave-vecchia');
    const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); // non estraibile
    await kv('k', k); await kv('kid', kid);
  }
  async function swMsg(m, onProg) {
    const reg = await navigator.serviceWorker.ready; const sw = navigator.serviceWorker.controller || reg.active;
    return new Promise(ok => { const ch = new MessageChannel(); ch.port1.onmessage = e => { if (e.data.t === 'prog') onProg && onProg(e.data); else ok(e.data); }; sw.postMessage(m, [ch.port2]); });
  }
  FR.swMsg = swMsg;
  FR.blocca = async function (motivo) {
    await kv('k', null, true).catch(() => {}); await kv('kid', null, true).catch(() => {});
    try { await swMsg({ t: 'blocca' }); } catch (e) {}
    location.replace(new URL('attiva.html#' + (motivo || ''), location.href).href);
  };
  // ---------- codice del libro ----------
  FR.pulisci = c => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  FR.checksum = body => { let s = 0; for (let i = 0; i < body.length; i++) s += (i + 1) * ALFA.indexOf(body[i]); return ALFA[s % ALFA.length]; };
  FR.valido = c => { c = FR.pulisci(c); return c.length === 12 && [...c].every(x => ALFA.includes(x)) && FR.checksum(c.slice(0, 11)) === c[11]; };
  FR.nuovoCodice = () => { const a = crypto.getRandomValues(new Uint8Array(11)); let b = ''; for (const x of a) b += ALFA[x % ALFA.length]; return b + FR.checksum(b); };
  // nota: 256 % 31 crea uno scarto minimo, irrilevante con 11 caratteri
  FR.bello = c => { c = FR.pulisci(c); return c.slice(0, 4) + '-' + c.slice(4, 8) + '-' + c.slice(8, 12); };
  FR.impronta = async c => { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('FR1|' + FR.pulisci(c))); return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join(''); };
  // ---------- Firebase ----------
  function script(src) { return new Promise((ok, ko) => { const old = document.querySelector('script[src="' + src + '"]'); if (old) { if (old.dataset.ok) return ok(); old.addEventListener('load', ok); old.addEventListener('error', ko); return; }
    const s = document.createElement('script'); s.src = src; s.onload = () => { s.dataset.ok = 1; ok(); }; s.onerror = ko; document.head.appendChild(s); }); }
  let fbP = null;
  FR.fb = function () {
    if (!fbP) fbP = (async () => {
      if (!(window.firebase && firebase.initializeApp)) await script(SDK + 'firebase-app-compat.js');
      await Promise.all([firebase.auth ? 0 : script(SDK + 'firebase-auth-compat.js'), firebase.firestore ? 0 : script(SDK + 'firebase-firestore-compat.js')]);
      const app = firebase.apps.find(a => a.name === 'fr') || firebase.initializeApp(EMU ? { apiKey: 'demo', authDomain: 'demo-fortivo.firebaseapp.com', projectId: 'demo-fortivo' } : CFG, 'fr');
      const auth = app.auth(), db = app.firestore();
      if (EMU && !FR._emu) { FR._emu = 1; db.useEmulator('127.0.0.1', 8080); auth.useEmulator('http://127.0.0.1:9099'); }
      await new Promise(ok => { const off = auth.onAuthStateChanged(() => { off(); ok(); }); });
      return { app, auth, db };
    })().catch(e => { fbP = null; throw e; });
    return fbP;
  };
  FR.utente = async () => (await FR.fb()).auth.currentUser;
  const iosApp = () => navigator.standalone === true || (/iPhone|iPad|iPod/.test(navigator.userAgent) && matchMedia('(display-mode: standalone)').matches);
  FR.accedi = async function () {
    const { auth } = await FR.fb(); if (auth.currentUser) return auth.currentUser;
    if (EMU && FR._testCred) return (await auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(FR._testCred))).user;
    const p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    if (iosApp()) { await auth.signInWithRedirect(p); return null; }
    try { return (await auth.signInWithPopup(p)).user; }
    catch (e) { if (/popup-blocked|operation-not-supported|web-storage/.test(e.code || '')) { await auth.signInWithRedirect(p); return null; } throw e; }
  };
  FR.ritorno = async () => { const { auth } = await FR.fb(); try { const r = await auth.getRedirectResult(); return r && r.user; } catch (e) { return null; } };
  FR.esci = async () => { const { auth } = await FR.fb(); await auth.signOut(); await kv('k', null, true).catch(() => {}); await kv('kid', null, true).catch(() => {}); localStorage.removeItem('fr-stato'); try { await swMsg({ t: 'blocca' }); } catch (e) {} };
  const TS = () => firebase.firestore.FieldValue.serverTimestamp();
  const ms = t => t && t.toMillis ? t.toMillis() : 0;

  // crea la scheda dell'utente: la prova parte solo se questo telefono non l'ha già usata con un altro account
  FR.preparaUtente = async function () {
    const { auth, db } = await FR.fb(), u = auth.currentUser; if (!u) throw new Error('accesso');
    const ref = db.doc('utenti/' + u.uid); let s = await ref.get();
    if (!s.exists) {
      const d = await dev(), dref = db.doc('dispositivi/' + d);
      const ds = await dref.get().catch(() => null);
      const libero = !ds || !ds.exists || ds.data().uid === u.uid;
      const b = db.batch();
      if (libero && (!ds || !ds.exists)) b.set(dref, { uid: u.uid, t: TS() });
      b.set(ref, { prova: libero ? TS() : firebase.firestore.Timestamp.fromMillis(0), dev: d });
      await b.commit(); s = await ref.get();
    }
    const x = s.data(); const fine = ms(x.prova) ? ms(x.prova) + PROVA : 0;
    salva({ fine, h: x.h ? 1 : 0, uid: u.uid });
    return { uid: u.uid, fine, h: x.h || null, email: u.email };
  };
  // prende la chiave (solo se la prova è attiva o il codice è valido) e prepara l'app sul telefono
  FR.prendiChiave = async function (onProg) {
    const { db } = await FR.fb();
    let s; try { s = await db.doc('config/chiave').get(); } catch (e) { if (e.code === 'permission-denied') throw new Error('negato'); throw e; }
    if (!s.exists) throw new Error('nochiave');
    await salvaChiave(s.data().k, s.data().kid);
    const u = (await FR.fb()).auth.currentUser, im = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('wm|' + u.uid));
    await kv('wm', Array.from(new Uint8Array(im).slice(0, 6), b => b.toString(16).padStart(2, '0')).join(''));
    salva({ ok: Date.now() });
    return swMsg({ t: 'chiave' }, onProg);
  };
  // attiva (o sposta su questo telefono) il codice del libro
  FR.attiva = async function (codice, sposta) {
    if (!FR.valido(codice)) return { err: 'formato' };
    const { auth, db } = await FR.fb(), u = auth.currentUser; if (!u) return { err: 'accesso' };
    const h = await FR.impronta(codice), d = await dev(), ref = db.doc('attivazioni/' + h);
    let a; try { a = await ref.get(); } catch (e) { return { err: e.code === 'permission-denied' ? 'nonvalido' : 'rete' }; }
    const b = db.batch();
    if (!a.exists) b.set(ref, { uid: u.uid, dev: d, t: TS(), n: 0 });
    else {
      const x = a.data();
      if (x.uid !== u.uid) return { err: 'altro' };
      if (x.dev !== d) {
        const quando = ms(x.t) + SPOSTA;
        if ((x.n || 0) >= MAX_SPOSTA) return { err: 'troppi' };
        if (Date.now() < quando) return { err: 'presto', quando };
        if (!sposta) return { chiedi: 'sposta', n: x.n || 0 };
        b.update(ref, { dev: d, t: TS(), n: (x.n || 0) + 1 });
      }
    }
    b.update(db.doc('utenti/' + u.uid), { h });
    try { await b.commit(); } catch (e) { return { err: e.code === 'permission-denied' ? 'negato' : 'rete' }; }
    salva({ h: 1 }); localStorage.setItem('fr-h', h);
    return { ok: 1 };
  };
  // controllo periodico (ogni 3 giorni con internet): prova finita, codice bloccato o spostato → blocca
  FR.controlla = async function () {
    const { auth, db } = await FR.fb(), u = auth.currentUser;
    if (!u) return FR.blocca('accesso');
    const us = await db.doc('utenti/' + u.uid).get(); if (!us.exists) return FR.blocca('accesso');
    const x = us.data(), fine = ms(x.prova) ? ms(x.prova) + PROVA : 0;
    if (x.h) {
      const a = await db.doc('attivazioni/' + x.h).get().catch(() => null);
      if (a && a.exists && a.data().dev !== await dev()) return FR.blocca('spostato');
    }
    let c; try { c = await db.doc('config/chiave').get(); } catch (e) { if (e.code === 'permission-denied') return FR.blocca(x.h ? 'bloccato' : 'finita'); throw e; }
    if (c.exists && c.data().kid !== KID) { /* sito più vecchio della chiave: aspetta l'aggiornamento */ }
    salva({ ok: Date.now(), fine, h: x.h ? 1 : 0 });
  };
  // dentro l'app: blocca se la prova è finita, controlla ogni tanto, ricorda i giorni rimasti
  FR.guard = function () {
    const s = stato(), now = Date.now();
    if (!s.h && (!s.fine || now > s.fine)) return FR.blocca('finita');
    if (s.h && s.ok && now - s.ok > OFFLINE_MAX) return FR.blocca('offline');
    addEventListener('load', () => {
      setTimeout(() => { if (navigator.onLine && now - (s.ok || 0) > CONTROLLO) FR.controlla().catch(() => {}); }, 6000);
      if (!s.h) FR.promemoria(Math.ceil((s.fine - now) / DAY));
    });
  };
  FR.promemoria = function (giorni) {
    const oggi = new Date().toDateString(); if (giorni > 5 && localStorage.getItem('fr-prom') === oggi) return;
    localStorage.setItem('fr-prom', oggi);
    const en = localStorage.getItem('pf-lang') === 'en';
    const t = en ? (giorni <= 1 ? 'Free trial: last day' : 'Free trial: ' + giorni + ' days left') : (giorni <= 1 ? 'Prova gratuita: ultimo giorno' : 'Prova gratuita: mancano ' + giorni + ' giorni');
    const el = document.createElement('div');
    el.setAttribute('data-noi18n', '');
    el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:9999;background:#17191C;color:#fff;border-radius:16px;padding:12px 14px;display:flex;gap:10px;align-items:center;font:500 15px Barlow,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25)';
    el.innerHTML = '<span style="flex:1">' + t + '</span><a href="attiva.html#codice" style="background:#fff;color:#17191C;border-radius:10px;padding:8px 12px;text-decoration:none;font-weight:600">' + (en ? 'I have the code' : 'Ho il codice') + '</a><button aria-label="chiudi" style="background:none;border:0;color:#fff;font-size:22px;padding:0 4px">×</button>';
    el.querySelector('button').onclick = () => el.remove();
    document.body.appendChild(el); if (giorni > 5) setTimeout(() => el.remove(), 7000);
  };
  // ---------- amministratore ----------
  FR.admin = {
    async stato() { const { db, auth } = await FR.fb(); const s = await db.doc('config/admin').get(); return !s.exists ? 'libero' : s.data().uid === auth.currentUser.uid ? 'io' : 'altro'; },
    async diventa() { const { db, auth } = await FR.fb(); await db.doc('config/admin').set({ uid: auth.currentUser.uid }); },
    async chiave() { const { db } = await FR.fb(); const s = await db.doc('config/chiave').get(); return s.exists ? s.data().kid : null; },
    async salvaChiave(b64) {
      const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); if (raw.length !== 32) throw new Error('chiave non valida');
      const d = await crypto.subtle.digest('SHA-256', new Uint8Array([...new TextEncoder().encode('kid'), ...raw]));
      const kid = Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('').slice(0, 8);
      const { db } = await FR.fb(); await db.doc('config/chiave').set({ k: b64, kid }); return kid;
    },
    async crea(n, lotto, onProg) {
      const { db } = await FR.fb(), out = [];
      for (let i = 0; i < n; i += 400) {
        const b = db.batch(), part = [];
        for (let j = i; j < Math.min(n, i + 400); j++) { const c = FR.nuovoCodice(); part.push(c); b.set(db.doc('codici/' + await FR.impronta(c)), { stato: 'ok', lotto: lotto || '', t: TS() }); }
        await b.commit(); out.push(...part); onProg && onProg(out.length, n);
      }
      return out.map(FR.bello);
    },
    async info(codice) {
      const { db } = await FR.fb(), h = await FR.impronta(codice);
      const c = await db.doc('codici/' + h).get(); if (!c.exists) return null;
      const a = await db.doc('attivazioni/' + h).get();
      return { h, stato: c.data().stato, lotto: c.data().lotto, usato: a.exists, n: a.exists ? a.data().n || 0 : 0, t: a.exists ? ms(a.data().t) : 0 };
    },
    async prove(giorni) { const { db } = await FR.fb(); const q = await db.collection('utenti').where('prova', '>=', firebase.firestore.Timestamp.fromMillis(Date.now() - giorni * DAY)).get(); return q.size; },
    async daFirma(wm) { // risale all'account da una firma trovata in una copia
      const { db } = await FR.fb(), q = await db.collection('utenti').get();
      for (const d of q.docs) { const im = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('wm|' + d.id)); if (Array.from(new Uint8Array(im).slice(0, 6), b => b.toString(16).padStart(2, '0')).join('') === wm) return { uid: d.id, h: d.data().h || null }; }
      return null; },
    async blocca(h, si) { const { db } = await FR.fb(); await db.doc('codici/' + h).update({ stato: si ? 'bloccato' : 'ok' }); },
    async libera(h) { const { db } = await FR.fb(); await db.doc('attivazioni/' + h).delete(); },
    async permettiSposta(h) { const { db } = await FR.fb(); await db.doc('attivazioni/' + h).update({ t: firebase.firestore.Timestamp.fromMillis(0), n: 0 }); }
  };
})();
