// Смена — точка входа: состояние, навигация, события, напоминания

import * as S from './store.js';
import { ctx, pad2 } from './ctx.js';
import { icon } from './icons.js';
import { esc, toast, closeSheet, sheetOpen, confirmOpen, dismissConfirm, confirmDialog } from './ui.js';
import * as V from './views.js';
import { openApptForm } from './dialog-appt.js';
import { openClientCard, openClientForm, openClientCareSheet } from './dialog-clients.js';
import { openServiceForm, openExpenseForm } from './dialog-catalog.js';
import * as P from './push.js';

const VIEWS = ['schedule', 'clients', 'finance', 'services', 'settings'];

let lastRenderedView = null;
let deferredPrompt = null;
const dismissedReminders = new Set();

// ---------- отрисовка ----------

function renderChrome() {
  const view = ctx.state.view;
  document.querySelectorAll('.nav__item, .tab').forEach((el) => {
    const on = el.dataset.nav === view;
    el.classList.toggle('is-active', on);
    if (on) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });

  const name = (ctx.db.settings.masterName || '').trim() || 'Мастер';
  const spec = (ctx.db.settings.specialty || '').trim() || 'мастер';
  const today = S.todayISO();
  const list = S.apptsOn(ctx.db, today).filter((a) => a.status !== 'canceled');
  const doneSum = list.filter((a) => a.status === 'done').reduce((s, a) => s + (Number(a.price) || 0), 0);

  const sideCard = document.getElementById('side-card');
  if (sideCard) {
    const summary = list.length
      ? `${S.pluralize(list.length, 'запись', 'записи', 'записей')}${doneSum > 0 ? ` · выполнено на ${S.money(doneSum)}` : ''}`
      : 'Записей нет';
    sideCard.innerHTML = `<div class="master-card">
      <div class="master-card__top">
        <span class="avatar" style="background:${V.avatarColor(name)}" aria-hidden="true">${esc(V.initials(name))}</span>
        <div style="min-width:0">
          <div class="master-card__name">${esc(name)}</div>
          <div class="master-card__spec">${esc(spec)}</div>
        </div>
      </div>
      <div class="master-card__today">
        <span>Сегодня, ${esc(S.fmtDateLong(today))}</span>
        <b>${esc(summary)}</b>
      </div>
    </div>`;
  }

  const topAvatar = document.getElementById('top-avatar');
  if (topAvatar) {
    topAvatar.textContent = V.initials(name);
    topAvatar.style.background = V.avatarColor(name);
  }
  document.title = `${viewTitle(view)} · Смена`;
}

function viewTitle(view) {
  return { schedule: 'Расписание', clients: 'Клиенты', finance: 'Финансы', services: 'Услуги', settings: 'Настройки' }[view] || 'Смена';
}

function render() {
  renderChrome();
  const viewEl = document.getElementById('view');
  const renderers = {
    schedule: () => V.viewSchedule(ctx.db, ctx.state),
    clients: () => V.viewClients(ctx.db, ctx.state),
    finance: () => V.viewFinance(ctx.db, ctx.state),
    services: () => V.viewServices(ctx.db),
    settings: () => V.viewSettings(ctx.db, ctx.state),
  };
  viewEl.innerHTML = (renderers[ctx.state.view] || renderers.schedule)();
  updateReminderBar();
  if (lastRenderedView !== ctx.state.view) {
    viewEl.classList.remove('view-anim');
    void viewEl.offsetWidth;
    viewEl.classList.add('view-anim');
    lastRenderedView = ctx.state.view;
  }
}

function go(view) {
  if (!VIEWS.includes(view)) return;
  const changed = ctx.state.view !== view;
  ctx.state.view = view;
  render();
  if (changed) window.scrollTo(0, 0);
}

// ---------- действия на экранах ----------

function completeAppt(id) {
  const a = ctx.db.appointments.find((x) => x.id === id);
  if (!a || a.status !== 'planned') return;
  a.status = 'done';
  S.forgetNotified(a.id);
  ctx.save();
  render();
  toast(`Запись выполнена · ${S.money(a.price)} в доходе`);
}

function shiftPeriod(anchor, period, dir) {
  if (period === 'week') return S.addDays(anchor, 7 * dir);
  if (period === 'year') {
    const y = S.fromISO(anchor).getFullYear() + dir;
    return `${y}-07-01`;
  }
  const d = S.fromISO(anchor);
  return S.iso(new Date(d.getFullYear(), d.getMonth() + dir, 1));
}

async function exportBackup() {
  const json = JSON.stringify(ctx.db, null, 2);
  const filename = `smena-backup-${S.todayISO()}.json`;
  // На iPhone в установленном приложении удобнее «Поделиться» → «Сохранить в Файлы»
  if (S.isIOS() && navigator.canShare) {
    try {
      const file = new File([json], filename, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Резервная копия «Смены»' });
        toast('Копия сохранена');
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast('Копия сохранена в загрузки');
}

async function handleImportFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.appointments) || !Array.isArray(raw.clients) || !Array.isArray(raw.services)) {
      throw new Error('bad-format');
    }
    ctx.db = S.normalizeDb(raw);
    S.saveDb(ctx.db);
    resetViewState();
    render();
    P.schedulePushSync(ctx.db, 300);
    toast('Данные загружены из копии');
  } catch (err) {
    toast('Не удалось прочитать файл — нужен JSON-файл резервной копии «Смены»', { duration: 4500 });
  } finally {
    input.value = '';
  }
}

function resetViewState() {
  ctx.state.scheduleDate = S.todayISO();
  ctx.state.finAnchor = S.todayISO();
  ctx.state.clientQuery = '';
  dismissedReminders.clear();
  lastRenderedView = null;
}

async function loadDemo() {
  const ok = await confirmDialog({
    title: 'Загрузить демо-данные?',
    text: 'Текущие записи, клиенты, услуги и финансы будут заменены примером.',
    confirmLabel: 'Загрузить демо',
    danger: true,
  });
  if (!ok) return;
  ctx.db = S.seedDemo();
  S.saveDb(ctx.db);
  try { localStorage.removeItem(S.NOTIFIED_KEY); } catch (e) { /* ignore */ }
  resetViewState();
  render();
  P.schedulePushSync(ctx.db, 300);
  toast('Демо-данные загружены');
}

async function clearAll() {
  const ok = await confirmDialog({
    title: 'Очистить все данные?',
    text: 'Клиенты, записи, услуги и расходы будут удалены с этого устройства. Отменить действие не получится.',
    confirmLabel: 'Очистить всё',
    danger: true,
  });
  if (!ok) return;
  ctx.db = S.emptyDb(ctx.db.settings);
  S.saveDb(ctx.db);
  try { localStorage.removeItem(S.NOTIFIED_KEY); } catch (e) { /* ignore */ }
  resetViewState();
  render();
  P.schedulePushSync(ctx.db, 300);
  toast('Все данные удалены');
}

function systemNotify(title, body, data = {}) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const apptId = data.apptId || null;
  const opts = {
    body,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: apptId ? `smena-appt-${apptId}` : 'smena-appt',
    lang: 'ru',
    data: {
      apptId,
      kind: data.kind || 'appt',
      url: `./index.html${apptId ? `#appt=${encodeURIComponent(apptId)}` : ''}`,
    },
  };
  if (data.kind === 'client-reminder') opts.requireInteraction = true;
  try {
    // На iPhone уведомления показывает только сервис-воркер (new Notification там не работает)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, opts))
        .catch(() => { try { new Notification(title, opts); } catch (e) { /* ignore */ } });
    } else {
      new Notification(title, opts);
    }
  } catch (e) { /* ignore */ }
}

async function askNotify() {
  if (!('Notification' in window)) {
    toast('Браузер не поддерживает уведомления');
    return;
  }
  if (S.isIOS() && !S.isStandalone()) {
    toast('На iPhone уведомления работают только у приложения на экране «Домой». Установите «Смену»: «Поделиться» → «На экран „Домой“».', { duration: 6000 });
    return;
  }
  let perm;
  try {
    perm = await Notification.requestPermission();
  } catch (e) {
    perm = Notification.permission;
  }
  if (perm === 'granted') {
    toast('Уведомления включены');
    systemNotify('Смена', 'Уведомления включены: «Смена» напомнит, когда придёт время отправить SMS клиенту', { kind: 'test' });
  } else if (perm === 'denied') {
    toast('Уведомления запрещены в настройках браузера');
  } else {
    toast('Разрешение не выдано');
  }
  render();
}

async function connectPush() {
  if (!P.pushSupported()) {
    toast(P.unavailableReason() || 'Фоновые уведомления недоступны в этом браузере', { duration: 6000 });
    return;
  }
  const input = document.getElementById('push-token');
  const saved = P.loadPushSettings();
  const typed = P.normalizeToken(input ? input.value : '');
  const token = typed || saved.token;
  if (!token) {
    toast('Вставьте токен GitHub — как его получить, написано в подсказке ниже', { duration: 5000 });
    return;
  }
  let perm = 'Notification' in window ? Notification.permission : 'denied';
  if (perm === 'default') {
    try { perm = await Notification.requestPermission(); } catch (e) { perm = Notification.permission; }
  }
  if (perm !== 'granted') {
    toast(perm === 'denied' ? 'Уведомления запрещены в настройках браузера или iPhone' : 'Без разрешения на уведомления push не заработает', { duration: 5000 });
    render();
    return;
  }
  if (input) input.value = token;
  P.savePushSettings({ enabled: true, token, lastError: '' });
  render();
  const res = await P.syncPushNow(ctx.db, { force: true });
  if (res && res.ok) {
    toast(res.count
      ? `Push подключён: напоминаний в очереди — ${res.count}`
      : 'Push подключён. Сейчас нет записей, о которых напоминать', { duration: 5000 });
  } else if (res && res.queued) {
    toast('Синхронизация уже идёт — подождите немного', { duration: 5000 });
  } else {
    toast((res && res.error) || 'Не удалось подключить push-уведомления', { duration: 6500 });
  }
  render();
}

async function syncPushManual() {
  const res = await P.syncPushNow(ctx.db, { force: true });
  if (res && res.ok) {
    toast(res.count
      ? `Расписание отправлено: напоминаний в очереди — ${res.count}`
      : 'Расписание обновлено: сейчас нечего отправлять', { duration: 4000 });
  } else if (res && res.skipped) {
    toast('Сначала подключите push-уведомления', { duration: 4000 });
  } else if (res && res.queued) {
    toast('Синхронизация уже идёт — подождите немного', { duration: 4000 });
  } else {
    toast((res && res.error) || 'Не удалось обновить push-уведомления', { duration: 6000 });
  }
  if (ctx.state.view === 'settings') render();
}

async function disablePushFlow() {
  const ok = await confirmDialog({
    title: 'Отключить уведомления при закрытом приложении?',
    text: 'Файл этого устройства будет удалён из ветки push-data, токен GitHub — с этого устройства. Уведомления внутри приложения и при открытой «Смене» продолжат работать.',
    confirmLabel: 'Отключить',
    danger: true,
  });
  if (!ok) return;
  await P.disablePush();
  toast('Push-уведомления отключены');
  render();
}

async function installApp() {
  if (!deferredPrompt) {
    toast('Установка недоступна в этом браузере');
    return;
  }
  const prompt = deferredPrompt;
  deferredPrompt = null;
  ctx.state.installAvailable = false;
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice && choice.outcome === 'accepted') toast('«Смена» установлена');
  } catch (e) {
    /* ignore */
  }
  render();
}

async function handleAction(action, data) {
  switch (action) {
    case 'open-appt': openApptForm({ id: data.id }); break;
    case 'complete-appt': completeAppt(data.id); break;
    case 'new-appt': openApptForm({ date: ctx.state.scheduleDate }); break;
    case 'shift-week':
      ctx.state.scheduleDate = S.addDays(ctx.state.scheduleDate, Number(data.dir) * 7);
      render();
      break;
    case 'pick-date':
      ctx.state.scheduleDate = data.date;
      render();
      break;
    case 'go-today':
      ctx.state.scheduleDate = S.todayISO();
      render();
      break;
    case 'new-client': openClientForm({}); break;
    case 'open-client': openClientCard(data.id); break;
    case 'new-service': openServiceForm({}); break;
    case 'edit-service': openServiceForm({ id: data.id }); break;
    case 'fin-period':
      ctx.state.finPeriod = data.period;
      render();
      break;
    case 'fin-shift':
      ctx.state.finAnchor = shiftPeriod(ctx.state.finAnchor, ctx.state.finPeriod, Number(data.dir));
      render();
      break;
    case 'fin-now':
      ctx.state.finAnchor = S.todayISO();
      render();
      break;
    case 'new-expense': openExpenseForm({ date: S.todayISO() }); break;
    case 'edit-expense': openExpenseForm({ id: data.id }); break;
    case 'export': exportBackup(); break;
    case 'import-trigger': document.getElementById('import-file')?.click(); break;
    case 'load-demo': loadDemo(); break;
    case 'clear-all': clearAll(); break;
    case 'reset-sms-template':
      ctx.db.settings.smsTemplate = S.DEFAULT_SMS_TEMPLATE;
      ctx.save();
      render();
      toast('Шаблон напоминания сброшен');
      break;
    case 'reset-confirm-template':
      ctx.db.settings.confirmTemplate = S.DEFAULT_CONFIRM_TEMPLATE;
      ctx.save();
      render();
      toast('Шаблон подтверждения сброшен');
      break;
    case 'reset-winback-template':
      ctx.db.settings.winbackTemplate = S.DEFAULT_WINBACK_TEMPLATE;
      ctx.save();
      render();
      toast('Шаблон «Давно не были» сброшен');
      break;
    case 'reset-birthday-template':
      ctx.db.settings.birthdayTemplate = S.DEFAULT_BIRTHDAY_TEMPLATE;
      ctx.save();
      render();
      toast('Шаблон поздравления сброшен');
      break;
    case 'open-birthday': openClientCareSheet('birthday', data.id); break;
    case 'open-winback': openClientCareSheet('winback', data.id); break;
    case 'ask-notify': askNotify(); break;
    case 'push-connect': connectPush(); break;
    case 'push-sync': syncPushManual(); break;
    case 'push-disable': disablePushFlow(); break;
    case 'install': installApp(); break;
    default: break;
  }
}

// ---------- напоминания и линия «сейчас» ----------

function apptWhenText(a) {
  const today = S.todayISO();
  if (a.date === today) return `сегодня, ${a.start}`;
  if (a.date === S.addDays(today, 1)) return `завтра, ${a.start}`;
  return `${S.fmtDateShort(a.date)}, ${a.start}`;
}

function dueClientReminders(now = Date.now()) {
  return ctx.db.appointments
    .filter((a) => !a.remindedAt && !dismissedReminders.has(a.id) && S.reminderDue(a, ctx.db.settings, now))
    .sort((x, y) => S.apptDateTime(x) - S.apptDateTime(y));
}

function updateReminderBar() {
  const bar = document.getElementById('reminder-bar');
  if (!bar) return;
  const due = dueClientReminders();
  if (!due.length) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }
  const a = due[0];
  const more = due.length > 1 ? `<span class="reminder-bar__more">ещё ${due.length - 1}</span>` : '';
  bar.hidden = false;
  bar.innerHTML = `<div class="reminder-bar__inner">
    <span class="reminder-bar__icon" aria-hidden="true">${icon('bell', 20)}</span>
    <div class="reminder-bar__body">
      <div class="reminder-bar__eyebrow">Пора напомнить клиенту${more}</div>
      <div class="reminder-bar__title">${esc(a.clientName)} · ${esc(apptWhenText(a))}</div>
      <div class="reminder-bar__sub">${esc(S.serviceNames(a))} · напоминание ещё не отправлено</div>
    </div>
    <button type="button" class="reminder-bar__btn" data-remind-open="${esc(a.id)}">${icon('message', 15)} Открыть запись</button>
    <button type="button" class="reminder-bar__close" data-remind-dismiss="${esc(a.id)}" aria-label="Скрыть напоминание до следующего открытия приложения">${icon('x', 16)}</button>
  </div>`;
}

function openApptById(id, opts = {}) {
  if (!id) return false;
  const appt = ctx.db.appointments.find((a) => a.id === id);
  if (!appt) return false;
  openApptForm({ id });
  if (opts.focusRemind) {
    setTimeout(() => {
      const box = document.querySelector('[data-remind]');
      if (!box || box.hidden) return;
      box.scrollIntoView({ block: 'center' });
      const btn = box.querySelector('[data-remind-send="sms"]');
      if (btn && window.innerWidth > 640) btn.focus({ preventScroll: true });
    }, 140);
  }
  return true;
}

function consumeHashAppt() {
  const m = /(?:^#|&)appt=([^&]+)/.exec(location.hash || '');
  if (!m) return;
  let id = m[1];
  try { id = decodeURIComponent(id); } catch (e) { /* ignore */ }
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
  openApptById(id, { focusRemind: true });
}

function checkReminders() {
  const now = Date.now();
  const notified = S.loadNotified();
  let changed = false;
  const fresh = [];

  for (const a of ctx.db.appointments) {
    if (!S.reminderDue(a, ctx.db.settings, now)) continue;
    if (notified[a.id]) continue;
    notified[a.id] = new Date(now).toISOString();
    changed = true;
    fresh.push(a);
  }
  fresh.sort((x, y) => S.apptDateTime(x) - S.apptDateTime(y));

  const toRemind = fresh.filter((a) => !a.remindedAt);
  const soon = fresh.filter((a) => !!a.remindedAt);

  if (toRemind.length) {
    const first = toRemind[0];
    const n = toRemind.length;
    const when = apptWhenText(first);
    toast(
      n === 1
        ? `Пора напомнить: ${first.clientName} — ${when}. Напоминание клиенту ещё не отправлено.`
        : `Пора напомнить клиентам (${n}): ${first.clientName} и ещё ${n - 1}. Напоминание клиенту ещё не отправлено.`,
      { duration: 7500 }
    );
    systemNotify(
      n === 1 ? 'Пора напомнить клиенту' : `Пора напомнить клиентам (${n})`,
      n === 1
        ? `${first.clientName} · ${when} — ${S.serviceNames(first)}. Нажмите, чтобы открыть запись и отправить SMS.`
        : `${first.clientName} — ${when}. Ближайшая из ${n} записей: откройте «Смену» и отправьте SMS.`,
      { apptId: first.id, kind: 'client-reminder' }
    );
  }

  if (soon.length) {
    const first = soon[0];
    const n = soon.length;
    const when = apptWhenText(first);
    toast(n === 1 ? `Скоро запись: ${first.clientName} — ${when}` : `Скоро запись: ${first.clientName} и ещё ${n - 1}`, { duration: 6500 });
    systemNotify(
      n === 1 ? 'Скоро запись' : `Скоро запись (${n})`,
      `${first.clientName} · ${when} — ${S.serviceNames(first)}`,
      { apptId: first.id, kind: 'appt' }
    );
  }

  const cutoff = now - 3 * 24 * 3600 * 1000;
  for (const [id, ts] of Object.entries(notified)) {
    if (new Date(ts).getTime() < cutoff) {
      delete notified[id];
      changed = true;
    }
  }
  if (changed) {
    S.saveNotified(notified);
    // напоминание уже показано локально — убираем его из очереди фоновой отправки
    P.schedulePushSync(ctx.db, 400);
  }
  updateReminderBar();
}

function updateNowLine() {
  if (ctx.state.view !== 'schedule' || ctx.state.scheduleDate !== S.todayISO()) return;
  const canvas = document.getElementById('timeline-canvas');
  if (!canvas) return;
  const startH = Number(canvas.dataset.startHour);
  const endH = Number(canvas.dataset.endHour);
  const H = Number(canvas.dataset.hourH) || 86;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let line = document.getElementById('now-line');
  if (nowMin < startH * 60 || nowMin > endH * 60) {
    if (line) line.style.display = 'none';
    return;
  }
  if (!line) {
    line = document.createElement('div');
    line.id = 'now-line';
    line.className = 'nowline';
    line.innerHTML = '<span class="nowline__label">сейчас</span>';
    canvas.appendChild(line);
  }
  line.style.display = '';
  line.style.top = `${(((nowMin - startH * 60) / 60) * H).toFixed(1)}px`;
}

// ---------- события ----------

function bindEvents() {
  const viewEl = document.getElementById('view');
  const modalRoot = document.getElementById('modal-root');

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      e.preventDefault();
      go(nav.dataset.nav);
    }
  });

  viewEl.addEventListener('click', (e) => {
    const slot = e.target.closest('.slot');
    if (slot && viewEl.contains(slot)) {
      const rect = slot.getBoundingClientRect();
      const hour = Number(slot.dataset.hour);
      let mins = 0;
      if (e.detail !== 0 && rect.height > 0) {
        const y = Math.max(0, Math.min(rect.height - 1, e.clientY - rect.top));
        mins = Math.floor(((y / rect.height) * 60) / 15) * 15;
      }
      if (hour >= 23 && mins > 45) mins = 45;
      openApptForm({ date: ctx.state.scheduleDate, time: `${pad2(hour)}:${pad2(mins)}` });
      return;
    }
    const el = e.target.closest('[data-action]');
    if (!el || !viewEl.contains(el)) return;
    Promise.resolve(handleAction(el.dataset.action, el.dataset, el, e)).catch((err) => console.warn(err));
  });

  viewEl.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"][data-action]')) {
      e.preventDefault();
      e.target.click();
    }
  });

  viewEl.addEventListener('input', (e) => {
    const target = e.target;
    if (!target) return;
    if (target.id === 'client-search') {
      ctx.state.clientQuery = target.value;
      const list = document.getElementById('clients-list');
      if (list) list.innerHTML = V.clientsListHtml(ctx.db, ctx.state);
    } else if (target.id === 'set-sms-template') {
      // шаблон сохраняем сразу, без перерисовки — чтобы не сбивать курсор
      ctx.db.settings.smsTemplate = target.value.slice(0, 400);
      ctx.save();
      updateSmsPreview(target.value);
    } else if (target.id === 'set-confirm-template') {
      ctx.db.settings.confirmTemplate = target.value.slice(0, 400);
      ctx.save();
      updateConfirmPreview(target.value);
    } else if (target.id === 'set-winback-template') {
      ctx.db.settings.winbackTemplate = target.value.slice(0, 400);
      ctx.save();
      updateWinbackPreview(target.value);
    } else if (target.id === 'set-birthday-template') {
      ctx.db.settings.birthdayTemplate = target.value.slice(0, 400);
      ctx.save();
      updateBirthdayPreview(target.value);
    }
  });

  viewEl.addEventListener('change', (e) => {
    const target = e.target;
    if (!target) return;
    if (target.id === 'import-file') {
      handleImportFile(target);
      return;
    }
    if (target.id === 'set-sms-template') {
      let val = target.value.trim();
      if (!val) val = S.DEFAULT_SMS_TEMPLATE;
      val = val.slice(0, 400);
      target.value = val;
      ctx.db.settings.smsTemplate = val;
      ctx.save();
      updateSmsPreview(val);
      return;
    }
    if (target.id === 'set-confirm-template') {
      let val = target.value.trim();
      if (!val) val = S.DEFAULT_CONFIRM_TEMPLATE;
      val = val.slice(0, 400);
      target.value = val;
      ctx.db.settings.confirmTemplate = val;
      ctx.save();
      updateConfirmPreview(val);
      return;
    }
    if (target.id === 'set-winback-template') {
      let val = target.value.trim();
      if (!val) val = S.DEFAULT_WINBACK_TEMPLATE;
      val = val.slice(0, 400);
      target.value = val;
      ctx.db.settings.winbackTemplate = val;
      ctx.save();
      updateWinbackPreview(val);
      return;
    }
    if (target.id === 'set-birthday-template') {
      let val = target.value.trim();
      if (!val) val = S.DEFAULT_BIRTHDAY_TEMPLATE;
      val = val.slice(0, 400);
      target.value = val;
      ctx.db.settings.birthdayTemplate = val;
      ctx.save();
      updateBirthdayPreview(val);
      return;
    }
    const field = target.closest('[data-setting]');
    if (!field) return;
    applySetting(field.dataset.setting, field.value);
  });

  modalRoot.addEventListener('click', (e) => {
    if (e.target === modalRoot) return;
    if (e.target.matches('[data-modal-backdrop]')) {
      closeSheet();
      return;
    }
    if (e.target.closest('[data-close-modal]')) closeSheet();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (confirmOpen()) {
      dismissConfirm();
      return;
    }
    if (sheetOpen()) closeSheet();
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    ctx.state.installAvailable = true;
    if (ctx.state.view === 'settings') render();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    ctx.state.installAvailable = false;
    if (ctx.state.view === 'settings') render();
    toast('«Смена» установлена');
  });

  const reminderBar = document.getElementById('reminder-bar');
  if (reminderBar) {
    reminderBar.addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-remind-open]');
      if (openBtn) {
        openApptById(openBtn.dataset.remindOpen, { focusRemind: true });
        return;
      }
      const dismissBtn = e.target.closest('[data-remind-dismiss]');
      if (dismissBtn) {
        dismissedReminders.add(dismissBtn.dataset.remindDismiss);
        updateReminderBar();
      }
    });
  }

  window.addEventListener('hashchange', consumeHashAppt);

  // клик по системному уведомлению: сервис-воркер просит открыть нужную запись
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      const d = e.data;
      if (!d) return;
      if (d.type === 'smena:open-appt') openApptById(d.apptId, { focusRemind: true });
      else if (d.type === 'smena:push-changed') P.schedulePushSync(ctx.db, 300);
    });
  }

  // обновляем строку статуса push после фоновой синхронизации, не перерисовывая форму
  window.addEventListener('smena:push-status', () => {
    const el = document.getElementById('push-status');
    if (!el) return;
    const st = V.pushStatusView(P.loadPushSettings());
    el.className = `push-status push-status--${st.tone}`;
    el.textContent = st.text;
  });

  window.addEventListener('online', () => P.schedulePushSync(ctx.db, 800));
}

function updateSmsPreview(template) {
  const preview = document.getElementById('sms-preview');
  const counter = document.getElementById('sms-counter');
  if (!preview || !counter) return;
  const text = V.smsSampleText({ ...ctx.db.settings, smsTemplate: template });
  preview.textContent = text;
  counter.textContent = S.smsCounterText(text);
}

function updateConfirmPreview(template) {
  const preview = document.getElementById('confirm-preview');
  const counter = document.getElementById('confirm-counter');
  if (!preview || !counter) return;
  const text = V.confirmSampleText({ ...ctx.db.settings, confirmTemplate: template });
  preview.textContent = text;
  counter.textContent = S.smsCounterText(text);
}

function updateWinbackPreview(template) {
  const preview = document.getElementById('winback-preview');
  const counter = document.getElementById('winback-counter');
  if (!preview || !counter) return;
  const text = V.winbackSampleText({ ...ctx.db.settings, winbackTemplate: template });
  preview.textContent = text;
  counter.textContent = S.smsCounterText(text);
}

function updateBirthdayPreview(template) {
  const preview = document.getElementById('birthday-preview');
  const counter = document.getElementById('birthday-counter');
  if (!preview || !counter) return;
  const text = V.birthdaySampleText({ ...ctx.db.settings, birthdayTemplate: template });
  preview.textContent = text;
  counter.textContent = S.smsCounterText(text);
}

function applySetting(key, value) {
  const s = ctx.db.settings;
  if (key === 'workStart' || key === 'workEnd') {
    let v = Math.round(Number(value));
    if (!Number.isFinite(v)) v = key === 'workStart' ? 9 : 21;
    if (key === 'workStart') {
      if (v >= s.workEnd) v = Math.max(6, s.workEnd - 1);
      s.workStart = Math.min(22, Math.max(6, v));
    } else {
      if (v <= s.workStart) v = Math.min(23, s.workStart + 1);
      s.workEnd = Math.min(23, Math.max(s.workStart + 1, v));
    }
  } else if (key === 'reminderMin') {
    const v = Number(value);
    s.reminderMin = S.REMINDER_OPTIONS.includes(v) ? v : S.REMINDER_DEFAULT_MIN;
    s.reminderV2 = true;
  } else if (key === 'winbackDays') {
    const v = Number(value);
    s.winbackDays = S.WINBACK_OPTIONS.includes(v) ? v : S.WINBACK_DEFAULT_DAYS;
  } else if (key === 'birthdayDays') {
    const v = Number(value);
    s.birthdayDays = S.BIRTHDAY_WINDOW_OPTIONS.includes(v) ? v : S.BIRTHDAY_WINDOW_DEFAULT;
  } else if (key === 'masterName') {
    s.masterName = String(value).trim().slice(0, 60) || 'Мастер';
  } else if (key === 'specialty') {
    s.specialty = String(value).trim().slice(0, 60) || 'мастер';
  } else {
    return;
  }
  ctx.save();
  render();
  toast('Сохранено', { duration: 1600 });
}

// ---------- запуск ----------

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker не зарегистрирован:', err));
}

function init() {
  ctx.db = S.loadDb();
  ctx.state.scheduleDate = S.todayISO();
  ctx.state.finAnchor = S.todayISO();
  ctx.save = () => {
    S.saveDb(ctx.db);
    P.schedulePushSync(ctx.db, 1500);
  };
  ctx.render = render;
  ctx.toast = toast;

  bindEvents();
  render();
  updateNowLine();
  consumeHashAppt();

  setTimeout(checkReminders, 900);
  setInterval(() => {
    checkReminders();
    updateNowLine();
  }, 20000);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      checkReminders();
      updateNowLine();
      P.schedulePushSync(ctx.db, 600);
    }
  });

  registerServiceWorker();
  P.schedulePushSync(ctx.db, 2200);
}

init();
