// The browser side of sign-in and saved ratings. The server side is worker/index.mjs.
// Without a server (npm start, or any static host) open() returns null and ratings stay in this browser.
(() => {
const bytes = (s) => new TextEncoder().encode(s).length;
const WHY = { cancelled: "Sign-in was cancelled.", expired: "That sign-in took too long or began in another tab. Try again.", failed: "Sign-in did not work. Try again.", off: "That sign-in is not set up yet.", full: "All places are taken for now, so no new account was made. Your ratings still work in this browser." };

async function call(path, init) {
  const r = await fetch("/api/" + path, { signal: AbortSignal.timeout(20000), ...init });
  if (!(r.headers.get("content-type") || "").includes("json")) return null;           // a static host, no server
  const j = await r.json();
  if (!r.ok) throw Object.assign(Error(j.error || "The server did not answer."), { status: r.status });
  return j;
}

// Ratings made in this browser before signing in, against those in the account. Returns the rows to write.
// The account wins unless the browser has a score it lacks, or a different one that is as new or newer.
function merge(account, local) {
  const out = {};
  for (const id in local) {
    const l = local[id], a = account[id];
    if (!a) { out[id] = l; continue; }
    if (l.removed || a.ten === l.ten && a.status === l.status) continue;
    const newer = a.removed || (a.ten == null) !== (l.ten == null) ? l.ten != null || a.removed : (l.date || "") >= (a.date || "");
    if (!newer) continue;
    const keep = (k) => l[k]?.length ? l[k] : a[k] || [];
    out[id] = { ...a, ...l, genres: keep("genres"), alt_titles: keep("alt_titles"), external_ids: { ...a.external_ids, ...l.external_ids } };
    delete out[id].removed;
  }
  return out;
}

// Rows over the server's 4 KB limit lose extra names and genres rather than being refused.
const fit = (r) => bytes(JSON.stringify(r)) <= 4000 ? r : { ...r, alt_titles: (r.alt_titles || []).slice(0, 3), genres: (r.genres || []).slice(0, 25) };

async function open() {
  const me = await call("me");
  if (!me) return null;
  if (!me.user) return { user: null, providers: me.providers };
  const acct = { user: me.user, rev: me.rev, settings: me.settings,
    async rows() { const got = {}; let after = ""; do { const p = await call("ratings?after=" + encodeURIComponent(after)); p.rows.forEach((r) => got[r.id] = r); after = p.next; } while (after); return got; },
    // rows: { id: row, or null to delete }. Returns true if another device has also saved since this page last looked.
    async save(rows, settings) {
      const ids = Object.keys(rows); let others = false;
      for (let i = 0; i === 0 || i < ids.length; i += 200) {
        const part = ids.slice(i, i + 200);
        const body = JSON.stringify({ set: part.filter((k) => rows[k]).map((k) => fit(rows[k])), del: part.filter((k) => !rows[k]), ...(settings && !i ? { settings } : {}) });
        const r = await call("ratings", { method: "PUT", headers: { "content-type": "application/json" }, body, keepalive: bytes(body) < 60000 });   // keepalive: finishes even if the page closes
        if (r.rev !== acct.rev + 1) others = true;
        acct.rev = r.rev;
      }
      return others;
    },
    // Has another device saved something? Takes in its settings too.
    async changed() { const m = await call("me"); if (!m?.user) throw Object.assign(Error("You are signed out."), { status: 401 }); const news = m.rev !== acct.rev; acct.rev = m.rev; acct.settings = m.settings; return news; },
  };
  return acct;
}

const G = `<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;
const H = `<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>`;
const LABEL = { google: "Google", github: "GitHub" }, ICON = { google: G, github: H };

// settle(): saves what is pending and says whether everything is safe in the account.
function show(acct, settle) {
  const box = document.getElementById("account"), why = new URLSearchParams(location.search).get("signin");
  if (why) history.replaceState(null, "", location.pathname);
  box.replaceChildren(); if (!acct) return;
  const note = document.createElement("p"); note.className = "small"; note.setAttribute("role", "status"); note.textContent = WHY[why] || "";
  const row = document.createElement("div"); row.className = "row";
  if (acct.user) {
    const who = document.createElement("span"); who.textContent = `Signed in with ${LABEL[acct.user.provider]} as ${acct.user.name}`;
    const button = (text, act) => { const b = document.createElement("button"); b.textContent = text; b.onclick = async () => { b.disabled = true; try { await act(b); } catch (e) { note.textContent = e.message; } b.disabled = false; }; return b; };
    let sure = false;
    row.append(who, button("Sign out", async () => {
      if (!await settle()) throw Error("Your latest changes are not saved yet, so you are still signed in. Try again in a moment.");
      await call("signout", { method: "POST" }); location.reload();
    }), button("Delete account", async (b) => {
      if (!sure) { sure = true; b.textContent = "Yes, delete it all"; note.textContent = "This removes your account and every rating saved in it, for good. Use Copy ratings first if you want to keep them."; return; }
      await call("me", { method: "DELETE" }); location.reload();
    }));
  } else if (acct.providers.length) {
    for (const p of acct.providers) { const a = document.createElement("a"); a.className = "signin"; a.href = `/api/auth/${p}/start`; a.innerHTML = ICON[p]; a.append(`Sign in with ${LABEL[p]}`); row.append(a); }
    const s = document.createElement("small"); s.className = "soft"; s.innerHTML = `Keeps your ratings on every device. The ratings in this browser move to your account.${acct.providers.length > 1 ? " Google and GitHub make separate accounts, so use the same one each time." : ""} <a href="privacy.html">Privacy</a>`; row.append(s);
  }
  if (note.textContent || acct.user) row.append(note);
  box.append(row);
}
globalThis.LR_ACCOUNT = { open, merge, show };
})();
