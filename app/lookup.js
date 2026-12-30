// Finds genres for imported titles that the catalog does not know. Runs in the browser or in Node 20+, needs no server and no key.
// Anime and manga: AniList, only for titles on the person's own list (its terms bar mass collection). Everything else: Wikidata (CC0).
// Only title ids are sent: no scores, no names, no account details.

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const SKIP_TAG = /Protagonist|Primarily|Heterosexual|Shounen|Seinen|Shoujo|CGI|Nudity|Chibi/;

export function traitWords(genres, medium, rules) {
  const out = new Set();
  for (const g of genres) for (const [re, traits] of [...rules.all, ...(medium === 'game' ? rules.game : [])]) if (new RegExp(re, 'i').test(g)) traits.forEach((t) => out.add(t));
  return [...out];
}

async function getJson(fetchFn, url, init, pause) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetchFn(url, init);
    if (r.ok) return r.json();
    if (attempt === 2 || (r.status !== 429 && r.status < 500)) throw new Error(`${new URL(url).host} answered ${r.status}`);
    await wait(Math.min(65, Number(r.headers.get('retry-after')) || 5) * 1000 * pause);
  }
}

const ANILIST = `query($mal:[Int],$ids:[Int],$type:MediaType){Page(perPage:50){media(idMal_in:$mal,id_in:$ids,type:$type){
  id idMal title{romaji english} startDate{year} genres tags{name rank isAdult} relations{edges{relationType node{id type}}}}}}`;
const SAME_SERIES = new Set(['SEQUEL', 'PREQUEL', 'PARENT', 'SIDE_STORY', 'SPIN_OFF', 'SUMMARY', 'ALTERNATIVE', 'COMPILATION', 'CONTAINS']);

async function fromAniList(rows, { fetchFn, pause, step }) {
  const found = new Map();                                       // row id -> AniList entry
  for (const [type, medium] of [['ANIME', 'anime'], ['MANGA', 'book']]) for (const [key, arg] of [['mal', 'mal'], ['anilist', 'ids']]) {
    const mine = rows.filter((r) => r.medium === medium && r.external_ids?.[key] && !(key === 'anilist' && r.external_ids.mal));
    for (const part of chunks(mine, 50)) {
      const body = JSON.stringify({ query: ANILIST, variables: { type, [arg]: part.map((r) => Number(r.external_ids[key])) } });
      const j = await getJson(fetchFn, 'https://graphql.anilist.co', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body }, pause);
      const by = new Map((j.data?.Page?.media || []).map((m) => [String(key === 'mal' ? m.idMal : m.id), m]));
      for (const r of part) { const m = by.get(String(r.external_ids[key])); if (m) found.set(r.id, m); }
      step(part.length); await wait(2200 * pause);                 // AniList allows 30 requests a minute
    }
  }
  return describe(found);
}

// found: Map(any key -> AniList entry). Seasons, films and spin-offs on the same list are joined into one series.
export function describe(found) {
  const parent = new Map(), byId = new Map([...found.values()].map((m) => [m.id, m]));
  const root = (x) => { while (parent.has(x)) x = parent.get(x); return x; };
  for (const m of byId.values()) for (const e of m.relations?.edges || []) if (SAME_SERIES.has(e.relationType) && byId.has(e.node.id)) { const a = root(m.id), b = root(e.node.id); if (a !== b) parent.set(a, b); }
  const groups = new Map(); for (const m of byId.values()) { const k = root(m.id); groups.set(k, [...(groups.get(k) || []), m]); }
  const patches = new Map();
  for (const [id, m] of found) {
    const g = groups.get(root(m.id)), first = [...g].sort((a, b) => (a.startDate?.year || 9999) - (b.startDate?.year || 9999) || a.id - b.id)[0];
    patches.set(id, { genres: [...(m.genres || []), ...(m.tags || []).filter((t) => t.rank >= 65 && !t.isAdult && !SKIP_TAG.test(t.name)).map((t) => t.name)],
      alt_titles: [m.title?.english, m.title?.romaji].filter(Boolean), year: m.startDate?.year || null, external_ids: { anilist: String(m.id) },
      ...(g.length > 1 ? { series: first.title.english || first.title.romaji } : {}) });
  }
  return patches;
}

async function fromWikidata(rows, { fetchFn, pause, step, rules }) {
  const patches = new Map();
  for (const [key, prop] of [['imdb', 'P345'], ['igdb', 'P5794']]) {
    const mine = rows.filter((r) => /^[\w-]+$/.test(r.external_ids?.[key] || ''));
    for (const part of chunks(mine, 80)) {
      const q = `SELECT ?v ?i ?p ?l WHERE { VALUES ?v {${part.map((r) => `"${r.external_ids[key]}"`).join(' ')}} ?i wdt:${prop} ?v .
        VALUES ?p {wdt:P136 wdt:P921 wdt:P179 wdt:P577} ?i ?p ?o . OPTIONAL { ?o rdfs:label ?n . FILTER(lang(?n)='en') } BIND(COALESCE(?n,STR(?o)) AS ?l) }`;
      const j = await getJson(fetchFn, 'https://query.wikidata.org/sparql', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/sparql-results+json', 'api-user-agent': 'ratings-import/1.0' }, body: new URLSearchParams({ query: q }).toString() }, pause);
      const got = new Map();
      for (const b of j.results?.bindings || []) { const e = got.get(b.v.value) || { id: b.i.value.split('/').at(-1), g: [], y: [] }; got.set(b.v.value, e);
        const p = b.p.value.split('/').at(-1), l = b.l?.value || '';
        if (p === 'P577') { if (/^\d{4}-/.test(l)) e.y.push(+l.slice(0, 4)); } else if (/^http/.test(l)) continue; else if (p === 'P179') e.s ??= l; else e.g.push(l); }
      for (const r of part) { const e = got.get(r.external_ids[key]); if (!e) continue; const genres = traitWords(e.g, r.medium, rules);
        if (genres.length || e.y.length) patches.set(r.id, { genres, alt_titles: [], year: e.y.length ? Math.min(...e.y) : null, external_ids: { wikidata: e.id }, ...(e.s ? { series: e.s } : {}) }); }
      step(part.length); await wait(500 * pause);
    }
  }
  return patches;
}

// Games without a series: three or more titles that open with the same word are taken as one, such as Pokémon.
export function guessSeries(rows) {
  const first = (r) => /^[\p{L}\p{N}-]{5,}/u.exec(r.title)?.[0], n = {};
  const games = rows.filter((r) => r.medium === 'game' && first(r));
  games.forEach((r) => { n[first(r)] = (n[first(r)] || 0) + 1; });
  return new Map(games.filter((r) => !r.series && n[first(r)] >= 3).map((r) => [r.id, first(r)]));
}

// rows: ratings as the app stores them. Returns { patches: Map(row id -> fields to add), failed: [messages] }.
export async function lookup(rows, { rules, fetchFn = (...a) => fetch(...a), onProgress = () => {}, pause = 1 }) {
  let done = 0; const step = (n) => { done += n; onProgress(done); }, failed = [];
  const results = await Promise.all([fromAniList, fromWikidata].map((f) => f(rows, { rules, fetchFn, pause, step }).catch((e) => { failed.push(e.message); return new Map(); })));
  return { patches: new Map(results.flatMap((m) => [...m])), failed };
}
