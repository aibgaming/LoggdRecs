// The header and the pages of index.html. Home, Ratings, Tweaking and Login each have an address, but share one loaded
// app, so moving between them keeps unsaved changes, Undo and the title list. guide.html and privacy.html are separate files.
(() => {
const PAGES = { "/": ["home", "LoggdRecs"], "/ratings": ["ratings", "Ratings · LoggdRecs"], "/tweaking": ["tweaking", "Tweaking · LoggdRecs"], "/login": ["login", "Login · LoggdRecs"] };
const root = document.documentElement, single = root.hasAttribute("data-app");
if (!single) return;
const clean = (p) => p.replace(/(.)\/$/, "$1");

function show() {
  const [page, title] = PAGES[clean(location.pathname)] || PAGES["/"];
  root.dataset.page = page; document.title = title;
  document.querySelectorAll(".top nav a").forEach((a) => a.dataset.to === page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
}
if (location.hash === "#import" && clean(location.pathname) === "/") history.replaceState(null, "", "/ratings#import");   // where the import used to be
show();
document.addEventListener("DOMContentLoaded", show);
addEventListener("popstate", show);
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin || !PAGES[a.pathname]) return;
  e.preventDefault();
  if (a.pathname !== clean(location.pathname)) history.pushState(null, "", a.pathname);
  show(); scrollTo(0, 0);
  document.querySelector(`[data-view="${root.dataset.page}"] h1`)?.focus({ preventScroll: true });
});
})();
