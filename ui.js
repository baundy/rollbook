// REUSABLE SCREEN PIECES: icons, cards, lists, and the one form used to add or edit anything.
const PAGES = {}, ACT = {}; // each screen file adds its pages and button actions here
let view = { page: 'home' };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  assistant: 'M12 3l2.2 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z',
  academics: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6',
  tasks: 'M4 4h16v16H4zM8 12l3 3 5-6',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
  knowledge: 'M3 5c4-2 7 0 9 1 2-1 5-3 9-1v14c-4-2-7 0-9 1-2-1-5-3-9-1zM12 6v14',
  inbox: 'M3 6h18v13H3zM3 7l9 7 9-7',
  personal: 'M12 4a4 4 0 110 8 4 4 0 010-8zM4 21c0-5 4-7 8-7s8 2 8 7',
  automations: 'M13 2L4 14h7l-1 8 9-12h-7z',
  settings: 'M12 9a3 3 0 110 6 3 3 0 010-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  bell: 'M6 17v-6a6 6 0 0112 0v6l2 2H4zM10 22h4',
  sun: 'M12 8a4 4 0 110 8 4 4 0 010-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M5 19l1.500-1.500M17.500 6.500L19 5',
  search: 'M11 4a7 7 0 110 14 7 7 0 010-14zM16 16l5 5',
  more: 'M5 12h.010M12 12h.010M19 12h.010',
  upload: 'M12 15V4M8 8l4-4 4 4M4 15v5h16v-5',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10a3.500 3.500 0 110 7 3.500 3.500 0 010-7z'
};
const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;

const niceDay = k => !k ? '' : k === today() ? 'Today' : k === addDays(today(), 1) ? 'Tomorrow'
  : parseDay(k).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const btn = (label, act, data = '', cls = 'b') => `<button class="${cls}" data-act="${act}" ${data}>${label}</button>`;
const card = (title, body, extra = '', cls = '') => `<section class="card ${cls}">${title ? `<div class="ch"><h2>${title}</h2>${extra}</div>` : ''}${body}</section>`;
const empty = text => `<p class="empty">${text}</p>`;
const chip = (text, kind = '') => `<span class="chip ${esc(kind)}">${esc(text)}</span>`;
const title = (name, sub, extra = '') => `<div class="pt"><div><h1>${name}</h1><p>${sub}</p></div><div class="btns">${extra}</div></div>`;
const tabs = (list, current) => `<nav class="tabs">${list.map(t => btn(t, 'tab', `data-tab="${t}"`, t === current ? 'on' : '')).join('')}</nav>`;

function ring(pc, size = 130) {
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="${pc}%">
  <defs><linearGradient id="grad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="var(--ok)"/><stop offset="1" stop-color="var(--p)"/></linearGradient></defs>
  <circle cx="60" cy="60" r="50" class="trk"/>${pc ? `<circle cx="60" cy="60" r="50" class="val" pathLength="100" stroke-dasharray="${pc} 100" transform="rotate(-90 60 60)"/>` : ''}
  <text x="60" y="68" text-anchor="middle">${pc}%</text></svg>`;
}
function spark(values) {
  if (values.length < 2) return '<small class="mute">Trend appears after 2 marked days</small>';
  const lo = Math.min(...values), range = Math.max(...values) - lo || 1;
  const pts = values.map((v, i) => `${(i * 120 / (values.length - 1)).toFixed(1)},${(34 - (v - lo) * 28 / range).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.join(' ')}"/></svg>`;
}

// A row in any item list, with edit and delete
function row(it, main, small = '', right = '') {
  return `<div class="row"><div class="grow"><b>${main}</b><small>${small}</small></div>${right}
  ${btn('Edit', 'edit', `data-type="${it.type}" data-id="${esc(it.id)}"`, 'link')}${btn('✕', 'del', `data-id="${esc(it.id)}" aria-label="Delete"`, 'link bad')}</div>`;
}

// ---------- one form for everything. A field is [key, label, kind, options] ----------
const subjectOptions = () => [['', '—'], ...live().map(([id, s]) => [id, s.name])];
const REPEAT = [['', 'Does not repeat'], 'daily', 'weekly', 'monthly', 'yearly'];
const when = [['date', 'Date', 'date!'], ['time', 'Time', 'time']];
const FORMS = {
  task: () => [['title', 'Task', 'text!'], ['due', 'Deadline', 'date'], ['time', 'Time', 'time'], ['priority', 'Priority', 'select', ['Medium', 'High', 'Low']],
    ['category', 'Category', 'select', ['Academic', 'Personal']], ['repeat', 'Repeat (needs a deadline)', 'select', REPEAT], ['progress', 'Progress %', 'number'], ['subtasks', 'Checklist (one per line)', 'subtasks']],
  slot: () => [['subject', 'Subject', 'select!', subjectOptions()], ['day', 'Day', 'select', [['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'], ['5', 'Friday'], ['6', 'Saturday'], ['0', 'Sunday']]],
    ['start', 'Starts', 'time!'], ['end', 'Ends', 'time'], ['room', 'Room', 'text']],
  exam: () => [['title', 'Exam name', 'text!'], ['subject', 'Subject', 'select', subjectOptions()], ...when, ['room', 'Room', 'text']],
  semester: () => [['title', 'Semester name', 'text!'], ['notes', 'Notes / SGPA', 'textarea']],
  absence: () => [['date', 'Date', 'date!'], ['subject', 'Subject', 'select', subjectOptions()], ['title', 'Reason', 'text!'], ['file', 'Certificate (stays on this device)', 'file']],
  event: () => [['title', 'Event', 'text!'], ...when],
  note: () => [['title', 'Title', 'text!'], ['kind', 'Type', 'select', ['Note', 'PDF', 'Presentation', 'Document', 'Research', 'Academic resource', 'Personal document']],
    ['subject', 'Subject', 'select', subjectOptions()], ['text', 'Notes / text', 'textarea'], ['link', 'Link (https://…)', 'text'], ['file', 'File (stays on this device, max 20 MB)', 'file']],
  message: () => [['title', 'Summary', 'text!'], ['from', 'From', 'text'], ['channel', 'Channel', 'select', ['Email', 'WhatsApp', 'College notice', 'Other']], ['date', 'Received', 'date'],
    ['text', 'Message', 'textarea'], ['important', 'Important', 'check'], ['unread', 'Unread', 'check']],
  goal: () => [['title', 'Goal', 'text!'], ['date', 'Target date', 'date'], ['progress', 'Progress %', 'number']],
  habit: () => [['title', 'Habit', 'text!']],
  project: () => [['title', 'Project', 'text!'], ['progress', 'Progress %', 'number'], ['notes', 'Notes', 'textarea']],
  appointment: () => [['title', 'Appointment', 'text!'], ...when],
  bill: () => [['title', 'Bill or subscription', 'text!'], ['amount', 'Amount (₹)', 'number'], ['date', 'Next due', 'date!'], ['repeat', 'Repeat', 'select', REPEAT]],
  date: () => [['title', 'Occasion', 'text!'], ['date', 'Date (repeats yearly)', 'date!']],
  reminder: () => [['title', 'Reminder', 'text!'], ...when]
};

function field([key, label, kind, opts], v) {
  const req = kind.endsWith('!') ? 'required' : '', k = kind.replace('!', ''), a = `name="${key}" ${req}`;
  let input;
  if (k === 'select') input = `<select ${a}>${opts.map(o => { const [val, text] = [].concat(o); return `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(text ?? val)}</option>`; }).join('')}</select>`;
  else if (k === 'textarea') input = `<textarea ${a} rows="4">${esc(v)}</textarea>`;
  else if (k === 'subtasks') input = `<textarea ${a} rows="3">${esc((v || []).map(s => s.title).join('\n'))}</textarea>`;
  else if (k === 'check') return `<label class="check"><input type="checkbox" name="${key}" ${v ? 'checked' : ''}> ${label}</label>`;
  else if (k === 'file') input = `<input type="file" name="${key}">`;
  else input = `<input type="${k}" ${a} value="${esc(v)}" ${k === 'number' ? 'min="0" step="any"' : 'maxlength="200"'}>`;
  return `<label>${label}${input}</label>`;
}

// Show a dialog. onSave gets the form; Cancel and Escape do nothing.
function dialog(html, onSave, saveLabel = 'Save') {
  const d = $('#dlg');
  d.innerHTML = `<form>${html}<div class="btns">${onSave ? `<button class="b f">${saveLabel}</button>` : ''}<button type="button" class="b" data-close>${onSave ? 'Cancel' : 'Close'}</button></div></form>`;
  d.querySelector('[data-close]').onclick = () => d.close();
  d.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    try { await onSave?.(e.target); d.close(); render(); } catch (err) { alert('Could not save: ' + (err?.message || err)); }
  };
  if (!d.open) d.showModal();
}

function editItem(type, id, preset = {}) {
  const old = { ...preset, ...S.items[id] }, fields = FORMS[type]();
  dialog(`<h3>${id ? 'Edit' : 'Add'} ${type === 'slot' ? 'class' : type}</h3>${fields.map(f => field(f, old[f[0]])).join('')}`, async form => {
    const data = { ...preset }, newId = id || crypto.randomUUID();
    for (const [key, , kind] of fields) {
      const el = form.elements[key];
      if (kind === 'file') {
        const f = el.files[0];
        if (!f) continue;
        if (f.size > 20e6) throw new Error('File is larger than 20 MB');
        await putFile(newId, f);
        await dropText(newId);
        data.fileName = f.name;
      } else if (kind === 'check') data[key] = el.checked;
      else if (kind === 'subtasks') data[key] = el.value.split('\n').map(x => x.trim()).filter(Boolean)
        .map(t => ({ title: t, done: !!(old.subtasks || []).find(s => s.title === t)?.done }));
      else data[key] = el.value.trim();
    }
    putItem(type, data, newId);
    save();
    if (type === 'note' && data.fileName) readDoc(newId, true);
  });
}
ACT.add = el => editItem(el.dataset.type, null, el.dataset.date ? { date: el.dataset.date } : {});
ACT.edit = el => editItem(el.dataset.type, el.dataset.id);
ACT.del = el => { if (confirm('Delete this?')) { dropFile(el.dataset.id).catch(() => {}); dropText(el.dataset.id); removeItem(el.dataset.id); save(); } };
ACT.go = el => { view = { page: el.dataset.page }; $('#dlg').close(); render(); scrollTo(0, 0); };
ACT.tab = el => { view = { page: view.page, tab: el.dataset.tab }; render(); };
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
ACT.file = async el => {
  const blob = await getFile(el.dataset.id);
  blob ? download(blob, S.items[el.dataset.id].fileName || 'file') : alert('This file was added on another device and is not stored here.');
};
