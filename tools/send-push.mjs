// Отправляет тестовое push-уведомление на устройство из subscription.json.
// Запуск из корня проекта:  node tools/send-push.mjs "Текст уведомления"
import webpush from 'web-push';
import fs from 'node:fs';

function readJson(relative, hint) {
  const url = new URL(relative, import.meta.url);
  if (!fs.existsSync(url)) {
    console.error('Не найден файл ' + relative.replace('../', '') + '. ' + hint);
    process.exit(1);
  }
  try {
    return JSON.parse(fs.readFileSync(url, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    console.error('Файл ' + relative.replace('../', '') + ' содержит ошибку: ' + e.message);
    process.exit(1);
  }
}

const keys = readJson('../push-keys.json', 'Сначала выполните: node tools/make-keys.mjs');
const subscription = readJson('../subscription.json', 'Создайте его и вставьте туда подписку со страницы.');

webpush.setVapidDetails(
  'https://glebsinigovskiy.github.io/duo-messenger/',
  keys.publicKey,
  keys.privateKey
);

const body = process.argv.slice(2).join(' ') || 'Тестовый push с компьютера';
const payload = JSON.stringify({ title: 'Duo', body: body, url: './' });

try {
  const res = await webpush.sendNotification(subscription, payload, { TTL: 60 });
  console.log('Отправлено. Ответ push-сервиса: ' + res.statusCode);
} catch (e) {
  console.error('Не удалось отправить. Код: ' + (e.statusCode || '?'));
  console.error(e.body || e.message);
  if (e.statusCode === 404 || e.statusCode === 410) {
    console.error('Подписка устарела или удалена. Создайте новую кнопкой «Подписаться» на странице.');
  }
  process.exit(1);
}
