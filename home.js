// HOME: the dashboard and daily briefing
const pendingTasks = () => items('task').filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
const unread = () => items('message').filter(m => m.important && m.unread);
const deadlines = () => events(today(), addDays(today(), 7)).filter(e => ['Task', 'Exam', 'Bill'].includes(e.kind))
  .filter(e => !(e.kind === 'Bill' && items('task').some(t => t.title === `Pay ${e.title}` && t.due === e.date)));

// Facts worked out from your records (not AI)
function briefing() {
  const now = events(today(), today()), classes = now.filter(e => e.kind === 'Class').length;
  const due = pendingTasks().filter(t => t.due === today()), late = pendingTasks().filter(t => t.due && t.due < today());
  const low = live().filter(([, s]) => isLow(count(s.marks)));
  const lines = [`${classes} class${classes === 1 ? '' : 'es'} on today's timetable`];
  if (late.length) lines.push(`⚠ ${late.length} overdue: ${late.map(t => t.title).join(', ')}`);
  lines.push(due.length ? `${due.length} task(s) due today: ${due.map(t => t.title).join(', ')}` : 'No tasks due today');
  low.forEach(([, s]) => lines.push(`⚠ ${s.name}: ${count(s.marks).pc}%. ${advice(count(s.marks))}`));
  if (unread().length) lines.push(`${unread().length} unread important message(s)`);
  lines.push(`${deadlines().length} deadline(s) in the next 7 days`);
  return lines;
}
const agendaList = list => list.length ? `<ul class="timeline">${list.map(e => `<li><time>${esc(e.time || 'All day')}</time><span class="grow">${esc(e.title)}</span>${chip(e.kind, e.kind)}</li>`).join('')}</ul>` : empty('Nothing scheduled.');
const taskLine = t => `<div class="row"><input type="checkbox" data-act="done" data-id="${esc(t.id)}" ${t.done ? 'checked' : ''} aria-label="Done">
  <div class="grow ${t.done ? 'struck' : ''}">${esc(t.title)}</div>${chip(t.priority || 'Medium', t.priority || 'Medium')}<small class="${!t.done && t.due && t.due < today() ? 'bad' : ''}">${niceDay(t.due)}</small></div>`;

PAGES.home = () => {
  const h = new Date().getHours(), sum = total(), line = trend().map(x => x.pc), tasks = pendingTasks(), dl = deadlines();
  const go = (p, label) => btn(label + ' →', 'go', `data-page="${p}"`, 'link');
  const stat = (p, ic, value, label) => `<button class="card stat" data-act="go" data-page="${p}">${icon(ic)}<b>${value}</b><span>${label}</span></button>`;
  const marks = live().filter(([, s]) => s.ia?.length).map(([, s]) => {
    const pc = Math.round(s.ia.reduce((n, m) => n + m.got, 0) * 100 / s.ia.reduce((n, m) => n + m.max, 0));
    return `<div class="bar"><span>${esc(s.name)}</span><i><em style="width:${Math.min(pc, 100)}%"></em></i><small>${pc}%</small></div>`;
  }).join('');
  const appts = events(today(), addDays(today(), 30)).filter(e => e.kind === 'Appointment').slice(0, 4);
  return `<div class="home"><div><div class="hero">${icon('assistant')}<div><h1>Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}, ${esc(prefs.name)}.</h1>
    <p>Here's what's happening with your academic and personal life today.</p></div></div>
  <div class="stats">${stat('academics', 'academics', sum.t ? sum.pc + '%' : '—', 'Attendance')}${stat('tasks', 'tasks', tasks.length, 'Pending tasks')}
    ${stat('inbox', 'inbox', unread().length, 'Unread important')}${stat('calendar', 'calendar', dl.length, 'Deadlines this week')}</div>
  <div class="grid">
    ${card('Daily briefing', `<ul class="plain">${briefing().map(l => `<li>${esc(l)}</li>`).join('')}</ul>`, go('assistant', 'Ask AURA'))}
    ${card("Today's agenda", agendaList(events(today(), today())), go('calendar', 'Calendar'))}
    ${card('Upcoming tasks', tasks.slice(0, 5).map(taskLine).join('') || empty('No pending tasks.'), go('tasks', 'View all'))}
    ${card('Quick actions', `<div class="quick">${btn('Add task', 'add', 'data-type="task"')}${btn('Add note', 'add', 'data-type="note"')}${btn('Mark attendance', 'go', 'data-page="academics"')}${btn('Ask AURA', 'go', 'data-page="assistant"')}</div>`)}
    ${card('Attendance trend', `<div class="split">${ring(sum.pc)}<div class="grow">${spark(line.slice(-20))}<small class="mute">${sum.p} present of ${sum.t} classes · target ${prefs.target}%</small></div></div>`, go('academics', 'Details'))}
    ${card('Internal marks', marks || empty('Add IA marks inside a subject to see them here.'))}
    ${card('Upcoming deadlines', agendaList(dl.map(e => ({ ...e, time: niceDay(e.date) }))))}
    ${card('Appointments (30 days)', agendaList(appts.map(e => ({ ...e, time: niceDay(e.date) }))), go('personal', 'Personal'))}
    ${card('Important messages', unread().slice(0, 4).map(m => `<div class="row"><div class="grow"><b>${esc(m.title)}</b><small>${esc(m.from)}</small></div></div>`).join('') || empty('No unread important messages.'), go('inbox', 'Inbox'))}
  </div></div><aside class="dock">${card('AURA Assistant', chatBox(), `<small>${aiReady() ? 'AI' : 'On device'}</small>`)}</aside></div>`;
};
ACT.done = el => { toggleTask(el.dataset.id); save(); };
