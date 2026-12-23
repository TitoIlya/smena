// Смена — отрисовка экранов (чистые функции: данные → HTML)

import * as S from './store.js';
import { icon } from './icons.js';
import { esc } from './ui.js';
import { pad2 } from './ctx.js';
import * as P from './push.js';

const HOUR_H = 86;

// ---------- общие помощники ----------

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const a = parts[0] ? Array.from(parts[0])[0] : '';
  const b = parts[1] ? Array.from(parts[1])[0] : '';
  return ((a + b) || '?').toUpperCase();
}

export function avatarColor(seed) {
  const str = String(seed || '');
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return S.AVATAR_COLORS[h % S.AVATAR_COLORS.length];
}

export function avatarHtml(name, seed, cls = '') {
  return `<span class="avatar ${cls}" style="background:${avatarColor(seed)}" aria-hidden="true">${esc(initials(name))}</span>`;
}

function cmpByDate(a, b) {
  return a.date.localeCompare(b.date) || S.minutes(a.start) - S.minutes(b.start);
}

export function nextVisitLabel(a) {
  const today = S.todayISO();
  if (a.date === today) return `Сегодня, ${a.start}`;
  if (a.date === S.addDays(today, 1)) return `Завтра, ${a.start}`;
  return `${S.fmtDateShort(a.date)}, ${a.start}`;
}

export function clientStats(db, client) {
  const today = S.todayISO();
  const appts = db.appointments.filter((a) => a.clientId === client.id);
  const done = appts.filter((a) => a.status === 'done');
  const spent = done.reduce((s, a) => s + (Number(a.price) || 0), 0);
  const upcoming = appts.filter((a) => a.status === 'planned' && a.date >= today).sort(cmpByDate);
  const history = appts
    .filter((a) => !(a.status === 'planned' && a.date >= today))
    .sort((a, b) => b.date.localeCompare(a.date) || S.minutes(b.start) - S.minutes(a.start));
  const counts = new Map();
  for (const a of done) for (const it of a.items || []) counts.set(it.name, (counts.get(it.name) || 0) + 1);
  let favorite = null;
  let max = 0;
  for (const [name, n] of counts) if (n > max) { max = n; favorite = name; }
  return {
    appts, done, visits: done.length, spent,
    avg: done.length ? spent / done.length : 0,
    upcoming, next: upcoming[0] || null, history, favorite,
  };
}

export function statusMeta(status) {
  if (status === 'done') return { label: 'Выполнена', dot: 'green' };
  if (status === 'canceled') return { label: 'Отменена', dot: 'gray' };
  return { label: 'Запланирована', dot: 'rose' };
}

// ============================================================
// РАСПИСАНИЕ
// ============================================================

function relativeStart(a) {
  const now = new Date();
  const dt = S.apptDateTime(a);
  const diffMin = Math.round((dt.getTime() - now.getTime()) / 60000);
  if (diffMin <= 0) return 'Прямо сейчас';
  if (diffMin < 60) return `Через ${diffMin} ${S.plural(diffMin, 'минуту', 'минуты', 'минут')}`;
  const today = S.iso(now);
  if (a.date === today) {
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return `Через ${h} ч${m ? ` ${m} мин` : ''}`;
  }
  if (a.date === S.addDays(today, 1)) return `Завтра в ${a.start}`;
  return `${S.fmtDateShort(a.date)} в ${a.start}`;
}

function layoutDay(dayAppts) {
  const items = dayAppts
    .map((a) => {
      const [s, e] = S.apptRange(a);
      return { ...a, _s: s, _e: e };
    })
    .sort((a, b) => a._s - b._s || b._e - a._e);

  const result = [];
  let cluster = [];
  let clusterEnd = -1;

  const flush = () => {
    if (!cluster.length) return;
    const laneEnds = [];
    const assigned = [];
    for (const it of cluster) {
      let lane = laneEnds.findIndex((end) => end <= it._s);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(it._e);
      } else {
        laneEnds[lane] = it._e;
      }
      assigned.push({ it, lane });
    }
    const lanes = laneEnds.length;
    for (const { it, lane } of assigned) result.push({ ...it, _lane: lane, _lanes: lanes });
    cluster = [];
    clusterEnd = -1;
  };

  for (const it of items) {
    if (cluster.length && it._s >= clusterEnd) flush();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it._e);
  }
  flush();
  return result;
}

function apptCardHtml(a, startH) {
  const dur = a._e - a._s;
  const compact = dur <= 30;
  const top = ((a._s - startH * 60) / 60) * HOUR_H + 2;
  const height = Math.max((dur / 60) * HOUR_H - 4, 28);
  const widthPct = 100 / a._lanes;
  const left = `calc(${(a._lane * widthPct).toFixed(3)}% + ${a._lane ? 2 : 0}px)`;
  const width = `calc(${widthPct.toFixed(3)}% - ${a._lanes > 1 ? 4 : 0}px)`;
  const color = (a.items && a.items[0] && a.items[0].color) || '#8A7F9A';
  const svc = S.serviceNames(a);
  const end = S.fmtTime(a._e);
  const st = statusMeta(a.status);
  const reminded = a.status === 'planned' && a.remindedAt;
  const via = a.remindedVia === 'whatsapp' ? 'WhatsApp' : 'SMS';
  const aria = `${a.start}–${end}, ${a.clientName}, ${svc}, ${S.money(a.price)}, ${st.label.toLowerCase()}${reminded ? ', напоминание отправлено' : ''}`;
  const style = `top:${top.toFixed(1)}px;height:${height.toFixed(1)}px;left:${left};width:${width};--c:${color}`;

  const checkBtn = `<button type="button" class="appt__check" data-action="complete-appt" data-id="${a.id}" title="Отметить выполненной" aria-label="Отметить выполненной: ${esc(a.clientName)}">${icon('check', 14, 2.2)}</button>`;
  const badge = `<span class="appt__badge" aria-hidden="true">${icon(a.status === 'done' ? 'check' : 'x', 12, 2.4)}</span>`;

  if (compact) {
    return `<div class="appt appt--${a.status} appt--compact" role="button" tabindex="0" data-action="open-appt" data-id="${a.id}" style="${style}" aria-label="${esc(aria)}">
      <span class="appt__bar"></span>
      <div class="appt__line"><span class="appt__time">${a.start}</span><span class="appt__client">${esc(a.clientName)}</span></div>
      ${a.status === 'planned' ? checkBtn : badge}
    </div>`;
  }

  return `<div class="appt appt--${a.status}" role="button" tabindex="0" data-action="open-appt" data-id="${a.id}" style="${style}" aria-label="${esc(aria)}">
    <span class="appt__bar"></span>
    <div class="appt__info">
      <div class="appt__time">${a.start}–${end}</div>
      <div class="appt__client">${esc(a.clientName)}</div>
      <div class="appt__foot"><span class="appt__svc">${esc(svc)}</span>${reminded ? `<span class="appt__reminded" title="Напоминание клиенту отправлено: ${via}">${a.remindedVia === 'whatsapp' ? 'WA' : 'SMS'}</span>` : ''}<span class="appt__price">${S.money(a.price)}</span></div>
    </div>
    ${a.status === 'planned' ? checkBtn : badge}
  </div>`;
}

export function viewSchedule(db, state) {
  const date = state.scheduleDate;
  const today = S.todayISO();
  const isToday = date === today;
  const dd = S.fromISO(date);
  const weekStart = S.startOfWeek(date);
  const weekDays = Array.from({ length: 7 }, (_, i) => S.addDays(weekStart, i));

  const dayAppts = S.apptsOn(db, date);
  const active = dayAppts.filter((a) => a.status !== 'canceled');
  const doneSum = active.filter((a) => a.status === 'done').reduce((s, a) => s + (Number(a.price) || 0), 0);
  const plannedSum = active.filter((a) => a.status === 'planned').reduce((s, a) => s + (Number(a.price) || 0), 0);
  const doneCount = active.filter((a) => a.status === 'done').length;
  const plannedCount = active.filter((a) => a.status === 'planned').length;

  // точки в полосе недели
  const dayInfo = new Map();
  for (const a of db.appointments) {
    if (a.status === 'canceled') continue;
    const cur = dayInfo.get(a.date) || { n: 0, planned: false };
    cur.n += 1;
    if (a.status === 'planned') cur.planned = true;
    dayInfo.set(a.date, cur);
  }

  const weekHtml = weekDays.map((iso) => {
    const d = S.fromISO(iso);
    const info = dayInfo.get(iso);
    const cls = ['daychip', iso === date ? 'is-active' : '', iso === today ? 'is-today' : ''].join(' ').trim();
    const dotCls = info ? (info.planned ? 'is-planned' : 'is-done') : '';
    const label = `${S.fmtWeekday(iso)}, ${S.fmtDateLong(iso)}${info ? `, ${S.pluralize(info.n, 'запись', 'записи', 'записей')}` : ''}`;
    return `<button type="button" class="${cls}" data-action="pick-date" data-date="${iso}" aria-pressed="${iso === date}" aria-label="${esc(label)}">
      <span class="daychip__wd">${S.WEEKDAYS_SHORT[d.getDay()]}</span>
      <span class="daychip__num display">${d.getDate()}</span>
      <span class="daychip__dot ${dotCls}"></span>
    </button>`;
  }).join('');

  // ближайшая запись
  const nowMs = Date.now();
  const soon = db.appointments
    .filter((a) => a.status === 'planned' && S.apptDateTime(a).getTime() >= nowMs)
    .sort(cmpByDate)[0];
  let soonHtml = '';
  if (soon) {
    const diffMin = (S.apptDateTime(soon).getTime() - nowMs) / 60000;
    if (diffMin <= 24 * 60) {
      soonHtml = `<button type="button" class="soon" data-action="open-appt" data-id="${soon.id}">
        <span class="soon__icon">${icon('bell', 19)}</span>
        <span class="soon__body">
          <span class="soon__eyebrow">${esc(relativeStart(soon))}</span>
          <span class="soon__title">${esc(soon.clientName)} · ${esc(S.serviceNames(soon))}</span>
        </span>
        <span class="soon__time display">${soon.start}</span>
      </button>`;
    }
  }

  // сетка дня
  const ws = Math.max(0, Math.min(22, Number(db.settings.workStart) || 9));
  const we = Math.max(ws + 1, Math.min(24, Number(db.settings.workEnd) || 21));
  let minM = ws * 60;
  let maxM = we * 60;
  for (const a of dayAppts) {
    const [s, e] = S.apptRange(a);
    if (s < minM) minM = Math.floor(s / 60) * 60;
    if (e > maxM) maxM = Math.ceil(e / 60) * 60;
  }
  const startH = Math.max(0, Math.floor(minM / 60));
  const endH = Math.max(startH + 1, Math.min(24, Math.ceil(maxM / 60)));
  const hours = [];
  for (let h = startH; h < endH; h++) hours.push(h);

  const laid = layoutDay(dayAppts);
  const cardsHtml = laid.map((a) => apptCardHtml(a, startH)).join('');

  const slotsHtml = hours.map((h) => `<button type="button" class="slot" tabindex="-1" aria-label="Свободное время, ${pad2(h)}:00" data-hour="${h}" style="top:${(h - startH) * HOUR_H}px;height:${HOUR_H}px"></button>`).join('');
  const hourLabels = hours.map((h) => `<div class="timeline__hour" style="height:${HOUR_H}px"><span>${pad2(h)}:00</span></div>`).join('');

  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let nowLine = '';
  if (isToday && nowMin >= startH * 60 && nowMin <= endH * 60) {
    const top = ((nowMin - startH * 60) / 60) * HOUR_H;
    nowLine = `<div class="nowline" id="now-line" style="top:${top.toFixed(1)}px"><span class="nowline__label">сейчас</span></div>`;
  }

  const kicker = `${isToday ? 'Сегодня · ' : ''}${S.fmtWeekday(date)}`;

  return `<div class="page">
    <header class="page-head">
      <div class="page-head__titles">
        <p class="kicker">${esc(kicker)}</p>
        <h1 class="page-title">${esc(S.fmtDateLong(date))}</h1>
      </div>
      <div class="page-head__actions">
        ${!isToday ? `<button type="button" class="btn btn-quiet" data-action="go-today">${icon('target', 18)} Сегодня</button>` : ''}
        <button type="button" class="btn btn-primary" data-action="new-appt">${icon('plus', 18, 2.1)} Новая запись</button>
      </div>
    </header>

    <div class="weekbar">
      <button type="button" class="icon-btn weekbar__nav" data-action="shift-week" data-dir="-1" aria-label="Предыдущая неделя">${icon('chevronLeft', 20)}</button>
      <div class="weekbar__days" role="group" aria-label="Дни недели">${weekHtml}</div>
      <button type="button" class="icon-btn weekbar__nav" data-action="shift-week" data-dir="1" aria-label="Следующая неделя">${icon('chevronRight', 20)}</button>
    </div>

    <div class="day-stats">
      <span class="statpill"><i class="status-dot status-dot--ink"></i><b>${active.length}</b> ${S.plural(active.length, 'запись', 'записи', 'записей')}</span>
      ${doneCount ? `<span class="statpill"><i class="status-dot status-dot--green"></i>Выполнено на <b>${S.money(doneSum)}</b></span>` : ''}
      ${plannedCount ? `<span class="statpill"><i class="status-dot status-dot--rose"></i>Ожидается <b>${S.money(plannedSum)}</b></span>` : ''}
    </div>

    ${soonHtml}

    <section class="timeline-card" aria-label="Расписание дня">
      <div class="timeline-card__top">
        <b>Сетка дня</b>
        <span>Нажмите на свободное время, чтобы записать клиента</span>
      </div>
      <div class="timeline" style="--hour-h:${HOUR_H}px">
        <div class="timeline__hours" aria-hidden="true">${hourLabels}</div>
        <div class="timeline__canvas" id="timeline-canvas" data-start-hour="${startH}" data-end-hour="${endH}" data-hour-h="${HOUR_H}" style="height:${(endH - startH) * HOUR_H}px">
          ${slotsHtml}
          ${nowLine}
          ${cardsHtml}
        </div>
      </div>
    </section>
  </div>`;
}

// ============================================================
// КЛИЕНТЫ
// ============================================================

function clientRowHtml(db, client) {
  const st = clientStats(db, client);
  const meta = [client.phone, st.visits ? S.pluralize(st.visits, 'визит', 'визита', 'визитов') : ''].filter(Boolean).join(' · ') || 'Телефон не указан';
  let next = st.visits ? 'нет записи' : 'новый клиент';
  let nextCls = 'client-row__next';
  if (st.next) {
    next = nextVisitLabel(st.next);
    nextCls += ' is-planned';
  }
  return `<button type="button" class="client-row" data-action="open-client" data-id="${client.id}">
    ${avatarHtml(client.name, client.id)}
    <span class="client-row__main">
      <span class="client-row__name">${esc(client.name)}</span>
      <span class="client-row__meta">${esc(meta)}</span>
    </span>
    <span class="client-row__side">
      <span class="client-row__sum">${st.spent > 0 ? S.money(st.spent) : ''}</span>
      <span class="${nextCls}">${esc(next)}</span>
    </span>
    <span class="client-row__chev" aria-hidden="true">${icon('chevronRight', 18)}</span>
  </button>`;
}

function birthdayRowHtml(item) {
  const c = item.client;
  const when = item.days === 0
    ? 'Сегодня'
    : item.days === 1
      ? 'Завтра'
      : `Через ${S.pluralize(item.days, 'день', 'дня', 'дней')}`;
  return `<button type="button" class="care-row care-row--bday" data-action="open-birthday" data-id="${esc(c.id)}">
    ${avatarHtml(c.name, c.id)}
    <span class="care-row__main">
      <span class="care-row__name">${esc(c.name)}</span>
      <span class="care-row__meta">${esc(item.label)}${c.phone ? ` · ${esc(c.phone)}` : ''}</span>
    </span>
    <span class="care-row__badge ${item.days === 0 ? 'is-today' : ''}">${esc(when)}</span>
    <span class="care-row__chev" aria-hidden="true">${icon('chevronRight', 18)}</span>
  </button>`;
}

function winbackRowHtml(item) {
  const c = item.client;
  const daysLabel = S.pluralize(item.days, 'день', 'дня', 'дней');
  return `<button type="button" class="care-row care-row--winback" data-action="open-winback" data-id="${esc(c.id)}">
    ${avatarHtml(c.name, c.id)}
    <span class="care-row__main">
      <span class="care-row__name">${esc(c.name)}</span>
      <span class="care-row__meta">Последний визит ${esc(item.dateLabel)}${item.services ? ` · ${esc(item.services)}` : ''}</span>
    </span>
    <span class="care-row__badge care-row__badge--muted">${esc(daysLabel)}</span>
    <span class="care-row__chev" aria-hidden="true">${icon('chevronRight', 18)}</span>
  </button>`;
}

export function careStackHtml(db) {
  const bdays = S.upcomingBirthdays(db);
  const winbacks = S.winbackClients(db);
  if (!bdays.length && !winbacks.length) return '';
  const bdayCard = bdays.length ? `<section class="care-card care-card--bday" aria-labelledby="care-bday-title">
      <div class="care-card__head">
        <span class="care-card__icon" aria-hidden="true">${icon('sparkles', 18)}</span>
        <div class="care-card__titles">
          <h2 class="care-card__title" id="care-bday-title">День рождения <span class="care-card__count">${bdays.length}</span></h2>
          <p class="care-card__sub">Скоро праздник — нажмите на клиента, чтобы отправить готовое поздравление.</p>
        </div>
      </div>
      <div class="care-card__list">${bdays.map(birthdayRowHtml).join('')}</div>
    </section>` : '';
  const threshold = S.winbackThreshold(db.settings);
  const winbackCard = winbacks.length ? `<section class="care-card care-card--winback" aria-labelledby="care-winback-title">
      <div class="care-card__head">
        <span class="care-card__icon" aria-hidden="true">${icon('message', 18)}</span>
        <div class="care-card__titles">
          <h2 class="care-card__title" id="care-winback-title">Давно не были <span class="care-card__count">${winbacks.length}</span></h2>
          <p class="care-card__sub">Визита не было дольше ${threshold} ${S.plural(threshold, 'дня', 'дней', 'дней')}, а новой записи нет — нажмите, чтобы напомнить о себе.</p>
        </div>
      </div>
      <div class="care-card__list">${winbacks.map(winbackRowHtml).join('')}</div>
    </section>` : '';
  return `<div class="care-stack">${bdayCard}${winbackCard}</div>`;
}

export function clientsListHtml(db, state) {
  const q = String(state.clientQuery || '').trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const enriched = db.clients
    .map((c) => ({ c, st: clientStats(db, c) }))
    .filter(({ c }) => {
      if (!q) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      const phone = c.phone || '';
      if (phone.toLowerCase().includes(q)) return true;
      if (qDigits && phone.replace(/\D/g, '').includes(qDigits)) return true;
      if (c.notes && c.notes.toLowerCase().includes(q)) return true;
      return false;
    });

  enriched.sort((a, b) => {
    const an = a.st.next;
    const bn = b.st.next;
    if (an && bn) return cmpByDate(an, bn);
    if (an) return -1;
    if (bn) return 1;
    return a.c.name.localeCompare(b.c.name, 'ru');
  });

  if (!enriched.length) {
    return `<div class="empty">
      <div class="empty__icon">${icon('search', 26)}</div>
      <h2 class="empty__title">Ничего не нашлось</h2>
      <p class="empty__text">Проверьте имя или цифры телефона — возможно, клиент записан иначе.</p>
    </div>`;
  }

  return `<div class="list-card">${enriched.map(({ c }) => clientRowHtml(db, c)).join('')}</div>`;
}

export function viewClients(db, state) {
  const total = db.clients.length;
  const kicker = total ? `${S.pluralize(total, 'клиент', 'клиента', 'клиентов')} в базе` : 'База клиентов';
  const head = `<header class="page-head">
    <div class="page-head__titles">
      <p class="kicker">${esc(kicker)}</p>
      <h1 class="page-title">Клиенты</h1>
    </div>
    <div class="page-head__actions">
      <button type="button" class="btn btn-primary" data-action="new-client">${icon('plus', 18, 2.1)} Новый клиент</button>
    </div>
  </header>`;

  if (!total) {
    return `<div class="page">${head}
      <div class="empty">
        <div class="empty__icon">${icon('users', 26)}</div>
        <h2 class="empty__title">Пока никого нет</h2>
        <p class="empty__text">Добавьте первого клиента — при записи он сразу появится в списке, а история визитов будет копиться автоматически.</p>
        <button type="button" class="btn btn-primary" data-action="new-client">${icon('plus', 18, 2.1)} Новый клиент</button>
      </div>
    </div>`;
  }

  return `<div class="page">${head}
    ${careStackHtml(db)}
    <div class="searchbox">
      ${icon('search', 18)}
      <input type="search" id="client-search" class="input" placeholder="Поиск по имени или телефону" value="${esc(state.clientQuery || '')}" aria-label="Поиск клиентов" autocomplete="off">
    </div>
    <div id="clients-list">${clientsListHtml(db, state)}</div>
  </div>`;
}

// ============================================================
// УСЛУГИ
// ============================================================

export function viewServices(db) {
  const n = db.services.length;
  const kicker = n ? `${S.pluralize(n, 'услуга', 'услуги', 'услуг')} в прайсе` : 'Прайс-лист';
  const head = `<header class="page-head">
    <div class="page-head__titles">
      <p class="kicker">${esc(kicker)}</p>
      <h1 class="page-title">Услуги</h1>
    </div>
    <div class="page-head__actions">
      <button type="button" class="btn btn-primary" data-action="new-service">${icon('plus', 18, 2.1)} Новая услуга</button>
    </div>
  </header>`;

  if (!n) {
    return `<div class="page">${head}
      <div class="empty">
        <div class="empty__icon">${icon('sparkles', 26)}</div>
        <h2 class="empty__title">Прайс пока пуст</h2>
        <p class="empty__text">Добавьте услуги, которые вы оказываете: название, цену и длительность. Их можно будет выбрать при записи клиента.</p>
        <button type="button" class="btn btn-primary" data-action="new-service">${icon('plus', 18, 2.1)} Новая услуга</button>
      </div>
    </div>`;
  }

  const groups = new Map();
  for (const s of db.services) {
    const key = s.category || 'Без категории';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }

  const html = [...groups.entries()].map(([cat, list]) => `<div class="service-group">
    <div class="service-group__head">${esc(cat)}</div>
    ${list.map((s) => `<button type="button" class="service-row" data-action="edit-service" data-id="${s.id}">
      <span class="service-row__dot" style="--c:${s.color || '#8A7F9A'}"></span>
      <span class="service-row__main">
        <span class="service-row__name">${esc(s.name)}</span>
        <span class="service-row__meta">${Number(s.duration) || 0} мин</span>
      </span>
      <span class="service-row__price">${S.money(s.price)}</span>
      <span class="service-row__chev" aria-hidden="true">${icon('chevronRight', 18)}</span>
    </button>`).join('')}
  </div>`).join('');

  return `<div class="page">${head}<div class="list-card">${html}</div></div>`;
}

// ============================================================
// ФИНАНСЫ
// ============================================================

export function viewFinance(db, state) {
  const period = state.finPeriod;
  const info = S.periodInfo(period, state.finAnchor);
  const agg = S.aggregate(db, info.from, info.to);
  const today = S.todayISO();
  const isCurrent = today >= info.from && today <= info.to;

  const buckets = info.buckets.map((b) => ({ ...b, income: 0, expense: 0 }));
  for (const a of agg.done) {
    const b = buckets.find((x) => a.date >= x.from && a.date <= x.to);
    if (b) b.income += Number(a.price) || 0;
  }
  for (const e of agg.expenses) {
    const b = buckets.find((x) => e.date >= x.from && e.date <= x.to);
    if (b) b.expense += Number(e.amount) || 0;
  }
  const maxVal = Math.max(1, ...buckets.map((b) => Math.max(b.income, b.expense)));
  const best = buckets.filter((b) => b.income > 0).sort((a, b) => b.income - a.income)[0] || null;

  const periodNames = { week: 'Неделя', month: 'Месяц', year: 'Год' };
  const periodSeg = `<div class="segmented segmented--period" role="group" aria-label="Период">
    ${['week', 'month', 'year'].map((p) => `<button type="button" class="segmented__btn ${p === period ? 'is-on' : ''}" data-action="fin-period" data-period="${p}" aria-pressed="${p === period}">${periodNames[p]}</button>`).join('')}
  </div>`;

  const finBar = `<div class="fin-bar">
    ${periodSeg}
    <div class="fin-nav">
      <button type="button" class="icon-btn" data-action="fin-shift" data-dir="-1" aria-label="Предыдущий период">${icon('chevronLeft', 20)}</button>
      <span class="fin-nav__label">${esc(info.label)}</span>
      <button type="button" class="icon-btn" data-action="fin-shift" data-dir="1" aria-label="Следующий период">${icon('chevronRight', 20)}</button>
      ${!isCurrent ? `<button type="button" class="btn btn-quiet btn-sm" data-action="fin-now">Текущий</button>` : ''}
    </div>
  </div>`;

  let heroSub;
  if (best) {
    const word = period === 'year' ? 'месяц' : 'день';
    heroSub = `Лучший ${word} — <b>${esc(best.long)}</b> · ${S.money(best.income)}`;
  } else {
    heroSub = 'Пока нет выполненных записей за этот период';
  }

  const profitCls = agg.profit > 0 ? 'is-positive' : agg.profit < 0 ? 'is-negative' : '';

  const finTop = `<div class="fin-top">
    <section class="income-card" aria-label="${esc(info.bigLabel)}">
      <div class="income-card__label"><i></i>${esc(info.bigLabel)}</div>
      <div class="income-card__value">${S.money(agg.income)}</div>
      <div class="income-card__sub">${heroSub}</div>
    </section>
    <div class="kpi-grid">
      <div class="kpi"><span class="kpi__label"><i class="status-dot" style="background:#E9A23B"></i>Расходы</span><span class="kpi__val">${S.money(agg.expense)}</span></div>
      <div class="kpi kpi--profit"><span class="kpi__label"><i class="status-dot status-dot--green"></i>Прибыль</span><span class="kpi__val ${profitCls}">${S.money(agg.profit)}</span></div>
      <div class="kpi"><span class="kpi__label"><i class="status-dot status-dot--ink"></i>Средний чек</span><span class="kpi__val">${S.money(agg.avg)}</span></div>
      <div class="kpi"><span class="kpi__label"><i class="status-dot status-dot--rose"></i>Визитов</span><span class="kpi__val">${agg.visits}</span></div>
    </div>
  </div>`;

  let chartBody;
  if (agg.income === 0 && agg.expense === 0) {
    chartBody = `<div class="empty empty--inline">
      <h2 class="empty__title">Пока пусто</h2>
      <p class="empty__text">Здесь появится график доходов и расходов, когда будут выполненные записи или расходы за этот период.</p>
    </div>`;
  } else {
    const bars = buckets.map((b) => {
      const hIn = b.income > 0 ? Math.max(2.5, (b.income / maxVal) * 100) : 0;
      const hOut = b.expense > 0 ? Math.max(2.5, (b.expense / maxVal) * 100) : 0;
      const title = `${b.title}: доход ${S.money(b.income)}, расход ${S.money(b.expense)}`;
      return `<div class="bucket ${b.isNow ? 'is-now' : ''}" title="${esc(title)}">
        <div class="bucket__bars">
          <span class="bar bar--in" style="height:${hIn.toFixed(2)}%"></span>
          <span class="bar bar--out" style="height:${hOut.toFixed(2)}%"></span>
        </div>
      </div>`;
    }).join('');
    const labels = buckets.map((b) => `<span class="chart__label">${b.showLabel === false ? '' : esc(b.label)}</span>`).join('');
    chartBody = `<div class="chart">
      <div class="chart__max" aria-hidden="true">${S.money(maxVal)}</div>
      <div class="chart__plot">
        <div class="chart__grid" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
        <div class="chart__bars" role="img" aria-label="График доходов и расходов: доход ${S.money(agg.income)}, расход ${S.money(agg.expense)}">${bars}</div>
      </div>
      <div class="chart__labels" aria-hidden="true">${labels}</div>
    </div>`;
  }

  const chartCard = `<section class="card chart-card">
    <div class="card__head">
      <h2 class="card__title">Доходы и расходы</h2>
      <div class="legend">
        <span class="legend__item"><i style="background:var(--emerald)"></i>Доход</span>
        <span class="legend__item"><i style="background:#E9A23B"></i>Расходы</span>
      </div>
    </div>
    ${chartBody}
  </section>`;

  // структура дохода по услугам
  const bySvc = S.incomeByService(agg.done);
  let breakdown;
  if (!bySvc.length) {
    breakdown = `<div class="empty empty--inline"><p class="empty__text">Доход появится, когда вы отметите записи выполненными.</p></div>`;
  } else {
    let rows = bySvc;
    if (rows.length > 6) {
      const rest = rows.slice(5);
      rows = rows.slice(0, 5).concat({ name: `Другие услуги (${rest.length})`, amount: rest.reduce((s, x) => s + x.amount, 0), color: '#B3A9C0' });
    }
    breakdown = `<div class="breakdown">${rows.map((s) => {
      const pct = agg.income > 0 ? (s.amount / agg.income) * 100 : 0;
      return `<div class="bd-row">
        <div class="bd-row__top">
          <span class="bd-row__name">${esc(s.name)}</span>
          <span class="bd-row__val">${S.money(s.amount)}<em>${Math.round(pct)}%</em></span>
        </div>
        <div class="bd-row__track"><span class="bd-row__fill" style="width:${Math.max(3, Math.min(100, pct)).toFixed(1)}%;background:${s.color}"></span></div>
      </div>`;
    }).join('')}</div>`;
  }

  // топ клиентов
  const top = S.topClients(agg.done, 5);
  const topHtml = top.length
    ? `<div class="top-list">${top.map((c) => {
        const pct = agg.income > 0 ? Math.round((c.amount / agg.income) * 100) : 0;
        return `<div class="top-row">
          ${avatarHtml(c.name, c.key, 'avatar--sm')}
          <div class="top-row__main">
            <span class="top-row__name">${esc(c.name)}</span>
            <span class="top-row__meta">${S.pluralize(c.visits, 'визит', 'визита', 'визитов')} · ${pct}% дохода</span>
          </div>
          <span class="top-row__sum">${S.money(c.amount)}</span>
        </div>`;
      }).join('')}</div>`
    : `<div class="empty empty--inline"><p class="empty__text">Здесь появятся клиенты, которые принесли больше всего дохода за период.</p></div>`;

  // расходы
  const expensesHtml = agg.expenses.length
    ? `<div class="expense-list">${agg.expenses.map((e) => {
        const cat = S.expenseCategory(e.category);
        return `<button type="button" class="expense-row" data-action="edit-expense" data-id="${e.id}">
          <span class="cat-dot" style="background:${cat.color}"></span>
          <span class="expense-row__main">
            <span class="expense-row__title">${esc(e.title)}</span>
            <span class="expense-row__meta">${esc(e.category || 'Другое')} · ${S.fmtDateShort(e.date)}</span>
          </span>
          <span class="expense-row__amount">${S.money(e.amount)}</span>
        </button>`;
      }).join('')}</div>`
    : `<div class="empty empty--inline">
        <h2 class="empty__title">Расходов нет</h2>
        <p class="empty__text">Добавьте закупку материалов, аренду или рекламу — они уменьшат прибыль за период.</p>
      </div>`;

  return `<div class="page">
    <header class="page-head">
      <div class="page-head__titles">
        <p class="kicker">Деньги мастера</p>
        <h1 class="page-title">Финансы</h1>
      </div>
      <div class="page-head__actions">
        <button type="button" class="btn btn-primary" data-action="new-expense">${icon('plus', 18, 2.1)} Расход</button>
      </div>
    </header>
    ${finBar}
    ${finTop}
    ${chartCard}
    <div class="fin-grid">
      <section class="card">
        <div class="card__head"><h2 class="card__title">Из чего складывается доход</h2></div>
        ${breakdown}
      </section>
      <section class="card">
        <div class="card__head"><h2 class="card__title">Кто приносит доход</h2></div>
        ${topHtml}
      </section>
    </div>
    <section class="card">
      <div class="card__head">
        <h2 class="card__title">Расходы за период</h2>
        <button type="button" class="btn btn-quiet btn-sm" data-action="new-expense">${icon('plus', 15, 2.1)} Добавить</button>
      </div>
      ${expensesHtml}
    </section>
  </div>`;
}

// ============================================================
// НАСТРОЙКИ
// ============================================================

function notificationStatus(perm) {
  if (perm === 'unsupported') {
    return S.isIOS()
      ? 'На iPhone системные уведомления работают только у приложения, установленного на экран «Домой» (iOS 16.4 и новее). В Safari останутся подсказки внутри «Смены».'
      : 'Браузер не поддерживает системные уведомления — останутся подсказки внутри приложения.';
  }
  if (perm === 'granted') {
    return S.isIOS()
      ? 'Разрешены. Пока «Смена» открыта, уведомление придёт сразу. Когда приложение закрыто, напоминание приходит через фоновый Push — подключите его в блоке ниже. На iPhone он работает только у приложения с экрана «Домой» (iOS 16.4+).'
      : 'Разрешены. Пока «Смена» открыта (даже свёрнута), уведомление придёт сразу. Когда приложение закрыто, подключите фоновый Push в блоке ниже — он отправит уведомление через GitHub Actions.';
  }
  if (perm === 'denied') return 'Запрещены в настройках браузера или iPhone. Подсказки внутри приложения продолжат работать.';
  return 'Ещё не запрошены. Разрешите, чтобы получать уведомления о том, что пора напомнить клиенту.';
}

export function reminderLabel(min) {
  return {
    15: 'За 15 минут',
    30: 'За 30 минут',
    60: 'За 1 час',
    120: 'За 2 часа',
    180: 'За 3 часа',
    1440: 'За день (накануне)',
  }[Number(min)] || 'За день (накануне)';
}

export function pushStatusView(push) {
  const reason = P.unavailableReason();
  if (reason) return { tone: 'off', text: reason };
  if (!push || !push.enabled || !push.token) {
    return { tone: 'off', text: 'Не подключено. Вставьте токен GitHub и нажмите «Подключить».' };
  }
  if (push.lastError) return { tone: 'err', text: `Ошибка: ${push.lastError}` };
  if (!push.lastOkAt) return { tone: 'wait', text: 'Подключаем… создаём push-подписку и сохраняем расписание (иногда это занимает до минуты).' };
  const queue = push.lastCount
    ? `напоминаний в очереди: ${push.lastCount}`
    : 'сейчас нечего отправлять';
  return { tone: 'ok', text: `Подключено · ${queue} · синхронизировано ${S.fmtDateTime(push.lastOkAt)}` };
}

export function pushStatusHtml(push) {
  const st = pushStatusView(push);
  return `<div class="push-status push-status--${st.tone}" id="push-status" role="status">${esc(st.text)}</div>`;
}

export function smsSampleText(settings) {
  return S.buildReminderText({
    clientName: 'Анна Соколова',
    date: S.addDays(S.todayISO(), 1),
    start: '10:00',
    items: [{ name: 'Шугаринг глубокое бикини' }],
  }, settings || {});
}

export function confirmSampleText(settings) {
  return S.buildConfirmText({
    clientName: 'Анна Соколова',
    date: S.addDays(S.todayISO(), 1),
    start: '10:00',
    items: [{ name: 'Шугаринг глубокое бикини' }],
  }, settings || {});
}

export function winbackSampleText(settings) {
  const last = {
    date: S.addDays(S.todayISO(), -72),
    start: '10:00',
    items: [{ name: 'Шугаринг глубокое бикини' }],
  };
  return S.buildWinbackText({ name: 'Анна Соколова' }, last, 72, settings || {});
}

export function birthdaySampleText(settings) {
  return S.buildBirthdayText({ name: 'Анна Соколова' }, settings || {}, S.addDays(S.todayISO(), 3));
}

export function viewSettings(db, state) {
  const s = db.settings;
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const smsSample = smsSampleText(s);
  const confirmSample = confirmSampleText(s);
  const winbackSample = winbackSampleText(s);
  const birthdaySample = birthdaySampleText(s);

  const hoursStart = Array.from({ length: 17 }, (_, i) => i + 6);
  const hoursEnd = Array.from({ length: 17 }, (_, i) => i + 7);

  const notifBtn = perm === 'unsupported' || perm === 'denied'
    ? ''
    : `<button type="button" class="btn btn-quiet btn-sm" data-action="ask-notify">${icon('bell', 16)} ${perm === 'granted' ? 'Проверить' : 'Разрешить'}</button>`;

  let installCard = '';
  if (state.installAvailable) {
    installCard = `<section class="card settings-card">
        <h2 class="card__title">Установить на устройство</h2>
        <p class="card__sub">Открывайте «Смену» в отдельном окне, как обычное приложение — без адресной строки браузера.</p>
        <button type="button" class="btn btn-primary" data-action="install">${icon('download2', 18)} Установить «Смену»</button>
      </section>`;
  } else if (S.isIOS() && !S.isStandalone()) {
    installCard = `<section class="card settings-card">
        <h2 class="card__title">Установить на iPhone</h2>
        <p class="card__sub">В Safari нажмите «Поделиться» ${icon('upload', 15)} и выберите «На экран „Домой“». «Смена» появится на экране «Домой» и откроется как отдельное приложение — без адресной строки браузера.</p>
      </section>`;
  }

  const push = P.loadPushSettings();
  const pushSupported = P.pushSupported();
  const permGranted = 'Notification' in window && Notification.permission === 'granted';
  const permDenied = 'Notification' in window && Notification.permission === 'denied';
  const pushConnected = pushSupported && permGranted && push.enabled && !!push.token && !push.lastError;
  const showPushToken = pushSupported && !pushConnected;
  const pushHasSaved = !!(push.enabled || push.token);
  let pushCard = '';
  if (P.PUSH_CONFIG.enabled) {
    const controls = [];
    if (showPushToken) {
      controls.push(`<div class="field push-token-field">
          <label class="field__label" for="push-token">Токен GitHub (fine-grained)</label>
          <div class="push-token-row">
            <input class="input push-token-input" id="push-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" value="${esc(push.token)}">
            <button type="button" class="btn btn-primary btn-sm" data-action="push-connect">${icon('bell', 15)} ${push.token ? 'Сохранить и обновить' : 'Подключить'}</button>
          </div>
        </div>`);
    }
    if (pushSupported && !permGranted && !permDenied) {
      controls.push(`<button type="button" class="btn btn-quiet btn-sm push-perm-btn" data-action="ask-notify">${icon('bell', 16)} Разрешить уведомления</button>`);
    }
    const buttons = [];
    if (pushConnected) buttons.push(`<button type="button" class="btn btn-quiet btn-sm" data-action="push-sync">${icon('refresh', 15)} Обновить сейчас</button>`);
    if (pushHasSaved) buttons.push(`<button type="button" class="btn btn-ghost-danger btn-sm" data-action="push-disable">${icon('x', 15)} Отключить</button>`);
    const pushHelp = pushSupported ? `
        ${buttons.length ? `<div class="push-actions">${buttons.join('')}</div>` : ''}
        <details class="push-help">
          <summary>Как получить токен GitHub (один раз, бесплатно)</summary>
          <ol>
            <li>Откройте <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a> и войдите в свой аккаунт.</li>
            <li>Token name — любое (например, «Смена»). Expiration — на ваш выбор: когда срок истечёт, создайте новый токен и вставьте сюда. Repository access → <b>Only select repositories</b> → <b>TitoIlya/smena</b>.</li>
            <li>Permissions → Repository permissions → <b>Contents</b> → <b>Read and write</b>. Другие права не нужны.</li>
            <li>Generate token, скопируйте его (начинается с <code>github_pat_</code>) и вставьте в поле выше, затем нажмите «Подключить».</li>
          </ol>
          <p class="field__hint">Токен хранится только на этом устройстве, в резервную копию не попадает и даёт доступ только к репозиторию <b>${esc(P.PUSH_CONFIG.owner)}/${esc(P.PUSH_CONFIG.repo)}</b> (ветка <code>${esc(P.PUSH_CONFIG.dataBranch)}</code>). На каждом устройстве, где нужны фоновые уведомления, подключите токен отдельно — можно тот же самый.</p>
        </details>
        <p class="field__hint">В ветку <code>${esc(P.PUSH_CONFIG.dataBranch)}</code> попадают только технический ключ устройства и времена напоминаний (id записи, срок) — без имён клиентов, телефонов, услуг и заметок. GitHub запускает проверку по своему расписанию: на практике — раз в 30–60 минут, а первый запуск после настройки может занять пару часов. Поэтому режим «За день (накануне)» работает надёжно, а «За 15 минут» может опоздать. Для публичного репозитория это бесплатно. GitHub может приостановить расписание после 60 дней без активности репозитория — тогда обновите токен или запустите проверку вручную на GitHub. Тестовое уведомление прямо сейчас показывает кнопка «Проверить» в блоке «Напоминания мастеру».</p>` : '';
    pushCard = `<section class="card settings-card" id="push-card">
        <h2 class="card__title">Уведомления при закрытом приложении</h2>
        <p class="card__sub">Web Push будит «Смену», даже когда она полностью закрыта: когда пора напомнить клиенту (в режиме «За день (накануне)» — в любой момент предыдущего дня), придёт системное уведомление. Нажатие на него откроет нужную запись с готовым текстом SMS.</p>
        ${pushStatusHtml(push)}
        ${controls.join('')}
        ${pushHelp}
      </section>`;
  }

  return `<div class="page">
    <header class="page-head">
      <div class="page-head__titles">
        <p class="kicker">Профиль и данные</p>
        <h1 class="page-title">Настройки</h1>
      </div>
    </header>

    <div class="settings-stack">
      <section class="card settings-card">
        <h2 class="card__title">Профиль мастера</h2>
        <p class="card__sub">Имя и специализация показываются в боковом меню, а имя мастера подставляется в напоминание клиенту.</p>
        <div class="grid-2">
          <div class="field">
            <label class="field__label" for="set-name">Имя и фамилия</label>
            <input class="input" id="set-name" type="text" maxlength="60" autocomplete="off" data-setting="masterName" value="${esc(s.masterName)}">
          </div>
          <div class="field">
            <label class="field__label" for="set-spec">Специализация</label>
            <input class="input" id="set-spec" type="text" maxlength="60" autocomplete="off" data-setting="specialty" value="${esc(s.specialty)}">
          </div>
        </div>
      </section>

      <section class="card settings-card">
        <h2 class="card__title">График работы</h2>
        <p class="card__sub">По этим часам строится сетка дня в расписании.</p>
        <div class="grid-2">
          <div class="field">
            <label class="field__label" for="set-start">Начало дня</label>
            <select class="input select" id="set-start" data-setting="workStart">
              ${hoursStart.map((h) => `<option value="${h}" ${h === s.workStart ? 'selected' : ''}>${pad2(h)}:00</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="field__label" for="set-end">Конец дня</label>
            <select class="input select" id="set-end" data-setting="workEnd">
              ${hoursEnd.map((h) => `<option value="${h}" ${h === s.workEnd ? 'selected' : ''}>${pad2(h)}:00</option>`).join('')}
            </select>
          </div>
        </div>
      </section>

      <section class="card settings-card">
        <h2 class="card__title">Напоминания мастеру</h2>
        <p class="card__sub">Когда «Смена» подскажет, что пора напомнить клиенту о записи и отправить ему SMS или сообщение в WhatsApp. Подсказка появится баннером в приложении, а также уведомлением — если разрешить их ниже.</p>
        <div class="settings-row">
          <label class="field__label" for="set-rem" style="margin:0">Напомнить о записи и SMS</label>
          <select class="input select input--auto" id="set-rem" data-setting="reminderMin">
            ${S.REMINDER_OPTIONS.map((m) => `<option value="${m}" ${m === Number(s.reminderMin) ? 'selected' : ''}>${reminderLabel(m)}</option>`).join('')}
          </select>
        </div>
        <div class="settings-row">
          <div>
            <div class="settings-row__title">Уведомления браузера</div>
            <div class="settings-row__meta">${esc(notificationStatus(perm))}</div>
          </div>
          ${notifBtn}
        </div>
        ${S.isIOS() ? `<p class="field__hint">На iPhone напоминание приходит, пока «Смена» открыта; а если подключить фоновый Push (в установленном приложении, iOS 16.4+), — и когда приложение закрыто. «За день (накануне)» напомнит в любой момент предыдущего дня и будет ждать, пока вы не отправите SMS.</p>` : `<p class="field__hint">«За день (накануне)» — подсказка появится в предыдущий день и не пропадёт, пока вы не отправите клиенту SMS или WhatsApp. Напоминание внутри приложения работает и без системных уведомлений; чтобы оно приходило при закрытом приложении, подключите фоновый Push выше.</p>`}
      </section>

      ${pushCard}

      <section class="card settings-card">
        <h2 class="card__title">Напоминание клиенту</h2>
        <p class="card__sub">Когда придёт время, нажмите на баннер или уведомление «Пора напомнить клиенту» — откроется запись с готовым напоминанием. Это отдельный текст, не подтверждение записи.</p>
        <div class="field">
          <label class="field__label" for="set-sms-template">Шаблон напоминания</label>
          <textarea class="input" id="set-sms-template" rows="3" maxlength="400" spellcheck="false" placeholder="${esc(S.DEFAULT_SMS_TEMPLATE)}">${esc(S.smsTemplate(s))}</textarea>
          <p class="field__hint">Подставляются: <code>{имя}</code>, <code>{клиент}</code>, <code>{дата}</code>, <code>{время}</code>, <code>{услуги}</code>, <code>{мастер}</code>.</p>
        </div>
        <div class="sms-preview">
          <div class="sms-preview__head"><span>Пример сообщения</span><span id="sms-counter">${esc(S.smsCounterText(smsSample))}</span></div>
          <p class="sms-preview__text" id="sms-preview">${esc(smsSample)}</p>
        </div>
        <div class="sms-foot">
          <p class="field__hint">Кириллица занимает до 70 символов в одном SMS — длинный текст уйдёт несколькими частями.</p>
          <button type="button" class="btn btn-quiet btn-sm" data-action="reset-sms-template">${icon('refresh', 15)} Сбросить шаблон</button>
        </div>
      </section>

      <section class="card settings-card">
        <h2 class="card__title">Подтверждение записи</h2>
        <p class="card__sub">Этот текст открывается сразу после сохранения новой записи: нажмите «Отправить SMS» — откроется приложение «Сообщения» с готовым номером и датой, останется нажать «Отправить».</p>
        <div class="field">
          <label class="field__label" for="set-confirm-template">Шаблон подтверждения</label>
          <textarea class="input" id="set-confirm-template" rows="3" maxlength="400" spellcheck="false" placeholder="${esc(S.DEFAULT_CONFIRM_TEMPLATE)}">${esc(S.confirmTemplate(s))}</textarea>
          <p class="field__hint">Подставляются: <code>{имя}</code>, <code>{клиент}</code>, <code>{дата}</code>, <code>{время}</code>, <code>{услуги}</code>, <code>{мастер}</code>.</p>
        </div>
        <div class="sms-preview">
          <div class="sms-preview__head"><span>Пример сообщения</span><span id="confirm-counter">${esc(S.smsCounterText(confirmSample))}</span></div>
          <p class="sms-preview__text" id="confirm-preview">${esc(confirmSample)}</p>
        </div>
        <div class="sms-foot">
          <p class="field__hint">Приложение само SMS не отправляет: сообщение уходит с вашего телефона по тарифу оператора.</p>
          <button type="button" class="btn btn-quiet btn-sm" data-action="reset-confirm-template">${icon('refresh', 15)} Сбросить шаблон</button>
        </div>
      </section>

      <section class="card settings-card">
        <h2 class="card__title">Давно не были</h2>
        <p class="card__sub">Клиенты с выполненным визитом старше выбранного срока и без новой записи появляются в разделе «Клиенты». Нажмите на клиента — откроется готовое сообщение для SMS или WhatsApp. После отправки клиент скрывается из списка на ${S.WINBACK_COOLDOWN_DAYS} дней.</p>
        <div class="settings-row">
          <label class="field__label" for="set-winback-days" style="margin:0">Нет визитов дольше</label>
          <select class="input select input--auto" id="set-winback-days" data-setting="winbackDays">
            ${S.WINBACK_OPTIONS.map((d) => `<option value="${d}" ${d === S.winbackThreshold(s) ? 'selected' : ''}>${d} ${S.plural(d, 'день', 'дня', 'дней')}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="set-winback-template">Шаблон сообщения</label>
          <textarea class="input" id="set-winback-template" rows="3" maxlength="400" spellcheck="false" placeholder="${esc(S.DEFAULT_WINBACK_TEMPLATE)}">${esc(S.winbackTemplate(s))}</textarea>
          <p class="field__hint">Подставляются: <code>{имя}</code>, <code>{клиент}</code>, <code>{дата}</code> — дата последнего визита, <code>{дней}</code> — сколько прошло (например, «72 дня»), <code>{услуги}</code> — услуги последнего визита, <code>{мастер}</code>.</p>
        </div>
        <div class="sms-preview">
          <div class="sms-preview__head"><span>Пример сообщения</span><span id="winback-counter">${esc(S.smsCounterText(winbackSample))}</span></div>
          <p class="sms-preview__text" id="winback-preview">${esc(winbackSample)}</p>
        </div>
        <div class="sms-foot">
          <p class="field__hint">Приложение само сообщения не отправляет: откроется «Сообщения» или WhatsApp с готовым текстом.</p>
          <button type="button" class="btn btn-quiet btn-sm" data-action="reset-winback-template">${icon('refresh', 15)} Сбросить шаблон</button>
        </div>
      </section>

      <section class="card settings-card">
        <h2 class="card__title">День рождения</h2>
        <p class="card__sub">Клиенты с днём рождения в выбранном окне появляются в разделе «Клиенты» — останется нажать и отправить поздравление. После отправки оно не показывается до следующего года. День рождения укажите в карточке клиента (кнопка «Изменить»); год можно любой.</p>
        <div class="settings-row">
          <label class="field__label" for="set-birthday-days" style="margin:0">Напоминать заранее</label>
          <select class="input select input--auto" id="set-birthday-days" data-setting="birthdayDays">
            ${S.BIRTHDAY_WINDOW_OPTIONS.map((d) => `<option value="${d}" ${d === S.birthdayWindowDays(s) ? 'selected' : ''}>${d === 0 ? 'В день рождения' : `За ${d} ${S.plural(d, 'день', 'дня', 'дней')}`}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="set-birthday-template">Шаблон поздравления</label>
          <textarea class="input" id="set-birthday-template" rows="3" maxlength="400" spellcheck="false" placeholder="${esc(S.DEFAULT_BIRTHDAY_TEMPLATE)}">${esc(S.birthdayTemplate(s))}</textarea>
          <p class="field__hint">Подставляются: <code>{имя}</code>, <code>{клиент}</code>, <code>{дата}</code> — дата дня рождения, <code>{мастер}</code>. Можно добавить свой подарок — например, скидку или комплимент на следующий визит.</p>
        </div>
        <div class="sms-preview">
          <div class="sms-preview__head"><span>Пример сообщения</span><span id="birthday-counter">${esc(S.smsCounterText(birthdaySample))}</span></div>
          <p class="sms-preview__text" id="birthday-preview">${esc(birthdaySample)}</p>
        </div>
        <div class="sms-foot">
          <p class="field__hint">Приложение само сообщения не отправляет: откроется «Сообщения» или WhatsApp с готовым текстом.</p>
          <button type="button" class="btn btn-quiet btn-sm" data-action="reset-birthday-template">${icon('refresh', 15)} Сбросить шаблон</button>
        </div>
      </section>

      ${installCard}

      <section class="card settings-card">
        <h2 class="card__title">Данные</h2>
        <p class="card__sub">Всё хранится только на этом устройстве. Резервная копия — файл JSON, его можно загрузить обратно.</p>
        <div class="settings-row">
          <div>
            <div class="settings-row__title">Резервная копия</div>
            <div class="settings-row__meta">Скачайте файл со всеми клиентами, записями, услугами и финансами.</div>
          </div>
          <button type="button" class="btn btn-quiet btn-sm" data-action="export">${icon('download', 16)} Скачать копию</button>
        </div>
        <div class="settings-row">
          <div>
            <div class="settings-row__title">Восстановление из копии</div>
            <div class="settings-row__meta">Загрузите ранее сохранённый файл — текущие данные заменятся.</div>
          </div>
          <button type="button" class="btn btn-quiet btn-sm" data-action="import-trigger">${icon('upload', 16)} Загрузить файл</button>
        </div>
        <div class="settings-row">
          <div>
            <div class="settings-row__title">Демо-данные</div>
            <div class="settings-row__meta">Заполнить приложение примером расписания, клиентов и расходов.</div>
          </div>
          <button type="button" class="btn btn-quiet btn-sm" data-action="load-demo">${icon('refresh', 16)} Загрузить демо</button>
        </div>
        <div class="settings-row">
          <div>
            <div class="settings-row__title">Очистить всё</div>
            <div class="settings-row__meta">Удалить клиентов, записи, услуги и расходы с этого устройства.</div>
          </div>
          <button type="button" class="btn btn-ghost-danger btn-sm" data-action="clear-all">${icon('trash', 16)} Очистить</button>
        </div>
        <input type="file" id="import-file" accept=".json,application/json" class="is-hidden">
      </section>

      <p class="about"><b>Смена</b> · версия 1.5. Данные хранятся только на этом устройстве, в локальном хранилище браузера. Регулярно делайте резервную копию, чтобы не потерять записи при очистке браузера.</p>
    </div>
  </div>`;
}
