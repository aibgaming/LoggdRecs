import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { convertAniList, fetchAniList } from './anilist.js';
import { convertMal, fetchMal } from './mal.js';
import { convertTrakt, fetchTrakt, getTraktToken } from './trakt.js';
import { mergeRecords } from './merge.js';
import { toFile } from './format.js';

const sample = (n) => JSON.parse(readFileSync(new URL(`./samples/${n}.json`, import.meta.url)));
const A = () => convertAniList(sample('anilist')), M = () => convertMal(sample('mal')), T = () => convertTrakt(sample('trakt'));
const find = (rows, title, medium) => rows.find((r) => [r.title, ...r.alt_titles].includes(title) && (!medium || r.medium === medium));
const reply = (body, { status = 200, headers = {} } = {}) => new Response(JSON.stringify(body), { status, headers });
const quick = { wait: async () => {}, gapMs: 0 };
// Plays back replies in order and records what was sent.
const server = (...replies) => { const calls = []; const f = async (url, o) => { calls.push({ url, ...o }); const r = replies.shift(); if (!r) throw Error(`unexpected call ${url}`); return typeof r === 'function' ? r(url, o) : r; }; f.calls = calls; return f; };

test('AniList: scale, unrated, partial date, repeats, manga', () => {
  const a = A(), fma = find(a, 'Fullmetal Alchemist: Brotherhood');
  assert.equal(a.length, 7, 'an entry repeated in a custom list counts once');
  assert.deepEqual([fma.rating, fma.rating_max, fma.date, fma.external_ids], [95, 100, '2021-05-02', { anilist: '5114', mal: '5114' }]);
  assert.equal(find(a, 'Attack on Titan').rating, null);
  assert.equal(find(a, 'Cowboy Bebop').date, null);
  assert.equal(find(a, 'Steins;Gate').status, 'completed');
  assert.equal(find(a, 'Berserk').medium, 'book');
});
test('MyAnimeList: statuses, unrated, partial date and year', () => {
  const m = M();
  assert.deepEqual([find(m, 'Death Note').status, find(m, 'Death Note').rating], ['dropped', null]);
  assert.deepEqual([find(m, 'Neon Genesis Evangelion').status, find(m, 'Neon Genesis Evangelion').year], ['paused', 1995]);
  assert.deepEqual([find(m, 'Monster').medium, find(m, 'Monster').date], ['book', null]);
});
test('Trakt: status of films and shows, specials ignored, season average', () => {
  const t = T(), s = (n) => find(t, n);
  assert.deepEqual([s('Arrival').status, s('Arrival').date, s('Arrival').rating], ['completed', '2024-03-01', 9]);
  assert.equal(s('Parasite').status, 'planned');
  assert.equal(s('Sample Show Finished').status, 'completed');
  assert.equal(s('Sample Show Half Seen').status, 'in_progress');
  assert.equal(s('Sample Show Dropped').status, 'dropped');
  assert.equal(s('Sample Show Seasons Rated').rating, 8.5);
  assert.equal(s('Spirited Away').medium, 'anime');
});
test('merge: AniList and MyAnimeList become one record, later score wins', () => {
  const { records, disagreements } = mergeRecords([...A(), ...M()]);
  assert.equal(records.length, 10);
  const bebop = find(records, 'Cowboy Bebop');
  assert.deepEqual([bebop.source, bebop.rating, bebop.date, bebop.external_ids.anilist], ['myanimelist', 10, '2023-11-20', '1']);
  assert.equal(find(records, 'Fullmetal Alchemist: Brotherhood').rating, 95, 'same date, AniList edited later');
  assert.equal(find(records, 'Attack on Titan').rating, 9, 'the rated record wins');
  assert.equal(disagreements.length, 2);
});
test('merge: anime 1 and manga 1 on MyAnimeList stay apart', () => {
  const { records } = mergeRecords([...A(), ...M()]);
  assert.notEqual(find(records, 'Cowboy Bebop'), find(records, 'Monster'));
  assert.equal(find(records, 'Monster').external_ids.anilist, undefined);
});
test('merge: an anime film on Trakt joins AniList by title and year', () => {
  const { records, byTitle } = mergeRecords([...A(), ...T()]);
  const r = find(records, 'Spirited Away');
  assert.ok(r.external_ids.imdb && r.external_ids.anilist);
  assert.equal(byTitle.length, 1);
});
test('merge: same name and year with different ids stay apart', () => {
  const base = { title: 'X', medium: 'book', year: 2001, rating: null, status: 'completed', date: null, alt_titles: [], genres: [] };
  const r = (id) => ({ ...base, source: 'anilist', external_ids: { anilist: id }, _kind: 'manga' });
  assert.equal(mergeRecords([r('1'), r('2')]).records.length, 2);
  assert.equal(mergeRecords([{ ...base, source: 'myanimelist', external_ids: { mal: '9' }, _kind: 'manga' }, { ...base, source: 'letterboxd', external_ids: {}, _kind: undefined, year: 1990 }]).records.length, 2);
});
test('output fits the common format, with no working fields', () => {
  const file = toFile(mergeRecords([...A(), ...M(), ...T()]).records);
  assert.deepEqual([file.format, file.version], ['loggdrecs-ratings', 1]);
  for (const r of file.items) {
    assert.ok(['movie', 'show', 'anime', 'book'].includes(r.medium));
    assert.ok(r.rating === null || (r.rating >= r.rating_min && r.rating <= r.rating_max));
    assert.ok(r.date === null || /^\d{4}-\d\d-\d\d$/.test(r.date));
    assert.ok(Object.values(r.external_ids).every((v) => typeof v === 'string'));
    assert.ok(Object.keys(r).every((k) => !k.startsWith('_')));
  }
});
test("the app's own reader accepts the output", { skip: !existsSync(new URL('../app/engine.js', import.meta.url)) }, async () => {
  (0, eval)(readFileSync(new URL('../app/engine.js', import.meta.url), 'utf8'));
  for (const r of toFile(mergeRecords([...A(), ...M(), ...T()]).records).items) globalThis.LR.normalise(r);
});
test('AniList download: follows chunks, reads both lists, explains a missing user', async () => {
  const page = (next) => reply({ data: { MediaListCollection: { hasNextChunk: next, lists: [], user: {} } } });
  const f = server(page(true), page(false), page(false));
  await fetchAniList('someone', { ...quick, fetch: f });
  assert.deepEqual(f.calls.map((c) => { const v = JSON.parse(c.body).variables; return [v.type, v.chunk]; }), [['ANIME', 1], ['ANIME', 2], ['MANGA', 1]]);
  await assert.rejects(fetchAniList('x', { ...quick, fetch: server(reply({ errors: [{ message: 'User not found' }] }, { status: 404 })) }), /no public list/);
});
test('waits as long as the service asks after a 429', async () => {
  const waits = [], done = () => reply({ data: { MediaListCollection: { hasNextChunk: false, lists: [] } } });
  await fetchAniList('x', { gapMs: 0, wait: async (ms) => waits.push(ms), fetch: server(reply({}, { status: 429, headers: { 'retry-after': '30' } }), done(), done()) });
  assert.deepEqual(waits.filter((w) => w > 1000), [31000]);
});
test('MyAnimeList download: sends the key, follows pages only on its own address', async () => {
  const f = server(reply({ data: [1], paging: { next: 'https://api.myanimelist.net/v2/next' } }), reply({ data: [2], paging: {} }), reply({ data: [], paging: {} }));
  const r = await fetchMal('a b', 'KEY', { ...quick, fetch: f });
  assert.deepEqual(r.anime, [1, 2]);
  assert.ok(f.calls[0].url.includes('/a%20b/animelist') && f.calls[0].url.includes('nsfw=true'));
  assert.equal(f.calls[0].headers['X-MAL-CLIENT-ID'], 'KEY');
  await assert.rejects(fetchMal('a', 'KEY', { ...quick, fetch: server(reply({ data: [], paging: { next: 'https://evil.example/' } })) }), /unexpected next-page/);
  await assert.rejects(fetchMal('a', '', quick), /MAL_CLIENT_ID/);
});
test('Trakt download: stops at the last page, and when pages repeat', async () => {
  const film = (i) => ({ type: 'movie', movie: { ids: { trakt: i } } });
  const f = async (url) => {
    const u = new URL(url), p = +u.searchParams.get('page');
    if (u.pathname === '/sync/ratings/movies') return reply([film(p)], { headers: { 'x-pagination-page-count': '3' } });
    if (u.pathname === '/sync/watched/movies') return reply([film(p > 2 ? 2 : p)]); // no headers, repeats the end
    return reply([]);
  };
  const r = await fetchTrakt('ID', 'TOKEN', { ...quick, fetch: f });
  assert.deepEqual([r.ratedMovies.length, r.watchedMovies.length], [3, 2]);
});
test('Trakt sign-in: waits for approval, stores privately, refreshes once expired', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'lr-')), 'd', 'trakt.json'), say = () => {};
  const tok = (n) => ({ access_token: `a${n}`, refresh_token: `r${n}`, expires_in: 604800, created_at: 1000 });
  const base = { clientId: 'ID', file, say, wait: async () => {} };
  const code = { device_code: 'D', user_code: 'U', verification_url: 'https://auth.trakt.tv/activate', expires_in: 600, interval: 5 };
  assert.equal(await getTraktToken({ ...base, now: () => 1e6, fetch: server(reply(code), reply(null, { status: 400 }), reply(tok(1))) }), 'a1');
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(await getTraktToken({ ...base, now: () => 1e6, fetch: server() }), 'a1');
  const f = server(reply(tok(2)));
  assert.equal(await getTraktToken({ ...base, now: () => 9e9, fetch: f }), 'a2');
  assert.equal(JSON.parse(f.calls[0].body).refresh_token, 'r1');
  assert.equal(JSON.parse(readFileSync(file)).refresh_token, 'r2');
  await assert.rejects(getTraktToken({ ...base, clientId: 'NEW', now: () => 1e6, fetch: server(reply(code), reply(null, { status: 418 })) }), /declined/);
});
