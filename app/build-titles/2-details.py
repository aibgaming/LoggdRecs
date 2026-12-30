from q import q
import json,glob,time
from concurrent.futures import ThreadPoolExecutor as T
ids=sorted({i for f in ["movie","show","animefilm","animetv","animeother","animemal","manga","book","game","gameother"] for i in json.load(open(f"wd/{f}.json"))})
P="P31 P577 P580 P57 P170 P50 P178 P136 P921 P840 P1476 P345 P4947 P4983 P6127 P8729 P4086 P4087 P5794 P648 P495 P7937".split()
B=[ids[i:i+220] for i in range(0,len(ids),220)]
def go(b):
    return q("SELECT ?i ?p ?v ?l WHERE { VALUES ?i {%s} VALUES ?p {%s} ?i ?p ?v . OPTIONAL { ?v rdfs:label ?l . FILTER(lang(?l)='en') } }"%(" ".join("wd:"+x for x in b)," ".join("wdt:"+x for x in P)))
def lab(b):
    return q("SELECT ?i ?l (lang(?l) AS ?g) WHERE { VALUES ?i {%s} ?i rdfs:label ?l . FILTER(lang(?l) IN ('en','mul')) }"%" ".join("wd:"+x for x in b))
t=time.time();D={}
with T(4) as ex:
    a=ex.map(go,B);c=ex.map(lab,B);bad=0
    for r in a:
        if r is None: bad+=1;continue
        for x in r:
            v=x.get("l",x["v"])["value"];D.setdefault(x["i"]["value"].split("/")[-1],{}).setdefault(x["p"]["value"].split("/")[-1],[]).append(v)
    for r in c:
        if r is None: bad+=1;continue
        for x in r:
            e=D.setdefault(x["i"]["value"].split("/")[-1],{})
            if x["g"]["value"]=="en" or "label" not in e: e["label"]=x["l"]["value"]
json.dump(D,open("wd/details.json","w"));print(len(ids),len(D),"failed batches",bad,round(time.time()-t))
