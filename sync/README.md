# LoggdRecs sync: Trakt, AniList and MyAnimeList

Downloads your lists and ratings, merges duplicates, and writes one `loggdrecs-ratings.json` for the app
(format: `../formats/ratings-format.md`). It runs on your own computer, only reads, and never changes your accounts.

**Tested:** 14 tests on made-up accounts and simulated replies.
**Not tested:** any real account or live service. The first real run may turn up differences.

## Connect your accounts

You need [Node.js](https://nodejs.org) 20 or newer. Unzip, then open a terminal in the `sync` folder.
Try it without any account first: `node sync.js --sample`

### 1. AniList: nothing to register
Your list must be public.

    node sync.js --anilist YOUR_NAME

### 2. MyAnimeList: get a Client ID
1. Make sure your anime and manga lists are public.
2. Sign in, open <https://myanimelist.net/apiconfig>, choose **Create ID**, and read and accept their API agreement.
   Describe it as a personal, non-commercial tool.
3. Copy the **Client ID**. The secret is not needed.

### 3. Trakt: get a Client ID
1. Open <https://developer.trakt.tv/apps>, connect a verified GitHub account (Trakt requires one), and create an app.
   A Development app is enough: it covers you and up to 16 people you invite.
2. Use `http://localhost` as the redirect address. Copy the **Client ID**. No secret is needed.
3. On the first run the tool shows a code to enter on Trakt's own site. The sign-in is then saved in
   `.loggdrecs/trakt.json` in your home folder. Keep that file private. Delete it to sign out here.

### 4. Run everything
Mac or Linux:

    export MAL_CLIENT_ID=paste-here TRAKT_CLIENT_ID=paste-here
    node sync.js --anilist YOUR_NAME --mal YOUR_NAME --trakt

Windows PowerShell:

    $env:MAL_CLIENT_ID="paste-here"; $env:TRAKT_CLIENT_ID="paste-here"
    node sync.js --anilist YOUR_NAME --mal YOUR_NAME --trakt

Name every service you want each time: each run replaces the file. If one service fails, nothing is written.
Do not paste Client IDs, passwords or `trakt.json` into chat.

## How duplicates are merged
- AniList gives the MyAnimeList id of each title, so those match exactly.
- Otherwise: same medium, same title (or alternative title), year within 1, and no clashing ids. These are listed after each run for you to check.
- The rated record wins, then the later date, then the latest edit. Scores 1 or more points apart (out of 10) are listed.

## Guesses, easy to change
- Watching again counts as `completed`.
- Trakt: rated but never marked watched counts as `completed`. If only seasons are rated, it is `in_progress` with their average score.
- Trakt: a show is `completed` once every aired episode is watched, specials aside, even if more are coming.
- Trakt: a show hidden from progress counts as `dropped`, unless you finished it.
- Trakt titles with the genre "anime" are filed as `anime`. Trakt has one entry per show and AniList one per season, so later seasons stay separate.
- Single-episode ratings are left out. Adult titles are included.
- MyAnimeList publishes no request limit, so the tool makes one call a second.

## What each service says (checked 22 December 2026)

| | Trakt | AniList | MyAnimeList |
|---|---|---|---|
| Sign-in | Code entered on their site. Lasts 7 days, renews itself | None for public lists | Client ID only for public lists |
| Limit | 500 reads per 5 minutes | 90 a minute, temporarily 30 | Not published |
| Score | 1 to 10 | The scale you chose | 1 to 10 |
| Dates | Watched and rated | Finished, if you entered it | Finished, if you entered it |
| Making money | Allowed | Free under $150 a month, then a licence | Needs written permission |
| Recommendations | Explicitly allowed | Not mentioned. Competing list trackers are not allowed | Not mentioned |

**Before LoggdRecs is offered to other people:**
- MyAnimeList's agreement bars keeping users' personal information on your server. Whether a list counts is unclear, so keep that data in the person's browser or ask MyAnimeList. It also requires a privacy policy, and bars combining its API with software it has not authorised in writing, which is broad enough to be worth asking about.
- Trakt requires a Production app, a privacy policy, and the notice "LoggdRecs uses Trakt but is not endorsed or certified by Trakt". Unused Trakt apps are deleted after 30 days.

Sources: [Trakt sign-in](https://developer.trakt.tv/docs/authentication-oauth), [limits](https://developer.trakt.tv/docs/rate-limiting), [creating an app](https://developer.trakt.tv/docs/create-an-app), [use policy](https://developer.trakt.tv/docs/api-use-policy), [API source](https://github.com/trakt/trakt-api) · AniList [limits](https://docs.anilist.co/guide/rate-limiting), [terms](https://anilist.gitbook.io/anilist-apiv2-docs/docs/guide/terms-of-use), [lists](https://anilist.gitbook.io/anilist-apiv2-docs/docs/guide/graphql/queries/media-list) · MyAnimeList [API](https://myanimelist.net/apiconfig/references/api/v2), [agreement](https://myanimelist.net/static/apiagreement.html).
MyAnimeList's reference does not show a list reply, so those field names come from its editing docs and a [community library](https://pkg.go.dev/github.com/nstratos/go-myanimelist/mal).
