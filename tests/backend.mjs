// Run: node tests/backend.mjs   (fake Google and Composio; nothing real is contacted)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const { default: worker } = await import('data:text/javascript,' + encodeURIComponent(readFileSync(new URL('../backend/worker.js', import.meta.url))));
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'k1' };
const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
async function token(extra = {}) {
  const head = b64({ alg: 'RS256', kid: 'k1' });
  const body = b64({ aud: 'proj', iss: 'https://securetoken.google.com/proj', sub: 'u1', email: 'me@gmail.com', email_verified: true, exp: Date.now() / 1000 + 600, ...extra });
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${Buffer.from(sig).toString('base64url')}`;
}
const reply = d => new Response(JSON.stringify(d));
globalThis.fetch = async url => {
  url = String(url);
  if (url.includes('googleapis')) return reply({ keys: [jwk] });
  if (url.includes('/connected_accounts/link')) return reply({ redirect_url: 'https://connect.example' });
  if (url.includes('/connected_accounts?')) return reply({ items: [{ id: 'a', toolkit: { slug: 'gmail' } }, { id: 'b', toolkit: { slug: 'google_classroom' } }] });
  if (url.includes('/auth_configs')) return reply({ items: [{ id: 'ac_1' }] });
  if (url.includes('GMAIL')) return reply({ successful: true, data: { messages: [{ messageId: '1', subject: 'Exam &amp; lab', sender: 'HOD <hod@sjec.ac.in>', messageTimestamp: '2026-12-29T06:00:00Z', labelIds: ['UNREAD'], preview: { body: 'x' } }] } });
  if (url.includes('COURSES_LIST')) return reply({ successful: true, data: { courses: [{ id: 'c', name: 'CN' }] } });
  return reply({ successful: true, data: { courseWork: [{ id: 'w', title: 'A1', dueDate: { year: 2099, month: 1, day: 2 }, dueTime: { hours: 18, minutes: 29 }, updateTime: '2026-12-01T00:00:00Z' }] } });
};
const env = { COMPOSIO_API_KEY: 'x', FIREBASE_PROJECT_ID: 'proj', ALLOWED_EMAIL: 'me@gmail.com', ALLOWED_ORIGIN: 'https://me.github.io' };
const call = async (path, t, opts = {}) => worker.fetch(new Request('https://w.dev' + path, { headers: { Authorization: 'Bearer ' + t }, ...opts }), env);

for (const bad of ['', 'a.b.c', await token({ email: 'other@gmail.com' }), await token({ exp: 1 }), await token({ aud: 'x' }), (await token()).slice(0, -8) + 'AAAAAAAA'])
  assert.equal((await call('/import', bad)).status, 401);
const data = await (await call('/import', await token())).json();
assert.equal(data.messages[0].title, 'Exam & lab');
assert.equal(data.assignments[0].due, '2099-01-02T18:29:00.000Z');
assert.deepEqual(data.errors, []);
assert.equal((await (await call('/connect', await token(), { method: 'POST', body: '{"app":"gmail"}' })).json()).url, 'https://connect.example');
assert.equal((await call('/connect', await token(), { method: 'POST', body: '{"app":"slack"}' })).status, 400);
const post = async (body, extra = {}) => worker.fetch(new Request('https://w.dev/ask', { method: 'POST', headers: { Authorization: 'Bearer ' + await token() }, body: JSON.stringify(body) }), { ...env, ...extra });
let sent;
const AI = { run: async (m, input) => { sent = input; return { response: ' 75% ' }; } };
assert.equal((await (await post({ question: 'cn?', records: 'CN: 75%', history: [{ me: true, text: 'hi' }] }, { AI })).json()).answer, '75%');
assert.ok(sent.messages[0].content.includes('CN: 75%') && sent.messages.length === 3 && !sent.tools);
assert.equal((await post({ question: 'x' })).status, 500);
assert.equal((await post({ question: ' ' }, { AI })).status, 400);
const req = async (path, body, extra = {}, auth = true) => worker.fetch(new Request('https://w.dev' + path, { method: body ? 'POST' : 'GET', headers: auth ? { Authorization: 'Bearer ' + await token() } : {}, body: body instanceof Uint8Array ? body : body && JSON.stringify(body) }), { ...env, ...extra });

// tasks from mail: bad entries from the model are dropped
const fake = { run: async () => ({ response: 'Sure: [{"n":1,"title":"Submit form","due":"2099-01-01"},{"n":9,"title":"x"},{"n":1,"title":""}]' }), toMarkdown: async () => ({ format: 'markdown', data: 'hello' }) };
assert.deepEqual((await (await req('/tasks', { today: '2026-12-31', messages: [{ id: 'gm-1', text: 't' }] }, { AI: fake })).json()).tasks, [{ messageId: 'gm-1', title: 'Submit form', due: '2099-01-01' }]);
assert.equal((await (await req('/read?name=a.pdf', new Uint8Array([1]), { AI: fake })).json()).text, 'hello');
assert.equal((await req('/read?name=a.exe', new Uint8Array([1]), { AI: fake })).status, 400);

// push: real signature check, unknown hosts refused, alerts only for new things
const kv = {}; const STORE = { get: async k => kv[k] && JSON.parse(kv[k]), put: async (k, v) => { kv[k] = v; } };
const pushes = [], base = globalThis.fetch;
globalThis.fetch = async (url, opt) => String(url).startsWith('https://fcm.googleapis.com') ? (pushes.push(opt), new Response(null, { status: 201 })) : base(url, opt);
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
assert.equal((await req('/push/subscribe', { subscription: { endpoint: 'https://evil.example/x' } }, { STORE })).status, 400);
const { key } = await (await req('/push/key', null, { STORE })).json();
assert.equal((await req('/push/subscribe', { subscription: { endpoint } }, { STORE })).status, 200);
const [, jwt, k] = pushes[0].headers.Authorization.match(/t=(\S+), k=(\S+)/);
assert.equal(k, key);
const [h, b, sig] = jwt.split('.');
const pub = await crypto.subtle.importKey('raw', Buffer.from(key, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(sig, 'base64url'), new TextEncoder().encode(`${h}.${b}`)));
const run = async () => { let p; await worker.scheduled({}, { ...env, STORE }, { waitUntil: x => { p = x; } }); await p; };
await run(); assert.equal(pushes.length, 1); // first run only remembers
await run(); assert.equal(pushes.length, 1); // nothing new
const state = JSON.parse(kv.state); state.seen = []; kv.state = JSON.stringify(state);
await run(); assert.equal(pushes.length, 2);
const latest = await (await req('/push/latest', { endpoint }, { STORE }, false)).json();
assert.match(latest.body, /new assignment/);
assert.equal((await req('/push/latest', { endpoint: endpoint + 'x' }, { STORE }, false)).status, 401);
const seer = { run: async (m, input) => { assert.equal(input.messages[0].content[1].type, 'image_url'); return { response: '[{"code":"22AIM51","name":"CN","present":34,"total":40,"percent":85,"asOf":"2026-12-19"},{"code":"X","present":9,"total":5},{"name":"y","present":null,"total":3}]' }; } };
const seen = await (await req('/attendance', { image: 'data:image/jpeg;base64,AA' }, { AI: seer })).json();
assert.equal(seen.subjects.length, 1); assert.equal(seen.subjects[0].present, 34);
assert.equal((await req('/attendance', { image: 'https://x' }, { AI: seer })).status, 400);
console.log('BACKEND TESTS PASSED');
