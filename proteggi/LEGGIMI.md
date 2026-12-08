# Protezione Fortivo Run (prova 30 giorni + codice del libro)

Il sito pubblicato (Cloudflare Pages) NON è la cartella del repository: è `dist/`, costruita da
`npm run build` (= `node proteggi/build.mjs`) con la variabile segreta `FR_KEY` impostata su Cloudflare.

- Tutti i file dell'app (index.html, js, video, immagini, ocr) vengono cifrati AES-256-GCM in `dist/d/*.bin`
  con nomi che non dicono cosa contengono; l'elenco cifrato è `dist/m.bin`.
- Pubblici solo: `sblocco.html` (→ index.html e attiva.html), `fr.js`, `sw.js`, icone, manifest, font, logo.
- `sw.js` apre i file solo se sul telefono c'è la chiave (IndexedDB `fr`/`kv`, CryptoKey non estraibile).
- La chiave sta in Firestore `config/chiave` e si legge solo con prova attiva (30 giorni da `utenti/{uid}.prova`)
  o codice valido (`utenti.h` → `attivazioni/{h}` con `uid` = utente, `codici/{h}.stato == 'ok'`). Vedi `firestore.rules`.
- Codici: 12 caratteri (11 casuali + 1 di controllo), salvati solo come SHA-256('FR1|'+codice). Li crea Ale in `attiva.html#admin`.
- 1 codice = 1 account Google = 1 telefono; spostamento: 1 volta ogni 30 giorni, max 5 (l'admin può azzerare).
- `functions/__/[[path]].js` inoltra /__/auth a Firebase (accesso Google anche nell'app installata su iPhone).
- Il codice di protezione viene offuscato in fase di build (javascript-obfuscator).

Le altre conversazioni continuano a modificare index.html, video ecc. come sempre e a fare push su main:
Cloudflare ricostruisce e pubblica da solo. NON servono più modifiche a sw.js nella radice (non viene pubblicato).
Prova locale: `FR_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))") npm run build`.
