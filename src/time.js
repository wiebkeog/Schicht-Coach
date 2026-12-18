// Zeit-Hilfen.
// Alle Schichtzeiten sind Ortszeit des Ladens als Text, z. B. "2026-12-18T16:00".
// So lassen sie sich direkt vergleichen: "2026-12-18T09:00" < "2026-12-18T16:00".

const pad = (n) => String(n).padStart(2, '0');

function toMs(local) {
  const [y, m, d, hh = 0, mm = 0] = local.split(/[-T:]/).map(Number);
  return Date.UTC(y, m - 1, d, hh, mm);
}

function fromMs(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

// Jetzt, als Ortszeit in der Zeitzone des Ladens
export function localNow(timeZone, date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export const addMinutes = (local, minutes) => fromMs(toMs(local) + minutes * 60000);
export const addDays = (date, days) => addMinutes(`${date}T00:00`, days * 1440).slice(0, 10);
export const minutesBetween = (a, b) => (toMs(b) - toMs(a)) / 60000;

export const isValidDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
export const isValidTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

// Montag der Woche, in der das Datum liegt
export function weekStart(date) {
  const weekday = new Date(toMs(`${date}T00:00`)).getUTCDay(); // 0 = Sonntag
  return addDays(date, -((weekday + 6) % 7));
}

export function nextMonthStart(date) {
  const [y, m] = date.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
}
