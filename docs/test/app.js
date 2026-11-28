'use strict';

(function () {
  const $ = (id) => document.getElementById(id);

  // ---------- Журнал на экране (на iPhone нет удобной консоли) ----------
  const logEl = $('log');
  function log(msg, isErr) {
    const t = new Date().toLocaleTimeString('ru-RU');
    logEl.textContent += '[' + t + '] ' + (isErr ? 'ОШИБКА: ' : '') + msg + '\n';
    logEl.scrollTop = logEl.scrollHeight;
  }
  window.addEventListener('error', (e) => log(e.message, true));
  window.addEventListener('unhandledrejection', (e) => {
    log(String((e.reason && e.reason.message) || e.reason), true);
  });

  // ---------- Форматы, которые пробуем (по порядку предпочтения) ----------
  const AUDIO_TYPES = [
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus'
  ];
  const VIDEO_TYPES = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];

  function pickType(list) {
    if (!window.MediaRecorder) return '';
    return list.find((t) => MediaRecorder.isTypeSupported(t)) || '';
  }
  function fmtMs(ms) { return (ms / 1000).toFixed(1) + ' с'; }
  function fmtSize(b) {
    return b > 1048576 ? (b / 1048576).toFixed(2) + ' МБ' : (b / 1024).toFixed(0) + ' КБ';
  }
  function extFor(type, isVideo) {
    if (type.indexOf('mp4') !== -1) return isVideo ? 'mp4' : 'm4a';
    if (type.indexOf('webm') !== -1) return 'webm';
    if (type.indexOf('ogg') !== -1) return 'ogg';
    return 'bin';
  }
  function isStandalone() {
    return window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }

  // ---------- Отчёт об устройстве ----------
  function envReport() {
    const L = [];
    L.push('Время: ' + new Date().toISOString());
    L.push('UA: ' + navigator.userAgent);
    L.push('Экран: ' + screen.width + 'x' + screen.height + ', dpr ' + window.devicePixelRatio);
    L.push('Защищённое соединение (HTTPS): ' + window.isSecureContext);
    L.push('Открыто как установленное приложение: ' + isStandalone());
    L.push('getUserMedia: ' + !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia));
    L.push('MediaRecorder: ' + !!window.MediaRecorder);
    if (window.MediaRecorder) {
      AUDIO_TYPES.concat(VIDEO_TYPES).forEach((t) => {
        L.push('  запись ' + t + ': ' + MediaRecorder.isTypeSupported(t));
      });
    }
    const a = document.createElement('audio');
    const v = document.createElement('video');
    ['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].forEach((t) => {
      L.push('  воспроизведение ' + t + ': ' + (a.canPlayType(t) || 'нет'));
    });
    ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus'].forEach((t) => {
      L.push('  воспроизведение ' + t + ': ' + (v.canPlayType(t) || 'нет'));
    });
    L.push('ServiceWorker: ' + ('serviceWorker' in navigator));
    L.push('PushManager: ' + ('PushManager' in window));
    L.push('Notification: ' + ('Notification' in window ? Notification.permission : 'нет'));
    L.push('VAPID-ключ задан в config.js: ' + !!window.VAPID_PUBLIC_KEY);
    return L.join('\n');
  }
  function refreshEnv() { $('env').textContent = envReport(); }
  refreshEnv();

  function copyFrom(box, text, okMsg) {
    box.hidden = false;
    box.value = text;
    const finish = () => log(okMsg);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(finish).catch(() => {
        box.focus(); box.select(); box.setSelectionRange(0, 999999);
        log('Автокопирование не удалось: текст выделен в поле, скопируйте вручную');
      });
    } else {
      box.focus(); box.select(); box.setSelectionRange(0, 999999);
      log('Текст выделен в поле, скопируйте вручную');
    }
  }
  $('reportCopy').addEventListener('click', () => {
    refreshEnv();
    const text = envReport() + '\n\n--- ЖУРНАЛ ---\n' + logEl.textContent;
    copyFrom($('reportBox'), text, 'Отчёт скопирован');
  });

  // ---------- Универсальная запись (голос и кружок) ----------
  async function record(opts) {
    const stream = await navigator.mediaDevices.getUserMedia(opts.constraints);
    let rec;
    let mimeType = '';
    try {
      if (opts.preview) {
        opts.preview.srcObject = stream;
        opts.preview.muted = true;
        opts.preview.playsInline = true;
        try { await opts.preview.play(); } catch (_) { /* iOS может требовать жест */ }
      }
      mimeType = pickType(opts.types);
      const mrOpts = {};
      if (mimeType) mrOpts.mimeType = mimeType;
      if (opts.videoBitrate) mrOpts.videoBitsPerSecond = opts.videoBitrate;
      if (opts.audioBitrate) mrOpts.audioBitsPerSecond = opts.audioBitrate;
      rec = new MediaRecorder(stream, mrOpts);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }

    const chunks = [];
    let cancelled = false;
    const t0 = Date.now();
    let tick = null;
    let limit = null;

    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onerror = (e) => log('MediaRecorder: ' + ((e.error && e.error.message) || 'неизвестная ошибка'), true);

    const done = new Promise((resolve) => {
      rec.onstop = () => {
        clearInterval(tick);
        clearTimeout(limit);
        stream.getTracks().forEach((t) => t.stop());
        const type = rec.mimeType || mimeType || '';
        resolve({ cancelled: cancelled, blob: new Blob(chunks, { type: type }), type: type, ms: Date.now() - t0 });
      };
    });

    tick = setInterval(() => { if (opts.onTick) opts.onTick(Date.now() - t0); }, 200);
    limit = setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, opts.maxMs);
    rec.start();

    return {
      mimeType: rec.mimeType || mimeType,
      stop: () => { if (rec.state !== 'inactive') rec.stop(); },
      cancel: () => { cancelled = true; if (rec.state !== 'inactive') rec.stop(); },
      done: done
    };
  }

  function setupRecorder(cfg) {
    const start = $(cfg.id + 'Start');
    const stop = $(cfg.id + 'Stop');
    const cancel = $(cfg.id + 'Cancel');
    const timer = $(cfg.id + 'Timer');
    let job = null;

    function ui(state) {
      start.disabled = state !== 'idle';
      stop.disabled = state !== 'rec';
      cancel.disabled = state !== 'rec';
      timer.classList.toggle('on', state === 'rec');
    }
    ui('idle');

    start.addEventListener('click', async () => {
      ui('wait');
      timer.textContent = 'Запрашиваю доступ...';
      try {
        job = await record({
          constraints: cfg.constraints(),
          types: cfg.types,
          maxMs: cfg.maxMs,
          videoBitrate: cfg.videoBitrate,
          audioBitrate: cfg.audioBitrate,
          preview: cfg.preview ? cfg.preview() : null,
          onTick: (ms) => { timer.textContent = '● ' + fmtMs(ms) + ' / ' + (cfg.maxMs / 1000) + ' с'; }
        });
        ui('rec');
        log(cfg.label + ': запись идёт, формат ' + (job.mimeType || 'по умолчанию браузера'));
        if (cfg.onStart) cfg.onStart();
        const r = await job.done;
        job = null;
        ui('idle');
        timer.textContent = '';
        if (r.cancelled) {
          log(cfg.label + ': запись отменена');
          if (cfg.onCancel) cfg.onCancel();
          return;
        }
        cfg.onResult(r);
      } catch (e) {
        job = null;
        ui('idle');
        timer.textContent = '';
        if (cfg.onCancel) cfg.onCancel();
        log(cfg.label + ': ' + e.name + ': ' + e.message, true);
      }
    });
    stop.addEventListener('click', () => { if (job) job.stop(); });
    cancel.addEventListener('click', () => { if (job) job.cancel(); });
  }

  let voiceUrl = null;
  let circleUrl = null;

  // ---------- Голосовое ----------
  const voicePlayer = $('voicePlayer');
  voicePlayer.addEventListener('error', () => {
    log('Голос: не удалось воспроизвести, код ' + (voicePlayer.error && voicePlayer.error.code), true);
  });
  voicePlayer.addEventListener('loadedmetadata', () => log('Голос: файл распознан плеером'));

  setupRecorder({
    id: 'voice',
    label: 'Голос',
    maxMs: 60000,
    types: AUDIO_TYPES,
    audioBitrate: 64000,
    constraints: () => ({ audio: true }),
    onResult: (r) => {
      if (voiceUrl) URL.revokeObjectURL(voiceUrl);
      voiceUrl = URL.createObjectURL(r.blob);
      voicePlayer.src = voiceUrl;
      voicePlayer.hidden = false;
      $('voiceInfo').textContent = 'Формат: ' + (r.type || '?') + ' | размер: ' + fmtSize(r.blob.size) + ' | длительность: ' + fmtMs(r.ms);
      const dl = $('voiceDl');
      dl.href = voiceUrl;
      dl.download = 'voice.' + extFor(r.type, false);
      dl.hidden = false;
      log('Голос: записано, ' + r.type + ', ' + fmtSize(r.blob.size));
    }
  });

  // ---------- Видеокружок ----------
  const circleVideo = $('circleVideo');
  let circleResultMode = false;

  circleVideo.addEventListener('error', () => {
    log('Кружок: не удалось воспроизвести, код ' + (circleVideo.error && circleVideo.error.code), true);
  });
  circleVideo.addEventListener('loadedmetadata', () => log('Кружок: файл распознан плеером'));
  circleVideo.addEventListener('click', () => {
    if (!circleResultMode) return;
    if (circleVideo.paused) {
      if (circleVideo.ended) circleVideo.currentTime = 0;
      circleVideo.play().catch((e) => log('Кружок: ' + e.name + ': ' + e.message, true));
    } else {
      circleVideo.pause();
    }
  });

  function resetCircleVideo() {
    circleVideo.srcObject = null;
    circleVideo.removeAttribute('src');
    circleVideo.load();
    circleVideo.classList.remove('mirror');
  }

  setupRecorder({
    id: 'circle',
    label: 'Кружок',
    maxMs: 30000,
    types: VIDEO_TYPES,
    videoBitrate: 800000,
    audioBitrate: 64000,
    constraints: () => ({
      audio: true,
      video: {
        facingMode: { ideal: $('circleFacing').value },
        width: { ideal: 720 },
        height: { ideal: 720 }
      }
    }),
    preview: () => {
      circleResultMode = false;
      resetCircleVideo();
      circleVideo.muted = true;
      circleVideo.classList.toggle('mirror', $('circleFacing').value === 'user');
      return circleVideo;
    },
    onCancel: () => { resetCircleVideo(); },
    onResult: (r) => {
      if (circleUrl) URL.revokeObjectURL(circleUrl);
      circleUrl = URL.createObjectURL(r.blob);
      resetCircleVideo();
      circleVideo.muted = false;
      circleVideo.preload = 'auto';
      circleVideo.src = circleUrl;
      circleVideo.load();
      circleResultMode = true;
      $('circleInfo').textContent = 'Формат: ' + (r.type || '?') + ' | размер: ' + fmtSize(r.blob.size) + ' | длительность: ' + fmtMs(r.ms);
      const dl = $('circleDl');
      dl.href = circleUrl;
      dl.download = 'circle.' + extFor(r.type, true);
      dl.hidden = false;
      log('Кружок: записано, ' + r.type + ', ' + fmtSize(r.blob.size));
    }
  });

  // ---------- Push ----------
  let swReg = null;

  async function registerSW() {
    if (!('serviceWorker' in navigator)) {
      log('ServiceWorker не поддерживается в этом браузере', true);
      return null;
    }
    try {
      swReg = await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
      log('Service worker готов, область: ' + swReg.scope);
    } catch (e) {
      log('Service worker: ' + e.name + ': ' + e.message, true);
    }
    return swReg;
  }
  registerSW();

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  $('pushPerm').addEventListener('click', async () => {
    if (!('Notification' in window)) {
      log('Notification API недоступен. На iPhone откройте приложение с иконки на экране Домой.', true);
      return;
    }
    try {
      const p = await Notification.requestPermission();
      log('Разрешение на уведомления: ' + p);
    } catch (e) {
      log('Разрешение: ' + e.name + ': ' + e.message, true);
    }
    refreshEnv();
  });

  $('pushLocal').addEventListener('click', async () => {
    try {
      if (!swReg) await registerSW();
      if (!swReg) return;
      if (!('Notification' in window) || Notification.permission !== 'granted') {
        log('Сначала нажмите «Разрешить» и подтвердите', true);
        return;
      }
      await swReg.showNotification('Duo Test', {
        body: 'Тестовое уведомление сработало',
        icon: './icon-192.png',
        tag: 'duo-test',
        data: { url: './' }
      });
      log('Тестовое уведомление отправлено');
    } catch (e) {
      log('Уведомление: ' + e.name + ': ' + e.message, true);
    }
  });

  let delayTimer = null;
  $('pushDelay').addEventListener('click', () => {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      log('Сначала нажмите «Разрешить» и подтвердите', true);
      return;
    }
    if (!swReg) { log('Service worker ещё не готов, подождите секунду', true); return; }
    if (delayTimer) clearTimeout(delayTimer);
    log('Уведомление придёт через 30 секунд. Сверните браузер (кнопкой «Домой»), не закрывайте его смахиванием');
    delayTimer = setTimeout(async () => {
      delayTimer = null;
      try {
        await swReg.showNotification('Duo Test', {
          body: 'Уведомление с задержкой 30 секунд',
          icon: './icon-192.png',
          tag: 'duo-test-delay',
          data: { url: './' }
        });
        log('Отложенное уведомление отправлено');
      } catch (e) {
        log('Отложенное уведомление: ' + e.name + ': ' + e.message, true);
      }
    }, 30000);
  });

  $('pushSub').addEventListener('click', async () => {
    try {
      if (!window.VAPID_PUBLIC_KEY) {
        log('В config.js пока нет VAPID-ключа: подписка будет на следующем шаге', true);
        return;
      }
      if (!('PushManager' in window)) {
        log('PushManager недоступен. На iPhone откройте приложение с иконки на экране Домой.', true);
        return;
      }
      if (!swReg) await registerSW();
      if (!swReg) return;
      if (Notification.permission !== 'granted') {
        log('Сначала нажмите «Разрешить» и подтвердите', true);
        return;
      }
      const sub = await swReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(window.VAPID_PUBLIC_KEY)
      });
      const json = JSON.stringify(sub.toJSON());
      $('subBox').hidden = false;
      $('subBox').value = json;
      $('subCopy').hidden = false;
      log('Подписка создана. Скопируйте её кнопкой ниже');
    } catch (e) {
      log('Подписка: ' + e.name + ': ' + e.message, true);
    }
  });

  $('subCopy').addEventListener('click', () => {
    copyFrom($('subBox'), $('subBox').value, 'Подписка скопирована');
  });

  log('Страница загружена');
})();
