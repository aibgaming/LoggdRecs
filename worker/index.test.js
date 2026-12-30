// Run: node --test worker/*.test.js   Uses Node's own SQLite in place of D1, and made-up replies from Google and GitHub.
const { test, beforeEach } = require('node:test'), assert = require('node:assert'), { DatabaseSync } = require('node:sqlite');
require('../app/account.js');
const merge = LR_ACCOUNT.merge, ORIGIN = 'https://site.test';
let worker, env, replies, sent;

function d1() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql, args = []) => ({ bind: (...a) => prepare(sql, a),
    _run() { const st = db.prepare(sql); const p = /\?1/.test(sql) ? [Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]))] : args;
      if (/RETURNING|^\s*SELECT/i.test(sql)) return { results: st.all(...p), meta: {} }; return { results: [], meta: { changes: Number(st.run(...p).changes) } }; },
    async first() { return this._run().results[0] ?? null; }, async run() { return this._run(); } });
  return { prepare, raw: db, async batch(l) { db.exec('BEGIN'); try { const r = l.map((s) => s._run()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
beforeEach(async () => {
  worker ??= (await import('./index.mjs')).default; sent = [];
  env = { DB: d1(), GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gs', GITHUB_CLIENT_ID: 'hid', GITHUB_CLIENT_SECRET: 'hs' };
  const jwt = (c) => 'x.' + Buffer.from(JSON.stringify(c)).toString('base64url') + '.x';
  replies = { google: { access_token: 'a', id_token: jwt({ aud: 'gid', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 60, sub: '111', name: 'Zoë' }) }, jwt, user: { id: 7, login: 'octo' } };
  globalThis.fetch = async (u, init) => { sent.push([String(u), init]); return Response.json(u.includes('googleapis') ? replies.google : u.includes('api.github') ? replies.user : { access_token: 'b' }); };
});
const call = (path, { jar = '', ...o } = {}) => worker.fetch(new Request(ORIGIN + path, { redirect: 'manual', ...o, headers: { ...(jar ? { cookie: jar } : {}), ...(o.method ? { origin: ORIGIN } : {}), ...o.headers } }), env);
const cookies = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
async function signIn(p = 'github') {
  const s = await call(`/api/auth/${p}/start`), q = new URL(s.headers.get('location')).searchParams;
  const r = await call(`/api/auth/${p}/callback?code=c&state=${q.get('state')}`, { jar: cookies(s) });
  return { jar: cookies(r), to: r.headers.get('location'), r, q };
}
const put = (jar, body, headers) => call('/api/ratings', { jar, method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body), headers });
const row = (id, ten = 8, more) => ({ id, title: id, medium: 'movie', ten, status: 'completed', date: '2026-12-01', genres: [], ...more });
const all = async (jar) => { const out = []; let after = ''; do { const p = await (await call('/api/ratings?after=' + encodeURIComponent(after), { jar })).json(); out.push(...p.rows); after = p.next; } while (after); return out; };

test('signed out: no database is touched, and only sign-ins that are set up are offered', async () => {
  delete env.GOOGLE_CLIENT_SECRET;
  assert.deepEqual(await (await call('/api/me')).json(), { user: null, providers: ['github'] });
  assert.equal((await call('/api/me', { jar: '__Host-session=junk' })).status, 200);      // before any table exists
  assert.equal((await call('/api/ratings')).status, 401);
  assert.equal((await call('/api/auth/google/start')).headers.get('location'), '/login?signin=off');
  assert.deepEqual((await (await worker.fetch(new Request(ORIGIN + '/api/me'), {})).json()).providers, []);
});
test('Google and GitHub both sign in, and coming back finds the same account', async () => {
  const g = await signIn('google'); assert.equal(g.to, '/');
  assert.equal(g.q.get('scope'), 'openid profile'); assert.equal(g.q.get('code_challenge_method'), 'S256');
  assert.match(g.r.headers.getSetCookie().find((c) => c.startsWith('__Host-session')), /HttpOnly; Secure; SameSite=Lax/);
  assert.deepEqual((await (await call('/api/me', { jar: g.jar })).json()).user, { name: 'Zoë', provider: 'google' });
  await put(g.jar, { set: [row('a')] });
  assert.equal((await all((await signIn('google')).jar)).length, 1);
  assert.equal((await all((await signIn('github')).jar)).length, 0);
  assert(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM sessions').all()).includes(g.jar.split('=')[1]), 'the token itself is not stored');
});
test('a sign-in begun elsewhere, or cancelled, or meant for another app, is refused', async () => {
  const s = await call('/api/auth/github/start');
  assert.equal((await call('/api/auth/github/callback?code=c&state=wrong', { jar: cookies(s) })).headers.get('location'), '/login?signin=expired');
  assert.equal((await call('/api/auth/github/callback?code=c&state=undefined')).headers.get('location'), '/login?signin=expired');
  const st = new URL(s.headers.get('location')).searchParams.get('state');
  assert.equal((await call(`/api/auth/google/callback?code=c&state=${st}`, { jar: cookies(s) })).headers.get('location'), '/login?signin=expired');
  assert.equal((await call(`/api/auth/github/callback?error=access_denied&state=${st}`, { jar: cookies(s) })).headers.get('location'), '/login?signin=cancelled');
  replies.google.id_token = replies.jwt({ aud: 'other', iss: 'https://accounts.google.com', exp: 9e9, sub: '1' });
  assert.equal((await signIn('google')).to, '/login?signin=failed');
});
test('new accounts stop at the limit, old ones still get in', async () => {
  env.MAX_USERS = '1'; assert.equal((await signIn('github')).to, '/');
  assert.equal((await signIn('google')).to, '/login?signin=full'); assert.equal((await signIn('github')).to, '/');
});
test('ratings are saved, changed, removed and paged, and kept apart between people', async () => {
  const a = await signIn('github'), b = await signIn('google'), many = Array.from({ length: 650 }, (_, i) => row('movie:tëst "' + i, 1 + i % 10));
  const r = await (await put(a.jar, { set: many, settings: { cross: .5, hidden: ['x'] } })).json();
  assert.deepEqual(r, { rev: 1, saved: 650 });
  await put(b.jar, { set: [row(many[0].id, 2)] });
  await put(a.jar, { set: [{ ...many[1], ten: 9.5 }], del: [many[0].id] });
  const got = await all(a.jar); assert.equal(got.length, 649); assert.equal(got.find((x) => x.id === many[1].id).ten, 9.5); assert.deepEqual(got.find((x) => x.id === many[2].id), many[2]);
  assert.equal((await all(b.jar)).length, 1);
  const me = await (await call('/api/me', { jar: a.jar })).json(); assert.equal(me.rev, 2); assert.deepEqual(me.settings, { cross: .5, hidden: ['x'] });
});
test('writes from other sites, broken bodies, oversized rows and floods are refused', async () => {
  const { jar } = await signIn();
  assert.equal((await put(jar, { set: [row('a')] }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await put(jar, '{oops')).status, 400);
  assert.equal((await put(jar, 'x'.repeat(1_000_001))).status, 413);
  assert.equal((await (await put(jar, { set: [row('a', 8, { title: 'x'.repeat(5000) }), 5, { id: 3 }] })).json()).saved, 0);
  env.DB.raw.exec('UPDATE users SET day_rows = 20000');
  assert.equal((await put(jar, { set: [row('a')] })).status, 429); assert.equal((await all(jar)).length, 0);
  env.DB.raw.exec("UPDATE users SET day = '2020-01-01'"); assert.equal((await put(jar, { set: [row('a')] })).status, 200);
});
test('signing out ends that session, and deleting an account leaves nothing', async () => {
  const a = await signIn(), b = await signIn(); await put(a.jar, { set: [row('a')] });
  await call('/api/signout', { jar: b.jar, method: 'POST' }); assert.equal((await call('/api/ratings', { jar: b.jar })).status, 401); assert.equal((await call('/api/ratings', { jar: a.jar })).status, 200);
  await call('/api/me', { jar: a.jar, method: 'DELETE' });
  for (const t of ['users', 'sessions', 'ratings']) assert.equal(env.DB.raw.prepare(`SELECT count(*) n FROM ${t}`).get().n, 0);
});
test('a database at its daily limit answers 503, not a crash', async () => {
  const { jar } = await signIn(); env.DB.prepare = () => { throw new Error('D1_ERROR: daily limit'); };
  assert.equal((await call('/api/me', { jar })).status, 503);
});
test('ratings made before signing in join the account without undoing it', () => {
  const acc = { a: row('a', 8), b: row('b', null, { status: 'planned' }), c: row('c', 6, { genres: ['drama'], date: '2026-12-05' }), d: { id: 'd', removed: true } };
  const out = merge(acc, { a: row('a', 3, { date: '2020-01-01' }), b: row('b', 7), c: row('c', 9, { date: '2026-12-05' }), d: row('d', 5), e: row('e', 4) });
  assert.deepEqual(Object.keys(out).sort(), ['b', 'c', 'd', 'e']); assert.deepEqual([out.c.ten, out.c.genres], [9, ['drama']]);
  assert.deepEqual(merge(acc, { a: { id: 'a', removed: true }, c: row('c', null) }), {}); assert(!out.d.removed);
});
