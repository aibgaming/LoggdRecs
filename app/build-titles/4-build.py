import json,re,collections,csv,unicodedata
D=json.load(open("wd/details.json"));seq,ser=json.load(open("wd/seq.json"))
R=[(r"science[ -]fiction|mecha|sci-fi|space opera|cloning",["scifi"]),(r"fantasy|isekai|magical girl|sword and sorcery|fairy tale",["fantasy"]),(r"horror|slasher|splatter|zombie|vampire|monster film|ghost",["horror"]),
(r"mystery|whodunit",["mystery"]),(r"thriller|suspense|spy|espionage",["thriller"]),(r"romance|romantic|love",["romance"]),(r"comedy|sitcom|parody|slapstick|humor",["funny"]),(r"\bdrama|melodrama|tragedy|soap opera|telenovela",["drama"]),
(r"\baction|shooter|martial arts|hack and slash|beat 'em up|fighting|soulslike|run and gun",["action"]),(r"adventure|treasure hunt|swashbuckler|pirate|picaresque|metroidvania",["adventure"]),(r"historical|period|biograph|sword-and-sandal|history",["historical"]),
(r"crime|gangster|mafia|heist|prison|serial (killer|murder)|police|noir",["crime"]),(r"superhero|superpower",["superhero"]),(r"western",["western"]),(r"\bwar\b|world war|wargame|military|holocaust|vietnam war",["war"]),
(r"sport|football|racing|boxing|spokon|basketball",["sports"]),(r"\bmusical|jukebox",["musical"]),(r"\bmusic\b|musician|idol|orchestra|\bband\b|singer|jazz|\bdrummer",["music"]),(r"slice of life|life simulation|cute girls",["slice","cozy"]),
(r"bildungsroman|coming-of-age|teen|school|adolescen|youth series|developmental novel",["coming-of-age"]),(r"family saga|dysfunctional family|parent.child|sibling|^family$|motherhood|fatherhood",["family"]),
(r"friendship|buddy|human bonding",["friendship"]),(r"solitude|loneliness",["loneliness"]),(r"politic|totalitarian|communis|legal drama|regicide",["politics"]),(r"philosoph|moral|ethic|trial film|vigilante|guilt",["morality"]),
(r"revenge",["revenge"]),(r"surviv|disaster",["survival"]),(r"social class|poverty|social fiction|class conflict",["class"]),(r"hacking|surveillance|internet|virtual reality",["tech"]),(r"artificial intelligence|android|rogue ai|ai takeover|robot",["ai"]),
(r"time[ -]travel|time loop",["time"]),(r"amnesia|memory",["memory"]),(r"^dream",["dreams"]),(r"religio|faith|christianity|jesus",["faith"]),(r"nature|^sea$|environmental",["nature"]),(r"existential|identity|self-discovery|self-actual|lgbt|doppel",["identity"]),
(r"\bspace\b|spaceflight|astronaut|extraterrestrial",["space"]),(r"dystopia",["dystopia"]),(r"apocalyp|nuclear holocaust",["postapoc"]),(r"cyberpunk",["cyberpunk"]),(r"middle ages|medieval|chivalric|high fantasy|sword and sorcery",["medieval"]),
(r"samurai|ninja|japanese myth",["japan"]),(r"myth|folklore|fairy tale|epic poem|legendarium",["mythic"]),(r"dark fantasy|neo-noir|film noir|psychological horror|gothic",["dark"]),(r"surreal|absurd|magic realis|postmodern",["surreal"]),
(r"satir|black comedy|mockumentary",["satirical"]),(r"\bepic\b|high fantasy|space opera|grand strategy|4x",["epic"]),(r"psychological",["identity","tense"]),(r"puzzle|point-and-click|escape room",["puzzle"]),(r"detective|procedural|whodunit",["detective"]),
(r"heist",["heist"]),(r"anthology|episodic",["episodic"]),(r"^death$|grief|mourning|bereavement",["grief"]),(r"tragedy|melodrama|tragicomedy",["melancholy"]),(r"platform game|racing|arcade|shoot 'em up",["fast"]),(r"nonlinear|flashback",["nonlinear"]),(r"steampunk|worldbuilding|open world",["worldbuilding"]),(r"fairy tale",["whimsical"]),(r"christmas|children|family film|family television|family anime|kodomo",["kids"]),(r"city-building|farming",["cozy"])]
R+=[(r"supernatural|paranormal|vampire|ghost|demon|youkai|exorcis",["supernatural"]),(r"harem|\byuri\b|\byaoi\b|boys. love",["romance"]),(r"terrorism|conspiracy",["politics"]),(r"alien invasion|kaiju",["scifi"]),(r"suicide",["grief"]),(r"battle royale|death game",["survival","tense"])]
R=[(re.compile(a,re.I),t) for a,t in R]
GAME=[(re.compile(a,re.I),t) for a,t in [(r"japanese role-playing|\bjrpg",["jrpg","rpg"]),(r"role-playing",["rpg"]),(r"soulslike",["soulslike"]),(r"turn-based|turn based",["turnbased"]),(r"tactical role|tactics|tactical rpg|turn-based tactics",["tactical"]),(r"visual novel|chuunige|nakige|utsuge",["visualnovel"]),
(r"stealth",["stealth"]),(r"character-action|hack and slash|beat 'em up",["charaction"]),(r"platform",["platformer"]),(r"shooter",["shooter"]),(r"metroidvania",["metroidvania"]),(r"roguelike|roguelite",["roguelike"]),(r"simulation|city-building|tycoon|management",["simulation"]),
(r"strategy|4x|tower defense",["strategy"]),(r"open.world|sandbox",["openworld"]),(r"survival horror",["survivalhorror"]),(r"fighting game",["fighting"]),(r"monster.(taming|collect)",["monster"]),(r"cooperative|co-op",["coop"]),(r"racing",["racing"])]]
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
