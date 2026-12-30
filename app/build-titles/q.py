import urllib.request,urllib.parse,json,sys,time
def q(s,tries=2):
    for i in range(tries):
        try:
            r=urllib.request.Request("https://query.wikidata.org/sparql",data=urllib.parse.urlencode({"query":s}).encode(),headers={"Accept":"application/sparql-results+json","User-Agent":"catalog-builder/1.0"})
            return json.load(urllib.request.urlopen(r,timeout=75))["results"]["bindings"]
        except Exception as e:
            print("retry",str(e)[:150],file=sys.stderr);time.sleep(8)
    return None
