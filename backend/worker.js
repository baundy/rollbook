// AURA backend: a Cloudflare Worker. It holds the Composio key so the app never sees it.
// READ-ONLY: it only ever calls the three read tools listed in READ_TOOLS.
// Settings to add in Cloudflare (Settings > Variables and Secrets):
//   COMPOSIO_API_KEY (Secret), FIREBASE_PROJECT_ID, ALLOWED_EMAIL, ALLOWED_ORIGIN
const API = 'https://backend.composio.dev/api/v3.1';
const APPS = ['gmail', 'google_classroom'];
const READ_TOOLS = ['GMAIL_FETCH_EMAILS', 'GOOGLE_CLASSROOM_COURSES_LIST', 'GOOGLE_CLASSROOM_COURSE_WORK_LIST'];

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }

// ---------- Who is calling? Only your own Google sign-in is accepted ----------
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json64 = s => JSON.parse(new TextDecoder().decode(bytes(s)));

async function signedInUser(request, env) {
  try {
    const [head, body, sig] = (request.headers.get('Authorization') || '').replace('Bearer ', '').split('.');
    const h = json64(head), p = json64(body), now = Date.now() / 1000;
    const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com', { cf: { cacheTtl: 3600 } });
    const jwk = (await res.json()).keys.find(k => k.kid === h.kid);
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = h.alg === 'RS256'
      && await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(sig), new TextEncoder().encode(`${head}.${body}`))
      && p.aud === env.FIREBASE_PROJECT_ID && p.iss === `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`
      && p.exp > now && p.sub && p.email_verified && p.email.toLowerCase() === env.ALLOWED_EMAIL.trim().toLowerCase();
    if (ok) return `aura-${p.sub}`;
  } catch { /* fall through to the refusal */ }
  throw new Fail(401, 'Not allowed. Sign in to AURA with the account set in ALLOWED_EMAIL.');
}

// ---------- Composio ----------
async function composio(env, path, body) {
  const res = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-api-key': env.COMPOSIO_API_KEY, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Fail(502, `Composio said ${res.status}: ${data.error?.message || data.message || 'no details'}`);
  return data;
}
const accounts = async (env, user) =>
  (await composio(env, `/connected_accounts?user_ids=${encodeURIComponent(user)}&statuses=ACTIVE&order_by=created_at&order_direction=desc&limit=20`)).items || [];

async function connectLink(env, user, app) {
  if (!APPS.includes(app)) throw new Fail(400, 'Unknown app');
  const found = (await composio(env, `/auth_configs?toolkit_slug=${app}&is_composio_managed=true`)).items || [];
  const id = found[0]?.id || (await composio(env, '/auth_configs', { toolkit: { slug: app }, auth_config: { type: 'use_composio_managed_auth' } })).auth_config.id;
  const link = await composio(env, '/connected_accounts/link', { auth_config_id: id, user_id: user, callback_url: env.ALLOWED_ORIGIN });
  return { url: link.redirect_url };
}

async function run(env, user, account, tool, args) {
  if (!READ_TOOLS.includes(tool)) throw new Fail(403, 'That action is not allowed');
  const r = await composio(env, `/tools/execute/${tool}`, { user_id: user, connected_account_id: account, arguments: args });
  if (!r.successful) throw new Fail(502, `${tool} failed: ${r.error}`);
  return r.data || {};
}

// ---------- Reading your apps ----------
const plain = s => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

async function messages(env, user, account) {
  const data = await run(env, user, account, 'GMAIL_FETCH_EMAILS',
    { query: 'newer_than:14d -category:promotions -category:social', max_results: 25, verbose: false, include_payload: false });
  return (data.messages || []).map(m => ({
    id: `gm-${m.messageId}`, title: plain(m.subject) || '(no subject)', from: plain(m.sender).replace(/<.*>/, '').replace(/"/g, '').trim(),
    text: plain(m.preview?.body).slice(0, 300), at: Date.parse(m.messageTimestamp),
    important: (m.labelIds || []).includes('IMPORTANT') || /@sjec\.ac\.in/i.test(m.sender), unread: (m.labelIds || []).includes('UNREAD')
  }));
}

// Assignments that are not past their deadline. (This cannot tell whether you have already submitted.)
async function assignments(env, user, account) {
  const courses = (await run(env, user, account, 'GOOGLE_CLASSROOM_COURSES_LIST', { courseStates: ['ACTIVE'], pageSize: 30 })).courses || [];
  const lists = await Promise.all(courses.slice(0, 30).map(async c => { // free Workers allow 50 outside calls per request
    const work = (await run(env, user, account, 'GOOGLE_CLASSROOM_COURSE_WORK_LIST', { courseId: c.id, pageSize: 20 })).courseWork || [];
    return work.filter(w => w.dueDate).map(w => ({
      id: `gc-${w.id}`, title: `${w.title} (${c.name})`, at: Date.parse(w.updateTime || w.creationTime),
      due: new Date(Date.UTC(w.dueDate.year, w.dueDate.month - 1, w.dueDate.day, w.dueTime?.hours ?? (w.dueTime ? 0 : 12), w.dueTime?.minutes || 0)).toISOString(),
      hasTime: !!w.dueTime
    }));
  }));
  return lists.flat().filter(w => Date.parse(w.due) > Date.now() - 86400000);
}

async function importAll(env, user) {
  const list = await accounts(env, user), find = app => list.find(a => a.toolkit?.slug === app)?.id;
  const out = { connected: {}, messages: [], assignments: [], errors: [] };
  for (const [app, key, read] of [['gmail', 'messages', messages], ['google_classroom', 'assignments', assignments]]) {
    const account = find(app);
    out.connected[app] = !!account;
    if (account) try { out[key] = await read(env, user, account); } catch (e) { out.errors.push(e.message); }
  }
  return out;
}

export default {
  async fetch(request, env) {
    const headers = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN, 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Cache-Control': 'no-store', Vary: 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      const user = await signedInUser(request, env), path = new URL(request.url).pathname;
      let result;
      if (request.method === 'GET' && path === '/import') result = await importAll(env, user);
      else if (request.method === 'POST' && path === '/connect') result = await connectLink(env, user, (await request.json()).app);
      else throw new Fail(404, 'Not found');
      return Response.json(result, { headers });
    } catch (e) {
      return Response.json({ error: e.message }, { status: e.status || 500, headers });
    }
  }
};
