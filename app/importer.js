// Turns Letterboxd, Backloggd, Trakt and MyAnimeList files into the LoggdRecs common ratings format (version 1).
// No dependencies. Runs in the browser and in Node 18+. Nothing is sent anywhere.

const MAX_FILE_BYTES = 100 * 1024 * 1024;

// ---------- small helpers ----------

export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const count = (c) => firstLine.split(c).length;
  const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell); cell = ''; rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) endRow();
  const header = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const records = rows
    .filter((r) => r.some((v) => v.trim()))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
  return { header, records };
}

const toYear = (v) => (/^\d{4}$/.test(v || '') ? Number(v) : null);

function toDate(v) {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[T ])/.exec(v || '');
  if (!m) return null;
  const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}

// Both sites use half stars, 0.5 to 5. Blank or 0 means unrated.
function toStars(v, title, warnings) {
  const s = (v || '').replace(',', '.');
  if (!s || Number(s) === 0) return null;
  const n = Number(s);
  if (n >= 0.5 && n <= 5) return n;
  warnings.push(`"${title}": rating "${v}" is not between 0.5 and 5, so it was left unrated.`);
  return null;
}

function makeItem(source, medium, title, year, stars, status, date, ids = {}) {
  const item = { title, medium, year, rating: stars };
  if (stars !== null) Object.assign(item, { rating_min: 0.5, rating_max: 5 });
  return Object.assign(item, { status, date, source, external_ids: ids });
}

const titleKey = (t) => t.normalize('NFKC').toLowerCase().trim();

function sameTitle(a, b) {
  if (a.medium !== b.medium) return false;
  let differ = false;
  for (const [k, v] of Object.entries(a.external_ids)) {
    if (b.external_ids[k] === v) return true;
    if (b.external_ids[k]) differ = true;
  }
  if (differ || titleKey(a.title) !== titleKey(b.title)) return false;
  // Saved Backloggd pages carry no year, so an unknown year matches the same name.
  return a.year === null || b.year === null || Math.abs(a.year - b.year) <= 1;
}

const STATUS_RANK = { planned: 0, in_progress: 1, paused: 2, dropped: 2, completed: 3 };

// The duplicate rule from ratings-format.md, plus: two records whose ids on the
// same site differ are different titles, even if name and year match.
export function mergeDuplicates(items) {
  const out = [];
  const byTitle = new Map(), byId = new Map();
  const remember = (item) => {
    const k = titleKey(item.title);
    if (!byTitle.has(k)) byTitle.set(k, []);
    if (!byTitle.get(k).includes(item)) byTitle.get(k).push(item);
    for (const [n, v] of Object.entries(item.external_ids)) byId.set(`${item.medium}|${n}|${v}`, item);
  };
  for (const item of items) {
    let hit = null;
    for (const [n, v] of Object.entries(item.external_ids)) hit ||= byId.get(`${item.medium}|${n}|${v}`);
    hit ||= (byTitle.get(titleKey(item.title)) || []).find((o) => sameTitle(o, item));
    if (!hit) { const copy = { ...item }; out.push(copy); remember(copy); continue; }
    const better = (item.rating !== null) !== (hit.rating !== null)
      ? item.rating !== null
      : STATUS_RANK[item.status] !== STATUS_RANK[hit.status]
        ? STATUS_RANK[item.status] > STATUS_RANK[hit.status]
        : (item.date || '') > (hit.date || '');
    const ids = { ...item.external_ids, ...hit.external_ids };
    const year = hit.year ?? item.year, liked = hit.liked || item.liked;
    if (better) {
      for (const k of Object.keys(hit)) delete hit[k];
      Object.assign(hit, item);
    }
    hit.external_ids = ids;
    hit.year = year;
    if (liked) hit.liked = true;
    remember(hit);
  }
  return out;
}

// ---------- zip ----------

async function inflate(bytes, limit, kind = 'deflate-raw') {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(kind)).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new Error('A file inside the zip is too large to read.'); }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

export async function readZip(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This zip file is damaged or incomplete. Try downloading it again.');
  const files = {};
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('This zip file is damaged.');
    const flags = view.getUint16(at + 8, true), method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true), nameLen = view.getUint16(at + 28, true);
    const skip = nameLen + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + skip;
    if (!wanted(name)) continue;
    if (flags & 1) throw new Error('This zip file has a password, so it cannot be read.');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    if (method !== 0 && method !== 8) throw new Error(`"${name}" is packed in a way this importer cannot read.`);
    files[name] = new TextDecoder().decode(method === 8 ? await inflate(raw, MAX_FILE_BYTES) : raw);
  }
  return files;
}

// ---------- Letterboxd ----------

const LETTERBOXD_FILES = ['watched', 'ratings', 'diary', 'watchlist'];

// "deleted/diary.csv" and "likes/films.csv" must not count, so folders are refused,
// except one outer folder, which some computers add when a zip is repacked.
function letterboxdKind(name) {
  const parts = name.split('/');
  if (parts.length > 2 || (parts.length === 2 && /^(deleted|likes|lists|orphaned|__macosx)$/i.test(parts[0]))) return null;
  const m = /^(watched|ratings|diary|watchlist)(?:[ _-]?\(?\d+\)?)?\.csv$/i.exec(parts.at(-1));
  return m ? m[1].toLowerCase() : null;
}

export function importLetterboxd(files) {
  const warnings = [];
  const tables = {};
  for (const [name, text] of Object.entries(files)) {
    const kind = letterboxdKind(name);
    if (!kind) continue;
    const { header, records } = parseCsv(text);
    if (!header.includes('name')) throw new Error(`"${name}" does not look like a Letterboxd export: it has no Name column.`);
    tables[kind] = (tables[kind] || []).concat(records);
  }
  if (!Object.keys(tables).length) throw new Error('No Letterboxd files found. Expected ratings.csv, watched.csv, diary.csv or watchlist.csv.');

  const films = new Map(); // by film link, or by name and year when there is none
  const nameKey = (r) => `${titleKey(r.name)}|${r.year}`;
  const byName = new Map();
  const film = (r, uri) => {
    const key = uri || nameKey(r);
    if (!films.has(key)) {
      const f = { title: r.name, year: toYear(r.year), uri, rating: null, rated: null, seen: null, diaryRating: null, watched: false };
      films.set(key, f);
      if (!byName.has(nameKey(r))) byName.set(nameKey(r), []);
      byName.get(nameKey(r)).push(f);
    }
    return films.get(key);
  };
  const rows = (kind) => (tables[kind] || []).filter((r) => r.name);

  for (const r of rows('watched')) film(r, r['letterboxd uri']).watched = true;
  for (const r of rows('ratings')) {
    const f = film(r, r['letterboxd uri']);
    f.watched = true;
    f.rating = toStars(r.rating, r.name, warnings);
    f.rated = toDate(r.date);
  }
  // Diary links point to the diary entry, not the film, so match on name and year.
  // The watchlist is handled last so that a rewatch wish never hides a watched film.
  const byDay = rows('diary').sort((a, b) => (a['watched date'] || '').localeCompare(b['watched date'] || ''));
  for (const r of byDay) {
    const matches = byName.get(nameKey(r)) || [];
    if (matches.length > 1) {
      warnings.push(`"${r.name}" (${r.year}): you have more than one film with this name and year, so its diary date was not used.`);
      continue;
    }
    const f = matches[0] || film(r, '');
    f.watched = true;
    f.seen = toDate(r['watched date']) || f.seen;
    f.diaryRating = toStars(r.rating, r.name, warnings) ?? f.diaryRating;
  }
  for (const r of rows('watchlist')) film(r, r['letterboxd uri']);

  const items = [...films.values()].map((f) => {
    const rating = f.rating ?? f.diaryRating;
    return makeItem('letterboxd', 'movie', f.title, f.year, rating, f.watched ? 'completed' : 'planned',
      f.seen || (f.rating !== null ? f.rated : null), f.uri ? { letterboxd: f.uri } : {});
  });
  if (!tables.ratings) warnings.push('ratings.csv was not included, so only ratings from the diary (if any) were found.');
  return { items: mergeDuplicates(items), warnings };
}

// ---------- Backloggd ----------

// "played" and "retired" as completed are guesses, listed in the README.
export const BACKLOGGD_STATUS = {
  completed: 'completed', played: 'completed', retired: 'completed', mastered: 'completed',
  playing: 'in_progress', shelved: 'paused', abandoned: 'dropped', backlog: 'planned', wishlist: 'planned',
};

export function importBackloggdCsv(text) {
  const warnings = [];
  const { header, records } = parseCsv(text);
  const column = (...names) => names.find((n) => header.includes(n));
  const cTitle = column('game', 'title', 'name'), cYear = column('year', 'year released', 'release year');
  const cRating = column('rating'), cStatus = column('status'), cDate = column('date played', 'date', 'date finished');
  const cId = column('igdb', 'igdb id');
  if (!cTitle) throw new Error('This spreadsheet has no Game column. Start from backloggd-template.csv.');
  const items = [];
  for (const r of records) {
    const title = r[cTitle];
    if (!title) continue;
    const rating = toStars(r[cRating], title, warnings);
    const word = (r[cStatus] || '').toLowerCase();
    const status = BACKLOGGD_STATUS[word] || (rating !== null || r[cDate] ? 'completed' : 'planned');
    if (!Object.hasOwn(BACKLOGGD_STATUS, word)) {
      warnings.push(`"${title}": ${word ? `status "${r[cStatus]}" is not known` : 'no status'}, so it was guessed as ${status}.`);
    }
    const date = toDate(r[cDate]);
    if (r[cDate] && !date) warnings.push(`"${title}": date "${r[cDate]}" was not used. Write dates as 2024-03-02.`);
    items.push(makeItem('backloggd', 'game', title, toYear(r[cYear]), rating, status, date, r[cId] ? { igdb: r[cId] } : {}));
  }
  return { items: mergeDuplicates(items), warnings };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? all;
  const code = parseInt(hex || dec, hex ? 16 : 10);
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

// EXPERIMENTAL. Reads a games page that the person saved from their own browser.
// The page layout comes from public code, not from a real saved page.
export function importBackloggdPage(html, status = 'completed') {
  const warnings = [];
  const blocks = html.split(/<[a-z]+\b[^>]*\bclass="[^"]*\brating-hover\b[^"]*"/i).slice(1);
  const items = [];
  for (const block of blocks) {
    const text = /\bclass="[^"]*\bgame-text-centered\b[^"]*"[^>]*>([\s\S]*?)<\/(?:div|p|span|a)>/i.exec(block)?.[1];
    const title = decode((text || /<img\b[^>]*\balt="([^"]+)"/i.exec(block)?.[1] || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!title) continue;
    const starsTag = /<[a-z]+\b[^>]*\bclass="[^"]*\bstars-top\b[^"]*"[^>]*>/i.exec(block)?.[0] || '';
    const width = /width:\s*([\d.]+)%/i.exec(starsTag)?.[1];
    const id = /\bgame_id="(\d+)"/i.exec(block)?.[1];
    const stars = width ? String(Math.round(Number(width) / 10) / 2) : '';
    items.push(makeItem('backloggd', 'game', title, null, toStars(stars, title, warnings), status, null, id ? { backloggd: id } : {}));
  }
  if (!items.length) throw new Error('No games were found in this saved page. Backloggd may have changed its layout. Use the spreadsheet instead.');
  if (!items.some((i) => i.rating !== null)) warnings.push('No ratings were found in this saved page. Check that stars show under the games.');
  return { items: mergeDuplicates(items), warnings };
}

// ---------- Backloggd, files made by the browser toolkit (scores 1 to 10, 0 = unrated) ----------

const toTen = (v) => (Number(v) >= 1 && Number(v) <= 10 ? Number(v) : null);
const slugOf = (url) => /\/games\/([^/?#]+)/.exec(url || '')?.[1];

function toolkitItem(title, { rating, status, date, liked, hours, id, slug }) {
  const item = makeItem('backloggd', 'game', title, null, null, status, date, {});
  if (rating !== null) Object.assign(item, { rating, rating_min: 1, rating_max: 10 });
  if (id) item.external_ids.backloggd = String(id);
  if (slug) item.external_ids.igdb = slug;
  if (liked) item.liked = true;
  if (hours > 0) item.hours = hours;
  return item;
}

export function importBackloggdToolkitJson(list) {
  const items = [];
  for (const g of list) {
    const log = g?.game_log;
    if (!log || typeof g.name !== 'string' || !g.name.trim()) continue;
    // Backloggd reports "completed" for games that were only wishlisted, so the play flags decide first.
    const status = log.is_playing ? 'in_progress' : log.is_play ? BACKLOGGD_STATUS[log.status] || 'completed' : toTen(log.rating) !== null ? 'paused' : 'planned';   // scored but not marked played: tried and put down
    const dates = Object.values(g.playthroughs || {}).flatMap((p) => [toDate(p?.finish_date), ...(p?.play_dates || []).map((d) => toDate(d?.finish_date))]).filter(Boolean).sort();
    items.push(toolkitItem(g.name.trim(), { rating: toTen(log.rating), status, date: dates.at(-1) || null, liked: log.game_liked === true,
      hours: Number(log.total_hours || 0) + Number(log.total_minutes || 0) / 60, id: g.id }));
  }
  if (!items.length) throw new Error('No games were found in this Backloggd file.');
  return { items, warnings: [] };
}

export function importBackloggdToolkitCsv(records) {
  const yes = (v) => /^true$/i.test(v || '');
  // The CSV has no word for shelved or abandoned, so those games arrive as completed unless still in the backlog without a finish date.
  const items = records.filter((r) => r['game name']).map((r) => toolkitItem(r['game name'], {
    rating: toTen(r.rating), liked: yes(r.liked), id: r.id, slug: slugOf(r['backloggd url']), date: toDate(r['finish date']),
    status: yes(r['currently playing']) ? 'in_progress' : !yes(r.played) ? (toTen(r.rating) !== null ? 'paused' : 'planned') : yes(r['in backlog']) && !toDate(r['finish date']) ? 'paused' : 'completed',
    hours: Number(r['total hours'] || 0) + Number(r['total minutes'] || 0) / 60 }));
  return { items, warnings: [] };
}

// Same games in both files: the JSON has the overall score and the shelved and abandoned marks, the CSV has the page address that identifies the edition.
export function mergeToolkit(json, csv) {
  const byId = new Map(csv.map((i) => [i.external_ids.backloggd, i]));
  const out = json.map((i) => {
    const c = byId.get(i.external_ids.backloggd); byId.delete(i.external_ids.backloggd);
    if (!c) return i;
    const m = { ...i, date: i.date || c.date, external_ids: { ...c.external_ids, ...i.external_ids } };
    if (m.rating === null && c.rating !== null) Object.assign(m, { rating: c.rating, rating_min: 1, rating_max: 10 });
    return m;
  });
  return [...out, ...byId.values()];
}

// ---------- MyAnimeList export (.xml or .xml.gz) ----------

const MAL_STATUS = { completed: 'completed', watching: 'in_progress', reading: 'in_progress', 'on-hold': 'paused', dropped: 'dropped', 'plan to watch': 'planned', 'plan to read': 'planned' };

export function importMal(xml) {
  const items = [], warnings = [];
  for (const [, kind, body] of xml.matchAll(/<(anime|manga)>([\s\S]*?)<\/\1>/g)) {
    const get = (t) => {
      const v = new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(body)?.[1] ?? '';
      const c = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(v);
      return (c ? c[1] : decode(v)).trim();
    };
    const title = get(kind === 'anime' ? 'series_title' : 'manga_title');
    if (!title) continue;
    const word = get('my_status').toLowerCase(), rating = toTen(get('my_score'));
    if (!Object.hasOwn(MAL_STATUS, word)) warnings.push(`"${title}": status "${word}" is not known, so it was guessed as completed.`);
    const item = makeItem('myanimelist', kind === 'anime' ? 'anime' : 'book', title, null, null, MAL_STATUS[word] === 'planned' && rating !== null ? 'paused' : MAL_STATUS[word] || 'completed', toDate(get('my_finish_date')),
      { mal: get(kind === 'anime' ? 'series_animedb_id' : 'manga_mangadb_id') });
    if (rating !== null) Object.assign(item, { rating, rating_min: 1, rating_max: 10 });
    items.push(item);
  }
  if (!items.length) throw new Error('No titles were found in this MyAnimeList file.');
  return { items, warnings };
}

// ---------- Trakt export zip ----------

const TRAKT_FILE = /(?:^|\/)((?:ratings|watched)-(?:movies|shows)|lists-(?:watchlist|favorites))(?:-\d+)?\.json$/;

export function importTrakt(files) {
  const found = new Map(), warnings = [];
  const parts = Object.entries(files).map(([name, text]) => [TRAKT_FILE.exec(name)?.[1], text]).filter(([k]) => k);
  const order = ['watched-movies', 'watched-shows', 'ratings-movies', 'ratings-shows', 'lists-favorites', 'lists-watchlist'];
  parts.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  for (const [kind, text] of parts) {
    const rows = JSON.parse(text);
    if (!Array.isArray(rows)) continue;
    for (const x of rows) {
      const medium = x.movie ? 'movie' : x.show && !x.episode && !x.season ? 'show' : null, t = x.movie || x.show;
      if (!medium || !t?.title) continue;
      const ids = Object.fromEntries(['imdb', 'tmdb', 'tvdb', 'trakt'].filter((k) => t.ids?.[k]).map((k) => [k, String(t.ids[k])]));
      const key = `${medium}|${t.ids?.trakt || titleKey(t.title)}`;
      if (!found.has(key)) found.set(key, makeItem('trakt', medium, t.title, Number.isInteger(t.year) ? t.year : null, null, 'planned', null, ids));
      const i = found.get(key);
      const day = (v) => { const d = toDate(v); return d && d > '1970-01-01' ? d : null; };   // Trakt writes 1970 for "date unknown"
      if (kind.startsWith('watched')) {
        i.status = medium === 'movie' || !t.aired_episodes || x.plays >= t.aired_episodes ? 'completed' : 'in_progress';
        i.date = day(x.last_watched_at);
      } else if (kind.startsWith('ratings')) {
        if (toTen(x.rating) !== null) Object.assign(i, { rating: toTen(x.rating), rating_min: 1, rating_max: 10 });
        if (i.status === 'planned') i.status = 'completed';
        i.date ||= day(x.rated_at);
      } else if (kind === 'lists-favorites') { i.liked = true; if (i.status === 'planned') i.status = 'completed'; }
    }
  }
  if (!found.size) throw new Error('No movies or shows were found in this Trakt export.');
  return { items: [...found.values()], warnings };
}

// ---------- entry point ----------

// files: [{ name, bytes: Uint8Array }]. pageStatus: status for saved Backloggd pages.
export async function importFiles(files, { pageStatus = 'completed' } = {}) {
  const letterboxd = {};
  const results = [];
  let toolkitJson = null, toolkitCsv = null;
  for (const { name, bytes } of files) {
    if (bytes.length > MAX_FILE_BYTES) throw new Error(`"${name}" is too large to read.`);
    const text = () => new TextDecoder().decode(bytes);
    if (/\.zip$/i.test(name)) {
      const got = await readZip(bytes, (n) => letterboxdKind(n) !== null || TRAKT_FILE.test(n));
      results.push(Object.keys(got).some((n) => TRAKT_FILE.test(n)) ? importTrakt(got) : importLetterboxd(got));
    }
    else if (/\.xml\.gz$/i.test(name)) results.push(importMal(new TextDecoder().decode(await inflate(bytes, MAX_FILE_BYTES, 'gzip'))));
    else if (/\.xml$/i.test(name)) results.push(importMal(text()));
    else if (/\.json$/i.test(name)) {
      let list; try { list = JSON.parse(text()); } catch { throw new Error(`"${name}" is not a readable JSON file.`); }
      if (!Array.isArray(list) || !list.some((g) => g?.game_log)) throw new Error(`"${name}" is not a Backloggd file this importer knows.`);
      toolkitJson = [...(toolkitJson || []), ...importBackloggdToolkitJson(list).items];
    }
    else if (/\.csv$/i.test(name) && parseCsv(text()).header.includes('backloggd url')) toolkitCsv = [...(toolkitCsv || []), ...importBackloggdToolkitCsv(parseCsv(text()).records).items];
    else if (/\.html?$/i.test(name)) results.push(importBackloggdPage(text(), pageStatus));
    else if (letterboxdKind(name) && parseCsv(text()).header.includes('letterboxd uri')) letterboxd[name] = text();
    else if (/\.csv$/i.test(name)) results.push(importBackloggdCsv(text()));
    else throw new Error(`"${name}" is not a file this importer knows. Use a Letterboxd or Trakt zip, a MyAnimeList .xml.gz, a Backloggd .json or .csv, or a saved .html page.`);
  }
  if (toolkitJson || toolkitCsv) results.push({ items: mergeToolkit(toolkitJson || [], toolkitCsv || []), warnings: [] });
  if (Object.keys(letterboxd).length) results.push(importLetterboxd(letterboxd));
  return {
    data: { format: 'loggdrecs-ratings', version: 1, items: mergeDuplicates(results.flatMap((r) => r.items)) },
    warnings: results.flatMap((r) => r.warnings),
  };
}
