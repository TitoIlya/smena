// Смена — фоновые Web Push-уведомления через GitHub Actions.
//
// Как это работает:
// 1. Браузер создаёт push-подписку (endpoint + ключи шифрования) для service worker «Смены».
// 2. Приложение кладёт в ветку `push-data` репозитория TitoIlya/smena файл устройства:
//    только подписку и список «когда напомнить» (id записи, время) — без имён, телефонов и заметок.
// 3. GitHub Actions по своему расписанию (на практике раз в 30–60 минут) запускает push-sender/send.mjs: он отправляет Web Push
//    для наступивших напоминаний (VAPID-ключ хранится в секретах репозитория).
// 4. Уведомление будит service worker, даже если приложение закрыто; тап открывает нужную запись.
//
// Токен GitHub (fine-grained PAT, только Contents: Read and write для этого репозитория)
// хранится только в localStorage этого устройства и в резервную копию не попадает.

import * as S from './store.js';
import { PUSH_CONFIG } from './push-config.js';

export { PUSH_CONFIG };

const PUSH_KEY = 'smena.push.v1';
const API_BASE = `https://api.github.com/repos/${PUSH_CONFIG.owner}/${PUSH_CONFIG.repo}`;
const PUSH_TITLE = 'Пора напомнить клиенту';
const PUSH_BODY = 'Нажмите, чтобы открыть запись и отправить SMS клиенту.';

let syncing = false;
let syncQueued = false;
let syncTimer = 0;
let queuedDb = null;

function emitStatus() {
  try { window.dispatchEvent(new Event('smena:push-status')); } catch (e) { /* ignore */ }
}

function makeDeviceId() {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeToken(value) {
  return String(value || '').replace(/\s+/g, '').trim();
}

export function loadPushSettings() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(PUSH_KEY) || 'null'); } catch (e) { raw = null; }
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: !!p.enabled,
    token: typeof p.token === 'string' ? p.token : '',
    deviceId: typeof p.deviceId === 'string' && /^[a-z0-9_-]{8,64}$/i.test(p.deviceId) ? p.deviceId : '',
    lastSyncAt: Number(p.lastSyncAt) || 0,
    lastOkAt: Number(p.lastOkAt) || 0,
    lastCount: Number(p.lastCount) || 0,
    lastError: typeof p.lastError === 'string' ? p.lastError : '',
  };
}

export function savePushSettings(patch = {}) {
  const next = { ...loadPushSettings(), ...patch };
  if (!next.deviceId) next.deviceId = makeDeviceId();
  try { localStorage.setItem(PUSH_KEY, JSON.stringify(next)); } catch (e) { /* ignore */ }
  return next;
}

export function pushSupported() {
  return !!(PUSH_CONFIG && PUSH_CONFIG.enabled && PUSH_CONFIG.publicKey
    && typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    && typeof window !== 'undefined' && 'PushManager' in window
    && 'Notification' in window);
}

export function unavailableReason() {
  if (!PUSH_CONFIG || !PUSH_CONFIG.enabled) return 'Фоновые уведомления не настроены в этой сборке.';
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || typeof window === 'undefined' || !('PushManager' in window) || !('Notification' in window)) {
    return 'Этот браузер не поддерживает Web Push. На iPhone нужна iOS 16.4+ и приложение на экране «Домой»; на ПК подойдёт Chrome, Edge или Firefox.';
  }
  if (S.isIOS() && !S.isStandalone()) {
    return 'На iPhone фоновые уведомления работают только у «Смены», установленной на экран «Домой» (iOS 16.4+). Откройте приложение с экрана «Домой» и включите push там.';
  }
  if (Notification.permission === 'denied') {
    return 'Уведомления запрещены в настройках браузера или iPhone. Разрешите их для «Смены» и вернитесь сюда.';
  }
  return '';
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function bytesEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function b64EncodeUtf8(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64DecodeUtf8(b64) {
  const bin = atob(String(b64 || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Список напоминаний для фоновой отправки.
 * Берём только planned-записи без отметки «напоминание отправлено» и без локального уведомления.
 * Ключ включает id, время старта и срок — при переносе записи напоминание создаётся заново.
 */
export function buildReminders(db, notified = {}, now = Date.now()) {
  const settings = (db && db.settings) || {};
  const lead = S.REMINDER_OPTIONS.includes(Number(settings.reminderMin))
    ? Number(settings.reminderMin)
    : S.REMINDER_DEFAULT_MIN;
  const out = [];
  for (const a of (db && db.appointments) || []) {
    if (!a || a.status !== 'planned' || a.remindedAt) continue;
    if (notified && notified[a.id]) continue;
    const start = S.apptDateTime(a).getTime();
    if (!Number.isFinite(start) || start <= now) continue;
    const dueAt = S.reminderStartMs(a, lead);
    if (!Number.isFinite(dueAt)) continue;
    out.push({
      key: `${a.id}:${dueAt}:${start}:${lead}`,
      apptId: a.id,
      dueAt,
      expiresAt: start,
      title: PUSH_TITLE,
      body: PUSH_BODY,
    });
  }
  out.sort((x, y) => x.dueAt - y.dueAt || (x.key < y.key ? -1 : 1));
  return out;
}

function reminderShape(list) {
  return (list || []).map((r) => ({ key: r.key, apptId: r.apptId, dueAt: r.dueAt, expiresAt: r.expiresAt, title: r.title, body: r.body }))
    .sort((x, y) => x.dueAt - y.dueAt || (x.key < y.key ? -1 : 1));
}

function withTimeout(promise, ms, message) {
  let timer = 0;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(message);
      err.userMessage = message;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function ghFetch(push, method, path, body) {
  let res;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, 25000) : 0;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${push.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    });
  } catch (e) {
    throw new Error('Нет связи с GitHub. Проверьте интернет и попробуйте ещё раз.');
  } finally {
    if (timer) clearTimeout(timer);
  }
  return res;
}

async function ghError(res) {
  let apiMessage = '';
  try {
    const j = await res.json();
    if (j && j.message) apiMessage = String(j.message).slice(0, 160);
  } catch (e) { /* ignore */ }
  const err = new Error(apiMessage || `GitHub ответил ошибкой ${res.status}`);
  err.status = res.status;
  if (res.status === 401) err.userMessage = 'GitHub не принял токен (401). Проверьте, что токен скопирован полностью и не истёк.';
  else if (res.status === 403) err.userMessage = 'У токена нет доступа к репозиторию (403). Нужен fine-grained токен с правом Contents: Read and write для TitoIlya/smena.';
  else if (res.status === 404) err.userMessage = 'Репозиторий или ветка push-data не найдены (404). Проверьте, что токен выдан для TitoIlya/smena и право Contents: Read and write включено.';
  else if (res.status === 409) { err.conflict = true; err.userMessage = 'Файл устройства успели изменить — повторим попытку.'; }
  else if (res.status === 422) { err.conflict = true; err.userMessage = 'GitHub отклонил сохранение (422). Проверьте право Contents: Read and write и ветку push-data.'; }
  else err.userMessage = `GitHub ответил ошибкой ${res.status}${apiMessage ? `: ${apiMessage}` : ''}.`;
  return err;
}

function devicePath(deviceId) {
  return `/contents/devices/${encodeURIComponent(deviceId)}.json`;
}

export async function ensureSubscription(forceRefresh = false) {
  const reg = await navigator.serviceWorker.ready;
  const key = urlBase64ToUint8Array(PUSH_CONFIG.publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const cur = sub.options && sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (!forceRefresh && (!cur || bytesEqual(cur, key))) return sub;
    try { await sub.unsubscribe(); } catch (e) { /* ignore */ }
    sub = null;
  }
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

async function readRemote(push, deviceId) {
  const res = await ghFetch(push, 'GET', `${devicePath(deviceId)}?ref=${encodeURIComponent(PUSH_CONFIG.dataBranch)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw await ghError(res);
  const j = await res.json();
  try {
    const parsed = JSON.parse(b64DecodeUtf8(j.content));
    return { sha: j.sha, data: parsed && typeof parsed === 'object' ? parsed : null };
  } catch (e) {
    return { sha: j.sha, data: null };
  }
}

async function doSync(db, { force = false } = {}) {
  let push = loadPushSettings();
  if (!push.enabled || !push.token) return { skipped: true };
  if (!pushSupported()) {
    const error = unavailableReason();
    savePushSettings({ lastError: error });
    emitStatus();
    return { ok: false, error };
  }
  if (Notification.permission !== 'granted') {
    const error = 'Уведомления не разрешены. Нажмите «Разрешить уведомления» и подтвердите запрос.';
    savePushSettings({ lastError: error });
    emitStatus();
    return { ok: false, error };
  }
  if (!push.deviceId) push = savePushSettings({});

  let remote = null;
  try {
    remote = await readRemote(push, push.deviceId);
  } catch (e) {
    const error = (e && (e.userMessage || e.message)) || 'Не удалось прочитать данные устройства из GitHub.';
    savePushSettings({ lastSyncAt: Date.now(), lastError: error });
    emitStatus();
    return { ok: false, error };
  }

  // Если push-сервис отклонил старую подписку (workflow пометил revokedAt) — переподписываемся.
  const needRefresh = !!(remote && remote.data && remote.data.revokedAt);
  let subscription;
  try {
    // FCM иногда отвечает десятки секунд — ограничиваем ожидание понятной ошибкой.
    subscription = await withTimeout(
      ensureSubscription(needRefresh),
      45000,
      'Браузер слишком долго создаёт push-подписку (медленный интернет или сервис push). Подождите немного и нажмите «Обновить сейчас».'
    );
  } catch (e) {
    let error = 'Не удалось создать push-подписку в браузере.';
    if (e && e.name === 'NotAllowedError') error = 'Браузер не разрешил push-подписку. Проверьте разрешение на уведомления для «Смены».';
    else if (e && e.userMessage) error = e.userMessage;
    savePushSettings({ lastError: error, lastSyncAt: Date.now() });
    emitStatus();
    return { ok: false, error };
  }
  const subJson = subscription.toJSON ? subscription.toJSON() : subscription;
  const reminders = reminderShape(buildReminders(db, S.loadNotified(), Date.now()));
  const payload = {
    version: 1,
    deviceId: push.deviceId,
    updatedAt: Date.now(),
    subscription: subJson,
    reminders,
  };

  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (attempt > 0) remote = await readRemote(push, push.deviceId);
      const sameSub = !!(remote && remote.data && remote.data.subscription && remote.data.subscription.endpoint === subJson.endpoint);
      const sameRem = !!(remote && remote.data && JSON.stringify(reminderShape(remote.data.reminders)) === JSON.stringify(reminders));
      if (!force && remote && sameSub && sameRem) {
        const at = Date.now();
        savePushSettings({ lastOkAt: at, lastSyncAt: at, lastCount: reminders.length, lastError: '' });
        emitStatus();
        return { ok: true, count: reminders.length, wrote: false };
      }
      const body = {
        message: `push: устройство ${push.deviceId}${force ? ' (подключение)' : ''} — ${reminders.length} напом.`,
        content: b64EncodeUtf8(JSON.stringify(payload, null, 2) + '\n'),
        branch: PUSH_CONFIG.dataBranch,
        ...(remote ? { sha: remote.sha } : {}),
      };
      const res = await ghFetch(push, 'PUT', devicePath(push.deviceId), body);
      if (!res.ok) throw await ghError(res);
      const at = Date.now();
      savePushSettings({ lastOkAt: at, lastSyncAt: at, lastCount: reminders.length, lastError: '' });
      emitStatus();
      return { ok: true, count: reminders.length, wrote: true };
    } catch (e) {
      lastErr = e;
      if (e && e.conflict && attempt === 0) continue;
      break;
    }
  }
  const error = (lastErr && (lastErr.userMessage || lastErr.message)) || 'Не удалось сохранить расписание push-уведомлений.';
  savePushSettings({ lastSyncAt: Date.now(), lastError: error });
  emitStatus();
  return { ok: false, error };
}

/** Синхронизировать подписку и расписание напоминаний с веткой push-data. */
export async function syncPushNow(db, opts = {}) {
  const check = loadPushSettings();
  if (!check.enabled || !check.token) return { skipped: true };
  if (syncing) {
    syncQueued = true;
    return { queued: true };
  }
  syncing = true;
  try {
    return await doSync(db, opts);
  } finally {
    syncing = false;
    if (syncQueued) {
      syncQueued = false;
      const d = queuedDb || db;
      queuedDb = null;
      schedulePushSync(d, 300);
    }
  }
}

/** Отложенная синхронизация после сохранений и обновлений расписания. */
export function schedulePushSync(db, delay = 1500) {
  const p = loadPushSettings();
  if (!p.enabled || !p.token) return;
  queuedDb = db;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = 0;
    const d = queuedDb;
    queuedDb = null;
    syncPushNow(d).catch(() => {});
  }, Math.max(50, delay));
}

/** Отключить push: убрать файл устройства из репозитория, отписаться в браузере, стереть токен. */
export async function disablePush() {
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = 0; queuedDb = null; }
  const push = loadPushSettings();
  if (push.token && push.deviceId) {
    try {
      const res = await ghFetch(push, 'GET', `${devicePath(push.deviceId)}?ref=${encodeURIComponent(PUSH_CONFIG.dataBranch)}`);
      if (res.ok) {
        const j = await res.json();
        await ghFetch(push, 'DELETE', devicePath(push.deviceId), {
          message: `push: удалить устройство ${push.deviceId}`,
          sha: j.sha,
          branch: PUSH_CONFIG.dataBranch,
        });
      }
    } catch (e) { /* удаление файла — по возможности */ }
  }
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, 8000, 'sw timeout');
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (e) { /* ignore */ }
  savePushSettings({ enabled: false, token: '', lastError: '', lastCount: 0, lastOkAt: 0, lastSyncAt: 0 });
  emitStatus();
  return { ok: true };
}
