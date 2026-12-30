(async()=>{
const $=i=>document.getElementById(i), esc=s=>String(s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const M=LR.MEDIA, NAME={movie:"Movies",show:"Shows",anime:"Anime",book:"Books",game:"Games"}, ONE={movie:"movie",show:"show",anime:"anime",book:"book",game:"game"};
// Asked for first, so the header and the login page do not wait for the title list.
let settle=async()=>true;const opened=globalThis.claude?null:LR_ACCOUNT.open();
opened?.then(a=>LR_ACCOUNT.show(a,()=>settle()),()=>LR_ACCOUNT.show(null,undefined,true));
let titles=LR.parseCatalog(LR_CATALOG_TEXT);
try{const f=await fetch("titles.csv");if(!f.ok)throw 0;titles=LR.addTitles(titles,await f.text())}catch{$("msg").textContent="The wide title list did not load. Only the starter titles are in use. Reload to try again."}
const ix=LR.buildIndex(titles);
const today=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const toRow=r=>{const n=LR.normalise(r),i=LR.match(ix,r);return i?{...n,id:i.id,title:i.title,medium:i.medium,year:i.year,alt_titles:[...new Set([...n.alt_titles,n.title])].filter(t=>t!==i.title)}:{...n,id:LR.keyOf(n.medium,n.title,n.year)}};
const samples=LR_SAMPLE.items.map(toRow);
let mine={}, set={hideSample:false,cross:.8,hidden:[]}, lane="movie", want="all", shown=6, rateMax=40, last=null, result, prevRank=null, undoState=null;
$("size").textContent=ix.items.length.toLocaleString();

// ---- Ratings in play: the person's own, laid over the samples until those are removed
function ratings(){const all=new Map();if(!set.hideSample)samples.forEach(r=>all.set(r.id,r));for(const id in mine)mine[id].removed?all.delete(id):all.set(id,mine[id]);return[...all.values()]}

// ---- Saving: to the account when signed in (account.js), or private storage on claude.ai; otherwise this browser only
let store=null, acct=null, moving=false, ready=false; const dirty=new Set();
const docId=id=>{let a=0xdeadbeef,b=0x41c6ce57;for(const ch of id){const c=ch.codePointAt(0);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}return"r"+(a>>>0).toString(36)+(b>>>0).toString(36)};
const say=(t,bad)=>{$("save").textContent=t;$("save").classList.toggle("bad",!!bad)};   // problems show on every page
// Ratings are spread over 32 documents, so an import of thousands is 32 writes. An update touches only its own rows.
const have=new Set(), shard=id=>"s"+parseInt(docId(id).slice(-3),36)%32;
let chain=Promise.resolve();
function save(...ids){ids.forEach(i=>dirty.add(i));if(ready)chain=chain.then(flush)}
async function flush(){
  if(!dirty.size)return;const ids=[...dirty];dirty.clear();
  try{ if(acct?.user){say("Saving…");const rows={};for(const id of ids)if(id!=="settings")rows[id]=mine[id]||null;
        const others=await acct.save(rows,ids.includes("settings")?set:null);
        if(moving){localStorage.removeItem("loggdrecs-1");moving=false}
        say("Saved to your account");if(others)await refresh(true)}
      else if(store){say("Saving…");const parts={};
        for(const id of ids)if(id==="settings")await store.doc("settings").set({...set});else (parts[shard(id)]??={})[docId(id)]=JSON.stringify(mine[id]||null);
        for(const k in parts){const ref=store.doc(k);if(have.has(k))await ref.update({rows:parts[k]});else{await ref.set({rows:parts[k]});have.add(k)}}say("Saved to your account");}
      else{localStorage.setItem("loggdrecs-1",JSON.stringify({mine,set}));say("Saved in this browser only")} }
  catch(e){ids.forEach(i=>dirty.add(i));
    if(e.status===401){const kept={};dirty.forEach(i=>{if(mine[i])kept[i]=mine[i]});if(!moving)localStorage.setItem("loggdrecs-1",JSON.stringify({mine:kept,set}));say("You were signed out. Reload and sign in again to save your last changes.",true)}
    else say("Not saved. Your next change will try again."+(e.status===429?" "+e.message:""),true)}
}
// Another device may have saved since this page was opened. Checked when the page comes back into view.
let checked=0;
async function refresh(known){
  checked=Date.now();
  try{ if(!await acct.changed()&&!known)return;
    const rows=await acct.rows();if(before){acct.rev=-1;return}apply(rows,acct.settings);undoState=null;$("change").hidden=true;prevRank=null;draw() }
  catch(e){if(e.status===401)say("You were signed out. Reload to sign in again.",true)}
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&acct?.user&&ready&&!dirty.size&&Date.now()-checked>60000)chain=chain.then(()=>refresh())});
async function boot(){
  say("Loading saved ratings…");
  try{ const c=globalThis.claude, wait=(p,ms)=>Promise.race([p,new Promise((_,n)=>setTimeout(()=>n(Error("slow")),ms))]);
    if(c?.use){const [db,user]=await wait(Promise.all([c.use("db"),c.use("user")]),65000);const id=user&&await user.id();
      if(db&&id){const col=db.collection("data/users/"+id);const snap=await wait(col.get(),15000);const got={};let s=null;
        if(!snap.docs.length&&snap.metadata?.fromCache)throw Error("not confirmed");
        snap.docs.forEach(d=>{const v=d.data();if(d.id==="settings")s=v;else if(v?.rows){have.add(d.id);for(const k in v.rows){const x=JSON.parse(v.rows[k]);if(x?.id)got[x.id]=x}}});
        apply(got,s);store=col;say("Saved to your account")}}
    if(!c&&(acct=await opened)?.user){
      const rows=await acct.rows(),v=JSON.parse(localStorage.getItem("loggdrecs-1")||"null");apply(rows,acct.settings||v?.set);checked=Date.now();
      if(v){moving=true;const add=LR_ACCOUNT.merge(mine,v.mine||{});Object.assign(mine,add);Object.keys(add).forEach(i=>dirty.add(i));
        set={...set,hideSample:set.hideSample||!!v.set?.hideSample,hidden:[...new Set([...set.hidden,...(v.set?.hidden||[])])]};dirty.add("settings")}
      say("Saved to your account")}
    else if(!store){const v=JSON.parse(localStorage.getItem("loggdrecs-1")||"null");if(v)apply(v.mine,v.set);say("Saved in this browser only")}
    ready=true;
  }catch(e){say("Could not load saved ratings. Changes here will not be kept. Reload to try again.",true)}
  settle=async()=>{save();await chain;return!dirty.size};
  if(ready)save();draw();
}
function apply(got,s){const local={};dirty.forEach(i=>{if(i!=="settings")local[i]=mine[i]});mine=got||{};for(const i in local)local[i]?mine[i]=local[i]:delete mine[i];
  if(s)set=dirty.has("settings")?{...set,hidden:[...new Set([...(s.hidden||[]),...set.hidden])]}:{hideSample:!!s.hideSample,cross:typeof s.cross==="number"?s.cross:.8,hidden:Array.isArray(s.hidden)?[...s.hidden]:[]}}

// ---- Drawn covers: one motif chosen from the title's traits
const PAL={movie:["#4a0612","#ff8a75","#ffe3d6"],show:["#4a2c00","#f06a00","#fff0bd"],anime:["#5b0a38","#e01e6e","#ffe4ef"],book:["#06303a","#5cc2c4","#fbead0"],game:["#0c1558","#8fb0ff","#c8ff5a"]};
const MOTIF=[["space",0],["time",1],["memory",1],["nature",2],["western",2],["city",3],["cyberpunk",3],["dystopia",3],["romance",4],["friendship",4],["found-family",4],["horror",5],["war",5],["survival",5],["detective",6],["mystery",6],["puzzle",6],["fantasy",7],["mythic",7],["sports",8],["music",8],["family",9],["smalltown",9]];
function cover(i){
  const [d,m,l]=PAL[i.medium];let h=0;for(const c of i.id)h=(h*31+c.charCodeAt(0))>>>0;const r=(a,b)=>{h=(Math.imul(h,1103515245)+12345)>>>0;return a+(h>>>8)%1000/1000*(b-a)};
  let k=null;for(const t of i.tags){const f=MOTIF.find(x=>x[0]===t);if(f){k=f[1];break}}
  const flip=r(0,1)>.5,bg=flip?m:d,fg=flip?d:m,x=r(30,70),C=(x,y,q,f)=>`<circle cx="${x}" cy="${y}" r="${q}" fill="${f}"/>`,P=(p,f)=>`<path d="${p}" fill="${f}"/>`;
  const art=[()=>C(x,52,30,fg)+`<ellipse cx="${x}" cy="52" rx="48" ry="9" fill="none" stroke="${l}" stroke-width="3" transform="rotate(${r(-30,30)} ${x} 52)"/>`+Array.from({length:12},()=>C(r(4,96),r(4,100),r(.5,1.4),l)).join(""),
   ()=>[46,36,26,16,7].map((q,n)=>C(50+n*r(-2,2),54,q,[fg,l,bg,fg,l][n])).join(""),
   ()=>C(x,40,17,l)+P(`M0 84Q30 ${r(50,70)} 60 80T100 70V150H0Z`,fg)+P("M0 100Q40 80 100 98V150H0Z",d),
   ()=>Array.from({length:6},(_,n)=>{const t=r(18,75);return`<rect x="${n*17}" y="${t}" width="15" height="130" fill="${fg}"/><rect x="${n*17+4}" y="${t+7}" width="3" height="5" fill="${l}"/><rect x="${n*17+9}" y="${t+18}" width="3" height="5" fill="${l}"/>`}).join(""),
   ()=>C(36,50,26,fg)+`<circle cx="64" cy="58" r="26" fill="${l}" opacity=".9"/>`,
   ()=>Array.from({length:6},(_,n)=>P(`M${n*18-6} 110L${n*18+r(2,10)} ${r(10,60)}L${n*18+18} 110Z`,n%2?fg:l)).join(""),
   ()=>P("M4 52Q50 6 96 52Q50 98 4 52Z",l)+C(50,52,21,fg)+C(50,52,9,d),
   ()=>C(50,40,24,l)+P("M8 108L30 42L44 70L56 30L70 72L92 108Z",fg)+P("M50 108V62A9 9 0 0 1 59 108Z",d),
   ()=>Array.from({length:7},(_,n)=>`<rect x="${n*14+3}" y="${r(12,65)}" width="8" height="110" rx="4" fill="${n%3?fg:l}"/>`).join(""),
   ()=>P("M18 104V56L50 26L82 56V104Z",fg)+`<rect x="42" y="66" width="16" height="16" fill="${l}"/>`,
   ()=>P(`M0 0H100L0 ${r(80,110)}Z`,fg)+C(66,58,18,l)][k??10]();
  return`<span class="cover" aria-hidden="true"><svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMid slice"><rect width="100" height="150" fill="${bg}"/>${art}</svg><em style="background:${l};color:${d}">${esc(i.title)}</em></span>`}

// ---- Words
const score=r=>r.ten==null?({completed:"finished",dropped:"dropped",paused:"paused",in_progress:"in progress",planned:"on your list"}[r.status]||r.status):(Number.isInteger(r.ten)?r.ten:r.ten.toFixed(1))+"/10";
const list=a=>a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a.at(-1);
function reason(p){
  const good=p.because.filter(b=>b.v>.01), top=good.slice(0,2);
  if(top.length===2&&top.every(b=>b.item.medium===p.item.medium)){const o=good.find(b=>b.item.medium!==p.item.medium&&b.v>top[0].v*.4);if(o)top[1]=o}
  const against=p.traits.at(-1), con=against&&against.v<-.04?` Counting against it: ${esc(LR.label(against.t))}.`:"";
  if(!top.length)return(result.used?"Nothing rated highly shares its traits yet.":"No ratings to learn from yet.")+con;
  const tr=p.traits.filter(t=>t.v>0&&top.some(b=>b.item.f[t.t])).slice(0,3).map(t=>esc(LR.label(t.t)));
  return`Because of ${list(top.map(b=>`<b>${esc(b.item.title)}</b> (${ONE[b.item.medium]}, ${score(b.r)})`))}, through ${list(tr)}.${con}`}
const via=p=>{const g=p.because.filter(b=>b.v>.01),b=g.find(b=>b.item.medium!==p.item.medium&&b.v>g[0].v*.4)||g[0];return b?`From ${esc(b.item.title)}, ${ONE[b.item.medium]}`:"No reason yet"};
const moved=p=>{if(!prevRank)return"";const w=prevRank[p.item.id];if(w===p.rank)return"";return`<span class="mv">${w?(w>p.rank?"Up ":"Down ")+Math.abs(w-p.rank):"New"}</span>`};
const rateSelect=(id,t)=>`<select data-rate="${esc(id)}" id="s-${docId(id)}" aria-label="Rate ${esc(t)}"><option value="">Rate it</option>${[10,9,8,7,6,5,4,3,2,1].map(n=>`<option>${n}</option>`).join("")}</select>`;

// ---- Drawing
const compute=()=>LR.recommend(ix,ratings(),{cross:set.cross,hidden:new Set(set.hidden)});
const ranks=r=>{const o={};M.forEach(m=>r.lanes[m].forEach(p=>o[p.item.id]=p.rank));return o};
function drawPicks(){
  result=compute();
  $("shelf").innerHTML=M.map(m=>{const p=result.lanes[m][0];return`<button class="${m}" data-lane="${m}" id="lane-${m}" aria-pressed="${m===lane}"><b>${NAME[m]}</b>${p?cover(p.item)+`<span class="t">${via(p)}</span>${moved(p)}`:"<span>Everything here is rated.</span>"}<span class="open">${m===lane?"Shown below":"See the list"}</span></button>`}).join("");
  $("laneTitle").textContent=NAME[lane]+" for "+(set.hideSample?"you":"the sample person");
  const L=result.lanes[lane].filter(p=>want==="all"||p.planned===(want==="list"));$("want").value=want;
  const open=new Set([...document.querySelectorAll("#lane details[open]")].map(d=>d.dataset.id));
  $("lane").innerHTML=L.slice(0,shown).map((p,n)=>`<article class="pick ${lane}">${cover(p.item)}<div><h3>${n+1}. ${esc(p.item.title)} ${moved(p)}</h3><small class="soft">${[p.item.year,p.item.creator].filter(Boolean).map(esc).join(", ")}${p.item.auto?p.item.own?". Traits from the genres that came with your list":". Traits from Wikidata genres":""}${p.planned?". On your list":""}</small>
   <div class="meter"><i style="--w:${p.match}%"></i><span>Match ${p.match}</span></div><p>${reason(p)}</p>
   <details data-id="${esc(p.item.id)}"${open.has(p.item.id)?" open":""}><summary>Which ratings decided this</summary><table>${[...p.because.filter(b=>b.v>0).slice(0,5),...p.because.filter(b=>b.v<-.005).slice(-3)].map(b=>`<tr><td>${esc(b.item.title)}, ${ONE[b.item.medium]}, ${score(b.r)}</td><td>${b.v>0?"+":"−"}${Math.abs(b.v*100).toFixed(1)}</td></tr>`).join("")}</table></details>
   <div class="row">${rateSelect(p.item.id,p.item.title)}<button data-hide="${esc(p.item.id)}">Not interested</button></div></div></article>`).join("")||`<p>${want==="list"?"Nothing in this medium is on your watchlist or backlog.":"Everything here is rated."}</p>`;
  $("more").hidden=shown>=L.length;$("unhide").hidden=!set.hidden.length;$("unhide").textContent=`Bring back ${set.hidden.length} hidden`;
  const T=Object.entries(result.taste).filter(([t,a])=>!t.startsWith("in:")&&(!t.startsWith("by:")||a.from.length>1)&&Math.abs(a.value)>.04).sort((a,b)=>b[1].value-a[1].value);
  const top=T.filter(x=>x[1].value>0).slice(0,8),low=T.filter(x=>x[1].value<0).slice(-8).reverse(),mx=Math.max(.01,...[...top,...low].map(x=>Math.abs(x[1].value)));
  const bar=([t,a],s)=>{const f=a.from.filter(y=>s*y.v>0).sort((p,q)=>s*(q.v-p.v)),n=[...new Set(f.map(y=>y.x.item.title))].slice(0,2),c=f[0]?.x.item.medium||"movie";return`<div class="bar" style="--w:${Math.abs(a.value)/mx*100}%;--c:var(--${s>0?"game":"movie"})"><span>${esc(LR.label(t))}</span><i></i><small>${n.map(esc).join(", ")}</small></div>`};
  $("bars").innerHTML=`<div><h3>Pulls picks up</h3>${top.map(x=>bar(x,1)).join("")||"<p>Nothing yet. Rate a few titles.</p>"}</div><div><h3>Pushes picks down</h3>${low.map(x=>bar(x,-1)).join("")||"<p>Nothing yet.</p>"}</div>`;
}
function drawRates(){
  const f=$("filter").value,all=ratings(),R=all.filter(r=>!f||r.medium===f).sort((a,b)=>(b.date||"").localeCompare(a.date||"")||a.title.localeCompare(b.title));
  $("count").textContent=countText();
  $("note").hidden=set.hideSample;$("restore").hidden=!set.hideSample;
  $("rates").innerHTML=R.slice(0,rateMax).map(r=>`<div class="rate ${r.medium}"><span>${esc(r.title)} <small class="soft">${ONE[r.medium]}${r.source==="sample"?", sample":""}${r.status!=="completed"?", "+r.status.replace("_"," "):""}</small></span><button data-del="${esc(r.id)}" aria-label="Remove ${esc(r.title)}">×</button><div class="sl"><input type="range" min="1" max="10" step="0.5" value="${r.ten??5.5}" data-slide="${esc(r.id)}" id="r-${docId(r.id)}" aria-label="Rating for ${esc(r.title)}"><output>${r.ten==null?"none":score(r)}</output></div></div>`).join("")||"<p>No ratings yet. Find a title above to start.</p>";
  $("moreRates").hidden=R.length<=rateMax;$("cross").value=set.cross*100;$("crossOut").textContent=Math.round(set.cross*100)+"%";
}
const draw=()=>{drawPicks();drawRates();drawLookup()};

// ---- Changes, with what they did and an undo
let before=null;
const begin=slide=>{if(before)return;const u=undoState;   // arrow-key steps on one slider count as one change
  if(slide&&u?.slide===slide&&Date.now()-u.at<4000){before=u.full;return}
  before={mine:{...mine},set:{...set,hidden:[...set.hidden]},lanes:result.lanes,rank:ranks(result)}};
function finish(what,ids,slide){
  const b=before;before=null;if(!b)return;undoState={mine:b.mine,set:b.set,ids,slide,full:b,at:Date.now()};
  const bits=M.map(m=>{const o=b.lanes[m].slice(0,5),n=result.lanes[m].slice(0,5),was=new Set(o.map(p=>p.item.id)),inn=n.filter(p=>!was.has(p.item.id));
    if(o[0]&&n[0]&&o[0].item.id!==n[0].item.id)return`${NAME[m]}: ${esc(n[0].item.title)} now leads`;
    if(inn.length)return`${NAME[m]}: ${esc(inn[0].item.title)} enters the top five`;
    return n.some((p,i)=>p.item.id!==o[i]?.item.id)?`${NAME[m]}: order changed`:""}).filter(Boolean);
  $("changeText").innerHTML=`<b>${esc(what)}</b><br>${bits.length?bits.join(". ")+".":"No change to any top five."}`;$("change").hidden=false;save(...ids)}
const find=id=>ratings().find(r=>r.id===id);
function put(id,ten){const o=find(id),i=ix.byId.get(id);mine[id]={...(o||{id,title:i.title,medium:i.medium,year:i.year,external_ids:{},genres:[],alt_titles:[]}),ten,status:o&&o.status!=="planned"?o.status:"completed",date:today(),source:"manual"};delete mine[id].removed}
document.addEventListener("input",e=>{const id=e.target.dataset?.slide;
  if(id){begin(id);prevRank=before.rank;put(id,+e.target.value);e.target.nextElementSibling.textContent=score(mine[id]);drawPicks()}
  else if(e.target.id==="cross"){begin();prevRank=before.rank;set.cross=e.target.value/100;$("crossOut").textContent=e.target.value+"%";drawPicks()}
  else if(e.target.id==="q")search()});
document.addEventListener("change",e=>{const t=e.target,d=t.dataset;
  if(d.slide&&before){const o=before.mine[d.slide]||(before.set.hideSample?null:samples.find(s=>s.id===d.slide));finish(`${mine[d.slide].title}: ${o?score(o):"new"} to ${score(mine[d.slide])}`,[d.slide],d.slide);
    t.closest(".rate").querySelector("small").textContent=ONE[mine[d.slide].medium];$("count").textContent=countText()}
  else if(t.id==="cross"&&before)finish(`Learning from other media at ${t.value}%`,["settings"]);
  else if(d.rate&&t.value){begin();prevRank=before.rank;const id=d.rate;put(id,+t.value);$("q").value="";$("hits").innerHTML="";draw();finish(`${mine[id].title} rated ${t.value}`,[id])}
  else if(t.id==="want"){want=t.value;shown=6;drawPicks()}
  else if(t.id==="filter"){rateMax=40;drawRates()}
  else if(t.id==="file"&&t.files[0]){importAll([...t.files]);t.value=""}});
const countText=()=>{const a=ratings(),o=a.filter(r=>r.source!=="sample").length;return set.hideSample?`${o} of your own`:`${a.length-o} samples, ${o} of your own`};
$("anilist").addEventListener("submit",e=>{e.preventDefault();importAniList()});
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;const d=b.dataset;
  if(d.lane){lane=d.lane;shown=6;drawPicks();$("lane-"+lane).focus({preventScroll:true});const y=$("laneTitle").getBoundingClientRect();if(y.top>innerHeight-120)$("laneTitle").scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"})}
  else if(d.hide){begin();prevRank=null;set.hidden.push(d.hide);drawPicks();finish(`${(ix.byId.get(d.hide)||find(d.hide)).title} hidden`,["settings"])}
  else if(d.del){begin();prevRank=before.rank;const r=find(d.del);if(samples.some(s=>s.id===d.del)&&!set.hideSample)mine[d.del]={id:d.del,removed:true};else delete mine[d.del];draw();finish(`${r.title} removed`,[d.del])}
  else if(b.id==="more"){shown+=6;drawPicks()}
  else if(b.id==="moreRates"){rateMax+=100;drawRates()}
  else if(b.id==="unhide"){begin();prevRank=null;set.hidden=[];drawPicks();finish("Hidden titles are back",["settings"])}
  else if(b.id==="clear"||b.id==="restore"){begin();prevRank=null;set.hideSample=b.id==="clear";draw();finish(set.hideSample?"Samples removed":"Samples restored",["settings"])}
  else if(b.id==="lookup")runLookup();
  else if(b.id==="undo"&&undoState){const u=undoState;undoState=null;mine=u.mine;set=u.set;prevRank=null;draw();save(...u.ids);$("change").hidden=true}
  else if(b.id==="closeChange")$("change").hidden=true;
  else if(b.id==="copy"){const items=ratings().map(r=>({title:r.title,medium:r.medium,year:r.year,rating:r.ten,rating_min:1,rating_max:10,status:r.status,date:r.date,source:r.source,external_ids:r.external_ids||{},genres:r.genres||[],alt_titles:r.alt_titles||[],...(r.series?{series:r.series}:{}),...(r.liked?{liked:true}:{}),...(r.hours?{hours:r.hours}:{})}));
    navigator.clipboard.writeText(JSON.stringify({format:"loggdrecs-ratings",version:1,items},null,1)).then(()=>$("msg").textContent=`Copied ${items.length} ratings.`,()=>$("msg").textContent="Your browser refused the copy.")}});
function search(){const q=LR.norm($("q").value);const h=q.length<2?[]:ix.items.filter(i=>LR.norm(i.title).includes(q)||LR.norm(i.creator).includes(q)).sort((a,b)=>!!a.auto-!!b.auto).slice(0,12);
  $("hits").innerHTML=h.map(i=>`<div><span>${esc(i.title)} <small class="soft">${ONE[i.medium]}, ${i.year}</small></span>${rateSelect(i.id,i.title)}</div>`).join("")||(q.length>1?`<p class="small">Not in the catalog yet.</p>`:"")}
async function importAll(files){
  $("msg").textContent="Reading…";
  try{ if(files.some(f=>f.size>1e8))throw Error("A file is over 100 MB.");
    const own=[],other=[];let notes=[];
    for(const f of files){if(/\.json$/i.test(f.name)){let j;try{j=JSON.parse(await f.text())}catch{throw Error(`${f.name} is not a readable JSON file.`)}
        if(Array.isArray(j)){other.push({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())});continue}
        if(j?.format!=="loggdrecs-ratings"||!Array.isArray(j.items))throw Error(`${f.name} is not in the LoggdRecs ratings format.`);own.push(...j.items)}
      else other.push({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())})}
    if(other.length){const{importFiles}=await import("./importer.js");const o=await importFiles(other,{pageStatus:$("pageStatus").value});own.push(...o.data.items);notes=o.warnings}
    addRatings(own,notes);
  }catch(e){$("msg").textContent=e.message}}
async function importAniList(){
  const m=$("msg"),b=$("anilistGo");if(b.disabled)return;b.disabled=true;m.textContent="Asking AniList…";
  try{const{profileName,loadAniList}=await import("./anilist.js");const name=profileName($("anilistName").value);
    if(!name)throw Error("Type your AniList name, or paste the address of your profile.");
    const{items,name:who}=await loadAniList(name,{onWait:s=>m.textContent=`AniList is busy. Trying again in ${s} seconds…`});
    if(!items.length)throw Error(`The AniList profile ${who} has no anime or manga on its lists.`);
    addRatings(items,[]);
  }catch(e){m.textContent=e.message}
  b.disabled=false}
function addRatings(items,notes){
  begin();prevRank=null;const ids=new Set(),from=new Map();let bad=0,why="",extra=0;
  // An entry imported before is found again by its service id, and keeps the genres and names it already had.
  const KEY={trakt:"trakt",myanimelist:"mal",anilist:"anilist",backloggd:"backloggd",letterboxd:"letterboxd"}, past=new Map();
  // MyAnimeList and AniList entries carry each other's ids, so one list loaded over the other updates it. Trakt numbers repeat across films and shows.
  const tags=x=>[...new Set([KEY[x.source],"mal","anilist"])].filter(k=>x.external_ids?.[k]).map(k=>[k,k==="trakt"?x.medium:x.medium==="book",x.external_ids[k]].join());
  for(const id in mine)for(const t of tags(mine[id]))past.set(t,id);
  const clash=(o,n)=>o&&!o.removed&&["mal","anilist"].some(k=>o.external_ids?.[k]&&n.external_ids[k]&&String(o.external_ids[k])!==String(n.external_ids[k]));
  for(const r of items){let n;try{n=toRow(r)}catch(e){bad++;why||=e.message;continue}
    const was=tags(n).map(t=>past.get(t)).find(Boolean);if(was){const w=mine[was];n={...n,id:was,title:w.title,medium:w.medium,year:n.year??w.year,genres:n.genres.length?n.genres:w.genres||[],alt_titles:n.alt_titles.length?n.alt_titles:w.alt_titles||[],external_ids:{...w.external_ids,...n.external_ids},...(w.series&&!n.series?{series:w.series}:{})}}
    const ext=[n.source,...(Object.entries(n.external_ids).find(x=>x[1])||[])];
    if(!was&&ext[2]&&(clash(mine[n.id],n)||from.has(n.id)&&from.get(n.id).startsWith(n.source+",")&&from.get(n.id)!==String(ext)))n.id+="-"+LR.norm(ext[2]);   // two entries of one service on one title, such as two seasons
    else from.set(n.id,ext[2]?String(ext):"");
    if(n.source==="sample")n.source="manual";
    const o=mine[n.id];if(o&&!o.removed&&(o.ten!=null&&n.ten==null||(o.ten!=null)===(n.ten!=null)&&(o.date||"")>(n.date||"")))continue;
    mine[n.id]=n;ids.add(n.id);if(!ix.byId.has(n.id))extra++}
  if(bad)notes=[`${bad} refused, first reason: ${why}.`,...notes];
  if(!ids.size){before=null;$("msg").textContent="No newer ratings found. "+notes.slice(0,3).join(" ");return}
  set.hideSample=true;draw();finish(`${ids.size} titles imported`,[...ids,"settings"]);
  const known=[...ids].filter(i=>LR.itemOf(ix,mine[i])).length;
  $("msg").textContent=`Imported ${ids.size}. ${known===ids.size?"All of them":known} have known traits and can shape your picks. ${known<ids.size?"The rest are saved but do not count yet, because this catalog knows nothing about them. ":""}${notes.slice(0,3).join(" ")}${notes.length>3?` And ${notes.length-3} more notes.`:""}`}
// ---- Genres for titles the catalog does not know, from AniList and Wikidata. Only when the person asks.
const unknown=()=>Object.values(mine).filter(r=>!r.removed&&!r.genres?.length&&(!ix.byId.has(r.id)||ix.byId.get(r.id).auto)&&(["imdb","igdb"].some(k=>r.external_ids?.[k])||(r.medium==="anime"||r.medium==="book")&&["mal","anilist"].some(k=>r.external_ids?.[k])));
const drawLookup=()=>{const n=unknown().length;$("lookup").hidden=!n||looking;$("lookup").textContent=`Look up genres for ${n} titles`;$("lookupNote").hidden=!n||looking};
let looking=false;
async function runLookup(){
  if(looking)return;const rows=unknown();looking=true;drawLookup();const m=$("msg");m.textContent=`Looking up ${rows.length} titles…`;
  try{const[{lookup,guessSeries},rules]=await Promise.all([import("./lookup.js"),fetch("genre-rules.json").then(r=>{if(!r.ok)throw Error("The genre rules did not load.");return r.json()})]);
    const{patches,failed}=await lookup(rows,{rules,onProgress:n=>m.textContent=`Looked up ${Math.min(n,rows.length)} of ${rows.length} titles…`});
    const ids=[];let n=0;begin();prevRank=null;
    for(const[id,p]of patches){const r=mine[id];if(!r||r.removed)continue;if(p.genres.length)n++;
      mine[id]={...r,...(p.series&&!r.series?{series:p.series}:{}),genres:p.genres,year:r.year??p.year,alt_titles:[...new Set([...(r.alt_titles||[]),...p.alt_titles])].filter(t=>t!==r.title),external_ids:{...p.external_ids,...r.external_ids}};ids.push(id)}
    if(ids.length)for(const[id,s]of guessSeries(Object.values(mine).filter(r=>!r.removed))){mine[id]={...mine[id],series:s};ids.push(id)}
    if(ids.length){draw();finish(`Genres found for ${n} titles`,[...new Set(ids)])}else before=null;
    m.textContent=`Found genres for ${n} of ${rows.length} titles.`+(failed.length?` Some lookups failed (${failed.join(", ")}). You can try again.`:"");
  }catch(e){before=null;m.textContent="The lookup did not work: "+e.message}
  looking=false;drawLookup()}
addEventListener("claude:export",e=>{e.detail.setRows("#rates",ratings().map(r=>({Title:r.title,Medium:r.medium,Rating:score(r),Source:r.source})));e.detail.setRows("#lane",result.lanes[lane].map(p=>({Rank:p.rank,Title:p.item.title,Match:p.match})))});
const start=d=>{if(d&&M.includes(d.lane))lane=d.lane;draw();if(d?.q){$("q").value=d.q;search()}if(location.hash==="#import")$("import").scrollIntoView();boot()};
const hot=globalThis.claude?.hot;hot?.snapshot?.(()=>({lane,q:$("q").value}));
if(hot?.ready)hot.ready(start);else start(hot?.data);
})();
