// DATA LAYER: everything that reads or changes stored data. No screen code here.
//
// Stored in the browser under the SAME keys Rollbook used, so old records load as they are:
//   'rollbook'       -> { subjects:{id:{name,u,del,marks:{'YYYY-MM-DD':{v:'P'|'A'|'',u}}, sem?,code?,arrear?,ia?}},
//                         items:{id:{type,u,del,...}} }   <- 'items' is new in AURA (tasks, exams, notes, ...)
//   'rollbook:prefs' -> appearance and settings
// 'u' is the time of the last edit. When two copies meet, the newer one wins.
const KEY = 'rollbook';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

// Safety copy of the untouched Rollbook data, taken once before AURA writes anything.
const raw = localStorage.getItem(KEY);
if (raw && !localStorage.getItem(KEY + ':pre-aura')) localStorage.setItem(KEY + ':pre-aura', raw);

let S = read(KEY) || { subjects: {} };
S.subjects ||= {};
S.items ||= {};
const prefs = Object.assign(
  { accent: 'teal', dark: false, target: 85, theme: 'dark', colour: 'violet', name: 'Adriel',
    semStart: '', semEnd: '', perms: {}, leadDays: 3, notify: false },
  read(KEY + ':prefs'));

let push = null; // set by sync.js when signed in

// Newest edit wins: per subject, per marked day, and per item
function merge(a, b) {
  const out = { ...a, ...b, subjects: {}, items: {} };
  for (const id of new Set([...Object.keys(a.subjects || {}), ...Object.keys(b.subjects || {})])) {
    const x = a.subjects?.[id], y = b.subjects?.[id];
    const base = { ...(!x ? y : !y ? x : y.u > x.u ? y : x) };
    const marks = { ...x?.marks };
    for (const [d, m] of Object.entries(y?.marks || {})) if (!marks[d] || m.u > marks[d].u) marks[d] = m;
    base.marks = marks;
    out.subjects[id] = base;
  }
  for (const src of [a.items || {}, b.items || {}])
    for (const [id, it] of Object.entries(src)) if (!out.items[id] || it.u > out.items[id].u) out.items[id] = it;
  return out;
}

const persist = () => localStorage.setItem(KEY, JSON.stringify(S));
function save() { persist(); push?.(); render(); }
function savePrefs() { localStorage.setItem(KEY + ':prefs', JSON.stringify(prefs)); render(); }

// Dates are kept as 'YYYY-MM-DD' in local time
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseDay = k => new Date(k + 'T00:00');
const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
function addMonths(k, n) { // 31 Jan + 1 month = 28/29 Feb, not 3 Mar
  const d = parseDay(k), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return iso(d);
}
const nextDate = (k, repeat) => repeat === 'daily' ? addDays(k, 1) : repeat === 'weekly' ? addDays(k, 7)
  : repeat === 'monthly' ? addMonths(k, 1) : repeat === 'yearly' ? addMonths(k, 12) : null;

// ---------- subjects and attendance (formulas unchanged from Rollbook) ----------
const live = () => Object.entries(S.subjects).filter(([, s]) => !s.del).sort((a, b) => a[1].name.localeCompare(b[1].name));
function count(marks, month) {
  let p = 0, a = 0;
  for (const [d, m] of Object.entries(marks || {})) {
    if (month && !d.startsWith(month)) continue;
    if (m.v === 'P') p++; else if (m.v === 'A') a++;
  }
  return { p, a, t: p + a, pc: p + a ? Math.round(p * 100 / (p + a)) : 0 };
}
function advice({ p, t }) {
  const g = prefs.target;
  if (!t) return 'No classes marked yet';
  if (p * 100 >= g * t) { const n = Math.floor(p * 100 / g - t); return n > 0 ? `Can miss ${n} more` : "Can't miss the next one"; }
  if (g >= 100) return '100% is out of reach now';
  return `Attend next ${Math.ceil((g * t - 100 * p) / (100 - g))} to reach ${g}%`;
}
// A subject's standing. With portal totals (from a screenshot), only marks AFTER that date are added to them.
function stats(s) {
  if (!s.official) return count(s.marks);
  const after = count(Object.fromEntries(Object.entries(s.marks).filter(([d]) => d > s.official.asOf)));
  const p = s.official.p + after.p, t = s.official.t + after.t;
  return { p, a: t - p, t, pc: t ? Math.round(p * 100 / t) : 0 };
}
const isLow = c => c.t > 0 && c.p * 100 < prefs.target * c.t;
function total(list = live()) {
  const sum = { p: 0, a: 0, t: 0 };
  list.forEach(([, s]) => { const c = stats(s); sum.p += c.p; sum.a += c.a; sum.t += c.t; });
  sum.pc = sum.t ? Math.round(sum.p * 100 / sum.t) : 0;
  return sum;
}
// Overall percentage after each marked day, for the trend line
function trend() {
  const days = {};
  let p = 0, t = 0;
  live().forEach(([, s]) => { if (s.official) { p += s.official.p; t += s.official.t; } });
  live().forEach(([, s]) => Object.entries(s.marks).forEach(([d, m]) => {
    if (m.v && !(s.official && d <= s.official.asOf)) { days[d] ||= [0, 0]; days[d][0] += m.v === 'P'; days[d][1]++; }
  }));
  return Object.keys(days).sort().map(d => { p += days[d][0]; t += days[d][1]; return { d, pc: p * 100 / t }; });
}

// ---------- items (tasks, exams, notes, ...) ----------
const items = type => Object.entries(S.items).filter(([, i]) => i.type === type && !i.del).map(([id, i]) => ({ id, ...i }));
function putItem(type, data, id = crypto.randomUUID()) {
  S.items[id] = { ...S.items[id], ...data, type, del: false, u: Date.now() };
  return id;
}
function removeItem(id) { S.items[id] = { type: S.items[id].type, del: true, u: Date.now() }; }

// Ticking a recurring task creates the next one. The id is predictable so two devices don't make duplicates.
function toggleTask(id) {
  const t = S.items[id];
  t.done = !t.done; t.doneOn = t.done ? today() : ''; t.u = Date.now();
  const next = t.done && t.due && nextDate(t.due, t.repeat);
  const nid = `${id.split('@')[0]}@${next}`;
  if (next && !S.items[nid])
    putItem('task', { ...t, due: next, done: false, doneOn: '', subtasks: (t.subtasks || []).map(s => ({ ...s, done: false })) }, nid);
}

// Everything with a date between two days, for the calendar and dashboard
function events(from, to) {
  const out = [];
  const add = (date, time, title, kind, page) => { if (date >= from && date <= to) out.push({ date, time: time || '', title, kind, page }); };
  const slots = items('slot');
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if ((prefs.semStart && d < prefs.semStart) || (prefs.semEnd && d > prefs.semEnd)) continue;
    const wd = String(parseDay(d).getDay());
    slots.filter(s => s.day === wd && S.subjects[s.subject] && !S.subjects[s.subject].del)
      .forEach(s => add(d, s.start, S.subjects[s.subject].name + (s.room ? ` · ${s.room}` : ''), 'Class', 'academics'));
  }
  items('task').filter(t => !t.done && t.due).forEach(t => add(t.due, t.time, t.title, 'Task', 'tasks'));
  items('exam').forEach(e => add(e.date, e.time, e.title, 'Exam', 'academics'));
  items('event').forEach(e => add(e.date, e.time, e.title, 'Event', 'calendar'));
  items('appointment').forEach(e => add(e.date, e.time, e.title, 'Appointment', 'personal'));
  items('reminder').forEach(e => add(e.date, e.time, e.title, 'Reminder', 'personal'));
  items('bill').forEach(b => add(b.date, '', b.title, 'Bill', 'personal'));
  items('date').forEach(e => { // important dates repeat every year
    for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) if (e.date) add(addMonths(e.date, (y - +e.date.slice(0, 4)) * 12), '', e.title, 'Date', 'personal');
  });
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

// ---------- files (PDFs, certificates) live in IndexedDB: this device only ----------
function fileDB(mode, fn) {
  return new Promise((ok, fail) => {
    const open = indexedDB.open('aura-files', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('f');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('f', mode), req = fn(tx.objectStore('f'));
      tx.oncomplete = () => { open.result.close(); ok(req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); fail(tx.error); };
    };
  });
}
const putFile = (id, blob) => fileDB('readwrite', s => s.put(blob, id));
const getFile = id => fileDB('readonly', s => s.get(id));
const dropFile = id => fileDB('readwrite', s => s.delete(id));
