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
console.log('BACKEND TESTS PASSED');
