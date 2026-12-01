// Service worker: принимает push и показывает уведомление.
// Ничего не кеширует, чтобы приложение всегда загружалось свежим.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const IOS = /iPhone|iPad|iPod/.test(self.navigator.userAgent);

// Настройки звука и вибрации хранятся в IndexedDB (service worker не видит localStorage)
function readNotifPrefs() {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open('duo', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        try {
          const q = r.result.transaction('kv').objectStore('kv').get('notif');
          q.onsuccess = () => resolve(q.result || {});
          q.onerror = () => resolve({});
        } catch (_) {
          resolve({});
        }
      };
      r.onerror = () => resolve({});
    } catch (_) {
      resolve({});
    }
  });
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    (async () => {
      // Если приложение открыто и на экране, отдельное уведомление не нужно.
      // На iPhone так делать нельзя: каждый push обязан показать уведомление.
      if (!IOS) {
        const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (wins.some((c) => c.visibilityState === 'visible')) return;
      }
      const prefs = await readNotifPrefs();
      await self.registration.showNotification(data.title || 'Two', {
        silent: prefs.sound === false,
        vibrate: prefs.vibrate === false ? [] : [120, 60, 120],
        body: data.body || '',
        icon: './icon-192.png',
        badge: './icon-192.png',
        tag: data.tag || undefined,
        renotify: !!data.tag,
        data: { url: data.url || './' }
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) return c.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
