// LOOK AND FEEL: pointer light, counting numbers, the attendance orbit and the command bar.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
document.addEventListener('pointermove', e => {
  const c = e.target.closest?.('.card');
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', e.clientX - r.left + 'px');
  c.style.setProperty('--my', e.clientY - r.top + 'px');
}, { passive: true });

// Numbers marked data-count run up from zero when a screen opens
function countUp() {
  if (calm.matches) return;
  document.querySelectorAll('[data-count]').forEach(el => {
    const end = +el.dataset.count, suffix = el.dataset.suffix || '', start = performance.now();
    const step = now => {
      const k = Math.min(1, (now - start) / 700);
      el.firstChild.textContent = Math.round(end * (1 - (1 - k) ** 3)) + suffix;
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// One ring per subject, weakest on the outside. Hover to inspect, tap to open.
function orbit(sum) {
  const all = live().map(([id, s]) => ({ id, name: s.name, ...stats(s) })).filter(c => c.t).sort((a, b) => a.pc - b.pc);
  const list = all.slice(0, 6), label = sum.t ? sum.pc + '%' : '—';
  const rings = list.map((c, i) => { const r = 88 - i * 10.5; return `<circle class="trk" cx="100" cy="100" r="${r}"/><circle class="arc ${isLow(c) ? 'low' : ''}" cx="100" cy="100" r="${r}" pathLength="100" stroke-dasharray="${c.pc} 100" transform="rotate(-90 100 100)" data-act="hit" data-id="${esc(c.id)}" data-orb="${esc(c.id)}" data-pc="${c.pc}" data-name="${esc(c.name)}"><title>${esc(c.name)}: ${c.pc}%</title></circle>`; }).join('');
  return `<div class="orbit" data-label="${label}"><svg viewBox="0 0 200 200" role="img" aria-label="Overall attendance ${label}">
    <defs><linearGradient id="orb" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="var(--p2)"/><stop offset="1" stop-color="var(--p)"/></linearGradient></defs>
    <circle class="halo" cx="100" cy="100" r="99"/>${rings || '<circle class="trk" cx="100" cy="100" r="80"/>'}
    <text class="big" x="100" y="106">${label}</text><text class="sm" x="100" y="120">overall</text></svg>
    <div class="legend">${list.map(c => `<button data-act="hit" data-id="${esc(c.id)}" data-orb="${esc(c.id)}"><span>${esc(c.name)}</span><b class="${isLow(c) ? 'bad' : ''}">${c.pc}%</b></button>`).join('') || '<small>Add subjects to light up the orbit.</small>'}
    ${all.length > list.length ? `<small>${all.length - list.length} stronger subject(s) not shown</small>` : ''}</div></div>`;
}
function spotlight(id) {
  const box = $('.orbit');
  if (!box) return;
  box.classList.toggle('hover', !!id);
  box.querySelectorAll('[data-orb]').forEach(el => el.classList.toggle('hot', el.dataset.orb === id));
  const arc = id && [...box.querySelectorAll('.arc')].find(a => a.dataset.orb === id);
  box.querySelector('.big').textContent = arc ? arc.dataset.pc + '%' : box.dataset.label;
  box.querySelector('.sm').textContent = arc ? arc.dataset.name.slice(0, 16) : 'overall';
}
document.addEventListener('pointerover', e => spotlight(e.target.closest?.('[data-orb]')?.dataset.orb));
document.addEventListener('focusin', e => spotlight(e.target.closest?.('[data-orb]')?.dataset.orb));

// Command bar (Ctrl K): jump anywhere, run actions, search records, or ask AURA
let commands = [];
ACT.search = () => {
  dialog('<input type="search" id="q" placeholder="Type a command, search, or ask a question" autocomplete="off"><div id="hits"></div>');
  const PAGE_OF = { task: 'tasks', note: 'knowledge', message: 'inbox', event: 'calendar', reminder: 'personal', exam: 'academics', absence: 'academics', semester: 'academics', slot: 'academics', log: 'automations' };
  const go = page => () => ACT.go({ dataset: { page } });
  const base = [['Add a task', 'action', () => editItem('task')], ['Add a note or file', 'action', () => editItem('note')],
    ['Scan attendance screenshot', 'action', () => { $('#dlg').close(); ACT.shot(); }], ['Switch light or dark', 'action', () => { $('#dlg').close(); ACT.theme(); }],
    ...NAV.map(p => ['Go to ' + label(p), 'page', go(p)])];
  let at = 0;
  const draw = () => {
    const raw = $('#q').value.trim(), q = raw.toLowerCase();
    commands = [
      ...base.filter(([t]) => t.toLowerCase().includes(q)),
      ...(q ? live().filter(([, s]) => (s.name + ' ' + (s.code || '')).toLowerCase().includes(q)).map(([id, s]) => [s.name, 'subject', () => ACT.hit({ dataset: { id } })]) : []),
      ...(q ? Object.values(S.items).filter(i => !i.del && [i.title, i.text, i.notes].join(' ').toLowerCase().includes(q)).map(i => [i.title, i.type, go(PAGE_OF[i.type] || 'personal')]) : [])
    ].slice(0, q ? 10 : 8);
    if (q) commands.push([`Ask AURA: “${raw}”`, 'assistant', () => { ACT.go({ dataset: { page: 'assistant' } }); ask(raw); }]);
    at = Math.max(0, Math.min(at, commands.length - 1));
    $('#hits').innerHTML = commands.map(([t, kind], i) => `<button type="button" class="row ${i === at ? 'sel' : ''}" data-act="cmd" data-i="${i}">${esc(t)}<small>${esc(kind)}</small></button>`).join('');
  };
  $('#q').oninput = () => { at = 0; draw(); };
  $('#q').onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + commands.length) % commands.length; draw(); $('#hits .sel')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); commands[at]?.[2](); }
  };
  draw(); $('#q').focus();
};
ACT.cmd = el => commands[+el.dataset.i]?.[2]();
