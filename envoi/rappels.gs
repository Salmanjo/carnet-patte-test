/**
 * Carnet Patte : envoi des rappels de vaccins (Web Push), sans serveur à louer.
 *
 * Ce que le script garde, dans la feuille « Abonnés » :
 *   l'adresse d'envoi de chaque téléphone abonné (fournie par Google, Apple ou Mozilla)
 *   et la liste des dates de rappel à venir. Aucun nom, aucun animal, aucun vaccin.
 * Chaque jour vers 10 h (heure de Paris), s'il y a une date à J-30, J-7, J ou J+7,
 * il envoie une notification vide : c'est le téléphone qui écrit le texte avec ses propres données.
 *
 * Lieux : les propositions des testeurs arrivent dans l'onglet « Lieux » ; coche « validé » pour les afficher dans l'app.
 *
 * Installation : voir le guide. En résumé : coller ce fichier, lancer installer() une fois,
 * déployer en « Application Web » (accès : Tout le monde), donner l'URL obtenue.
 */

const FEUILLE = 'Abonnés';
const CONTACT = 'https://salmanjo.github.io/carnet-patte-test/';   // identifie l'expéditeur auprès des services de push
const PALIERS = [30, 7, 0, -7];
const MAX_ABONNES = 500;

/* ---------- installation (à lancer une fois à la main) ---------- */
function installer() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('VAPID_PRIVEE')) {
    const k = p256NouvelleCle_();
    p.setProperties({ VAPID_PRIVEE: k.privee, VAPID_PUBLIQUE: k.publique });
  }
  feuille_(); ongletLieux_();
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'envoyerRappels') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('envoyerRappels').timeBased().everyDays(1).atHour(10).inTimezone('Europe/Paris').create();
  Logger.log('Prêt. Clé publique : ' + p.getProperty('VAPID_PUBLIQUE'));
}

function feuille_() {
  const p = PropertiesService.getScriptProperties();
  let id = p.getProperty('FEUILLE_ID'), ss = id ? SpreadsheetApp.openById(id) : null;
  if (!ss) { ss = SpreadsheetApp.create('Carnet Patte – abonnés aux rappels'); p.setProperty('FEUILLE_ID', ss.getId()); }
  let sh = ss.getSheetByName(FEUILLE);
  if (!sh) { sh = ss.getSheets()[0].setName(FEUILLE); sh.appendRow(['endpoint', 'p256dh', 'auth', 'dates', 'mis à jour', 'dernier envoi', 'erreurs']); sh.setFrozenRows(1); }
  return sh;
}

/* ---------- échanges avec l'app ---------- */
function doGet(e) {
  if (e && e.parameter && e.parameter.lieux) return json_({ lieux: lieuxValides_() });
  return json_({ cle: PropertiesService.getScriptProperties().getProperty('VAPID_PUBLIQUE') });
}

function doPost(e) {
  try {
    const q = JSON.parse(e.postData.contents || '{}');
    if (q.action === 'retour') return json_(retour_(q));
    if (q.action === 'lieu') return json_(lieu_(q));
    const ep = String(q.endpoint || '');
    if (!/^https:\/\/[a-z0-9.-]+(\.google\.com|\.googleapis\.com|\.push\.apple\.com|\.mozilla\.com|\.mozaws\.net|\.windows\.com)\//i.test(ep) || ep.length > 1000) return json_({ ok: false, erreur: 'adresse' });
    const lock = LockService.getScriptLock(); lock.waitLock(10000);
    try {
      const sh = feuille_(), rows = sh.getDataRange().getValues();
      const i = rows.findIndex((r, n) => n > 0 && r[0] === ep);
      if (q.action === 'desabonner') { if (i > 0) sh.deleteRow(i + 1); return json_({ ok: true }); }
      const dates = (Array.isArray(q.dates) ? q.dates : []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 200);
      const ligne = [ep, String(q.p256dh || '').slice(0, 200), String(q.auth || '').slice(0, 100), [...new Set(dates)].sort().join(' '), new Date(), i > 0 ? rows[i][5] : '', 0];
      if (i > 0) sh.getRange(i + 1, 1, 1, 7).setValues([ligne]);
      else if (rows.length - 1 < MAX_ABONNES) sh.appendRow(ligne);
      else return json_({ ok: false, erreur: 'complet' });
      return json_({ ok: true });
    } finally { lock.releaseLock(); }
  } catch (err) { return json_({ ok: false, erreur: String(err) }); }
}

// Avis des testeurs, dans l'onglet « Retours » de la même feuille
function retour_(q) {
  const texte = String(q.texte || '').trim().slice(0, 4000); if (!texte) return { ok: false };
  const ss = feuille_().getParent(); let sh = ss.getSheetByName('Retours');
  if (!sh) { sh = ss.insertSheet('Retours'); sh.appendRow(['date', 'sujet', 'avis', 'prénom', 'palette', 'appareil']); sh.setFrozenRows(1); }
  if (sh.getLastRow() > 5000) return { ok: false, erreur: 'complet' };
  const t = v => { v = String(v || '').slice(0, 200); return /^[=+\-@]/.test(v) ? "'" + v : v; };   // pas de formule injectée
  sh.appendRow([new Date(), t(q.sujet), /^[=+\-@]/.test(texte) ? "'" + texte : texte, t(q.prenom), t(q.palette), t(q.appareil)]);
  return { ok: true };
}

/* ---------- lieux proposés (onglet « Lieux ») ----------
 * Les testeurs proposent un lieu depuis l'app ; Sofiane peut aussi en ajouter à la main (nom, type, adresse, horaires).
 * Rien n'est montré dans l'app tant que la case « validé » n'est pas cochée.
 * L'app ne reçoit que : nom, type, horaires, position. Jamais les avis, les abonnés, ni qui a proposé le lieu.
 */
const LIEUX = 'Lieux';
const TYPES = { parc: 'dog', 'parc à chiens': 'dog', dog: 'dog', balade: 'walk', walk: 'walk', 'parc ok chiens': 'walk', plage: 'walk', animalerie: 'food', food: 'food', 'vétérinaire': 'vet', veterinaire: 'vet', vet: 'vet' };
function ongletLieux_() {
  const ss = feuille_().getParent(); let sh = ss.getSheetByName(LIEUX);
  if (!sh) {
    sh = ss.insertSheet(LIEUX);
    sh.appendRow(['date', 'nom', 'type (parc à chiens, balade, animalerie, vétérinaire)', 'adresse', 'horaires', 'latitude', 'longitude', 'proposé par', 'note', 'validé']);
    sh.setFrozenRows(1); sh.getRange('J2:J2000').insertCheckboxes();
  }
  return sh;
}
function lieu_(q) {
  const t = v => { v = String(v || '').trim().slice(0, 300); return /^[=+\-@]/.test(v) ? "'" + v : v; };
  const nom = t(q.nom), type = String(q.type || ''), lat = +q.lat, lon = +q.lon;
  if (!nom || !['dog', 'walk', 'food', 'vet'].includes(type)) return { ok: false, erreur: 'champs' };
  const pos = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = ongletLieux_();
    // première ligne vide (les cases à cocher remplissent la colonne J, appendRow irait tout en bas)
    const noms2 = sh.getRange(2, 2, Math.max(1, sh.getMaxRows() - 1), 1).getValues();
    let ligne = noms2.findIndex(r => !String(r[0]).trim()); ligne = ligne < 0 ? noms2.length + 2 : ligne + 2;
    if (ligne > 3000) return { ok: false, erreur: 'complet' };
    const noms = { dog: 'parc à chiens', walk: 'balade', food: 'animalerie', vet: 'vétérinaire' };
    sh.getRange(ligne, 1, 1, 10).setValues([[new Date(), nom, noms[type], t(q.adresse), t(q.horaires), pos ? lat : '', pos ? lon : '', t(q.prenom).slice(0, 60), t(q.note), false]]);
    sh.getRange(ligne, 10).insertCheckboxes();
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function lieuxValides_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('lieux'); if (hit) return JSON.parse(hit);
  const sh = feuille_().getParent().getSheetByName(LIEUX); if (!sh) return [];
  const rows = sh.getDataRange().getValues(), out = []; let geo = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]; if (r[9] !== true && !/^(oui|ok|x|vrai|true)$/i.test(String(r[9]).trim())) continue;
    let lat = +r[5], lon = +r[6];
    if ((!r[5] || !r[6]) && r[3] && geo < 15) {   // lieu saisi à la main avec une adresse : on le place une fois (Base Adresse Nationale, IGN)
      geo++;
      try { const g = JSON.parse(UrlFetchApp.fetch('https://data.geopf.fr/geocodage/search?limit=1&q=' + encodeURIComponent(r[3]), { muteHttpExceptions: true }).getContentText());
        const f = g.features && g.features[0]; if (f && f.properties.score > 0.5) { lon = f.geometry.coordinates[0]; lat = f.geometry.coordinates[1]; sh.getRange(i + 1, 6, 1, 2).setValues([[lat, lon]]); } } catch (e) { }
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !lat || !lon) continue;
    out.push({ n: String(r[1]).slice(0, 120), t: TYPES[String(r[2]).toLowerCase().trim()] || 'walk', h: String(r[4] || '').slice(0, 200), a: String(r[3] || '').slice(0, 160), lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5 });
  }
  cache.put('lieux', JSON.stringify(out), 600);   // 10 minutes
  return out;
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- envoi quotidien ---------- */
function envoyerRappels() {
  const sh = feuille_(), rows = sh.getDataRange().getValues();
  const auj = Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd');
  const ecart = d => Math.round((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(+auj.slice(0, 4), +auj.slice(5, 7) - 1, +auj.slice(8, 10))) / 864e5);
  const aSupprimer = [];
  for (let n = 1; n < rows.length; n++) {
    const [ep, , , dates] = rows[n];
    if (!ep || !String(dates).split(' ').some(d => d && PALIERS.includes(ecart(d)))) continue;
    const code = pousser_(ep);
    if (code === 404 || code === 410) aSupprimer.push(n + 1);        // téléphone désabonné ou app supprimée
    else if (code >= 200 && code < 300) sh.getRange(n + 1, 6, 1, 2).setValues([[new Date(), 0]]);
    else { const e = (+rows[n][6] || 0) + 1; sh.getRange(n + 1, 7).setValue(e); if (e >= 5) aSupprimer.push(n + 1); }
  }
  aSupprimer.reverse().forEach(r => sh.deleteRow(r));
}

// Une notification vide : pas de chiffrement à faire, seulement la signature VAPID.
function pousser_(endpoint) {
  const p = PropertiesService.getScriptProperties();
  const aud = endpoint.match(/^https:\/\/[^/]+/)[0];
  const jwt = vapidJwt_(aud, p.getProperty('VAPID_PRIVEE'));
  const r = UrlFetchApp.fetch(endpoint, {
    method: 'post', payload: '', muteHttpExceptions: true,
    headers: { TTL: '86400', Urgency: 'normal', Authorization: 'vapid t=' + jwt + ', k=' + p.getProperty('VAPID_PUBLIQUE') }
  });
  return r.getResponseCode();
}

// À lancer à la main pour essayer : envoie un rappel à tous les abonnés, sans tenir compte des dates.
function envoyerTest() {
  const rows = feuille_().getDataRange().getValues();
  for (let n = 1; n < rows.length; n++) if (rows[n][0]) Logger.log(rows[n][0].slice(0, 60) + '… → ' + pousser_(rows[n][0]));
}

/* ---------- VAPID : jeton signé en ECDSA P-256 (ES256) ---------- */
function vapidJwt_(aud, priveeB64) {
  const b64 = s => Utilities.base64EncodeWebSafe(s).replace(/=+$/, '');
  const tete = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const corps = b64(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT }));
  const msg = tete + '.' + corps;
  const sig = p256Signer_(octets_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, msg, Utilities.Charset.UTF_8)), b64dec_(priveeB64));
  return msg + '.' + Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
}

// nombres entiers géants (BigInt) écrits sans la notation 123n, que l'éditeur Apps Script refuse
const _0 = BigInt(0), _1 = BigInt(1), _2 = BigInt(2), _3 = BigInt(3), _4 = BigInt(4), _8 = BigInt(8), _255 = BigInt(255);
// --- courbe P-256, en BigInt (moteur V8 d'Apps Script) ---
const P256 = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  a: BigInt('0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  gx: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
  gy: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')
};
function mod_(a, m) { const r = a % m; return r >= _0 ? r : r + m; }
function inv_(a, m) { let [x0, x1, r0, r1] = [_0, _1, m, mod_(a, m)]; while (r1) { const q = r0 / r1; [x0, x1] = [x1, x0 - q * x1]; [r0, r1] = [r1, r0 - q * r1]; } return mod_(x0, m); }
// coordonnées jacobiennes : [X, Y, Z]
function dbl_(P) { const p = P256.p; const [X, Y, Z] = P; if (!Y) return [_0, _1, _0];
  const YY = Y * Y % p, S = _4 * X * YY % p, ZZ = Z * Z % p, M = mod_(_3 * (X - ZZ) * (X + ZZ), p);
  const X3 = mod_(M * M - _2 * S, p); return [X3, mod_(M * (S - X3) - _8 * YY * YY, p), _2 * Y * Z % p]; }
function add_(P, Q) { const p = P256.p; if (!P[2]) return Q; if (!Q[2]) return P;
  const Z1Z1 = P[2] * P[2] % p, Z2Z2 = Q[2] * Q[2] % p, U1 = P[0] * Z2Z2 % p, U2 = Q[0] * Z1Z1 % p;
  const S1 = P[1] * Q[2] % p * Z2Z2 % p, S2 = Q[1] * P[2] % p * Z1Z1 % p;
  if (U1 === U2) return S1 === S2 ? dbl_(P) : [_0, _1, _0];
  const H = mod_(U2 - U1, p), R = mod_(S2 - S1, p), HH = H * H % p, HHH = H * HH % p, V = U1 * HH % p;
  const X3 = mod_(R * R - HHH - _2 * V, p); return [X3, mod_(R * (V - X3) - S1 * HHH, p), P[2] * Q[2] % p * H % p]; }
function mul_(k, P) { let R = [_0, _1, _0]; for (let i = BigInt(k.toString(2).length) - _1; i >= _0; i--) { R = dbl_(R); if ((k >> i) & _1) R = add_(R, P); } return R; }
function affine_(P) { const p = P256.p, zi = inv_(P[2], p), zi2 = zi * zi % p; return [P[0] * zi2 % p, P[1] * zi2 % p * zi % p]; }
const G_ = () => [P256.gx, P256.gy, _1];

function octets_(a) { return a.map(b => b & 255); }
function versBig_(o) { return o.reduce((r, b) => (r << _8) | BigInt(b & 255), _0); }
function versOctets_(x, n) { const o = []; for (let i = 0; i < n; i++) { o.unshift(Number(x & _255)); x >>= _8; } return o; }
function b64dec_(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return octets_(Utilities.base64Decode(s)); }
const signe_ = o => o.map(b => b > 127 ? b - 256 : b);   // Apps Script attend des octets signés
function hmac_(cle, donnees) { return octets_(Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, signe_(donnees), signe_(cle))); }

function p256NouvelleCle_() {
  let d;
  do { const o = []; for (let i = 0; i < 4; i++) o.push(...octets_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Math.random() + Date.now()))); d = mod_(versBig_(o.slice(0, 40)), P256.n); } while (!d);
  const [x, y] = affine_(mul_(d, G_()));
  const enc = o => Utilities.base64EncodeWebSafe(signe_(o)).replace(/=+$/, '');
  return { privee: enc(versOctets_(d, 32)), publique: enc([4, ...versOctets_(x, 32), ...versOctets_(y, 32)]) };
}

// ECDSA avec k déterministe (RFC 6979), signature brute r||s de 64 octets
function p256Signer_(h, dOct) {
  const n = P256.n, d = versBig_(dOct), z = mod_(versBig_(h), n);
  const x = versOctets_(d, 32), h1 = versOctets_(z, 32);
  let V = new Array(32).fill(1), K = new Array(32).fill(0);
  K = hmac_(K, [...V, 0, ...x, ...h1]); V = hmac_(K, V);
  K = hmac_(K, [...V, 1, ...x, ...h1]); V = hmac_(K, V);
  for (;;) {
    V = hmac_(K, V); const k = versBig_(V);
    if (k > _0 && k < n) {
      const r = mod_(affine_(mul_(k, G_()))[0], n);
      const s = mod_(inv_(k, n) * (z + r * d), n);
      if (r && s) return signe_([...versOctets_(r, 32), ...versOctets_(s, 32)]);
    }
    K = hmac_(K, [...V, 0]); V = hmac_(K, V);
  }
}
