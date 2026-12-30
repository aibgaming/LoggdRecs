// Loads a public AniList list from a profile name, straight from the browser. No key and no sign-in: only the name is sent, and only to AniList.
// Genres, tags and series links come in the same reply, so these titles need no separate lookup.
import { describe, wait } from './lookup.js';

const QUERY = `query($name:String,$type:MediaType,$chunk:Int){MediaListCollection(userName:$name,type:$type,chunk:$chunk,perChunk:500,forceSingleCompletedList:true){
  hasNextChunk user{name mediaListOptions{scoreFormat}} lists{entries{id status score completedAt{year month day}
  media{id idMal title{romaji english native} startDate{year} genres tags{name rank isAdult} relations{edges{relationType node{id type}}}}}}}}`;
const STATUS = { CURRENT: 'in_progress', PLANNING: 'planned', COMPLETED: 'completed', DROPPED: 'dropped', PAUSED: 'paused', REPEATING: 'completed' };
const SCALE = { POINT_100: 100, POINT_10_DECIMAL: 10, POINT_10: 10, POINT_5: 5, POINT_3: 3 };

// Accepts a name, @name or the address of a profile or list page. Returns null when it is none of these.
export function profileName(text) {
  const t = String(text).trim(), url = /^(?:https?:\/\/)?(?:www\.)?anilist\.co\/user\/([^/?#]+)/i.exec(t);
  let name = url ? url[1] : t.replace(/^@/, '');
  if (url) try { name = decodeURIComponent(name); } catch { return null; }
  return /^[\w-]{1,40}$/.test(name) ? name : null;
}

// lists: [{ medium, collection }] as AniList returns them. Returns items in the LoggdRecs ratings format.
export function convert(lists) {
  const seen = new Map();                                        // an entry repeats in each custom list that holds it
  for (const { medium, collection } of lists) for (const l of collection.lists || []) for (const e of l.entries || [])
    if (e.media && STATUS[e.status]) seen.set(e.id, { e, medium, max: SCALE[collection.user?.mediaListOptions?.scoreFormat] });
  const details = describe(new Map([...seen].map(([id, { e }]) => [id, e.media]))), items = [];
  for (const [id, { e, medium, max }] of seen) {
    const t = e.media.title || {}, title = t.english || t.romaji || t.native, d = e.completedAt, two = (n) => String(n).padStart(2, '0');
    if (!title) continue;
    if (e.score > 0 && !max) throw new Error('AniList sent scores on a scale this app does not know.');
    const rated = e.score > 0, p = details.get(id);
    items.push({ title, medium, year: p.year, rating: rated ? e.score : null, ...(rated ? { rating_max: max } : {}),
      status: e.status === 'PLANNING' && rated ? 'paused' : STATUS[e.status],   // scored but still planned: tried and put down
      date: d?.year && d.month && d.day ? `${d.year}-${two(d.month)}-${two(d.day)}` : null, source: 'anilist',
      external_ids: { anilist: String(e.media.id), ...(e.media.idMal ? { mal: String(e.media.idMal) } : {}) },
      genres: p.genres, alt_titles: [...new Set([t.english, t.romaji, t.native])].filter((x) => x && x !== title), ...(p.series ? { series: p.series } : {}) });
  }
  return items;
}

async function ask(variables, { fetchFn, pause, onWait }) {
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetchFn('https://graphql.anilist.co', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ query: QUERY, variables }) }); }
    catch { throw new Error('Could not reach AniList. Check your connection and try again.'); }
    if (r.status === 404) throw new Error(`AniList has no public profile named "${variables.name}". Check the spelling, and that the profile is not private.`);
    if ((r.status === 429 || r.status >= 500) && attempt < 2) {
      const s = Math.min(65, Number(r.headers.get('retry-after')) || 5);
      onWait(s); await wait(s * 1000 * pause); continue;
    }
    const j = await r.json().catch(() => null), c = j?.data?.MediaListCollection;
    if (!r.ok || !c) throw new Error(r.status === 429 ? 'AniList is busy. Try again in a minute.' : `AniList did not send the list${j?.errors?.[0]?.message ? `: ${j.errors[0].message}` : ` (error ${r.status})`}. Try again later.`);
    return c;
  }
}

export async function loadAniList(name, { fetchFn = (...a) => fetch(...a), pause = 1, onWait = () => {} } = {}) {
  const lists = []; let user = name;
  for (const [type, medium] of [['ANIME', 'anime'], ['MANGA', 'book']]) for (let chunk = 1, more = true; more && chunk <= 50; chunk++) {
    if (lists.length) await wait(700 * pause);
    const collection = await ask({ name, type, chunk }, { fetchFn, pause, onWait });
    lists.push({ medium, collection }); user = collection.user?.name || user; more = collection.hasNextChunk;
  }
  return { name: user, items: convert(lists) };
}
