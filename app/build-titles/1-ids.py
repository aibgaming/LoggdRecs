from q import q
import json
# class, min sitelinks (how many language Wikipedias cover it)
S={"movie":(["Q11424"],34),"show":(["Q5398426"],20),"animefilm":(["Q20650540"],5),"animetv":(["Q63952888"],4),"animeother":(["Q113687694","Q113671041","Q220898"],4),"manga":(["Q21198342","Q104213567"],9),"book":(["Q7725634"],32),"game":(["Q7889"],12),"gameother":(["Q209163","Q65963104","Q64170203","Q90181054","Q4393107"],6)}
for m,(cs,n) in S.items():
    d={}
    for c in cs:
        r=q(f"SELECT ?i ?n WHERE {{ ?i wdt:P31 wd:{c}; wikibase:sitelinks ?n . FILTER(?n>={n}) }}")
        if r is None: print(m,c,"FAILED");continue
        d|={x["i"]["value"].split("/")[-1]:int(x["n"]["value"]) for x in r}
    json.dump(d,open(f"wd/{m}.json","w"));print(m,len(d))
# every other anime with a MyAnimeList id, whatever its class
r=q("SELECT ?i ?n WHERE { ?i wdt:P4086 ?m; wikibase:sitelinks ?n . FILTER(?n>=3) }") or []
d={x["i"]["value"].split("/")[-1]:int(x["n"]["value"]) for x in r};json.dump(d,open("wd/animemal.json","w"));print("animemal",len(d))
