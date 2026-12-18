// Automatische Tests für den Kern-Flow und wichtige Fehlerfälle.
// Läuft mit einer Datenbank im Arbeitsspeicher und einer verstellbaren Uhr. Alle Namen sind erfunden.
// Aufruf:  npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDb } from '../src/db.js';
import { createHandler } from '../src/app.js';

const SETUP_CODE = 'TEST-CODE';
let clock = '2026-12-18T08:00';
let server;
let base;

before(async () => {
  const db = openDb(':memory:');
  server = createServer(createHandler({ db, setupCode: SETUP_CODE, now: () => clock }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

// Ein "Browser" mit eigenem Login-Cookie
function client() {
  let cookie = '';
  async function call(method, path, body) {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const setCookie = res.headers.getSetCookie();
    if (setCookie.length) cookie = setCookie[0].split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  }
  return {
    get: (path) => call('GET', path),
    post: (path, body = {}) => call('POST', path, body),
    put: (path, body) => call('PUT', path, body),
    del: (path) => call('DELETE', path, {}),
  };
}

const lead = client();
const lena = client();
const tom = client();
const stranger = client();
const ids = {};

test('Team-Einrichtung braucht den Einrichtungscode und geht nur einmal', async () => {
  const data = { teamName: 'Testladen', name: 'Mara', username: 'mara', password: 'geheim123' };
  assert.equal((await lead.post('/api/setup', { ...data, setupCode: 'FALSCH-00' })).status, 403);
  const r = await lead.post('/api/setup', { ...data, setupCode: 'test-code' });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.role, 'lead');
  assert.equal((await stranger.post('/api/setup', { ...data, username: 'xxx', setupCode: SETUP_CODE })).status, 409);
});

test('Ohne Anmeldung gibt es keine Daten', async () => {
  assert.equal((await stranger.get('/api/home')).status, 401);
  assert.equal((await stranger.post('/api/shifts', {})).status, 401);
  assert.equal((await stranger.get('/api/session')).data.user, null);
});

test('Nur mit eigenem Startcode wird ein Konto aktiv', async () => {
  let r = await lead.post('/api/users', { name: 'Lena', username: 'Lena', role: 'staff' });
  assert.equal(r.status, 200);
  ids.lena = r.data.id;
  const lenaCode = r.data.startCode;
  r = await lead.post('/api/users', { name: 'Tom', username: 'tom', role: 'staff' });
  ids.tom = r.data.id;
  const tomCode = r.data.startCode;
  assert.equal((await lead.post('/api/users', { name: 'Tom Zwei', username: 'TOM', role: 'staff' })).status, 409, 'doppelter Benutzername');
  assert.equal((await lead.post('/api/users', { name: 'X', username: 'a b', role: 'staff' })).status, 400, 'ungültiger Benutzername');

  assert.equal((await lena.post('/api/login', { username: 'lena', password: 'irgendwas1' })).status, 401, 'vor Aktivierung kein Login');
  assert.equal((await lena.post('/api/activate', { username: 'lena', startCode: 'AAAA-AAAA', password: 'lenapass1' })).status, 401);
  assert.equal((await lena.post('/api/activate', { username: 'lena', startCode: lenaCode, password: 'kurz' })).status, 400, 'Passwort zu kurz');
  r = await lena.post('/api/activate', { username: 'lena', startCode: lenaCode.toLowerCase(), password: 'lenapass1' });
  assert.equal(r.status, 200);
  assert.equal((await stranger.post('/api/activate', { username: 'lena', startCode: lenaCode, password: 'boese1234' })).status, 401, 'Code gilt nur einmal');
  assert.equal((await tom.post('/api/activate', { username: 'tom', startCode: tomCode, password: 'tompass12' })).status, 200);

  assert.equal((await lena.post('/api/users', { name: 'X', username: 'xyz', role: 'lead' })).status, 403, 'Team darf keine Leitungsfunktionen');
});

test('Nach fünf Fehlversuchen ist das Login für diesen Namen gesperrt', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await stranger.post('/api/login', { username: 'tom', password: `falsch${i}` })).status, 401);
  assert.equal((await stranger.post('/api/login', { username: 'tom', password: 'tompass12' })).status, 429);
});

test('Kern-Flow: Schicht anlegen, abhaken, Folgeschicht prüft und bewertet', async () => {
  assert.equal((await lead.post('/api/standard-tasks', { title: 'Flächen desinfizieren', xp: 5 })).status, 200);
  let r = await lead.post('/api/shifts', { title: 'Frühschicht', date: '2026-12-18', start: '10:00', end: '16:00', memberIds: [ids.lena] });
  assert.equal(r.status, 200);
  const early = r.data.id;
  r = await lead.post('/api/shifts', { title: 'Spätschicht', date: '2026-12-18', start: '16:00', end: '23:00', memberIds: [ids.tom] });
  assert.equal(r.status, 200);

  r = await lead.post(`/api/shifts/${early}/tasks`, { title: 'Brühe ansetzen', xp: 20, assigneeId: ids.lena });
  assert.equal(r.status, 200);
  const broth = r.data.id;
  assert.equal((await lead.post(`/api/shifts/${early}/tasks`, { title: 'X', xp: 10, assigneeId: ids.tom })).status, 400, 'Tom ist nicht eingeteilt');
  assert.equal((await lead.post(`/api/shifts/${early}/tasks`, { title: 'X', xp: -5 })).status, 400, 'negative XP');

  r = await lena.get(`/api/shifts/${early}`);
  assert.equal(r.data.tasks.length, 2, 'Standardaufgabe kommt automatisch dazu');
  const disinfect = r.data.tasks.find((k) => k.title === 'Flächen desinfizieren');
  assert.equal(disinfect.assignee, null);

  clock = '2026-12-18T08:30';
  assert.equal((await lena.post(`/api/tasks/${broth}/toggle`, { done: true })).status, 409, 'vor Schichtbeginn');
  clock = '2026-12-18T11:00';
  assert.equal((await tom.post(`/api/tasks/${broth}/toggle`, { done: true })).status, 403, 'nicht in der Schicht');
  r = await lena.post(`/api/tasks/${broth}/toggle`, { done: true });
  assert.equal(r.status, 200);
  assert.equal(r.data.xp.pending, 20);
  r = await lena.post(`/api/tasks/${disinfect.id}/toggle`, { done: true });
  assert.equal(r.data.xp.total, 25);

  clock = '2026-12-18T15:30';
  assert.equal((await tom.post(`/api/shifts/${early}/check`, { rating: 5, items: [] })).status, 409, 'Schicht läuft noch');
  clock = '2026-12-18T16:10';
  assert.equal((await lena.post(`/api/shifts/${early}/check`, { rating: 5, items: [] })).status, 403, 'eigene Schicht');
  assert.deepEqual((await tom.get('/api/home')).data.checks.map((s) => s.id), [early], 'Tom sieht den Prüfauftrag');

  const items = [
    { taskId: broth, status: 'ok' },
    { taskId: disinfect.id, status: 'gap', reason: 'nicht sauber' },
  ];
  assert.equal((await tom.post(`/api/shifts/${early}/check`, { rating: 4, items: items.slice(0, 1) })).status, 400, 'jede Aufgabe muss bewertet sein');
  assert.equal((await tom.post(`/api/shifts/${early}/check`, { rating: 4, items: [items[0], { ...items[1], reason: ' ' }] })).status, 400, 'Lücke braucht Grund');
  assert.equal((await tom.post(`/api/shifts/${early}/check`, { rating: 0, items })).status, 400, 'Sterne 1–5');
  r = await tom.post(`/api/shifts/${early}/check`, { rating: 4, comment: 'Brühe top, Flächen klebten noch.', items });
  assert.equal(r.status, 200);
  assert.equal(r.data.check.rating, 4);
  assert.equal((await tom.post(`/api/shifts/${early}/check`, { rating: 4, items })).status, 409, 'nur einmal prüfen');
  assert.equal((await lena.post(`/api/tasks/${broth}/toggle`, { done: false })).status, 409, 'nach der Prüfung gesperrt');
  assert.equal((await lead.post(`/api/shifts/${early}/tasks`, { title: 'Nachtrag', xp: 5 })).status, 409, 'geprüfte Schicht ist fest');

  r = await lena.get('/api/me');
  assert.deepEqual(r.data.xp, { total: 20, confirmed: 20, pending: 0 }, 'Lücke kostet die XP der Aufgabe');
  assert.equal(r.data.feedback[0].rating, 4);
  assert.equal(r.data.feedback[0].comment, 'Brühe top, Flächen klebten noch.');
  assert.deepEqual(r.data.feedback[0].gaps, [{ title: 'Flächen desinfizieren', reason: 'nicht sauber', mine: true }]);
});

test('Schicht über Mitternacht endet am nächsten Tag, ungültige Daten werden abgelehnt', async () => {
  const r = await lead.post('/api/shifts', { title: 'Nachtschicht', date: '2026-12-19', start: '22:00', end: '02:00', memberIds: [] });
  assert.equal((await lead.get(`/api/shifts/${r.data.id}`)).data.endsAt, '2026-12-20T02:00');
  assert.equal((await lead.post('/api/shifts', { title: 'X', date: '2026-02-30', start: '10:00', end: '12:00' })).status, 400);
  assert.equal((await lead.post('/api/shifts', { title: 'X', date: '2026-12-20', start: '10:00', end: '10:00' })).status, 400);
  assert.equal((await lena.post('/api/shifts', { title: 'X', date: '2026-12-20', start: '10:00', end: '12:00' })).status, 403);
});

test('Angenommene Idee bringt XP und wird Aufgabe für alle offenen Schichten', async () => {
  let r = await lena.post('/api/ideas', { title: 'Lappen waschen statt neu kaufen', description: 'Spart Geld.' });
  assert.equal(r.status, 200);
  const idea = r.data.id;
  assert.equal((await lena.post('/api/ideas', { title: '   ' })).status, 400);
  assert.equal((await lena.post(`/api/ideas/${idea}/decide`, { decision: 'accepted' })).status, 403);
  r = await lead.post(`/api/ideas/${idea}/decide`, {
    decision: 'accepted', rewardXp: 30, response: 'Gute Idee!', standardTask: { title: 'Lappen waschen', xp: 10 },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.addedToShifts, 2, 'laufende Spätschicht und kommende Nachtschicht');
  assert.equal((await lead.post(`/api/ideas/${idea}/decide`, { decision: 'rejected' })).status, 409);
  assert.equal((await lena.get('/api/me')).data.xp.total, 50);

  r = await lead.post('/api/shifts', { title: 'Frühschicht', date: '2026-12-21', start: '10:00', end: '16:00', memberIds: [ids.lena] });
  const shift = await lena.get(`/api/shifts/${r.data.id}`);
  assert.ok(shift.data.tasks.some((k) => k.title === 'Lappen waschen' && k.assignee === null));
  const ideas = await tom.get('/api/ideas');
  assert.equal(ideas.data.ideas[0].task.title, 'Lappen waschen');
});

test('Kalender liefert Schichten und Termine im Zeitraum', async () => {
  assert.equal((await lead.post('/api/events', { title: 'Teambesprechung', date: '2026-12-22', time: '15:30' })).status, 200);
  assert.equal((await lena.post('/api/events', { title: 'X', date: '2026-12-22' })).status, 403);
  const r = await lena.get('/api/calendar?from=2026-12-14&to=2026-12-27');
  assert.equal(r.status, 200);
  assert.ok(r.data.shifts.some((s) => s.mine));
  assert.equal(r.data.events[0].title, 'Teambesprechung');
  assert.equal((await lena.get('/api/calendar?from=2026-12-14&to=2027-06-01')).status, 400);
});

test('Deaktivierte Personen sind sofort abgemeldet', async () => {
  assert.equal((await lead.post(`/api/users/${ids.tom}/active`, { active: false })).status, 200);
  assert.equal((await tom.get('/api/home')).status, 401);
  const me = (await lead.get('/api/session')).data.user;
  assert.equal((await lead.post(`/api/users/${me.id}/active`, { active: false })).status, 400);
  const overview = await lead.get('/api/team/overview');
  assert.ok(overview.data.rows.find((row) => row.name === 'Lena').xp >= 50);
});

test('Oberfläche wird ausgeliefert, nichts außerhalb von public', async () => {
  let res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Schicht-Coach/);
  res = await fetch(`${base}/..%2fpackage.json`);
  assert.equal(res.status, 404);
  res = await fetch(`${base}/api/login`, { method: 'POST', body: 'username=x' });
  assert.equal(res.status, 415, 'nur JSON');
});
