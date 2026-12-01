import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { clearSignedUrls, fmtSize } from '../../lib/media';
import { Card } from '../../ui/controls';

type Row = { key: string; label: string; n: number; bytes: number };

const LABELS: Record<string, string> = {
  image: 'Фото',
  video: 'Видео',
  voice: 'Голосовые',
  circle: 'Видеосообщения',
  file: 'Файлы'
};

// Хранилище: сколько занимают файлы переписки и что лежит на этом устройстве
export default function StorageCard({ notify }: { notify: (t: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [device, setDevice] = useState<{ usage: number; quota: number } | null>(null);
  const [cacheBytes, setCacheBytes] = useState(0);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const est = await navigator.storage?.estimate?.();
      if (est?.usage !== undefined) setDevice({ usage: est.usage, quota: est.quota ?? 0 });
    } catch {
      /* не поддерживается */
    }
    setCacheBytes((localStorage.getItem('duo:cache:v1') ?? '').length * 2);

    const { data } = await supabase
      .from('messages')
      .select('type, media_meta')
      .in('type', ['image', 'video', 'voice', 'circle', 'file'])
      .is('deleted_at', null)
      .limit(5000);
    const acc = new Map<string, Row>();
    for (const m of (data ?? []) as { type: string; media_meta: { size?: number } }[]) {
      const r = acc.get(m.type) ?? { key: m.type, label: LABELS[m.type] ?? m.type, n: 0, bytes: 0 };
      r.n += 1;
      r.bytes += m.media_meta?.size ?? 0;
      acc.set(m.type, r);
    }
    setRows(Object.keys(LABELS).map((k) => acc.get(k) ?? { key: k, label: LABELS[k], n: 0, bytes: 0 }));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const clear = async () => {
    setBusy(true);
    try {
      localStorage.removeItem('duo:cache:v1');
      clearSignedUrls();
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      notify('Кеш очищен');
    } catch {
      notify('Не удалось очистить кеш');
    }
    await refresh();
    setBusy(false);
  };

  const total = (rows ?? []).reduce((s, r) => s + r.bytes, 0);
  const max = Math.max(1, ...(rows ?? []).map((r) => r.bytes));

  return (
    <Card title="Хранилище">
      <div className="stor__total">
        <b>{rows ? fmtSize(total) : '…'}</b>
        <span>файлов в переписке</span>
      </div>
      <div className="stor">
        {(rows ?? []).map((r) => (
          <div key={r.key} className="stor__row">
            <span className="stor__label">{r.label}</span>
            <span className="stor__bar"><i style={{ width: Math.max(r.bytes ? 4 : 0, (r.bytes / max) * 100) + '%' }} /></span>
            <span className="stor__val">{r.n ? fmtSize(r.bytes) + ' · ' + r.n : '0'}</span>
          </div>
        ))}
      </div>
      <p className="settings__hint">
        На устройстве занято: {device ? fmtSize(device.usage) : '…'} (кеш переписки {fmtSize(cacheBytes)}, превью, обои).
      </p>
      <button className="btn quiet" onClick={clear} disabled={busy}>{busy ? 'Очищаю…' : 'Очистить кеш'}</button>
      <p className="settings__hint">Сообщения и файлы на сервере не удаляются, переписка подгрузится заново.</p>
    </Card>
  );
}
