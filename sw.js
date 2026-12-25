const CACHE_NAME = 'teacher-note-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css',
  './css/base.css',
  './css/app.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined)
      .finally(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Network-First 전략 (같은 origin의 GET 정적 리소스만 캐시, Supabase API는 우회)
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('Offline', { status: 503 });
      }),
  );
});

// Web Push 수신 처리
self.addEventListener('push', (event) => {
  let title = '중랑교회 중고등부 교사수첩';
  let body = '새 알림이 도착했습니다.';
  let url = './';

  if (event.data) {
    try {
      const data = event.data.json();
      if (data && typeof data === 'object') {
        if (typeof data.title === 'string' && data.title.trim()) {
          title = data.title.trim();
        }
        if (typeof data.body === 'string' && data.body.trim()) {
          body = data.body.trim();
        }
        if (typeof data.url === 'string' && data.url.trim()) {
          url = data.url.trim();
        }
      }
    } catch {
      const text = event.data.text();
      if (text) body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      data: { url },
    }),
  );
});

// 알림 클릭 시 루트(/)가 아닌 self.registration.scope 내부로만 이동
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const scopeHref = self.registration.scope;
  const rawTarget = (event.notification.data && event.notification.data.url) || './';
  let targetUrl = scopeHref;

  if (typeof rawTarget === 'string') {
    if (rawTarget.startsWith('#')) {
      targetUrl = scopeHref + rawTarget;
    } else if (rawTarget.startsWith('./')) {
      const resolved = new URL(rawTarget, scopeHref).href;
      if (resolved.startsWith(scopeHref)) {
        targetUrl = resolved;
      }
    }
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(scopeHref) && 'focus' in client) {
            if ('navigate' in client) {
              client.navigate(targetUrl).catch(() => undefined);
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
