// MyAnimeList: public lists by username, using the person's own Client ID. No sign-in and no password.
import { makeClient, SyncError } from './http.js';
import { altTitles, dayOf, ids, yearOf } from './format.js';

const HOST = 'https://api.myanimelist.net';
const FIELDS = 'list_status{status,score,start_date,finish_date,updated_at},alternative_titles,start_date,media_type,genres';
const STATUS = {
  watching: 'in_progress', reading: 'in_progress', completed: 'completed', on_hold: 'paused',
  dropped: 'dropped', plan_to_watch: 'planned', plan_to_read: 'planned',
};

export function convertMal({ anime = [], manga = [] }, skipped = []) {
  const out = [];
  for (const [kind, rows] of [['anime', anime], ['manga', manga]]) for (const { node, list_status: s } of rows) {
    const status = STATUS[s?.status];
    if (!node?.title || !status) { skipped.push(`MyAnimeList ${kind} ${node?.id}: ${node?.title ? `unknown status ${s?.status}` : 'no title'}`); continue; }
    const rated = s.score > 0, alt = node.alternative_titles || {};
    out.push({
      title: node.title, medium: kind === 'manga' ? 'book' : 'anime', year: yearOf(node.start_date),
      rating: rated ? s.score : null, ...(rated ? { rating_min: 1, rating_max: 10 } : {}),
      status, date: dayOf(s.finish_date), source: 'myanimelist', external_ids: ids({ mal: node.id }),
      alt_titles: altTitles(node.title, [alt.en, alt.ja, ...(alt.synonyms || [])]),
      genres: (node.genres || []).map((g) => g.name), _kind: kind, _updated: Date.parse(s.updated_at) || 0,
    });
  }
  return out;
}

export async function fetchMal(name, clientId, opts = {}) {
  if (!clientId) throw new SyncError('MyAnimeList: MAL_CLIENT_ID is not set. See the README for how to get one.');
  // MyAnimeList publishes no number for its limit. One call a second is a cautious guess.
  const request = makeClient({ name: 'MyAnimeList', gapMs: 1000, ...opts });
  const out = {};
  for (const kind of ['anime', 'manga']) {
    // Without nsfw=true, MyAnimeList can leave entries out without saying so.
    let url = `${HOST}/v2/users/${encodeURIComponent(name)}/${kind}list?${new URLSearchParams({ fields: FIELDS, limit: '1000', nsfw: 'true' })}`;
    const rows = [], visited = new Set();
    while (url) {
      if (new URL(url).origin !== HOST || visited.has(url)) throw new SyncError('MyAnimeList: unexpected next-page address, stopped.');
      visited.add(url);
      const { json, status } = await request(url, { headers: { 'X-MAL-CLIENT-ID': clientId }, okStatuses: [403, 404] });
      if (status === 404) throw new SyncError(`MyAnimeList: no user called "${name}".`);
      if (status === 403) throw new SyncError(`MyAnimeList: refused access to the ${kind} list. It may be private, or the service is limiting requests.`);
      if (!Array.isArray(json?.data)) throw new SyncError('MyAnimeList: the reply had no list in it.');
      rows.push(...json.data);
      url = json.paging?.next || null;
    }
    out[kind] = rows;
  }
  return out;
}
