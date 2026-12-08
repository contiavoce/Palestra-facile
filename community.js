/* Fortivo Run · Community corridori
   Chat tipo WhatsApp (a due tra amici e di gruppo), profilo con nickname e foto, amicizie,
   gruppi pubblici o privati (link d'invito) e "chi corre vicino".
   REGOLE DI ALE:
   - la posizione si condivide SOLO mentre si corre davvero e solo se lo scegli prima del via;
     in pausa o a fine corsa si spegne subito; la partenza resta nascosta (appari dopo 400 m);
   - "Il mio gruppo" = punto preciso solo ai membri; "Tutti" = solo la zona (circa 1 km);
   - messaggi max 300 caratteri, 30 al giorno, vocali max 35 secondi e 4 al giorno,
     tutto si cancella dopo 7 giorni, o subito (per tutti) da chi l'ha scritto.
   Server: Firebase (piano gratuito). Le regole di sicurezza sono in firestore.rules. */

// Incolla qui il blocco firebaseConfig del progetto Firebase (console.firebase.google.com › Impostazioni progetto › Le tue app).
const COM_CFG = { apiKey: 'AIzaSyDDR7v6Sfc-zDuUBpb1iFyrybR3sQpOcQg', authDomain: 'fortivo-run.firebaseapp.com', projectId: 'fortivo-run',
  storageBucket: 'fortivo-run.firebasestorage.app', messagingSenderId: '851662747472', appId: '1:851662747472:web:3c5ebfaee80a3f3df85e55' };
const COM_LIM = { len: 300, day: 30, audio: 4, sec: 35, days: 7, minM: 400, group: 50 };
const COM_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const COM_EMU = (()=>{ try{ return localStorage.getItem('pf-com-emu')==='1'; }catch(e){ return false; } })();

const C = { st:'off', user:null, me:null, users:{}, chats:{}, reqs:{}, blocked:[], quota:{d:-1,n:0,a:0}, unsub:[], room:null, roomUnsub:null, msgs:[],
  tab: store.get('com-tab','chat'), share: store.get('com-share',{mode:'io', gid:''}), pub:null, pubT:0, near:null, nearUnsub:[], here:null, rec:null, sel:null };
const comToday = ()=> Math.floor(Date.now()/86400000);
const comPair = (a,b)=> a<b ? a+'_'+b : b+'_'+a;
const comTs = t => t && t.toMillis ? t.toMillis() : (typeof t==='number' ? t : 0);
const comHM = ms => { const d=new Date(ms), n=new Date(); return d.toDateString()===n.toDateString() ? d.toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'}) : d.toLocaleDateString('it-IT',{day:'numeric',month:'short'}); };
const comNick = uid => (C.users[uid] && C.users[uid].nick) || '…';
const comFS = ()=> firebase.firestore.FieldValue;

/* ---------------- avvio Firebase (solo quando serve: la community ha bisogno di internet) ---------------- */
function comScript(src){ return new Promise((ok,ko)=>{ const s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=ko; document.head.appendChild(s); }); }
let comBoot = null;
function comStart(){
  if(comBoot) return comBoot;
  if(!COM_CFG && !COM_EMU){ C.st='nocfg'; return Promise.resolve(false); }
  C.st='loading';
  comBoot = (window.firebase && firebase.firestore ? Promise.resolve() : comScript(COM_SDK+'firebase-app-compat.js')
      .then(()=>Promise.all([comScript(COM_SDK+'firebase-auth-compat.js'), comScript(COM_SDK+'firebase-firestore-compat.js')])))
    .then(()=>{
      firebase.initializeApp(COM_EMU ? {apiKey:'demo', authDomain:'demo-fortivo.firebaseapp.com', projectId:'demo-fortivo'} : COM_CFG);
      C.auth=firebase.auth(); C.db=firebase.firestore();
      if(COM_EMU){ C.db.useEmulator('127.0.0.1',8080); C.auth.useEmulator('http://127.0.0.1:9099'); }
      C.auth.onAuthStateChanged(u=>comOnUser(u));
      return true;
    }).catch(()=>{ C.st='neterr'; comBoot=null; comPaint(); return false; });
  return comBoot;
}
function comOnUser(u){
  C.unsub.forEach(f=>{ try{f()}catch(e){} }); C.unsub=[]; C.user=u; C.me=null; C.chats={}; C.reqs={};
  if(!u){ C.st='out'; comPaint(); return; }
  C.st='load'; const db=C.db;
  C.unsub.push(db.doc('users/'+u.uid).onSnapshot(d=>{ C.me=d.exists?d.data():null; if(C.me) C.users[u.uid]=C.me; C.st=C.me?'in':'noprof'; comPaint(); if(C.me && !d.metadata.hasPendingWrites) comProfSync(); }, comErr));
  C.unsub.push(db.doc('priv/'+u.uid).onSnapshot(d=>{ C.blocked=(d.exists&&d.data().blocked)||[]; comPaint(); }, ()=>{}));
  C.unsub.push(db.doc('quota/'+u.uid).onSnapshot(d=>{ C.quota=d.exists?d.data():{d:-1,n:0,a:0}; }, ()=>{}));
  C.unsub.push(db.collection('chats').where('members','array-contains',u.uid).onSnapshot(s=>{
    C.chats={}; s.forEach(d=>{ C.chats[d.id]={id:d.id, ...d.data({serverTimestamps:'estimate'})}; });
    comNeedUsers(Object.values(C.chats).flatMap(c=>c.members)); comPaint(); }, comErr));
  ['from','to'].forEach(k=> C.unsub.push(db.collection('reqs').where(k,'==',u.uid).onSnapshot(s=>{
    Object.keys(C.reqs).forEach(id=>{ if(C.reqs[id][k]===u.uid) delete C.reqs[id]; });
    s.forEach(d=>{ C.reqs[d.id]={id:d.id, ...d.data()}; }); comNeedUsers(Object.values(C.reqs).flatMap(r=>[r.from,r.to])); comPaint(); }, comErr)));
}
function comErr(e){ console.warn('community', e); }
function comNeedUsers(ids){
  [...new Set(ids)].filter(id=>id && !C.users[id]).forEach(id=>{ C.users[id]={nick:'…', _l:1};
    C.db.doc('users/'+id).get().then(d=>{ C.users[id]=d.exists?d.data():{nick:'(account cancellato)', gone:1}; comPaint(); }).catch(()=>{}); });
}
// il profilo mostra agli amici il piano di corsa e l'ultima corsa
function comProfSync(){
  if(!C.me || !C.user) return; try{
    const lv=rplan.lv, P=RUNPLANS[lv], dn=Object.keys(rplan.done||{}).filter(k=>k.startsWith(lv+'|')).length;
    const r=S.workouts.find(w=>w.run && w.run.m>=200);
    const plan={lv, name:P?P.name:lv, done:dn}, last=r?{t:r.at, m:r.run.m}:null;
    if(JSON.stringify(plan)!==JSON.stringify(C.me.plan||null) || JSON.stringify(last)!==JSON.stringify(C.me.last||null))
      C.db.doc('users/'+C.user.uid).update({plan, last}).catch(comErr);
  }catch(e){} }

/* ---------------- pagina ---------------- */
let comPainting=false;
function comPaint(){ if(view==='corsa'){ try{ comInjectRun(); }catch(e){} return; } if(view!=='community' || comPainting) return; comPainting=true; requestAnimationFrame(()=>{ comPainting=false; if(view==='community') viewCommunity(C.path, true); }); }
function comAv(uid, big){ const u=C.users[uid]||{}, s=big?'comav big':'comav';
  return u.photo ? `<img class="${s}" src="${esc(u.photo)}" alt="">` : `<span class="${s}" aria-hidden="true">${esc((u.nick||'?')[0].toUpperCase())}</span>`; }
function comGrpAv(c, big){ return `<span class="comav grp${big?' big':''}" aria-hidden="true">${c.pub?'🌍':'👥'}</span>`; }
function comTitle(c){ if(c.type==='group') return c.name; const o=c.members.find(m=>m!==C.user.uid); return '@'+comNick(o); }
function comFriends(){ return Object.values(C.reqs).filter(r=>r.ok).map(r=>r.from===C.user.uid?r.to:r.from).filter(u=>!C.blocked.includes(u)); }

function viewCommunity(path, soft){
  path = path||''; const changed = C.path!==path; C.path=path; view='community'; brand(); setTab('sessioni');
  if(changed){ comRoomOff(); comNearOff(); }
  if(C.st==='off'){ C.st='loading'; comStart().then(()=>comPaint()); }
  let body;
  if(C.st==='nocfg') body = comNoCfg();
  else if(C.st==='neterr') body = `<div class="card"><p style="margin:0"><strong>Serve internet</strong></p><p class="note" style="padding:0">La community funziona solo con la connessione. Il resto dell'app va anche offline.</p><button class="btn" id="comRetry">Riprova</button></div>`;
  else if(C.st==='loading' || C.st==='load') body = `<p class="note">Carico la community…</p>`;
  else if(C.st==='out') body = comWelcome();
  else if(C.st==='noprof' || path==='-p') body = comProfileForm();
  else if(path.startsWith('-c-')) return comRoom(path.slice(3), soft);
  else if(path.startsWith('-u-')) body = comUser(path.slice(3));
  else if(path.startsWith('-j-')) body = comJoin(path.slice(3));
  else if(path.startsWith('-g-')) body = comGroupInfo(path.slice(3));
  else if(path==='-nuovo') body = comNewGroup();
  else if(path==='-pubblici') body = comPublic();
  else body = comHome();
  const y=window.scrollY;
  $app.innerHTML = `<section class="view com">${path && path!=='' && C.st==='in' ? `<a class="comback" href="#community">‹ Community</a>` : ''}
    ${path==='' ? `<div class="comhead"><h1 style="font-size:34px;text-transform:uppercase;margin:0">Community</h1>${C.me?`<a class="comme" href="#community-p" aria-label="Il mio profilo">${comAv(C.user.uid)}</a>`:''}</div>` : ''}
    ${body}</section>`;
  if(soft) window.scrollTo(0,y);
  comBind();
}
function comNoCfg(){ return `<div class="card"><p style="margin:0"><strong>👥 La community sta arrivando</strong></p>
  <p class="note" style="padding:0">Chat con gli amici, gruppi di corsa e chi corre vicino a te. Si attiva appena il server è pronto.</p></div>`; }
function comWelcome(){ return `<div class="card comwel">
  <p style="margin:0"><strong>Corri insieme agli altri</strong></p>
  <ul class="comrules">
    <li>💬 Chat con gli amici e gruppi di corsa (pubblici o privati con invito).</li>
    <li>📍 La tua posizione si vede <b>solo mentre corri</b> e solo se lo scegli prima del via. In pausa o a fine corsa si spegne.</li>
    <li>🏠 La partenza resta nascosta: appari dopo ${COM_LIM.minM} m, così nessuno scopre dove abiti.</li>
    <li>🙂 Gli altri vedono solo il tuo nickname e la foto che scegli, mai nome ed email.</li>
    <li>⏳ Messaggi e vocali si cancellano da soli dopo ${COM_LIM.days} giorni.</li>
    <li>🚫 Rispetto sempre: puoi bloccare e segnalare chiunque.</li>
  </ul>
  <label class="comchk"><input type="checkbox" id="comAge"> Ho almeno 16 anni</label>
  <label class="comchk"><input type="checkbox" id="comOk"> Accetto le regole della community</label>
  <button class="btn big" id="comIn" disabled>Entra con Google</button>
  <p class="note" style="padding:0">Google serve solo per riconoscerti: nessuno vede la tua email.</p></div>`; }
function comProfileForm(){ const m=C.me||{}, first=!C.me;
  return `<div class="card"><p style="margin:0"><strong>${first?'Crea il tuo profilo':'Il mio profilo'}</strong></p>
  <div class="comphoto"><span id="comPh">${m.photo?`<img class="comav big" src="${esc(m.photo)}" alt="">`:`<span class="comav big">📷</span>`}</span>
    <label class="btn ghost small">Scegli foto<input type="file" accept="image/*" id="comPhIn" hidden></label>${m.photo?`<button class="btn ghost small" id="comPhDel">Togli foto</button>`:''}</div>
  <label class="comlbl">Nickname<input id="comNick" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(m.nick||'')}" placeholder="es. marta_corre"></label>
  <p class="note" style="padding:0">Da 3 a 20 caratteri: lettere minuscole, numeri, punto o trattino basso. Non usare il tuo nome e cognome.</p>
  <p class="err" id="comErr"></p>
  <button class="btn big" id="comSave">${first?'Crea profilo':'Salva'}</button></div>
  ${first?'':`<div class="card"><p class="note" style="padding:0">Il tuo piano di corsa e l'ultima corsa li vedono i tuoi amici.</p>
    <button class="btn ghost" id="comOut">Esci dalla community</button>
    <button class="btn ghost" id="comDel">🗑 Cancella il mio account</button>
    <p class="note" style="padding:0">Cancellando l'account sparisci subito; i messaggi già inviati spariscono entro ${COM_LIM.days} giorni.</p></div>`}`; }

function comHome(){
  const T=C.tab, tabs=[['chat','💬 Chat'],['vicino','📍 Vicino'],['amici','👋 Amici']];
  const inc=Object.values(C.reqs).filter(r=>!r.ok && r.to===C.user.uid && !C.blocked.includes(r.from)).length;
  return `<div class="seg" role="tablist">${tabs.map(([k,t])=>`<button type="button" role="tab" data-comtab="${k}" aria-selected="${T===k}">${t}${k==='amici'&&inc?` <span class="combadge">${inc}</span>`:''}</button>`).join('')}</div>
    ${T==='vicino' ? comNearHTML() : T==='amici' ? comFriendsHTML() : comChatsHTML()}`; }

function comChatsHTML(){
  const L=Object.values(C.chats).sort((a,b)=>comTs(b.last&&b.last.t||b.t)-comTs(a.last&&a.last.t||a.t));
  const row=c=>{ const l=c.last, me=C.user.uid, unread=l && l.u!==me && comTs(l.t)>comTs(c.read&&c.read[me]);
    const o=c.type==='dm'?c.members.find(m=>m!==me):null; if(o && C.blocked.includes(o)) return '';
    const prev = !l ? 'Nessun messaggio' : (c.type==='group'&&l.u!==me?'@'+comNick(l.u)+': ':l.u===me?'Tu: ':'')+(l.au?'🎤 Messaggio vocale':l.x);
    return `<a class="comrow" href="#community-c-${c.id}">${o?comAv(o):comGrpAv(c)}<span class="comrt"><b>${esc(comTitle(c))}</b><small>${esc(prev)}</small></span>
      <span class="comrm"><small>${l?comHM(comTs(l.t)):''}</small>${unread?'<i class="comdot"></i>':''}</span></a>`; };
  return `<div class="list comlist">${L.map(row).join('') || `<p class="note">Nessuna chat ancora. Chiedi l'amicizia a qualcuno o entra in un gruppo.</p>`}</div>
    <div class="combtns"><a class="btn" href="#community-nuovo">+ Crea gruppo</a><a class="btn ghost" href="#community-pubblici">🌍 Gruppi pubblici</a></div>
    <div class="card"><label class="comlbl">Hai un codice d'invito?<span class="comline"><input id="comCode" maxlength="40" autocapitalize="none" placeholder="Incolla il link o il codice"><button class="btn small" id="comCodeGo">Entra</button></span></label></div>`; }

function comFriendsHTML(){
  const me=C.user.uid, inc=Object.values(C.reqs).filter(r=>!r.ok && r.to===me && !C.blocked.includes(r.from)), out=Object.values(C.reqs).filter(r=>!r.ok && r.from===me), fr=comFriends();
  return `<div class="card"><label class="comlbl">Cerca un nickname<span class="comline"><input id="comQ" maxlength="20" autocapitalize="none" spellcheck="false" placeholder="es. marta_corre" value="${esc(C.q||'')}"><button class="btn small" id="comQGo">Cerca</button></span></label>
    <div id="comQRes">${C.qres?C.qres.map(u=>`<a class="comrow" href="#community-u-${u.id}">${comAv(u.id)}<span class="comrt"><b>@${esc(u.nick)}</b></span>${chev}</a>`).join('')||'<p class="note" style="padding:0">Nessuno con questo nickname.</p>':''}</div></div>
    ${inc.length?`<div class="group-title"><h2>Richieste di amicizia</h2></div><div class="list">${inc.map(r=>`<div class="comrow">${comAv(r.from)}<a class="comrt" href="#community-u-${r.from}"><b>@${esc(comNick(r.from))}</b><small>vuole essere tuo amico</small></a><button class="btn small" data-acc="${r.id}">Accetta</button><button class="btn ghost small" data-rej="${r.id}">No</button></div>`).join('')}</div>`:''}
    <div class="group-title"><h2>Amici</h2></div>
    <div class="list comlist">${fr.map(u=>{ const p=C.users[u]||{}, run=p.last&&Date.now()-p.last.t<86400000*2;
      return `<a class="comrow" href="#community-u-${u}">${comAv(u)}<span class="comrt"><b>@${esc(comNick(u))}</b><small>${p.plan?'🏃 '+esc(p.plan.name):''}${run?' · ha corso '+(Date.now()-p.last.t<86400000?'oggi':'ieri')+' '+kmTxt(p.last.m)+' km':''}</small></span>${chev}</a>`; }).join('') || `<p class="note">Cerca il nickname di un amico e chiedi l'amicizia: quando accetta potete scrivervi.</p>`}</div>
    ${out.length?`<p class="note">In attesa: ${out.map(r=>'@'+esc(comNick(r.to))).join(', ')}</p>`:''}
    <div class="card"><p style="margin:0"><strong>Il tuo amico non ha ancora l'app?</strong></p><button class="btn" type="button" onclick="shareApp()">📤 Invitalo a Fortivo Run</button></div>`; }

function comUser(uid){
  const me=C.user.uid; if(uid===me){ location.hash='community-p'; return ''; }
  comNeedUsers([uid]); const u=C.users[uid]||{}, r=C.reqs[comPair(me,uid)], bl=C.blocked.includes(uid);
  const act = bl ? `<button class="btn" id="comUnblock" data-u="${uid}">Sblocca</button>`
    : r&&r.ok ? `<button class="btn big" id="comDm" data-u="${uid}">💬 Scrivi</button>${u.plan&&RUNPLANS[u.plan.lv]&&rplan.lv!==u.plan.lv?`<button class="btn ghost big" id="comPlan" data-lv="${esc(u.plan.lv)}">🏃 Seguiamo il piano insieme</button>`:u.plan&&rplan.lv===u.plan.lv?`<p class="note" style="padding:0">✅ State seguendo lo stesso piano.</p>`:''}`
    : r&&r.from===me ? `<p class="note" style="padding:0">Richiesta inviata, in attesa.</p><button class="btn ghost" data-rej="${r.id}">Annulla richiesta</button>`
    : r ? `<button class="btn big" data-acc="${r.id}">Accetta l'amicizia</button>`
    : `<button class="btn big" id="comAsk" data-u="${uid}">👋 Chiedi amicizia</button>`;
  return `<div class="card comuser">${comAv(uid,true)}<p style="margin:0;font-size:22px"><strong>@${esc(u.nick||'…')}</strong></p>
    ${u.plan?`<p class="note" style="padding:0">Sta seguendo: <b>${esc(u.plan.name)}</b> · ${u.plan.done} ${u.plan.done===1?'seduta fatta':'sedute fatte'}</p>`:''}
    ${u.last?`<p class="note" style="padding:0">Ultima corsa: ${comHM(u.last.t)} · ${kmTxt(u.last.m)} km</p>`:''}
    ${act}</div>
    <div class="combtns"><button class="btn ghost" id="comBlock" data-u="${uid}" ${bl?'hidden':''}>🚫 Blocca</button><button class="btn ghost" id="comRep" data-u="${uid}">⚠️ Segnala</button></div>`; }

function comNewGroup(){ return `<div class="card"><p style="margin:0"><strong>Nuovo gruppo di corsa</strong></p>
  <label class="comlbl">Nome del gruppo<input id="comGName" maxlength="40" placeholder="es. Runner Lungomare"></label>
  <div class="comopts">
    <label class="comopt"><input type="radio" name="comGP" value="0" checked><span><b>🔒 Privato</b><small>Entra solo chi riceve il tuo link d'invito.</small></span></label>
    <label class="comopt"><input type="radio" name="comGP" value="1"><span><b>🌍 Pubblico</b><small>Lo vedono e possono entrare tutti quelli che hanno l'app.</small></span></label></div>
  <p class="err" id="comErr"></p><button class="btn big" id="comGGo">Crea gruppo</button>
  <p class="note" style="padding:0">Massimo ${COM_LIM.group} persone per gruppo.</p></div>`; }
function comPublic(){
  if(!C.pubList){ C.pubList='load'; C.db.collection('chats').where('pub','==',true).limit(50).get().then(s=>{ C.pubList=[]; s.forEach(d=>C.pubList.push({id:d.id,...d.data()})); comPaint(); }).catch(e=>{ C.pubList=[]; comErr(e); comPaint(); }); }
  const L=Array.isArray(C.pubList)?C.pubList.slice().sort((a,b)=>b.members.length-a.members.length):null;
  return `<div class="group-title"><h2>Gruppi pubblici</h2></div>${!L?'<p class="note">Carico…</p>':`<div class="list comlist">${L.map(g=>`<a class="comrow" href="#community-${g.members.includes(C.user.uid)?'c':'j'}-${g.id}">${comGrpAv(g)}<span class="comrt"><b>${esc(g.name)}</b><small>${g.members.length} ${g.members.length===1?'persona':'persone'}</small></span>${chev}</a>`).join('')||'<p class="note">Ancora nessun gruppo pubblico: crea il primo!</p>'}</div>`}`; }
function comJoin(cid){
  if(C.chats[cid]){ location.hash='community-c-'+cid; return ''; }
  if(!C.jg || C.jg.id!==cid){ C.jg={id:cid}; C.db.doc('chats/'+cid).get().then(d=>{ C.jg=d.exists?{id:cid,...d.data()}:{id:cid,priv:1}; comPaint(); }).catch(()=>{ C.jg={id:cid,priv:1}; comPaint(); }); }
  const g=C.jg;
  return `<div class="card comuser">${comGrpAv(g.name?g:{pub:false},true)}<p style="margin:0;font-size:22px"><strong>${g.name?esc(g.name):'Gruppo privato'}</strong></p>
    ${g.members?`<p class="note" style="padding:0">${g.members.length} ${g.members.length===1?'persona':'persone'}</p>`:''}
    <p class="note" style="padding:0">Entrando, gli altri del gruppo vedono il tuo nickname e possono leggere i tuoi messaggi.</p>
    <p class="err" id="comErr"></p><button class="btn big" id="comJoinGo" data-c="${esc(cid)}">Entra nel gruppo</button></div>`; }
function comGroupInfo(cid){
  const c=C.chats[cid]; if(!c){ return `<p class="note">Gruppo non trovato.</p>`; } const me=C.user.uid, own=c.owner===me;
  const link=comLink(cid);
  return `<div class="card comuser">${comGrpAv(c,true)}<p style="margin:0;font-size:22px"><strong>${esc(c.name)}</strong></p><p class="note" style="padding:0">${c.pub?'🌍 Gruppo pubblico':'🔒 Gruppo privato'} · ${c.members.length} di ${COM_LIM.group}</p>
    <button class="btn" id="comInv" data-c="${cid}">🔗 Invita con un link</button><p class="note comcode" style="padding:0">${esc(link)}</p></div>
    <div class="group-title"><h2>Membri</h2></div>
    <div class="list comlist">${c.members.map(u=>`<div class="comrow">${comAv(u)}<a class="comrt" href="#community-u-${u}"><b>@${esc(comNick(u))}${u===c.owner?' · creatore':''}</b></a>${own&&u!==me?`<button class="btn ghost small" data-kick="${u}">Togli</button>`:''}</div>`).join('')}</div>
    <div class="combtns">${own?`<button class="btn ghost" id="comGDel" data-c="${cid}">🗑 Elimina il gruppo</button>`:`<button class="btn ghost" id="comLeave" data-c="${cid}">Esci dal gruppo</button>`}</div>`; }
const comLink = cid => location.origin+location.pathname+'#community-j-'+cid;

/* ---------------- chat (stanza) ---------------- */
const COM_EMO = ['👍','💪','🏃','🏃‍♀️','🔥','👏','😀','😂','😅','🥵','💦','⏱️','🏁','🎉','❤️','🙏','👋','☀️','🌧️','📍'];
function comRoom(cid, soft){
  const c=C.chats[cid];
  if(!c){ $app.innerHTML=`<section class="view com"><a class="comback" href="#community">‹ Community</a><p class="note">${Object.keys(C.chats).length?'Chat non trovata.':'Carico…'}</p></section>`; return; }
  const me=C.user.uid, o=c.type==='dm'?c.members.find(m=>m!==me):null, q=C.quota.d===comToday()?C.quota:{n:0,a:0};
  if(C.room!==cid) comRoomOn(cid);
  const box=document.getElementById('comMsgs'), stick=!box || box.scrollHeight-box.scrollTop-box.clientHeight<60, draft=(document.getElementById('comTxt')||{}).value;
  $app.innerHTML = `<section class="view com comroom">
    <div class="comtop"><a href="#community" class="comx" aria-label="Indietro">‹</a><a class="comtt" href="#community-${o?'u-'+o:'g-'+cid}">${o?comAv(o):comGrpAv(c)}<span><b>${esc(comTitle(c))}</b><small>${o?'tocca per il profilo':c.members.length+' persone · tocca per info e invito'}</small></span></a></div>
    <div class="commsgs" id="comMsgs">${comMsgsHTML(c)}</div>
    <div class="comsel" id="comSel" hidden></div>
    <div id="comPollF" hidden>${comPollForm()}</div>
    <div class="comemo" id="comEmo" hidden>${COM_EMO.map(e=>`<button type="button" data-emo="${e}">${e}</button>`).join('')}</div>
    <div class="combar" id="comBar">
      <button type="button" class="comib" id="comEmoB" aria-label="Emoji">🙂</button><button type="button" class="comib" id="comPollB" aria-label="Sondaggio">📊</button>
      <textarea id="comTxt" rows="1" maxlength="${COM_LIM.len}" placeholder="Messaggio"></textarea>
      <button type="button" class="comib" id="comMic" aria-label="Messaggio vocale" ${q.a>=COM_LIM.audio?'disabled':''}>🎤</button>
      <button type="button" class="comsend" id="comSend" aria-label="Invia">➤</button></div>
    <p class="note comq" id="comQ">Oggi: ${q.n}/${COM_LIM.day} messaggi · ${q.a}/${COM_LIM.audio} vocali · <span id="comLen">0</span>/${COM_LIM.len}</p>
  </section>`;
  if(draft){ const t=document.getElementById('comTxt'); t.value=draft; document.getElementById('comLen').textContent=draft.length; }
  const b=document.getElementById('comMsgs'); if(stick || !soft) b.scrollTop=b.scrollHeight;
  comBind(); comRead(c);
}
function comMsgsHTML(c){
  const me=C.user.uid, other=c.type==='dm'?c.members.find(m=>m!==me):null, oRead=other?comTs(c.read&&c.read[other]):0, lim=Date.now()-COM_LIM.days*864e5;
  let day='';
  const M=C.msgs.filter(m=>!C.blocked.includes(m.u) && (comTs(m.t)||Date.now())>lim);
  if(!M.length) return `<p class="note comempty">Scrivi il primo messaggio. I messaggi si cancellano da soli dopo ${COM_LIM.days} giorni.</p>`;
  return M.map(m=>{ const t=comTs(m.t)||Date.now(), d=new Date(t).toLocaleDateString('it-IT',{weekday:'long',day:'numeric',month:'long'}), mine=m.u===me;
    const sep = d!==day ? (day=d, `<p class="comday">${esc(d)}</p>`) : '';
    const tick = mine && other ? (m.t&&oRead>=t ? '<i class="comtk rd">✓✓</i>' : m.t ? '<i class="comtk">✓</i>' : '<i class="comtk">🕓</i>') : mine && !m.t ? '<i class="comtk">🕓</i>' : '';
    return sep+`<div class="commsg${mine?' mine':''}" data-mid="${m.id}" data-u="${m.u}">${!mine&&c.type==='group'?`<span class="comwho">@${esc(comNick(m.u))}</span>`:''}${m.po?comPollHTML(m):m.au?`<button type="button" class="comaud" data-aud="${m.id}">▶ <span>Vocale · 0:${String(m.au).padStart(2,'0')}</span></button>`:`<span class="comtx">${esc(m.x)}</span>`}<span class="comtm">${comHM(t).length>5?'':comHM(t)}${tick}</span></div>`; }).join(''); }
function comRoomOn(cid){
  comRoomOff(); C.room=cid; C.msgs=[];
  const ref=C.db.collection('chats/'+cid+'/msgs'), since=new Date(Date.now()-COM_LIM.days*864e5);
  C.roomUnsub = ref.where('t','>',since).orderBy('t').limitToLast(200).onSnapshot(s=>{
    C.msgs=[]; s.forEach(d=>C.msgs.push({id:d.id, ...d.data({serverTimestamps:'estimate'}), ...(d.metadata.hasPendingWrites?{}:{})}));
    s.docChanges().forEach(ch=>{ if(ch.type==='added' && !ch.doc.metadata.hasPendingWrites){} });
    if(view==='community' && C.path==='-c-'+cid){ const b=document.getElementById('comMsgs'); if(b){ const st=b.scrollHeight-b.scrollTop-b.clientHeight<60; b.innerHTML=comMsgsHTML(C.chats[cid]); if(st) b.scrollTop=b.scrollHeight; comBindMsgs(); } comRead(C.chats[cid]); }
  }, comErr);
  // pulizia: chi apre la chat cancella i messaggi più vecchi di 7 giorni (le regole lo permettono a tutti i membri)
  ['msgs','audio'].forEach(k=> C.db.collection('chats/'+cid+'/'+k).where('t','<',since).limit(100).get().then(s=>s.forEach(d=>d.ref.delete().catch(()=>{}))).catch(()=>{}));
}
function comRoomOff(){ if(C.roomUnsub){ try{C.roomUnsub()}catch(e){} } C.roomUnsub=null; C.room=null; C.msgs=[]; comRecStop(true); if(C.audio){ try{C.audio.pause()}catch(e){} C.audio=null; } }
function comRead(c){ if(!c || document.visibilityState!=='visible') return; const me=C.user.uid, l=c.last;
  C.readT=C.readT||{}; if(l && l.u!==me && comTs(l.t)>comTs(c.read&&c.read[me]) && C.readT[c.id]!==comTs(l.t)){ C.readT[c.id]=comTs(l.t); C.db.doc('chats/'+c.id).update({['read.'+me]: comFS().serverTimestamp()}).catch(comErr); } }
// invio: messaggio + contatore del giorno + "ultimo messaggio" della chat, tutto insieme
function comSend(cid, text, audioB64, dur, poll){
  const me=C.user.uid, today=comToday(), q=C.quota.d===today?C.quota:{d:today,n:0,a:0};
  if(q.n>=COM_LIM.day) return Promise.reject(new Error('day'));
  if(audioB64 && q.a>=COM_LIM.audio) return Promise.reject(new Error('audio'));
  const db=C.db, b=db.batch(), mref=db.collection('chats/'+cid+'/msgs').doc(), ts=comFS().serverTimestamp();
  const m={u:me, x:text||'', t:ts}; if(poll){ m.po={o:poll}; m.v={}; } if(audioB64) m.au=Math.max(1,Math.min(COM_LIM.sec,Math.round(dur)));
  b.set(mref, m);
  if(audioB64) b.set(db.doc('chats/'+cid+'/audio/'+mref.id), {u:me, b:audioB64, t:ts});
  const nq={d:today, n:q.n+1, a:q.a+(audioB64?1:0)}; b.set(db.doc('quota/'+me), nq);
  b.update(db.doc('chats/'+cid), {last:{u:me, x:(poll?'📊 ':'')+(text||'').slice(0,80), t:ts, ...(audioB64?{au:1}:{})}, ['read.'+me]:ts});
  C.quota=nq; return b.commit().catch(e=>{ comErr(e); C.quota=q; throw e; });
}
function comDelMsg(cid, mid){
  const b=C.db.batch(), m=C.msgs.find(x=>x.id===mid); b.delete(C.db.doc('chats/'+cid+'/msgs/'+mid)); if(m&&m.au) b.delete(C.db.doc('chats/'+cid+'/audio/'+mid));
  return b.commit().then(()=>{ const c=C.chats[cid]; if(c && c.last && comTs(c.last.t)===comTs(m&&m.t)) C.db.doc('chats/'+cid).update({last:{u:C.user.uid, x:'🚫 Messaggio eliminato', t:c.last.t}}).catch(()=>{}); }).catch(comErr); }

function comPollHTML(m){ const v=m.v||{}, me=C.user.uid, tot=Object.keys(v).length;
  return `<span class="compoll"><b>📊 ${esc(m.x)}</b>${m.po.o.map((o,i)=>{ const who=Object.keys(v).filter(u=>v[u]===i), n=who.length, pc=tot?Math.round(n/tot*100):0;
    return `<button type="button" class="compo${v[me]===i?' on':''}" data-vote="${i}" data-pm="${m.id}"><span class="compob" style="width:${pc}%"></span><span class="compot">${v[me]===i?'✔ ':''}${esc(o)}</span><span class="compon">${n}</span>${n?`<small>${who.map(u=>'@'+esc(comNick(u))).join(', ')}</small>`:''}</button>`; }).join('')}<small class="compoh">${tot} ${tot===1?'voto':'voti'} · tocca per votare o cambiare</small></span>`; }
function comPollForm(){ return `<div class="card compollf"><p style="margin:0"><strong>📊 Nuovo sondaggio</strong></p>
  <input id="comPQ" maxlength="150" placeholder="Domanda, es. Chi corre oggi alle 17?">
  ${[0,1,2,3].map(i=>`<input class="comPO" maxlength="40" placeholder="${i<2?'Risposta '+(i+1):'Risposta '+(i+1)+' (se vuoi)'}" value="${['Sì','No','',''][i]}">`).join('')}
  <div class="combtns" style="margin:0"><button class="btn" id="comPGo">Invia sondaggio</button><button class="btn ghost" id="comPX">Annulla</button></div></div>`; }
/* vocali: max 35 secondi, compressi (Opus ~16 kbit/s ≈ 70 KB) e salvati nel database */
function comRecStart(){
  if(C.rec) return; const q=C.quota.d===comToday()?C.quota:{n:0,a:0};
  if(q.a>=COM_LIM.audio) return comToast(`Hai già mandato ${COM_LIM.audio} vocali oggi.`);
  if(!navigator.mediaDevices || !window.MediaRecorder) return comToast('Questo telefono non registra audio dal browser.');
  navigator.mediaDevices.getUserMedia({audio:true}).then(st=>{
    const types=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4','audio/webm'], mt=types.find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t))||'';
    const r=new MediaRecorder(st, {...(mt?{mimeType:mt}:{}), audioBitsPerSecond:16000}), ch=[];
    C.rec={r, st, ch, t0:Date.now(), send:false};
    r.ondataavailable=e=>{ if(e.data&&e.data.size) ch.push(e.data); };
    r.onstop=()=>{ st.getTracks().forEach(t=>t.stop()); const rec=C.rec; C.rec=null; clearInterval(rec&&rec.iv); comRecBar(false);
      if(!rec || !rec.send) return; const dur=(Date.now()-rec.t0)/1000; if(dur<1) return;
      const blob=new Blob(ch,{type:r.mimeType||mt||'audio/webm'}), fr=new FileReader();
      fr.onload=()=>{ const b64=String(fr.result); if(b64.length>160000) return comToast('Vocale troppo pesante, riprova più corto.');
        comSend(C.room, '', b64, dur).catch(e=>comToast(e.message==='audio'?`Hai già mandato ${COM_LIM.audio} vocali oggi.`:'Non inviato: controlla internet.')); };
      fr.readAsDataURL(blob); };
    r.start(); C.rec.iv=setInterval(()=>{ const s=(Date.now()-C.rec.t0)/1000; const e=document.getElementById('comRecT'); if(e) e.textContent='0:'+String(Math.floor(s)).padStart(2,'0')+' / 0:'+COM_LIM.sec; if(s>=COM_LIM.sec){ C.rec.send=true; r.stop(); } },250);
    comRecBar(true);
  }).catch(()=>comToast('Permetti il microfono per mandare un vocale.')); }
function comRecStop(cancel){ if(!C.rec) return; C.rec.send=!cancel; try{ C.rec.r.stop(); }catch(e){} }
function comRecBar(on){ const b=document.getElementById('comBar'); if(!b) return;
  if(on){ b.dataset.rec='1'; b.innerHTML=`<button type="button" class="comib" id="comRecX" aria-label="Annulla">✕</button><span class="comrec"><i></i>Registro… <b id="comRecT">0:00 / 0:${COM_LIM.sec}</b></span><button type="button" class="comsend" id="comRecOk" aria-label="Invia vocale">➤</button>`;
    document.getElementById('comRecX').onclick=()=>comRecStop(true); document.getElementById('comRecOk').onclick=()=>comRecStop(false); }
  else if(b.dataset.rec){ comRoom(C.room, true); } }
function comPlay(cid, mid, btn){
  if(C.audio){ try{C.audio.pause()}catch(e){} const same=C.audio._mid===mid; C.audio=null; document.querySelectorAll('.comaud.on').forEach(x=>x.classList.remove('on')); if(same) return; }
  btn.classList.add('on');
  C.db.doc('chats/'+cid+'/audio/'+mid).get().then(d=>{ if(!d.exists) return comToast('Vocale non più disponibile.');
    const a=new Audio(d.data().b); a._mid=mid; C.audio=a; a.onended=()=>{ btn.classList.remove('on'); C.audio=null; }; a.play().catch(()=>comToast('Non riesco a riprodurre il vocale.')); }).catch(()=>{ btn.classList.remove('on'); comToast('Controlla internet.'); }); }
function comToast(t){ const e=document.createElement('div'); e.className='comtoast'; e.textContent=t; document.body.appendChild(e); setTimeout(()=>e.remove(),3200); }

/* ---------------- azioni ---------------- */
function comBind(){
  const $=id=>document.getElementById(id), on=(id,f)=>{ const e=$(id); if(e) e.onclick=f; };
  const me=C.user&&C.user.uid, db=C.db;
  on('comRetry', ()=>{ C.st='off'; viewCommunity(C.path); });
  const age=$('comAge'), ok=$('comOk'), inb=$('comIn'); if(age&&ok&&inb){ const f=()=>{ inb.disabled=!(age.checked&&ok.checked); }; age.onchange=f; ok.onchange=f;
    inb.onclick=()=>{ store.set('com-age16', Date.now());
      if(COM_EMU) return C.auth.signInAnonymously().catch(comErr);
      const p=new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({prompt:'select_account'});
      C.auth.signInWithPopup(p).catch(e=>{ if(/popup/.test(e.code||'')) C.auth.signInWithRedirect(p); else comToast('Accesso non riuscito: riprova.'); }); }; }
  // profilo
  const phIn=$('comPhIn'); if(phIn) phIn.onchange=()=>{ const f=phIn.files[0]; if(!f) return; comPhoto(f).then(u=>{ C.newPh=u; $('comPh').innerHTML=`<img class="comav big" src="${u}" alt="">`; }).catch(()=>comToast('Foto non valida.')); };
  on('comPhDel', ()=>{ C.newPh=''; $('comPh').innerHTML='<span class="comav big">📷</span>'; });
  on('comSave', ()=>{ const n=($('comNick').value||'').trim().toLowerCase(), err=$('comErr');
    if(!/^[a-z0-9_.]{3,20}$/.test(n)){ err.textContent='Nickname non valido: da 3 a 20 caratteri, solo lettere minuscole, numeri, punto o trattino basso.'; return; }
    const old=C.me&&C.me.nick, b=db.batch(), data={nick:n, age16:true, t:comFS().serverTimestamp(), ...(C.me&&C.me.plan?{plan:C.me.plan}:{}), ...(C.me&&C.me.last?{last:C.me.last}:{})};
    const ph = C.newPh!==undefined ? C.newPh : (C.me&&C.me.photo); if(ph) data.photo=ph;
    if(n!==old) b.set(db.doc('nicks/'+n), {uid:me});
    b.set(db.doc('users/'+me), data);
    if(old && n!==old) b.delete(db.doc('nicks/'+old));
    if(!C.me) b.set(db.doc('priv/'+me), {blocked:[]});
    $('comSave').disabled=true;
    b.commit().then(()=>{ C.newPh=undefined; comToast('Profilo salvato.'); location.hash='community'; }).catch(e=>{ comErr(e); const sv=$('comSave'), er=$('comErr'); if(sv) sv.disabled=false; if(er) er.textContent = n!==old ? 'Questo nickname è già preso: provane un altro.' : 'Non salvato: controlla internet.'; }); });
  on('comOut', ()=>{ comShareOff(); C.auth.signOut(); location.hash='community'; });
  on('comDel', ()=>{ const b=$('comDel'); if(!b.dataset.sure){ b.dataset.sure='1'; b.textContent='Sicuro? Premi ancora per cancellare tutto'; return; } comDelete(); });
  // tab
  $app.querySelectorAll('[data-comtab]').forEach(b=>b.onclick=()=>{ C.tab=b.dataset.comtab; store.set('com-tab',C.tab); if(C.tab!=='vicino') comNearOff(); viewCommunity('', true); });
  // amici
  const qgo=()=>{ const q=($('comQ').value||'').trim().toLowerCase().replace(/^@/,''); C.q=q; if(q.length<2) return;
    db.collection('users').where('nick','>=',q).where('nick','<=',q+'').limit(10).get().then(s=>{ C.qres=[]; s.forEach(d=>{ if(d.id!==me && !C.blocked.includes(d.id)){ C.users[d.id]=d.data(); C.qres.push({id:d.id,...d.data()}); } }); comPaint(); }).catch(comErr); };
  on('comQGo', qgo); const qi=$('comQ'); if(qi) qi.onkeydown=e=>{ if(e.key==='Enter') qgo(); };
  $app.querySelectorAll('[data-acc]').forEach(b=>b.onclick=()=>db.doc('reqs/'+b.dataset.acc).update({ok:true, t:comFS().serverTimestamp()}).then(()=>comToast('Ora siete amici!')).catch(comErr));
  $app.querySelectorAll('[data-rej]').forEach(b=>b.onclick=()=>db.doc('reqs/'+b.dataset.rej).delete().catch(comErr));
  on('comAsk', ()=>{ const u=$('comAsk').dataset.u; db.doc('reqs/'+comPair(me,u)).set({from:me, to:u, ok:false, t:comFS().serverTimestamp()}).then(()=>comToast('Richiesta inviata.')).catch(e=>{ comErr(e); comToast('Non è possibile chiedere l\'amicizia a questa persona.'); }); });
  on('comDm', ()=>{ const u=$('comDm').dataset.u, id=comPair(me,u);
    (C.chats[id] ? Promise.resolve() : db.doc('chats/'+id).get().then(d=>d.exists?null:db.doc('chats/'+id).set({type:'dm', members:[me,u].sort(), read:{}, last:null, t:comFS().serverTimestamp()})))
      .then(()=>{ location.hash='community-c-'+id; }).catch(e=>{ comErr(e); comToast('Chat non disponibile.'); }); });
  on('comPlan', ()=>{ const lv=$('comPlan').dataset.lv; if(!RUNPLANS[lv]) return; rplan.lv=lv; rpSave(); comProfSync(); comToast('Piano scelto: '+RUNPLANS[lv].name+'. Lo trovi nella pagina Corsa.'); comPaint(); });
  on('comBlock', ()=>{ const u=$('comBlock').dataset.u, b=$('comBlock'); if(!b.dataset.sure){ b.dataset.sure='1'; b.textContent='Sicuro? Non vedrai più i suoi messaggi'; return; } comBlockU(u); });
  on('comUnblock', ()=>{ db.doc('priv/'+me).set({blocked:comFS().arrayRemove($('comUnblock').dataset.u)},{merge:true}).catch(comErr); });
  on('comRep', ()=>comReport($('comRep').dataset.u, '', '', ''));
  // gruppi
  on('comGGo', ()=>{ const n=($('comGName').value||'').trim(), pub=(document.querySelector('input[name=comGP]:checked')||{}).value==='1';
    if(n.length<3){ $('comErr').textContent='Scrivi un nome di almeno 3 lettere.'; return; }
    const id=comCode(); $('comGGo').disabled=true;
    db.doc('chats/'+id).set({type:'group', name:n, pub, owner:me, members:[me], read:{}, last:null, t:comFS().serverTimestamp()})
      .then(()=>{ C.pubList=null; location.hash='community-g-'+id; }).catch(e=>{ comErr(e); $('comGGo').disabled=false; $('comErr').textContent='Non creato: controlla internet.'; }); });
  const codeGo=()=>{ let v=($('comCode').value||'').trim(); const m=v.match(/community-j-([A-Za-z0-9]+)/); if(m) v=m[1]; if(v.length<6) return comToast('Codice non valido.'); location.hash='community-j-'+v; };
  on('comCodeGo', codeGo);
  on('comJoinGo', ()=>{ const id=$('comJoinGo').dataset.c; $('comJoinGo').disabled=true;
    db.doc('chats/'+id).update({members:comFS().arrayUnion(me)}).then(()=>{ C.pubList=null; location.hash='community-c-'+id; })
      .catch(e=>{ comErr(e); $('comJoinGo').disabled=false; $('comErr').textContent='Non riesco a entrare: il link non è valido o il gruppo è pieno.'; }); });
  on('comInv', ()=>{ const id=$('comInv').dataset.c, c=C.chats[id], url=comLink(id), t=`Corri con noi nel gruppo "${c?c.name:''}" su Fortivo Run: ${url}`;
    if(navigator.share) navigator.share({title:'Fortivo Run', text:t}).catch(()=>{}); else navigator.clipboard.writeText(url).then(()=>comToast('Link copiato.')).catch(()=>{}); });
  $app.querySelectorAll('[data-kick]').forEach(b=>b.onclick=()=>db.doc('chats/'+C.path.slice(3)).update({members:comFS().arrayRemove(b.dataset.kick)}).catch(comErr));
  on('comLeave', ()=>{ const id=$('comLeave').dataset.c; db.collection('chats/'+id+'/live').doc(me).delete().catch(()=>{}); db.doc('chats/'+id).update({members:comFS().arrayRemove(me)}).then(()=>{ location.hash='community'; }).catch(comErr); });
  on('comGDel', ()=>{ const b=$('comGDel'); if(!b.dataset.sure){ b.dataset.sure='1'; b.textContent='Sicuro? Il gruppo sparisce per tutti'; return; } db.doc('chats/'+b.dataset.c).delete().then(()=>{ location.hash='community'; }).catch(comErr); });
  // vicino
  on('comNearGo', comNearOn);
  // stanza
  const tx=$('comTxt'); if(tx){ const cid=C.room;
    tx.oninput=()=>{ $('comLen').textContent=tx.value.length; tx.style.height='auto'; tx.style.height=Math.min(120,tx.scrollHeight)+'px'; };
    const send=()=>{ const v=tx.value.trim(); if(!v) return; if(v.length>COM_LIM.len) return comToast(`Massimo ${COM_LIM.len} caratteri.`);
      tx.value=''; $('comLen').textContent='0'; comSend(cid, v).then(()=>{ const q=$('comQ'); if(q) q.firstChild.textContent=`Oggi: ${C.quota.n}/${COM_LIM.day} messaggi · ${C.quota.a}/${COM_LIM.audio} vocali · `; })
        .catch(e=>{ tx.value=v; comToast(e.message==='day'?`Hai già mandato ${COM_LIM.day} messaggi oggi. Domani si riparte!`:'Non inviato: controlla internet.'); }); };
    on('comSend', send); tx.onkeydown=e=>{ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); send(); } };
    on('comEmoB', ()=>{ const e=$('comEmo'); e.hidden=!e.hidden; });
    $app.querySelectorAll('[data-emo]').forEach(b=>b.onclick=()=>{ if(tx.value.length+b.dataset.emo.length>COM_LIM.len) return; tx.value+=b.dataset.emo; tx.oninput(); });
    on('comMic', comRecStart);
    on('comPollB', ()=>{ const f=$('comPollF'); f.hidden=!f.hidden; if(!f.hidden) $('comPQ').focus(); });
    on('comPX', ()=>{ $('comPollF').hidden=true; });
    on('comPGo', ()=>{ const q=$('comPQ').value.trim(), o=[...document.querySelectorAll('.comPO')].map(x=>x.value.trim()).filter(Boolean);
      if(q.length<3) return comToast('Scrivi la domanda.'); if(o.length<2) return comToast('Servono almeno 2 risposte.');
      comSend(cid, q.slice(0,150), null, 0, o.slice(0,4).map(x=>x.slice(0,40))).then(()=>{ const f=$('comPollF'); if(f) f.hidden=true; })
        .catch(e=>comToast(e.message==='day'?`Hai già mandato ${COM_LIM.day} messaggi oggi.`:'Non inviato: controlla internet.')); });
    comBindMsgs(); }
}
function comBindMsgs(){
  const cid=C.room, me=C.user.uid, sel=document.getElementById('comSel'); if(!cid) return;
  $app.querySelectorAll('[data-aud]').forEach(b=>b.onclick=e=>{ e.stopPropagation(); comPlay(cid, b.dataset.aud, b); });
  $app.querySelectorAll('[data-vote]').forEach(b=>b.onclick=e=>{ e.stopPropagation(); const i=+b.dataset.vote, m=C.msgs.find(x=>x.id===b.dataset.pm), cur=m&&m.v&&m.v[me];
    C.db.doc('chats/'+cid+'/msgs/'+b.dataset.pm).update({['v.'+me]: cur===i ? comFS().delete() : i}).catch(comErr); });
  $app.querySelectorAll('.commsg').forEach(el=>el.onclick=()=>{ const mid=el.dataset.mid, u=el.dataset.u, m=C.msgs.find(x=>x.id===mid);
    $app.querySelectorAll('.commsg.sel').forEach(x=>x.classList.remove('sel')); el.classList.add('sel');
    sel.hidden=false; sel.innerHTML = u===me ? `<button class="btn small" id="comSelDel">🗑 Elimina per tutti</button><button class="btn ghost small" id="comSelX">Annulla</button>`
      : `<button class="btn ghost small" id="comSelRep">⚠️ Segnala</button><button class="btn ghost small" id="comSelBl">🚫 Blocca @${esc(comNick(u))}</button><button class="btn ghost small" id="comSelX">Annulla</button>`;
    const close=()=>{ sel.hidden=true; el.classList.remove('sel'); };
    document.getElementById('comSelX').onclick=close;
    const d=document.getElementById('comSelDel'); if(d) d.onclick=()=>{ close(); comDelMsg(cid, mid); };
    const r=document.getElementById('comSelRep'); if(r) r.onclick=()=>{ close(); comReport(u, cid, mid, m?(m.au?'[vocale]':m.x):''); };
    const bl=document.getElementById('comSelBl'); if(bl) bl.onclick=()=>{ if(!bl.dataset.sure){ bl.dataset.sure='1'; bl.textContent='Sicuro? Premi ancora'; return; } close(); comBlockU(u); };
  }); }
function comBlockU(u){ const me=C.user.uid; C.db.doc('priv/'+me).set({blocked:comFS().arrayUnion(u)},{merge:true}).then(()=>{ C.db.doc('reqs/'+comPair(me,u)).delete().catch(()=>{}); comToast('Bloccato. Non vedrai più i suoi messaggi e non potrà scriverti.'); }).catch(comErr); }
function comReport(who, cid, mid, x){
  const why=prompt('Perché lo segnali? (es. offese, spam, comportamento pericoloso)'); if(why==null) return;
  C.db.collection('reports').add({by:C.user.uid, who, cid:cid||'', mid:mid||'', x:String(x||'').slice(0,300)+(why?' | '+why.slice(0,90):''), why:'', t:comFS().serverTimestamp()})
    .then(()=>comToast('Segnalazione inviata. Grazie.')).catch(comErr); }
function comCode(){ const a='abcdefghjkmnpqrstuvwxyz23456789', r=crypto.getRandomValues(new Uint8Array(12)); return Array.from(r,x=>a[x%a.length]).join(''); }
function comPhoto(f){ return new Promise((ok,ko)=>{ const u=URL.createObjectURL(f), im=new Image(); im.onload=()=>{ const s=160, c=document.createElement('canvas'); c.width=c.height=s; const k=Math.min(im.width,im.height);
  c.getContext('2d').drawImage(im,(im.width-k)/2,(im.height-k)/2,k,k,0,0,s,s); URL.revokeObjectURL(u); let d=c.toDataURL('image/webp',0.72); if(!d.startsWith('data:image/webp')) d=c.toDataURL('image/jpeg',0.72); d.length<38000?ok(d):ko(); }; im.onerror=ko; im.src=u; }); }
function comDelete(){ const me=C.user.uid, db=C.db; comShareOff();
  const jobs=[db.doc('live/'+me).delete(), db.doc('priv/'+me).delete(), db.doc('quota/'+me).delete()];
  Object.values(C.reqs).forEach(r=>jobs.push(db.doc('reqs/'+r.id).delete()));
  Object.values(C.chats).filter(c=>c.type==='group').forEach(c=>{ jobs.push(db.doc('chats/'+c.id+'/live/'+me).delete()); jobs.push(c.owner===me ? db.doc('chats/'+c.id).delete() : db.doc('chats/'+c.id).update({members:comFS().arrayRemove(me)})); });
  Promise.all(jobs.map(p=>p.catch(()=>{}))).then(()=>{ const n=C.me&&C.me.nick; return Promise.all([n?db.doc('nicks/'+n).delete().catch(()=>{}):0]); })
    .then(()=>db.doc('users/'+me).delete()).then(()=>C.auth.currentUser.delete().catch(()=>C.auth.signOut()))
    .then(()=>{ store.del('com-share'); comToast('Account cancellato.'); location.hash='community'; }).catch(e=>{ comErr(e); comToast('Non riuscito: controlla internet e riprova.'); }); }

/* ---------------- chi corre vicino ---------------- */
const comCell = (lat,lng)=> Math.floor(lat*10)+'_'+Math.floor(lng*10);
const comCells = (lat,lng)=>{ const a=[]; for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) a.push(comCell(lat+i/10,lng+j/10)); return [...new Set(a)]; };
function comDist(a,b){ const R=6371e3, r=x=>x*Math.PI/180, dl=r(b[0]-a[0]), dn=r(b[1]-a[1]); const h=Math.sin(dl/2)**2+Math.cos(r(a[0]))*Math.cos(r(b[0]))*Math.sin(dn/2)**2; return 2*R*Math.asin(Math.sqrt(h)); }
function comNearHTML(){
  if(!C.near) return `<div class="card"><p style="margin:0"><strong>Chi sta correndo adesso vicino a te</strong></p>
    <p class="note" style="padding:0">Vedi solo chi sta correndo in questo momento e ha scelto di farsi vedere. I tuoi amici dei gruppi li vedi nel punto preciso, gli altri solo nella zona (circa 1 km).</p>
    <p class="note" style="padding:0">Per guardare uso la tua posizione solo sul telefono: non la mando a nessuno.</p>
    <button class="btn big" id="comNearGo">📍 Mostra chi corre ora</button></div>${comShareInfo()}`;
  if(C.near==='load') return `<p class="note">Cerco la tua posizione…</p>`;
  if(C.near==='err') return `<div class="card"><p class="note" style="padding:0">Non riesco a leggere la posizione. Attiva il GPS e permetti la posizione all'app.</p><button class="btn" id="comNearGo">Riprova</button></div>`;
  const me=C.user.uid, here=C.here, now=Date.now(), L=[];
  Object.values(C.nearData||{}).forEach(x=>{ if(x.uid===me || C.blocked.includes(x.uid) || now-comTs(x.t)>120000) return; const d=comDist(here,[x.lat,x.lng]); if(d>15000) return; L.push({...x, d}); });
  const seen={}; const R=L.sort((a,b)=>(a.g?0:1)-(b.g?0:1)||a.d-b.d).filter(x=>seen[x.uid]?false:(seen[x.uid]=1)); comNeedUsers(R.map(x=>x.uid));
  const W=300, sc=W/2/5000, pt=x=>{ const dy=(x.lat-here[0])*111320, dx=(x.lng-here[1])*111320*Math.cos(here[0]*Math.PI/180); return [W/2+Math.max(-1,Math.min(1,dx/5000))*W/2*0.96, W/2-Math.max(-1,Math.min(1,dy/5000))*W/2*0.96]; };
  const svg=`<svg class="comradar" viewBox="0 0 ${W} ${W}" role="img" aria-label="Corridori vicino a te">${[1000,2500,5000].map(r=>`<circle cx="${W/2}" cy="${W/2}" r="${r*sc}" fill="none" stroke="var(--line)" stroke-width="1.5"/><text x="${W/2+4}" y="${W/2-r*sc+14}" font-size="11" fill="var(--muted)">${r/1000} km</text>`).join('')}
    ${R.map(x=>{ const [px,py]=pt(x); return x.g ? `<circle cx="${px}" cy="${py}" r="7" fill="var(--green)" stroke="#fff" stroke-width="2"/><text x="${px+10}" y="${py+4}" font-size="12" fill="var(--fg)">@${esc(comNick(x.uid))}</text>` : `<circle cx="${px}" cy="${py}" r="${Math.max(10,600*sc)}" fill="var(--red)" opacity=".22"/>`; }).join('')}
    <circle cx="${W/2}" cy="${W/2}" r="8" fill="var(--blue)" stroke="#fff" stroke-width="3"/><text x="${W/2+12}" y="${W/2+5}" font-size="13" font-weight="700" fill="var(--fg)">Tu</text></svg>`;
  return `<div class="card comnear">${svg}<p class="note" style="padding:0">🟢 punto preciso = amici del tuo gruppo · 🔴 cerchio = zona di chi ha scelto "Tutti"</p></div>
    <div class="list comlist">${R.map(x=>`<a class="comrow" href="#community-u-${x.uid}">${comAv(x.uid)}<span class="comrt"><b>@${esc(comNick(x.uid))}${x.g?' · '+esc(x.g):''}</b><small>${x.g?'a '+kmTxt(x.d)+' km da te':'zona a circa '+kmTxt(Math.max(1000,Math.round(x.d/500)*500))+' km'} · ${(x.km||0).toLocaleString('it-IT',{maximumFractionDigits:1})} km corsi</small></span>${chev}</a>`).join('') || '<p class="note">In questo momento nessuno sta correndo vicino a te.</p>'}</div>
    ${comShareInfo()}`; }
function comShareInfo(){ return `<p class="note">Per farti vedere tu, scegli "Chi ti vede" nella pagina <a href="#corsa">Corsa</a> prima del via.</p>`; }
function comNearOn(){
  C.near='load'; comPaint();
  navigator.geolocation.getCurrentPosition(p=>{ C.here=[p.coords.latitude,p.coords.longitude]; C.near='on'; C.nearData={}; comNearOff(true);
    const add=(k,x)=>{ C.nearData[k]=x; comPaint(); }, del=k=>{ delete C.nearData[k]; comPaint(); };
    C.nearUnsub.push(C.db.collection('live').where('cell','in',comCells(C.here[0],C.here[1])).onSnapshot(s=>s.docChanges().forEach(ch=>ch.type==='removed'?del('p'+ch.doc.id):add('p'+ch.doc.id,{uid:ch.doc.id,...ch.doc.data({serverTimestamps:'estimate'})})), comErr));
    Object.values(C.chats).filter(c=>c.type==='group').slice(0,10).forEach(c=> C.nearUnsub.push(C.db.collection('chats/'+c.id+'/live').onSnapshot(s=>s.docChanges().forEach(ch=>ch.type==='removed'?del(c.id+ch.doc.id):add(c.id+ch.doc.id,{uid:ch.doc.id, g:c.name, ...ch.doc.data({serverTimestamps:'estimate'})})), comErr)));
    C.nearIv=setInterval(comPaint, 30000);
  }, ()=>{ C.near='err'; comPaint(); }, {enableHighAccuracy:false, timeout:15000, maximumAge:60000}); }
function comNearOff(keep){ C.nearUnsub.forEach(f=>{ try{f()}catch(e){} }); C.nearUnsub=[]; clearInterval(C.nearIv); if(!keep){ C.near=null; C.nearData={}; } }

/* ---------------- condividere la posizione durante la corsa ---------------- */
const comRunning = ()=> !!(typeof corsa!=='undefined' && corsa && !corsa.cd && !corsa.paused && !(corsa.plan&&corsa.plan.tm));
function comShareTick(){
  const s=C.share, ok = C.user && C.me && s.mode!=='io' && comRunning() && corsa.m>=COM_LIM.minM && corsa.last && corsa.last.p && (s.mode!=='gruppo' || C.chats[s.gid]);
  if(!ok){ if(C.pub) comShareOff(); return; }
  if(Date.now()-C.pubT < 15000) return; C.pubT=Date.now();
  const [lat,lng]=corsa.last.p, km=Math.round(corsa.m/100)/10, ts=comFS().serverTimestamp();
  if(s.mode==='tutti'){ const zl=Math.round(lat*100)/100, zn=Math.round(lng*100)/100; C.pub={k:'live/'+C.user.uid};
    C.db.doc(C.pub.k).set({cell:comCell(zl,zn), lat:zl, lng:zn, km, t:ts}).catch(comErr); }
  else { C.pub={k:'chats/'+s.gid+'/live/'+C.user.uid}; C.db.doc(C.pub.k).set({lat:+lat.toFixed(5), lng:+lng.toFixed(5), km, t:ts}).catch(comErr); }
}
// pausa, fine corsa o "Solo io": la posizione sparisce subito
function comShareOff(){ const p=C.pub; C.pub=null; C.pubT=0; if(p && C.db) C.db.doc(p.k).delete().catch(comErr); }
setInterval(comShareTick, 3000);
document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='hidden' && C.pub) comShareOff(); });

/* riquadro nella pagina Corsa: chi ti vede mentre corri (si sceglie ogni volta, di base "Solo io") */
function comRunCard(){
  if(COM_CFG===null && !COM_EMU) return '';
  if(!C.me && typeof corsa!=='undefined' && corsa) return ''; // durante la corsa niente collegamento: si resta sulla corsa
  if(!C.me) return `<a class="card comruncard" href="#community"><span>👥</span><span><b>Community</b><small>Chat, gruppi di corsa e chi corre vicino a te</small></span>${chev}</a>`;
  const s=C.share, G=Object.values(C.chats).filter(c=>c.type==='group');
  if(typeof corsa!=='undefined' && corsa){ const lbl = s.mode==='tutti' ? '🌍 Tutti vedono la tua zona' : s.mode==='gruppo' && C.chats[s.gid] ? '👥 Il gruppo "'+esc(C.chats[s.gid].name)+'" ti vede' : '';
    if(!lbl) return '';
    const st = corsa.paused ? 'In pausa: non sei visibile.' : corsa.m<COM_LIM.minM ? `Sei nascosto fino a ${COM_LIM.minM} m dalla partenza.` : 'Sei visibile mentre corri.';
    return `<div class="card comruncard live"><span>📍</span><span><b>${lbl}</b><small>${st}</small></span><button class="btn ghost small" type="button" id="comStopShare">Smetti</button></div>`; }
  const opt=(m,ic,t,d,dis)=>`<button type="button" class="comopt${s.mode===m?' on':''}" data-share="${m}" ${dis?'disabled':''} aria-pressed="${s.mode===m}"><b>${ic} ${t}</b><small>${d}</small></button>`;
  return `<div class="card comshare"><p style="margin:0"><strong>👥 Chi ti vede mentre corri?</strong> <a href="#community" class="comlink">Community ›</a></p>
    <div class="comopts">${opt('io','🔒','Solo io','Nessuno ti vede')}${opt('gruppo','👥','Il mio gruppo',G.length?'Punto preciso solo ai membri':'Prima entra in un gruppo',!G.length)}${opt('tutti','🌍','Tutti','Solo la zona, mai il punto esatto')}</div>
    ${s.mode==='gruppo'&&G.length?`<select id="comShareG">${G.map(g=>`<option value="${g.id}" ${g.id===s.gid?'selected':''}>${esc(g.name)}</option>`).join('')}</select>`:''}
    <p class="note" style="padding:0">🏠 Appari dopo ${COM_LIM.minM} m, così la partenza resta nascosta. ⏸ In pausa o a fine corsa sparisci subito.</p></div>`; }
function comRunBind(){
  document.querySelectorAll('[data-share]').forEach(b=>b.onclick=()=>{ const m=b.dataset.share, G=Object.values(C.chats).filter(c=>c.type==='group');
    C.share={mode:m, gid: m==='gruppo' ? (C.chats[C.share.gid]?C.share.gid:(G[0]&&G[0].id)||'') : ''}; store.set('com-share',C.share); comInjectRun(); });
  const g=document.getElementById('comShareG'); if(g) g.onchange=()=>{ C.share.gid=g.value; store.set('com-share',C.share); };
  const x=document.getElementById('comStopShare'); if(x) x.onclick=()=>{ C.share={mode:'io',gid:''}; store.set('com-share',C.share); comShareOff(); comInjectRun(); };
}
function comInjectRun(){
  if(view!=='corsa') return; const old=document.getElementById('comRun'); const h=comRunCard();
  if(old){ old.innerHTML=h; } else { if(!h) return;
    // non iscritto e prima di correre: la Community è un collegamento piccolo in fondo alla pagina
    if(!C.me && !(typeof corsa!=='undefined' && corsa)){ const v=document.querySelector('.view.cpre'); if(v){ v.insertAdjacentHTML('beforeend', `<div id="comRun">${h}</div>`); comRunBind(); return; } }
    const at=document.querySelector('.view .seg') || document.querySelector('.view .cdbox') || document.querySelector('.view .chead');
    if(!at) return; at.insertAdjacentHTML('afterend', `<div id="comRun">${h}</div>`); }
  comRunBind(); }


/* stile */
(function(){ const st=document.createElement('style'); st.textContent=`
.com .seg{grid-template-columns:repeat(3,1fr)}
.com .comhead{display:flex;align-items:center;justify-content:space-between;gap:12px}
.comback{display:inline-block;font-weight:600;text-decoration:none;color:var(--muted);margin-bottom:4px}
.comav{width:44px;height:44px;border-radius:50%;flex:none;object-fit:cover;background:var(--sunk);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:19px;color:var(--fg)}
.comav.big{width:96px;height:96px;font-size:40px}.comav.grp{font-size:22px}
.comlist{display:grid;gap:0}
.comrow{display:flex;align-items:center;gap:12px;padding:10px 12px;background:var(--surface);border-bottom:1px solid var(--line);text-decoration:none;color:inherit;min-width:0}
.comrt{flex:1;min-width:0;display:flex;flex-direction:column;text-decoration:none;color:inherit}.comrt b{font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.comrt small{color:var(--muted);font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.comrm{display:flex;flex-direction:column;align-items:flex-end;gap:6px;color:var(--muted);font-size:12px}
.comdot{width:12px;height:12px;border-radius:50%;background:var(--green);display:block}
.combadge{background:var(--red);color:#fff;border-radius:999px;padding:0 7px;font-size:13px}
.combtns{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0}.combtns>*{flex:1}
.comlbl{display:grid;gap:6px;font-weight:600}.comlbl input,.comshare select{font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--fg);min-width:0}
.comline{display:flex;gap:8px}.comline input{flex:1}
.comrules{margin:0;padding-left:4px;list-style:none;display:grid;gap:8px;font-size:15px}
.comchk{display:flex;gap:10px;align-items:center;font-weight:600}.comchk input{width:22px;height:22px}
.comphoto{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.comuser{justify-items:center;text-align:center}
.comopts{display:grid;gap:8px}
.comopt{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;border:1px solid var(--line);background:var(--surface);color:var(--fg);border-radius:12px;padding:10px 12px;font:inherit;cursor:pointer}
.comopt small{color:var(--muted);font-size:14px}.comopt b{font-size:16px}
.comopt.on{border:3px solid var(--green);padding:8px 10px}.comopt:disabled{opacity:.5}
label.comopt{flex-direction:row;gap:10px;align-items:flex-start}label.comopt span{display:flex;flex-direction:column}
.comruncard{display:flex;align-items:center;gap:12px;text-decoration:none;color:inherit;grid-template-columns:none}.comruncard>span:first-child{font-size:26px}
.comruncard>span:nth-child(2){flex:1;display:flex;flex-direction:column}.comruncard small{color:var(--muted)}
.comruncard.live{border:2px solid var(--green)}
.comlink{float:right;font-size:14px}
.comcode{word-break:break-all;font-size:13px}
.comradar{width:100%;max-width:340px;margin:auto;display:block;background:var(--sunk);border-radius:50%}
.comroom{display:flex;flex-direction:column;gap:0;height:calc(100dvh - 140px);padding-bottom:0}
.comtop{display:flex;align-items:center;gap:8px;padding:6px 0 10px;border-bottom:1px solid var(--line)}
.comx{font-size:32px;text-decoration:none;color:var(--fg);padding:0 8px}
.comtt{display:flex;gap:10px;align-items:center;text-decoration:none;color:inherit;min-width:0}.comtt span{display:flex;flex-direction:column;min-width:0}.comtt small{color:var(--muted);font-size:13px}
.commsgs{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:10px 2px}
.comday{align-self:center;background:var(--sunk);color:var(--muted);font-size:12px;border-radius:999px;padding:2px 10px;margin:6px 0}
.comempty{text-align:center;margin:auto}
.commsg{align-self:flex-start;max-width:80%;background:var(--surface);border:1px solid var(--line);border-radius:14px 14px 14px 4px;padding:6px 10px;display:flex;flex-direction:column;cursor:pointer}
.commsg.mine{align-self:flex-end;background:#DCF3E2;border-color:#BFE5C9;border-radius:14px 14px 4px 14px;color:#17191C}
.commsg.sel{outline:3px solid var(--blue)}
.comwho{font-size:12px;font-weight:700;color:var(--teal)}
.comtx{white-space:pre-wrap;word-wrap:break-word;font-size:16px}
.comtm{align-self:flex-end;font-size:11px;color:var(--muted);display:flex;gap:4px}.commsg.mine .comtm{color:#4b6b55}
.comtk{font-style:normal}.comtk.rd{color:#2465B8;font-weight:700}
.comaud{border:0;background:none;font:inherit;font-weight:600;padding:4px 0;cursor:pointer;color:inherit}.comaud.on{color:var(--red)}
.comsel{display:flex;gap:8px;flex-wrap:wrap;padding:6px 0}
.comemo{display:flex;flex-wrap:wrap;gap:4px;padding:6px 0}.comemo button{font-size:24px;border:0;background:none;padding:4px;cursor:pointer}
.combar{display:flex;align-items:flex-end;gap:6px;padding-top:6px}
.combar textarea{flex:1;font:inherit;font-size:16px;resize:none;border:1px solid var(--line);border-radius:22px;padding:10px 14px;background:var(--surface);color:var(--fg);max-height:120px}
.comib{border:0;background:none;font-size:24px;padding:6px;cursor:pointer}.comib:disabled{opacity:.35}
.comsend{border:0;width:46px;height:46px;border-radius:50%;background:var(--green);color:#fff;font-size:20px;cursor:pointer;flex:none}
.comrec{flex:1;display:flex;align-items:center;gap:8px;font-weight:600;padding:10px}.comrec i{width:12px;height:12px;border-radius:50%;background:var(--red);animation:comblink 1s infinite}
@keyframes comblink{50%{opacity:.2}}
.comq{padding:4px 0 6px;font-size:12px}
.compoll{display:grid;gap:6px;min-width:220px}.compoll>b{font-size:16px}
.compo{position:relative;overflow:hidden;display:grid;grid-template-columns:1fr auto;gap:2px 8px;text-align:left;font:inherit;border:1px solid var(--line);background:var(--surface);color:#17191C;border-radius:10px;padding:8px 10px;cursor:pointer}
.compo.on{border:2px solid var(--green)}.compob{position:absolute;left:0;top:0;bottom:0;background:#BFE5C9;opacity:.55}
.compot,.compon{position:relative;font-weight:600}.compo small{position:relative;grid-column:1/-1;color:#5B6168;font-size:12px}
.compoh{color:var(--muted);font-size:12px}
.compollf input{font:inherit;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--fg)}
.comtoast{position:fixed;left:16px;right:16px;bottom:90px;z-index:50;background:#17191C;color:#fff;padding:12px 16px;border-radius:12px;text-align:center;font-weight:600}
`; document.head.appendChild(st); })();

/* agganci all'app: pagina Corsa, pausa, fine corsa */
(function(){
  const vc=window.viewCorsa; if(typeof vc==='function') window.viewCorsa=function(){ const r=vc.apply(this,arguments); try{ comInjectRun(); }catch(e){} return r; };
  const cp=window.corsaPause; if(typeof cp==='function') window.corsaPause=function(){ comShareOff(); return cp.apply(this,arguments); };
  const cf=window.corsaFinish; if(typeof cf==='function') window.corsaFinish=function(){ comShareOff(); const r=cf.apply(this,arguments);
    if(C.share.mode!=='io'){ C.share={mode:'io',gid:''}; store.set('com-share',C.share); } setTimeout(comProfSync, 1500); return r; };
  // se avevi già un account, la community si collega in sottofondo (serve per la scelta "Chi ti vede" e per i messaggi nuovi)
  if((COM_CFG || COM_EMU) && store.get('com-age16',0) && navigator.onLine) comStart().then(()=>{ if(view==='corsa') comInjectRun(); });
  if(C.user===null && view==='corsa') comInjectRun();
  if((location.hash||'').startsWith('#community')) route();
})();
