// CONNECTED APPS: talks to your AURA backend (backend/worker.js). Read-only.
async function backend(path, body) {
  if (!/^https:\/\//.test(prefs.api || '')) throw new Error('Add your backend address in Settings first (it starts with https://).');
  if (!user) throw new Error('Sign in with Google first (Settings).');
  const res = await fetch(prefs.api.replace(/\/+$/, '') + path, {
    method: body ? 'POST' : 'GET', body: body && (body instanceof Blob ? body : JSON.stringify(body)),
    headers: { Authorization: 'Bearer ' + await fb.auth.currentUser.getIdToken(), 'Content-Type': body instanceof Blob ? 'application/octet-stream' : 'application/json' }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Backend error ' + res.status);
  return data;
}

// Adds new records. Never overwrites your ticks, read marks or deletions.
function applyImport(data) {
  let added = 0;
  for (const { id, at, ...m } of data.messages) {
    if (S.items[id]) continue;
    putItem('message', { ...m, channel: 'Email', date: iso(new Date(at)) }, id);
    added++;
  }
  for (const a of data.assignments) {
    const d = new Date(a.due), old = S.items[a.id];
    const fresh = { title: a.title, due: iso(d), time: a.hasTime ? d.toTimeString().slice(0, 5) : '' };
    if (!old) { putItem('task', { ...fresh, priority: 'Medium', category: 'Academic' }, a.id); added++; }
    else if (!old.del && (old.due !== fresh.due || old.time !== fresh.time || old.title !== fresh.title)) putItem('task', fresh, a.id);
  }
  return added;
}

async function importNow(quiet) {
  try {
    const data = await backend('/import');
    const added = applyImport(data);
    localStorage.setItem('aura:lastImport', Date.now());
    tidyMail();
    persist(); push?.();
    if (!busy()) render();
    if ((prefs.perms.mail || 'off') === 'ask') await suggestTasks(true);
    if (quiet) return;
    const missing = Object.entries(data.connected).filter(([, ok]) => !ok).map(([app]) => app === 'gmail' ? 'Gmail' : 'Classroom');
    alert(`Imported ${added} new item(s).` + (missing.length ? `\nNot connected yet: ${missing.join(', ')}` : '') + (data.errors.length ? `\nProblems:\n${data.errors.join('\n')}` : ''));
  } catch (e) { if (!quiet) alert(e.message); }
}
// When you open AURA, refresh if the last import was over an hour ago
function autoImport() { if (prefs.api && Date.now() - (+localStorage.getItem('aura:lastImport') || 0) > 3600000) importNow(true); }

// Keeps the synced data small: old imported mail is cleared (the original stays in Gmail)
function tidyMail() {
  const read = addDays(today(), -45), any = addDays(today(), -90);
  items('message').filter(m => m.id.startsWith('gm-') && (m.date < any || (!m.unread && m.date < read))).forEach(m => removeItem(m.id));
}

// Looks for things to do in messages not checked before. Results wait for your approval.
async function suggestTasks(quiet) {
  try {
    const list = items('message').filter(m => !m.scanned).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 15);
    if (!list.length) return quiet || alert('No new messages to check.');
    const { tasks } = await backend('/tasks', { today: today(), messages: list.map(m => ({ id: m.id, text: `Received ${m.date}. From ${m.from}. ${m.title}. ${m.text || ''}` })) });
    list.forEach(m => Object.assign(S.items[m.id], { scanned: true, u: Date.now() }));
    const count = {};
    let added = 0;
    for (const t of tasks) {
      if (t.due && t.due < today()) continue;
      count[t.messageId] = (count[t.messageId] || 0) + 1;
      const id = `log-mail-${t.messageId}-${count[t.messageId]}`;
      if (S.items[id]) continue;
      putItem('log', { rule: 'mail', title: t.title, due: t.due, status: 'Pending', on: today(), source: S.items[t.messageId]?.title || '' }, id);
      added++;
    }
    persist(); push?.();
    if (!busy()) render();
    if (!quiet) alert(added ? `${added} suggestion(s) are waiting in Automations > Approvals.` : 'No new tasks found in those messages.');
  } catch (e) { if (!quiet) alert(e.message); }
}
ACT.suggest = () => suggestTasks(false);

// ---------- Alerts while AURA is closed ----------
const fromUrl64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
ACT.alerts = async () => {
  try {
    if (!('serviceWorker' in navigator) || !window.PushManager) throw new Error('This browser does not support background alerts.');
    const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription();
    if (prefs.alerts && old) {
      await backend('/push/subscribe', { subscription: old.toJSON(), off: true });
      await old.unsubscribe();
      prefs.alerts = false;
    } else {
      if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked for this site.');
      const { key } = await backend('/push/key');
      await (await caches.open('aura-config')).put('api', new Response(prefs.api.replace(/\/+$/, '')));
      await old?.unsubscribe();
      const fresh = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromUrl64(key) });
      await backend('/push/subscribe', { subscription: fresh.toJSON() });
      prefs.alerts = true;
    }
    savePrefs();
  } catch (e) { alert(e.message); }
};

ACT.importNow = () => importNow(false);
ACT.connect = async el => {
  try { location.href = (await backend('/connect', { app: el.dataset.app, back: location.origin + location.pathname })).url; }
  catch (e) { alert(e.message); }
};
// The records sent with each AI question. Attendance is worked out here, not by the model.
const aiReady = () => !!(prefs.api && user);
function aiRecords(question = '') {
  const list = (name, rows) => `${name}:\n${rows.join('\n') || 'none'}`;
  return [
    `Today is ${today()} (${parseDay(today()).toLocaleDateString('en', { weekday: 'long' })}). Student: ${prefs.name}. Minimum attendance: ${prefs.target}%.`,
    list('ATTENDANCE', live().map(([, s]) => { const c = stats(s); return `${s.name}: ${c.pc}% (${c.p} of ${c.t}). ${advice(c)}${s.arrear ? '. Arrear subject' : ''}`; })),
    list('DOCUMENT EXCERPTS', excerpts(question)),
    list('NEXT 30 DAYS', events(today(), addDays(today(), 30)).slice(0, 60).map(e => `${e.date} ${e.time} ${e.kind}: ${e.title}`)),
    list('PENDING TASKS', pendingTasks().slice(0, 25).map(t => `${t.title} | due ${t.due || 'not set'} | ${t.priority || 'Medium'}`)),
    list('MESSAGES (newest first)', items('message').sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 20)
      .map(m => `${m.date} from ${m.from}: ${m.title}. ${(m.text || '').slice(0, 200)}`)),
    list('NOTES', items('note').slice(0, 15).map(n => `${n.title}: ${(n.text || '').slice(0, 200)}`))
  ].join('\n\n');
}

const appsCard = () => card('College updates', `<label>Backend address<input data-pref="api" inputmode="url" placeholder="https://aura.yourname.workers.dev" value="${esc(prefs.api || '')}"></label>
  <p class="mute">Read-only. Connect with your college account.</p><div class="btns start">${btn('Connect Gmail', 'connect', 'data-app="gmail"')}${btn('Connect Classroom', 'connect', 'data-app="google_classroom"')}${btn('Import now', 'importNow', '', 'b f')}${btn(prefs.alerts ? 'Turn background alerts off' : 'Turn background alerts on', 'alerts')}</div>`);

// ---------- Attendance from a portal screenshot ----------
const codeKey = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function matchSubject(row) {
  const list = live(), code = codeKey(row.code), name = String(row.name || '').toLowerCase().trim();
  return (code && list.find(([, s]) => codeKey(s.code) === code) || name && list.find(([, s]) => s.name.toLowerCase().trim() === name) || [''])[0];
}
// Shrinks large screenshots so they upload quickly and stay readable
async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}
ACT.shot = () => {
  if (!aiReady()) return alert('Sign in and add your backend address (Settings) first.');
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true });
  input.onchange = () => readShots([...input.files]);
  input.click();
};
async function readShots(files) {
  if (!files.length) return;
  dialog('<h3>Reading screenshot…</h3><p class="mute">This can take a few seconds each.</p>');
  try {
    const rows = [];
    for (const file of files) rows.push(...(await backend('/attendance', { image: await shrink(file) })).subjects);
    if (!rows.length) throw new Error('No attendance figures found. Try a clearer screenshot that shows subject codes and class counts.');
    reviewShots(rows);
  } catch (e) { dialog(`<h3>Couldn't read it</h3><p>${esc(e.message)}</p>`); }
}
// Nothing is saved until you check the figures and press Update
function reviewShots(rows) {
  const options = chosen => [['', 'Skip'], ['new', '+ New subject'], ...live().map(([id, s]) => [id, s.name])]
    .map(([v, t]) => `<option value="${esc(v)}" ${v === chosen ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const dates = rows.map(r => r.asOf).filter(d => d && d <= today()).sort();
  dialog(`<h3>Check before updating</h3><p class="mute">Compare these with your screenshot.</p>
    <label>These figures are up to<input type="date" name="asOf" required max="${today()}" value="${dates.at(-1) || today()}"></label>
    ${rows.map((r, i) => { const id = matchSubject(r), old = id && stats(S.subjects[id]), off = r.percent != null && Math.abs(r.present * 100 / r.total - r.percent) > 1.5;
      return `<fieldset class="found"><legend>${esc(r.code || r.name || 'Subject')}</legend><small>${esc(r.name)}${old ? ` · AURA now: ${old.p} of ${old.t}` : ''}</small>
        <select name="s${i}" aria-label="Subject">${options(id || 'new')}</select>
        <div class="form2"><label>Attended<input type="number" name="p${i}" min="0" value="${r.present}"></label><label>Classes held<input type="number" name="t${i}" min="0" value="${r.total}"></label></div>
        ${off ? `<small class="bad">The screenshot shows ${r.percent}%, which doesn't match these counts. Please check.</small>` : ''}</fieldset>`; }).join('')}`,
    form => {
      const asOf = form.elements.asOf.value;
      const picked = rows.map((r, i) => ({ r, id: form.elements['s' + i].value, p: +form.elements['p' + i].value, t: +form.elements['t' + i].value })).filter(x => x.id);
      // Check everything before changing anything
      if (picked.some(x => !Number.isInteger(x.p) || !Number.isInteger(x.t) || x.p < 0 || x.p > x.t)) throw new Error('Attended must be a whole number no larger than classes held.');
      const ids = picked.filter(x => x.id !== 'new').map(x => x.id);
      if (new Set(ids).size !== ids.length) throw new Error('Two rows point to the same subject. Set one of them to Skip.');
      for (const { r, id, p, t } of picked) {
        const sid = id === 'new' ? crypto.randomUUID() : id, old = S.subjects[sid];
        S.subjects[sid] = { name: r.name || r.code || 'Subject', marks: {}, del: false, ...old, code: old?.code || r.code || '', official: { p, t, asOf }, u: Date.now() };
      }
      save();
    }, 'Update attendance');
}
