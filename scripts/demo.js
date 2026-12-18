// Legt Demo-Daten an: ein erfundenes Team mit Schichtplan, Aufgaben, Feedback, Ideen und Terminen.
// Alle Personen sind ausgedacht. Die Zeiten richten sich nach "jetzt", damit die Demo immer passt:
// Es läuft gerade eine Schicht (mit Lena), und die Schicht davor wartet auf ihre Prüfung.
//
// Aufruf:              npm run demo
// Vorhandene Daten überschreiben:   npm run demo:reset
import { mkdirSync } from 'node:fs';
import { openDb } from '../src/db.js';
import * as auth from '../src/auth.js';
import * as t from '../src/time.js';
import { dataDir, dbFile, timeZone } from '../src/config.js';

mkdirSync(dataDir, { recursive: true });
const db = openDb(dbFile);
if (db.prepare('SELECT 1 AS x FROM team').get() && !process.argv.includes('--reset')) {
  console.log('In der Datenbank gibt es schon ein Team. Demo-Daten würden alles überschreiben.');
  console.log('Wenn du das wirklich willst:  npm run demo:reset  (oder Doppelklick auf demo-neu-laden.cmd)');
  process.exit(1);
}

const password = process.env.DEMO_PASSWORD || 'demo1234';
const passwordHash = await auth.hashSecret(password);
const noahCode = auth.randomCode();
const noahCodeHash = await auth.hashSecret(auth.normalizeCode(noahCode));

const now = t.localNow(timeZone);
const today = now.slice(0, 10);
const fullHour = `${now.slice(0, 13)}:00`;
const at = (dayOffset, time) => `${t.addDays(today, dayOffset)}T${time}`;

// Zufall mit festem Startwert: Die Demo sieht jedes Mal gleich aus
let seed = 20261218;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const pick = (list) => list[Math.floor(random() * list.length)];

const run = (sql, ...params) => db.prepare(sql).run(...params);
const insert = (sql, ...params) => Number(run(sql, ...params).lastInsertRowid);

db.exec('PRAGMA foreign_keys = OFF');
db.exec('BEGIN');
for (const table of ['sessions', 'handover_checks', 'tasks', 'shift_members', 'shifts', 'standard_tasks', 'ideas', 'events', 'users', 'team']) {
  db.exec(`DELETE FROM ${table}`);
}

run('INSERT INTO team (id, name) VALUES (1, ?)', 'Nudelladen (Demo)');

const u = {};
for (const [name, username, role] of [
  ['Mara', 'mara', 'lead'],
  ['Lena', 'lena', 'staff'],
  ['Tom', 'tom', 'staff'],
  ['Aylin', 'aylin', 'staff'],
  ['Jonas', 'jonas', 'staff'],
  ['Sven', 'sven', 'staff'],
]) {
  u[username] = insert(
    'INSERT INTO users (name, username, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    name, username, role, passwordHash, at(-40, '09:00'),
  );
}
// Noah ist neu und hat sein Konto noch nicht aktiviert
u.noah = insert(
  `INSERT INTO users (name, username, role, start_code_hash, created_at) VALUES ('Noah', 'noah', 'staff', ?, ?)`,
  noahCodeHash, now,
);

// ---- Ideen ----
const lappenIdea = insert(
  `INSERT INTO ideas (user_id, title, description, status, reward_xp, response, decided_by, decided_at, created_at)
   VALUES (?, ?, ?, 'accepted', 30, ?, ?, ?, ?)`,
  u.lena, 'Lappen waschen statt neu kaufen',
  'Wir kaufen ständig neue Lappen. Wenn die Spätschicht sie abends in die Maschine steckt, reichen die alten.',
  'Gute Idee! Ist ab sofort eine Aufgabe für alle Schichten.', u.mara, at(-9, '11:00'), at(-10, '15:20'),
);
insert('INSERT INTO ideas (user_id, title, description, created_at) VALUES (?, ?, ?, ?)',
  u.tom, 'Vorbereitungsliste an die Kühlschranktür', 'Dann sieht die Frühschicht sofort, was fehlt, und muss nicht herumfragen.', at(-2, '22:40'));
insert('INSERT INTO ideas (user_id, title, description, created_at) VALUES (?, ?, ?, ?)',
  u.aylin, 'Feste Box für die Bestellblöcke', 'Die Blöcke liegen jeden Tag woanders. Eine Box neben der Kasse würde reichen.', at(-1, '13:05'));
insert(
  `INSERT INTO ideas (user_id, title, description, status, response, decided_by, decided_at, created_at)
   VALUES (?, ?, ?, 'rejected', ?, ?, ?, ?)`,
  u.sven, 'Musik in der Küche', 'Mit Musik geht das Putzen schneller.',
  'Leider nein: Wir müssen die Bestellungen am Pass hören.', u.mara, at(-5, '10:00'), at(-6, '21:30'),
);

// ---- Standardaufgaben ----
const standard = [
  { title: 'Kühlschranktemperaturen eintragen', xp: 5, fromDay: -99, idea: null },
  { title: 'Arbeitsflächen desinfizieren', xp: 10, fromDay: -99, idea: null },
  { title: 'Lappen waschen und aufhängen', xp: 10, fromDay: -9, idea: lappenIdea },
].map((s) => ({ ...s, id: insert('INSERT INTO standard_tasks (title, xp, idea_id) VALUES (?, ?, ?)', s.title, s.xp, s.idea) }));

const DAY_TASKS = [['Gemüse für die Toppings schneiden', 15], ['Brühe ansetzen', 20], ['Saucen auffüllen', 10]];
const EVENING_TASKS = [['Nudelstation reinigen', 15], ['Boden wischen', 15], ['Kassensturz machen', 10]];

// ---- Schichten ----
const shifts = [];
function addShift(title, start, end, members, specific, dayOffset) {
  const id = insert('INSERT INTO shifts (title, starts_at, ends_at) VALUES (?, ?, ?)', title, start, end);
  for (const m of members) run('INSERT INTO shift_members (shift_id, user_id) VALUES (?, ?)', id, m);
  const tasks = [];
  for (const st of standard) {
    if (dayOffset < st.fromDay) continue;
    tasks.push({ id: insert('INSERT INTO tasks (shift_id, title, xp, standard_task_id) VALUES (?, ?, ?, ?)', id, st.title, st.xp, st.id), title: st.title, assignee: null });
  }
  for (const [title2, xp, assignee] of specific) {
    tasks.push({ id: insert('INSERT INTO tasks (shift_id, title, xp, assignee_id) VALUES (?, ?, ?, ?)', id, title2, xp, assignee), title: title2, assignee });
  }
  const shift = { id, start, end, members, tasks };
  shifts.push(shift);
  return shift;
}

// Die beiden Schichten "um jetzt herum"
const prev = { start: t.addMinutes(fullHour, -360), end: t.addMinutes(fullHour, -60) };
const cur = { start: t.addMinutes(fullHour, -60), end: t.addMinutes(fullHour, 300) };
const titleAt = (start) => {
  const h = Number(start.slice(11, 13));
  if (h >= 5 && h < 11) return 'Frühschicht';
  if (h >= 11 && h < 15) return 'Mittagsschicht';
  if (h >= 15 && h < 21) return 'Spätschicht';
  return 'Nachtschicht';
};
const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const busy = { start: prev.start, end: cur.end };

// Fester Plan: Früh 10–16, Spät 16–23, von vor 6 Tagen bis in 13 Tagen
const pool = [u.lena, u.tom, u.aylin, u.jonas, u.sven];
for (let d = -6; d <= 13; d++) {
  [['Frühschicht', '10:00', '16:00', DAY_TASKS], ['Spätschicht', '16:00', '23:00', EVENING_TASKS]].forEach(([title, from, to, list], k) => {
    const slot = { start: at(d, from), end: at(d, to) };
    if (overlaps(slot, busy)) return;
    const i = (d + 20) * 2 + k;
    const members = [pool[i % 5], pool[(i + 2) % 5]];
    if (k === 0 && d % 2 === 0) members.push(u.mara);
    addShift(title, slot.start, slot.end, members, list.map(([tt, xp], j) => [tt, xp, members[j % 2]]), d);
  });
}

const prevShift = addShift(titleAt(prev.start), prev.start, prev.end, [u.tom, u.sven], [
  ['Saucen auffüllen', 10, u.tom], ['Kassensturz machen', 10, u.tom],
  ['Nudelstation reinigen', 15, u.sven], ['Boden wischen', 15, u.sven],
], 0);
const curShift = addShift(titleAt(cur.start), cur.start, cur.end, [u.lena, u.aylin, u.jonas], [
  ['Gemüse für die Toppings schneiden', 15, u.lena], ['Brühe ansetzen', 20, u.lena],
  ['Bestellung beim Großhandel prüfen', 10, u.aylin], ['Gläser polieren', 5, u.jonas],
], 0);
shifts.sort((a, b) => a.start.localeCompare(b.start));

// ---- Erledigt, geprüft, bewertet ----
const markDone = (taskId, userId, time) => run('UPDATE tasks SET done_by = ?, done_at = ? WHERE id = ?', userId, time, taskId);
const within = (s, fraction) => t.addMinutes(s.start, Math.round(t.minutesBetween(s.start, s.end) * fraction));
const reliability = (userId) => (userId === u.sven ? 0.55 : 0.92);
const COMMENTS = {
  5: ['Alles sauber übergeben, danke!', 'Top, nichts zu meckern.'],
  4: ['Fast alles da, nur eine Kleinigkeit hat gefehlt.', 'Gut übergeben, eine Sache mussten wir nachholen.'],
  3: ['Mehrere Sachen mussten wir nachholen.'],
  2: ['Station war noch dreckig und die Saucen leer. Bitte besser absprechen.'],
};

for (const s of shifts) {
  if (s === prevShift || s === curShift || s.end > now) continue;
  const workers = s.members.filter((m) => m !== u.mara);
  const verdicts = [];
  for (const k of s.tasks) {
    const doer = k.assignee ?? pick(workers.length ? workers : s.members);
    if (random() < reliability(doer)) {
      markDone(k.id, doer, within(s, 0.3 + random() * 0.65));
      verdicts.push([k.id, random() < 0.07 ? 'nicht sauber' : null]);
    } else {
      verdicts.push([k.id, 'nicht erledigt']);
    }
  }
  // Die Folgeschicht prüft 20 Minuten nach ihrem Beginn
  const nextStart = shifts.find((x) => x.start > s.start)?.start;
  if (!nextStart || t.addMinutes(nextStart, 20) > now) continue;
  const checker = shifts.filter((x) => x.start === nextStart).flatMap((x) => x.members).find((m) => !s.members.includes(m)) ?? u.mara;
  const gaps = verdicts.filter(([, reason]) => reason).length;
  const rating = Math.max(2, 5 - gaps);
  for (const [taskId, reason] of verdicts) {
    run('UPDATE tasks SET check_status = ?, check_reason = ? WHERE id = ?', reason ? 'gap' : 'ok', reason, taskId);
  }
  run(
    'INSERT INTO handover_checks (shift_id, checked_by, rating, comment, created_at) VALUES (?, ?, ?, ?, ?)',
    s.id, checker, rating, pick(COMMENTS[rating]), t.addMinutes(nextStart, 20),
  );
}

// Vorherige Schicht: teilweise erledigt, noch nicht geprüft
const task = (s, title) => s.tasks.find((k) => k.title === title).id;
markDone(task(prevShift, 'Kühlschranktemperaturen eintragen'), u.tom, within(prevShift, 0.1));
markDone(task(prevShift, 'Arbeitsflächen desinfizieren'), u.sven, within(prevShift, 0.9));
markDone(task(prevShift, 'Saucen auffüllen'), u.tom, within(prevShift, 0.4));
markDone(task(prevShift, 'Kassensturz machen'), u.tom, within(prevShift, 0.95));
markDone(task(prevShift, 'Boden wischen'), u.sven, within(prevShift, 0.97));
// offen geblieben: "Lappen waschen und aufhängen" und Svens "Nudelstation reinigen"

// Laufende Schicht: zwei Aufgaben schon erledigt
markDone(task(curShift, 'Gemüse für die Toppings schneiden'), u.lena, t.addMinutes(cur.start, 25));
markDone(task(curShift, 'Bestellung beim Großhandel prüfen'), u.aylin, t.addMinutes(cur.start, 40));

// ---- Termine ----
const addEvent = (title, date, time, note) => run('INSERT INTO events (title, date, time, note) VALUES (?, ?, ?, ?)', title, date, time, note);
addEvent('Lieferung Großhandel', t.addDays(today, 1), '09:00', 'Kühlware sofort einräumen.');
addEvent('Teambesprechung', t.addDays(today, 3), '15:30', 'Thema: Wie läuft die Übergabe?');
addEvent('Inventur', t.addDays(today, 8), null, null);
addEvent('Hygieneschulung', t.addDays(today, -2), '14:00', null);

db.exec('COMMIT');
db.exec('PRAGMA foreign_keys = ON');

console.log('Demo-Daten sind angelegt: Team "Nudelladen (Demo)". Alle Personen sind erfunden.');
console.log(`Anmelden mit einem Benutzernamen und dem Demo-Passwort${process.env.DEMO_PASSWORD ? ' aus DEMO_PASSWORD' : ` "${password}"`}:`);
console.log('  mara   Schichtleitung: Schichtplan, Aufgaben, Ideen, Team');
console.log('  lena   arbeitet gerade und soll die Übergabe der vorherigen Schicht prüfen');
console.log('  tom, aylin, jonas, sven   weitere Teammitglieder');
console.log(`Noah ist neu und noch nicht aktiviert. Startcode zum Ausprobieren: ${noahCode}`);
