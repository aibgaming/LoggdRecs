// Merge the same title from several services into one record.
import { norm } from './format.js';

// MyAnimeList numbers anime and manga separately, and tmdb/tvdb/trakt number films and shows separately,
// so an id only counts as a match within its own kind. imdb and anilist ids are unique on their own.
const keysOf = (r) => Object.entries(r.external_ids).flatMap(([k, v]) => {
  if (k === 'imdb' || k === 'anilist') return [`${k}:${v}`];
  const kind = r._kind || (r.medium === 'anime' && k !== 'mal' ? null : r.medium === 'book' && k === 'mal' ? 'manga' : r.medium);
  return kind ? [`${k}:${kind}:${v}`] : [];
});
const conflict = (a, b) => Object.keys(a.external_ids).some((k) => k in b.external_ids && a.external_ids[k] !== b.external_ids[k]);
const names = (r) => new Set([r.title, ...(r.alt_titles || [])].map(norm).filter(Boolean));
const ten = (r) => r.rating / r.rating_max * 10;

// Rated first, then the latest date, then the most recently edited.
const better = (a, b) => (b.rating != null) - (a.rating != null)
  || (a.date && b.date ? b.date.localeCompare(a.date) : 0) || (b._updated || 0) - (a._updated || 0);

function combine(group) {
  if (group.length === 1) return group[0];
  const [first, ...rest] = [...group].sort(better), all = [first, ...rest];
  const finished = first.status === 'completed' ? first : all.find((r) => r.status === 'completed');
  const seen = new Set([first.title]);
  return {
    ...first,
    year: first.year ?? rest.find((r) => r.year)?.year ?? null,
    status: finished ? 'completed' : first.status,
    date: (finished || first).date ?? all.find((r) => r.status === (finished || first).status && r.date)?.date ?? null,
    external_ids: Object.assign({}, ...[...all].reverse().map((r) => r.external_ids)),
    alt_titles: all.flatMap((r) => [r.title, ...(r.alt_titles || [])]).filter((n) => !seen.has(n) && seen.add(n)),
    genres: [...new Map(all.flatMap((r) => r.genres || []).map((g) => [g.toLowerCase(), g])).values()],
  };
}

export function mergeRecords(records) {
  // groups: lists of records judged to be the same title
  const groups = [], byId = new Map(), byName = new Map();
  const join = (g, r) => { g.push(r); return g; };
  const index = (g, r) => {
    for (const k of keysOf(r)) byId.set(k, g);
    for (const n of names(r)) { const k = `${r.medium}:${n}`; byName.set(k, [...new Set([...(byName.get(k) || []), g])]); }
  };
  const byTitle = [];
  // Records with the most ids go first, so a MyAnimeList entry finds its AniList partner by id.
  for (const r of [...records].sort((a, b) => Object.keys(b.external_ids).length - Object.keys(a.external_ids).length)) {
    let g = keysOf(r).map((k) => byId.get(k)).find((c) => c && !c.some((o) => conflict(o, r)));
    if (!g) {
      const options = [...names(r)].flatMap((n) => byName.get(`${r.medium}:${n}`) || []);
      g = [...new Set(options)].find((c) => c.every((o) => !conflict(o, r) && r.year && o.year && Math.abs(r.year - o.year) <= 1
        && !(r._kind && o._kind && r.medium === 'book' && r._kind !== o._kind)));
      if (g) byTitle.push(`${r.title} (${r.source}) = ${g[0].title} (${g[0].source})`);
    }
    if (g) join(g, r); else groups.push(g = [r]);
    index(g, r);
  }
  const disagreements = groups.map((g) => g.filter((r) => r.rating != null))
    .filter((g) => g.length > 1 && Math.max(...g.map(ten)) - Math.min(...g.map(ten)) >= 1)
    .map((g) => `${g[0].title}: ${g.map((r) => `${r.source} ${r.rating}/${r.rating_max}`).join(', ')}`);
  return { records: groups.map(combine), merged: records.length - groups.length, byTitle, disagreements };
}
