// Sign-in and saved ratings. Only /api/* reaches this code; every other address is a static file, which Cloudflare serves free.
// Free plan: 10 ms of CPU per request, 100,000 requests and 100,000 rows written a day. So the database reads and writes the
// JSON itself, scoring stays in the browser, and each person has a daily write limit.

const SESSION_DAYS = 180, MAX_BODY = 1_000_000, MAX_ROW = 4096, MAX_SETTINGS = 200_000, PAGE = 300, ROWS_PER_DAY = 20_000;
const SESSION = '__Host-session', SIGNIN = '__Host-signin';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, provider TEXT NOT NULL, provider_id TEXT NOT NULL, name TEXT NOT NULL,
    settings TEXT, rev INTEGER NOT NULL DEFAULT 0, day TEXT, day_rows INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL, UNIQUE (provider, provider_id))`,
  `CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS ratings (user_id INTEGER NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (user_id, id)) WITHOUT ROWID`,
];

// No email address is asked for or kept: only the service's own number for the person, and a name to show.
const PROVIDERS = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    params: { scope: 'openid profile', prompt: 'select_account' },
    async person(t, clientId) {
      // The token comes straight from Google over HTTPS, so its signature needs no check; who it is for does.
      const c = JSON.parse(new TextDecoder().decode(unbase64(t.id_token.split('.')[1])));
      if (c.aud !== clientId || !/^(https:\/\/)?accounts\.google\.com$/.test(c.iss) || c.exp * 1000 < Date.now()) throw new Error('bad id token');
      return { id: c.sub, name: c.name || c.given_name };
    },
  },
  github: {
    authorize: 'https://github.com/login/oauth/authorize', token: 'https://github.com/login/oauth/access_token', params: { prompt: 'select_account' },
    async person(t) {
      const r = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${t.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'LoggdRecs' } });
      if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
      const u = await r.json(); return { id: u.id, name: u.login };
    },
  },
};

const base64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unbase64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (s) => base64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const cookie = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(name + '='))?.slice(name.length + 1) || '';
const setCookie = (name, value, seconds) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
const reply = (body, status = 200, cookies = []) => new Response(typeof body === 'string' ? body : JSON.stringify(body),
  { status, headers: [['content-type', 'application/json'], ['cache-control', 'no-store'], ...cookies.map((c) => ['set-cookie', c])] });
const go = (to, cookies = []) => new Response(null, { status: 302, headers: [['location', to], ['cache-control', 'no-store'], ...cookies.map((c) => ['set-cookie', c])] });

const keys = (env, p) => ({ id: env[`${p.toUpperCase()}_CLIENT_ID`]?.trim(), secret: env[`${p.toUpperCase()}_CLIENT_SECRET`]?.trim() });
const available = (env) => Object.keys(PROVIDERS).filter((p) => env.DB && keys(env, p).id && keys(env, p).secret);

async function currentUser(req, env) {
  const token = cookie(req, SESSION);
  if (!token || !env.DB) return null;
  try {
    return await env.DB.prepare('SELECT u.id, u.name, u.provider, u.rev, u.settings FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires > ?').bind(await sha256(token), Date.now()).first();
  } catch (e) { if (/no such table/.test(e.message)) return null; throw e; }   // nobody has signed in yet
}

async function startSignIn(url, env, p) {
  const state = random(), verifier = random();
  const q = new URLSearchParams({ client_id: keys(env, p).id, redirect_uri: `${url.origin}/api/auth/${p}/callback`, response_type: 'code', state, code_challenge: await sha256(verifier), code_challenge_method: 'S256', ...PROVIDERS[p].params });
  return go(`${PROVIDERS[p].authorize}?${q}`, [setCookie(SIGNIN, `${p}.${state}.${verifier}`, 600)]);
}

async function finishSignIn(req, url, env, p) {
  const back = (why, ...cookies) => go(why ? `/login?signin=${why}` : '/', [setCookie(SIGNIN, '', 0), ...cookies]);
  const [forProvider, state, verifier] = cookie(req, SIGNIN).split('.'), q = url.searchParams;
  if (!state || forProvider !== p || q.get('state') !== state) return back('expired');
  if (!q.get('code')) return back(q.get('error') === 'access_denied' ? 'cancelled' : 'failed');
  try {
    const { id, secret } = keys(env, p);
    const r = await fetch(PROVIDERS[p].token, { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: id, client_secret: secret, code: q.get('code'), redirect_uri: `${url.origin}${url.pathname}`, code_verifier: verifier }).toString() });
    const t = await r.json();
    if (!t.access_token) throw new Error(`${p} refused the code: ${t.error}`);
    const who = await PROVIDERS[p].person(t, id);
    if (!who.id) throw new Error(`${p} sent no account number`);

    await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
    const name = String(who.name || 'you').slice(0, 80), pid = String(who.id);
    let user = await env.DB.prepare('UPDATE users SET name = ? WHERE provider = ? AND provider_id = ? RETURNING id').bind(name, p, pid).first();
    user ||= await env.DB.prepare('INSERT INTO users (provider, provider_id, name, created) SELECT ?, ?, ?, ? WHERE (SELECT count(*) FROM users) < ? RETURNING id')
      .bind(p, pid, name, new Date().toISOString(), Number(env.MAX_USERS) || 20).first();
    if (!user) return back('full');
    const token = random();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE expires < ? OR hash = ?').bind(Date.now(), await sha256(cookie(req, SESSION))),
      env.DB.prepare('INSERT INTO sessions (hash, user_id, expires) VALUES (?, ?, ?)').bind(await sha256(token), user.id, Date.now() + SESSION_DAYS * 864e5)]);
    return back('', setCookie(SESSION, token, SESSION_DAYS * 86400));
  } catch (e) { console.error('sign-in failed:', e.message); return back('failed'); }
}

async function readRatings(url, env, user) {
  const r = await env.DB.prepare(`SELECT json_group_array(json(data)) AS list, max(id) AS last, count(*) AS n
    FROM (SELECT id, data FROM ratings WHERE user_id = ? AND id > ? ORDER BY id LIMIT ${PAGE})`).bind(user.id, url.searchParams.get('after') || '').first();
  return reply(`{"rows":${r.list},"next":${r.n === PAGE ? JSON.stringify(r.last) : 'null'}}`);
}

// Body: { set: [rating rows], del: [ids], settings: {} }, each part optional. Passed to the database unparsed, to save CPU.
async function writeRatings(req, env, user) {
  if (Number(req.headers.get('content-length')) > MAX_BODY) return reply({ error: 'Too much at once.' }, 413);
  const body = await req.text();
  if (body.length > MAX_BODY) return reply({ error: 'Too much at once.' }, 413);
  const day = new Date().toISOString().slice(0, 10), allowed = `(SELECT day_rows FROM users WHERE id = ?1) <= ${ROWS_PER_DAY}`;
  try {
    const [u, set] = await env.DB.batch([
      env.DB.prepare(`UPDATE users SET rev = rev + 1, day = ?3, day_rows = CASE WHEN day = ?3 THEN day_rows ELSE 0 END + 1
          + coalesce(json_array_length(?2, '$.set'), 0) + coalesce(json_array_length(?2, '$.del'), 0),
          settings = CASE WHEN json_type(?2, '$.settings') = 'object' AND length(json_extract(?2, '$.settings')) <= ${MAX_SETTINGS} THEN json_extract(?2, '$.settings') ELSE settings END
        WHERE id = ?1 RETURNING rev, day_rows`).bind(user.id, body, day),
      env.DB.prepare(`INSERT INTO ratings (user_id, id, data) SELECT ?1, json_extract(value, '$.id'), value FROM json_each(?2, '$.set')
        WHERE type = 'object' AND length(CAST(value AS BLOB)) <= ${MAX_ROW} AND json_type(value, '$.id') = 'text' AND ${allowed}
        ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data`).bind(user.id, body),
      env.DB.prepare(`DELETE FROM ratings WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2, '$.del')) AND ${allowed}`).bind(user.id, body)]);
    if (u.results[0].day_rows > ROWS_PER_DAY) return reply({ error: 'You have reached the daily limit for saving. It resets at midnight UTC.' }, 429);
    return reply({ rev: u.results[0].rev, saved: set.meta.changes });
  } catch (e) { if (/malformed JSON/i.test(e.message)) return reply({ error: 'Not readable.' }, 400); throw e; }
}

async function route(req, env) {
  const url = new URL(req.url), path = url.pathname, m = /^\/api\/auth\/(google|github)\/(start|callback)$/.exec(path);
  if (m && req.method === 'GET') {
    if (!available(env).includes(m[1])) return go('/login?signin=off');
    return m[2] === 'start' ? startSignIn(url, env, m[1]) : finishSignIn(req, url, env, m[1]);
  }
  if (!['/api/me', '/api/ratings', '/api/signout'].includes(path)) return reply({ error: 'Not found.' }, 404);
  if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) return reply({ error: 'Wrong origin.' }, 403);   // other sites may not write

  if (path === '/api/signout' && req.method === 'POST') {
    const token = cookie(req, SESSION);
    if (token && env.DB) await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(await sha256(token)).run();
    return reply({ ok: true }, 200, [setCookie(SESSION, '', 0)]);
  }
  const user = await currentUser(req, env);
  if (path === '/api/me' && req.method === 'GET')
    return reply(user ? { user: { name: user.name, provider: user.provider }, rev: user.rev, settings: JSON.parse(user.settings || 'null') } : { user: null, providers: available(env) });
  if (!user) return reply({ error: 'You are signed out.' }, 401);
  if (path === '/api/me' && req.method === 'DELETE') {
    await env.DB.batch(['DELETE FROM ratings WHERE user_id = ?', 'DELETE FROM sessions WHERE user_id = ?', 'DELETE FROM users WHERE id = ?'].map((s) => env.DB.prepare(s).bind(user.id)));
    return reply({ ok: true }, 200, [setCookie(SESSION, '', 0)]);
  }
  if (path === '/api/ratings' && req.method === 'GET') return readRatings(url, env, user);
  if (path === '/api/ratings' && req.method === 'PUT') return writeRatings(req, env, user);
  return reply({ error: 'Not allowed.' }, 405);
}

export default {
  async fetch(req, env) {
    try { return await route(req, env); }
    catch (e) { console.error(e.message); return reply({ error: 'The database did not answer. Try again later.' }, 503); }   // includes the free plan's daily limits
  },
};
