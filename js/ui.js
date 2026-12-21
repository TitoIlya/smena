// Смена — небольшие UI-помощники: экранирование, листы, тосты, подтверждения

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- модальный лист ----------

export function openSheet(html) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>${html}</div>`;
  document.body.classList.add('modal-open');
}

export function closeSheet() {
  const root = document.getElementById('modal-root');
  if (!root.innerHTML) return;
  root.innerHTML = '';
  if (!confirmOpen()) document.body.classList.remove('modal-open');
}

export function sheetOpen() {
  const root = document.getElementById('modal-root');
  return !!(root && root.innerHTML);
}

// ---------- тосты ----------

export function toast(message, { duration = 3400 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  root.appendChild(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(() => {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 240);
  }, duration);
}

// ---------- подтверждение ----------

let confirmResolve = null;

export function confirmOpen() {
  return !!confirmResolve;
}

export function dismissConfirm() {
  settleConfirm(false);
}

function settleConfirm(result) {
  if (!confirmResolve) return;
  const resolve = confirmResolve;
  confirmResolve = null;
  const root = document.getElementById('confirm-root');
  root.innerHTML = '';
  if (!sheetOpen()) document.body.classList.remove('modal-open');
  resolve(result);
}

export function confirmDialog({ title, text = '', confirmLabel = 'Подтвердить', cancelLabel = 'Отмена', danger = false }) {
  return new Promise((resolve) => {
    if (confirmResolve) settleConfirm(false);
    confirmResolve = resolve;

    const root = document.getElementById('confirm-root');
    root.innerHTML = `
      <div class="confirm-backdrop" data-confirm-backdrop>
        <div class="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text">
          <h2 class="confirm__title" id="confirm-title"></h2>
          <p class="confirm__text" id="confirm-text"></p>
          <div class="confirm__actions">
            <button type="button" class="btn btn-quiet" data-confirm="0"></button>
            <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm="1"></button>
          </div>
        </div>
      </div>`;
    document.body.classList.add('modal-open');

    root.querySelector('#confirm-title').textContent = title;
    const textEl = root.querySelector('#confirm-text');
    textEl.textContent = text;
    textEl.classList.toggle('is-hidden', !text);
    const cancelBtn = root.querySelector('[data-confirm="0"]');
    const okBtn = root.querySelector('[data-confirm="1"]');
    cancelBtn.textContent = cancelLabel;
    okBtn.textContent = confirmLabel;

    cancelBtn.addEventListener('click', () => settleConfirm(false));
    okBtn.addEventListener('click', () => settleConfirm(true));
    root.querySelector('[data-confirm-backdrop]').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) settleConfirm(false);
    });
    setTimeout(() => okBtn.focus({ preventScroll: true }), 30);
  });
}
