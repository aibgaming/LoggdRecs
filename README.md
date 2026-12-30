# LoggdRecs

Recommendations across movies, shows, anime, books and video games, learned from the ratings you already have. A rating in one medium shapes the picks in all five, and every pick shows which of your ratings led to it.

Free and open source. Early version.

## Run it

```
npm start      # serves the app folder; open the address it prints
npm test
```

There is no build step. The app is plain HTML and JavaScript. Your ratings stay in your browser unless you sign in, which keeps them in the site's database so they follow you across devices.

## Put it online

`wrangler.jsonc` serves `app/` on Cloudflare Workers, with a small Worker for sign-in and saved ratings. Connect the repository in Cloudflare under Workers & Pages, with `loggdrecs` as the Worker name, no build command and `npx wrangler deploy` as the deploy command. Sign-in and the database need a [one-time setup](docs/sign-in-setup.md).

## Bring in your ratings

The site has a [step-by-step guide](app/guide.html) for each service.

| Service | File |
|---|---|
| AniList | None: type your profile name and the public list is loaded |
| Trakt | Zip from its data export |
| MyAnimeList | Anime and manga export (`.xml.gz`) |
| Backloggd | JSON and CSV from the [Toolkittd](https://github.com/jolacdev/Toolkittd) browser extension, together |
| Letterboxd | Zip from Settings, Export your data |

`sync/` is a separate command-line tool that fetches lists from the Trakt, AniList and MyAnimeList services. It has only been tried on sample data.

## What is where

| Folder | Contents |
|---|---|
| `app/` | The web app, the recommendation engine and the title catalog. Its README explains the method and how well it does |
| `worker/` | Sign-in with Google or GitHub, and ratings saved in Cloudflare D1 |
| `importers/` | File importers and their tests |
| `sync/` | Command-line sync, and each service's terms |
| `formats/` | The common ratings format every source is turned into |

Do not commit your own exports. `.gitignore` covers the usual file names.

## Credits

The wide title list comes from [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) (CC0). LoggdRecs is not endorsed or certified by Trakt, AniList, MyAnimeList, Backloggd or Letterboxd.

Code is under the [MIT licence](LICENSE).
