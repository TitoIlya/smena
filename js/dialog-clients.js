// Смена — карточка клиента и форма клиента

import * as S from './store.js';
import { ctx } from './ctx.js';
import { icon } from './icons.js';
import { esc, openSheet, closeSheet, toast, confirmDialog } from './ui.js';
import { avatarHtml, clientStats, statusMeta } from './views.js';
import { openApptForm } from './dialog-appt.js';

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

export function openClientCard(id) {
  const db = ctx.db;
  const c = db.clients.find((x) => x.id === id);
  if (!c) return;
  const st = clientStats(db, c);
  const phoneHref = c.phone ? c.phone.replace(/[^\d+]/g, '') : '';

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
          <p class="field__hint">На этот номер открывается SMS или WhatsApp с напоминанием о записи.</p>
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
  const errorEl = form.querySelector('[data-error]');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const name = nameInput.value.trim().replace(/\s+/g, ' ');
    const phoneRaw = phoneInput.value.trim();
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
    const phone = S.normalizePhone(phoneRaw);

    if (existing) {
      existing.name = name;
      existing.phone = phone;
      existing.notes = notes;
      for (const a of ctx.db.appointments) {
        if (a.clientId === existing.id) a.clientName = name;
      }
    } else {
      ctx.db.clients.push({
        id: S.uid('c'), name, phone, notes, createdAt: new Date().toISOString(),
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
