# LoggdRecs common ratings format, version 1

Every importer (Trakt, Letterboxd, AniList, MyAnimeList, Backloggd, manual) outputs this.
The app reads a UTF-8 JSON file: `{"format":"loggdrecs-ratings","version":1,"items":[ ... ]}`

| Field | Required | Meaning |
|---|---|---|
| `title` | yes | Title as the source gives it |
| `medium` | yes | `movie`, `show`, `anime`, `book` or `game` |
| `year` | strongly wanted | First release year (number). Used to tell same-named titles apart |
| `rating` | no | The number the person gave, unchanged, in the source's scale. `null` if unrated. Never 0 for unrated |
| `rating_min`, `rating_max` | with `rating` | The source's scale, e.g. 0.5 and 5 |
| `status` | yes | `planned`, `in_progress`, `completed`, `paused`, `dropped` |
| `date` | no | `YYYY-MM-DD`, when finished or rated. `null` if unknown; do not use the import date |
| `source` | yes | `trakt`, `letterboxd`, `anilist`, `myanimelist`, `backloggd`, `manual` or `sample` |
| `external_ids` | yes, may be `{}` | Text values. `igdb` is the name in the page address, such as `elden-ring`. Keys: `imdb`, `tmdb`, `tvdb`, `trakt`, `letterboxd`, `anilist`, `mal`, `igdb`, `backloggd`, `isbn13`, `openlibrary`, `wikidata` |
| `alt_titles` | no | Other names (English, romaji) |
| `genres` | no | Genre names from the source. Lets the app learn from a title that is not in its catalog |
| `series` | no | Franchise name, so many entries of one series do not count many times |
| `liked` | no | `true` if the person marked it as liked or a favourite |
| `hours` | no | Hours played. Kept, not used in scoring |

## Rules

- **Scale.** The app converts to 10 points with `rating / rating_max * 10`. Letterboxd 4.5 of 5 becomes 9.
- **Unrated.** MyAnimeList and AniList use score 0 for "not scored": write `null`.
- **Anime.** Anime films and series are both `anime`, whichever service they come from. An importer that cannot tell (Letterboxd, Trakt) writes `movie` or `show`; the app corrects it when it knows the title.
- **Manga.** Written as `book`. (A guess at what is wanted; easy to change.)
- **Seasons.** One record per show. If only seasons are rated, use their average.
- **Duplicates.** Same external id, or same medium, title and year within 1. Keep the record with a rating, then the latest date, and merge `external_ids`.
- **Private data.** No sign-in tokens, email addresses or review text.

## Example

```json
{"format":"loggdrecs-ratings","version":1,"items":[
 {"title":"Arrival","medium":"movie","year":2016,"rating":4.5,"rating_min":0.5,"rating_max":5,
  "status":"completed","date":"2024-03-02","source":"sample","external_ids":{"imdb":"tt2543164"},"genres":["Science Fiction","Drama"]}
]}
```
