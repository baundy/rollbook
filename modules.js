// TASKS, CALENDAR, KNOWLEDGE, INBOX and PERSONAL
PAGES.tasks = () => {
  const tab = view.tab || 'Pending', cat = view.cat || '';
  const list = items('task').filter(t => !!t.done === (tab === 'Completed') && (!cat || t.category === cat))
    .sort((a, b) => tab === 'Completed' ? (b.doneOn || '').localeCompare(a.doneOn || '') : (a.due || '9999').localeCompare(b.due || '9999'));
  return title('Tasks', 'Deadlines, priorities and checklists', btn('+ Task', 'add', 'data-type="task"', 'b f')) + tabs(['Pending', 'Completed'], tab)
    + card('', `<select data-change="cat">${[['', 'All categories'], 'Academic', 'Personal'].map(o => { const [v, t] = [].concat(o); return `<option value="${v}" ${v === cat ? 'selected' : ''}>${t || v}</option>`; }).join('')}</select>`
      + (list.map(t => {
        const subs = t.subtasks || [], pc = subs.length ? Math.round(subs.filter(s => s.done).length * 100 / subs.length) : +t.progress || 0;
        return `<div class="task">${taskLine(t)}<div class="meta">${chip(t.category || 'Academic')}${t.repeat ? chip('↻ ' + t.repeat) : ''}${pc ? `<small>${Math.min(pc, 100)}% done</small>` : ''}
          ${btn('Edit', 'edit', `data-type="task" data-id="${esc(t.id)}"`, 'link')}${btn('Delete', 'del', `data-id="${esc(t.id)}"`, 'link bad')}</div>
          ${subs.map((s, i) => `<label class="check sub"><input type="checkbox" data-act="subtask" data-id="${esc(t.id)}" data-i="${i}" ${s.done ? 'checked' : ''}> ${esc(s.title)}</label>`).join('')}</div>`;
      }).join('') || empty(tab === 'Completed' ? 'Nothing completed yet.' : 'No pending tasks.')));
};
ACT.subtask = el => { const t = S.items[el.dataset.id]; t.subtasks[el.dataset.i].done = !t.subtasks[el.dataset.i].done; t.u = Date.now(); save(); };

PAGES.calendar = () => {
  const mode = view.tab || 'Month', at = view.date || today(), d = parseDay(at);
  let from = at, to = at;
  if (mode === 'Week') { from = addDays(at, -((d.getDay() + 6) % 7)); to = addDays(from, 6); }
  if (mode === 'Month') { from = iso(new Date(d.getFullYear(), d.getMonth(), 1)); to = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
  const list = events(from, to), label = mode === 'Month' ? d.toLocaleString('en', { month: 'long', year: 'numeric' }) : mode === 'Week' ? `${niceDay(from)} – ${niceDay(to)}` : niceDay(at);
  let body;
  if (mode === 'Month') {
    let cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<small>${x}</small>`).join('') + '<span></span>'.repeat((parseDay(from).getDay() + 6) % 7);
    for (let k = from; k <= to; k = addDays(k, 1)) {
      const day = list.filter(e => e.date === k);
      cells += `<button class="${k === today() ? 't' : ''}" data-act="openDay" data-date="${k}" aria-label="${k}, ${day.length} items">${+k.slice(8)}${day.slice(0, 3).map(e => `<i class="chip ${e.kind}">${esc(e.title)}</i>`).join('')}${day.length > 3 ? `<small>+${day.length - 3}</small>` : ''}</button>`;
    }
    body = `<div class="month">${cells}</div>`;
  } else {
    body = '';
    for (let k = from; k <= to; k = addDays(k, 1)) body += `<h3>${niceDay(k)}</h3>${agendaList(list.filter(e => e.date === k))}`;
  }
  return title('Calendar', 'Classes, exams, deadlines and personal plans together', btn('+ Event', 'add', `data-type="event" data-date="${at}"`, 'b f') + btn('+ Reminder', 'add', `data-type="reminder" data-date="${at}"`))
    + tabs(['Month', 'Week', 'Day'], mode)
    + card(label, body, `<div>${btn('‹', 'shift', 'data-n="-1" aria-label="Previous"', 'link')}${btn('Today', 'shift', 'data-n="0"', 'link')}${btn('›', 'shift', 'data-n="1" aria-label="Next"', 'link')}</div>`)
    + (items('event').length ? card('Your events', items('event').sort((a, b) => a.date.localeCompare(b.date)).map(e => row(e, esc(e.title), `${niceDay(e.date)} ${esc(e.time)}`)).join('')) : '');
};
ACT.shift = el => {
  const n = +el.dataset.n, mode = view.tab || 'Month', at = view.date || today();
  view.date = !n ? today() : mode === 'Day' ? addDays(at, n) : mode === 'Week' ? addDays(at, 7 * n) : addMonths(at, n);
  render();
};
ACT.openDay = el => { view = { page: 'calendar', tab: 'Day', date: el.dataset.date }; render(); };

const safeLink = u => /^https?:\/\//i.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Open link</a>` : '';
function noteList() {
  const q = (view.q || '').toLowerCase();
  return items('note').filter(n => [n.title, n.kind, n.text, n.fileName, S.subjects[n.subject]?.name, TEXT[n.id]].join(' ').toLowerCase().includes(q)).sort((a, b) => b.u - a.u)
    .map(n => row(n, esc(n.title), `${esc(n.kind)} · ${esc(S.subjects[n.subject]?.name)} ${esc((n.text || '').slice(0, 120))} ${safeLink(n.link)}`, docButtons(n))).join('') || empty('Nothing found.');
}
PAGES.knowledge = () => title('Knowledge', 'Notes, documents and study material', btn('+ Add', 'add', 'data-type="note"', 'b f'))
  + card('Library', `<input type="search" placeholder="Search titles, notes and file names" value="${esc(view.q)}" data-input="knowledge"><div id="notes">${noteList()}</div>`)
  + '<p class="mute">Files and their text stay on this device. Reading a PDF or Word file sends it to your backend; PowerPoint and text files are read here. Scanned pages may not be readable.</p>';

PAGES.inbox = () => title('Inbox', 'Messages you want to keep track of', btn('Find tasks', 'suggest') + btn('+ Message', 'add', 'data-type="message" ', 'b f'))
  + '<p class="notice">Gmail and Classroom import through <b>Settings → College updates</b> once your backend is set up. WhatsApp is not built.</p>'
  + card('Messages', items('message').sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.u - a.u)
    .map(m => row(m, `${m.unread ? '● ' : ''}${esc(m.title)}`, `${esc(m.channel)} · ${esc(m.from)} ${niceDay(m.date)}<br>${esc(m.text)}`,
      `${m.important ? chip('Important', 'High') : ''}${btn(m.unread ? 'Mark read' : 'Unread', 'readMsg', `data-id="${esc(m.id)}"`, 'link')}${btn('Make task', 'toTask', `data-id="${esc(m.id)}"`, 'link')}`)).join('') || empty('No messages.'));
ACT.readMsg = el => { const m = S.items[el.dataset.id]; m.unread = !m.unread; m.u = Date.now(); save(); };
ACT.toTask = el => { const m = S.items[el.dataset.id]; editItem('task', null, { title: m.title }); };

const streak = days => { let n = 0, d = days.includes(today()) ? today() : addDays(today(), -1); while (days.includes(d)) { n++; d = addDays(d, -1); } return n; };
PAGES.personal = () => {
  const section = (name, type, line) => card(name, items(type).sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(line).join('') || empty('Nothing yet.'), btn('+ Add', 'add', `data-type="${type}"`));
  const dated = i => row(i, esc(i.title), `${niceDay(i.date)} ${esc(i.time)}`);
  const progress = i => row(i, esc(i.title), `${Math.min(+i.progress || 0, 100)}% ${niceDay(i.date)} ${esc(i.notes)}`);
  return title('Personal', 'Goals, habits and everyday admin') + '<div class="grid">'
    + section('Goals', 'goal', progress)
    + section('Habits', 'habit', h => row(h, esc(h.title), `${streak(h.days || [])} day streak`, btn((h.days || []).includes(today()) ? '✓ Done today' : 'Mark today', 'habit', `data-id="${esc(h.id)}"`)))
    + section('Projects', 'project', progress)
    + section('Appointments', 'appointment', dated)
    + section('Bills and subscriptions', 'bill', b => row(b, esc(b.title), `${b.amount ? '₹' + esc(b.amount) + ' · ' : ''}due ${niceDay(b.date)} ${esc(b.repeat)}`, btn('Paid', 'paid', `data-id="${esc(b.id)}"`)))
    + section('Important dates', 'date', dated)
    + section('Reminders', 'reminder', dated)
    + card('Personal documents', items('note').filter(n => n.kind === 'Personal document').map(n => row(n, esc(n.title), esc(n.fileName), n.fileName ? btn('Download', 'file', `data-id="${esc(n.id)}"`, 'link') : '')).join('') || empty('Add under Knowledge with type "Personal document".'), btn('Open Knowledge', 'go', 'data-page="knowledge"'))
    + '</div>';
};
ACT.habit = el => {
  const h = S.items[el.dataset.id], days = h.days || [];
  h.days = days.includes(today()) ? days.filter(d => d !== today()) : [...days, today()];
  h.u = Date.now(); save();
};
ACT.paid = el => {
  const b = S.items[el.dataset.id], next = nextDate(b.date, b.repeat);
  if (!confirm(next ? `Mark paid? Next due date: ${next}` : 'Mark paid and remove this bill?')) return;
  if (next) { b.date = next; b.u = Date.now(); } else removeItem(el.dataset.id);
  save();
};
