"""Browser test. Run from the project folder:  python3 tests/test.py
Needs: pip install playwright && playwright install chromium"""
import functools, http.server, json, random, subprocess, threading, datetime as dt
from playwright.sync_api import sync_playwright

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), functools.partial(Quiet, directory='.'))
threading.Thread(target=srv.serve_forever, daemon=True).start()

# Realistic old Rollbook data
random.seed(1)
today = dt.date.today()
old = {'subjects': {f's{i}': {'name': n, 'u': 1, 'del': False, 'marks': {
    str(today - dt.timedelta(d)): {'v': random.choice('PPPPA'), 'u': 1} for d in range(1, 40) if random.random() < .5}}
    for i, n in enumerate(['Computer Networks', 'Software Engineering', 'Machine Learning'])}}

# Original Rollbook formulas, taken from the first Git commit
orig = subprocess.check_output(['git', 'show', 'rollbook-original:app.js'], text=True)
orig = orig[orig.index('function count'):orig.index('const gauge')]

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={'width': 1440, 'height': 1000})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: d.accept())
    page.goto('http://127.0.0.1:8765/index.html')
    page.evaluate("d => { localStorage.clear(); localStorage.setItem('rollbook', d); localStorage.setItem('rollbook:prefs', JSON.stringify({accent:'teal',dark:false,target:75})) }", json.dumps(old))
    page.reload()

    # 1. Old records load unchanged and a safety copy exists
    assert page.evaluate("S.subjects") == old['subjects']
    assert json.loads(page.evaluate("localStorage.getItem('rollbook:pre-aura')")) == old
    assert page.evaluate("prefs.target") == 75

    # 2. Maths identical to the original
    diff = page.evaluate("""src => { const o = new Function('prefs', src + 'return {count, advice}'); let bad = 0;
      for (const g of [1,50,75,80,85,99,100]) { prefs.target = g; const f = o({target: g});
        for (let p = 0; p <= 60; p++) for (let a = 0; a <= 60; a++) if (advice({p,t:p+a}) !== f.advice({p,t:p+a})) bad++; }
      prefs.target = 75;
      for (const s of Object.values(S.subjects)) if (JSON.stringify(count(s.marks)) !== JSON.stringify(f2(s))) bad++;
      function f2(s) { return o(prefs).count(s.marks) }
      return bad }""", orig)
    assert diff == 0, diff

    # 3. Use the app
    page.click('#side [data-page=academics]'); page.click('[data-act=subject] >> nth=0')
    page.click('.cal button:not([disabled]) >> nth=-1'); page.click('dialog [data-v=P]')
    page.fill('#wa', '3'); assert '%' in page.inner_text('#wr')
    page.click('[data-act=addIA]'); page.fill('[name=name]', 'IA 1'); page.fill('[name=got]', '42'); page.fill('[name=max]', '50'); page.click('dialog .b.f')

    def add(type, **f):
        page.evaluate("t => editItem(t)", type)
        for k, v in f.items():
            sel = f'dialog [name={k}]'
            if page.eval_on_selector(sel, 'e => e.tagName') == 'SELECT': page.select_option(sel, v)
            elif v is True: page.check(sel)
            else: page.fill(sel, v)
        page.click('dialog .b.f'); page.wait_for_selector('dialog', state='hidden')

    add('task', title='Complete CN Assignment', due=str(today), priority='High', repeat='weekly', subtasks='Read\nWrite')
    add('slot', subject='s0', day=str((today.weekday() + 1) % 7), start='09:00', end='10:00')
    add('exam', title='SEPM Internal', date=str(today + dt.timedelta(3)))
    add('bill', title='Phone plan', date=str(today + dt.timedelta(1)), repeat='monthly', amount='299')
    add('message', title='Lab record submission', important=True, unread=True)
    page.evaluate("editItem('note')"); page.fill('[name=title]', 'Unit 1 notes')
    page.set_input_files('dialog [name=file]', {'name': 'u1.txt', 'mimeType': 'text/plain', 'buffer': b'hello'}); page.click('dialog .b.f')
    page.wait_for_selector('dialog', state='hidden')
    assert page.evaluate("getFile(items('note')[0].id).then(b => b.text())") == 'hello'

    page.click('#side [data-page=automations]')
    page.select_option('[data-perm=exam]', 'ask'); page.select_option('[data-perm=bill]', 'auto')
    page.click('.tabs [data-tab=Approvals]'); page.click('[data-act=approve]')
    assert page.evaluate("items('task').length") == 3

    page.click('#side [data-page=tasks]'); page.click('.task:has-text("CN Assignment") [data-act=done]')
    assert page.evaluate("items('task').filter(t => t.title === 'Complete CN Assignment').length") == 2

    page.click('#side [data-page=assistant]'); page.fill('.askbar input', 'add task Revise ML tomorrow'); page.click('.askbar button')
    page.fill('.askbar input', 'attendance in CN'); page.click('.askbar button')
    assert page.inner_text('.chat p >> nth=-1').startswith('Computer Networks:')

    # Imports add once and never undo a tick or a deletion
    data = {'messages': [{'id': 'gm-1', 'title': 'Hi', 'at': 1798600000000, 'important': True, 'unread': True}],
            'assignments': [{'id': 'gc-1', 'title': 'A1', 'due': '2099-01-02T10:00:00Z', 'hasTime': True}]}
    assert page.evaluate("d => applyImport(d)", data) == 2
    page.evaluate("toggleTask('gc-1'); removeItem('gm-1')")
    assert page.evaluate("d => applyImport(d)", data) == 0
    assert page.evaluate("S.items['gc-1'].done && S.items['gm-1'].del")

    # 4. Backup then restore into an empty app
    with page.expect_download() as d: page.evaluate('ACT.export()')
    backup = open(d.value.path()).read()
    assert json.loads(backup)['files']

    for name in ['home','assistant','academics','tasks','calendar','knowledge','inbox','personal','automations','settings']:
        page.click(f'#side [data-page={name}]')
    for tab in ['Week', 'Day']:
        page.click('#side [data-page=calendar]'); page.click(f'[data-tab={tab}]')
    page.click('#side [data-page=home]'); page.screenshot(path='/tmp/claude-0/desk.png')
    assert page.is_visible('.dock'); page.click('[data-act=theme]'); page.screenshot(path='/tmp/claude-0/light.png'); page.click('[data-act=theme]')

    page.set_viewport_size({'width': 375, 'height': 800})
    for name in ['home','academics','tasks','calendar','knowledge','inbox','personal','automations','settings','assistant']:
        page.evaluate("p => { view = {page:p}; render() }", name)
        w = page.evaluate('document.documentElement.scrollWidth'); assert w <= 375, (name, w)
    page.evaluate("view = {page:'home'}; render()"); page.screenshot(path='/tmp/claude-0/phone.png')

    n = page.evaluate("Object.keys(S.items).length")
    page.evaluate("localStorage.clear()"); page.reload()
    page.set_input_files('#file', {'name': 'b.json', 'mimeType': 'application/json', 'buffer': backup.encode()})
    page.wait_for_function(f"Object.keys(S.items).length === {n}")
    assert not errors, errors
    print('ALL TESTS PASSED')
    b.close()
srv.shutdown()
