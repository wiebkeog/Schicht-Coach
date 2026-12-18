// Server-Logik: API, Anmeldung, Rechte und Auslieferung der Oberfläche.
// Nur Bordmittel von Node, kein Framework.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as auth from './auth.js';
import * as t from './time.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const FILE_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'",
};
const COOKIE = 'sc_session';
const SESSION_DAYS = 30;
// So viele Minuten vor Schichtbeginn darf man schon abhaken bzw. die vorherige Schicht prüfen.
const EARLY_MINUTES = 60;
const CHECKED = 'Die Übergabe dieser Schicht ist schon geprüft. Ändern geht nicht mehr.';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

// ---------- Eingaben prüfen ----------
function text(value, label, { max = 80, required = true } = {}) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) {
    if (required) fail(400, `${label} fehlt.`);
    return null;
  }
  if (s.length > max) fail(400, `${label} ist zu lang (höchstens ${max} Zeichen).`);
  return s;
}

function wholeNumber(value, label, min, max) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label}: bitte eine ganze Zahl von ${min} bis ${max}.`);
  return n;
}

function newPassword(value) {
  if (typeof value !== 'string' || value.length < 8) fail(400, 'Das Passwort braucht mindestens 8 Zeichen.');
  if (value.length > 200) fail(400, 'Das Passwort ist zu lang.');
  return value;
}

function userName(value) {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[a-z0-9._-]{3,20}$/.test(s)) {
    fail(400, 'Benutzername: 3 bis 20 Zeichen, nur a–z, 0–9, Punkt, Minus oder Unterstrich.');
  }
  return s;
}

// ---------- HTTP-Hilfen ----------
function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  // Nur JSON annehmen. Das schützt zusätzlich davor, dass fremde Webseiten Formulare an uns schicken.
  if (!(req.headers['content-type'] || '').startsWith('application/json')) fail(415, 'Anfrage muss JSON sein.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) fail(413, 'Anfrage ist zu groß.');
    chunks.push(chunk);
  }
  if (!size) return {};
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail(400, 'Ungültige Anfrage.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Ungültige Anfrage.');
  return data;
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
  res.end('Nicht gefunden');
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'Methode nicht erlaubt.');
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    fail(400, 'Ungültige Adresse.');
  }
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(PUBLIC_DIR, `.${rel}`);
  const type = FILE_TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !type) return notFound(res);
  let data;
  try {
    data = await readFile(file);
  } catch {
    return notFound(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
  res.end(req.method === 'HEAD' ? undefined : data);
}

// ---------- Die App ----------
export function createHandler({ db, setupCode, now }) {
  const expectedSetupCode = auth.normalizeCode(setupCode);
  if (!expectedSetupCode) throw new Error('setupCode fehlt');
  const limiter = auth.createLimiter();

  const one = (sql, ...params) => db.prepare(sql).get(...params);
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  const insert = (sql, ...params) => Number(run(sql, ...params).lastInsertRowid);
  function tx(fn) {
    db.exec('BEGIN');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // ---- Lesen ----
  const team = () => one('SELECT name FROM team WHERE id = 1') ?? null;
  const getUser = (id) => one('SELECT * FROM users WHERE id = ?', id);
  const publicUser = (u) => ({ id: u.id, name: u.name, username: u.username, role: u.role });
  const getShift = (id) => one('SELECT * FROM shifts WHERE id = ?', id) ?? fail(404, 'Diese Schicht gibt es nicht (mehr).');
  const membersOf = (shiftId) =>
    all('SELECT u.id, u.name FROM shift_members m JOIN users u ON u.id = m.user_id WHERE m.shift_id = ? ORDER BY u.name', shiftId);
  const isMember = (shiftId, userId) => !!one('SELECT 1 AS x FROM shift_members WHERE shift_id = ? AND user_id = ?', shiftId, userId);
  const checkOf = (shiftId) =>
    one('SELECT h.*, u.name AS checker_name FROM handover_checks h JOIN users u ON u.id = h.checked_by WHERE h.shift_id = ?', shiftId);
  const stateOf = (s, n = now()) => (n < s.starts_at ? 'upcoming' : n < s.ends_at ? 'running' : 'ended');

  // Folgeschicht = die Schicht(en), die als nächste beginnen
  function nextShifts(startsAt) {
    const r = one('SELECT MIN(starts_at) AS s FROM shifts WHERE starts_at > ?', startsAt);
    return r?.s ? all('SELECT * FROM shifts WHERE starts_at = ?', r.s) : [];
  }
  function prevShifts(startsAt) {
    const r = one('SELECT MAX(starts_at) AS s FROM shifts WHERE starts_at < ?', startsAt);
    return r?.s ? all('SELECT * FROM shifts WHERE starts_at = ?', r.s) : [];
  }

  // ---- Regeln: Wer darf prüfen, wer darf abhaken? (gibt [Status, Grund] zurück oder null) ----
  function checkBlocker(user, shift) {
    const n = now();
    if (checkOf(shift.id)) return [409, 'Diese Übergabe wurde schon geprüft.'];
    if (n < shift.ends_at) return [409, 'Die Schicht läuft noch. Prüfen geht, sobald sie vorbei ist.'];
    if (isMember(shift.id, user.id)) return [403, 'Die eigene Schicht prüft die Folgeschicht.'];
    if (user.role === 'lead') return null;
    const inNextShift = nextShifts(shift.starts_at).some(
      (b) => isMember(b.id, user.id) && n >= t.addMinutes(b.starts_at, -EARLY_MINUTES),
    );
    return inNextShift ? null : [403, 'Prüfen darf, wer in der direkt folgenden Schicht arbeitet, oder die Schichtleitung.'];
  }

  function toggleBlocker(user, shift, task, { checked, member }) {
    if (checked) return [409, 'Die Übergabe dieser Schicht ist schon geprüft. Abhaken geht nicht mehr.'];
    if (!member) return [403, 'Du bist in dieser Schicht nicht eingeteilt.'];
    if (now() < t.addMinutes(shift.starts_at, -EARLY_MINUTES)) return [409, 'Die Schicht hat noch nicht begonnen.'];
    if (task.done_by) return task.done_by === user.id ? null : [409, 'Jemand anderes hat diese Aufgabe schon abgehakt.'];
    if (task.assignee_id && task.assignee_id !== user.id) return [403, 'Diese Aufgabe ist einer anderen Person zugeteilt.'];
    return null;
  }

  // ---- Bausteine für Antworten ----
  function shiftDetail(shift, user) {
    const check = checkOf(shift.id);
    const member = isMember(shift.id, user.id);
    const tasks = all(
      `SELECT k.*, a.name AS assignee_name, d.name AS done_by_name FROM tasks k
       LEFT JOIN users a ON a.id = k.assignee_id LEFT JOIN users d ON d.id = k.done_by
       WHERE k.shift_id = ? ORDER BY k.id`,
      shift.id,
    ).map((k) => ({
      id: k.id,
      title: k.title,
      xp: k.xp,
      assignee: k.assignee_id ? { id: k.assignee_id, name: k.assignee_name } : null,
      doneBy: k.done_by ? { id: k.done_by, name: k.done_by_name } : null,
      doneAt: k.done_at,
      checkStatus: k.check_status,
      checkReason: k.check_reason,
      canToggle: !toggleBlocker(user, shift, k, { checked: !!check, member }),
    }));
    return {
      id: shift.id,
      title: shift.title,
      startsAt: shift.starts_at,
      endsAt: shift.ends_at,
      state: stateOf(shift),
      members: membersOf(shift.id),
      isMember: member,
      tasks,
      check: check
        ? { rating: check.rating, comment: check.comment, createdAt: check.created_at, checkedBy: { id: check.checked_by, name: check.checker_name } }
        : null,
      canCheck: !checkBlocker(user, shift),
      canEdit: user.role === 'lead' && !check,
    };
  }

  function summary(shift, user) {
    const counts = one('SELECT COUNT(*) AS total, COUNT(done_by) AS done FROM tasks WHERE shift_id = ?', shift.id);
    const members = membersOf(shift.id);
    return {
      id: shift.id,
      title: shift.title,
      startsAt: shift.starts_at,
      endsAt: shift.ends_at,
      state: stateOf(shift),
      members,
      mine: members.some((m) => m.id === user.id),
      taskCount: counts.total,
      doneCount: counts.done,
      rating: one('SELECT rating FROM handover_checks WHERE shift_id = ?', shift.id)?.rating ?? null,
    };
  }

  // XP: abgehakte Aufgaben zählen sofort ("vorläufig"), nach der Prüfung "bestätigt".
  // Meldet die Folgeschicht eine Lücke, gibt es für die Aufgabe keine XP.
  function xpOf(userId) {
    const tasks = one(
      `SELECT COALESCE(SUM(CASE WHEN check_status = 'ok' THEN xp END), 0) AS confirmed,
              COALESCE(SUM(CASE WHEN check_status IS NULL THEN xp END), 0) AS pending
       FROM tasks WHERE done_by = ?`,
      userId,
    );
    const ideas = one(`SELECT COALESCE(SUM(reward_xp), 0) AS x FROM ideas WHERE user_id = ? AND status = 'accepted'`, userId).x;
    const confirmed = tasks.confirmed + ideas;
    return { total: confirmed + tasks.pending, confirmed, pending: tasks.pending };
  }

  function hoursOf(userId) {
    const today = now().slice(0, 10);
    const sum = (from, to) =>
      all(
        `SELECT s.starts_at, s.ends_at FROM shifts s JOIN shift_members m ON m.shift_id = s.id
         WHERE m.user_id = ? AND s.starts_at >= ? AND s.starts_at < ?`,
        userId, `${from}T00:00`, `${to}T00:00`,
      ).reduce((acc, s) => acc + t.minutesBetween(s.starts_at, s.ends_at), 0) / 60;
    const week = t.weekStart(today);
    const month = `${today.slice(0, 8)}01`;
    const round = (h) => Math.round(h * 2) / 2;
    return { week: round(sum(week, t.addDays(week, 7))), month: round(sum(month, t.nextMonthStart(month))) };
  }

  function feedbackFor(userId, limit, since = '0000') {
    return all(
      `SELECT h.shift_id, h.rating, h.comment, h.created_at, c.name AS checker, s.title, s.starts_at, s.ends_at
       FROM handover_checks h
       JOIN shifts s ON s.id = h.shift_id
       JOIN shift_members m ON m.shift_id = s.id AND m.user_id = ?
       JOIN users c ON c.id = h.checked_by
       WHERE h.created_at >= ? ORDER BY h.created_at DESC LIMIT ?`,
      userId, since, limit,
    ).map((r) => ({
      shiftId: r.shift_id,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.created_at,
      checkedBy: r.checker,
      shift: { title: r.title, startsAt: r.starts_at, endsAt: r.ends_at },
      gaps: all(
        `SELECT title, check_reason AS reason, COALESCE(done_by, assignee_id) = ? AS mine
         FROM tasks WHERE shift_id = ? AND check_status = 'gap' ORDER BY id`,
        userId, r.shift_id,
      ).map((g) => ({ title: g.title, reason: g.reason, mine: g.mine === 1 })),
    }));
  }

  // Neue Standardaufgabe sofort in alle laufenden und kommenden, noch nicht geprüften Schichten
  function addToOpenShifts(standardTask) {
    const open = all(
      'SELECT id FROM shifts s WHERE s.ends_at > ? AND NOT EXISTS (SELECT 1 FROM handover_checks h WHERE h.shift_id = s.id)',
      now(),
    );
    for (const s of open) {
      run('INSERT INTO tasks (shift_id, title, xp, standard_task_id) VALUES (?, ?, ?, ?)', s.id, standardTask.title, standardTask.xp, standardTask.id);
    }
    return open.length;
  }

  // ---- Sitzungen ----
  function readCookie(req) {
    for (const piece of (req.headers.cookie || '').split(';')) {
      const i = piece.indexOf('=');
      if (i > 0 && piece.slice(0, i).trim() === COOKIE) return piece.slice(i + 1).trim();
    }
    return null;
  }
  function cookie(req, value, maxAge) {
    const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket?.encrypted;
    return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
  }
  function startSession(req, res, userId) {
    const token = auth.newToken();
    run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
    run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', auth.hashToken(token), userId, Date.now() + SESSION_DAYS * 86_400_000);
    res.setHeader('Set-Cookie', cookie(req, token, SESSION_DAYS * 86_400));
  }
  function sessionUser(req) {
    const token = readCookie(req);
    if (!token) return null;
    return (
      one(
        `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1 AND u.password_hash IS NOT NULL`,
        auth.hashToken(token), Date.now(),
      ) ?? null
    );
  }

  // ---------- Routen ----------
  // access: 'public' = ohne Anmeldung, 'user' = angemeldet, 'lead' = nur Schichtleitung
  const routes = [];
  const on = (method, pattern, access, fn) =>
    routes.push({ method, access, fn, re: new RegExp(`^${pattern.replace(':id', '(\\d+)')}$`) });

  // ---- Anmeldung ----
  on('GET', '/api/session', 'public', ({ user }) => ({
    setupNeeded: !team(),
    team: team(),
    user: user ? publicUser(user) : null,
    xp: user ? xpOf(user.id).total : null,
  }));

  on('POST', '/api/setup', 'public', async ({ req, res, body }) => {
    if (team()) fail(409, 'Das Team ist schon eingerichtet. Bitte melde dich an.');
    if (limiter.blocked('setup')) fail(429, 'Zu viele Fehlversuche. Warte 10 Minuten.');
    if (auth.normalizeCode(body.setupCode) !== expectedSetupCode) {
      limiter.fail('setup');
      fail(403, 'Der Einrichtungscode stimmt nicht. Er steht im Fenster, in dem der Server läuft.');
    }
    const teamName = text(body.teamName, 'Name des Teams', { max: 40 });
    const name = text(body.name, 'Dein Name', { max: 40 });
    const username = userName(body.username);
    const hash = await auth.hashSecret(newPassword(body.password));
    const userId = tx(() => {
      if (team()) fail(409, 'Das Team ist schon eingerichtet. Bitte melde dich an.');
      run('INSERT INTO team (id, name) VALUES (1, ?)', teamName);
      return insert(`INSERT INTO users (name, username, role, password_hash, created_at) VALUES (?, ?, 'lead', ?, ?)`, name, username, hash, now());
    });
    startSession(req, res, userId);
    return { team: team(), user: publicUser(getUser(userId)), xp: 0 };
  });

  on('POST', '/api/login', 'public', async ({ req, res, body }) => {
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const key = `login:${username}`;
    if (limiter.blocked(key)) fail(429, 'Zu viele Fehlversuche. Warte 10 Minuten und versuch es dann noch einmal.');
    const u = one('SELECT * FROM users WHERE username = ?', username);
    const ok = await auth.verifySecret(String(body.password ?? ''), u?.password_hash);
    if (!u || !ok || !u.active) {
      limiter.fail(key);
      fail(401, 'Benutzername oder Passwort stimmt nicht. Neu im Team? Dann aktiviere zuerst dein Konto.');
    }
    limiter.reset(key);
    startSession(req, res, u.id);
    return { user: publicUser(u), xp: xpOf(u.id).total };
  });

  on('POST', '/api/activate', 'public', async ({ req, res, body }) => {
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const key = `activate:${username}`;
    if (limiter.blocked(key)) fail(429, 'Zu viele Fehlversuche. Warte 10 Minuten und versuch es dann noch einmal.');
    const password = newPassword(body.password);
    const u = one('SELECT * FROM users WHERE username = ?', username);
    const ok = await auth.verifySecret(auth.normalizeCode(body.startCode), u?.start_code_hash);
    if (!u || !ok || !u.active) {
      limiter.fail(key);
      fail(401, 'Benutzername oder Startcode stimmt nicht. Den Startcode bekommst du von deiner Schichtleitung.');
    }
    const hash = await auth.hashSecret(password);
    run('UPDATE users SET password_hash = ?, start_code_hash = NULL WHERE id = ?', hash, u.id);
    run('DELETE FROM sessions WHERE user_id = ?', u.id);
    limiter.reset(key);
    startSession(req, res, u.id);
    return { user: publicUser(u), xp: xpOf(u.id).total };
  });

  on('POST', '/api/logout', 'public', ({ req, res }) => {
    const token = readCookie(req);
    if (token) run('DELETE FROM sessions WHERE token_hash = ?', auth.hashToken(token));
    res.setHeader('Set-Cookie', cookie(req, '', 0));
    return { ok: true };
  });

  on('POST', '/api/me/password', 'user', async ({ req, res, user, body }) => {
    if (!(await auth.verifySecret(String(body.currentPassword ?? ''), user.password_hash))) fail(400, 'Dein aktuelles Passwort stimmt nicht.');
    const hash = await auth.hashSecret(newPassword(body.newPassword));
    run('UPDATE users SET password_hash = ? WHERE id = ?', hash, user.id);
    run('DELETE FROM sessions WHERE user_id = ?', user.id); // meldet alle anderen Geräte ab
    startSession(req, res, user.id);
    return { ok: true };
  });

  // ---- Heute ----
  on('GET', '/api/home', 'user', ({ user }) => {
    const n = now();
    const today = n.slice(0, 10);
    const mine = 'SELECT s.* FROM shifts s JOIN shift_members m ON m.shift_id = s.id WHERE m.user_id = ?';
    const current = one(`${mine} AND s.starts_at <= ? AND s.ends_at > ? ORDER BY s.starts_at LIMIT 1`, user.id, t.addMinutes(n, EARLY_MINUTES), n);
    // Ohne laufende Schicht: die letzte eigene, noch ungeprüfte Schicht (abhaken geht noch)
    const recent = current
      ? null
      : one(
          `${mine} AND s.ends_at <= ? AND s.ends_at > ?
           AND NOT EXISTS (SELECT 1 FROM handover_checks h WHERE h.shift_id = s.id) ORDER BY s.ends_at DESC LIMIT 1`,
          user.id, n, t.addMinutes(n, -12 * 60),
        );
    const upcoming = all(`${mine} AND s.starts_at > ? ORDER BY s.starts_at LIMIT 4`, user.id, n)
      .filter((s) => s.id !== current?.id)
      .slice(0, 3);

    // Übergaben, die diese Person als Folgeschicht prüfen soll
    const checks = new Map();
    const ownRecent = all(
      `${mine} AND s.starts_at <= ? AND s.starts_at >= ? ORDER BY s.starts_at DESC`,
      user.id, t.addMinutes(n, EARLY_MINUTES), t.addMinutes(n, -7 * 1440),
    );
    for (const b of ownRecent) {
      for (const a of prevShifts(b.starts_at)) {
        if (!checks.has(a.id) && !checkBlocker(user, a)) checks.set(a.id, summary(a, user));
      }
    }

    return {
      now: n,
      current: current ? shiftDetail(current, user) : null,
      recent: recent ? shiftDetail(recent, user) : null,
      upcoming: upcoming.map((s) => summary(s, user)),
      checks: [...checks.values()],
      feedback: feedbackFor(user.id, 3, t.addMinutes(n, -14 * 1440)),
      today: all('SELECT * FROM shifts WHERE starts_at < ? AND ends_at > ? ORDER BY starts_at', `${t.addDays(today, 1)}T00:00`, `${today}T00:00`)
        .map((s) => summary(s, user)),
      events: all('SELECT * FROM events WHERE date >= ? AND date <= ? ORDER BY date, time LIMIT 4', today, t.addDays(today, 14)),
      xp: xpOf(user.id),
      hours: hoursOf(user.id),
      openIdeas: user.role === 'lead' ? one(`SELECT COUNT(*) AS c FROM ideas WHERE status = 'open'`).c : 0,
    };
  });

  // ---- Kalender und Schichtplan ----
  on('GET', '/api/calendar', 'user', ({ url, user }) => {
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (!t.isValidDate(from) || !t.isValidDate(to) || to < from || t.minutesBetween(`${from}T00:00`, `${to}T00:00`) > 62 * 1440) {
      fail(400, 'Ungültiger Zeitraum.');
    }
    return {
      shifts: all('SELECT * FROM shifts WHERE starts_at >= ? AND starts_at < ? ORDER BY starts_at', `${from}T00:00`, `${t.addDays(to, 1)}T00:00`)
        .map((s) => summary(s, user)),
      events: all('SELECT * FROM events WHERE date >= ? AND date <= ? ORDER BY date, time', from, to),
    };
  });

  function readShift(body) {
    const title = text(body.title, 'Bezeichnung', { max: 40 });
    if (!t.isValidDate(body.date)) fail(400, 'Bitte ein gültiges Datum wählen.');
    if (!t.isValidTime(body.start) || !t.isValidTime(body.end)) fail(400, 'Bitte Beginn und Ende als Uhrzeit angeben.');
    if (body.start === body.end) fail(400, 'Beginn und Ende dürfen nicht gleich sein.');
    const startsAt = `${body.date}T${body.start}`;
    // Ende vor Beginn heißt: Die Schicht geht über Mitternacht.
    const endsAt = body.end > body.start ? `${body.date}T${body.end}` : `${t.addDays(body.date, 1)}T${body.end}`;
    const memberIds = [...new Set((Array.isArray(body.memberIds) ? body.memberIds : []).map(Number))];
    for (const id of memberIds) {
      if (!one('SELECT 1 AS x FROM users WHERE id = ? AND active = 1', id)) fail(400, 'Eine ausgewählte Person gibt es nicht oder sie ist deaktiviert.');
    }
    return { title, startsAt, endsAt, memberIds };
  }

  on('GET', '/api/shifts/:id', 'user', ({ id, user }) => shiftDetail(getShift(id), user));

  on('POST', '/api/shifts', 'lead', ({ body }) => {
    const s = readShift(body);
    const id = tx(() => {
      const shiftId = insert('INSERT INTO shifts (title, starts_at, ends_at) VALUES (?, ?, ?)', s.title, s.startsAt, s.endsAt);
      for (const userId of s.memberIds) run('INSERT INTO shift_members (shift_id, user_id) VALUES (?, ?)', shiftId, userId);
      for (const st of all('SELECT * FROM standard_tasks WHERE active = 1 ORDER BY id')) {
        run('INSERT INTO tasks (shift_id, title, xp, standard_task_id) VALUES (?, ?, ?, ?)', shiftId, st.title, st.xp, st.id);
      }
      return shiftId;
    });
    return { id };
  });

  on('PUT', '/api/shifts/:id', 'lead', ({ id, body }) => {
    const shift = getShift(id);
    if (checkOf(shift.id)) fail(409, CHECKED);
    const s = readShift(body);
    tx(() => {
      run('UPDATE shifts SET title = ?, starts_at = ?, ends_at = ? WHERE id = ?', s.title, s.startsAt, s.endsAt, shift.id);
      run('DELETE FROM shift_members WHERE shift_id = ?', shift.id);
      for (const userId of s.memberIds) run('INSERT INTO shift_members (shift_id, user_id) VALUES (?, ?)', shift.id, userId);
      // Aufgaben von Personen, die nicht mehr eingeteilt sind, werden zu Aufgaben für alle
      run(
        `UPDATE tasks SET assignee_id = NULL WHERE shift_id = ? AND assignee_id IS NOT NULL
         AND assignee_id NOT IN (SELECT user_id FROM shift_members WHERE shift_id = ?)`,
        shift.id, shift.id,
      );
    });
    return { id: shift.id };
  });

  on('DELETE', '/api/shifts/:id', 'lead', ({ id }) => {
    getShift(id);
    run('DELETE FROM shifts WHERE id = ?', id);
    return { ok: true };
  });

  // ---- Aufgaben ----
  function readTask(body, shiftId) {
    const title = text(body.title, 'Aufgabe', { max: 80 });
    const xp = wholeNumber(body.xp, 'XP', 0, 500);
    const assigneeId = body.assigneeId === null || body.assigneeId === undefined || body.assigneeId === '' ? null : Number(body.assigneeId);
    if (assigneeId !== null && !isMember(shiftId, assigneeId)) fail(400, 'Die Person ist in dieser Schicht nicht eingeteilt.');
    return { title, xp, assigneeId };
  }
  const getTask = (id) => one('SELECT * FROM tasks WHERE id = ?', id) ?? fail(404, 'Diese Aufgabe gibt es nicht (mehr).');

  on('POST', '/api/shifts/:id/tasks', 'lead', ({ id, body }) => {
    const shift = getShift(id);
    if (checkOf(shift.id)) fail(409, CHECKED);
    const v = readTask(body, shift.id);
    return { id: insert('INSERT INTO tasks (shift_id, title, xp, assignee_id) VALUES (?, ?, ?, ?)', shift.id, v.title, v.xp, v.assigneeId) };
  });

  on('PUT', '/api/tasks/:id', 'lead', ({ id, body }) => {
    const task = getTask(id);
    if (checkOf(task.shift_id)) fail(409, CHECKED);
    const v = readTask(body, task.shift_id);
    run('UPDATE tasks SET title = ?, xp = ?, assignee_id = ? WHERE id = ?', v.title, v.xp, v.assigneeId, task.id);
    return { id: task.id };
  });

  on('DELETE', '/api/tasks/:id', 'lead', ({ id }) => {
    const task = getTask(id);
    if (checkOf(task.shift_id)) fail(409, CHECKED);
    run('DELETE FROM tasks WHERE id = ?', task.id);
    return { ok: true };
  });

  on('POST', '/api/tasks/:id/toggle', 'user', ({ id, user, body }) => {
    const task = getTask(id);
    const shift = getShift(task.shift_id);
    const blocked = toggleBlocker(user, shift, task, { checked: !!checkOf(shift.id), member: isMember(shift.id, user.id) });
    if (blocked) fail(...blocked);
    if (body.done === true && !task.done_by) run('UPDATE tasks SET done_by = ?, done_at = ? WHERE id = ?', user.id, now(), task.id);
    if (body.done === false && task.done_by === user.id) run('UPDATE tasks SET done_by = NULL, done_at = NULL WHERE id = ?', task.id);
    return { shift: shiftDetail(shift, user), xp: xpOf(user.id) };
  });

  // ---- Übergabe prüfen und bewerten ----
  on('POST', '/api/shifts/:id/check', 'user', ({ id, user, body }) => {
    const shift = getShift(id);
    const blocked = checkBlocker(user, shift);
    if (blocked) fail(...blocked);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(400, 'Bitte vergib 1 bis 5 Sterne.');
    const comment = text(body.comment, 'Feedback', { max: 500, required: false });
    const items = new Map((Array.isArray(body.items) ? body.items : []).map((item) => [Number(item?.taskId), item]));
    const updates = all('SELECT id, title FROM tasks WHERE shift_id = ? ORDER BY id', shift.id).map((k) => {
      const item = items.get(k.id);
      if (!item || (item.status !== 'ok' && item.status !== 'gap')) fail(400, `Bitte bei „${k.title}“ Passt oder Lücke wählen.`);
      const reason = item.status === 'gap' ? text(item.reason, `Der Grund für die Lücke bei „${k.title}“`, { max: 200 }) : null;
      return [item.status, reason, k.id];
    });
    tx(() => {
      for (const u of updates) run('UPDATE tasks SET check_status = ?, check_reason = ? WHERE id = ?', ...u);
      run(
        'INSERT INTO handover_checks (shift_id, checked_by, rating, comment, created_at) VALUES (?, ?, ?, ?, ?)',
        shift.id, user.id, rating, comment, now(),
      );
    });
    return shiftDetail(shift, user);
  });

  // ---- Termine ----
  on('POST', '/api/events', 'lead', ({ body }) => {
    const title = text(body.title, 'Titel', { max: 60 });
    if (!t.isValidDate(body.date)) fail(400, 'Bitte ein gültiges Datum wählen.');
    const time = body.time ? (t.isValidTime(body.time) ? body.time : fail(400, 'Die Uhrzeit ist ungültig.')) : null;
    const note = text(body.note, 'Notiz', { max: 200, required: false });
    return { id: insert('INSERT INTO events (title, date, time, note) VALUES (?, ?, ?, ?)', title, body.date, time, note) };
  });

  on('DELETE', '/api/events/:id', 'lead', ({ id }) => {
    run('DELETE FROM events WHERE id = ?', id);
    return { ok: true };
  });

  // ---- Ideen ----
  on('GET', '/api/ideas', 'user', () => ({
    ideas: all(
      `SELECT i.*, u.name AS author, d.name AS decider, st.title AS task_title, st.xp AS task_xp
       FROM ideas i JOIN users u ON u.id = i.user_id
       LEFT JOIN users d ON d.id = i.decided_by
       LEFT JOIN standard_tasks st ON st.idea_id = i.id
       ORDER BY i.status = 'open' DESC, i.created_at DESC, i.id DESC`,
    ).map((i) => ({
      id: i.id,
      title: i.title,
      description: i.description,
      status: i.status,
      author: { id: i.user_id, name: i.author },
      createdAt: i.created_at,
      rewardXp: i.reward_xp,
      response: i.response,
      decidedBy: i.decider,
      decidedAt: i.decided_at,
      task: i.task_title ? { title: i.task_title, xp: i.task_xp } : null,
    })),
  }));

  on('POST', '/api/ideas', 'user', ({ user, body }) => {
    const title = text(body.title, 'Deine Idee', { max: 80 });
    const description = text(body.description, 'Die Beschreibung', { max: 500, required: false });
    return { id: insert('INSERT INTO ideas (user_id, title, description, created_at) VALUES (?, ?, ?, ?)', user.id, title, description, now()) };
  });

  on('POST', '/api/ideas/:id/decide', 'lead', ({ id, user, body }) => {
    const idea = one('SELECT * FROM ideas WHERE id = ?', id) ?? fail(404, 'Diese Idee gibt es nicht (mehr).');
    if (idea.status !== 'open') fail(409, 'Über diese Idee wurde schon entschieden.');
    if (body.decision !== 'accepted' && body.decision !== 'rejected') fail(400, 'Bitte annehmen oder ablehnen.');
    const response = text(body.response, 'Die Antwort', { max: 300, required: false });
    let rewardXp = 0;
    let task = null;
    if (body.decision === 'accepted') {
      rewardXp = wholeNumber(body.rewardXp ?? 0, 'XP-Belohnung', 0, 500);
      if (body.standardTask) {
        task = {
          title: text(body.standardTask.title, 'Die Aufgabe', { max: 80 }),
          xp: wholeNumber(body.standardTask.xp, 'XP pro Erledigung', 0, 500),
        };
      }
    }
    const addedToShifts = tx(() => {
      run(
        'UPDATE ideas SET status = ?, reward_xp = ?, response = ?, decided_by = ?, decided_at = ? WHERE id = ?',
        body.decision, rewardXp, response, user.id, now(), idea.id,
      );
      if (!task) return 0;
      task.id = insert('INSERT INTO standard_tasks (title, xp, idea_id) VALUES (?, ?, ?)', task.title, task.xp, idea.id);
      return addToOpenShifts(task);
    });
    return { ok: true, addedToShifts };
  });

  // ---- Standardaufgaben (kommen automatisch in jede neue Schicht) ----
  on('GET', '/api/standard-tasks', 'lead', () => ({
    tasks: all('SELECT id, title, xp FROM standard_tasks WHERE active = 1 ORDER BY id'),
  }));

  on('POST', '/api/standard-tasks', 'lead', ({ body }) => {
    const title = text(body.title, 'Aufgabe', { max: 80 });
    const xp = wholeNumber(body.xp, 'XP', 0, 500);
    return tx(() => {
      const task = { id: insert('INSERT INTO standard_tasks (title, xp) VALUES (?, ?)', title, xp), title, xp };
      return { id: task.id, addedToShifts: addToOpenShifts(task) };
    });
  });

  on('DELETE', '/api/standard-tasks/:id', 'lead', ({ id }) => {
    const st = one('SELECT * FROM standard_tasks WHERE id = ? AND active = 1', id) ?? fail(404, 'Diese Standardaufgabe gibt es nicht (mehr).');
    const removed = tx(() => {
      run('UPDATE standard_tasks SET active = 0 WHERE id = ?', st.id);
      // Aus Schichten, die noch nicht begonnen haben, verschwindet sie wieder (wenn nicht abgehakt)
      return Number(
        run('DELETE FROM tasks WHERE standard_task_id = ? AND done_by IS NULL AND shift_id IN (SELECT id FROM shifts WHERE starts_at > ?)', st.id, now()).changes,
      );
    });
    return { removedFromShifts: removed };
  });

  // ---- Team ----
  on('GET', '/api/users', 'lead', () => ({
    users: all('SELECT id, name, username, role, active, password_hash IS NOT NULL AS activated FROM users ORDER BY active DESC, name').map((u) => ({
      ...u,
      active: u.active === 1,
      activated: u.activated === 1,
    })),
  }));

  on('POST', '/api/users', 'lead', async ({ body }) => {
    const name = text(body.name, 'Name', { max: 40 });
    const username = userName(body.username);
    const role = body.role === 'lead' ? 'lead' : 'staff';
    const startCode = auth.randomCode();
    const codeHash = await auth.hashSecret(auth.normalizeCode(startCode));
    if (one('SELECT 1 AS x FROM users WHERE username = ?', username)) fail(409, 'Diesen Benutzernamen gibt es schon. Bitte einen anderen wählen.');
    const id = insert('INSERT INTO users (name, username, role, start_code_hash, created_at) VALUES (?, ?, ?, ?, ?)', name, username, role, codeHash, now());
    return { id, startCode };
  });

  on('POST', '/api/users/:id/start-code', 'lead', async ({ id, user }) => {
    const target = getUser(id) ?? fail(404, 'Diese Person gibt es nicht.');
    if (target.id === user.id) fail(400, 'Dein eigenes Konto setzt du nicht zurück. Ändere dein Passwort im Profil.');
    const startCode = auth.randomCode();
    const codeHash = await auth.hashSecret(auth.normalizeCode(startCode));
    run('UPDATE users SET password_hash = NULL, start_code_hash = ? WHERE id = ?', codeHash, target.id);
    run('DELETE FROM sessions WHERE user_id = ?', target.id);
    return { startCode };
  });

  on('POST', '/api/users/:id/active', 'lead', ({ id, user, body }) => {
    const target = getUser(id) ?? fail(404, 'Diese Person gibt es nicht.');
    if (target.id === user.id) fail(400, 'Du kannst dich nicht selbst deaktivieren.');
    const active = body.active === true ? 1 : 0;
    run('UPDATE users SET active = ? WHERE id = ?', active, target.id);
    if (!active) run('DELETE FROM sessions WHERE user_id = ?', target.id);
    return { ok: true };
  });

  on('GET', '/api/team/overview', 'lead', () => {
    const n = now();
    const since = t.addMinutes(n, -30 * 1440);
    const rows = all('SELECT id, name, role FROM users WHERE active = 1 ORDER BY name').map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      xp: xpOf(u.id).total,
      done: one('SELECT COUNT(*) AS c FROM tasks WHERE done_by = ? AND done_at >= ?', u.id, since).c,
      gaps: one(
        `SELECT COUNT(*) AS c FROM tasks k JOIN shifts s ON s.id = k.shift_id
         WHERE k.check_status = 'gap' AND s.starts_at >= ? AND (k.done_by = ? OR (k.done_by IS NULL AND k.assignee_id = ?))`,
        since, u.id, u.id,
      ).c,
      shifts: one(
        'SELECT COUNT(*) AS c FROM shifts s JOIN shift_members m ON m.shift_id = s.id WHERE m.user_id = ? AND s.starts_at >= ? AND s.starts_at <= ?',
        u.id, since, n,
      ).c,
      avgRating: (() => {
        const avg = one(
          `SELECT AVG(h.rating) AS a FROM handover_checks h JOIN shift_members m ON m.shift_id = h.shift_id
           JOIN shifts s ON s.id = h.shift_id WHERE m.user_id = ? AND s.starts_at >= ?`,
          u.id, since,
        ).a;
        return avg === null ? null : Math.round(avg * 10) / 10;
      })(),
    }));
    rows.sort((a, b) => b.xp - a.xp);
    return { rows };
  });

  // ---- Profil ----
  on('GET', '/api/me', 'user', ({ user }) => {
    const tasks = all(
      `SELECT k.title, k.xp, k.done_at AS at, k.check_status, k.check_reason FROM tasks k
       WHERE k.done_by = ? ORDER BY k.done_at DESC LIMIT 60`,
      user.id,
    ).map((k) => ({
      kind: 'task',
      title: k.title,
      xp: k.xp,
      at: k.at,
      status: k.check_status === 'ok' ? 'confirmed' : k.check_status === 'gap' ? 'revoked' : 'pending',
      reason: k.check_reason,
    }));
    const ideas = all(
      `SELECT title, reward_xp AS xp, decided_at AS at FROM ideas WHERE user_id = ? AND status = 'accepted' AND reward_xp > 0`,
      user.id,
    ).map((i) => ({ kind: 'idea', title: i.title, xp: i.xp, at: i.at, status: 'confirmed', reason: null }));
    return {
      user: publicUser(user),
      xp: xpOf(user.id),
      hours: hoursOf(user.id),
      history: [...tasks, ...ideas].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60),
      feedback: feedbackFor(user.id, 10),
    };
  });

  // ---------- Anfragen verteilen ----------
  async function handleApi(req, res, url) {
    let route = null;
    let match = null;
    for (const r of routes) {
      if (r.method === req.method && (match = r.re.exec(url.pathname))) {
        route = r;
        break;
      }
    }
    if (!route) {
      if (routes.some((r) => r.re.test(url.pathname))) fail(405, 'Methode nicht erlaubt.');
      fail(404, 'Unbekannte Adresse.');
    }
    const user = sessionUser(req);
    if (route.access !== 'public' && !user) fail(401, 'Bitte melde dich an.');
    if (route.access === 'lead' && user.role !== 'lead') fail(403, 'Das darf nur die Schichtleitung.');
    const body = req.method === 'GET' ? {} : await readJson(req);
    const result = await route.fn({ req, res, url, body, user, id: match[1] ? Number(match[1]) : null });
    sendJson(res, 200, result ?? { ok: true });
  }

  return async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
      else await serveStatic(req, res, url.pathname);
    } catch (err) {
      const known = err instanceof HttpError;
      if (!known) console.error(err);
      if (res.headersSent) return res.end();
      sendJson(res, known ? err.status : 500, { error: known ? err.message : 'Interner Fehler. Bitte versuch es gleich noch einmal.' });
    }
  };
}
