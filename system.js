// ASSISTANT, AUTOMATIONS and SETTINGS

// ---------- Assistant: an offline command helper, NOT an AI model ----------
// A real model would slot in at reply(): send the text plus TOOLS to YOUR backend (never put an API key in this code).
const TOOLS = { // the only things an assistant may do; a future AI calls these same functions
  addTask(text) {
    let due = '';
    text = text.replace(/\s+(?:due |on |by )?(today|tomorrow|\d{4}-\d{2}-\d{2})$/i, (_, w) => { w = w.toLowerCase(); due = w === 'today' ? today() : w === 'tomorrow' ? addDays(today(), 1) : w; return ''; });
    putItem('task', { title: text, due, priority: 'Medium', category: 'Academic' });
    save();
    return `Added task "${text}"${due ? ', due ' + niceDay(due) : ''}.`;
  }
};
function reply(q) {
  const t = q.toLowerCase().trim();
  const add = q.trim().match(/^(?:add|create|new)\s+(?:a\s+)?task:?\s+(.+)/i);
  if (add) return TOOLS.addTask(add[1]);
  if (/brief|today|summary/.test(t)) return briefing().join('\n');
  if (/attendance|miss|bunk/.test(t)) {
    const words = t.match(/[a-z0-9]+/g);
    const hit = live().filter(([, s]) => { const name = s.name.toLowerCase(), initials = name.split(/\s+/).map(w => w[0]).join(''); return t.includes(name) || words.includes(initials) || words.includes((s.code || '').toLowerCase()); });
    const list = hit.length ? hit : live();
    return list.map(([, s]) => { const c = count(s.marks); return `${s.name}: ${c.pc}% (${c.p}/${c.t}). ${advice(c)}.`; }).join('\n') || 'No subjects yet.';
  }
  if (/task|deadline|due|upcoming/.test(t)) return pendingTasks().slice(0, 8).map(x => `• ${x.title}${x.due ? ' — ' + niceDay(x.due) : ''}`).join('\n') || 'No pending tasks.';
  const found = Object.values(S.items).filter(i => !i.del && [i.title, i.text, i.notes].join(' ').toLowerCase().includes(t)).slice(0, 8);
  if (t.length > 2 && found.length) return 'Found in your records:\n' + found.map(i => `• ${i.type}: ${i.title}`).join('\n');
  return 'I can answer: "briefing", "attendance in CN", "tasks", "add task Finish report tomorrow", or a word to search your records. I am not an AI model yet.';
}
const chat = []; // kept only until you close the app
// The same chat is used on the Assistant page and beside the dashboard on wide screens
const chatBox = () => `<div class="chat">${[{ me: false, text: `Hi ${prefs.name}. Try one of these, or type your own.` }, ...chat].map(m => `<p class="${m.me ? 'me' : ''}">${esc(m.text)}</p>`).join('')}</div>
    <div class="btns start">${['Daily briefing', 'My attendance', 'Upcoming tasks'].map(x => btn(x, 'ask', `data-q="${x}"`)).join('')}</div>
    <form data-form="ask" class="askbar"><input name="q" placeholder="Ask about your records…" autocomplete="off" maxlength="200"><button class="b f">Send</button></form>`;
PAGES.assistant = () => title('Assistant', aiReady() ? 'AI answers from your records · check important facts' : 'On-device helper · sign in and add your backend to use AI') + card('', chatBox());
async function ask(q) {
  if (!q.trim()) return;
  const history = chat.slice(-6), answer = { me: false, text: 'Thinking…' };
  chat.push({ me: true, text: q }, answer);
  const show = () => { render(); document.querySelector('.chat p:last-child')?.scrollIntoView({ block: 'nearest' }); };
  // Commands such as "add task" are always handled on this device, never by the model
  if (!aiReady() || /^\s*(add|create|new)\s+(a\s+)?task/i.test(q)) { answer.text = reply(q); return show(); }
  show();
  try { answer.text = (await backend('/ask', { question: q, records: aiRecords(q), history })).answer; }
  catch (e) { answer.text = `AI unavailable: ${e.message}\n\nOn-device answer:\n${reply(q)}`; }
  show();
}
ACT.ask = el => ask(el.dataset.q);

// ---------- Automations: fixed local rules that run while the app is open ----------
const RULES = {
  attendance: { name: 'Low attendance alert', when: 'A subject is below your target', then: 'Create a high-priority task',
    find: () => live().filter(([, s]) => isLow(count(s.marks))).map(([id, s]) => ({ key: `att-${id}-${today().slice(0, 7)}`, title: `Attendance low in ${s.name}: ${advice(count(s.marks))}`, due: today() })) },
  exam: { name: 'Exam preparation', when: 'An exam is within 7 days', then: 'Create a preparation task',
    find: () => items('exam').filter(e => e.date >= today() && e.date <= addDays(today(), 7)).map(e => ({ key: `exam-${e.id}-${e.date}`, title: `Prepare for ${e.title}`, due: e.date < addDays(today(), 1) ? e.date : addDays(e.date, -1) })) },
  bill: { name: 'Bill reminder', when: 'A bill is due soon', then: 'Create a payment task',
    find: () => items('bill').filter(b => b.date <= addDays(today(), +prefs.leadDays)).map(b => ({ key: `bill-${b.id}-${b.date}`, title: `Pay ${b.title}`, due: b.date })) }
  ,
  mail: { name: 'Tasks from messages', when: 'New messages arrive (needs the AI backend)', then: 'Suggest tasks for you to approve', find: () => [] }
};
const PERMS = [['off', 'Off'], ['ask', 'Ask me first'], ['auto', 'Do it automatically']];

// Each result has a fixed id (the rule's key), so it is only ever handled once, on any device
function perform(id) {
  const log = S.items[id];
  try {
    putItem('task', { title: log.title, due: log.due, priority: log.rule === 'mail' ? 'Medium' : 'High', category: log.rule === 'bill' ? 'Personal' : 'Academic' }, 'auto-' + id);
    Object.assign(log, { status: 'Completed', u: Date.now() });
  } catch (err) { Object.assign(log, { status: 'Failed', error: String(err), u: Date.now() }); }
}
function runAutomations() {
  let changed = false;
  for (const [rule, r] of Object.entries(RULES)) {
    const perm = prefs.perms[rule] || 'off';
    if (perm === 'off') continue;
    for (const found of r.find()) {
      const id = 'log-' + found.key;
      if (S.items[id]) continue;
      putItem('log', { rule, title: found.title, due: found.due, status: 'Pending', on: today() }, id);
      if (perm === 'auto') perform(id);
      changed = true;
    }
  }
  if (changed) { persist(); push?.(); }
  return changed;
}
PAGES.automations = () => {
  const tab = view.tab || 'Rules', logs = items('log').sort((a, b) => b.u - a.u);
  const line = l => `<div class="row"><div class="grow"><b>${esc(l.title)}</b><small>${esc(RULES[l.rule]?.name)} · ${niceDay(l.on)} ${l.due ? '· due ' + niceDay(l.due) : ''} ${l.source ? '· from “' + esc(l.source) + '”' : ''} ${esc(l.error)}</small></div>
    ${l.status === 'Pending' ? btn('Approve', 'approve', `data-id="${esc(l.id)}"`, 'b f') + btn('Reject', 'reject', `data-id="${esc(l.id)}"`) : chip(l.status, l.status)}
    ${l.status === 'Failed' ? btn('Retry', 'approve', `data-id="${esc(l.id)}"`) : ''}</div>`;
  const pending = logs.filter(l => l.status === 'Pending');
  const body = tab === 'Rules' ? Object.entries(RULES).map(([k, r]) => card(r.name, `<p><b>When:</b> ${r.when}<br><b>Then:</b> ${r.then}</p><label>Permission<select data-perm="${k}">${PERMS.filter(([v]) => k !== 'mail' || v !== 'auto').map(([v, t]) => `<option value="${v}" ${(prefs.perms[k] || 'off') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      ${k === 'bill' ? `<label>Days before the due date<input type="number" min="0" max="30" data-pref="leadDays" value="${+prefs.leadDays}"></label>` : ''}`)).join('')
    : card(tab, (tab === 'Approvals' ? pending : logs.filter(l => l.status !== 'Pending')).map(line).join('') || empty('Nothing here.'));
  return title('Automations', 'See and control what AURA does on its own') + `<p class="notice">Rules run while AURA is open, and only change records inside AURA. Background alerts (Settings) only notify you. ${pending.length} waiting for approval.</p>` + tabs(['Rules', 'Approvals', 'History'], tab) + body;
};
ACT.approve = el => { perform(el.dataset.id); save(); };
ACT.reject = el => { Object.assign(S.items[el.dataset.id], { status: 'Rejected', u: Date.now() }); save(); };

// ---------- Settings ----------
PAGES.settings = () => {
  const sel = (key, list) => `<select data-pref="${key}">${list.map(a => `<option ${a === prefs[key] ? 'selected' : ''}>${a}</option>`).join('')}</select>`;
  const line = (label, small, act) => `<button class="row" data-act="${act}"><span class="grow"><b>${label}</b><small>${small}</small></span></button>`;
  return title('Settings', 'Profile, appearance, data and permissions') + '<div class="grid">'
    + card('Profile', `<label>Your name<input data-pref="name" maxlength="40" value="${esc(prefs.name)}"></label><label>Minimum attendance %<input type="number" min="1" max="100" data-pref="target" value="${+prefs.target}"></label>`)
    + card('Appearance', `<label>Theme${sel('theme', ['dark', 'light'])}</label><label>Accent colour${sel('colour', ['violet', 'indigo', 'teal', 'plum', 'amber'])}</label>`)
    + card('Notifications', `<p class="mute">A summary when you open AURA. For alerts while it is closed, see College updates.</p>${line(prefs.notify ? 'Turn off' : 'Turn on', 'Browser notification', 'notify')}`)
    + appsCard()
    + card('Sync and integrations', line(user ? 'Sign out' : 'Sign in with Google to sync', esc(syncMsg || (user ? user.email : window.FIREBASE_CONFIG ? 'Not signed in' : 'Not set up: data is only on this device')), 'sync')
      + ['WhatsApp', 'Google Calendar', 'Google Drive'].map(n => `<div class="row"><span class="grow">${n}</span>${chip('Not connected')}</div>`).join(''))
    + card('AI configuration', '<p>Answers come from Llama 3.3 on Cloudflare Workers AI, through your backend. Each question sends your attendance, schedule, tasks, recent messages and notes to Cloudflare. Finding tasks and reading documents send that content too. The model cannot change anything without your approval.</p>')
    + card('Permissions', '<p>Automations are off until you allow each one.</p>' + btn('Manage permissions', 'go', 'data-page="automations"'))
    + card('Privacy and data', '<p class="mute">No tracking. Records stay in this browser, plus your own Firebase project if you turn on sync. Backups are not encrypted.</p>'
      + line('Back up', 'Records and files, as one download', 'export') + line('Restore', 'Merges a Rollbook or AURA backup', 'import')
      + (localStorage.getItem(KEY + ':pre-aura') ? line('Original Rollbook copy', 'Your data as it was before AURA', 'original') : ''))
    + '</div>';
};
ACT.original = () => download(new Blob([localStorage.getItem(KEY + ':pre-aura')], { type: 'application/json' }), 'rollbook-before-aura.json');
ACT.notify = async () => {
  if (!prefs.notify && (!('Notification' in window) || await Notification.requestPermission() !== 'granted')) return alert('Notifications are blocked or not supported here.');
  prefs.notify = !prefs.notify; savePrefs();
};
const toDataURL = blob => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });
ACT.export = async () => {
  const files = {};
  for (const [id, i] of Object.entries(S.items)) if (i.fileName && !i.del) { const b = await getFile(id); if (b) files[id] = await toDataURL(b); }
  download(new Blob([JSON.stringify({ ...S, files })], { type: 'application/json' }), `aura-backup-${today()}.json`);
};
ACT.import = () => $('#file').click();
async function restore(file) {
  try {
    const { files = {}, ...data } = JSON.parse(await file.text());
    if (!data.subjects) throw new Error('not a backup');
    for (const [id, url] of Object.entries(files)) if (String(url).startsWith('data:')) await putFile(id, await (await fetch(url)).blob());
    S = merge(S, data); save(); alert('Backup restored');
  } catch { alert("That file isn't a Rollbook or AURA backup"); }
}
