// Смена — форма записи (создание и редактирование)

import * as S from './store.js';
import { ctx, pad2 } from './ctx.js';
import { icon } from './icons.js';
import { esc, openSheet, closeSheet, toast, confirmDialog } from './ui.js';

const STATUSES = [
  ['planned', 'Запланирована'],
  ['done', 'Выполнена'],
  ['canceled', 'Отменена'],
];

export function defaultNewTime(date) {
  const ws = Math.min(22, Math.max(0, Number(ctx.db.settings.workStart) || 9));
  if (date !== S.todayISO()) return `${pad2(ws)}:00`;
  const now = new Date();
  let m = Math.ceil((now.getHours() * 60 + now.getMinutes() + 5) / 15) * 15;
  if (m < ws * 60) m = ws * 60;
  if (m > 23 * 60 + 45) m = 23 * 60 + 45;
  return S.fmtTime(m);
}

// ---------- ссылки на SMS / WhatsApp и копирование текста ----------

export function smsHref(phone, text) {
  // iOS понимает body только после «&», Android — после «?»
  const sep = S.isIOS() ? '&' : '?';
  return `sms:${S.phoneLink(phone)}${sep}body=${encodeURIComponent(text)}`;
}

export function whatsAppHref(phone, text) {
  return `https://wa.me/${S.phoneDigits(phone)}?text=${encodeURIComponent(text)}`;
}

export function openLink(href, newTab) {
  const a = document.createElement('a');
  a.href = href;
  a.style.display = 'none';
  if (newTab) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* ниже — запасной способ */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.contentEditable = 'true';
    ta.readOnly = false;
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

/** Лист «Клиент записан»: сразу после сохранения новой записи предлагает отправить подтверждение */
export function openConfirmSheet(appt) {
  const db = ctx.db;
  const client = db.clients.find((c) => c.id === appt.clientId) || null;
  const phoneInit = client ? client.phone || '' : '';
  const servicesText = S.serviceNames(appt);
  const html = `
    <div class="sheet sheet--confirm" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet__grab" aria-hidden="true"></div>
      <header class="sheet__head">
        <h2 class="sheet__title display" id="sheet-title">Клиент записан</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Закрыть">${icon('x', 20)}</button>
      </header>
      <div class="form confirm-sheet">
        <p class="confirm-sheet__summary">
          <span class="confirm-sheet__who">${esc(appt.clientName)}</span>
          <span class="confirm-sheet__when">${esc(S.fmtDateLong(appt.date))}, ${esc(appt.start)}${servicesText ? ` · ${esc(servicesText)}` : ''}</span>
        </p>
        <section class="remind-box" aria-label="Подтверждение записи">
          <div class="remind-box__head">
            <span class="remind-box__title">${icon('message', 16)} Подтверждение клиенту</span>
            <span class="remind-box__status" data-confirm-status></span>
          </div>
          <div class="field remind-box__field">
            <label class="field__label" for="confirm-phone">Телефон для SMS и WhatsApp</label>
            <input id="confirm-phone" class="input" type="tel" maxlength="30" inputmode="tel" autocomplete="off" placeholder="+7 916 214-58-30" value="${esc(phoneInit)}">
          </div>
          <div class="remind-box__preview">
            <span class="remind-box__label">Текст сообщения</span>
            <p class="remind-box__text" data-confirm-text></p>
            <span class="remind-box__meta" data-confirm-meta></span>
          </div>
          <p class="remind-box__error" data-confirm-error hidden></p>
          <div class="remind-box__actions">
            <button type="button" class="btn btn-primary btn-sm" data-confirm-send="sms">${icon('message', 15)} Отправить SMS</button>
            <button type="button" class="btn btn-quiet btn-sm" data-confirm-send="whatsapp">WhatsApp</button>
            <button type="button" class="btn btn-quiet btn-sm" data-confirm-copy>${icon('copy', 15)} Копировать</button>
          </div>
        </section>
        <p class="field__hint confirm-sheet__hint">«Отправить SMS» откроет приложение «Сообщения» с готовым номером и текстом — останется нажать «Отправить». После отправки вернитесь сюда и нажмите «Готово».</p>
        <footer class="sheet__foot">
          <button type="button" class="btn btn-quiet btn-grow" data-confirm-done>Готово</button>
        </footer>
      </div>
    </div>`;

  openSheet(html);
  const root = document.getElementById('modal-root');
  const phoneInput = root.querySelector('#confirm-phone');
  const statusEl = root.querySelector('[data-confirm-status]');
  const textEl = root.querySelector('[data-confirm-text]');
  const metaEl = root.querySelector('[data-confirm-meta]');
  const errorEl = root.querySelector('[data-confirm-error]');
  const sendBtn = root.querySelector('[data-confirm-send="sms"]');

  function refreshConfirm() {
    const text = S.buildConfirmText(appt, db.settings);
    textEl.textContent = text;
    metaEl.textContent = S.smsCounterText(text);
    if (appt.confirmedAt && appt.confirmedVia) {
      const via = appt.confirmedVia === 'whatsapp' ? 'WhatsApp' : 'SMS';
      statusEl.textContent = `Отправлено ${S.fmtDateTime(appt.confirmedAt)} · ${via}`;
      statusEl.classList.add('is-sent');
    } else {
      statusEl.textContent = 'Ещё не отправляли';
      statusEl.classList.remove('is-sent');
    }
  }

  function confirmPhoneValue() {
    const raw = phoneInput.value.trim();
    if (!raw) {
      errorEl.textContent = 'Укажите телефон клиента — без него подтверждение не отправить.';
      errorEl.hidden = false;
      phoneInput.focus();
      return null;
    }
    if (!S.isValidPhone(raw)) {
      errorEl.textContent = 'Проверьте телефон: нужно 10–15 цифр.';
      errorEl.hidden = false;
      phoneInput.focus();
      return null;
    }
    const norm = S.normalizePhone(raw);
    phoneInput.value = norm;
    if (client && client.phone !== norm) {
      client.phone = norm;
      ctx.save();
    }
    return norm;
  }

  phoneInput.addEventListener('input', () => {
    errorEl.hidden = true;
    errorEl.textContent = '';
  });

  root.querySelector('.sheet--confirm').addEventListener('click', async (e) => {
    if (e.target.closest('[data-confirm-done]')) {
      closeSheet();
      return;
    }
    const btn = e.target.closest('[data-confirm-send]');
    const copyBtn = e.target.closest('[data-confirm-copy]');
    if (!btn && !copyBtn) return;
    const text = S.buildConfirmText(appt, db.settings);
    if (copyBtn) {
      const ok = await copyText(text);
      toast(ok ? 'Текст подтверждения скопирован' : 'Не удалось скопировать — выделите текст вручную', { duration: ok ? 2200 : 4200 });
      return;
    }
    const phone = confirmPhoneValue();
    if (!phone) return;
    const channel = btn.dataset.confirmSend === 'whatsapp' ? 'whatsapp' : 'sms';
    if (channel === 'whatsapp') openLink(whatsAppHref(phone, text), true);
    else openLink(smsHref(phone, text), false);
    appt.confirmedAt = new Date().toISOString();
    appt.confirmedVia = channel;
    ctx.save();
    refreshConfirm();
    toast(channel === 'whatsapp' ? 'WhatsApp открыт — отправьте сообщение' : 'SMS открыто — отправьте сообщение', { duration: 3200 });
  });

  refreshConfirm();
  if (window.innerWidth > 640 && sendBtn) {
    setTimeout(() => sendBtn.focus({ preventScroll: true }), 80);
  }
}

export function openApptForm(opts = {}) {
  const db = ctx.db;
  const clients = db.clients;
  const services = db.services;
  const existing = opts.id ? db.appointments.find((a) => a.id === opts.id) : null;
  if (opts.id && !existing) return;

  const existingClientOk = existing ? clients.some((c) => c.id === existing.clientId) : false;
  let clientId;
  if (existing) clientId = existingClientOk ? existing.clientId : '__new__';
  else if (opts.clientId && clients.some((c) => c.id === opts.clientId)) clientId = opts.clientId;
  else clientId = clients.length ? '' : '__new__';

  const date = existing ? existing.date : (opts.date || ctx.state.scheduleDate || S.todayISO());
  const time = existing ? existing.start : (opts.time || defaultNewTime(date));
  let status = existing ? existing.status : 'planned';

  const selected = new Set(
    (existing ? existing.items || [] : [])
      .map((i) => i.serviceId)
      .filter((id) => id && services.some((s) => s.id === id))
  );
  const orphanItems = (existing ? existing.items || [] : [])
    .filter((i) => !services.some((s) => s.id === i.serviceId))
    .map((i) => ({ ...i }));
  let items = existing ? existing.items.map((i) => ({ ...i })) : [];

  const newNameInitial = existing && !existingClientOk ? existing.clientName : '';
  const remClientInit = existing ? clients.find((c) => c.id === existing.clientId) : null;
  const remPhoneInit = remClientInit ? remClientInit.phone || '' : '';

  const clientOptions = [
    `<option value="" disabled ${clientId === '' ? 'selected' : ''}>Выберите клиента</option>`,
    ...clients.map((c) => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${esc(c.name)}</option>`),
    `<option value="__new__" ${clientId === '__new__' ? 'selected' : ''}>+ Новый клиент</option>`,
  ].join('');

  const chips = services.length
    ? services.map((s) => {
        const on = selected.has(s.id);
        return `<button type="button" class="svc-chip ${on ? 'is-on' : ''}" data-svc="${s.id}" aria-pressed="${on}" style="--c:${s.color || '#8A7F9A'}">
          <span class="svc-chip__dot"></span>
          <span class="svc-chip__name">${esc(s.name)}</span>
          <span class="svc-chip__meta">${Number(s.duration) || 0} мин · ${S.money(s.price)}</span>
          <span class="svc-chip__tick">${icon('check', 13, 2.4)}</span>
        </button>`;
      }).join('')
    : `<p class="hint">Услуг пока нет — добавьте их в разделе «Услуги» или укажите длительность и стоимость вручную.</p>`;

  const html = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet__grab" aria-hidden="true"></div>
      <header class="sheet__head">
        <h2 class="sheet__title display" id="sheet-title">${existing ? 'Запись' : 'Новая запись'}</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Закрыть">${icon('x', 20)}</button>
      </header>
      <form id="appt-form" class="form" novalidate autocomplete="off">
        <div class="field">
          <label class="field__label" for="af-client">Клиент</label>
          <select id="af-client" name="clientId" class="input select">${clientOptions}</select>
        </div>
        <div class="field ${clientId === '__new__' ? '' : 'is-hidden'}" data-new-client>
          <div class="grid-2">
            <div class="field">
              <label class="field__label" for="af-new-name">Имя и фамилия</label>
              <input id="af-new-name" name="newClientName" class="input" type="text" maxlength="80" placeholder="Например, Анна Соколова" value="${esc(newNameInitial)}">
            </div>
            <div class="field">
              <label class="field__label" for="af-new-phone">Телефон</label>
              <input id="af-new-phone" name="newClientPhone" class="input" type="tel" maxlength="30" placeholder="+7 916 214-58-30">
            </div>
          </div>
        </div>

        <div class="field">
          <span class="field__label">Услуги</span>
          <div class="svc-picker" role="group" aria-label="Услуги">${chips}</div>
        </div>

        <div class="grid-2">
          <div class="field">
            <label class="field__label" for="af-date">Дата</label>
            <input id="af-date" name="date" type="date" class="input" value="${date}" required>
          </div>
          <div class="field">
            <label class="field__label" for="af-time">Время</label>
            <input id="af-time" name="time" type="time" class="input" step="900" value="${time}" required>
          </div>
        </div>

        <div class="grid-2">
          <div class="field">
            <label class="field__label" for="af-duration">Длительность, мин</label>
            <input id="af-duration" name="duration" type="number" class="input" min="5" step="5" inputmode="numeric" value="${Number(existing ? existing.duration : 60) || 60}" required>
          </div>
          <div class="field">
            <label class="field__label" for="af-price">Стоимость, ₽</label>
            <input id="af-price" name="price" type="number" class="input" min="0" step="50" inputmode="numeric" value="${Number(existing ? existing.price : 0) || 0}" required>
          </div>
        </div>

        <div class="field">
          <span class="field__label" id="af-status-label">Статус</span>
          <div class="segmented segmented--status" role="group" aria-labelledby="af-status-label">
            ${STATUSES.map(([val, label]) => `<button type="button" class="segmented__btn ${val === status ? 'is-on' : ''}" data-status="${val}" aria-pressed="${val === status}">${label}</button>`).join('')}
          </div>
          <input type="hidden" name="status" value="${status}">
        </div>

        <div class="field">
          <label class="field__label" for="af-note">Заметка <span class="field__opt">— необязательно</span></label>
          <input id="af-note" name="note" class="input" type="text" maxlength="200" placeholder="Свои материалы, пожелания, детали" value="${esc(existing ? existing.note || '' : '')}">
        </div>

        ${existing ? `<section class="remind-box" data-remind hidden aria-label="Напоминание клиенту">
          <div class="remind-box__head">
            <span class="remind-box__title">${icon('message', 16)} Напоминание клиенту</span>
            <span class="remind-box__status" data-remind-status></span>
          </div>
          <div class="field remind-box__field">
            <label class="field__label" for="af-rem-phone">Телефон для SMS и WhatsApp</label>
            <input id="af-rem-phone" class="input" type="tel" maxlength="30" inputmode="tel" autocomplete="off" placeholder="+7 916 214-58-30" value="${esc(remPhoneInit)}">
          </div>
          <div class="remind-box__preview">
            <span class="remind-box__label">Текст сообщения</span>
            <p class="remind-box__text" data-remind-text></p>
            <span class="remind-box__meta" data-remind-meta></span>
          </div>
          <p class="remind-box__error" data-remind-error hidden></p>
          <div class="remind-box__actions">
            <button type="button" class="btn btn-primary btn-sm" data-remind-send="sms">${icon('message', 15)} Отправить SMS</button>
            <button type="button" class="btn btn-quiet btn-sm" data-remind-send="whatsapp">WhatsApp</button>
            <button type="button" class="btn btn-quiet btn-sm" data-remind-copy>${icon('copy', 15)} Копировать</button>
            <button type="button" class="btn btn-ghost-danger btn-sm" data-remind-reset hidden>Сбросить отметку</button>
          </div>
        </section>` : ''}

        <div class="conflict" data-conflict hidden></div>
        <p class="form__error" data-error hidden></p>

        <footer class="sheet__foot">
          ${existing ? `<button type="button" class="btn btn-ghost-danger" data-delete-appt aria-label="Удалить запись">${icon('trash', 18)} Удалить</button>` : ''}
          <button type="submit" class="btn btn-primary btn-grow">${existing ? 'Сохранить изменения' : 'Сохранить запись'}</button>
        </footer>
      </form>
    </div>`;

  openSheet(html);

  const form = document.getElementById('appt-form');
  const $ = (sel) => form.querySelector(sel);
  const clientSel = $('#af-client');
  const newWrap = $('[data-new-client]');
  const newName = $('#af-new-name');
  const newPhone = $('#af-new-phone');
  const dateInput = $('#af-date');
  const timeInput = $('#af-time');
  const durationInput = $('#af-duration');
  const priceInput = $('#af-price');
  const noteInput = $('#af-note');
  const statusInput = form.querySelector('input[name="status"]');
  const conflictBox = $('[data-conflict]');
  const errorEl = $('[data-error]');
  const remindBox = $('[data-remind]');
  const remindPhone = $('#af-rem-phone');
  const remindStatus = $('[data-remind-status]');
  const remindText = $('[data-remind-text]');
  const remindMeta = $('[data-remind-meta]');
  const remindError = $('[data-remind-error]');
  const remindReset = $('[data-remind-reset]');

  function hideError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  function showError(msg, focusEl) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
    if (focusEl) focusEl.focus({ preventScroll: false });
    errorEl.scrollIntoView({ block: 'nearest' });
  }

  function updateConflict() {
    const d = dateInput.value;
    const t = (timeInput.value || '').slice(0, 5);
    const dur = Math.round(Number(durationInput.value) || 0);
    refreshReminder();
    if (!d || !/^\d{2}:\d{2}$/.test(t) || dur <= 0 || status === 'canceled') {
      conflictBox.hidden = true;
      conflictBox.innerHTML = '';
      return;
    }
    const conflicts = S.findConflicts(db, { date: d, start: t, duration: dur, status }, existing ? existing.id : null);
    if (!conflicts.length) {
      conflictBox.hidden = true;
      conflictBox.innerHTML = '';
      return;
    }
    const c = conflicts[0];
    const [, ce] = S.apptRange(c);
    const more = conflicts.length > 1 ? ` и ещё ${conflicts.length - 1}` : '';
    conflictBox.innerHTML = `${icon('alert', 16)}<span>Пересекается с записью: <b>${c.start}–${S.fmtTime(ce)}</b>, ${esc(c.clientName)} · ${esc(S.serviceNames(c))}${more}. Сохранить всё равно можно.</span>`;
    conflictBox.hidden = false;
  }

  // ----- напоминание клиенту (SMS / WhatsApp) -----

  function remindClient() {
    const cid = clientSel.value;
    if (!cid || cid === '__new__') return null;
    return db.clients.find((c) => c.id === cid) || null;
  }

  function draftAppt() {
    const client = remindClient();
    return {
      clientName: client ? client.name : newName.value.trim() || existing.clientName,
      date: dateInput.value || existing.date,
      start: (timeInput.value || existing.start || '').slice(0, 5),
      items: items.length ? items : [{ name: 'Услуга' }],
    };
  }

  function showRemindError(msg) {
    if (!remindError) return;
    remindError.textContent = msg;
    remindError.hidden = false;
  }

  function refreshReminder() {
    if (!remindBox) return;
    const client = remindClient();
    const show = status === 'planned' && !!client;
    remindBox.hidden = !show;
    if (!show) return;
    remindError.hidden = true;
    remindError.textContent = '';
    const text = S.buildReminderText(draftAppt(), db.settings);
    remindText.textContent = text;
    remindMeta.textContent = S.smsCounterText(text);
    if (existing.remindedAt && existing.remindedVia) {
      const via = existing.remindedVia === 'whatsapp' ? 'WhatsApp' : 'SMS';
      remindStatus.textContent = `Отправлено ${S.fmtDateTime(existing.remindedAt)} · ${via}`;
      remindStatus.classList.add('is-sent');
      remindReset.hidden = false;
    } else {
      remindStatus.textContent = 'Ещё не отправляли';
      remindStatus.classList.remove('is-sent');
      remindReset.hidden = true;
    }
  }

  function remindPhoneValue() {
    const raw = remindPhone.value.trim();
    if (!raw) {
      showRemindError('Укажите телефон клиента — без него напоминание не отправить.');
      remindPhone.focus();
      return null;
    }
    if (!S.isValidPhone(raw)) {
      showRemindError('Проверьте телефон: нужно 10–15 цифр.');
      remindPhone.focus();
      return null;
    }
    const client = remindClient();
    const norm = S.normalizePhone(raw);
    remindPhone.value = norm;
    if (client && client.phone !== norm) client.phone = norm;
    return norm;
  }

  function markReminded(via) {
    existing.remindedAt = new Date().toISOString();
    existing.remindedVia = via;
    ctx.save();
    refreshReminder();
    ctx.render();
  }

  if (remindBox) {
    remindPhone.addEventListener('input', () => {
      remindError.hidden = true;
      remindError.textContent = '';
    });
    remindBox.addEventListener('click', async (e) => {
      if (e.target.closest('[data-remind-reset]')) {
        delete existing.remindedAt;
        delete existing.remindedVia;
        ctx.save();
        refreshReminder();
        ctx.render();
        toast('Отметка о напоминании снята');
        return;
      }
      const sendBtn = e.target.closest('[data-remind-send]');
      const copyBtn = e.target.closest('[data-remind-copy]');
      if (!sendBtn && !copyBtn) return;
      if (!remindClient()) return;
      const text = S.buildReminderText(draftAppt(), db.settings);
      if (copyBtn) {
        const ok = await copyText(text);
        toast(ok ? 'Текст напоминания скопирован' : 'Не удалось скопировать — выделите текст вручную', { duration: ok ? 2200 : 4200 });
        return;
      }
      const phone = remindPhoneValue();
      if (!phone) return;
      const channel = sendBtn.dataset.remindSend === 'whatsapp' ? 'whatsapp' : 'sms';
      if (channel === 'whatsapp') openLink(whatsAppHref(phone, text), true);
      else openLink(smsHref(phone, text), false);
      markReminded(channel);
      toast(channel === 'whatsapp' ? 'WhatsApp открыт — отправьте сообщение' : 'SMS открыто — отправьте сообщение', { duration: 3200 });
    });
  }

  function rebuildItems() {
    const chosen = services
      .filter((s) => selected.has(s.id))
      .map((s) => ({ serviceId: s.id, name: s.name, price: s.price, duration: s.duration, color: s.color }));
    items = [...chosen, ...orphanItems];
    if (items.length) {
      durationInput.value = items.reduce((sum, i) => sum + (Number(i.duration) || 0), 0);
      priceInput.value = items.reduce((sum, i) => sum + (Number(i.price) || 0), 0);
    }
    updateConflict();
  }

  clientSel.addEventListener('change', () => {
    const on = clientSel.value === '__new__';
    newWrap.classList.toggle('is-hidden', !on);
    if (on) {
      if (window.innerWidth > 640) newName.focus();
    } else {
      newName.value = '';
      newPhone.value = '';
    }
    hideError();
    if (remindBox) {
      const c = remindClient();
      remindPhone.value = c ? c.phone || '' : '';
      remindError.hidden = true;
      remindError.textContent = '';
    }
    refreshReminder();
  });

  form.querySelectorAll('[data-svc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.svc;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      const on = selected.has(id);
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
      rebuildItems();
    });
  });

  form.querySelectorAll('[data-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      status = btn.dataset.status;
      statusInput.value = status;
      form.querySelectorAll('[data-status]').forEach((b) => {
        const on = b.dataset.status === status;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      updateConflict();
    });
  });

  [dateInput, timeInput, durationInput].forEach((el) => {
    el.addEventListener('input', updateConflict);
    el.addEventListener('change', updateConflict);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    hideError();

    const cid = clientSel.value;
    if (!cid) return showError('Выберите клиента или добавьте нового.', clientSel);

    const newNameVal = newName.value.trim();
    if (cid === '__new__' && !newNameVal) return showError('Укажите имя нового клиента.', newName);
    if (cid === '__new__' && newNameVal.length < 2) return showError('Имя клиента слишком короткое.', newName);
    if (cid === '__new__' && !newPhone.value.trim()) return showError('Укажите телефон нового клиента — на него отправим напоминание.', newPhone);
    if (cid === '__new__' && !S.isValidPhone(newPhone.value)) return showError('Проверьте телефон: нужно 10–15 цифр.', newPhone);

    const d = dateInput.value;
    if (!d) return showError('Укажите дату записи.', dateInput);
    const t = (timeInput.value || '').slice(0, 5);
    if (!/^\d{2}:\d{2}$/.test(t)) return showError('Укажите время записи.', timeInput);

    const durRaw = durationInput.value.trim();
    const dur = Math.round(Number(durRaw));
    if (!durRaw || !Number.isFinite(dur) || dur < 5) return showError('Длительность должна быть не меньше 5 минут.', durationInput);

    const priceRaw = priceInput.value.trim();
    const priceNum = Number(priceRaw);
    if (priceRaw === '' || !Number.isFinite(priceNum) || priceNum < 0) return showError('Укажите стоимость — можно 0.', priceInput);
    const priceVal = Math.round(priceNum);

    // клиент
    let client;
    if (cid === '__new__') {
      const key = newNameVal.toLowerCase();
      const newPhoneNorm = S.normalizePhone(newPhone.value);
      client = db.clients.find((x) => x.name.trim().toLowerCase() === key);
      if (!client) {
        client = {
          id: S.uid('c'), name: newNameVal, phone: newPhoneNorm, notes: '',
          createdAt: new Date().toISOString(),
        };
        db.clients.push(client);
      } else if (!client.phone && newPhoneNorm) {
        client.phone = newPhoneNorm;
      }
    } else {
      client = db.clients.find((x) => x.id === cid);
      if (!client) return showError('Клиент не найден. Выберите другого или добавьте нового.', clientSel);
    }

    // телефон, введённый в блоке напоминания, сохраняем в карточку клиента
    if (remindBox && !remindBox.hidden) {
      const rp = remindPhone.value.trim();
      if (rp && S.isValidPhone(rp)) {
        const norm = S.normalizePhone(rp);
        if (client.phone !== norm) client.phone = norm;
      }
    }

    let finalItems = items.map((i) => ({ ...i }));
    if (!finalItems.length) {
      finalItems = [{ serviceId: null, name: 'Услуга', price: priceVal, duration: dur, color: '#8A7F9A' }];
    }

    const prevStatus = existing ? existing.status : null;
    const payload = {
      clientId: client.id,
      clientName: client.name,
      items: finalItems,
      date: d,
      start: t,
      duration: dur,
      price: priceVal,
      status,
      note: noteInput.value.trim(),
    };

    let createdAppt = null;
    if (existing) {
      const timeChanged = existing.date !== d || existing.start !== t;
      const clientChanged = existing.clientId !== client.id;
      const becamePlanned = prevStatus !== 'planned' && status === 'planned';
      Object.assign(existing, payload);
      if (timeChanged || clientChanged) {
        delete existing.remindedAt;
        delete existing.remindedVia;
        delete existing.confirmedAt;
        delete existing.confirmedVia;
      }
      // изменилось время/клиент или запись снова активна — напоминание мастеру должно сработать заново
      if (timeChanged || clientChanged || becamePlanned) S.forgetNotified(existing.id);
    } else {
      createdAppt = { id: S.uid('a'), createdAt: new Date().toISOString(), ...payload };
      db.appointments.push(createdAppt);
    }

    ctx.save();
    if (ctx.state.view === 'schedule') ctx.state.scheduleDate = d;
    closeSheet();
    ctx.render();

    if (createdAppt && createdAppt.status === 'planned') {
      // сразу предлагаем отправить клиенту подтверждение записи с датой и временем
      openConfirmSheet(createdAppt);
      return;
    }
    if (status === 'done' && prevStatus !== 'done') {
      toast(`Запись выполнена · ${S.money(priceVal)} в доходе`);
    } else if (!existing) {
      toast(status === 'canceled' ? 'Запись сохранена как отменённая' : `Клиент записан: ${S.fmtDateShort(d)}, ${t}`);
    } else {
      toast('Изменения сохранены');
    }
  });

  const delBtn = form.querySelector('[data-delete-appt]');
  if (delBtn) {
    delBtn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Удалить запись?',
        text: `Запись к ${existing.clientName} на ${S.fmtDateLong(existing.date)} в ${existing.start} будет удалена без возможности восстановления.`,
        confirmLabel: 'Удалить',
        danger: true,
      });
      if (!ok) return;
      ctx.db.appointments = ctx.db.appointments.filter((a) => a.id !== existing.id);
      S.forgetNotified(existing.id);
      ctx.save();
      closeSheet();
      ctx.render();
      toast('Запись удалена');
    });
  }

  updateConflict();
  if (window.innerWidth > 640) {
    setTimeout(() => {
      if (clientId === '__new__') newName.focus({ preventScroll: true });
      else clientSel.focus({ preventScroll: true });
    }, 80);
  }
}
