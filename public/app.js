'use strict';
/* Schicht-Coach – Oberfläche ohne Framework.
   Jede Ansicht baut ihr HTML als Text. Klicks laufen über data-action, Formulare über data-form. */

// ---------- HTML sicher bauen: Werte werden immer escaped, außer sie sind selbst html`` ----------
class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function part(value) {
  if (value instanceof Safe) return value.s;
  if (Array.isArray(value)) return value.map(part).join('');
  if (value === null || value === undefined || value === false) return '';
  return String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}
function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += part(v) + strings[i + 1]; });
  return new Safe(out);
}

// ---------- Zustand ----------
const state = {
  team: null, user: null, xp: null, setupNeeded: false,
  authMode: 'login', selectedDay: null, flashTask: null, newCode: null,
};
const isLead = () => state.user && state.user.role === 'lead';

// ---------- Datum und Zeit (Ortszeit des Geräts) ----------
const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const utc = (date) => { const [y, m, d] = date.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const isoDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (date, n) => { const d = utc(date); d.setUTCDate(d.getUTCDate() + n); return isoDate(d); };
const weekStart = (date) => addDays(date, -((utc(date).getUTCDay() + 6) % 7));
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
function today() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
const timeOf = (local) => (local || '').slice(11, 16);
const span = (s) => `${timeOf(s.startsAt)}–${timeOf(s.endsAt)}`;
const isEvening = (s) => Number(s.startsAt.slice(11, 13)) >= 14;
const minutesUntil = (local) => (new Date(local).getTime() - Date.now()) / 60000;
function dayName(date) {
  const t = today();
  const d = date.slice(0, 10);
  if (d === t) return 'heute';
  if (d === addDays(t, 1)) return 'morgen';
  if (d === addDays(t, -1)) return 'gestern';
  const u = utc(d);
  return `${WEEKDAYS[u.getUTCDay()]}, ${u.getUTCDate()}.${u.getUTCMonth() + 1}.`;
}
function longDate(date) { const u = utc(date); return `${WEEKDAYS_LONG[u.getUTCDay()]}, ${u.getUTCDate()}. ${MONTHS[u.getUTCMonth()]}`; }
function duration(minutes) {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} Min.`;
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}
const hoursText = (h) => `${String(h).replace('.', ',')} Std.`;
const joinNames = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} und ${list[list.length - 1]}`);
function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return 'Guten Morgen';
  if (h >= 18) return 'Guten Abend';
  return 'Hallo';
}
const slug = (s) => s.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9._-]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 20);

// ---------- Symbole ----------
const svg = (body, cls = '') => new Safe(`<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`);
const ICON = {
  heute: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  plan: svg('<rect x="3.5" y="5" width="17" height="15" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  ideen: svg('<path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
  team: svg('<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.5-3.6 3.1-6 6.5-6s6 2.4 6.5 6"/><circle cx="17.5" cy="9.5" r="2.5"/><path d="M16.5 14.3c2.7.4 4.5 2.5 5 5.7"/>'),
  profil: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c.7-4.2 3.9-7 8-7s7.3 2.8 8 7"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  star: svg('<path d="M12 3.2l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>', 'star'),
};

// ---------- Server ----------
function silentError() { const e = new Error('abgemeldet'); e.silent = true; return e; }

async function api(method, path, body) {
  const options = { method, credentials: 'same-origin', headers: {} };
  if (method !== 'GET') {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body || {});
  }
  let res;
  try {
    res = await fetch(`/api${path}`, options);
  } catch {
    throw new Error('Keine Verbindung zum Server. Prüf das Netz und versuch es noch einmal.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.user) {
    state.user = null;
    toast('Du bist nicht mehr angemeldet. Bitte melde dich neu an.', true);
    render();
    throw silentError();
  }
  if (!res.ok) throw new Error(data.error || 'Das hat nicht geklappt. Bitte versuch es noch einmal.');
  return data;
}

let toastTimer;
function toast(message, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = isError ? 'show error' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, isError ? 5000 : 2600);
}

// ---------- Bausteine ----------
const field = (label, control, hint) => html`
  <label class="field"><span class="field-label">${label}</span>${control}${hint ? html`<span class="field-hint">${hint}</span>` : ''}</label>`;
const errorSlot = () => html`<p class="form-error" role="alert"></p>`;

function stars(n) {
  return html`<span class="stars-static" role="img" aria-label="${n} von 5 Sternen">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>`;
}

function shiftHero(s) {
  const member = s.isMember !== undefined ? s.isMember : s.mine;
  const others = s.members.filter((m) => m.id !== state.user.id).map((m) => m.name);
  let who;
  if (member) who = others.length ? `Mit ${joinNames(others)}.` : 'Du bist allein eingeteilt.';
  else who = s.members.length ? `Eingeteilt: ${joinNames(s.members.map((m) => m.name))}.` : 'Noch niemand eingeteilt.';
  let when = 'Vorbei.';
  // duration() endet immer auf "Std." oder "Min.", deshalb kein weiterer Punkt
  if (s.state === 'running') when = `Läuft noch ${duration(minutesUntil(s.endsAt))}`;
  if (s.state === 'upcoming') when = minutesUntil(s.startsAt) < 24 * 60 ? `Beginnt in ${duration(minutesUntil(s.startsAt))}` : '';
  const total = s.tasks ? s.tasks.length : s.taskCount;
  const done = s.tasks ? s.tasks.filter((k) => k.doneBy).length : s.doneCount;
  return html`
    <section class="hero ${isEvening(s) ? 'eve' : 'day'}">
      <p class="hero-title">${s.title}, ${dayName(s.startsAt)}</p>
      <p class="hero-time">${span(s)}</p>
      <p class="hero-meta">${when} ${who}</p>
      ${total && s.state === 'upcoming' && !done ? html`<p class="progress-label">${total} Aufgaben geplant</p>` : ''}
      ${total && (s.state !== 'upcoming' || done) ? html`
        <div class="progress" role="progressbar" aria-label="Erledigte Aufgaben" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}">
          <span style="width:${Math.round((done / total) * 100)}%"></span>
        </div>
        <p class="progress-label">${done} von ${total} Aufgaben erledigt</p>` : ''}
    </section>`;
}

function assigneeSelect(s, selectedId) {
  return html`<select name="assigneeId">
    <option value="">Alle in der Schicht</option>
    ${s.members.map((m) => html`<option value="${m.id}" ${m.id === selectedId ? html`selected` : ''}>${m.name}</option>`)}
  </select>`;
}

function taskEditor(k, s) {
  return html`
    <details class="task-edit">
      <summary>Bearbeiten</summary>
      <form data-form="task-edit" data-id="${k.id}" class="stack">
        ${field('Aufgabe', html`<input name="title" required maxlength="80" value="${k.title}">`)}
        <div class="two">
          ${field('XP', html`<input name="xp" type="number" inputmode="numeric" min="0" max="500" required value="${k.xp}">`)}
          ${field('Für', assigneeSelect(s, k.assignee ? k.assignee.id : null))}
        </div>
        ${errorSlot()}
        <div class="row">
          <button class="btn primary small" type="submit">Speichern</button>
          <button class="btn danger small" type="button" data-action="delete-task" data-id="${k.id}">Aufgabe löschen</button>
        </div>
      </form>
    </details>`;
}

function taskRow(k, s) {
  const done = !!k.doneBy;
  const cls = ['task', done && 'is-done', state.flashTask === k.id && 'just-done'].filter(Boolean).join(' ');
  const tick = k.canToggle
    ? html`<button class="tick" type="button" data-action="toggle" data-id="${k.id}" data-done="${done ? '0' : '1'}"
        aria-pressed="${done ? 'true' : 'false'}" aria-label="${done ? `${k.title}: erledigt. Tippen nimmt das Häkchen zurück.` : `${k.title} abhaken`}">${ICON.check}</button>`
    : html`<span class="tick locked" aria-hidden="true">${ICON.check}</span>`;
  return html`
    <li class="${cls}">
      ${tick}
      <div class="task-body">
        ${k.canToggle ? '' : html`<span class="sr">${done ? 'Erledigt:' : 'Offen:'}</span>`}
        <span class="task-title">${k.title}</span>
        ${done ? html`<span class="tape">${k.doneBy.name}, ${timeOf(k.doneAt)}</span>` : ''}
        ${k.checkStatus === 'ok' ? html`<span class="verdict ok">Von der Folgeschicht bestätigt</span>` : ''}
        ${k.checkStatus === 'gap' ? html`<span class="verdict gap">Lücke: ${k.checkReason}</span>` : ''}
      </div>
      <span class="task-xp${k.checkStatus === 'gap' && done ? ' struck' : ''}">${k.xp} XP</span>
      ${isLead() && s.canEdit ? taskEditor(k, s) : ''}
    </li>`;
}

// Aufgaben gruppiert: erst die eigenen, dann die für alle, dann die der anderen
function ticket(s) {
  const me = state.user.id;
  const groups = [];
  if (s.isMember) groups.push(['Deine Aufgaben', s.tasks.filter((k) => k.assignee && k.assignee.id === me), 'Dir ist nichts Eigenes zugeteilt.']);
  groups.push(['Für alle in der Schicht', s.tasks.filter((k) => !k.assignee), null]);
  const others = new Map();
  for (const k of s.tasks) {
    if (k.assignee && k.assignee.id !== me) {
      if (!others.has(k.assignee.name)) others.set(k.assignee.name, []);
      others.get(k.assignee.name).push(k);
    }
  }
  for (const [name, list] of others) groups.push([name, list, null]);
  if (!s.tasks.length) {
    return html`<section class="ticket"><p class="ticket-empty">Für diese Schicht gibt es noch keine Aufgaben.</p></section>`;
  }
  return html`
    <section class="ticket" aria-label="Aufgaben">
      ${groups.filter(([, list, emptyText]) => list.length || emptyText).map(([title, list, emptyText]) => html`
        <h2 class="ticket-head">${title}</h2>
        ${list.length ? html`<ul class="tasks">${list.map((k) => taskRow(k, s))}</ul>` : html`<p class="ticket-empty">${emptyText}</p>`}`)}
    </section>`;
}

function shiftRow(s, { withDate = false } = {}) {
  const me = state.user.id;
  const who = s.members.length ? joinNames(s.members.map((m) => (m.id === me ? 'du' : m.name))) : 'Noch niemand eingeteilt';
  return html`
    <a class="shift-row ${isEvening(s) ? 'eve' : 'day'}${s.mine ? ' mine' : ''}" href="#/schicht/${s.id}">
      <span class="row-time">${span(s)}</span>
      <span class="row-title">${s.title}${withDate ? `, ${dayName(s.startsAt)}` : ''}</span>
      <span class="row-sub">${who}</span>
      <span class="row-sub">${s.taskCount ? `${s.doneCount} von ${s.taskCount} erledigt` : 'Keine Aufgaben'}${s.rating ? html`, Übergabe ${stars(s.rating)}` : ''}</span>
    </a>`;
}

function eventRow(e, { withDate = false } = {}) {
  return html`
    <div class="event-row">
      <span class="row-time">${e.time || 'ganztags'}</span>
      <span class="row-title">${e.title}${withDate ? `, ${dayName(e.date)}` : ''}</span>
      ${e.note ? html`<span class="row-sub">${e.note}</span>` : ''}
      ${isLead() && !withDate ? html`<span><button class="link danger" type="button" data-action="delete-event" data-id="${e.id}">Termin löschen</button></span>` : ''}
    </div>`;
}

function feedbackItem(f) {
  return html`
    <article class="feedback">
      <p class="feedback-head"><a href="#/schicht/${f.shiftId}">${f.shift.title}, ${dayName(f.shift.startsAt)}</a> ${stars(f.rating)}</p>
      ${f.comment
        ? html`<blockquote><p>${f.comment}</p><footer>${f.checkedBy}</footer></blockquote>`
        : html`<p class="feedback-by">Geprüft von ${f.checkedBy}</p>`}
      ${f.gaps.length ? html`<ul class="gaps">${f.gaps.map((g) => html`<li class="${g.mine ? 'mine' : ''}">${g.title}: ${g.reason}${g.mine ? ' (deine Aufgabe)' : ''}</li>`)}</ul>` : ''}
    </article>`;
}

// ---------- Anmelden, Konto aktivieren, Team einrichten ----------
const loginForm = () => html`
  <form data-form="login" class="stack">
    <h1>Anmelden</h1>
    ${field('Benutzername', html`<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>`)}
    ${field('Passwort', html`<input name="password" type="password" autocomplete="current-password" required>`)}
    ${errorSlot()}
    <button class="btn primary wide" type="submit">Anmelden</button>
    <p class="switch">Neu im Team? <button type="button" class="link" data-action="auth-mode" data-mode="activate">Konto aktivieren</button></p>
  </form>`;

const activateForm = () => html`
  <form data-form="activate" class="stack">
    <h1>Konto aktivieren</h1>
    <p>Benutzername und Startcode bekommst du von deiner Schichtleitung. Danach legst du dein eigenes Passwort fest, das nur du kennst.</p>
    ${field('Benutzername', html`<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>`)}
    ${field('Startcode', html`<input name="startCode" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required placeholder="z. B. K7PQ-4XZ2">`)}
    ${field('Dein neues Passwort', html`<input name="password" type="password" autocomplete="new-password" minlength="8" required>`, 'Mindestens 8 Zeichen.')}
    ${field('Passwort wiederholen', html`<input name="password2" type="password" autocomplete="new-password" minlength="8" required>`)}
    ${errorSlot()}
    <button class="btn primary wide" type="submit">Konto aktivieren</button>
    <p class="switch">Schon aktiviert? <button type="button" class="link" data-action="auth-mode" data-mode="login">Anmelden</button></p>
  </form>`;

const setupForm = () => html`
  <form data-form="setup" class="stack">
    <h1>Team einrichten</h1>
    <p>Du richtest den Schicht-Coach für dein Team ein und wirst die erste Schichtleitung. Den Einrichtungscode zeigt das Fenster, in dem der Server läuft.</p>
    ${field('Einrichtungscode', html`<input name="setupCode" autocomplete="off" autocapitalize="characters" spellcheck="false" required>`)}
    ${field('Name des Ladens oder Teams', html`<input name="teamName" maxlength="40" required placeholder="z. B. Nudelladen">`)}
    ${field('Dein Name', html`<input name="name" maxlength="40" required autocomplete="given-name">`)}
    ${field('Dein Benutzername', html`<input name="username" maxlength="20" required autocapitalize="none" spellcheck="false" autocomplete="username">`, 'Damit meldest du dich an. 3 bis 20 Zeichen: a–z, 0–9, Punkt oder Minus.')}
    ${field('Passwort', html`<input name="password" type="password" autocomplete="new-password" minlength="8" required>`, 'Mindestens 8 Zeichen.')}
    ${field('Passwort wiederholen', html`<input name="password2" type="password" autocomplete="new-password" minlength="8" required>`)}
    ${errorSlot()}
    <button class="btn primary wide" type="submit">Team einrichten</button>
  </form>`;

function renderAuth() {
  const mode = state.setupNeeded ? 'setup' : state.authMode;
  document.getElementById('app').innerHTML = String(html`
    <main class="auth">
      <header class="auth-brand">
        <p class="brand">Schicht-Coach</p>
        ${state.team ? html`<p class="tape">${state.team.name}</p>` : ''}
        <p class="auth-lead">Schichtplan, Aufgaben und Übergabe für dein Team.</p>
      </header>
      ${mode === 'setup' ? setupForm() : mode === 'activate' ? activateForm() : loginForm()}
    </main>`);
}

function signedIn(result) {
  state.user = result.user;
  state.xp = result.xp;
  if (result.team) state.team = result.team;
  state.setupNeeded = false;
  state.authMode = 'login';
  renderShell();
  if (location.hash !== '#/heute') location.hash = '#/heute';
  else render();
}

// ---------- Rahmen mit Kopfzeile und Tabs ----------
function renderShell() {
  const tabs = [['heute', 'Heute'], ['plan', 'Plan'], ['ideen', 'Ideen']];
  if (isLead()) tabs.push(['team', 'Team']);
  tabs.push(['profil', 'Profil']);
  document.getElementById('app').innerHTML = String(html`
    <header class="topbar">
      <a class="topbar-team" href="#/heute">${state.team ? state.team.name : 'Schicht-Coach'}</a>
      <a class="topbar-xp" href="#/profil" aria-label="Deine XP, zum Profil"><span data-xp>${state.xp === null ? 0 : state.xp}</span> <span class="unit">XP</span></a>
    </header>
    <main id="main" tabindex="-1"></main>
    <nav class="tabbar" aria-label="Hauptmenü">
      ${tabs.map(([key, label]) => html`<a href="#/${key}" data-tab="${key}">${ICON[key]}<span>${label}</span></a>`)}
    </nav>`);
}

function markTab(key) {
  document.querySelectorAll('.tabbar a').forEach((a) => {
    if (a.dataset.tab === key) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function setXp(value) {
  const old = state.xp;
  state.xp = value;
  const el = document.querySelector('[data-xp]');
  if (!el) return;
  el.textContent = value;
  if (old !== null && value > old) {
    const box = el.parentElement;
    box.classList.remove('bump');
    void box.offsetWidth; // Animation neu starten
    box.classList.add('bump');
  }
}

// ---------- Ansichten ----------
async function viewHeute() {
  const d = await api('GET', '/home');
  setXp(d.xp.total);
  const focus = d.current || d.recent;
  const next = !focus && d.upcoming.length ? d.upcoming[0] : null;
  const heroId = (focus || next || {}).id;

  const coming = [
    ...d.upcoming.filter((s) => s.id !== heroId).map((s) => ({ at: s.startsAt, node: shiftRow(s, { withDate: true }) })),
    ...d.events.map((e) => ({ at: `${e.date}T${e.time || '00:00'}`, node: eventRow(e, { withDate: true }) })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const todayShifts = d.today.filter((s) => s.id !== heroId);

  return html`
    <h1 class="greeting">${greeting()}, ${state.user.name}</h1>
    ${d.checks.map((s) => html`
      <a class="callout" href="#/pruefen/${s.id}">
        <strong>Übergabe prüfen</strong>
        <span>${s.title} von ${dayName(s.startsAt)}, ${span(s)}. Schau nach, ob alles erledigt ist, und gib der Schicht Feedback.</span>
      </a>`)}
    ${isLead() && d.openIdeas ? html`
      <a class="callout quiet" href="#/ideen">
        <strong>${d.openIdeas === 1 ? '1 Idee wartet' : `${d.openIdeas} Ideen warten`} auf deine Entscheidung</strong>
        <span>Annehmen, ablehnen oder als Aufgabe für alle übernehmen.</span>
      </a>` : ''}
    ${focus ? html`
      ${shiftHero(focus)}
      ${d.recent ? html`<p class="note">Deine letzte Schicht ist vorbei. Abhaken geht noch, bis die Folgeschicht die Übergabe prüft.</p>` : ''}
      ${ticket(focus)}` : ''}
    ${next ? html`
      ${shiftHero(next)}
      <p class="note">Abhaken geht ab einer Stunde vor Schichtbeginn. <a href="#/schicht/${next.id}">Aufgaben schon ansehen</a></p>` : ''}
    ${!focus && !next ? html`
      <div class="empty"><p>Du bist gerade für keine Schicht eingeteilt.</p><a class="btn" href="#/plan">Zum Plan</a></div>` : ''}
    ${d.feedback.length ? html`
      <section class="block"><h2>Feedback zu deinen Schichten</h2>${d.feedback.map(feedbackItem)}</section>` : ''}
    ${todayShifts.length ? html`
      <section class="block"><h2>Heute im Laden</h2>${todayShifts.map((s) => shiftRow(s))}</section>` : ''}
    <section class="block">
      <h2>Demnächst</h2>
      ${coming.length ? coming.map((x) => x.node) : html`<p class="empty-line">Sonst ist nichts geplant.</p>`}
      <p class="hours-line">Für dich geplant: diese Woche ${hoursText(d.hours.week)}, diesen Monat ${hoursText(d.hours.month)}.</p>
    </section>`;
}

async function viewPlan(r) {
  const now = today();
  const selected = isDate(r.arg) ? r.arg : state.selectedDay || now;
  state.selectedDay = selected;
  const first = `${selected.slice(0, 8)}01`;
  const [year, month] = first.split('-').map(Number);
  const nextMonth = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
  const prevMonth = month === 1 ? `${year - 1}-12-01` : `${year}-${pad(month - 1)}-01`;
  const gridStart = weekStart(first);
  const gridEnd = addDays(weekStart(addDays(nextMonth, -1)), 6);
  const d = await api('GET', `/calendar?from=${gridStart}&to=${gridEnd}`);

  const byDay = {};
  const slot = (day) => (byDay[day] = byDay[day] || { shifts: [], events: [] });
  d.shifts.forEach((s) => slot(s.startsAt.slice(0, 10)).shifts.push(s));
  d.events.forEach((e) => slot(e.date).events.push(e));
  const days = [];
  for (let day = gridStart; day <= gridEnd; day = addDays(day, 1)) days.push(day);
  const chosen = byDay[selected] || { shifts: [], events: [] };

  return html`
    <div class="cal-head">
      <h1>${MONTHS[month - 1]} ${year}</h1>
      <div class="cal-nav">
        <a class="icon-btn" href="#/plan/${prevMonth}" aria-label="Voriger Monat">‹</a>
        <a class="btn small ghost" href="#/plan/${now}">Heute</a>
        <a class="icon-btn" href="#/plan/${nextMonth}" aria-label="Nächster Monat">›</a>
      </div>
    </div>
    <div class="cal">
      ${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => html`<span class="cal-wd" aria-hidden="true">${w}</span>`)}
      ${days.map((day) => {
        const info = byDay[day] || { shifts: [], events: [] };
        const mine = info.shifts.some((s) => s.mine);
        const cls = ['cal-day', day.slice(0, 7) !== first.slice(0, 7) && 'out', day === now && 'today'].filter(Boolean).join(' ');
        const label = [
          longDate(day),
          info.shifts.length ? `${info.shifts.length} ${info.shifts.length === 1 ? 'Schicht' : 'Schichten'}` : 'keine Schicht',
          mine ? 'du arbeitest' : '',
          info.events.length ? `${info.events.length} ${info.events.length === 1 ? 'Termin' : 'Termine'}` : '',
        ].filter(Boolean).join(', ');
        return html`
          <a class="${cls}" href="#/plan/${day}" aria-label="${label}" ${day === selected ? html`aria-current="true"` : ''}>
            <span class="num">${Number(day.slice(8))}</span>
            <span class="marks">
              ${info.shifts.map((s) => html`<i class="mark ${isEvening(s) ? 'eve' : 'day'}${s.mine ? ' mine' : ''}"></i>`)}
              ${info.events.length ? html`<i class="dot"></i>` : ''}
            </span>
          </a>`;
      })}
    </div>
    <p class="legend">
      <span><i class="mark day mine"></i>deine Schicht tagsüber</span>
      <span><i class="mark eve mine"></i>deine Schicht abends</span>
      <span><i class="mark"></i>andere</span>
      <span><i class="dot"></i>Termin</span>
    </p>
    <section class="day">
      <h2>${longDate(selected)}</h2>
      ${isLead() ? html`
        <div class="row">
          <a class="btn small" href="#/schicht-neu?date=${selected}">Schicht anlegen</a>
          <a class="btn small ghost" href="#/termin-neu?date=${selected}">Termin anlegen</a>
        </div>` : ''}
      ${chosen.events.map((e) => eventRow(e))}
      ${chosen.shifts.map((s) => shiftRow(s))}
      ${!chosen.shifts.length && !chosen.events.length ? html`<p class="empty-line">An diesem Tag ist nichts geplant.</p>` : ''}
    </section>`;
}

async function viewSchicht(r) {
  if (r.arg2 === 'bearbeiten') return viewShiftForm(r);
  const s = await api('GET', `/shifts/${r.arg}`);
  return html`
    <a class="back" href="#/plan/${s.startsAt.slice(0, 10)}">Zum Plan</a>
    ${shiftHero(s)}
    ${s.canCheck ? html`
      <a class="callout" href="#/pruefen/${s.id}" style="margin-top:18px">
        <strong>Übergabe prüfen</strong>
        <span>Die Schicht ist vorbei. Schau nach, ob alles erledigt ist, und gib Feedback.</span>
      </a>` : ''}
    ${s.check ? html`
      <section class="block">
        <h2>Übergabe geprüft</h2>
        <p>${stars(s.check.rating)} von ${s.check.checkedBy.name}</p>
        ${s.check.comment ? html`<blockquote><p>${s.check.comment}</p></blockquote>` : ''}
      </section>` : s.state === 'ended' ? html`<p class="note" style="margin-top:14px">Die Übergabe ist noch nicht geprüft.</p>` : ''}
    ${ticket(s)}
    ${isLead() && s.canEdit ? html`
      <form data-form="task-add" data-shift="${s.id}" class="add-task stack">
        <h2>Aufgabe hinzufügen</h2>
        ${field('Aufgabe', html`<input name="title" required maxlength="80" placeholder="z. B. Saucen auffüllen">`)}
        <div class="two">
          ${field('XP', html`<input name="xp" type="number" inputmode="numeric" min="0" max="500" required value="10">`)}
          ${field('Für', assigneeSelect(s, null))}
        </div>
        ${errorSlot()}
        <button class="btn primary" type="submit">Aufgabe hinzufügen</button>
      </form>
      <div class="row"><a class="btn ghost" href="#/schicht/${s.id}/bearbeiten">Schicht bearbeiten</a></div>` : ''}
    ${isLead() && !s.canEdit ? html`
      <div class="row"><button class="btn danger small" type="button" data-action="delete-shift" data-id="${s.id}" data-date="${s.startsAt.slice(0, 10)}">Schicht löschen</button></div>` : ''}`;
}

async function viewShiftForm(r) {
  const editing = r.name === 'schicht';
  const [{ users }, shift] = await Promise.all([api('GET', '/users'), editing ? api('GET', `/shifts/${r.arg}`) : null]);
  const date = isDate(r.query.get('date')) ? r.query.get('date') : today();
  const v = shift
    ? { title: shift.title, date: shift.startsAt.slice(0, 10), start: timeOf(shift.startsAt), end: timeOf(shift.endsAt), members: shift.members.map((m) => m.id) }
    : { title: 'Frühschicht', date, start: '10:00', end: '16:00', members: [] };
  return html`
    <a class="back" href="${shift ? `#/schicht/${shift.id}` : `#/plan/${v.date}`}">Zurück</a>
    <h1>${shift ? 'Schicht bearbeiten' : 'Schicht anlegen'}</h1>
    <form data-form="shift" data-id="${shift ? shift.id : ''}" class="stack">
      ${field('Bezeichnung', html`<input name="title" required maxlength="40" value="${v.title}" list="shift-titles">`)}
      <datalist id="shift-titles"><option value="Frühschicht"><option value="Mittagsschicht"><option value="Spätschicht"></datalist>
      ${field('Datum', html`<input type="date" name="date" required value="${v.date}">`)}
      <div class="two">
        ${field('Beginn', html`<input type="time" name="start" required value="${v.start}">`)}
        ${field('Ende', html`<input type="time" name="end" required value="${v.end}">`)}
      </div>
      <p class="hint">Endet die Schicht nach Mitternacht, trag einfach die Uhrzeit ein. Sie zählt dann bis zum nächsten Tag.</p>
      <fieldset>
        <legend>Wer arbeitet?</legend>
        <div class="people">
          ${users.filter((u) => u.active).map((u) => html`
            <label class="person"><input type="checkbox" name="members" value="${u.id}" ${v.members.includes(u.id) ? html`checked` : ''}> ${u.name}</label>`)}
        </div>
      </fieldset>
      ${shift ? '' : html`<p class="hint">Die Standardaufgaben kommen automatisch dazu. Weitere Aufgaben legst du danach in der Schicht an.</p>`}
      ${errorSlot()}
      <button class="btn primary wide" type="submit">${shift ? 'Änderungen speichern' : 'Schicht anlegen'}</button>
    </form>
    ${shift ? html`<div class="row"><button class="btn danger small" type="button" data-action="delete-shift" data-id="${shift.id}" data-date="${shift.startsAt.slice(0, 10)}">Schicht löschen</button></div>` : ''}`;
}

function viewEventForm(r) {
  const date = isDate(r.query.get('date')) ? r.query.get('date') : today();
  return html`
    <a class="back" href="#/plan/${date}">Zurück</a>
    <h1>Termin anlegen</h1>
    <form data-form="event" class="stack">
      ${field('Was?', html`<input name="title" required maxlength="60" placeholder="z. B. Teambesprechung">`)}
      <div class="two">
        ${field('Datum', html`<input type="date" name="date" required value="${date}">`)}
        ${field('Uhrzeit (optional)', html`<input type="time" name="time">`)}
      </div>
      ${field('Notiz (optional)', html`<input name="note" maxlength="200">`)}
      ${errorSlot()}
      <button class="btn primary wide" type="submit">Termin anlegen</button>
    </form>`;
}

const REASONS = ['nicht erledigt', 'nur halb erledigt', 'nicht sauber'];

async function viewPruefen(r) {
  const s = await api('GET', `/shifts/${r.arg}`);
  const back = html`<a class="back" href="#/schicht/${s.id}">Zur Schicht</a>`;
  if (s.check) return html`${back}<h1>Übergabe prüfen</h1><p>Diese Übergabe hat ${s.check.checkedBy.name} schon geprüft.</p>`;
  if (!s.canCheck) {
    return html`${back}<h1>Übergabe prüfen</h1>
      <p>Prüfen kann, wer in der direkt folgenden Schicht arbeitet, sobald diese Schicht vorbei ist. Die Schichtleitung kann jede beendete Schicht prüfen.</p>`;
  }
  return html`
    ${back}
    <h1>Übergabe prüfen</h1>
    <p>${s.title}, ${dayName(s.startsAt)}, ${span(s)}. Gearbeitet ${s.members.length === 1 ? 'hat' : 'haben'} ${joinNames(s.members.map((m) => m.name)) || 'niemand'}.</p>
    <p class="note">Geh die Aufgaben durch. Passt etwas nicht, wähl „Lücke“ und schreib kurz, was fehlt. Bei einer Lücke bekommt die Person für diese Aufgabe keine XP.</p>
    <form data-form="check" data-id="${s.id}">
      <section class="ticket">
        ${s.tasks.length ? html`<ul class="tasks">
          ${s.tasks.map((k) => html`
            <li class="check-item" data-task="${k.id}">
              <div class="check-task"><span>${k.title}</span><span class="task-xp">${k.xp} XP</span></div>
              <p class="check-who">${k.doneBy ? `Abgehakt von ${k.doneBy.name}, ${timeOf(k.doneAt)}` : k.assignee ? `Nicht abgehakt, zuständig: ${k.assignee.name}` : 'Nicht abgehakt, Aufgabe für alle'}</p>
              <div class="seg" role="radiogroup" aria-label="${k.title}">
                <label><input type="radio" name="s${k.id}" value="ok" ${k.doneBy ? html`checked` : ''}>Passt</label>
                <label><input type="radio" name="s${k.id}" value="gap" ${k.doneBy ? '' : html`checked`}>Lücke</label>
              </div>
              <div class="reason">
                <div class="chips">${REASONS.map((x) => html`<button type="button" class="chip" data-action="reason" data-target="r${k.id}" data-value="${x}">${x}</button>`)}</div>
                <input id="r${k.id}" name="r${k.id}" maxlength="200" placeholder="Was fehlt?" aria-label="Grund für die Lücke bei ${k.title}" value="${k.doneBy ? '' : 'nicht erledigt'}">
              </div>
            </li>`)}
        </ul>` : html`<p class="ticket-empty">Diese Schicht hatte keine Aufgaben. Du kannst trotzdem bewerten.</p>`}
      </section>
      <fieldset>
        <legend>Wie war die Übergabe insgesamt?</legend>
        <div class="stars">
          ${[1, 2, 3, 4, 5].map((n) => html`<label><input type="radio" name="rating" value="${n}" required><span class="sr">${n} von 5 Sternen</span>${ICON.star}</label>`)}
        </div>
      </fieldset>
      ${field('Feedback an die Schicht (optional)', html`<textarea name="comment" maxlength="500" rows="3" placeholder="Was lief gut? Was soll beim nächsten Mal anders laufen?"></textarea>`, 'Dein Name steht beim Feedback.')}
      ${errorSlot()}
      <button class="btn primary wide" type="submit">Prüfung abschicken</button>
    </form>`;
}

async function viewIdeen() {
  const { ideas } = await api('GET', '/ideas');
  const open = ideas.filter((i) => i.status === 'open');
  const decided = ideas.filter((i) => i.status !== 'open');
  const ideaItem = (i) => html`
    <article class="idea">
      <h3>${i.title}</h3>
      <p class="idea-meta">${i.author.name}, ${dayName(i.createdAt)}</p>
      ${i.description ? html`<p>${i.description}</p>` : ''}
      ${i.status === 'open' ? html`<span class="status open">Wartet auf Entscheidung</span>` : ''}
      ${i.status === 'accepted' ? html`<span class="status accepted">Angenommen${i.rewardXp ? `, +${i.rewardXp} XP für ${i.author.name}` : ''}</span>` : ''}
      ${i.status === 'rejected' ? html`<span class="status rejected">Abgelehnt</span>` : ''}
      ${i.task ? html`<p class="note">Jetzt Aufgabe für alle Schichten: ${i.task.title} (${i.task.xp} XP)</p>` : ''}
      ${i.response ? html`<p class="answer">${i.response} – ${i.decidedBy}</p>` : ''}
      ${isLead() && i.status === 'open' ? html`
        <details class="decide">
          <summary>Entscheiden</summary>
          <form data-form="decide" data-id="${i.id}" class="stack">
            ${field(`Antwort an ${i.author.name} (optional)`, html`<input name="response" maxlength="300">`)}
            ${field('XP-Belohnung bei Annahme', html`<input name="rewardXp" type="number" inputmode="numeric" min="0" max="500" value="20">`)}
            <label class="check-row"><input type="checkbox" name="makeTask" checked> Als Aufgabe für alle Schichten übernehmen</label>
            <div class="make-task">
              ${field('Aufgabe', html`<input name="taskTitle" maxlength="80" value="${i.title}">`)}
              ${field('XP pro Erledigung', html`<input name="taskXp" type="number" inputmode="numeric" min="0" max="500" value="10">`)}
            </div>
            ${errorSlot()}
            <div class="row">
              <button class="btn primary" type="submit" name="decision" value="accepted">Annehmen</button>
              <button class="btn ghost" type="submit" name="decision" value="rejected" formnovalidate>Ablehnen</button>
            </div>
          </form>
        </details>` : ''}
    </article>`;
  return html`
    <h1>Ideen</h1>
    <form data-form="idea" class="stack idea-form">
      <p>Was könnte im Laden besser laufen? Wird deine Idee angenommen, bekommst du XP.</p>
      ${field('Deine Idee', html`<input name="title" required maxlength="80" placeholder="z. B. Lappen waschen statt neu kaufen">`)}
      ${field('Warum? (optional)', html`<textarea name="description" maxlength="500" rows="3"></textarea>`)}
      ${errorSlot()}
      <button class="btn primary wide" type="submit">Idee einreichen</button>
    </form>
    <section class="block">
      <h2>Offen</h2>
      ${open.length ? open.map(ideaItem) : html`<p class="empty-line">Gerade wartet keine Idee auf eine Entscheidung.</p>`}
    </section>
    ${decided.length ? html`<section class="block"><h2>Entschieden</h2>${decided.map(ideaItem)}</section>` : ''}`;
}

async function viewTeam() {
  const [{ users }, { rows }, { tasks }] = await Promise.all([api('GET', '/users'), api('GET', '/team/overview'), api('GET', '/standard-tasks')]);
  const code = state.newCode;
  return html`
    <h1>Team</h1>
    ${code ? html`
      <div class="code-box" role="status">
        <p>Startcode für ${code.name}:</p>
        <p class="code">${code.code}</p>
        <p>Gib ${code.name} den Code persönlich. Damit legt ${code.name} unter „Konto aktivieren“ mit dem Benutzernamen <strong>${code.username}</strong> ein eigenes Passwort fest. Der Code gilt nur einmal.</p>
        <button class="btn small" type="button" data-action="dismiss-code">Erledigt</button>
      </div>` : ''}
    <section>
      <h2 style="margin-top:0">Wer leistet was?</h2>
      <table class="board">
        <thead><tr><th scope="col">Name</th><th scope="col">XP</th><th scope="col">Erledigt</th><th scope="col">Lücken</th><th scope="col">Übergabe</th></tr></thead>
        <tbody>
          ${rows.map((row) => html`<tr>
            <th scope="row">${row.name}</th>
            <td>${row.xp}</td>
            <td>${row.done}</td>
            <td class="${row.gaps ? 'warn' : ''}">${row.gaps}</td>
            <td>${row.avgRating === null ? '–' : `${String(row.avgRating).replace('.', ',')} ★`}</td>
          </tr>`)}
        </tbody>
      </table>
      <p class="hint">XP insgesamt. Erledigt, Lücken und die durchschnittliche Bewertung der Übergaben beziehen sich auf die letzten 30 Tage.</p>
    </section>
    <section class="block">
      <h2>Person hinzufügen</h2>
      <form data-form="user-add" class="stack">
        ${field('Name', html`<input name="name" required maxlength="40" autocomplete="off" placeholder="z. B. Lena">`)}
        ${field('Benutzername', html`<input name="username" required maxlength="20" autocapitalize="none" spellcheck="false" autocomplete="off">`, 'Damit meldet sich die Person an. 3 bis 20 Zeichen: a–z, 0–9, Punkt oder Minus.')}
        ${field('Rolle', html`<select name="role"><option value="staff">Team</option><option value="lead">Schichtleitung</option></select>`)}
        ${errorSlot()}
        <button class="btn primary" type="submit">Person hinzufügen</button>
      </form>
    </section>
    <section class="block">
      <h2>Mitglieder</h2>
      <ul class="members">
        ${users.map((u) => html`
          <li class="member">
            <strong>${u.name}</strong> <span class="muted">${u.username}, ${u.role === 'lead' ? 'Schichtleitung' : 'Team'}</span>
            ${!u.active ? html`<span class="badge">deaktiviert</span>` : u.activated ? html`<span class="badge ok">aktiv</span>` : html`<span class="badge wait">wartet auf Aktivierung</span>`}
            ${u.id === state.user.id ? html`<p class="muted" style="margin:4px 0 0">Das bist du.</p>` : html`
              <div class="row">
                <button class="btn small ghost" type="button" data-action="user-code" data-id="${u.id}" data-name="${u.name}" data-username="${u.username}">Neuen Startcode erzeugen</button>
                <button class="btn small ghost" type="button" data-action="user-active" data-id="${u.id}" data-active="${u.active ? '0' : '1'}">${u.active ? 'Deaktivieren' : 'Wieder aktivieren'}</button>
              </div>`}
          </li>`)}
      </ul>
    </section>
    <section class="block">
      <h2>Standardaufgaben</h2>
      <p class="hint">Kommen automatisch in jede neue Schicht, als Aufgabe für alle in der Schicht.</p>
      ${tasks.length ? html`<ul class="std">
        ${tasks.map((k) => html`<li><span>${k.title}</span><span class="task-xp">${k.xp} XP</span>
          <button class="link danger" type="button" data-action="delete-std" data-id="${k.id}" aria-label="${k.title} entfernen">Entfernen</button></li>`)}
      </ul>` : html`<p class="empty-line">Noch keine Standardaufgaben.</p>`}
      <form data-form="std-add" class="inline-form">
        ${field('Neue Standardaufgabe', html`<input name="title" required maxlength="80" placeholder="z. B. Kühlschranktemperaturen eintragen">`)}
        ${field('XP', html`<input name="xp" type="number" inputmode="numeric" min="0" max="500" required value="10">`)}
        ${errorSlot()}
        <button class="btn" type="submit">Standardaufgabe hinzufügen</button>
      </form>
    </section>`;
}

async function viewProfil() {
  const d = await api('GET', '/me');
  setXp(d.xp.total);
  const statusText = { confirmed: 'bestätigt', pending: 'noch nicht geprüft', revoked: 'Lücke, keine XP' };
  return html`
    <h1>${d.user.name}</h1>
    <p class="muted">${d.user.username}, ${d.user.role === 'lead' ? 'Schichtleitung' : 'Team'}</p>
    <p class="xp-big">${d.xp.total}<span class="unit">XP</span></p>
    <p class="note">${d.xp.pending ? `Davon ${d.xp.pending} XP vorläufig, bis die Folgeschicht die Übergabe prüft.` : 'Alle deine XP sind von der Folgeschicht bestätigt.'}</p>
    <dl class="facts">
      <div><dt>Geplant diese Woche</dt><dd>${hoursText(d.hours.week)}</dd></div>
      <div><dt>Geplant diesen Monat</dt><dd>${hoursText(d.hours.month)}</dd></div>
    </dl>
    <section class="block">
      <h2>Feedback zu deinen Schichten</h2>
      ${d.feedback.length ? d.feedback.map(feedbackItem) : html`<p class="empty-line">Noch kein Feedback. Es erscheint hier, sobald die Folgeschicht eine deiner Schichten geprüft hat.</p>`}
    </section>
    <section class="block">
      <h2>Verlauf</h2>
      ${d.history.length ? html`<ul class="history">
        ${d.history.map((h) => html`<li class="${h.status}">
          <span>${h.kind === 'idea' ? `Idee angenommen: ${h.title}` : h.title}</span>
          <span class="xp">+${h.xp} XP</span>
          <span class="when">${dayName(h.at)}, ${statusText[h.status]}${h.reason ? ` (${h.reason})` : ''}</span>
        </li>`)}
      </ul>` : html`<p class="empty-line">Noch nichts abgehakt. Deine XP sammelst du mit den Aufgaben deiner Schicht.</p>`}
    </section>
    <details class="pw">
      <summary>Passwort ändern</summary>
      <form data-form="password" class="stack">
        ${field('Aktuelles Passwort', html`<input name="currentPassword" type="password" autocomplete="current-password" required>`)}
        ${field('Neues Passwort', html`<input name="newPassword" type="password" autocomplete="new-password" minlength="8" required>`, 'Mindestens 8 Zeichen. Andere Geräte werden danach abgemeldet.')}
        ${field('Neues Passwort wiederholen', html`<input name="newPassword2" type="password" autocomplete="new-password" minlength="8" required>`)}
        ${errorSlot()}
        <button class="btn primary" type="submit">Passwort ändern</button>
      </form>
    </details>
    <button class="btn ghost" type="button" data-action="logout">Abmelden</button>`;
}

// ---------- Navigation ----------
const VIEWS = {
  heute: viewHeute, plan: viewPlan, schicht: viewSchicht, 'schicht-neu': viewShiftForm,
  'termin-neu': viewEventForm, pruefen: viewPruefen, ideen: viewIdeen, team: viewTeam, profil: viewProfil,
};
const TAB_OF = {
  heute: 'heute', pruefen: 'heute', plan: 'plan', schicht: 'plan', 'schicht-neu': 'plan',
  'termin-neu': 'plan', ideen: 'ideen', team: 'team', profil: 'profil',
};
const LEAD_ONLY = new Set(['team', 'schicht-neu', 'termin-neu']);

function parseRoute() {
  const [path, query] = (location.hash.slice(1) || '/heute').split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || 'heute', arg: parts[1], arg2: parts[2], query: new URLSearchParams(query || '') };
}

let renderCount = 0;
async function render({ keepScroll = false } = {}) {
  const ticketNo = ++renderCount;
  if (!state.user) return renderAuth();
  if (!document.getElementById('main')) renderShell();
  const route = parseRoute();
  const view = VIEWS[route.name];
  if (!view || (LEAD_ONLY.has(route.name) && !isLead()) || (route.arg2 === 'bearbeiten' && !isLead())) {
    location.replace('#/heute');
    return;
  }
  if (route.name !== 'team') state.newCode = null;
  markTab(TAB_OF[route.name]);
  const main = document.getElementById('main');
  const scrollY = window.scrollY;
  try {
    const out = await view(route);
    if (ticketNo !== renderCount) return;
    main.innerHTML = String(out);
    if (keepScroll) window.scrollTo(0, scrollY);
    else { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
  } catch (err) {
    if (ticketNo !== renderCount || err.silent) return;
    main.innerHTML = String(html`<div class="empty"><p>${err.message}</p><button class="btn" type="button" data-action="reload">Noch einmal laden</button></div>`);
  } finally {
    state.flashTask = null;
  }
}

// ---------- Klicks ----------
const actions = {
  reload: () => location.reload(),
  'auth-mode': (el) => { state.authMode = el.dataset.mode; renderAuth(); },
  reason: (el) => { const input = document.getElementById(el.dataset.target); input.value = el.dataset.value; input.focus(); },
  'dismiss-code': () => { state.newCode = null; render({ keepScroll: true }); },

  async toggle(el) {
    el.disabled = true;
    const done = el.dataset.done === '1';
    const r = await api('POST', `/tasks/${el.dataset.id}/toggle`, { done });
    if (done) state.flashTask = Number(el.dataset.id);
    setXp(r.xp.total);
    await render({ keepScroll: true });
  },

  async logout() {
    await api('POST', '/logout');
    state.user = null;
    state.xp = null;
    history.replaceState(null, '', location.pathname);
    render();
  },

  async 'delete-task'(el) {
    if (!confirm('Diese Aufgabe löschen?')) return;
    await api('DELETE', `/tasks/${el.dataset.id}`);
    toast('Aufgabe gelöscht.');
    await render({ keepScroll: true });
  },

  async 'delete-shift'(el) {
    if (!confirm('Schicht wirklich löschen? Aufgaben, XP und Feedback dieser Schicht gehen dabei verloren.')) return;
    await api('DELETE', `/shifts/${el.dataset.id}`);
    toast('Schicht gelöscht.');
    location.hash = `#/plan/${el.dataset.date || state.selectedDay || today()}`;
  },

  async 'delete-event'(el) {
    if (!confirm('Diesen Termin löschen?')) return;
    await api('DELETE', `/events/${el.dataset.id}`);
    toast('Termin gelöscht.');
    await render({ keepScroll: true });
  },

  async 'delete-std'(el) {
    if (!confirm('Standardaufgabe entfernen? Aus Schichten, die noch nicht begonnen haben, verschwindet sie auch.')) return;
    await api('DELETE', `/standard-tasks/${el.dataset.id}`);
    toast('Standardaufgabe entfernt.');
    await render({ keepScroll: true });
  },

  async 'user-code'(el) {
    if (!confirm(`Neuen Startcode für ${el.dataset.name} erzeugen? Das bisherige Passwort gilt dann nicht mehr.`)) return;
    const r = await api('POST', `/users/${el.dataset.id}/start-code`);
    state.newCode = { name: el.dataset.name, username: el.dataset.username, code: r.startCode };
    await render();
  },

  async 'user-active'(el) {
    const activate = el.dataset.active === '1';
    if (!activate && !confirm('Person deaktivieren? Sie wird sofort abgemeldet und kann sich nicht mehr anmelden.')) return;
    await api('POST', `/users/${el.dataset.id}/active`, { active: activate });
    toast(activate ? 'Wieder aktiviert.' : 'Deaktiviert.');
    await render({ keepScroll: true });
  },
};

document.addEventListener('click', async (event) => {
  const el = event.target.closest('[data-action]');
  if (!el || !actions[el.dataset.action]) return;
  event.preventDefault();
  try {
    await actions[el.dataset.action](el);
  } catch (err) {
    if (!err.silent) toast(err.message, true);
    if (el.isConnected && 'disabled' in el) el.disabled = false;
  }
});

// ---------- Formulare ----------
const forms = {
  async login(form, fd) {
    signedIn(await api('POST', '/login', { username: fd.get('username'), password: fd.get('password') }));
  },

  async activate(form, fd) {
    if (fd.get('password') !== fd.get('password2')) throw new Error('Die beiden Passwörter sind nicht gleich.');
    signedIn(await api('POST', '/activate', { username: fd.get('username'), startCode: fd.get('startCode'), password: fd.get('password') }));
  },

  async setup(form, fd) {
    if (fd.get('password') !== fd.get('password2')) throw new Error('Die beiden Passwörter sind nicht gleich.');
    signedIn(await api('POST', '/setup', {
      setupCode: fd.get('setupCode'), teamName: fd.get('teamName'), name: fd.get('name'), username: fd.get('username'), password: fd.get('password'),
    }));
  },

  async password(form, fd) {
    if (fd.get('newPassword') !== fd.get('newPassword2')) throw new Error('Die beiden neuen Passwörter sind nicht gleich.');
    await api('POST', '/me/password', { currentPassword: fd.get('currentPassword'), newPassword: fd.get('newPassword') });
    form.reset();
    form.closest('details').open = false;
    toast('Passwort geändert.');
  },

  async shift(form, fd) {
    const body = { title: fd.get('title'), date: fd.get('date'), start: fd.get('start'), end: fd.get('end'), memberIds: fd.getAll('members').map(Number) };
    const id = form.dataset.id;
    const r = id ? await api('PUT', `/shifts/${id}`, body) : await api('POST', '/shifts', body);
    state.selectedDay = body.date;
    toast(id ? 'Änderungen gespeichert.' : 'Schicht angelegt.');
    location.hash = `#/schicht/${r.id}`;
  },

  async 'task-add'(form, fd) {
    await api('POST', `/shifts/${form.dataset.shift}/tasks`, { title: fd.get('title'), xp: Number(fd.get('xp')), assigneeId: fd.get('assigneeId') || null });
    toast('Aufgabe hinzugefügt.');
    await render({ keepScroll: true });
    const input = document.querySelector('[data-form="task-add"] input[name="title"]');
    if (input) input.focus();
  },

  async 'task-edit'(form, fd) {
    await api('PUT', `/tasks/${form.dataset.id}`, { title: fd.get('title'), xp: Number(fd.get('xp')), assigneeId: fd.get('assigneeId') || null });
    toast('Aufgabe gespeichert.');
    await render({ keepScroll: true });
  },

  async check(form, fd) {
    const items = [...form.querySelectorAll('[data-task]')].map((li) => {
      const id = li.dataset.task;
      return { taskId: Number(id), status: fd.get(`s${id}`), reason: String(fd.get(`r${id}`) || '').trim() };
    });
    const missing = items.find((i) => i.status === 'gap' && !i.reason);
    if (missing) {
      document.getElementById(`r${missing.taskId}`).focus();
      toast('Bitte schreib bei jeder Lücke kurz, was fehlt.', true);
      throw silentError();
    }
    const rating = Number(fd.get('rating'));
    if (!rating) throw new Error('Bitte vergib 1 bis 5 Sterne.');
    await api('POST', `/shifts/${form.dataset.id}/check`, { rating, comment: fd.get('comment'), items });
    toast('Prüfung abgeschickt. Danke!');
    location.hash = `#/schicht/${form.dataset.id}`;
  },

  async event(form, fd) {
    await api('POST', '/events', { title: fd.get('title'), date: fd.get('date'), time: fd.get('time'), note: fd.get('note') });
    state.selectedDay = fd.get('date');
    toast('Termin angelegt.');
    location.hash = `#/plan/${fd.get('date')}`;
  },

  async idea(form, fd) {
    await api('POST', '/ideas', { title: fd.get('title'), description: fd.get('description') });
    toast('Idee eingereicht. Danke!');
    await render();
  },

  async decide(form, fd, submitter) {
    const decision = submitter ? submitter.value : 'accepted';
    const body = { decision, response: fd.get('response') };
    if (decision === 'accepted') {
      body.rewardXp = Number(fd.get('rewardXp') || 0);
      if (fd.get('makeTask')) body.standardTask = { title: fd.get('taskTitle'), xp: Number(fd.get('taskXp') || 0) };
    }
    const r = await api('POST', `/ideas/${form.dataset.id}/decide`, body);
    if (decision === 'rejected') toast('Idee abgelehnt.');
    else toast(r.addedToShifts ? `Idee angenommen. Die Aufgabe steht jetzt in ${r.addedToShifts} offenen Schichten.` : 'Idee angenommen.');
    await render({ keepScroll: true });
  },

  async 'user-add'(form, fd) {
    const r = await api('POST', '/users', { name: fd.get('name'), username: fd.get('username'), role: fd.get('role') });
    state.newCode = { name: String(fd.get('name')).trim(), username: String(fd.get('username')).trim().toLowerCase(), code: r.startCode };
    await render();
  },

  async 'std-add'(form, fd) {
    const r = await api('POST', '/standard-tasks', { title: fd.get('title'), xp: Number(fd.get('xp')) });
    toast(r.addedToShifts ? `Standardaufgabe angelegt. Sie steht jetzt auch in ${r.addedToShifts} offenen Schichten.` : 'Standardaufgabe angelegt.');
    await render({ keepScroll: true });
  },
};

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form]');
  if (!form || !forms[form.dataset.form]) return;
  event.preventDefault();
  const submitter = event.submitter;
  const errorBox = form.querySelector('.form-error');
  if (errorBox) errorBox.textContent = '';
  const buttons = [...form.querySelectorAll('button')];
  buttons.forEach((b) => { b.disabled = true; });
  try {
    await forms[form.dataset.form](form, new FormData(form), submitter);
  } catch (err) {
    if (!err.silent) {
      if (errorBox && form.isConnected) errorBox.textContent = err.message;
      else toast(err.message, true);
    }
  } finally {
    if (form.isConnected) buttons.forEach((b) => { b.disabled = false; });
  }
});

// Benutzername aus dem Namen vorschlagen, solange niemand ihn selbst geändert hat
document.addEventListener('input', (event) => {
  const input = event.target;
  const form = input.form;
  if (!form || !form.elements.username) return;
  if (input.name === 'username') input.dataset.touched = '1';
  if (input.name === 'name' && !form.elements.username.dataset.touched) form.elements.username.value = slug(input.value);
});

window.addEventListener('hashchange', () => render());

// ---------- Start ----------
(async function boot() {
  try {
    const s = await api('GET', '/session');
    Object.assign(state, { team: s.team, user: s.user, xp: s.xp, setupNeeded: s.setupNeeded });
  } catch (err) {
    document.getElementById('app').innerHTML = String(html`
      <div class="empty" style="padding:40px 20px"><p>${err.message}</p><button class="btn" type="button" data-action="reload">Noch einmal laden</button></div>`);
    return;
  }
  render();
})();
