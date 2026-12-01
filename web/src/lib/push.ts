import { supabase } from './supabase';

// Публичный VAPID-ключ подставляется при сборке из docs/test/config.js (см. vite.config.ts)
declare const __VAPID_PUBLIC_KEY__: string;

export type PushState = 'unsupported' | 'nokey' | 'ios-install' | 'denied' | 'on' | 'off';

export function isStandalone(): boolean {
  return (navigator as unknown as { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
}
function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent);
}

function keyBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function pushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return 'ios-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (!__VAPID_PUBLIC_KEY__) return 'nokey';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  try {
    const reg = await navigator.serviceWorker.ready;
    return (await reg.pushManager.getSubscription()) ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

async function saveSubscription(sub: PushSubscription, userId: string): Promise<boolean> {
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return false;
  await supabase.from('push_subscriptions').delete().eq('endpoint', j.endpoint);
  const { error } = await supabase.from('push_subscriptions').insert({
    user_id: userId,
    endpoint: j.endpoint,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth,
    user_agent: navigator.userAgent.slice(0, 200),
    platform: isIOS() ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'web'
  });
  return !error;
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// Вызывать только по нажатию кнопки: иначе браузер не покажет запрос разрешения
export async function enablePush(): Promise<'ok' | 'denied' | 'unsupported' | 'nokey' | 'error'> {
  try {
    const st = await pushState();
    if (st === 'unsupported' || st === 'ios-install') return 'unsupported';
    if (st === 'nokey') return 'nokey';
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return 'denied';
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(__VAPID_PUBLIC_KEY__) as BufferSource }));
    const uid = await currentUserId();
    if (!uid) return 'error';
    return (await saveSubscription(sub, uid)) ? 'ok' : 'error';
  } catch {
    return 'error';
  }
}

export async function disablePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
  } catch {
    /* не критично */
  }
}

// Подписка могла обновиться: тихо сохраняем актуальную
export async function syncPushSubscription(userId: string): Promise<void> {
  try {
    if ((await pushState()) !== 'on') return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await saveSubscription(sub, userId);
  } catch {
    /* не критично */
  }
}

export async function dismissChatNotifications(isViewingChat: () => boolean): Promise<void> {
  try {
    const registration = await navigator.serviceWorker.getRegistration(window.location.href);
    if (!registration || !isViewingChat()) return;
    registration.active?.postMessage({ type: 'two:chat-visible' });
    const notifications = await registration.getNotifications();
    if (isViewingChat()) notifications.forEach((notification) => notification.close());
  } catch {
    // Некоторые браузеры не предоставляют доступ к списку уведомлений.
  }
}
