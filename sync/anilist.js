// AniList: public lists by username. No key and no sign-in.
import { makeClient, SyncError } from './http.js';
import { altTitles, dayOf, ids } from './format.js';

export const URL_ANILIST = 'https://graphql.anilist.co';
export const QUERY = `query ($name: String, $type: MediaType, $chunk: Int) {
  MediaListCollection(userName: $name, type: $type, chunk: $chunk, perChunk: 500, forceSingleCompletedList: true) {
    hasNextChunk
    user { mediaListOptions { scoreFormat } }
    lists { entries {
      id status score updatedAt completedAt { year month day }
      media { id idMal type format seasonYear startDate { year } genres synonyms title { romaji english native } }
    } }
  }
}`;

const STATUS = { CURRENT: 'in_progress', PLANNING: 'planned', COMPLETED: 'completed', DROPPED: 'dropped', PAUSED: 'paused', REPEATING: 'completed' };
const SCALE = { POINT_100: [1, 100], POINT_10_DECIMAL: [0.1, 10], POINT_10: [1, 10], POINT_5: [1, 5], POINT_3: [1, 3] };

export function convertAniList(collections, skipped = []) {
  const seen = new Set(), out = [];
  for (const c of collections) {
    const format = c.user?.mediaListOptions?.scoreFormat;
    for (const e of (c.lists || []).flatMap((l) => l.entries || [])) {
      if (seen.has(e.id)) continue; // the same entry repeats in each custom list that holds it
      seen.add(e.id);
      const m = e.media, status = STATUS[e.status], title = m?.title?.english || m?.title?.romaji || m?.title?.native;
      if (!title || !status) { skipped.push(`AniList entry ${e.id}: ${title ? `unknown status ${e.status}` : 'no title'}`); continue; }
      const rated = e.score > 0;
      if (rated && !SCALE[format]) throw new SyncError(`AniList: unknown score format ${format}.`);
      const d = e.completedAt, p = (n) => String(n).padStart(2, '0');
      out.push({
        title, medium: m.type === 'MANGA' ? 'book' : 'anime', year: m.startDate?.year ?? m.seasonYear ?? null,
        rating: rated ? e.score : null, ...(rated ? { rating_min: SCALE[format][0], rating_max: SCALE[format][1] } : {}),
        status, date: d?.year && d.month && d.day ? dayOf(`${d.year}-${p(d.month)}-${p(d.day)}`) : null,
        source: 'anilist', external_ids: ids({ anilist: m.id, mal: m.idMal }),
        alt_titles: altTitles(title, [m.title.english, m.title.romaji, m.title.native, ...(m.synonyms || [])]),
        genres: m.genres || [], _kind: m.type === 'MANGA' ? 'manga' : 'anime', _updated: (e.updatedAt || 0) * 1000,
      });
    }
  }
  return out;
}

export async function fetchAniList(name, opts = {}) {
  // Normal limit is 90 a minute, but the docs say it is temporarily 30, so leave 2.1 seconds between calls.
  const request = makeClient({ name: 'AniList', gapMs: 2100, ...opts });
  const collections = [];
  for (const type of ['ANIME', 'MANGA']) {
    for (let chunk = 1; ; chunk++) {
      const { json, status } = await request(URL_ANILIST, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, okStatuses: [404],
        body: JSON.stringify({ query: QUERY, variables: { name, type, chunk } }),
      });
      if (status === 404) throw new SyncError(`AniList: no public list found for "${name}". Check the spelling, and that the profile is not private.`);
      if (json?.errors?.length) throw new SyncError(`AniList: ${json.errors[0].message}`);
      const c = json?.data?.MediaListCollection;
      if (!c) throw new SyncError('AniList: the reply had no list in it.');
      collections.push(c);
      if (!c.hasNextChunk) break;
      if (chunk >= 100) throw new SyncError('AniList: too many pages, stopped.');
    }
  }
  return collections;
}
