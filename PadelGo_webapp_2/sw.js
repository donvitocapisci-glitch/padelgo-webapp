// Service Worker de PadelGo — cachea el "esqueleto" de la app
// (HTML/CSS/JS/iconos) para que abra al instante e instale como PWA.
// Los datos reales (Supabase, Stripe) siempre van a la red: nunca
// se sirven desde caché, para no mostrar disponibilidad desactualizada.
//
// IMPORTANTE: el esqueleto usa estrategia "red primero, caché de
// respaldo": cada vez que hay conexión, se pide la versión más nueva
// al servidor (y se guarda en caché); la copia guardada solo se usa
// si no hay internet. Así, cuando subimos una actualización, se ve
// enseguida sin que el usuario tenga que borrar datos del navegador.
//
// CACHE_NAME cambia cada vez que se sube una actualización de la app
// para forzar a borrar cualquier caché antigua que quedase por medio.
const CACHE_NAME = 'padelgo-shell-v2';
const SHELL_FILES = [
  './',
  './index.html',
  './css/styles.css',
  './js/vendor/supabase.js',
  './js/config.js',
  './js/supabaseClient.js',
  './js/app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)).catch(()=>{})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Nunca cachear llamadas a la API propia, a Supabase o a Stripe: siempre red.
  const isDynamic = url.pathname.startsWith('/api/') ||
                     url.hostname.includes('supabase.co') ||
                     url.hostname.includes('stripe.com');
  if (isDynamic || event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request).then((resp) => {
      const copy = resp.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(()=>{});
      return resp;
    }).catch(() => caches.match(event.request))
  );
});
