// One polite HTTP helper for all three services: spacing between calls, retries, readable errors.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const USER_AGENT = 'LoggdRecs-Sync/0.1';

export class SyncError extends Error {}

export function makeClient({ name, gapMs, fetch = globalThis.fetch, wait = sleep, retries = 4 }) {
  let last = 0;
  return async function request(url, { method = 'GET', headers = {}, body, okStatuses = [] } = {}) {
    for (let attempt = 0; ; attempt++) {
      const pause = last + gapMs - Date.now();
      if (pause > 0) await wait(pause);
      last = Date.now();
      let res;
      try {
        res = await fetch(url, {
          method, body, headers: { Accept: 'application/json', 'User-Agent': USER_AGENT, ...headers },
          redirect: 'error', // never forward a key or token to another address
          signal: AbortSignal.timeout(60_000),
        });
      } catch (e) {
        if (attempt < retries && method === 'GET') { await wait(1000 * 2 ** attempt); continue; }
        throw new SyncError(`${name}: could not connect (${e.cause?.code || e.message}).`);
      }
      const status = res.status;
      if ((status === 429 || status >= 500) && !okStatuses.includes(status) && attempt < retries) {
        const asked = Number(res.headers.get('retry-after'));
        await wait(asked > 0 ? (asked + 1) * 1000 : Math.min(60_000, 2000 * 2 ** attempt) + Math.random() * 500);
        continue;
      }
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch { /* reported below */ }
      if (!res.ok && !okStatuses.includes(status)) {
        const detail = json?.errors?.[0]?.message || json?.error_description || json?.message || json?.error || '';
        const err = new SyncError(`${name}: request failed with status ${status}${detail ? ` (${detail})` : ''}.`);
        err.status = status;
        throw err;
      }
      if (res.ok && json === null && text) throw new SyncError(`${name}: the reply was not JSON.`);
      return { status, json, headers: res.headers };
    }
  };
}
