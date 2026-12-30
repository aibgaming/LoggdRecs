import json,re,collections,csv,unicodedata
D=json.load(open("wd/details.json"));seq,ser=json.load(open("wd/seq.json"))
# Genre words to taste traits. The app uses the same file for titles it looks up.
RULES=json.load(open("../genre-rules.json"));R,GAME=([(re.compile(a,re.I),t) for a,t in RULES[k]] for k in ("all","game"))
ADULT=re.compile(r"hentai|eroge|erotic|pornograph|ecchi",re.I);NONFIC=re.compile(r"essay|treatise|religious|epistle|chronicle|historiograph|non-fiction|philosophy$|poem|poetry|taoist|wisdom|autobiograph|fable|reality television|talk show|game show|documentary|factual|soap opera|telenovela|educational|wrestling|party video|sports video|football video|simulation video|soundtrack",re.I)
cre={"movie":["P57"],"anime":["P57","P170"],"show":["P170"],"book":["P50"],"game":["P178"],"manga":["P50","P170"]}
ID={"P345":"imdb","P4947":"tmdb","P4983":"tmdb","P8729":"anilist","P4086":"mal","P4087":"mal","P5794":"igdb","P648":"openlibrary"}
seen=set();rows=[];st=collections.Counter();un=collections.Counter()
for f,m in [("animefilm","anime"),("animetv","anime"),("animeother","anime"),("animemal","anime"),("movie","movie"),("show","show"),("manga","book"),("book","book"),("game","game"),("gameother","game")]:
    n=json.load(open(f"wd/{f}.json"))
    for i in sorted(n,key=lambda x:-n[x]):
        d=D[i]
        if i in seen: continue
        seen.add(i)
        g=d.get("P136",[])+d.get("P921",[]);t="|".join(g)
        y=sorted(int(v[:4]) for p in ("P577","P580") for v in d.get(p,[]) if re.match(r"\d{4}-",v))
        if not y or "label" not in d or ADULT.search(t): st["dropped "+m]+=1;continue
        tags=[]
        for x in g:
            h=0
            for r,ts in (R+GAME if m=="game" else R):
                if r.search(x): h=1;[tags.append(z) for z in ts if z not in tags]
            if not h: un[x]+=1
        if f=="manga": tags=tags[:8]+["manga"]
        if not tags: st["no traits "+m]+=1;continue
        L=d["label"]; late=re.search(r"season ([2-9]|\d\d)$|part [2-9]$",L)
        L=re.sub(r",? season 1$","",L)
        c=next((d[p] for p in cre["manga" if f=="manga" else m] if p in d),[]);c=[x for x in dict.fromkeys(c) if not x.startswith("http")]
        rec=int(not late and len(tags)>=(2 if m in("game","anime") else 3) and (i not in seq or "Feature Films" in ser.get(i,"")) and not NONFIC.search(t) and y[0]>=(1800 if m=="book" else 1920) and bool(c))
        ids=";".join(dict.fromkeys(ID[p]+":"+"|".join(d[p][:12]) for p in ID if p in d and p!=("P4086" if f=="manga" else "P4087")));ids+=";wikidata:"+i
        rows.append([m,L,y[0]," and ".join(c[:2])," ".join(tags[:9]),("" if "Feature Films" in ser.get(i,"") else ser.get(i,"")),rec,ids.strip(";"),n[i]]);st[m]+=1;st["rec "+m]+=rec
with open("../titles.csv","w",newline="") as o:
    w=csv.writer(o,lineterminator="\n");w.writerow("medium,title,year,creator,traits,series,recommend,ids,known".split(","));w.writerows(rows)
print(dict(st));print("unmapped",un.most_common(40))
