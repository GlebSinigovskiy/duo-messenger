// Создаёт пару VAPID-ключей и сохраняет их в push-keys.json в корне проекта.
// Приватный ключ остаётся только на вашем компьютере (файл в .gitignore).
import webpush from 'web-push';
import fs from 'node:fs';

const target = new URL('../push-keys.json', import.meta.url);

if (fs.existsSync(target)) {
  console.log('Файл push-keys.json уже существует, ключи не перезаписаны.');
  console.log('Если нужны новые ключи, удалите этот файл и запустите скрипт снова.');
  const keys = JSON.parse(fs.readFileSync(target, 'utf8'));
  console.log('\nПубличный ключ (его вставляют в config.js):\n' + keys.publicKey);
} else {
  const keys = webpush.generateVAPIDKeys();
  fs.writeFileSync(target, JSON.stringify(keys, null, 2), 'utf8');
  console.log('Ключи созданы и сохранены в push-keys.json');
  console.log('\nПубличный ключ (его вставляют в config.js):\n' + keys.publicKey);
  console.log('\nПриватный ключ никому не показывайте и не отправляйте в GitHub.');
}
