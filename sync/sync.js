#!/usr/bin/env node
// Usage: node sync.js [--anilist NAME] [--mal NAME] [--trakt] [--out FILE]     or: node sync.js --sample
import { readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { convertAniList, fetchAniList } from './anilist.js';
import { convertMal, fetchMal } from './mal.js';
import { convertTrakt, fetchTrakt, getTraktToken } from './trakt.js';
import { mergeRecords } from './merge.js';
import { toFile } from './format.js';
import { SyncError } from './http.js';

const HELP = `node sync.js [--anilist NAME] [--mal NAME] [--trakt] [--out FILE]
node sync.js --sample     use the made-up sample accounts, no network
Needs MAL_CLIENT_ID for --mal and TRAKT_CLIENT_ID for --trakt (see README.md).`;

async function main() {
  const { values: o } = parseArgs({ options: {
    anilist: { type: 'string' }, mal: { type: 'string' }, trakt: { type: 'boolean' },
    out: { type: 'string' }, sample: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (o.help || !(o.anilist || o.mal || o.trakt || o.sample)) { console.log(HELP); return; }
  const skipped = [], records = [];
  const take = (label, rows) => { console.log(`${label}: ${rows.length} titles, ${rows.filter((r) => r.rating != null).length} rated`); records.push(...rows); };
  if (o.sample) {
    const read = async (n) => JSON.parse(await readFile(new URL(`./samples/${n}.json`, import.meta.url), 'utf8'));
    take('AniList (sample)', convertAniList(await read('anilist'), skipped));
    take('MyAnimeList (sample)', convertMal(await read('mal'), skipped));
    take('Trakt (sample)', convertTrakt(await read('trakt'), skipped));
  } else {
    const env = process.env;
    // Sign in first, while the person is still at the keyboard.
    const token = o.trakt && await getTraktToken({
      clientId: env.TRAKT_CLIENT_ID, redirectUri: env.TRAKT_REDIRECT_URI || undefined, file: join(homedir(), '.loggdrecs', 'trakt.json'),
    });
    if (o.anilist) take('AniList', convertAniList(await fetchAniList(o.anilist), skipped));
    if (o.mal) take('MyAnimeList', convertMal(await fetchMal(o.mal, env.MAL_CLIENT_ID), skipped));
    if (o.trakt) take('Trakt', convertTrakt(await fetchTrakt(env.TRAKT_CLIENT_ID, token), skipped));
  }
  const { records: items, merged, byTitle, disagreements } = mergeRecords(records);
  const out = o.out || (o.sample ? 'loggdrecs-sample.json' : 'loggdrecs-ratings.json');
  await writeFile(`${out}.tmp`, JSON.stringify(toFile(items), null, 1), { mode: 0o600 });
  await rename(`${out}.tmp`, out);
  console.log(`\nWrote ${items.length} titles to ${out} (${merged} duplicates merged).`);
  const list = (head, rows) => rows.length && console.log(`\n${head}\n${rows.map((r) => `  ${r}`).join('\n')}`);
  list('Matched by title and year only, please check:', byTitle);
  list('Scores differ between services (kept the later one):', disagreements);
  list('Skipped:', skipped);
}

main().catch((e) => {
  console.error(e instanceof SyncError ? `\n${e.message}\nNothing was written.` : e);
  process.exitCode = 1;
});
