// HOME: the dashboard and daily briefing
const pendingTasks = () => items('task').filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
const unread = () => items('message').filter(m => m.important && m.unread);
const deadlines = () => events(today(), addDays(today(), 7)).filter(e => ['Task', 'Exam', 'Bill'].includes(e.kind))
  .filter(e => !(e.kind === 'Bill' && items('task').some(t => t.title === `Pay ${e.title}` && t.due === e.date)));

// Facts worked out from your records (not AI)
function briefing() {
  const now = events(today(), today()), classes = now.filter(e => e.kind === 'Class').length;
  const due = pendingTasks().filter(t => t.due === today()), late = pendingTasks().filter(t => t.due && t.due < today());
  const low = live().filter(([, s]) => isLow(stats(s)));
  const lines = [`${classes} class${classes === 1 ? '' : 'es'} on today's timetable`];
  if (late.length) lines.push(`⚠ ${late.length} overdue: ${late.map(t => t.title).join(', ')}`);
  lines.push(due.length ? `${due.length} task(s) due today: ${due.map(t => t.title).join(', ')}` : 'No tasks due today');
  low.forEach(([, s]) => lines.push(`⚠ ${s.name}: ${stats(s).pc}%. ${advice(stats(s))}`));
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
  const stat = (p, ic, n, suffix, name, tone, extra) => `<button class="card stat ${tone}" data-act="go" data-page="${p}">${icon(ic)}<span>${name}</span><b ${n === null ? '' : `data-count="${n}" data-suffix="${suffix}"`}>${n === null ? '—' : n + suffix}</b>${extra}</button>`;
  const quick = (ic, name, act, data = '') => `<button data-act="${act}" ${data}>${icon(ic)}<span>${name}</span></button>`;
  const marks = live().filter(([, s]) => s.ia?.length).map(([, s]) => {
    const pc = Math.round(s.ia.reduce((n, m) => n + m.got, 0) * 100 / s.ia.reduce((n, m) => n + m.max, 0));
    return `<div class="bar"><span>${esc(s.name)}</span><i><em style="width:${Math.min(pc, 100)}%"></em></i><small>${pc}%</small></div>`;
  }).join('');
  const appts = events(today(), addDays(today(), 30)).filter(e => e.kind === 'Appointment').slice(0, 4);
  const low = live().filter(([, x]) => isLow(stats(x))).length, late = tasks.filter(t => t.due && t.due < today()).length;
  const note = text => `<small>${text}</small>`;
  const time = new Date().toTimeString().slice(0, 5), next = events(today(), today()).find(e => e.time >= time);
  const headline = late ? `${late} task(s) are overdue. Start there.` : low ? `${low} subject(s) are below ${prefs.target}% attendance.` : next ? `Next up at ${next.time}: ${esc(next.title)}.` : 'Nothing urgent. A good time to get ahead.';
  return `<div class="home"><div>
  <section class="card core"><div><div class="now">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · ${time}</div>
    <h1>Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}, ${esc(prefs.name.split(' ')[0])}.</h1><p class="mute">${headline}</p>
    <div class="btns">${btn(icon('assistant') + 'Ask AURA', 'go', 'data-page="assistant"', 'b f')}${btn(icon('camera') + 'Scan attendance', 'shot')}</div></div>${orbit(sum)}</section>
  <div class="stats">${stat('academics', 'academics', sum.t ? sum.pc : null, '%', 'Attendance', '', line.length > 1 ? spark(line.slice(-20)) : note(low ? `${low} below target` : 'Mark classes to begin'))}
    ${stat('tasks', 'tasks', tasks.length, '', 'Pending', 'green', note(late ? `${late} overdue` : 'Nothing overdue'))}
    ${stat('inbox', 'inbox', unread().length, '', 'Unread', 'blue', note(unread()[0] ? esc(unread()[0].from) : 'All read'))}
    ${stat('calendar', 'calendar', dl.length, '', 'Deadlines', 'pink', note(dl[0] ? 'Next: ' + niceDay(dl[0].date) : 'Clear week'))}</div>
  <div class="dash">
    ${card("Today's agenda", agendaList(events(today(), today())), go('calendar', 'Calendar'), 'w7')}
    ${card('Quick actions', `<div class="quick">${quick('tasks', 'Add task', 'add', 'data-type="task"')}${quick('upload', 'Upload notes', 'add', 'data-type="note"')}${quick('knowledge', 'Knowledge', 'go', 'data-page="knowledge"')}${quick('search', 'Command bar', 'search')}</div>`, '', 'w5')}
    ${card('Upcoming tasks', tasks.slice(0, 5).map(taskLine).join('') || empty('No pending tasks.'), go('tasks', 'View all'), 'w7')}
    ${card('Daily briefing', `<ul class="plain">${briefing().map(l => `<li>${esc(l)}</li>`).join('')}</ul>`, '', 'w5')}
    ${card('Upcoming deadlines', agendaList(dl.map(e => ({ ...e, time: niceDay(e.date) }))), '', 'w7')}
    ${card('Important messages', unread().slice(0, 4).map(m => `<div class="row"><div class="grow"><b>${esc(m.title)}</b><small>${esc(m.from)}</small></div></div>`).join('') || empty('No unread important messages.'), go('inbox', 'Inbox'), 'w5')}
    ${marks ? card('Internal marks', marks, '', 'w12') : ''}
    ${appts.length ? card('Appointments', agendaList(appts.map(e => ({ ...e, time: niceDay(e.date) }))), go('personal', 'Personal'), 'w12') : ''}
  </div></div><aside class="dock">${card('AURA Assistant', chatBox(), `<small class="online">${aiReady() ? 'AI' : 'On device'}</small>`)}</aside></div>`;
};
ACT.done = el => { toggleTask(el.dataset.id); save(); };
