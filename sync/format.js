// Shared pieces of the common ratings format (see ../formats/ratings-format.md).
// Fields that start with "_" are working notes for merging. toFile() removes them.
export const norm = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, 'and').replace(/^(the|a|an) /, '').replace(/[^\p{L}\p{N}]+/gu, '');

export function altTitles(title, names) {
  const seen = new Set([title]);
  return names.filter((n) => typeof n === 'string' && n.trim() && !seen.has(n) && seen.add(n));
}

export function ids(map) {
  const out = {};
  for (const [k, v] of Object.entries(map)) if (v !== null && v !== undefined && v !== '' && v !== 0) out[k] = String(v);
  return out;
}

export const yearOf = (v) => {
  const y = Number(String(v ?? '').slice(0, 4));
  return y > 1000 ? y : null;
};

// Only a full, plausible date counts. Partial dates ("2013-04") and 1970 placeholders become null.
export const dayOf = (v) => {
  const d = String(v ?? '').slice(0, 10);
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d) && d > '1970-01-01' ? d : null;
};

export function toFile(records) {
  const items = records.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_'))));
  return { format: 'loggdrecs-ratings', version: 1, items };
}
