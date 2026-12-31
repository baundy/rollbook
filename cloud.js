// CONNECTED APPS: talks to your AURA backend (backend/worker.js). Read-only.
async function backend(path, body) {
  if (!/^https:\/\//.test(prefs.api || '')) throw new Error('Add your backend address in Settings first (it starts with https://).');
  if (!user) throw new Error('Sign in with Google first (Settings).');
  const res = await fetch(prefs.api.replace(/\/+$/, '') + path, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + await fb.auth.currentUser.getIdToken(), 'Content-Type': 'application/json' }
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
    persist(); push?.();
    if (!busy()) render();
    if (quiet) return;
    const missing = Object.entries(data.connected).filter(([, ok]) => !ok).map(([app]) => app === 'gmail' ? 'Gmail' : 'Classroom');
    alert(`Imported ${added} new item(s).` + (missing.length ? `\nNot connected yet: ${missing.join(', ')}` : '') + (data.errors.length ? `\nProblems:\n${data.errors.join('\n')}` : ''));
  } catch (e) { if (!quiet) alert(e.message); }
}
// When you open AURA, refresh if the last import was over an hour ago
function autoImport() { if (prefs.api && Date.now() - (+localStorage.getItem('aura:lastImport') || 0) > 3600000) importNow(true); }

ACT.importNow = () => importNow(false);
ACT.connect = async el => {
  try { location.href = (await backend('/connect', { app: el.dataset.app, back: location.origin + location.pathname })).url; }
  catch (e) { alert(e.message); }
};
const appsCard = () => card('College updates', `<label>Backend address<input data-pref="api" inputmode="url" placeholder="https://aura.yourname.workers.dev" value="${esc(prefs.api || '')}"></label>
  <p class="mute">Read-only. Connect with your college account.</p><div class="btns start">${btn('Connect Gmail', 'connect', 'data-app="gmail"')}${btn('Connect Classroom', 'connect', 'data-app="google_classroom"')}${btn('Import now', 'importNow', '', 'b f')}</div>`);
