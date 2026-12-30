# LoggdRecs app (first version 22 December 2026, tuned on one person's real ratings 29 December 2026)

Plain HTML and JavaScript, no build step. It works from any static web host that answers `/ratings`, `/tweaking` and `/login` with `index.html` (`serve.json` does this for `npm start`), with ratings kept in the browser. With `worker/` behind it, people can sign in and keep ratings in an account. The engine has no page code in it, so it can move to a server unchanged when live lookups are added.

| File | What it does |
|---|---|
| `engine.js` | Scoring and reasons |
| `catalog.js` | 388 hand-written titles with taste traits: 40 per medium, plus games added to cover a real library |
| `titles.csv` | About 11,300 titles from Wikidata (CC0), manga filed under books, with traits mapped from genres, and ids on other services |
| `build-titles/` | Scripts that rebuild `titles.csv`: run 1 to 4 in that folder after `mkdir wd` |
| `lookup.js`, `genre-rules.json` | Finds genres for imported titles the catalog does not know, from AniList (anime, manga) and Wikidata (the rest). Runs in the browser, needs no server or key, sends only title ids |
| `anilist.js` | Loads a public AniList list from a profile name, in the browser, with genres, tags and series in one go |
| `guide.html` | How to export from each service and import here |
| `sample.js` | Made-up ratings for an invented person |
| `index.html`, `pages.js` | The header and the Home, Ratings, Tweaking and Login pages, which share one loaded app |
| `app.js` | Picks, ratings, saving and import |
| `site.css` | Colours, type and header, shared with `guide.html` and `privacy.html` |
| `account.js`, `privacy.html` | The header button, login page, saving to the account, and what is kept |
| `importer.js` | Copy of `importers/letterboxd-backloggd/import.js`. Copy again after a change there |
| `test.js` | `node test.js` (18 checks), `node --test lookup.test.js` (4), `node --test anilist.test.js` (5); `node test.js show` prints the sample picks |

## Method

1. Each rating becomes a signal from -1 to 1, measured against the person's own average **in that medium**, and scaled by how widely they spread their scores. A like adds 0.15.
2. A series of n entries counts as about the square root of n, so 40 Pokémon games do not outvote everything else. Watchlist, wishlist and backlog titles count as a mild 0.2, but never towards themselves.
3. Signals are averaged per trait. Traits with little evidence are pulled towards zero.
4. A title's score is the sum over its traits, with rare traits counting more. Ratings from other media count 80% by default.
5. Each score splits exactly into shares per past rating, so the shown reason is the real one.
6. Order: score, a small nudge for widely known titles, and a penalty for being too like the picks above or in the same series.
7. Titles seen under another name, season or edition are left out. Later game entries in a series the person plays may be suggested.

A title that was scored but is marked not played or plan to read counts as started and put down: the score is used and the title is not suggested.

## Check on real ratings (29 December 2026)

Hide one rated title and its whole series, predict it from the rest, then ask: of two titles scored differently, how often is the better one ranked higher? Guessing gets 50%.

| | Rated titles | Old settings, wide list's genres only | Now | Now, without other media |
|---|---|---|---|---|
| Anime | 311 | 61% | 69% | 70% |
| Games | 138 | 60% (102 titles) | 68% | 65% |
| Movies | 20 | 68% (16 titles) | 70% | 57% |
| Manga | 22 | 63% | 73% | 67% |

Most of the anime gain comes from AniList's finer genres and tags on the rated titles (old settings with those genres: 68%). Those tags were fetched once for that person's own titles only and travel with their ratings file, because AniList bars mass collection. An import of the raw files finds traits for 405 of 850 titles. After the app's genre lookup it is 814.

One person, and settings were picked on the same ratings, so expect a little less on new ones. Games are uncertain by about 7 points either way; movies and manga by far more.

Backloggd JSON against CSV, same 135 games: 67.0% against 68.3%, no real difference. Hours played did not help. Use the JSON for the right overall score and the shelved and abandoned marks, plus the CSV for page addresses that identify the edition (235 of 264 matched to Wikidata that way).

## Catalog sources for the live version (checked 22 December 2026)

| Source | For | Position |
|---|---|---|
| Wikidata | All five, ids across services | Structured data is CC0, free for any use. Used for the wide title list. Genres are coarser than the hand-written traits |
| Open Library | Books | Free. 1 request a second, 3 with an identified app. No bulk download by API; monthly data files exist |
| AniList | Anime | Free under $150 revenue a month. No mass collection or competing services. 30 requests a minute at present, normally 90 |
| IGDB | Games | Free for non-commercial use. Needs a Twitch developer app. 4 requests a second. Refuses calls from a browser, so it needs a server |
| TMDB | Movies, shows | Free for non-commercial use with credit. A third party's summary says the terms ban use with machine-learning or AI apps and cap caching at 6 months. The official terms page could not be read here. Do not rely on it until that is settled |

Pages: https://www.wikidata.org/wiki/Wikidata:Licensing, https://openlibrary.org/developers/api, https://anilist.gitbook.io/anilist-apiv2-docs/docs/guide/terms-of-use, https://docs.anilist.co/guide/rate-limiting, https://api-docs.igdb.com/, https://developer.themoviedb.org/docs/faq, https://www.themoviedb.org/api-terms-of-use, https://github.com/alp82/goodwatch-monorepo/issues/609
