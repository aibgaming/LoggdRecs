# Import from Letterboxd, Backloggd, Trakt and MyAnimeList

29 December 2026: also reads the Trakt export zip, MyAnimeList `.xml.gz` files, and the Backloggd toolkit's JSON and CSV. All three were run on one person's real files. In the toolkit JSON, trust `is_play` before `status`: wishlisted games also say completed. `game_log.rating` is the overall score; the CSV holds the playthrough score. A title scored but not marked played (or marked plan to read) is imported as paused.

First version, 22 December 2026. Open `import.html` in a desktop browser, choose your files, check the table, and press **Save for LoggdRecs**. Your files are read in the browser and are not sent anywhere. The saved file follows `formats/ratings-format.md`.

## Your Letterboxd data

1. Sign in at letterboxd.com in a desktop browser. The app has no export.
2. Open **Settings**, find **Export your data** (under the Data or Import & Export tab), and download the zip.
3. Choose that zip in `import.html`. If your computer unpacked it, choose `ratings.csv`, `watched.csv`, `diary.csv` and `watchlist.csv` together instead.

To update later, export again.

## Your Backloggd data

Backloggd has no export of its own, so pick one:

- **Browser toolkit files (tested on real data).** Choose the JSON and CSV together.
- **Spreadsheet (tested on samples).** Fill in `backloggd-template.csv`. Only Game is required. Rating is 0.5 to 5. Status is Completed, Played, Retired, Mastered, Playing, Shelved, Abandoned, Backlog or Wishlist. Dates look like 2024-03-02. Save it as CSV.
- **Saved pages (experimental).** Open your own Games page on Backloggd, save it from the browser as a web page (Ctrl+S or Cmd+S), and repeat for each page of the list. Choose the .html files in `import.html` and say whether they are played, playing or backlog. Import one kind at a time. No year or date comes through.
- **Ask Backloggd for a copy.** Its privacy policy lets California residents ask to know what it holds, and names EDPO for GDPR requests: https://backloggd.com/contact/

## What each site allows (checked 22 December 2026)

| | Letterboxd | Backloggd |
|---|---|---|
| API | By request only. The page says it is not granting access for recommendation or personal projects | None found. Third-party developers also report none |
| Export | Yes, CSV files in a zip | No. "Exporting" (CSV) is an open suggestion on the roadmap, with no date |
| Feed | RSS of new diary entries, reviews and lists. Not used here | None found |
| Terms | Section 6.11 bans robots and scrapers. Section 6.8 allows exporting your own content | "You agree to access the Website through the interface we provide" |
| Route used | Your own export zip | Your own spreadsheet or saved pages |

Sources: https://letterboxd.com/api-beta/, https://letterboxd.com/about/, https://letterboxd.com/legal/terms-of-use/, https://backloggd.com/roadmap/, https://backloggd.com/about/terms-of-service/, https://backloggd.com/about/privacy/

## Guesses to confirm

- Letterboxd column names were not confirmed on an official page. They need checking with a real export.
- The saved Backloggd page layout comes from someone else's public code. It has never been tried on a real page.
- Saving your own pages by hand is taken to fit Backloggd's terms, because you use its normal interface. This is a reading, not legal advice.
- Backloggd Played and Retired count as completed. Shelved counts as paused.
- With no status, a game with a rating or date counts as completed, otherwise as planned.
- All Letterboxd titles are written as movies, as the format note says. Anime films and miniseries need correcting by the app.

## Rules in the code

- The rating in `ratings.csv` wins over older diary ratings. The date is the latest diary date, otherwise the day you rated the film. A film you only marked as watched has no date.
- Diary links point to a diary entry, not a film, so diary rows are matched by name and year. If you have two films with the same name and year, their diary dates are left out and you are told.
- Reviews, likes, lists and deleted entries are not read.

## For the app

`import.js` has no dependencies: `const { data, warnings } = await importFiles([{ name, bytes }], { pageStatus })`. Run `npm test` to test it, and `npm run build` to rebuild `import.html` after a change. `python3 make-samples.py` rewrites the made-up sample files.
