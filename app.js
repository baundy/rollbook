// APP SHELL: navigation, drawing the current page, events, search and sync. Starts the app.
const NAV = ['home', 'assistant', 'academics', 'tasks', 'calendar', 'knowledge', 'inbox', 'personal', 'automations', 'settings'];
const label = p => p[0].toUpperCase() + p.slice(1);

function navButton(p) {
  const n = p === 'inbox' ? unread().length : p === 'automations' ? items('log').filter(l => l.status === 'Pending').length : 0;
  return `<button class="${view.page === p ? 'on' : ''}" data-act="go" data-page="${p}">${icon(p)}<span>${label(p)}</span>${n ? `<em>${n}</em>` : ''}</button>`;
}
function render() {
  const r = document.documentElement;
  r.dataset.theme = prefs.theme; r.dataset.colour = prefs.colour;
  $('#side').innerHTML = `<div class="logo">${icon('assistant')} AURA</div>` + NAV.map(navButton).join('');
  $('#bottom').innerHTML = ['home', 'academics', 'tasks', 'calendar'].map(navButton).join('') + `<button data-act="menu">${icon('more')}<span>More</span></button>`;
  const alerts = pendingTasks().filter(t => t.due && t.due <= today()).length + unread().length;
  $('#bell').innerHTML = icon('bell') + (alerts ? `<em>${alerts}</em>` : '');
  $('#app').innerHTML = PAGES[view.page]();
}
ACT.menu = () => dialog(`<div class="menu">${NAV.map(navButton).join('')}</div>`);
ACT.theme = () => { prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark'; savePrefs(); };
ACT.bell = () => dialog(`<h3>Needs attention</h3><ul class="plain">${briefing().map(l => `<li>${esc(l)}</li>`).join('')}</ul>`);
ACT.search = () => {
  dialog('<input type="search" id="q" placeholder="Search subjects, tasks, notes…" autocomplete="off"><div id="hits"></div>');
  $('#q').oninput = e => {
    const q = e.target.value.toLowerCase().trim();
    const PAGE_OF = { task: 'tasks', note: 'knowledge', message: 'inbox', event: 'calendar', reminder: 'personal', exam: 'academics', absence: 'academics', semester: 'academics', slot: 'academics', log: 'automations' };
    const hits = !q ? [] : [
      ...live().filter(([, s]) => (s.name + ' ' + (s.code || '')).toLowerCase().includes(q)).map(([id, s]) => `<button class="row" data-act="hit" data-id="${esc(id)}">Subject · ${esc(s.name)}</button>`),
      ...Object.values(S.items).filter(i => !i.del && [i.title, i.text, i.notes].join(' ').toLowerCase().includes(q)).map(i => `<button class="row" data-act="go" data-page="${PAGE_OF[i.type] || 'personal'}">${esc(label(i.type))} · ${esc(i.title)}</button>`)
    ];
    $('#hits').innerHTML = hits.slice(0, 12).join('') || (q ? empty('No matches.') : '');
  };
};
ACT.hit = el => { $('#dlg').close(); ACT.subject(el); };

// One set of listeners for the whole app: elements say what they do with data-… attributes
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) ACT[el.dataset.act](el);
});
document.addEventListener('change', e => {
  const { pref, perm, change } = e.target.dataset, v = e.target.value;
  if (pref) {
    prefs[pref] = pref === 'target' ? Math.min(100, Math.max(1, +v || 85)) : pref === 'leadDays' ? Math.min(30, Math.max(0, +v || 0)) : v.trim();
    runAutomations(); savePrefs();
  } else if (perm) { prefs.perms = { ...prefs.perms, [perm]: v }; runAutomations(); savePrefs(); }
  else if (change) { view[change] = v; render(); }
});
document.addEventListener('input', e => {
  const k = e.target.dataset.input;
  if (k === 'whatif') whatIf();
  if (k === 'knowledge') { view.q = e.target.value; $('#notes').innerHTML = noteList(); }
});
document.addEventListener('submit', e => {
  if (e.target.dataset.form === 'ask') { e.preventDefault(); ask(e.target.elements.q.value); }
});
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ACT.search(); } });
$('#file').onchange = async e => { if (e.target.files[0]) await restore(e.target.files[0]); e.target.value = ''; };
window.addEventListener('storage', e => { if (e.key === KEY && e.newValue) { S = merge(S, JSON.parse(e.newValue)); render(); } }); // second tab

// ---------- Sync through your own Firebase project (same logic as Rollbook) ----------
let fb, user = null, syncMsg = '';
const busy = () => $('#dlg').open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName); // don't redraw while you type
async function startSync() {
  if (!window.FIREBASE_CONFIG) return;
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-';
  try {
    const [A, U, F] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(base + n + '.js')));
    const fa = A.initializeApp(window.FIREBASE_CONFIG), auth = U.getAuth(fa), db = F.getFirestore(fa);
    fb = { U, auth };
    let stop;
    U.onAuthStateChanged(auth, u => {
      stop?.(); push = null; user = u; syncMsg = ''; render();
      if (!u) return;
      const ref = F.doc(db, 'users', u.uid);
      // Transaction so two devices never overwrite each other
      const up = () => F.runTransaction(db, async t => { const snap = await t.get(ref); S = merge(snap.data() || {}, S); t.set(ref, S); })
        .then(() => { persist(); syncMsg = 'Synced ' + u.email; if (!busy()) render(); })
        .catch(err => { syncMsg = 'Not synced yet: ' + err.code; if (!busy()) render(); });
      push = up;
      stop = F.onSnapshot(ref, snap => { if (snap.exists()) { S = merge(S, snap.data()); persist(); if (!busy()) render(); } });
      up().then(autoImport); window.ononline = up;
    });
  } catch { syncMsg = 'Sync unavailable (offline)'; }
}
ACT.sync = () => {
  if (!window.FIREBASE_CONFIG) return alert('Sync is not set up yet. Follow "Link PC and phone" in README.md.');
  if (!fb) return alert('Sync could not load. Check your internet and reopen the app.');
  user ? fb.U.signOut(fb.auth) : fb.U.signInWithPopup(fb.auth, new fb.U.GoogleAuthProvider()).catch(e => alert(e.code));
};

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
if (location.search === '?refresh') { localStorage.removeItem('aura:lastImport'); history.replaceState(null, '', location.pathname); } // opened from an alert
runAutomations(); render(); loadTexts(); startSync();
if (prefs.notify && window.Notification?.permission === 'granted')
  navigator.serviceWorker?.ready.then(reg => reg.showNotification('AURA', { body: briefing().slice(0, 3).join('\n'), icon: 'icon-192.png' }));
