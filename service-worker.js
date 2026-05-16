// LeadHouse CRM — Service Worker
// Versão do cache — altere para forçar atualização
const CACHE_NAME = 'leadhouse-v1.2';
const STATIC_CACHE = 'leadhouse-static-v1.2';
const DYNAMIC_CACHE = 'leadhouse-dynamic-v1.2';

// Arquivos essenciais para cache offline
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  'https://fonts.googleapis.com/css2?family=Sora:wght@300;400;500;600;700&family=DM+Sans:wght@300;400;500;600&display=swap',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
];

// ====== INSTALL ======
self.addEventListener('install', event => {
  console.log('[SW] Installing LeadHouse Service Worker...');
  event.waitUntil(
    caches.open(STATIC_CACHE).then(cache => {
      console.log('[SW] Caching static assets');
      return cache.addAll(STATIC_ASSETS).catch(err => {
        console.warn('[SW] Some assets failed to cache:', err);
      });
    })
  );
  self.skipWaiting();
});

// ====== ACTIVATE ======
self.addEventListener('activate', event => {
  console.log('[SW] Activating...');
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.filter(key => key !== STATIC_CACHE && key !== DYNAMIC_CACHE)
            .map(key => {
              console.log('[SW] Deleting old cache:', key);
              return caches.delete(key);
            })
      );
    })
  );
  self.clients.claim();
});

// ====== FETCH ======
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Não cachear requests para Backendless API
  if (url.hostname.includes('backendless.com')) {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(
          JSON.stringify({ error: 'Sem conexão com o servidor. Verifique sua internet.' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );
    return;
  }

  // Não cachear requests de extensões do navegador
  if (url.protocol === 'chrome-extension:') return;

  // Estratégia: Cache First para assets estáticos
  if (
    request.method === 'GET' &&
    (url.origin === location.origin || url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('unpkg.com'))
  ) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) {
          // Retorna do cache mas atualiza em background
          const fetchPromise = fetch(request).then(networkResponse => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(DYNAMIC_CACHE).then(cache => {
                cache.put(request, networkResponse.clone());
              });
            }
            return networkResponse;
          }).catch(() => {});
          return cached;
        }
        // Não está no cache, busca da rede
        return fetch(request).then(networkResponse => {
          if (!networkResponse || networkResponse.status !== 200) {
            return networkResponse;
          }
          const cloned = networkResponse.clone();
          caches.open(DYNAMIC_CACHE).then(cache => {
            cache.put(request, cloned);
          });
          return networkResponse;
        }).catch(() => {
          // Fallback offline
          if (request.destination === 'document') {
            return caches.match('/index.html');
          }
        });
      })
    );
    return;
  }

  // Para outros requests, tenta a rede primeiro
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});

// ====== PUSH NOTIFICATIONS (futuro) ======
self.addEventListener('push', event => {
  const data = event.data ? event.data.json() : {};
  const options = {
    body: data.body || 'Você tem um follow-up pendente!',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [100, 50, 100],
    data: { url: data.url || '/' },
    actions: [
      { action: 'open', title: 'Abrir App' },
      { action: 'dismiss', title: 'Dispensar' }
    ]
  };
  event.waitUntil(
    self.registration.showNotification(data.title || 'LeadHouse CRM', options)
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  if (event.action === 'open' || !event.action) {
    event.waitUntil(
      clients.openWindow(event.notification.data.url || '/')
    );
  }
});

// ====== SYNC (background sync futuro) ======
self.addEventListener('sync', event => {
  if (event.tag === 'sync-leads') {
    console.log('[SW] Background sync: leads');
  }
});

console.log('[SW] LeadHouse CRM Service Worker loaded ✓');
