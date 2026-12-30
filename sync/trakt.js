// Trakt: ratings, watched titles, watchlist and dropped shows. Sign-in uses a code typed on trakt's own site.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { makeClient, SyncError } from './http.js';
import { altTitles, dayOf, ids } from './format.js';

const API = 'https://api.trakt.tv', AUTH = 'https://auth.trakt.tv/oauth';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- sign-in ----------
async function saveToken(file, token) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(`${file}.tmp`, JSON.stringify(token), { mode: 0o600 });
  await rename(`${file}.tmp`, file); // refresh tokens work once, so never leave a half-written file
}

export async function getTraktToken({ clientId, file, redirectUri = 'http://localhost', say = console.log, wait = sleep, now = Date.now, ...opts }) {
  if (!clientId) throw new SyncError('Trakt: TRAKT_CLIENT_ID is not set. See the README for how to get one.');
  const request = makeClient({ name: 'Trakt sign-in', gapMs: 0, wait, retries: 0, ...opts });
  const post = (path, body, okStatuses) => request(AUTH + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: clientId, ...body }), okStatuses,
  });
  let token = null;
  try { token = JSON.parse(await readFile(file, 'utf8')); } catch { /* first run */ }
  if (token?.client_id !== clientId) token = null;
  if (token && (token.created_at + token.expires_in) * 1000 > now() + 3_600_000) return token.access_token;
  if (token) {
    const r = await post('/token', { refresh_token: token.refresh_token, redirect_uri: redirectUri, grant_type: 'refresh_token' }, [400, 401]);
    if (r.status === 200) { await saveToken(file, { ...r.json, client_id: clientId }); return r.json.access_token; }
    say('Trakt: the saved sign-in has expired, so please sign in again.');
  }
  const { json: code } = await post('/device/code', {});
  say(`\nTrakt sign-in: open ${code.verification_url} and enter this code: ${code.user_code}\nWaiting for you to approve it...`);
  const end = now() + code.expires_in * 1000;
  let interval = code.interval;
  while (now() < end) {
    await wait(interval * 1000);
    const r = await post('/device/token', { code: code.device_code }, [400, 404, 409, 410, 418, 429]);
    if (r.status === 200) { await saveToken(file, { ...r.json, client_id: clientId }); say('Trakt: signed in.'); return r.json.access_token; }
    if (r.status === 429) interval += 1;
    else if (r.status === 418) throw new SyncError('Trakt: the sign-in was declined.');
    else if (r.status === 410) break;
    else if (r.status !== 400) throw new SyncError(`Trakt: the sign-in code was not accepted (status ${r.status}). Run the sync again.`);
  }
  throw new SyncError('Trakt: the sign-in code expired. Run the sync again.');
}

// ---------- download ----------
const keyOf = (x) => [x.type, x.movie?.ids?.trakt, x.show?.ids?.trakt, x.season?.number].join(':');

export async function fetchTrakt(clientId, token, opts = {}) {
  const request = makeClient({ name: 'Trakt', gapMs: 250, ...opts }); // limit: 500 reads per 5 minutes
  const headers = { 'Content-Type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': clientId, Authorization: `Bearer ${token}` };
  async function all(path, extended, limit) {
    const rows = [], seen = new Set();
    for (let page = 1; ; page++) {
      const r = await request(`${API}${path}?extended=${extended}&page=${page}&limit=${limit}`, { headers });
      if (!Array.isArray(r.json)) throw new SyncError(`Trakt: ${path} did not return a list.`);
      // Some endpoints repeat data past the last page, and some ignore paging, so also stop when nothing is new.
      const fresh = r.json.filter((x) => !seen.has(keyOf(x)) && seen.add(keyOf(x)));
      rows.push(...fresh);
      const pages = Number(r.headers.get('x-pagination-page-count'));
      if (!fresh.length || (pages > 0 && page >= pages)) return rows;
    }
  }
  return {
    ratedMovies: await all('/sync/ratings/movies', 'full', 250),
    ratedShows: await all('/sync/ratings/shows', 'full', 250),
    ratedSeasons: await all('/sync/ratings/seasons', 'full', 250),
    watchedMovies: await all('/sync/watched/movies', 'full', 250),
    watchedShows: await all('/sync/watched/shows', 'full,progress', 100),
    watchlistMovies: await all('/sync/watchlist/movies', 'full', 250),
    watchlistShows: await all('/sync/watchlist/shows', 'full', 250),
    droppedShows: await all('/users/hidden/dropped', 'full', 250),
  };
}

// ---------- convert ----------
function watchedAll(w) {
  if (!w.seasons || !(w.show.aired_episodes > 0)) return false;
  const eps = w.seasons.filter((s) => s.number > 0).flatMap((s) => s.episodes || []).filter((e) => e.plays > 0 || e.completed === true);
  return eps.length >= w.show.aired_episodes;
}

export function convertTrakt(data, skipped = []) {
  const groups = new Map();
  const add = (kind, part, rows = []) => rows.forEach((row) => {
    const media = row[kind], id = media?.ids?.trakt;
    if (!media?.title || !id) { skipped.push(`Trakt ${kind} in ${part}: no title or id`); return; }
    const g = groups.get(`${kind}:${id}`) || { kind, media: {}, seasons: [] };
    for (const [k, v] of Object.entries(media)) if (v != null) g.media[k] = v;
    if (part === 'season') g.seasons.push(row); else g[part] = row;
    groups.set(`${kind}:${id}`, g);
  });
  add('movie', 'rated', data.ratedMovies); add('movie', 'watched', data.watchedMovies); add('movie', 'listed', data.watchlistMovies);
  add('show', 'rated', data.ratedShows); add('show', 'watched', data.watchedShows); add('show', 'listed', data.watchlistShows);
  add('show', 'season', data.ratedSeasons); add('show', 'dropped', data.droppedShows);

  const out = [];
  for (const g of groups.values()) {
    const m = g.media, genres = m.genres || [];
    const seasons = g.seasons.filter((s) => s.rating > 0);
    const rating = g.rated?.rating || (seasons.length ? Math.round(seasons.reduce((n, s) => n + s.rating, 0) / seasons.length * 10) / 10 : null);
    const done = g.kind === 'movie' ? g.watched : g.watched && watchedAll({ ...g.watched, show: m });
    let status;
    if (done) status = 'completed';
    else if (g.dropped) status = 'dropped';
    else if (g.watched) status = 'in_progress';
    else if (g.rated) status = 'completed'; // guess: rated without a watch record means seen
    else if (seasons.length) status = 'in_progress'; // guess: only some seasons rated
    else status = 'planned';
    const ratedAt = g.rated?.rated_at || seasons.map((s) => s.rated_at).sort().at(-1);
    const date = status === 'planned' ? null : (status === 'completed' && dayOf(g.watched?.last_watched_at)) || dayOf(ratedAt);
    out.push({
      title: m.title, medium: genres.includes('anime') ? 'anime' : g.kind, year: m.year ?? null,
      rating, ...(rating ? { rating_min: 1, rating_max: 10 } : {}), status, date, source: 'trakt',
      external_ids: ids({ trakt: m.ids.trakt, imdb: m.ids.imdb, tmdb: m.ids.tmdb, tvdb: m.ids.tvdb }),
      alt_titles: altTitles(m.title, [m.original_title]), genres: genres.map((x) => x.replace(/-/g, ' ')),
      _kind: g.kind, _updated: Date.parse(ratedAt || g.watched?.last_watched_at) || 0,
    });
  }
  return out;
}
