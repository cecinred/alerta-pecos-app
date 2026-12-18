// Service worker: deixa o app abrir offline e mostra as notificações de queda de preço.
const CACHE = 'alerta-precos-v10';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'github.js', 'grafico.js', 'manifest.webmanifest', 'icons/icone.svg', 'icons/icone-192.png', 'icons/icone-512.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
// Arquivos do app: rede primeiro (para pegar atualizações), cache se estiver offline.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: 'Alerta de Preços', body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Alerta de Preços', {
    body: d.body, icon: 'icons/icone-192.png', badge: 'icons/icone-192.png', tag: d.produtoId || undefined, renotify: true,
    data: { url: d.url, produtoId: d.produtoId, abrir: d.abrir },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const dd = e.notification.data || {};
  const alvo = dd.abrir === 'checar' ? './?checar=1' : dd.produtoId ? `./?produto=${dd.produtoId}` : './';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
    for (const c of lista) if ('focus' in c) { c.navigate(alvo); return c.focus(); }
    return clients.openWindow(alvo);
  }));
});
