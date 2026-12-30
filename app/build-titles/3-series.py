from q import q
import json
from concurrent.futures import ThreadPoolExecutor as T
ids=sorted(json.load(open("wd/details.json")));B=[ids[i:i+400] for i in range(0,len(ids),400)]
def go(b):
    return q("SELECT DISTINCT ?i ?o ?s WHERE { VALUES ?i {%s} { ?i wdt:P155 ?o } UNION { ?i p:P179 [ ps:P179/rdfs:label ?s; pq:P1545 ?o ] FILTER(lang(?s)='en') } }"%" ".join("wd:"+x for x in b))
seq={};ser={};bad=0
with T(4) as ex:
    for r in ex.map(go,B):
        if r is None: bad+=1;continue
        for x in r:
            i=x["i"]["value"].split("/")[-1];o=x["o"]["value"]
            if "s" in x: ser[i]=x["s"]["value"]
            if o.startswith("http") or (o.isdigit() and int(o)>1): seq[i]=1
json.dump([seq,ser],open("wd/seq.json","w"));print(len(seq),len(ser),"bad",bad)
