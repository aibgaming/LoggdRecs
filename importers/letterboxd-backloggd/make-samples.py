"""Writes made-up sample files. No real person's data. Film links are fake."""
import zipfile, pathlib
d = pathlib.Path(__file__).parent / "samples"
F = "https://boxd.it/SAMPLE-"
lb = {
"ratings.csv": f"""Date,Name,Year,Letterboxd URI,Rating
2024-03-03,Arrival,2016,{F}f1,4.5
2023-01-10,"Crouching Tiger, Hidden Dragon",2000,{F}f2,4
2022-05-05,Swan Song,2021,{F}f3,3
2022-05-06,Swan Song,2021,{F}f4,2.5
2024-06-01,Spirited Away,2001,{F}f5,5
""",
"watched.csv": f"""Date,Name,Year,Letterboxd URI
2024-03-03,Arrival,2016,{F}f1
2023-01-10,"Crouching Tiger, Hidden Dragon",2000,{F}f2
2022-05-05,Swan Song,2021,{F}f3
2022-05-06,Swan Song,2021,{F}f4
2024-06-01,Spirited Away,2001,{F}f5
2021-08-08,Paddington 2,2017,{F}f6
""",
"diary.csv": f"""Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2024-03-03,Arrival,2016,{F}d1,4,,,2020-01-01
2024-03-03,Arrival,2016,{F}d2,4.5,Yes,"sci-fi, rewatch",2024-03-02
2022-05-05,Swan Song,2021,{F}d3,3,,,2022-05-04
""",
"watchlist.csv": f"""Date,Name,Year,Letterboxd URI
2024-07-01,Stalker,1979,{F}f7
2024-07-02,Arrival,2016,{F}f1
""",
"reviews.csv": f'''Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date
2024-03-03,Arrival,2016,{F}d2,4.5,Yes,"SAMPLE private review
over two lines, with ""quotes""",,2024-03-02
''',
"deleted/diary.csv": f"""Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2020-01-01,SAMPLE Deleted Film,1999,{F}x1,1,,,2020-01-01
""",
"likes/films.csv": f"""Date,Name,Year,Letterboxd URI
2024-03-03,Arrival,2016,{F}f1
""",
}
with zipfile.ZipFile(d / "SAMPLE-letterboxd-export.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for n, t in lb.items():
        z.writestr(n, t)
(d / "SAMPLE-backloggd.csv").write_text("""Game,Year Released,Rating,Status,Date Played
Hades,2020,5,Completed,2023-11-02
"Papers, Please",2013,4.5,Played,
Elden Ring,2022,,Playing,
Hollow Knight,2017,3.5,Shelved,2022-02-10
Anthem,2019,1,Abandoned,
Outer Wilds,2019,,Backlog,
Celeste,2018,9,Completed,03/02/2024
Tetris,1984,4,,
""", encoding="utf-8")
def card(i, t, w):
    return f'<div class="col-2 rating-hover"><div class="card game-cover" game_id="{i}"><img alt="{t}"><div class="game-text-centered"> {t} </div></div><div class="star-ratings"><div class="stars-top" style="width:{w}%"></div></div></div>\n'
(d / "SAMPLE-backloggd-saved-page.html").write_text("<!-- SAMPLE: made-up page, layout inferred from public code --><html><body>\n"
    + card(900001, "Hades", 100) + card(900002, "Ratchet &amp; Clank", 70) + card(900003, "Journey", 0) + "</body></html>", encoding="utf-8")
(d.parent / "backloggd-template.csv").write_text("Game,Year Released,Rating,Status,Date Played\n", encoding="utf-8")
