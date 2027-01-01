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

    # With a backend, questions go to the AI; "add task" stays on the device
    page.evaluate("() => { prefs.api = 'https://x.test'; user = {email: 'a@b'}; fb = {auth: {currentUser: {getIdToken: async () => 't'}}}; window.backend = async (p, b) => { window.asked = b; return {answer: 'AI says hi'} } }")
    page.evaluate("ask('what is due?')"); assert page.evaluate("chat.at(-1).text") == 'AI says hi'
    assert 'Computer Networks' in page.evaluate("asked.records")
    page.evaluate("ask('add task Read unit 5')"); assert page.evaluate("chat.at(-1).text").startswith('Added task')
    page.evaluate("() => { prefs.api = ''; user = null }")

    # Documents: read text and PowerPoint here, search inside them
    import io, zipfile
    z = io.BytesIO()
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as f:
        f.writestr('ppt/slides/slide1.xml', '<p:sld xmlns:p="p" xmlns:a="a"><a:t>Dijkstra shortest path</a:t></p:sld>')
    page.evaluate("view = {page:'knowledge'}; render()")
    page.click('[data-act=add][data-type=note]'); page.fill('dialog [name=title]', 'Routing')
    page.set_input_files('dialog [name=file]', {'name': 'r.pptx', 'mimeType': 'application/vnd.ms-powerpoint', 'buffer': z.getvalue()}); page.click('dialog .b.f')
    page.wait_for_function("Object.values(TEXT).some(t => t.includes('Dijkstra'))")
    page.fill('[data-input=knowledge]', 'dijkstra'); assert 'Routing' in page.inner_text('#notes')
    assert 'Dijkstra' in page.evaluate("excerpts('explain dijkstra')[0]")

    # Tasks from mail wait for approval
    page.evaluate("""() => { prefs.api = 'https://x.test'; user = {email: 'a@b'}; prefs.perms.mail = 'ask';
      window.backend = async p => p === '/tasks' ? {tasks: [{messageId: items('message')[0].id, title: 'Send the form', due: '2099-01-01'}]} : {answer: 'Short summary'} }""")
    n_tasks = page.evaluate("items('task').length")
    page.evaluate("suggestTasks(true)")
    assert page.evaluate("items('task').length") == n_tasks
    page.evaluate("view = {page:'automations', tab:'Approvals'}; render()"); page.click('.row:has-text("Send the form") [data-act=approve]')
    assert page.evaluate("items('task').length") == n_tasks + 1
    page.evaluate("view = {page:'knowledge'}; render()"); page.click('[data-act=summarise] >> nth=0')
    page.wait_for_function("document.querySelector('#summary')?.textContent.startsWith('Short summary')"); page.click('dialog [data-close]')
    page.evaluate("() => { prefs.api = ''; user = null }")

    # Screenshot: matched by code, reviewed, then applied on top of which later marks count
    import base64, io
    from PIL import Image
    pic = io.BytesIO(); Image.new('RGB', (2400, 900), 'white').save(pic, 'PNG')
    page.evaluate("""() => { S.subjects.s0.code = '22AIM51'; S.subjects.s0.marks = {'2020-01-01': {v: 'A', u: 1}}; delete S.subjects.s0.official;
      prefs.api = 'https://x.test'; user = {email: 'a@b'};
      window.backend = async (p, b) => { window.sent = b; return {subjects: [{code: '22-AIM51', name: 'CN', present: 30, total: 40, percent: 75, asOf: '2026-01-10'}]} };
      view = {page: 'academics'}; render() }""")
    with page.expect_file_chooser() as fc: page.click('[data-act=shot]')
    fc.value.set_files({'name': 'a.png', 'mimeType': 'image/png', 'buffer': pic.getvalue()})
    page.wait_for_selector('dialog [name=p0]'); assert page.input_value('dialog [name=s0]') == 's0'
    assert page.evaluate("sent.image.startsWith('data:image/jpeg')")
    page.click('dialog .b.f'); page.wait_for_selector('dialog', state='hidden')
    assert page.evaluate("stats(S.subjects.s0)") == {'p': 30, 'a': 10, 't': 40, 'pc': 75}
    page.evaluate("S.subjects.s0.marks['2026-02-02'] = {v: 'P', u: 2}"); assert page.evaluate("stats(S.subjects.s0).t") == 41
    page.screenshot(animations='disabled', path='/tmp/claude-0/subjects.png')
    page.evaluate("() => { prefs.api = ''; user = null }")

    # Command bar and orbit
    page.evaluate("view = {page:'home'}; render()"); page.keyboard.press('Control+k'); page.fill('#q', 'go to tasks'); page.keyboard.press('Enter')
    assert page.evaluate('view.page') == 'tasks'
    page.evaluate("view = {page:'home'}; render()"); page.hover('.legend button >> nth=0')
    assert page.evaluate("document.querySelector('.orbit').classList.contains('hover')")
    page.click('.legend button >> nth=0'); assert page.evaluate('view.page') == 'academics' and page.evaluate('!!view.id')

    # 4. Backup then restore into an empty app
    with page.expect_download() as d: page.evaluate('ACT.export()')
    backup = open(d.value.path()).read()
    assert json.loads(backup)['files']

    for name in ['home','assistant','academics','tasks','calendar','knowledge','inbox','personal','automations','settings']:
        page.click(f'#side [data-page={name}]')
    for tab in ['Week', 'Day']:
        page.click('#side [data-page=calendar]'); page.click(f'[data-tab={tab}]')
    page.click('#side [data-page=home]'); page.wait_for_timeout(1500); page.screenshot(animations='disabled', path='/tmp/claude-0/desk.png')
    assert page.is_visible('.dock'); page.click('[data-act=theme]'); page.screenshot(animations='disabled', path='/tmp/claude-0/light.png'); page.click('[data-act=theme]')

    page.set_viewport_size({'width': 375, 'height': 800}); assert not page.is_visible('#side')
    for name in ['home','academics','tasks','calendar','knowledge','inbox','personal','automations','settings','assistant']:
        page.evaluate("p => { view = {page:p}; render() }", name)
        w = page.evaluate('document.documentElement.scrollWidth'); assert w <= 375, (name, w)
    page.evaluate("view = {page:'home'}; render()"); page.screenshot(animations='disabled', path='/tmp/claude-0/phone.png')

    n = page.evaluate("Object.keys(S.items).length")
    page.evaluate("localStorage.clear()"); page.reload()
    page.set_input_files('#file', {'name': 'b.json', 'mimeType': 'application/json', 'buffer': backup.encode()})
    page.wait_for_function(f"Object.keys(S.items).length === {n}")
    assert not errors, errors
    print('ALL TESTS PASSED')
    b.close()
srv.shutdown()
