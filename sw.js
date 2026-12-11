// Guarda la app para que abra sin internet. Las canciones van en IndexedDB.
const C = 'musica-v41', SHELL = ['./', 'manifest.webmanifest', 'icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
const shell = async () => (await caches.match('./', { ignoreSearch: true })) || (await caches.match('index.html', { ignoreSearch: true }));
const html = b => new Response(b, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== location.origin) return; // Backblaze no pasa por aquí
  if (q.mode === 'navigate') {
    const net = fetch(q.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async r => {
      if (!r.ok) throw new Error(r.status); const b = await r.blob(); const c = await caches.open(C); await c.put('./', html(b)); return html(b);
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith((async () => {
      const old = await shell(); if (!old) return net.catch(() => Response.error());
      return Promise.race([net, new Promise(ok => setTimeout(ok, 2500))]).then(r => r || old).catch(() => old);
    })());
    return;
  }
  e.respondWith(fetch(q, { cache: 'no-cache' }).then(r => { if (r.ok && r.status === 200) { const c = r.clone(); caches.open(C).then(x => x.put(q, c)); } return r; })
    .catch(() => caches.match(q, { ignoreSearch: true }).then(r => r || Response.error())));
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Mi música', { body: d.body || '', icon: 'icon.png', badge: 'icon.png', tag: d.tag || 'racha', renotify: true, data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const c = l.find(x => 'focus' in x); return c ? c.focus() : clients.openWindow(e.notification.data && e.notification.data.url || './'); }));
});
