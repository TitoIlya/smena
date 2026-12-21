// Смена — формы услуги и расхода

import * as S from './store.js';
import { ctx } from './ctx.js';
import { icon } from './icons.js';
import { esc, openSheet, closeSheet, toast, confirmDialog } from './ui.js';

// ---------- услуга ----------

export function openServiceForm(opts = {}) {
  const existing = opts.id ? ctx.db.services.find((s) => s.id === opts.id) : null;
  const usedColors = new Set(ctx.db.services.map((s) => s.color));
  const defaultColor = existing
    ? existing.color || S.SERVICE_COLORS[0]
    : S.SERVICE_COLORS.find((c) => !usedColors.has(c)) || S.SERVICE_COLORS[ctx.db.services.length % S.SERVICE_COLORS.length];
  let color = defaultColor;

  const categories = [...new Set([...S.DEFAULT_CATEGORIES, ...ctx.db.services.map((s) => s.category).filter(Boolean)])];

  const html = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet__grab" aria-hidden="true"></div>
      <header class="sheet__head">
        <h2 class="sheet__title display" id="sheet-title">${existing ? 'Услуга' : 'Новая услуга'}</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Закрыть">${icon('x', 20)}</button>
      </header>
      <form id="service-form" class="form" novalidate autocomplete="off">
        <div class="field">
          <label class="field__label" for="sf-name">Название</label>
          <input id="sf-name" name="name" class="input" type="text" maxlength="80" placeholder="Например, Шугаринг глубокое бикини" value="${esc(existing ? existing.name : '')}">
        </div>
        <div class="field">
          <label class="field__label" for="sf-cat">Категория</label>
          <input id="sf-cat" name="category" class="input" type="text" maxlength="40" list="sf-cats" placeholder="Например, Шугаринг" value="${esc(existing ? existing.category : '')}">
          <datalist id="sf-cats">${categories.map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
        </div>
        <div class="grid-2">
          <div class="field">
            <label class="field__label" for="sf-price">Цена, ₽</label>
            <input id="sf-price" name="price" class="input" type="number" min="0" step="50" inputmode="numeric" placeholder="2400" value="${existing ? Number(existing.price) || 0 : ''}">
          </div>
          <div class="field">
            <label class="field__label" for="sf-dur">Длительность, мин</label>
            <input id="sf-dur" name="duration" class="input" type="number" min="5" step="5" inputmode="numeric" placeholder="45" value="${existing ? Number(existing.duration) || 45 : 60}">
          </div>
        </div>
        <div class="field">
          <span class="field__label" id="sf-color-label">Цвет в расписании</span>
          <div class="swatch-row" role="group" aria-labelledby="sf-color-label">
            ${S.SERVICE_COLORS.map((c, i) => `<button type="button" class="swatch ${c === color ? 'is-on' : ''}" data-color="${c}" style="--c:${c}" aria-pressed="${c === color}" aria-label="Цвет ${i + 1}"></button>`).join('')}
          </div>
        </div>
        <p class="form__error" data-error hidden></p>
        <footer class="sheet__foot">
          ${existing ? `<button type="button" class="btn btn-ghost-danger" data-delete-service aria-label="Удалить услугу">${icon('trash', 18)} Удалить</button>` : ''}
          <button type="submit" class="btn btn-primary btn-grow">${existing ? 'Сохранить изменения' : 'Добавить услугу'}</button>
        </footer>
      </form>
    </div>`;

  openSheet(html);

  const form = document.getElementById('service-form');
  const errorEl = form.querySelector('[data-error]');
  const nameInput = form.querySelector('#sf-name');

  form.querySelectorAll('.swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      color = btn.dataset.color;
      form.querySelectorAll('.swatch').forEach((b) => {
        const on = b.dataset.color === color;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', String(on));
      });
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const showError = (msg, el) => {
      errorEl.textContent = msg;
      errorEl.hidden = false;
      if (el) el.focus();
    };

    const name = nameInput.value.trim();
    if (name.length < 2) return showError('Укажите название услуги.', nameInput);

    const category = form.querySelector('#sf-cat').value.trim() || 'Другое';

    const priceRaw = form.querySelector('#sf-price').value.trim();
    const price = Number(priceRaw);
    if (priceRaw === '' || !Number.isFinite(price) || price < 0) return showError('Укажите цену — например, 2400.', form.querySelector('#sf-price'));

    const durRaw = form.querySelector('#sf-dur').value.trim();
    const duration = Math.round(Number(durRaw));
    if (!durRaw || !Number.isFinite(duration) || duration < 5) return showError('Длительность — не меньше 5 минут.', form.querySelector('#sf-dur'));

    const payload = { name, category, price: Math.round(price), duration, color };
    if (existing) Object.assign(existing, payload);
    else ctx.db.services.push({ id: S.uid('s'), ...payload });

    ctx.save();
    closeSheet();
    ctx.render();
    toast(existing ? 'Услуга сохранена' : 'Услуга добавлена');
  });

  const delBtn = form.querySelector('[data-delete-service]');
  if (delBtn) {
    delBtn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Удалить услугу?',
        text: `«${existing.name}» исчезнет из прайса. Уже созданные записи сохранят название и стоимость.`,
        confirmLabel: 'Удалить',
        danger: true,
      });
      if (!ok) return;
      ctx.db.services = ctx.db.services.filter((s) => s.id !== existing.id);
      ctx.save();
      closeSheet();
      ctx.render();
      toast('Услуга удалена');
    });
  }

  if (window.innerWidth > 640) setTimeout(() => nameInput.focus({ preventScroll: true }), 80);
}

// ---------- расход ----------

export function openExpenseForm(opts = {}) {
  const existing = opts.id ? ctx.db.expenses.find((e) => e.id === opts.id) : null;
  const categories = S.EXPENSE_CATEGORIES;
  const category = existing ? existing.category || 'Другое' : 'Материалы';
  const date = existing ? existing.date : (opts.date || S.todayISO());

  const html = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet__grab" aria-hidden="true"></div>
      <header class="sheet__head">
        <h2 class="sheet__title display" id="sheet-title">${existing ? 'Расход' : 'Новый расход'}</h2>
        <button type="button" class="icon-btn" data-close-modal aria-label="Закрыть">${icon('x', 20)}</button>
      </header>
      <form id="expense-form" class="form" novalidate autocomplete="off">
        <div class="field">
          <label class="field__label" for="ef-title">На что потратили</label>
          <input id="ef-title" name="title" class="input" type="text" maxlength="80" placeholder="Например, Сахарная паста и расходники" value="${esc(existing ? existing.title : '')}">
        </div>
        <div class="grid-2">
          <div class="field">
            <label class="field__label" for="ef-amount">Сумма, ₽</label>
            <input id="ef-amount" name="amount" class="input" type="number" min="1" step="10" inputmode="numeric" placeholder="2500" value="${existing ? Number(existing.amount) || '' : ''}">
          </div>
          <div class="field">
            <label class="field__label" for="ef-date">Дата</label>
            <input id="ef-date" name="date" type="date" class="input" value="${date}">
          </div>
        </div>
        <div class="field">
          <label class="field__label" for="ef-cat">Категория</label>
          <select id="ef-cat" name="category" class="input select">
            ${categories.map((c) => `<option value="${esc(c.name)}" ${c.name === category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="ef-note">Заметка <span class="field__opt">— необязательно</span></label>
          <input id="ef-note" name="note" class="input" type="text" maxlength="200" placeholder="Где куплено, для каких услуг" value="${esc(existing ? existing.note || '' : '')}">
        </div>
        <p class="form__error" data-error hidden></p>
        <footer class="sheet__foot">
          ${existing ? `<button type="button" class="btn btn-ghost-danger" data-delete-expense aria-label="Удалить расход">${icon('trash', 18)} Удалить</button>` : ''}
          <button type="submit" class="btn btn-primary btn-grow">${existing ? 'Сохранить изменения' : 'Добавить расход'}</button>
        </footer>
      </form>
    </div>`;

  openSheet(html);

  const form = document.getElementById('expense-form');
  const errorEl = form.querySelector('[data-error]');
  const titleInput = form.querySelector('#ef-title');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const showError = (msg, el) => {
      errorEl.textContent = msg;
      errorEl.hidden = false;
      if (el) el.focus();
    };

    const title = titleInput.value.trim();
    if (title.length < 2) return showError('Напишите, на что потратили.', titleInput);

    const amountRaw = form.querySelector('#ef-amount').value.trim();
    const amount = Math.round(Number(amountRaw));
    if (!amountRaw || !Number.isFinite(amount) || amount <= 0) return showError('Укажите сумму расхода — больше нуля.', form.querySelector('#ef-amount'));

    const d = form.querySelector('#ef-date').value;
    if (!d) return showError('Укажите дату расхода.', form.querySelector('#ef-date'));

    const payload = {
      title,
      amount,
      date: d,
      category: form.querySelector('#ef-cat').value,
      note: form.querySelector('#ef-note').value.trim(),
    };

    if (existing) Object.assign(existing, payload);
    else ctx.db.expenses.push({ id: S.uid('e'), createdAt: new Date().toISOString(), ...payload });

    ctx.save();
    closeSheet();
    ctx.render();
    toast(existing ? 'Расход сохранён' : 'Расход добавлен');
  });

  const delBtn = form.querySelector('[data-delete-expense]');
  if (delBtn) {
    delBtn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Удалить расход?',
        text: `«${existing.title}» на ${S.money(existing.amount)} будет удалён из финансов.`,
        confirmLabel: 'Удалить',
        danger: true,
      });
      if (!ok) return;
      ctx.db.expenses = ctx.db.expenses.filter((e) => e.id !== existing.id);
      ctx.save();
      closeSheet();
      ctx.render();
      toast('Расход удалён');
    });
  }

  if (window.innerWidth > 640) setTimeout(() => titleInput.focus({ preventScroll: true }), 80);
}
