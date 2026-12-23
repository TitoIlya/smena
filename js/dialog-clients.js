// Смена — карточка клиента и форма клиента

import * as S from './store.js';
import { ctx } from './ctx.js';
import { icon } from './icons.js';
import { esc, openSheet, closeSheet, toast, confirmDialog } from './ui.js';
import { avatarHtml, clientStats, statusMeta } from './views.js';
import { openApptForm, smsHref, whatsAppHref, openLink, copyText } from './dialog-appt.js';

function histRow(a) {
  const d = S.fromISO(a.date);
  const st = statusMeta(a.status);
  const [, end] = S.apptRange(a);
  return `<button type="button" class="hist-row ${a.status === 'canceled' ? 'is-canceled' : ''}" data-action="open-appt-from-modal" data-id="${a.id}">
    <span class="hist-row__date"><b>${d.getDate()}</b><span>${S.MONTHS_SHORT[d.getMonth()]}</span></span>
    <span class="hist-row__main">
      <span class="hist-row__svc">${esc(S.serviceNames(a))}</span>
      <span class="hist-row__meta"><i class="status-dot status-dot--${st.dot}"></i>${a.start}–${S.fmtTime(end)} · ${st.label}</span>
    </span>
    <span class="hist-row__price">${S.money(a.price)}</span>
  </button>`;
}

export function openClientCareSheet(kind, id) {
  const db = ctx.db;
  const c = db.clients.find((x) => x.id === id);
  if (!c) return;
  const today = S.todayISO();
  const isBirthday = kind === 'birthday';
  let info;
  let text;
  let title;
  let summary;
  let boxTitle;
  if (isBirthday) {
    info = S.birthdayDetails(c, today);
    if (!info) return;
    text = S.buildBirthdayText(c, db.settings, info.date);
    title = 'День рождения';
    const whenNote = info.days === 0
      ? ' · сегодня'
      : info.days === 1
        ? ' · завтра'
        : ` · через ${S.pluralize(info.days, 'день', 'дня', 'дней')}`;
    summary = `День рождения · ${info.label}${whenNote}`;
    boxTitle = 'Поздравление клиенту';
  } else {
    info = S.winbackDetails(db, c, today);
    if (!info) return;
    text = S.buildWinbackText(c, info.lastVisit, info.days, db.settings);
    title = 'Давно не были';
    summary = `Последний визит ${info.dateLabel} · ${S.pluralize(info.days, 'день', 'дня', 'дней')} назад${info.services ? ` · ${info.services}` : ''}`;
    boxTitle = 'Приглашение вернуться';
  }
  const phoneInit = c.phone || '';

  const html = `
    <div class="sheet sheet--confirm sheet--care" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet__grab" aria-hidden="true"></div>
      <header class="sheet__head">
        <h2 class="sheet__title display" id="sheet-title">${esc(title)}</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Закрыть">${icon('x', 20)}</button>
      </header>
      <div class="form confirm-sheet">
        <p class="confirm-sheet__summary">
          <span class="confirm-sheet__who">${esc(c.name)}</span>
          <span class="confirm-sheet__when">${esc(summary)}</span>
        </p>
        <section class="remind-box" aria-label="${esc(boxTitle)}">
          <div class="remind-box__head">
            <span class="remind-box__title">${icon(isBirthday ? 'sparkles' : 'message', 16)} ${esc(boxTitle)}</span>
            <span class="remind-box__status" data-care-status></span>
          </div>
          <div class="field remind-box__field">
            <label class="field__label" for="care-phone">Телефон для SMS и WhatsApp</label>
            <input id="care-phone" class="input" type="tel" maxlength="30" inputmode="tel" autocomplete="off" placeholder="+7 916 214-58-30" value="${esc(phoneInit)}">
          </div>
          <div class="remind-box__preview">
            <span class="remind-box__label">Текст сообщения</span>
            <p class="remind-box__text" data-care-text>${esc(text)}</p>
            <span class="remind-box__meta" data-care-meta>${esc(S.smsCounterText(text))}</span>
          </div>
          <p class="remind-box__error" data-care-error hidden></p>
          <div class="remind-box__actions">
            <button type="button" class="btn btn-primary btn-sm" data-care-send="sms">${icon('message', 15)} Отправить SMS</button>
            <button type="button" class="btn btn-quiet btn-sm" data-care-send="whatsapp">WhatsApp</button>
            <button type="button" class="btn btn-quiet btn-sm" data-care-copy>${icon('copy', 15)} Копировать</button>
          </div>
        </section>
        <p class="field__hint confirm-sheet__hint">Приложение само сообщения не отправляет: откроется «Сообщения» или WhatsApp с готовым текстом — останется нажать «Отправить». После отправки клиент скроется из списка${isBirthday ? ' до следующего года' : ` на ${S.WINBACK_COOLDOWN_DAYS} дней`}.</p>
        <footer class="sheet__foot">
          <button type="button" class="btn btn-quiet" data-care-mark>${icon('check', 16)} Отметить отправленным</button>
          <button type="button" class="btn btn-quiet btn-grow" data-care-done>Готово</button>
        </footer>
      </div>
    </div>`;

  openSheet(html);
  const root = document.getElementById('modal-root');
  const phoneInput = root.querySelector('#care-phone');
  const statusEl = root.querySelector('[data-care-status]');
  const errorEl = root.querySelector('[data-care-error]');
  const markBtn = root.querySelector('[data-care-mark]');
  const sendBtn = root.querySelector('[data-care-send="sms"]');

  function markedInfo() {
    if (isBirthday) {
      if (c.birthdayGreetedFor !== info.date) return null;
      return { at: c.birthdayGreetedAt, via: c.birthdayGreetedVia };
    }
    if (!c.winbackContactedAt) return null;
    const t = new Date(c.winbackContactedAt).getTime();
    if (!Number.isFinite(t) || Date.now() - t >= S.WINBACK_COOLDOWN_DAYS * 86400000) return null;
    return { at: c.winbackContactedAt, via: c.winbackContactedVia };
  }

  function refreshCare() {
    const marked = markedInfo();
    if (marked) {
      const via = marked.via === 'whatsapp' ? 'WhatsApp' : marked.via === 'manual' ? 'вручную' : 'SMS';
      const when = marked.at ? ` ${S.fmtDateTime(marked.at)}` : '';
      statusEl.textContent = `Отправлено${when} · ${via}`;
      statusEl.classList.add('is-sent');
      markBtn.hidden = true;
    } else {
      statusEl.textContent = 'Ещё не отправляли';
      statusEl.classList.remove('is-sent');
      markBtn.hidden = false;
    }
  }

  function carePhoneValue() {
    const raw = phoneInput.value.trim();
    if (!raw) {
      errorEl.textContent = 'Укажите телефон клиента — без него сообщение не отправить.';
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
    if (c.phone !== norm) {
      c.phone = norm;
      ctx.save();
    }
    return norm;
  }

  function markSent(via) {
    const nowIso = new Date().toISOString();
    if (isBirthday) {
      c.birthdayGreetedFor = info.date;
      c.birthdayGreetedAt = nowIso;
      c.birthdayGreetedVia = via;
    } else {
      c.winbackContactedAt = nowIso;
      c.winbackContactedVia = via;
    }
    ctx.save();
    refreshCare();
    ctx.render();
  }

  phoneInput.addEventListener('input', () => {
    errorEl.hidden = true;
    errorEl.textContent = '';
  });

  root.querySelector('.sheet--care').addEventListener('click', async (e) => {
    if (e.target.closest('[data-care-done]')) {
      closeSheet();
      return;
    }
    if (e.target.closest('[data-care-mark]')) {
      markSent('manual');
      toast(isBirthday ? 'Отмечено: поздравление отправлено' : 'Отмечено: приглашение отправлено', { duration: 2400 });
      return;
    }
    const btn = e.target.closest('[data-care-send]');
    const copyBtn = e.target.closest('[data-care-copy]');
    if (!btn && !copyBtn) return;
    const body = isBirthday
      ? S.buildBirthdayText(c, db.settings, info.date)
      : S.buildWinbackText(c, info.lastVisit, info.days, db.settings);
    if (copyBtn) {
      const ok = await copyText(body);
      toast(ok ? 'Текст сообщения скопирован' : 'Не удалось скопировать — выделите текст вручную', { duration: ok ? 2200 : 4200 });
      return;
    }
    const phone = carePhoneValue();
    if (!phone) return;
    const channel = btn.dataset.careSend === 'whatsapp' ? 'whatsapp' : 'sms';
    if (channel === 'whatsapp') openLink(whatsAppHref(phone, body), true);
    else openLink(smsHref(phone, body), false);
    markSent(channel);
    toast(channel === 'whatsapp' ? 'WhatsApp открыт — отправьте сообщение' : 'SMS открыто — отправьте сообщение', { duration: 3200 });
  });

  refreshCare();
  if (window.innerWidth > 640 && sendBtn) {
    setTimeout(() => sendBtn.focus({ preventScroll: true }), 80);
  }
}

export function openClientCard(id) {
  const db = ctx.db;
  const c = db.clients.find((x) => x.id === id);
  if (!c) return;
  const st = clientStats(db, c);
  const phoneHref = c.phone ? c.phone.replace(/[^\d+]/g, '') : '';
  const bd = S.birthdayDetails(c, S.todayISO());
  const bdNote = bd
    ? bd.days === 0
      ? 'сегодня'
      : bd.days === 1
        ? 'завтра'
        : bd.days <= 30
          ? `через ${S.pluralize(bd.days, 'день', 'дня', 'дней')}`
          : ''
    : '';
  const bdayHtml = bd
    ? `<span class="profile__bday">${icon('sparkles', 14)} День рождения: ${esc(bd.label)}${bdNote ? ` · ${bdNote}` : ''}</span>`
    : '';

  const html = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      <div class="sheet__grab" aria-hidden="true"></div>
      <header class="sheet__head">
        <h2 class="sheet__title display" id="sheet-title">Клиент</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Закрыть">${icon('x', 20)}</button>
      </header>
      <div class="profile">
        <div class="profile__top">
          ${avatarHtml(c.name, c.id, 'avatar--lg')}
          <div style="min-width:0">
            <h3 class="profile__name display">${esc(c.name)}</h3>
            ${c.phone
              ? `<a class="profile__phone" href="tel:${esc(phoneHref)}">${icon('phone', 15)} ${esc(c.phone)}</a>`
              : `<span class="profile__phone profile__phone--none">Телефон не указан — добавьте его в «Изменить»</span>`}
            ${bdayHtml}
          </div>
        </div>

        <div class="profile__stats">
          <div class="mini-stat"><span class="mini-stat__val">${st.visits}</span><span class="mini-stat__lab">${S.plural(st.visits, 'визит', 'визита', 'визитов')}</span></div>
          <div class="mini-stat"><span class="mini-stat__val">${S.money(st.spent)}</span><span class="mini-stat__lab">потрачено</span></div>
          <div class="mini-stat"><span class="mini-stat__val">${S.money(st.avg)}</span><span class="mini-stat__lab">средний чек</span></div>
          <div class="mini-stat"><span class="mini-stat__val mini-stat__val--sm">${st.favorite ? esc(st.favorite) : '—'}</span><span class="mini-stat__lab">любимая услуга</span></div>
        </div>

        ${c.notes ? `<div class="note-box"><span class="note-box__label">Заметка</span><p>${esc(c.notes)}</p></div>` : ''}

        ${st.upcoming.length ? `<section class="profile__section">
          <h4 class="section-label">Ближайшие визиты</h4>
          <div class="stack">${st.upcoming.map(histRow).join('')}</div>
        </section>` : ''}

        <section class="profile__section">
          <h4 class="section-label">История визитов</h4>
          ${st.history.length
            ? `<div class="stack">${st.history.map(histRow).join('')}</div>`
            : `<p class="hint">Визитов пока не было — запишите клиента на приём, и история появится здесь.</p>`}
        </section>

        <footer class="sheet__foot sheet__foot--profile">
          <button type="button" class="btn btn-primary btn-grow" data-card-action="book-client">${icon('calendarPlus', 18)} Записать на приём</button>
          <button type="button" class="btn btn-quiet" data-card-action="edit-client" aria-label="Изменить данные клиента">${icon('edit', 18)} Изменить</button>
          <button type="button" class="btn btn-ghost-danger" data-card-action="delete-client" aria-label="Удалить клиента">${icon('trash', 18)}</button>
        </footer>
      </div>
    </div>`;

  openSheet(html);

  const sheet = document.querySelector('#modal-root .sheet');
  if (!sheet) return;
  sheet.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-card-action]');
    if (!btn) return;
    const act = btn.dataset.cardAction;
    if (act === 'book-client') {
      closeSheet();
      openApptForm({ clientId: id, date: S.todayISO() });
    } else if (act === 'edit-client') {
      closeSheet();
      openClientForm({ id });
    } else if (act === 'delete-client') {
      await deleteClientFlow(id);
    }
  });
  if (window.innerWidth > 640) setTimeout(() => sheet.focus({ preventScroll: true }), 60);
}

export async function deleteClientFlow(id) {
  const c = ctx.db.clients.find((x) => x.id === id);
  if (!c) return;
  const ok = await confirmDialog({
    title: 'Удалить клиента?',
    text: `«${c.name}» исчезнет из базы. История и ближайшие записи останутся в расписании.`,
    confirmLabel: 'Удалить',
    danger: true,
  });
  if (!ok) return;
  ctx.db.clients = ctx.db.clients.filter((x) => x.id !== id);
  for (const a of ctx.db.appointments) {
    if (a.clientId === id) a.clientId = null;
  }
  ctx.save();
  closeSheet();
  ctx.render();
  toast('Клиент удалён');
}

export function openClientForm(opts = {}) {
  const existing = opts.id ? ctx.db.clients.find((c) => c.id === opts.id) : null;

  const html = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet__grab" aria-hidden="true"></div>
      <header class="sheet__head">
        <h2 class="sheet__title display" id="sheet-title">${existing ? 'Данные клиента' : 'Новый клиент'}</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Закрыть">${icon('x', 20)}</button>
      </header>
      <form id="client-form" class="form" novalidate autocomplete="off">
        <div class="field">
          <label class="field__label" for="cf-name">Имя и фамилия</label>
          <input id="cf-name" name="name" class="input" type="text" maxlength="80" placeholder="Например, Анна Соколова" value="${esc(existing ? existing.name : opts.name || '')}">
        </div>
        <div class="field">
          <label class="field__label" for="cf-phone">Телефон</label>
          <input id="cf-phone" name="phone" class="input" type="tel" maxlength="30" autocomplete="off" placeholder="+7 916 214-58-30" value="${esc(existing ? existing.phone || '' : '')}">
          <p class="field__hint">На этот номер открываются SMS или WhatsApp: напоминания, подтверждение записи, поздравления и приглашение вернуться.</p>
        </div>
        <div class="field">
          <label class="field__label" for="cf-birthday">День рождения <span class="field__opt">— необязательно</span></label>
          <input id="cf-birthday" name="birthday" class="input" type="date" value="${esc(existing && S.isValidBirthday(existing.birthday) ? existing.birthday : '')}">
          <p class="field__hint">Чтобы «Смена» заранее напоминала поздравить клиента. Для поздравления важны только число и месяц — год можно указать любой.</p>
        </div>
        <div class="field">
          <label class="field__label" for="cf-notes">Заметка <span class="field__opt">— необязательно</span></label>
          <textarea id="cf-notes" name="notes" class="input" maxlength="600" placeholder="Чувствительность кожи, аллергии, любимые процедуры — всё, что важно помнить о клиенте">${esc(existing ? existing.notes || '' : '')}</textarea>
        </div>
        <p class="form__error" data-error hidden></p>
        <footer class="sheet__foot">
          <button type="button" class="btn btn-quiet" data-close-modal>Отмена</button>
          <button type="submit" class="btn btn-primary btn-grow">${existing ? 'Сохранить изменения' : 'Добавить клиента'}</button>
        </footer>
      </form>
    </div>`;

  openSheet(html);

  const form = document.getElementById('client-form');
  const nameInput = form.querySelector('#cf-name');
  const phoneInput = form.querySelector('#cf-phone');
  const birthdayInput = form.querySelector('#cf-birthday');
  const errorEl = form.querySelector('[data-error]');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const name = nameInput.value.trim().replace(/\s+/g, ' ');
    const phoneRaw = phoneInput.value.trim();
    const birthdayRaw = birthdayInput ? birthdayInput.value.trim() : '';
    const notes = form.querySelector('#cf-notes').value.trim();

    if (name.length < 2) {
      errorEl.textContent = 'Укажите имя клиента — хотя бы две буквы.';
      errorEl.hidden = false;
      nameInput.focus();
      return;
    }
    if (!phoneRaw) {
      errorEl.textContent = 'Укажите телефон клиента — на него уйдут SMS-напоминания.';
      errorEl.hidden = false;
      phoneInput.focus();
      return;
    }
    if (!S.isValidPhone(phoneRaw)) {
      errorEl.textContent = 'Проверьте номер телефона: нужно 10–15 цифр.';
      errorEl.hidden = false;
      phoneInput.focus();
      return;
    }
    const birthday = birthdayRaw && S.isValidBirthday(birthdayRaw) ? birthdayRaw : '';
    if (birthdayRaw && !birthday) {
      errorEl.textContent = 'Проверьте дату рождения: выберите день, месяц и год.';
      errorEl.hidden = false;
      birthdayInput.focus();
      return;
    }
    const phone = S.normalizePhone(phoneRaw);

    if (existing) {
      existing.name = name;
      existing.phone = phone;
      existing.birthday = birthday;
      existing.notes = notes;
      for (const a of ctx.db.appointments) {
        if (a.clientId === existing.id) a.clientName = name;
      }
    } else {
      ctx.db.clients.push({
        id: S.uid('c'), name, phone, birthday, notes, createdAt: new Date().toISOString(),
      });
    }

    ctx.save();
    closeSheet();
    ctx.render();
    toast(existing ? 'Данные клиента сохранены' : 'Клиент добавлен');
  });

  if (window.innerWidth > 640) {
    setTimeout(() => nameInput.focus({ preventScroll: true }), 80);
  }
}
