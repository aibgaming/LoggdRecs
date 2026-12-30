import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { importFiles, importLetterboxd, importBackloggdCsv, importTrakt } from '../import.js';

const sample = async (name) => ({ name, bytes: new Uint8Array(await readFile(new URL(`../samples/${name}`, import.meta.url))) });
const find = (r, t) => r.data.items.filter((i) => i.title === t);

test('Letterboxd export zip', async () => {
  const r = await importFiles([await sample('SAMPLE-letterboxd-export.zip')]);
  assert.equal(r.data.items.length, 7);
  assert.deepEqual(find(r, 'Arrival'), [{
    title: 'Arrival', medium: 'movie', year: 2016, rating: 4.5, rating_min: 0.5, rating_max: 5,
    status: 'completed', date: '2024-03-02', source: 'letterboxd', external_ids: { letterboxd: 'https://boxd.it/SAMPLE-f1' },
  }]);
  assert.equal(find(r, 'Crouching Tiger, Hidden Dragon')[0].date, '2023-01-10');
  assert.deepEqual(find(r, 'Swan Song').map((i) => i.rating), [3, 2.5]);
  assert.equal(find(r, 'Paddington 2')[0].rating, null);
  assert.equal(find(r, 'Paddington 2')[0].date, null);
  assert.equal(find(r, 'Stalker')[0].status, 'planned');
  assert.equal(find(r, 'SAMPLE Deleted Film').length, 0);
  assert.ok(!JSON.stringify(r).includes('private review'));
  assert.equal(r.warnings.length, 1);
});

test('unzipped Letterboxd files, with a browser "(1)" in the name', () => {
  const r = importLetterboxd({ 'ratings (1).csv': '\uFEFFDate,Name,Year,Letterboxd URI,Rating\r\n2024-01-01,A,2000,u,0.5\r\n' });
  assert.equal(r.items[0].rating, 0.5);
});

test('Backloggd spreadsheet', async () => {
  const r = await importFiles([await sample('SAMPLE-backloggd.csv')]);
  const got = Object.fromEntries(r.data.items.map((i) => [i.title, [i.rating, i.status, i.date]]));
  assert.deepEqual(got, {
    Hades: [5, 'completed', '2023-11-02'], 'Papers, Please': [4.5, 'completed', null],
    'Elden Ring': [null, 'in_progress', null], 'Hollow Knight': [3.5, 'paused', '2022-02-10'],
    Anthem: [1, 'dropped', null], 'Outer Wilds': [null, 'planned', null],
    Celeste: [null, 'completed', null], Tetris: [4, 'completed', null],
  });
  assert.equal(r.warnings.length, 3);
});

test('saved Backloggd page (invented layout)', async () => {
  const r = await importFiles([await sample('SAMPLE-backloggd-saved-page.html')]);
  assert.deepEqual(r.data.items.map((i) => [i.title, i.rating]), [['Hades', 5], ['Ratchet & Clank', 3.5], ['Journey', null]]);
});

test('every item follows the common format', async () => {
  const r = await importFiles(await Promise.all(['SAMPLE-letterboxd-export.zip', 'SAMPLE-backloggd.csv', 'SAMPLE-backloggd-saved-page.html'].map(sample)));
  assert.equal(r.data.items.length, 17);
  const hades = find(r, 'Hades');
  assert.equal(hades.length, 1);
  assert.deepEqual([hades[0].year, hades[0].date, hades[0].external_ids], [2020, '2023-11-02', { backloggd: '900001' }]);
  for (const i of r.data.items) {
    assert.ok(i.title && ['movie', 'game'].includes(i.medium) && ['letterboxd', 'backloggd'].includes(i.source));
    assert.ok(['planned', 'in_progress', 'completed', 'paused', 'dropped'].includes(i.status));
    assert.ok(i.rating === null || (i.rating >= 0.5 && i.rating_min === 0.5 && i.rating_max === 5));
    assert.ok(i.date === null || /^\d{4}-\d\d-\d\d$/.test(i.date));
    assert.equal(typeof i.external_ids, 'object');
  }
});

test('wrong files give a clear message', async () => {
  const bytes = (s) => new TextEncoder().encode(s);
  await assert.rejects(importFiles([{ name: 'x.html', bytes: bytes('<p>hi</p>') }]), /No games were found/);
  await assert.rejects(importFiles([{ name: 'x.zip', bytes: bytes('nope') }]), /damaged/);
  await assert.rejects(importFiles([{ name: 'x.pdf', bytes: bytes('') }]), /not a file/);
  assert.throws(() => importBackloggdCsv('a,b\n1,2'), /no Game column/);
});

const enc = (s) => new TextEncoder().encode(s);
const game = (id, name, log, playthroughs = {}) => ({ id, name, game_log: { status: 'completed', rating: 0, is_play: false, is_playing: false, game_liked: false, total_hours: 0, ...log }, playthroughs });
test('Backloggd toolkit files: a wishlisted game is planned whatever its status word, and the two files join by id', async () => {
  const json = [game('1', 'A', { status: 'completed' }), game('2', 'B', { is_play: true, status: 'shelved', rating: 9, game_liked: true, total_hours: 3 }), game('3', 'C', { is_play: true, status: 'abandoned', rating: 2 })];
  const csv = 'ID,Game Name,Played,Currently Playing,In Backlog,In Wishlist,Liked,Rating,Finish Date,Total Hours,Total Minutes,Backloggd URL\n2,B,true,false,true,false,true,8,,3,0,https://backloggd.com/games/b--1/\n';
  const r = await importFiles([{ name: 'x.json', bytes: enc(JSON.stringify(json)) }, { name: 'x.csv', bytes: enc(csv) }]);
  const by = Object.fromEntries(r.data.items.map((i) => [i.title, i]));
  assert.deepEqual([by.A.status, by.A.rating, by.B.status, by.B.rating, by.B.rating_max, by.B.external_ids.igdb, by.C.status], ['planned', null, 'paused', 9, 10, 'b--1', 'dropped']);
  assert.equal(by.B.liked, true);
});
test('MyAnimeList export: brackets in titles, unscored, manga as book', async () => {
  const xml = '<myanimelist><anime><series_animedb_id>5</series_animedb_id><series_title><![CDATA[[Oshi no Ko]]]></series_title><my_score>0</my_score><my_status>On-Hold</my_status><my_finish_date>0000-00-00</my_finish_date></anime><manga><manga_mangadb_id>5</manga_mangadb_id><manga_title><![CDATA[M]]></manga_title><my_score>8</my_score><my_status>Plan to Read</my_status></manga></myanimelist>';
  const { items } = (await importFiles([{ name: 'a.xml', bytes: enc(xml) }])).data;
  assert.deepEqual(items.map((i) => [i.title, i.medium, i.rating, i.status, i.date]), [['[Oshi no Ko]', 'anime', null, 'paused', null], ['M', 'book', 8, 'paused', null]]);
});
test('Trakt: part-watched show, 1970 date, watchlist', () => {
  const show = { title: 'S', year: 2020, aired_episodes: 10, ids: { trakt: 1 } };
  const { items } = importTrakt({ 'watched-shows.json': JSON.stringify([{ plays: 3, last_watched_at: '1970-01-01T00:00:00.000Z', show }]), 'ratings-shows.json': JSON.stringify([{ rating: 7, rated_at: '2026-01-02T00:00:00.000Z', show }]),
    'lists-watchlist.json': JSON.stringify([{ type: 'movie', movie: { title: 'W', year: 2001, ids: { trakt: 1 } } }]) });
  assert.deepEqual(items.map((i) => [i.title, i.status, i.rating, i.date]), [['S', 'in_progress', 7, '2026-01-02'], ['W', 'planned', null, null]]);
});
