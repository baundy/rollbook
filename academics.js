// ACADEMICS: the original Rollbook attendance screens, plus timetable, exams, absences and semesters
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const semName = id => S.items[id]?.title || '';

// Classes still to come for a subject, counted from the timetable up to the semester end date
function classesLeft(id) {
  if (!prefs.semEnd) return null;
  let n = 0;
  const slots = items('slot').filter(s => s.subject === id);
  if (!slots.length) return null;
  const tomorrow = addDays(today(), 1);
  for (let d = prefs.semStart > tomorrow ? prefs.semStart : tomorrow; d <= prefs.semEnd; d = addDays(d, 1))
    n += slots.filter(s => s.day === String(parseDay(d).getDay())).length;
  return n;
}

PAGES.academics = () => {
  if (view.id && S.subjects[view.id] && !S.subjects[view.id].del) return subjectPage(view.id);
  const tab = view.tab || 'Attendance';
  const head = title('Academics', 'Your Rollbook records, organised') + tabs(['Attendance', 'Timetable', 'Exams', 'Absences', 'Semesters'], tab);
  if (tab === 'Attendance') {
    const sems = items('semester'), list = live().filter(([, s]) => !view.sem || s.sem === view.sem), sum = total(list);
    const filter = sems.length ? `<select data-change="sem"><option value="">All semesters</option>${sems.map(s => `<option value="${esc(s.id)}" ${s.id === view.sem ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</select>` : '';
    return head + card('Overall attendance', `<div class="split">${ring(sum.pc)}<div>${chip('Present: ' + sum.p)} ${chip('Absent: ' + sum.a)} ${chip('Total: ' + sum.t)}<p>${advice(sum)}</p></div></div>`, filter)
      + `<div class="ch section"><h2>Subjects</h2><div class="btns">${btn('Update from screenshot', 'shot', '', 'b f')}${btn('+ Subject', 'addSubject')}</div></div>`
      + (list.length ? `<div class="subjects">${list.map(([id, s]) => { const c = stats(s); return `<button class="card subject ${isLow(c) ? 'low' : ''}" data-act="subject" data-id="${esc(id)}">
        <span class="top"><span>${esc(s.code || 'No code')}</span>${s.arrear ? chip('Arrear', 'High') : ''}</span><b class="name">${esc(s.name)}</b>
        <span class="num">${c.pc}<i>%</i></span><span class="meter"><span style="width:${c.pc}%"></span><u style="left:${prefs.target}%"></u></span>
        <small>${c.p} of ${c.t} attended</small><small class="tip">${advice(c)}</small></button>`; }).join('')}</div>` : card('', empty('Add your first subject, or start from a screenshot.')));
  }
  if (tab === 'Timetable') {
    const slots = items('slot').filter(s => S.subjects[s.subject] && !S.subjects[s.subject].del).sort((a, b) => a.start.localeCompare(b.start));
    const days = [1, 2, 3, 4, 5, 6, 0].map(d => { const l = slots.filter(s => s.day === String(d)); return l.length ? `<h3>${DAYS[d]}</h3>` + l.map(s => row(s, esc(S.subjects[s.subject].name), `${esc(s.start)}${s.end ? '–' + esc(s.end) : ''} ${esc(s.room)}`)).join('') : ''; }).join('');
    return head + card('Weekly timetable', days || empty('Add subjects first, then your weekly classes.'), btn('+ Class', 'add', 'data-type="slot"', 'b f'));
  }
  if (tab === 'Exams') return head + card('Examination schedule', items('exam').sort((a, b) => a.date.localeCompare(b.date))
    .map(e => row(e, esc(e.title), `${niceDay(e.date)} ${esc(e.time)} · ${esc(S.subjects[e.subject]?.name)} ${esc(e.room)}`)).join('') || empty('No exams added.'), btn('+ Exam', 'add', 'data-type="exam"', 'b f'));
  if (tab === 'Absences') return head + card('Documented absences', '<p class="mute">A record for your files. It does not change attendance percentages.</p>' + (items('absence').sort((a, b) => b.date.localeCompare(a.date))
    .map(a => row(a, esc(a.title), `${niceDay(a.date)} · ${esc(S.subjects[a.subject]?.name)}`, a.fileName ? btn('Certificate', 'file', `data-id="${esc(a.id)}"`, 'link') : '')).join('') || empty('None recorded.')), btn('+ Absence', 'add', 'data-type="absence"', 'b f'));
  const arrears = live().filter(([, s]) => s.arrear);
  return head + card('Semesters', items('semester').map(s => row(s, esc(s.title), esc(s.notes))).join('') || empty('Add a semester, then assign subjects to it from each subject page.'), btn('+ Semester', 'add', 'data-type="semester"', 'b f'))
    + card('Current semester dates', `<div class="form2"><label>Starts<input type="date" data-pref="semStart" value="${esc(prefs.semStart)}"></label><label>Ends<input type="date" data-pref="semEnd" value="${esc(prefs.semEnd)}"></label></div><small class="mute">Used by the timetable and attendance projections.</small>`)
    + card('Arrear / backlog subjects', arrears.map(([id, s]) => `<button class="row" data-act="subject" data-id="${esc(id)}"><span class="grow">${esc(s.name)}</span><small>${esc(semName(s.sem))}</small></button>`).join('') || empty('None. Mark a subject as arrear from its page.'));
};

function subjectPage(id) {
  const s = S.subjects[id], m = view.month, y = m.getFullYear(), mo = m.getMonth(), now = today();
  let cells = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<small>${d}</small>`).join('') + '<span></span>'.repeat(new Date(y, mo, 1).getDay());
  for (let d = 1; d <= new Date(y, mo + 1, 0).getDate(); d++) {
    const k = iso(new Date(y, mo, d)), v = s.marks[k]?.v || '';
    cells += `<button class="${v} ${k === now ? 't' : ''}" data-act="mark" data-day="${k}" ${k > now ? 'disabled' : ''} aria-label="${k} ${v === 'P' ? 'present' : v === 'A' ? 'absent' : ''}">${d}</button>`;
  }
  const c = view.all ? stats(s) : count(s.marks, iso(m).slice(0, 7)), overall = stats(s), left = classesLeft(id);
  const pct = (p, t) => t ? Math.round(p * 100 / t) : 0;
  const projection = left === null ? empty('Set semester dates (Semesters tab) and add this subject to the timetable to see a projection.')
    : `<p><b>${left}</b> classes left. Attend all: <b>${pct(overall.p + left, overall.t + left)}%</b> · Miss all: <b>${pct(overall.p, overall.t + left)}%</b></p>`;
  const history = Object.entries(s.marks).filter(([, x]) => x.v).sort().reverse();
  return title(esc(s.name), esc([s.code, semName(s.sem)].filter(Boolean).join(' · ')), btn('← All subjects', 'go', 'data-page="academics"') + btn('Edit', 'editSubject') + btn('Delete', 'delSubject', '', 'b d'))
    + (s.official ? `<p class="notice">Portal totals: <b>${s.official.p} of ${s.official.t}</b> up to ${niceDay(s.official.asOf)} ${s.official.asOf.slice(0, 4)}. Days you mark after that are added on top. ${btn('Remove', 'dropOfficial', '', 'link bad')}</p>` : '')
    + `<div class="grid">${card('Attendance', `<div class="nav">${btn('‹', 'month', 'data-n="-1" aria-label="Previous month"', 'link')}<b>${m.toLocaleString('en', { month: 'long', year: 'numeric' })}</b>${btn('›', 'month', 'data-n="1" aria-label="Next month"', 'link')}</div><div class="cal">${cells}</div>`)}
    ${card('Summary', `<div class="btns">${btn('This month', 'range', 'data-all=""', 'b ' + (view.all ? '' : 'f'))}${btn('All months', 'range', 'data-all="1"', 'b ' + (view.all ? 'f' : ''))}</div><div class="center">${ring(c.pc)}<div>${chip('Present: ' + c.p)} ${chip('Absent: ' + c.a)} ${chip('Total: ' + c.t)}</div><p>Overall: ${advice(overall)}</p></div>`)}
    ${card('What-if simulator', `<div class="sliders"><label>If I attend <output id="oa">0</output><input type="range" min="0" max="40" id="wa" value="0" data-input="whatif"></label><label>and miss <output id="om">0</output><input type="range" min="0" max="40" id="wm" value="0" data-input="whatif"></label></div><p id="wr">${overall.pc}% — ${advice(overall)}</p>`)}
    ${card('Projection', projection)}
    ${card('Internal assessment marks', (s.ia || []).map((x, i) => `<div class="row"><span class="grow">${esc(x.name)}</span><b>${x.got} / ${x.max}</b>${btn('✕', 'delIA', `data-i="${i}" aria-label="Delete"`, 'link bad')}</div>`).join('') || empty('No marks yet.'), btn('+ Marks', 'addIA'))}
    ${card('History', `<div class="scroll">${history.map(([d, x]) => `<div class="row"><span class="grow">${niceDay(d)} ${d.slice(0, 4)}</span>${chip(x.v === 'P' ? 'Present' : 'Absent', x.v)}</div>`).join('') || empty('No classes marked yet.')}</div>`)}</div>`;
}

const current = () => S.subjects[view.id];
const touch = () => { current().u = Date.now(); save(); };
ACT.subject = el => { const d = new Date(); view = { page: 'academics', id: el.dataset.id, month: new Date(d.getFullYear(), d.getMonth(), 1) }; render(); scrollTo(0, 0); };
ACT.month = el => { view.month = new Date(view.month.getFullYear(), view.month.getMonth() + +el.dataset.n, 1); render(); };
ACT.range = el => { view.all = !!el.dataset.all; render(); };
ACT.mark = el => {
  const s = current(), day = el.dataset.day;
  dialog(`<h3>${day}</h3><div class="btns"><button type="button" class="b f" data-v="P">✓ Present</button><button type="button" class="b d" data-v="A">✕ Absent</button><button type="button" class="b" data-v="">− Clear</button></div>`);
  $('#dlg').querySelectorAll('[data-v]').forEach(b => b.onclick = () => { s.marks[day] = { v: b.dataset.v, u: Date.now() }; $('#dlg').close(); save(); });
};
function subjectForm(id) {
  const s = S.subjects[id] || {};
  dialog(`<h3>${id ? 'Edit' : 'Add'} subject</h3>${field(['name', 'Subject name', 'text!'], s.name)}${field(['code', 'Subject code', 'text'], s.code)}
    ${field(['sem', 'Semester', 'select', [['', '—'], ...items('semester').map(x => [x.id, x.title])]], s.sem)}${field(['arrear', 'This is an arrear / backlog subject', 'check'], s.arrear)}`, f => {
    const name = f.elements.name.value.trim();
    if (!name) throw new Error('Enter a name');
    const sid = id || crypto.randomUUID();
    S.subjects[sid] = { del: false, marks: {}, ...S.subjects[sid], name, code: f.elements.code.value.trim(), sem: f.elements.sem.value, arrear: f.elements.arrear.checked, u: Date.now() };
    save();
  });
}
ACT.addSubject = () => subjectForm();
ACT.editSubject = () => subjectForm(view.id);
ACT.delSubject = () => {
  if (!confirm(`Delete ${current().name} and its attendance?`)) return;
  current().del = true; current().u = Date.now();
  view = { page: 'academics' };
  save();
};
ACT.addIA = () => dialog(`<h3>Add marks</h3>${field(['name', 'Assessment (e.g. IA 1)', 'text!'])}${field(['got', 'Marks scored', 'number!'])}${field(['max', 'Out of', 'number!'])}`, f => {
  const got = +f.elements.got.value, max = +f.elements.max.value;
  if (!(max > 0) || got > max) throw new Error('Marks must be between 0 and the maximum');
  (current().ia ||= []).push({ name: f.elements.name.value.trim(), got, max });
  touch();
});
ACT.delIA = el => { if (confirm('Delete these marks?')) { current().ia.splice(+el.dataset.i, 1); touch(); } };
function whatIf() {
  const c = stats(current()), a = Math.max(0, Math.floor(+$('#wa').value || 0)), m = Math.max(0, Math.floor(+$('#wm').value || 0));
  const p = c.p + a, t = c.t + a + m;
  $('#oa').textContent = a; $('#om').textContent = m;
  $('#wr').textContent = `${t ? Math.round(p * 100 / t) : 0}% — ${advice({ p, t })}`;
}
ACT.dropOfficial = () => { if (confirm('Go back to counting only the days you marked?')) { delete current().official; touch(); } };
