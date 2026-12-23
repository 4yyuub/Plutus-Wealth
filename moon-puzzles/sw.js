// Cache : les images déjà vues s'ouvrent instantanément, même sans connexion.
const CODE = 'moon-code', PICS = 'moon-pics-1', MAX = 400;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CODE && k !== PICS) await caches.delete(k); await clients.claim(); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(u.pathname.includes('/img/') ? pic(e) : code(e));
});
async function pic(e){ // image : le cache d'abord
  const c = await caches.open(PICS), hit = await c.match(e.request); if (hit) return hit;
  const r = await fetch(e.request);
  if (r.ok){ const copy = r.clone(); e.waitUntil((async () => { try { await c.put(e.request, copy); const k = await c.keys(); if (k.length > MAX) await c.delete(k[0]); } catch {} })()); }
  return r;
}
async function code(e){ // page et code : le réseau d'abord, pour toujours avoir la dernière version
  const c = await caches.open(CODE);
  try { const r = await fetch(e.request, {cache:'no-cache'}); if (r.ok) e.waitUntil(c.put(e.request, r.clone()).catch(() => {})); return r; }
  catch (x) { const hit = await c.match(e.request, {ignoreSearch:true}); if (hit) return hit; throw x; }
}
