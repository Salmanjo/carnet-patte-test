// Carnet Patte : service worker de la version installable.
// 1) garde l'app disponible hors ligne ; 2) vérifie les rappels en arrière-plan (Android, app installée).
const V = 'cp-app-v22';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('cp-app-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // bibliothèques (PDF, QR, carte) et polices : gardées après la première visite, pour la carte de garde et le PDF hors ligne
  if (/^(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(u.hostname)) {
    e.respondWith(caches.open('cp-libs').then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (u.origin !== location.origin) return;   // tuiles de carte, OSM, Apps Script : réseau direct
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
// rappels en tâche de fond : la page dépose la liste dans le cache 'cp-data'
const daysTo = s => { const [y, m, d] = s.split('-').map(Number); const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(y, m - 1, d) - t) / 864e5); };
const stageOf = n => n <= -7 ? (n >= -30 ? 'J+7' : null) : n < 0 ? null : n === 0 ? 'J' : n <= 7 ? 'J-7' : n <= 30 ? 'J-30' : null;
async function bgCheck(all) {
  const c = await caches.open('cp-data');
  const r = await c.match('rappels.json'); if (!r) return 0;
  const list = await r.json(), sr = await c.match('envoyes.json'), sent = sr ? await sr.json() : {};
  const fresh = list.map(x => ({ ...x, n: daysTo(x.next) })).filter(x => { const st = stageOf(x.n); if (!st || (sent[x.key + '|' + st] && !all)) return false; sent[x.key + '|' + st] = Date.now(); return true; });
  await c.put('envoyes.json', new Response(JSON.stringify(sent)));
  if (!fresh.length) return 0;
  const when = n => n < 0 ? 'en retard' : n === 0 ? 'aujourd’hui' : 'dans ' + n + ' j';
  const title = fresh.length === 1 ? fresh[0].pet + ' : ' + fresh[0].t + ' ' + when(fresh[0].n) : fresh.length + ' rappels Carnet Patte';
  // un seul rappel : boutons « C'est fait » et « Prendre RDV » (Android ; l'iPhone n'affiche pas de boutons)
  const one = fresh.length === 1 && fresh[0].kind !== 'Anniversaire';
  await self.registration.showNotification(title, { body: fresh.slice(0, 5).map(x => x.pet + ' : ' + x.t + ' (' + when(x.n) + ')').join('\n'), tag: 'cp-fond', icon: 'icon-192.png', badge: 'icon-192.png', lang: 'fr',
    data: fresh.length === 1 ? { key: fresh[0].key } : {}, actions: one ? [{ action: 'done', title: 'C’est fait' }, { action: 'rdv', title: 'Prendre RDV' }] : [] });
  return fresh.length;
}
// notification envoyée par le script Google (vide) : le texte vient des données du téléphone.
// Une notification doit toujours s'afficher, sinon le navigateur peut retirer l'autorisation.
self.addEventListener('push', e => e.waitUntil(bgCheck().catch(() => 0).then(n => n || bgCheck(true).catch(() => 0)).then(n => n || self.registration.showNotification('Carnet Patte', { body: 'Un rappel de vaccin ou de soin arrive. Ouvre ton carnet pour le voir.', tag: 'cp-fond', icon: 'icon-192.png', badge: 'icon-192.png', lang: 'fr' }))));
self.addEventListener('periodicsync', e => { if (e.tag === 'rappels') e.waitUntil(bgCheck()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const key = (e.notification.data || {}).key || '', act = e.action || 'open';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const sc = self.registration.scope, w = ws.find(c => c.url.startsWith(sc) && !c.url.slice(sc.length).startsWith('testeurs/'));   // pas la fenêtre de la version testeurs
    if (w) return w.focus().then(c => { if (key) (c || w).postMessage({ cpAct: act, key }); });
    return self.clients.openWindow('./' + (key ? '?act=' + encodeURIComponent(act) + '&key=' + encodeURIComponent(key) : ''));
  }));
});
