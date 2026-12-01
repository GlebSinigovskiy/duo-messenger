// Service worker: принимает push и показывает уведомление.
// Ничего не кеширует, чтобы приложение всегда загружалось свежим.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function appWindows() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return windows.filter((client) => client.url.startsWith(self.registration.scope));
}

// Настройки звука и вибрации хранятся в IndexedDB (service worker не видит localStorage)
function readNotifPrefs() {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open('duo', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction('kv').objectStore('kv').get('notif');
          q.onsuccess = () => resolve(q.result || {});
          q.onerror = () => resolve({});
        } catch (_) {
          resolve({});
        } finally {
          db.close();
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
      const [prefs, windows] = await Promise.all([readNotifPrefs(), appWindows()]);
      const visible = windows.filter((client) => client.visibilityState === 'visible');
      const silent = prefs.sound === false || visible.length > 0;
      await self.registration.showNotification(data.title || 'Two', {
        silent,
        ...(silent ? {} : { vibrate: prefs.vibrate === false ? [] : [120, 60, 120] }),
        body: data.body || '',
        icon: './icon-192.png',
        badge: './notification-badge.png',
        tag: data.tag || undefined,
        renotify: !!data.tag
      });
      for (const client of visible) client.postMessage({ type: 'two:push-shown' });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await appWindows();
    const client = windows.find((c) => c.visibilityState === 'visible') ?? windows[0];
    if (client) {
      await client.focus();
      client.postMessage({ type: 'two:open-chat' });
      return;
    }
    return self.clients.openWindow(self.registration.scope);
  })());
});
