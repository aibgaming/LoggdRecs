# LoggdRecs

Recommendations across movies, shows, anime, books and video games, learned from the ratings you already have. A rating in one medium shapes the picks in all five, and every pick shows which of your ratings led to it.

**Use it now: <https://loggdrecs.autri12.workers.dev>**

Free and open source. No account needed.

## Status

The app is live and in early use. It is hosted on Cloudflare's free plan, and the site is updated from the `main` branch. For now it is limited to 20 accounts. The recommendations and imports also work without an account, with ratings kept in your browser.

| Page | What you can do there |
|---|---|
| [Home](https://loggdrecs.autri12.workers.dev/) | See the top pick in each medium and the full list behind it, with the ratings that decided each pick. Rate a title, hide it, or show only what is new to you or already on your list |
| [Ratings](https://loggdrecs.autri12.workers.dev/ratings) | Import your ratings, search for a title to rate, and change or remove ratings |
| [Tweaking](https://loggdrecs.autri12.workers.dev/tweaking) | See what your ratings say about your taste, and set how much one medium shapes the others |
| [Login](https://loggdrecs.autri12.workers.dev/login) | Sign in with Google or GitHub to have your ratings on every device, or delete your account |

New visitors see made-up sample ratings until they remove them.

Known limits:

- The catalog has about 11,700 titles, mostly well-known ones. Manga is listed under books.
- Most titles get their traits from Wikidata genres, which are coarse and sometimes wrong. After an import, the app can look up genres for titles it does not know.
- Accuracy has been checked against one person's ratings only. The [app README](app/README.md) has the method and results.
- Covers are drawings, not real artwork.

## Bring in your ratings

The site has a [step-by-step guide](https://loggdrecs.autri12.workers.dev/guide.html) for each service. Files are read in your browser.

| Service | File |
|---|---|
| AniList | None: type your profile name and the public list is loaded |
| Trakt | Zip from its data export |
| MyAnimeList | Anime and manga export (`.xml.gz`) |
| Backloggd | JSON and CSV from the [Toolkittd](https://github.com/jolacdev/Toolkittd) browser extension, together |
| Letterboxd | Zip from Settings, Export your data |

`sync/` is a separate command-line tool that fetches lists from the Trakt, AniList and MyAnimeList services. It has only been tried on sample data.

## Privacy

No adverts and no tracking. Ratings stay in your browser unless you sign in, which saves them in the site's database. Your email address is not asked for, and deleting your account erases what is saved. Details are on the [privacy page](https://loggdrecs.autri12.workers.dev/privacy.html).

## Run it yourself

You need Node 22.13 or later. There is no build step: the app is plain HTML and JavaScript.

```
npm start      # serves the app folder without sign-in; open the address it prints
npm run dev    # also runs sign-in and a local database
npm test
```

To host your own copy, connect the repository in Cloudflare under Workers & Pages, with `loggdrecs` as the Worker name, no build command and `npx wrangler deploy` as the deploy command. Then follow the [one-time setup](docs/sign-in-setup.md) for the database and sign-in, which also covers local sign-in.

## What is where

| Folder | Contents |
|---|---|
| `app/` | The website's pages, the recommendation engine and the title catalog. Its README explains the method and how well it does |
| `worker/` | Sign-in with Google or GitHub, and ratings saved in Cloudflare D1 |
| `importers/` | File importers and their tests |
| `sync/` | Command-line sync, and each service's terms |
| `docs/` | Setup steps for sign-in and the database |
| `formats/` | The common ratings format every source is turned into |

Do not commit your own exports. `.gitignore` covers the usual file names.

## Credits

The wide title list comes from [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) (CC0). LoggdRecs is not endorsed or certified by Trakt, AniList, MyAnimeList, Backloggd or Letterboxd.

Code is under the [MIT licence](LICENSE).
