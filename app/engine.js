// LoggdRecs engine. Plain arithmetic, no trained model. Runs in the browser and in Node.
globalThis.LR = (() => {
const MEDIA = ["movie","show","anime","book","game"];
const LABEL = {scifi:"science fiction",slice:"everyday life",city:"big-city settings",smalltown:"small towns",postapoc:"life after collapse",medieval:"medieval worlds",
  japan:"Japanese settings",mythic:"myth and folklore",ai:"artificial minds",tech:"technology's grip",time:"time and its passing","found-family":"found families",
  "coming-of-age":"growing up",worldbuilding:"deep worldbuilding",character:"character studies",ensemble:"big casts",puzzle:"puzzles",nonlinear:"out-of-order stories",
  heist:"heists",detective:"detective work",episodic:"standalone episodes",fast:"fast pace",slowburn:"slow burns",twisty:"plot twists",dark:"dark stories",hopeful:"hopeful stories",
  cozy:"cozy moods",melancholy:"melancholy",whimsical:"whimsy",tense:"tension",surreal:"surreal turns",funny:"humour",epic:"epic scale",intimate:"intimate stories",
  bleak:"bleakness",satirical:"satire",space:"space",class:"class divides",war:"war",faith:"faith and doubt",power:"power struggles",sports:"sport",superhero:"superheroes",
  western:"westerns",historical:"history",dreams:"dreams",identity:"questions of identity",family:"family ties",drama:"straight drama",
  rpg:"role-playing games",jrpg:"Japanese-style role-playing",soulslike:"Souls-style challenge",turnbased:"turn-based combat",tactical:"tactical battles",visualnovel:"visual novels",charaction:"stylish action combat",
  platformer:"platforming",shooter:"shooting",metroidvania:"interconnected maps to explore",roguelike:"roguelike runs",simulation:"simulation",strategy:"strategy",openworld:"open worlds",survivalhorror:"survival horror",monster:"collecting monsters",coop:"playing together",
  supernatural:"the supernatural",manga:"manga",musical:"musicals",kids:"stories for children",school:"school settings",superpower:"special powers",psychological:"psychological stories"};
const label = t => t.startsWith("by:") ? "work by "+t.slice(3) : t.startsWith("in:") ? "the world of "+t.slice(3) : LABEL[t] || t;
// Genre words other services use, mapped to our traits.
const GENRE = {"science fiction":"scifi","sci-fi":"scifi","sci-fi & fantasy":"scifi fantasy","slice of life":"slice","comedy":"funny","psychological":"identity tense","romantic":"romance",
  "mecha":"scifi","history":"historical","fighting":"action","shooter":"action","sport":"sports","suspense":"thriller","supernatural":"supernatural",
  // AniList tags
  "tragedy":"grief melancholy","ensemble cast":"ensemble","school":"school","coming of age":"coming-of-age","philosophy":"morality","gore":"dark","body horror":"horror dark","cosmic horror":"horror surreal","revenge":"revenge","conspiracy":"politics twisty",
  "war":"war","military":"war","politics":"politics","gods":"mythic","mythology":"mythic","youkai":"mythic japan","demons":"supernatural","ghost":"supernatural","vampire":"supernatural","survival":"survival","death game":"survival tense","battle royale":"survival tense",
  "crime":"crime","gangs":"crime","yakuza":"crime","police":"detective","detective":"detective","noir":"dark crime","found family":"found-family","family life":"family","parenthood":"family","adoption":"family found-family","time manipulation":"time","time loop":"time","time skip":"time",
  "memory manipulation":"memory","amnesia":"memory","episodic":"episodic","slapstick":"funny","surreal comedy":"surreal funny","parody":"satirical","satire":"satirical","dystopian":"dystopia","post-apocalyptic":"postapoc","medieval":"medieval","travel":"adventure",
  "historical":"historical","samurai":"japan historical","dissociative identities":"identity","achronological order":"nonlinear","denpa":"surreal identity","urban":"city","rural":"smalltown nature","religion":"faith","cult":"faith","espionage":"espionage","robots":"ai","artificial intelligence":"ai",
  "aliens":"space","space":"space","space opera":"space epic","class struggle":"class","steampunk":"worldbuilding","cyberpunk":"cyberpunk","iyashikei":"cozy","cute girls doing cute things":"cozy slice","environmental":"nature","super power":"superpower","isekai":"fantasy adventure","magic":"fantasy",
  "love triangle":"romance","unrequited love":"romance melancholy","suicide":"grief","rehabilitation":"identity hopeful","hikikomori":"loneliness","bullying":"identity","band":"music","music":"music","acting":"character","video games":"tech"};
const traitsOf = (ix,genres) => [...new Set(genres.flatMap(g => (GENRE[g.toLowerCase()]||g.toLowerCase().replace(/ /g,"-")).split(" ")))].filter(t => ix.idf[t]);
const norm = s => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/×/g,"x").replace(/&/g,"and").replace(/^(the|a|an) /,"").replace(/[^\p{L}\p{N}]+/gu,"");
const keyOf = (medium,title,year) => medium+"-"+norm(title)+"-"+(year||"x");

function makeItem(medium,title,year,creator,tags,series) {
  const f = {}; tags.forEach((t,i) => f[t] = Math.max(.45, 1-.11*i));
  if (creator) f["by:"+creator] = .6;
  if (series) f["in:"+series] = .7;
  return {id:keyOf(medium,title,year),medium,title,year,creator,tags,series,f};
}
function parseCatalog(text) {
  return MEDIA.flatMap(m => text[m].trim().split("\n").map(line => {
    const [t,y,c,tags,s] = line.split("|"); return makeItem(m,t,+y,c,tags.split(" "),s);
  }));
}
// titles.csv: medium,title,year,creator,traits,series,recommend,ids. built by build-titles/.
function parseCsv(text) {
  const rows=[]; let row=[],cell="",q=false;
  for (let i=0;i<text.length;i++) { const c=text[i];
    if (q) { if (c!=='"') cell+=c; else if (text[i+1]==='"') {cell+='"';i++;} else q=false; }
    else if (c==='"') q=true; else if (c===",") {row.push(cell);cell="";} else if (c==="\n") {row.push(cell);rows.push(row);row=[];cell="";} else if (c!=="\r") cell+=c; }
  if (cell||row.length) {row.push(cell);rows.push(row);}
  return rows.slice(1);
}
// Join the wide list to the hand-written one. A hand-written title keeps its traits and gains the ids.
function addTitles(hand, text) {
  const byId=new Map(hand.map(i=>[i.id,i])), near=new Map();
  hand.forEach(i=>{const k=i.medium+norm(i.title);near.set(k,[...(near.get(k)||[]),i])});
  for (const [m,t,y,c,tags,series,rec,ids,known] of parseCsv(text)) {
    const ext=ids?Object.fromEntries(ids.split(";").map(x=>[x.slice(0,x.indexOf(":")),x.slice(x.indexOf(":")+1)])):{};
    const h=(near.get(m+norm(t))||[]).find(i=>Math.abs(i.year-y)<=1); if (h) { h.ids ??= ext; h.known ??= +known||0; continue; }
    const i=makeItem(m,t,+y,c,tags.split(" "),series); if (byId.has(i.id)) continue;
    for (const k in i.f) if (!k.includes(":")) i.f[k]=.7;                        // genres come in no useful order
    i.auto=true; i.rec=rec==="1"; i.ids=ext; i.known=+known||0; i.sure=.9*Math.min(1,(tags.split(" ").length+2)/8);  // few known traits, less certain
    byId.set(i.id,i);
  }
  return [...byId.values()];
}
function buildIndex(items) {
  const hand = items.filter(i=>!i.auto), n = hand.length||1;
  const df = {}; hand.forEach(i => Object.keys(i.f).forEach(t => df[t]=(df[t]||0)+1));
  const idf = {}; for (const t in df) idf[t] = Math.log(1+n/df[t]);  // rarer traits say more
  items.forEach(i => { for (const t in i.f) idf[t] ??= t.includes(":") ? Math.log(1+n) : 1.5; });
  const byId = new Map(), byTitle = new Map(), byExt = new Map();
  items.forEach(i => { byId.set(i.id,i); const k=norm(i.title); byTitle.set(k,[...(byTitle.get(k)||[]),i]);
    for (const x in i.ids||{}) { for (const v of i.ids[x].split("|")) { const e=x+":"+v; byExt.set(e,[...(byExt.get(e)||[]),i]); } }
    let l=0; for (const t in i.f) l+=(i.f[t]*idf[t])**2; i.len=Math.sqrt(l); });
  return {items,idf,byId,byTitle,byExt};
}
const byExtGet = (ix,k,v) => ix.byExt.get(k+":"+v) || [];
const EDITION = /(:| -)? (game of the year edition|overture bundle|director's cut|(3d |hd )?remaster(ed)?|hd|3d|version( 2)?|definitive edition|special edition|full body|vengeance|overclocked|reunion|royal edition|(f )?remastered|ver\.[\d.]+)(\.{3})?$/i;
// Find a catalog title for an incoming record. Film/series/anime labels may differ between services.
function match(ix, r) {
  const screen = m => m!=="book" && m!=="game";
  const fits = i => i.medium===r.medium || (i.medium==="anime" && screen(r.medium));
  for (const x in r.external_ids||{}) { if (/^(tmdb|tvdb|trakt)$/.test(x)) continue;                       // these numbers repeat across films and shows
    const hit=(byExtGet(ix,x,r.external_ids[x])).find(fits); if (hit) return hit; }
  const names = [r.title, ...(Array.isArray(r.alt_titles)?r.alt_titles:[])];
  const c = names.flatMap(n => ix.byTitle.get(norm(n)) || []).filter(i => (!r.year || Math.abs(i.year-r.year)<=1) && fits(i));
  const off = i => (i.medium===r.medium?0:2) + (r.year?Math.abs(i.year-r.year):0);
  if (c.length) return c.sort((a,b) => off(a)-off(b))[0];
  // Editions of a game: "Dark Souls: Remastered" is matched as "Dark Souls", whatever the year.
  const base = r.medium==="game" ? r.title.replace(EDITION,"") : r.title;
  return base===r.title ? null : (ix.byTitle.get(norm(base))||[]).filter(i=>i.medium==="game").sort((a,b)=>!!a.auto-!!b.auto||b.year-a.year)[0] || null;
}
// Common format record -> what the engine uses. Throws on a record that breaks the format.
function normalise(r) {
  if (!r || typeof r.title!=="string" || !r.title.trim()) throw Error("missing title");
  if (!MEDIA.includes(r.medium)) throw Error("unknown medium");
  if (!["planned","in_progress","completed","paused","dropped"].includes(r.status)) throw Error("unknown status");
  let ten = null;
  if (r.rating!=null) {
    if (typeof r.rating!=="number" || !(r.rating_max>0) || r.rating<0 || r.rating>r.rating_max) throw Error("rating outside its scale");
    ten = Math.round(r.rating/r.rating_max*100)/10;
  }
  return {title:r.title.trim(),medium:r.medium,year:Number.isInteger(r.year)?r.year:null,ten,status:r.status,
    date:/^\d{4}-\d\d-\d\d$/.test(r.date||"")?r.date:null,source:String(r.source||"manual"),external_ids:r.external_ids||{},
    genres:Array.isArray(r.genres)?r.genres.filter(g=>typeof g==="string"):[],alt_titles:Array.isArray(r.alt_titles)?r.alt_titles:[],
    ...(typeof r.series==="string"&&r.series?{series:r.series}:{}),...(r.liked===true?{liked:true}:{}),...(r.hours>0?{hours:r.hours}:{})};
}
// The catalog title behind a rating, or one made from the genres the rating came with.
function itemOf(ix, r) {
  const hit = ix.byId.get(r.id); if (hit && !hit.auto || !r.genres?.length) return hit || null;
  const tags = [...new Set([...traitsOf(ix,r.genres),...(hit?.tags||[])])]; if (!tags.length) return null;   // service genres are finer than the wide list's
  const i = makeItem(hit?.medium||r.medium,hit?.title||r.title,hit?.year||r.year,hit?.creator||null,tags,r.series||hit?.series); i.id=r.id;
  for (const k in i.f) if (!k.includes(":")) i.f[k]=.7;
  i.auto=i.own=true; i.sure=.9*Math.min(1,(tags.length+2)/8);
  let l=0; for (const t in i.f) l+=(i.f[t]*(ix.idf[t]??=Math.log(1+200)))**2; i.len=Math.sqrt(l);
  return i;
}
// Turn ratings into signals between -1 (disliked) and 1 (loved), measured against the person's own average in that medium.
const TUNE = {perMedium:true, spread:true, liked:.15, franchise:.5, wish:.2, hours:0};
function signals(ix, ratings, now=Date.now(), tune=TUNE) {
  const T = {...TUNE,...tune}, rated = ratings.filter(r => r.ten!=null && r.status!=="planned");
  const mean = (a,p,k) => (a.reduce((s,x)=>s+x,0)+p*k)/(a.length+k);
  const centre = mean(rated.map(r=>r.ten),6.5,4), of = {};
  for (const m of MEDIA) { const a=rated.filter(r=>r.medium===m).map(r=>r.ten), c=T.perMedium?mean(a,centre,4):centre;
    of[m]={c,w:T.spread?Math.max(2,2.4*Math.sqrt(mean(a.map(x=>(x-c)**2),2,6))):3.5}; }            // people use the scale differently for games than for anime
  const out = [], fam = {}, use = [];
  for (const r of ratings) { if (r.status==="planned" && !(T.wish && r.ten==null)) continue; const item=itemOf(ix,r); if (!item) continue;
    const k=r.series||item.series; if (k) fam[k]=(fam[k]||0)+1; use.push([r,item,k]); }
  for (const [r,item,k] of use) {
    const {c,w}=of[r.medium]||of[item.medium];
    let s = r.ten!=null ? Math.max(-1,Math.min(1,(r.ten-c)/w)) : r.status==="dropped" ? -.6 : r.status==="completed" ? .15 : r.status==="paused" ? 0 : r.status==="planned" ? T.wish : .1;
    if (r.ten!=null && r.status==="dropped") s = Math.min(s,-.2);
    if (T.hours && r.hours) s = Math.min(1,s+T.hours*Math.min(1,r.hours/60));
    if (r.liked) s = Math.min(1,s+T.liked);
    const years = r.date ? Math.max(0,(now-Date.parse(r.date))/31557600000) : 3;
    out.push({item,s:s*(.6+.4*Math.exp(-years/4)),g:k?fam[k]**-T.franchise:1,r});      // older ratings fade to 60%; ten entries of one series do not count ten times
  }
  return {centre,of,list:out};
}
const SHRINK = 1.2;
// How the person feels about each trait, seen from one medium. cross = how much other media count (0 to 1).
function taste(ix, sig, medium, cross) {
  const a = {};
  for (const x of sig.list) {
    const g = x.g*(!medium || x.item.medium===medium ? 1 : cross); if (!g) continue;
    for (const t in x.item.f) { const w=g*x.item.f[t]; (a[t] ??= {num:0,den:SHRINK,from:[]}); a[t].num+=w*x.s; a[t].den+=w; a[t].from.push({x,v:w*x.s,w}); }
  }
  for (const t in a) a[t].value = a[t].num/a[t].den;
  return a;
}
const cos = (ix,a,b) => { let d=0; for (const t in a.f) if (b.f[t]) d+=a.f[t]*b.f[t]*ix.idf[t]**2; return d/(a.len*b.len||1); };
const showName = s => norm(String(s).replace(/ \((19|20)\d\d\)$/,"").replace(/[,:]? (season|part|cour) \d+.*$|[,:]? \d+(st|nd|rd|th) season.*$/i,""));
function recommend(ix, ratings, opts={}) {
  const cross = opts.cross ?? .8, hidden = opts.hidden || new Set(), sig = signals(ix,ratings,opts.now,opts.tune);
  const done = ratings.filter(r=>r.status!=="planned"), seen = new Set(done.map(r=>r.id)), planned = new Set(ratings.filter(r=>r.status==="planned").map(r=>r.id));
  // Services name and number seasons differently, so a title already seen under another name or edition is also left out.
  const names = new Set(done.flatMap(r=>[r.title,...(r.alt_titles||[])].map(t=>(r.medium==="movie"||r.medium==="show"?"screen":r.medium)+showName(t))));
  const met = new Set(done.filter(r=>r.medium==="game").map(r=>r.series||ix.byId.get(r.id)?.series).filter(Boolean));
  done.filter(r=>r.medium==="game").forEach(r=>names.add("game"+norm(r.title.replace(EDITION,"").replace(/ (royal|golden|reload|portable|part i)$/i,""))));
  const known = i => { const n=i.show??=showName(i.title); return i.medium==="book"||i.medium==="game" ? names.has(i.medium+n) : names.has("screen"+n)||names.has("anime"+n); };
  const own = ratings.filter(r=>r.status==="planned" && !ix.byId.has(r.id)).map(r=>itemOf(ix,r)).filter(Boolean);
  const self = new Map(sig.list.filter(x=>x.r.status==="planned").map(x=>[x.item.id,x]));
  const lanes = {};
  for (const m of MEDIA) {
    const a = taste(ix,sig,m,cross);
    let pool = [...ix.items,...own].filter(i => i.medium===m && !seen.has(i.id) && !hidden.has(i.id) && (planned.has(i.id) || (i.rec!==false || m==="game" && met.has(i.series)) && !known(i))).map(item => {
      const me = self.get(item.id), k = t => item.f[t]*ix.idf[t]/item.len*(item.sure||1);
      const at = t => { const o=me&&a[t].from.find(f=>f.x===me); return o ? {num:a[t].num-o.v,den:a[t].den-o.w} : a[t]; };   // wanting a title is no reason to suggest that same title
      const val = t => { const q=at(t); return q.num/q.den*k(t); };
      let score=0; for (const t in item.f) if (a[t]) score+=val(t);
      return {item,score,planned:planned.has(item.id),
        get traits() { return Object.keys(item.f).filter(t=>a[t]).map(t=>({t,v:val(t)})).sort((p,q)=>q.v-p.v); },
        get because() { const titles=new Map();                                       // exact share of the score, worked out when shown
          for (const t in item.f) if (a[t]) for (const {x,v} of a[t].from) if (x!==me) titles.set(x,(titles.get(x)||0)+v/at(t).den*k(t));
          return [...titles].map(([x,v])=>({item:x.item,r:x.r,v})).sort((p,q)=>q.v-p.v); }};
    });
    // Order: the score, a nudge for widely known titles, and a small penalty for being too like the picks above it.
    const rate = p => p.score+.012*Math.log2(1+(p.item.known??30)/10)+(p.planned?.02:0);
    pool.sort((p,q)=>rate(q)-rate(p));
    const rest=pool.splice(150), out=[];
    while (pool.length) {
      let b=0,bv=-Infinity;
      pool.forEach((p,i)=>{ const near=out.slice(0,12).reduce((s,o)=>Math.max(s,p.item.series&&p.item.series===o.item.series?1.6:cos(ix,p.item,o.item)),0), v=rate(p)-.08*near; if (v>bv+1e-12){bv=v;b=i;} });
      out.push(pool.splice(b,1)[0]);
    }
    out.push(...rest);
    out.forEach((p,i)=>{ p.rank=i+1; p.match=Math.round(50+50*Math.tanh(p.score*1.6)); });
    lanes[m]=out;
  }
  return {lanes,centre:sig.centre,used:sig.list.filter(x=>x.r.status!=="planned").length,signals:sig,taste:taste(ix,sig,null,1)};
}
return {signals,taste,itemOf,TUNE,addTitles,MEDIA,label,norm,keyOf,parseCatalog,buildIndex,match,normalise,recommend};
})();
