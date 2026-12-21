// Смена — общий контекст приложения (заполняется в app.js)

export const ctx = {
  db: null,
  state: {
    view: 'schedule',
    scheduleDate: null,
    clientQuery: '',
    finPeriod: 'month',
    finAnchor: null,
    installAvailable: false,
  },
  save() {},
  render() {},
  toast() {},
};

export function pad2(n) {
  return String(n).padStart(2, '0');
}
