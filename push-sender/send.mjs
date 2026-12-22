#!/usr/bin/env node
// Смена — отправка фоновых Web Push-напоминаний через GitHub Actions.
//
// Данные лежат в ветке push-data:
//   devices/<id>.json — пишет приложение: push-подписка устройства и список напоминаний
//                       (только id записи и время; без имён и телефонов клиентов);
//   state/<id>.json   — пишет этот скрипт: какие напоминания уже отправлены (чтобы не дублировать).
//
// VAPID-ключи приходят из секретов репозитория (переменные окружения), в код не попадают.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_TITLE = 'Пора напомнить клиенту';
const DEFAULT_BODY = 'Нажмите, чтобы открыть запись и отправить SMS клиенту.';

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function listJson(dir) {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  } catch (e) {
    return [];
  }
}

/**
 * Разослать наступившие напоминания.
 * @param {object} opts
 * @param {string} opts.dataDir — папка ветки push-data (devices/, state/)
 * @param {(subscription: object, payload: string, options: { ttl: number }) => Promise<any>} opts.send
 * @param {number} [opts.now]
 * @param {(line: string) => void} [opts.log]
 */
export async function sendPending({ dataDir, send, now = Date.now(), log = () => {} }) {
  const devicesDir = path.join(dataDir, 'devices');
  const stateDir = path.join(dataDir, 'state');
  const stats = { devices: 0, sent: 0, failed: 0, expired: 0, skipped: 0, revoked: 0 };

  const deviceFiles = listJson(devicesDir);
  const known = new Set(deviceFiles.map((f) => f.slice(0, -5)));

  // Убираем состояние устройств, чьи файлы удалены из ветки.
  for (const file of listJson(stateDir)) {
    const id = file.slice(0, -5);
    const statePath = path.join(stateDir, file);
    if (!known.has(id)) {
      fs.rmSync(statePath, { force: true });
      log(`state: removed for missing device ${id}`);
    }
  }

  for (const file of deviceFiles) {
    const id = file.slice(0, -5);
    const devicePath = path.join(devicesDir, file);
    const statePath = path.join(stateDir, `${id}.json`);
    stats.devices += 1;

    const dev = readJson(devicePath);
    if (!dev || typeof dev !== 'object') {
      log(`skip ${id}: bad device json`);
      stats.skipped += 1;
      continue;
    }

    const reminders = Array.isArray(dev.reminders) ? dev.reminders : [];
    const sub = dev.subscription;
    if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth || !reminders.length) {
      if (fs.existsSync(statePath)) fs.rmSync(statePath, { force: true });
      stats.skipped += 1;
      continue;
    }

    const state = readJson(statePath);
    const sent = state && state.sent && typeof state.sent === 'object' ? { ...state.sent } : {};
    let stateChanged = false;

    const activeKeys = new Set(reminders.map((r) => r && r.key).filter(Boolean));
    for (const key of Object.keys(sent)) {
      if (!activeKeys.has(key)) {
        delete sent[key];
        stateChanged = true;
      }
    }

    // Истёкшие напоминания (запись уже началась/прошла) не отправляем.
    const alive = [];
    for (const r of reminders) {
      if (!r || !r.key || !r.apptId) continue;
      const expiresAt = Number(r.expiresAt) || 0;
      if (expiresAt && expiresAt <= now) {
        stats.expired += 1;
        if (sent[r.key]) {
          delete sent[r.key];
          stateChanged = true;
        }
        continue;
      }
      alive.push(r);
    }

    let revoked = false;
    for (const r of alive) {
      const dueAt = Number(r.dueAt) || 0;
      if (dueAt > now || sent[r.key]) continue;

      const expiresAt = Number(r.expiresAt) || now + 3600 * 1000;
      const ttl = Math.max(60, Math.min(86400, Math.round((expiresAt - now) / 1000)));
      const payload = JSON.stringify({
        title: r.title || DEFAULT_TITLE,
        body: r.body || DEFAULT_BODY,
        apptId: r.apptId,
        kind: 'client-reminder',
        tag: `smena-appt-${r.apptId}`,
        requireInteraction: true,
      });

      try {
        await send(sub, payload, { ttl });
        sent[r.key] = now;
        stateChanged = true;
        stats.sent += 1;
        log(`sent ${id}: appt=${r.apptId}`);
      } catch (e) {
        const code = Number(e && (e.statusCode || e.status)) || 0;
        if (code === 404 || code === 410) {
          // Подписка устройства больше не существует (браузер её отозвал).
          // Чистим файл устройства и помечаем revokedAt: приложение при следующем открытии
          // создаст новую подписку и заново загрузит расписание.
          dev.subscription = null;
          dev.reminders = [];
          dev.revokedAt = now;
          dev.updatedAt = now;
          writeJson(devicePath, dev);
          for (const key of Object.keys(sent)) delete sent[key];
          stateChanged = true;
          stats.revoked += 1;
          revoked = true;
          log(`gone ${id}: subscription rejected (${code}), device cleared`);
          break;
        }
        stats.failed += 1;
        log(`FAIL ${id}: appt=${r.apptId}: ${(e && e.message) || e}`);
      }
    }

    if (!revoked) {
      // если после отправки часть ключей исчезла из активных — не держим лишнее
      for (const key of Object.keys(sent)) {
        if (!activeKeys.has(key)) {
          delete sent[key];
          stateChanged = true;
        }
      }
    }

    if (stateChanged) {
      if (Object.keys(sent).length) writeJson(statePath, { sent });
      else if (fs.existsSync(statePath)) fs.rmSync(statePath, { force: true });
    }
  }

  return stats;
}

async function main() {
  const dataDir = process.argv[2] || 'push-data';
  const publicKey = process.env.VAPID_PUBLIC_KEY || '';
  const privateKey = process.env.VAPID_PRIVATE_KEY || '';
  const subject = process.env.VAPID_SUBJECT || 'mailto:titoilya@users.noreply.github.com';
  if (!publicKey || !privateKey) {
    console.error('Не заданы секреты VAPID_PUBLIC_KEY и VAPID_PRIVATE_KEY в настройках репозитория (Settings → Secrets and variables → Actions).');
    process.exit(1);
  }
  const webpush = (await import('web-push')).default;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  const send = (subscription, payload, { ttl }) => webpush.sendNotification(subscription, payload, {
    TTL: ttl,
    urgency: 'high',
    vapidDetails: { subject, publicKey, privateKey },
  });
  const stats = await sendPending({
    dataDir,
    send,
    log: (line) => console.log(line),
  });
  console.log('push summary:', JSON.stringify(stats));
  if (stats.failed > 0) {
    console.log(`::warning::Не удалось отправить ${stats.failed} push-уведомлений — повторим при следующем запуске (подробности в логе).`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e && e.stack ? e.stack : e);
    process.exit(1);
  });
}
