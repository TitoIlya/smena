// Смена — хранилище данных, расчёты и демо-набор

export const STORAGE_KEY = 'smena.db.v1';
export const NOTIFIED_KEY = 'smena.notified.v1';

const pad = (n) => String(n).padStart(2, '0');

export const SERVICE_COLORS = ['#C2255C', '#7B4FD1', '#0E8C72', '#D98A1F', '#3B6FD9', '#9A3F86', '#C05621', '#2C7A7B'];

export const AVATAR_COLORS = ['#F6D8E3', '#E3DAF8', '#D2EDE6', '#FAE8C8', '#D8E4F9', '#F3DCD2', '#EADCF2', '#D9EDF1'];

export const EXPENSE_CATEGORIES = [
  { name: 'Материалы', color: '#C2255C' },
  { name: 'Аренда', color: '#7B4FD1' },
  { name: 'Реклама', color: '#D98A1F' },
  { name: 'Зарплата и налоги', color: '#0E8C72' },
  { name: 'Оборудование', color: '#3B6FD9' },
  { name: 'Сервисы', color: '#9A3F86' },
  { name: 'Другое', color: '#7C7389' },
];

export const DEFAULT_CATEGORIES = ['Шугаринг', 'Восковая депиляция', 'Уход за кожей', 'Комплексы', 'Другое'];

export const DEFAULT_SMS_TEMPLATE = 'Здравствуйте, {имя}! Напоминаю: {дата} в {время} — {услуги}. Мастер: {мастер}. Если планы изменились, напишите.';

export const DEFAULT_CONFIRM_TEMPLATE = 'Здравствуйте, {имя}! Вы записаны: {дата} в {время} — {услуги}. Мастер: {мастер}. Если планы изменились, напишите.';

export const DEFAULT_WINBACK_TEMPLATE = 'Здравствуйте, {имя}! Давно вас не было: последний визит — {дата}, прошло уже {дней}. Запишитесь на удобное время, жду вас. Мастер: {мастер}.';

export const DEFAULT_BIRTHDAY_TEMPLATE = 'Здравствуйте, {имя}! Поздравляю с днём рождения! Желаю крепкого здоровья, хорошего настроения и сияющей кожи. Жду вас в гости. Мастер: {мастер}.';

export const WINBACK_OPTIONS = [30, 45, 60, 90, 120];
export const WINBACK_DEFAULT_DAYS = 60;
export const WINBACK_COOLDOWN_DAYS = 30;
export const BIRTHDAY_WINDOW_OPTIONS = [0, 1, 3, 7, 14, 30];
export const BIRTHDAY_WINDOW_DEFAULT = 7;

export const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
export const WEEKDAYS_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
export const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export const REMINDER_OPTIONS = [15, 30, 60, 120, 180, 1440];
export const REMINDER_DEFAULT_MIN = 1440;

export const DEFAULT_SETTINGS = {
  masterName: 'Алина Соколова',
  specialty: 'мастер шугаринга и депиляции',
  workStart: 9,
  workEnd: 21,
  reminderMin: REMINDER_DEFAULT_MIN,
  smsTemplate: DEFAULT_SMS_TEMPLATE,
  confirmTemplate: DEFAULT_CONFIRM_TEMPLATE,
  winbackDays: WINBACK_DEFAULT_DAYS,
  winbackTemplate: DEFAULT_WINBACK_TEMPLATE,
  birthdayDays: BIRTHDAY_WINDOW_DEFAULT,
  birthdayTemplate: DEFAULT_BIRTHDAY_TEMPLATE,
};

// ---------- id и даты ----------

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function iso(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISO(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function todayISO() {
  return iso(new Date());
}

export function addDays(s, n) {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}

/** Понедельник недели, в которую входит дата */
export function startOfWeek(s) {
  const d = fromISO(s);
  const shift = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - shift);
  return iso(d);
}

export function fmtDateLong(s) {
  const d = fromISO(s);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}

export function fmtDateShort(s) {
  const d = fromISO(s);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function fmtWeekday(s) {
  return WEEKDAYS_LONG[fromISO(s).getDay()];
}

export function minutes(t) {
  const [h, m] = String(t || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function fmtTime(totalMin) {
  const m = Math.max(0, Math.round(totalMin));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

// ---------- формат чисел и слов ----------

const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

export function money(n) {
  return `${nf.format(Math.round(Number(n) || 0))} \u20BD`;
}

export function plural(n, one, few, many) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

export function pluralize(n, one, few, many) {
  return `${n} ${plural(n, one, few, many)}`;
}

// ---------- телефон ----------

/** iPhone / iPad (включая iPadOS, который представляется как Mac) */
export function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1;
}

/** Приложение открыто как установленное (с экрана «Домой» или отдельным окном) */
export function isStandalone() {
  if (typeof window === 'undefined') return false;
  try {
    if (window.navigator.standalone === true) return true;
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) return true;
  } catch (e) { /* ignore */ }
  return false;
}

export function isValidPhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  return d.length >= 10 && d.length <= 15;
}

/** Цифры номера для ссылок: российские номера приводятся к виду 7XXXXXXXXXX */
export function phoneDigits(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '8') d = `7${d.slice(1)}`;
  else if (d.length === 10 && d[0] !== '7') d = `7${d}`;
  return d;
}

/** +7XXXXXXXXXX для ссылки sms: */
export function phoneLink(raw) {
  const d = phoneDigits(raw);
  return d ? `+${d}` : '';
}

export function normalizePhone(raw) {
  const t = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  const d = phoneDigits(t);
  if (d.length === 11 && d[0] === '7' && String(t).replace(/\D/g, '').length >= 10) {
    return `+7 ${d.slice(1, 4)} ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9, 11)}`;
  }
  return t;
}

// ---------- записи ----------

export function apptRange(a) {
  const s = minutes(a.start);
  return [s, s + (Number(a.duration) || 0)];
}

export function apptDateTime(a) {
  const d = fromISO(a.date);
  const [h, m] = String(a.start).split(':').map(Number);
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

/**
 * Момент, с которого пора напоминать мастеру о записи.
 * Для 1440 минут («за день») — с 00:00 кануна записи, чтобы подсказка ждала в приложении весь предыдущий день.
 */
export function reminderStartMs(a, reminderMin) {
  const lead = REMINDER_OPTIONS.includes(Number(reminderMin)) ? Number(reminderMin) : REMINDER_DEFAULT_MIN;
  const t = apptDateTime(a).getTime();
  if (lead === 1440) {
    const d = fromISO(a.date);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime();
  }
  return t - lead * 60000;
}

/** Нужно ли напоминать мастеру о planned-записи в момент now (запись ещё не началась) */
export function reminderDue(a, settings, now = Date.now()) {
  if (!a || a.status !== 'planned') return false;
  const t = apptDateTime(a).getTime();
  if (!Number.isFinite(t) || t < now) return false;
  return now >= reminderStartMs(a, settings && settings.reminderMin);
}

export function apptsOn(db, date) {
  return db.appointments
    .filter((a) => a.date === date)
    .sort((x, y) => minutes(x.start) - minutes(y.start) || (x.duration || 0) - (y.duration || 0));
}

export function overlaps(a, b) {
  if (a.date !== b.date) return false;
  const [as, ae] = apptRange(a);
  const [bs, be] = apptRange(b);
  return as < be && bs < ae;
}

export function findConflicts(db, appt, excludeId) {
  if (appt.status === 'canceled') return [];
  return db.appointments.filter(
    (x) => x.id !== excludeId && x.status !== 'canceled' && overlaps(x, appt)
  );
}

export function serviceNames(a) {
  return (a.items || []).map((i) => i.name).join(', ');
}

// ---------- напоминания клиенту (SMS / WhatsApp) ----------

export function smsTemplate(settings) {
  return String((settings && settings.smsTemplate) || '').trim() || DEFAULT_SMS_TEMPLATE;
}

export function confirmTemplate(settings) {
  return String((settings && settings.confirmTemplate) || '').trim() || DEFAULT_CONFIRM_TEMPLATE;
}

export function winbackTemplate(settings) {
  return String((settings && settings.winbackTemplate) || '').trim() || DEFAULT_WINBACK_TEMPLATE;
}

export function birthdayTemplate(settings) {
  return String((settings && settings.birthdayTemplate) || '').trim() || DEFAULT_BIRTHDAY_TEMPLATE;
}

export function reminderVars(a, settings) {
  const fullName = String(a.clientName || '').trim() || 'клиент';
  return {
    'имя': fullName.split(/\s+/)[0],
    'клиент': fullName,
    'дата': a.date ? fmtDateLong(a.date) : '',
    'день': a.date ? fmtWeekday(a.date) : '',
    'время': a.start || '',
    'услуги': serviceNames(a) || 'услуга',
    'мастер': String((settings && settings.masterName) || '').trim() || 'мастер',
  };
}

export function fillSmsTemplate(tpl, vars) {
  return String(tpl || DEFAULT_SMS_TEMPLATE).replace(/\{([^{}]+)\}/g, (m, key) => {
    const k = String(key).trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(vars, k) ? vars[k] : m;
  });
}

function cleanSmsText(text) {
  return text.replace(/[ \t]+/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
}

export function buildReminderText(appt, settings) {
  return cleanSmsText(fillSmsTemplate(smsTemplate(settings), reminderVars(appt, settings)));
}

export function buildConfirmText(appt, settings) {
  return cleanSmsText(fillSmsTemplate(confirmTemplate(settings), reminderVars(appt, settings)));
}

// ---------- забота о клиентах: «давно не были» и «день рождения» ----------

function masterNameOf(settings) {
  return String((settings && settings.masterName) || '').trim() || 'мастер';
}

function firstNameOf(fullName) {
  return (String(fullName || '').trim() || 'клиент').split(/\s+/)[0];
}

export function isValidBirthday(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return false;
  const d = fromISO(s);
  return d.getFullYear() === Number(m[1]) && d.getMonth() + 1 === Number(m[2]) && d.getDate() === Number(m[3]);
}

/** Месяц и число дня рождения из строки YYYY-MM-DD (год не важен) */
export function parseBirthday(s) {
  if (!isValidBirthday(s)) return null;
  const [, , m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return { month: Number(m), day: Number(d) };
}

/** Сколько дней до ближайшего дня рождения: 0 — сегодня, 1 — завтра … */
export function daysUntilBirthday(birthday, today = todayISO()) {
  const md = parseBirthday(birthday);
  if (!md) return null;
  const t = fromISO(today);
  const todayMid = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  let b = new Date(t.getFullYear(), md.month - 1, md.day);
  if (b < todayMid) b = new Date(t.getFullYear() + 1, md.month - 1, md.day);
  return Math.round((b.getTime() - todayMid.getTime()) / 86400000);
}

/** Ближайший день рождения клиента: { days, date (YYYY-MM-DD), label («25 декабря») } */
export function birthdayDetails(client, today = todayISO()) {
  if (!client) return null;
  const days = daysUntilBirthday(client.birthday, today);
  if (days === null) return null;
  const date = addDays(today, days);
  return { days, date, label: fmtDateLong(date) };
}

export function birthdayWindowDays(settings) {
  const v = Number(settings && settings.birthdayDays);
  return BIRTHDAY_WINDOW_OPTIONS.includes(v) ? v : BIRTHDAY_WINDOW_DEFAULT;
}

/** Клиенты с днём рождения в ближайшие birthdayDays дней (уже поздравленных в этом году пропускаем) */
export function upcomingBirthdays(db, today = todayISO()) {
  const windowDays = birthdayWindowDays(db.settings);
  const list = [];
  for (const client of db.clients || []) {
    const info = birthdayDetails(client, today);
    if (!info || info.days > windowDays) continue;
    if (client.birthdayGreetedFor === info.date) continue;
    list.push({ client, ...info });
  }
  return list.sort((a, b) => a.days - b.days || a.client.name.localeCompare(b.client.name, 'ru'));
}

export function winbackThreshold(settings) {
  const v = Number(settings && settings.winbackDays);
  return WINBACK_OPTIONS.includes(v) ? v : WINBACK_DEFAULT_DAYS;
}

/** Последний выполненный визит клиента и сколько дней прошло */
export function winbackDetails(db, client, today = todayISO()) {
  if (!client) return null;
  const done = (db.appointments || [])
    .filter((a) => a.clientId === client.id && a.status === 'done' && a.date <= today)
    .sort((x, y) => y.date.localeCompare(x.date) || minutes(y.start) - minutes(x.start));
  if (!done.length) return null;
  const lastVisit = done[0];
  const days = Math.max(0, Math.round((fromISO(today).getTime() - fromISO(lastVisit.date).getTime()) / 86400000));
  return {
    lastVisit,
    days,
    dateLabel: fmtDateLong(lastVisit.date),
    services: serviceNames(lastVisit) || 'услуга',
  };
}

/**
 * Клиенты, которые давно не были: есть выполненный визит старше порога,
 * нет будущей записи и мы не писали им за последние WINBACK_COOLDOWN_DAYS дней.
 */
export function winbackClients(db, today = todayISO(), now = Date.now()) {
  const threshold = winbackThreshold(db.settings);
  const cooldownMs = WINBACK_COOLDOWN_DAYS * 86400000;
  const list = [];
  for (const client of db.clients || []) {
    if (client.winbackContactedAt) {
      const t = new Date(client.winbackContactedAt).getTime();
      if (Number.isFinite(t) && now - t < cooldownMs) continue;
    }
    const hasUpcoming = (db.appointments || []).some(
      (a) => a.clientId === client.id && a.status === 'planned' && a.date >= today
    );
    if (hasUpcoming) continue;
    const info = winbackDetails(db, client, today);
    if (!info || info.days <= threshold) continue;
    list.push({ client, ...info });
  }
  return list.sort((a, b) => b.days - a.days || a.client.name.localeCompare(b.client.name, 'ru'));
}

export function buildBirthdayText(client, settings, occurrenceDate) {
  const fullName = String((client && client.name) || '').trim();
  const vars = {
    'имя': firstNameOf(fullName),
    'клиент': fullName || 'клиент',
    'дата': occurrenceDate ? fmtDateLong(occurrenceDate) : '',
    'мастер': masterNameOf(settings),
  };
  return cleanSmsText(fillSmsTemplate(birthdayTemplate(settings), vars));
}

export function buildWinbackText(client, lastVisit, days, settings) {
  const fullName = String((client && client.name) || '').trim();
  const vars = {
    'имя': firstNameOf(fullName),
    'клиент': fullName || 'клиент',
    'дата': lastVisit && lastVisit.date ? fmtDateLong(lastVisit.date) : '',
    'дней': pluralize(Math.max(0, Math.round(Number(days) || 0)), 'день', 'дня', 'дней'),
    'услуги': (lastVisit && serviceNames(lastVisit)) || 'услуга',
    'мастер': masterNameOf(settings),
  };
  return cleanSmsText(fillSmsTemplate(winbackTemplate(settings), vars));
}

/** Сколько SMS займёт текст: кириллица — 70 символов на часть, латиница — 160 */
export function smsSegments(text) {
  const s = String(text || '');
  if (!s.length) return 1;
  const nonGsm = /[^\x00-\x7F]/.test(s);
  const single = nonGsm ? 70 : 160;
  const multi = nonGsm ? 67 : 153;
  return s.length <= single ? 1 : Math.ceil(s.length / multi);
}

export function smsCounterText(text) {
  const len = String(text || '').length;
  return `${len} ${plural(len, 'символ', 'символа', 'символов')} · ${smsSegments(text)} SMS`;
}

export function fmtDateTime(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const day = iso(d);
  if (day === iso(now)) return `сегодня, ${time}`;
  if (day === addDays(iso(now), 1)) return `завтра, ${time}`;
  if (day === addDays(iso(now), -1)) return `вчера, ${time}`;
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${year}, ${time}`;
}

// ---------- финансы ----------

export function weekLabel(from, to) {
  const a = fromISO(from);
  const b = fromISO(to);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.getDate()}\u2013${b.getDate()} ${MONTHS_GEN[b.getMonth()]} ${b.getFullYear()}`;
  }
  if (a.getFullYear() === b.getFullYear()) {
    return `${a.getDate()} ${MONTHS_GEN[a.getMonth()]} \u2013 ${b.getDate()} ${MONTHS_GEN[b.getMonth()]} ${b.getFullYear()}`;
  }
  return `${a.getDate()} ${MONTHS_GEN[a.getMonth()]} ${a.getFullYear()} \u2013 ${b.getDate()} ${MONTHS_GEN[b.getMonth()]} ${b.getFullYear()}`;
}

/**
 * Период финансов: week | month | year вокруг anchor (YYYY-MM-DD).
 * Возвращает границы, подпись, anchor предыдущего периода и список бакетов для графика.
 */
export function periodInfo(period, anchorISO, today = todayISO()) {
  const d = fromISO(anchorISO);
  const now = fromISO(today);
  let from, to, label, prevAnchor, bigLabel;

  if (period === 'week') {
    from = startOfWeek(anchorISO);
    to = addDays(from, 6);
    label = weekLabel(from, to);
    prevAnchor = addDays(from, -7);
    bigLabel = 'Доход за неделю';
  } else if (period === 'year') {
    const y = d.getFullYear();
    from = `${y}-01-01`;
    to = `${y}-12-31`;
    label = String(y);
    prevAnchor = `${y - 1}-07-01`;
    bigLabel = 'Доход за год';
  } else {
    const y = d.getFullYear();
    const m = d.getMonth();
    from = iso(new Date(y, m, 1));
    to = iso(new Date(y, m + 1, 0));
    label = `${MONTHS_NOM[m]} ${y}`;
    prevAnchor = iso(new Date(y, m - 1, 1));
    bigLabel = 'Доход за месяц';
  }

  const buckets = [];
  if (period === 'week') {
    for (let i = 0; i < 7; i++) {
      const date = addDays(from, i);
      const dd = fromISO(date);
      buckets.push({
        from: date, to: date,
        label: WEEKDAYS_SHORT[dd.getDay()],
        title: `${WEEKDAYS_LONG[dd.getDay()]}, ${fmtDateShort(date)}`,
        long: `${WEEKDAYS_SHORT[dd.getDay()]}, ${fmtDateShort(date)}`,
        isNow: date === today,
      });
    }
  } else if (period === 'month') {
    const last = fromISO(to).getDate();
    for (let day = 1; day <= last; day++) {
      const date = iso(new Date(d.getFullYear(), d.getMonth(), day));
      buckets.push({
        from: date, to: date,
        label: String(day),
        showLabel: day === 1 || day % 7 === 0,
        title: `${day} ${MONTHS_GEN[d.getMonth()]}`,
        long: `${day} ${MONTHS_GEN[d.getMonth()]}`,
        isNow: date === today,
      });
    }
  } else {
    const y = d.getFullYear();
    for (let m = 0; m < 12; m++) {
      buckets.push({
        from: iso(new Date(y, m, 1)),
        to: iso(new Date(y, m + 1, 0)),
        label: MONTHS_SHORT[m],
        title: `${MONTHS_NOM[m]} ${y}`,
        long: MONTHS_NOM[m],
        isNow: y === now.getFullYear() && m === now.getMonth(),
      });
    }
  }

  return { from, to, label, prevAnchor, bigLabel, buckets, period };
}

export function aggregate(db, from, to) {
  const done = db.appointments.filter((a) => a.status === 'done' && a.date >= from && a.date <= to);
  const expenses = db.expenses.filter((e) => e.date >= from && e.date <= to).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const income = done.reduce((s, a) => s + (Number(a.price) || 0), 0);
  const expense = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const visits = done.length;
  return { done, expenses, income, expense, profit: income - expense, visits, avg: visits ? income / visits : 0 };
}

/** Доход в разрезе услуг (позиции записи масштабируются под фактическую стоимость записи) */
export function incomeByService(done) {
  const map = new Map();
  for (const a of done) {
    const items = a.items && a.items.length ? a.items : [{ name: 'Услуга', price: a.price, color: '#8A7F9A' }];
    const sumItems = items.reduce((s, i) => s + (Number(i.price) || 0), 0);
    for (const it of items) {
      const share = sumItems > 0 ? (Number(it.price) || 0) / sumItems : 1 / items.length;
      const name = it.name || 'Услуга';
      const cur = map.get(name) || { name, amount: 0, color: it.color || '#8A7F9A' };
      cur.amount += (Number(a.price) || 0) * share;
      map.set(name, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

export function topClients(done, limit = 5) {
  const map = new Map();
  for (const a of done) {
    const key = a.clientId || `name:${a.clientName}`;
    const cur = map.get(key) || { key, id: a.clientId, name: a.clientName || 'Клиент', amount: 0, visits: 0 };
    cur.amount += Number(a.price) || 0;
    cur.visits += 1;
    cur.name = a.clientName || cur.name;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount).slice(0, limit);
}

export function expenseCategory(name) {
  return EXPENSE_CATEGORIES.find((c) => c.name === name) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

// ---------- хранилище ----------

export function normalizeDb(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const srcSettings = src.settings && typeof src.settings === 'object' ? src.settings : {};
  const settings = { ...DEFAULT_SETTINGS, ...srcSettings };
  settings.workStart = clampHour(settings.workStart, 0, 22, DEFAULT_SETTINGS.workStart);
  settings.workEnd = clampHour(settings.workEnd, settings.workStart + 1, 24, DEFAULT_SETTINGS.workEnd);
  let rem = Number(settings.reminderMin);
  // В старых версиях значением по умолчанию был час — такие базы один раз переводим на «за день»
  if (src.settings && !srcSettings.reminderV2 && rem === 60) rem = REMINDER_DEFAULT_MIN;
  settings.reminderMin = REMINDER_OPTIONS.includes(rem) ? rem : REMINDER_DEFAULT_MIN;
  settings.reminderV2 = true;
  settings.masterName = String(settings.masterName ?? DEFAULT_SETTINGS.masterName);
  settings.specialty = String(settings.specialty ?? DEFAULT_SETTINGS.specialty);
  settings.smsTemplate = String(settings.smsTemplate ?? DEFAULT_SMS_TEMPLATE).slice(0, 400);
  settings.confirmTemplate = String(settings.confirmTemplate ?? DEFAULT_CONFIRM_TEMPLATE).slice(0, 400);
  settings.winbackTemplate = String(settings.winbackTemplate ?? DEFAULT_WINBACK_TEMPLATE).slice(0, 400);
  settings.birthdayTemplate = String(settings.birthdayTemplate ?? DEFAULT_BIRTHDAY_TEMPLATE).slice(0, 400);
  settings.winbackDays = winbackThreshold(settings);
  settings.birthdayDays = birthdayWindowDays(settings);

  const arr = (v) => (Array.isArray(v) ? v : []);
  return {
    settings,
    services: arr(src.services).filter(Boolean),
    clients: arr(src.clients).filter(Boolean),
    appointments: arr(src.appointments).filter(Boolean),
    expenses: arr(src.expenses).filter(Boolean),
  };
}

function clampHour(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function emptyDb(settings) {
  return normalizeDb({ settings, services: [], clients: [], appointments: [], expenses: [] });
}

export function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const db = normalizeDb(parsed);
      // один раз сохраняем нормализованные настройки (например, миграцию напоминания на «за день»)
      const old = parsed && parsed.settings;
      if (!old || old.reminderMin !== db.settings.reminderMin || old.reminderV2 !== true) saveDb(db);
      return db;
    }
  } catch (e) {
    console.warn('Не удалось прочитать данные, загружаем демо-набор', e);
  }
  const seeded = seedDemo();
  saveDb(seeded);
  return seeded;
}

export function saveDb(db) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    console.warn('Не удалось сохранить данные', e);
  }
}

export function loadNotified() {
  try {
    const raw = localStorage.getItem(NOTIFIED_KEY);
    return raw ? JSON.parse(raw) || {} : {};
  } catch (e) {
    return {};
  }
}

export function saveNotified(map) {
  try {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(map));
  } catch (e) {
    /* ignore */
  }
}

export function forgetNotified(id) {
  try {
    const map = loadNotified();
    if (map[id]) {
      delete map[id];
      saveNotified(map);
    }
  } catch (e) {
    /* ignore */
  }
}

// ---------- демо-данные ----------

export function seedDemo(anchor = todayISO()) {
  const services = [
    { id: 's1', name: 'Шугаринг глубокое бикини', category: 'Шугаринг', price: 2400, duration: 45, color: '#C2255C' },
    { id: 's2', name: 'Шугаринг ноги полностью', category: 'Шугаринг', price: 2900, duration: 70, color: '#9A3F86' },
    { id: 's3', name: 'Шугаринг подмышки', category: 'Шугаринг', price: 900, duration: 20, color: '#D98A1F' },
    { id: 's4', name: 'Шугаринг верхняя губа', category: 'Шугаринг', price: 500, duration: 15, color: '#0E8C72' },
    { id: 's5', name: 'Восковая депиляция рук', category: 'Восковая депиляция', price: 1500, duration: 45, color: '#7B4FD1' },
    { id: 's6', name: 'Восковая депиляция живота', category: 'Восковая депиляция', price: 1100, duration: 30, color: '#3B6FD9' },
    { id: 's7', name: 'Уход после депиляции', category: 'Уход за кожей', price: 700, duration: 15, color: '#C05621' },
    { id: 's8', name: 'Комплекс: бикини + подмышки', category: 'Комплексы', price: 3000, duration: 60, color: '#2C7A7B' },
  ];

  const clients = [
    { id: 'c1', name: 'Анна Соколова', phone: '+7 916 214-58-30', birthday: `1992-${addDays(anchor, 2).slice(5)}`, notes: 'Чувствительная кожа, склонность к вросшим волоскам. Любит тёплый шугаринг.', createdAt: '2026-01-12T09:00:00.000Z' },
    { id: 'c2', name: 'Мария Лебедева', phone: '+7 903 771-02-18', birthday: `1988-${anchor.slice(5)}`, notes: 'Удобнее после 16:00 — приходит после работы.', createdAt: '2026-01-20T09:00:00.000Z' },
    { id: 'c3', name: 'Екатерина Волкова', phone: '+7 925 630-44-91', birthday: `1990-${addDays(anchor, 6).slice(5)}`, notes: 'Тонкая чувствительная кожа — только тёплый шугаринг.', createdAt: '2026-02-03T09:00:00.000Z' },
    { id: 'c4', name: 'Ольга Морозова', phone: '+7 926 118-73-55', notes: '', createdAt: '2026-03-15T09:00:00.000Z' },
    { id: 'c5', name: 'Дарья Новикова', phone: '+7 909 405-61-27', notes: 'Кожа склонна к сухости, после процедуры — увлажняющий крем.', createdAt: '2026-04-02T09:00:00.000Z' },
    { id: 'c6', name: 'Елена Крылова', phone: '+7 915 880-39-14', notes: 'Постоянная клиентка, оплачивает переводом.', createdAt: '2026-05-19T09:00:00.000Z' },
    { id: 'c7', name: 'Ирина Зайцева', phone: '+7 977 302-95-60', notes: 'Пришла по рекомендации Анны.', createdAt: '2026-11-28T09:00:00.000Z' },
    { id: 'c8', name: 'Светлана Кузнецова', phone: '+7 926 555-14-08', birthday: '1985-07-12', notes: 'Была постоянной клиенткой, давно не записывалась — стоит напомнить о себе.', createdAt: '2025-11-09T09:00:00.000Z' },
  ];

  const svc = (id) => services.find((s) => s.id === id);
  const cli = (id) => clients.find((c) => c.id === id);
  const now = new Date();

  const mk = (clientId, svcIds, dayOffset, time, status = 'auto', note = '') => {
    const c = cli(clientId);
    const items = svcIds.map((id) => {
      const s = svc(id);
      return { serviceId: s.id, name: s.name, price: s.price, duration: s.duration, color: s.color };
    });
    const duration = items.reduce((s, i) => s + i.duration, 0);
    const price = items.reduce((s, i) => s + i.price, 0);
    const date = addDays(anchor, dayOffset);
    let st = status;
    if (dayOffset === 0 && status === 'auto') {
      const start = minutes(time);
      const end = start + duration;
      const nowMin = now.getHours() * 60 + now.getMinutes();
      st = end <= nowMin ? 'done' : 'planned';
    } else if (status === 'auto') {
      st = 'planned';
    }
    return {
      id: uid('a'), clientId: c.id, clientName: c.name, items, date, start: time,
      duration, price, status: st, note, createdAt: new Date().toISOString(),
    };
  };

  const appointments = [
    // сегодня
    mk('c2', ['s2'], 0, '09:00', 'auto', ''),
    mk('c3', ['s1'], 0, '10:30', 'auto', 'Тёплый шугаринг, чувствительная кожа'),
    mk('c1', ['s8', 's7'], 0, '11:30', 'auto', 'Любит тёплый шугаринг'),
    mk('c5', ['s5', 's6'], 0, '13:00', 'auto', ''),
    mk('c4', ['s1', 's4'], 0, '15:00', 'auto', 'После чужого мастера'),
    mk('c6', ['s2'], 0, '16:30', 'auto', ''),
    mk('c7', ['s1', 's3'], 0, '18:00', 'auto', 'Первое посещение, сделать фото до/после'),
    // вчера и на этой неделе
    mk('c1', ['s1'], -1, '10:00', 'done'),
    mk('c6', ['s6'], -1, '11:30', 'done'),
    mk('c2', ['s2'], -1, '14:00', 'done'),
    mk('c7', ['s3'], -1, '16:30', 'canceled', 'Клиентка перенесла на сегодня'),
    mk('c5', ['s1'], -2, '10:00', 'done'),
    mk('c4', ['s5'], -2, '12:00', 'done'),
    mk('c3', ['s6'], -2, '15:00', 'done'),
    mk('c1', ['s8'], -4, '11:00', 'done'),
    mk('c2', ['s1'], -4, '14:00', 'done', 'Пришла после работы, успели до пробок'),
    // прошлая неделя
    mk('c6', ['s2'], -7, '10:00', 'done'),
    mk('c3', ['s1'], -7, '12:00', 'done'),
    mk('c5', ['s5'], -7, '15:00', 'done'),
    mk('c7', ['s8'], -9, '11:00', 'done'),
    mk('c4', ['s3'], -9, '13:30', 'done'),
    mk('c1', ['s2'], -12, '10:30', 'done'),
    mk('c2', ['s1'], -12, '12:00', 'done'),
    mk('c6', ['s5'], -15, '11:00', 'done'),
    mk('c3', ['s6'], -15, '14:00', 'done'),
    mk('c1', ['s8', 's7'], -18, '11:00', 'done'),
    mk('c5', ['s2'], -18, '15:00', 'done'),
    // ближайшие дни
    mk('c1', ['s8'], 1, '10:00', 'planned'),
    mk('c7', ['s4'], 1, '12:00', 'planned'),
    mk('c5', ['s1'], 1, '15:00', 'planned'),
    mk('c4', ['s5'], 1, '17:00', 'planned'),
    mk('c2', ['s2'], 2, '11:00', 'planned'),
    mk('c6', ['s1', 's3'], 2, '14:30', 'planned'),
    mk('c3', ['s6'], 3, '10:00', 'planned'),
    mk('c1', ['s7'], 3, '16:00', 'planned'),
    mk('c5', ['s1'], 5, '12:00', 'planned'),
    mk('c4', ['s2'], 7, '11:00', 'planned'),
    mk('c2', ['s8', 's7'], 8, '10:00', 'planned'),
    // прошлый месяц — для сравнения в финансах
    mk('c1', ['s8'], -32, '11:00', 'done'),
    mk('c2', ['s1'], -32, '14:00', 'done'),
    mk('c6', ['s2'], -38, '10:00', 'done'),
    mk('c3', ['s5'], -38, '14:00', 'done'),
    mk('c5', ['s1'], -45, '12:00', 'done'),
    mk('c4', ['s6'], -45, '15:00', 'done'),
    mk('c2', ['s5'], -52, '10:00', 'done'),
    mk('c7', ['s4'], -52, '13:00', 'done'),
    mk('c6', ['s7'], -52, '16:00', 'done'),
    // давно не была — для примера «Давно не были»
    mk('c8', ['s2'], -78, '12:00', 'done', 'Давняя клиентка, пора напомнить о себе'),
  ];

  const monthStart = `${anchor.slice(0, 8)}01`;
  const ex = (daysAgo, title, category, amount, inCurrentMonth = true) => {
    let date = addDays(anchor, -daysAgo);
    if (inCurrentMonth && date < monthStart) date = monthStart;
    return { id: uid('e'), date, title, category, amount, note: '', createdAt: new Date().toISOString() };
  };

  const expenses = [
    ex(40, 'Аренда кабинета', 'Аренда', 12000, false),
    ex(36, 'Сахарная паста и бандажи', 'Материалы', 4200, false),
    ex(34, 'Продвижение у блогера', 'Реклама', 2500, false),
    ex(18, 'Сахарная паста, воск, тальк', 'Материалы', 5600),
    ex(15, 'Аренда кабинета', 'Аренда', 12000),
    ex(9, 'Продвижение в соцсетях', 'Реклама', 3000),
    ex(6, 'Страховые взносы ИП', 'Зарплата и налоги', 2650),
    ex(3, 'Пелёнки, перчатки, расходники', 'Материалы', 1800),
    ex(1, 'Стерилизатор для инструментов', 'Оборудование', 3200),
  ];

  return normalizeDb({ settings: { ...DEFAULT_SETTINGS }, services, clients, appointments, expenses });
}
