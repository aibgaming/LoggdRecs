const test=require('node:test'),assert=require('node:assert/strict'),rules=require('./genre-rules.json');
const reply=(j,status=200)=>({ok:status<400,status,headers:new Headers(),json:async()=>j});
const row=(id,medium,ids,title=id)=>({id,title,medium,external_ids:ids});
test('anime and manga with the same MAL number stay apart, seasons become one series, scores are never sent',async()=>{
  const{lookup}=await import('./lookup.js');const sent=[];
  const media=(id,idMal,g,to)=>({id,idMal,title:{english:'T'+id},startDate:{year:2000+id},genres:g,tags:[{name:'War',rank:90},{name:'Male Protagonist',rank:99},{name:'Faint',rank:10}],relations:{edges:to?[{relationType:'SEQUEL',node:{id:to}}]:[]}});
  const fetchFn=async(u,i)=>{sent.push(i.body);const v=JSON.parse(i.body).variables;return reply({data:{Page:{media:v.type==='ANIME'?[media(1,5,['Drama'],2),media(2,6,['Drama'])]:[media(3,5,['Comedy'])]}}})};
  const{patches,failed}=await lookup([{...row('a','anime',{mal:'5'}),ten:9.5},row('b','anime',{mal:'6'}),row('c','book',{mal:'5'})],{rules,fetchFn,pause:0});
  assert.deepEqual(failed,[]);assert.deepEqual(patches.get('a').genres,['Drama','War']);assert.equal(patches.get('b').series,'T1');assert.deepEqual(patches.get('c').genres,['Comedy','War']);assert.equal(patches.get('c').series,undefined);
  assert(!sent.join().includes('9.5'))});
test('Wikidata genres become traits; one service failing keeps the other; odd ids are not sent',async()=>{
  const{lookup}=await import('./lookup.js');let body='';
  const v=x=>({value:x}),fetchFn=async(u,i)=>{if(u.includes('anilist'))return reply({},403);body=decodeURIComponent(i.body);
    return reply({results:{bindings:[{v:v('elden-ring'),i:v('http://x/Q1'),p:v('http://x/P136'),l:v('soulslike')},{v:v('elden-ring'),i:v('http://x/Q1'),p:v('http://x/P577'),l:v('2022-02-25T00:00:00Z')}]}})};
  const{patches,failed}=await lookup([row('g','game',{igdb:'elden-ring'}),row('x','game',{igdb:'a" } DROP'}),row('a','anime',{mal:'5'})],{rules,fetchFn,pause:0});
  assert(patches.get('g').genres.includes('soulslike'));assert.equal(patches.get('g').year,2022);assert.equal(failed.length,1);assert(!body.includes('DROP'))});
test('a busy service is tried again',async()=>{const{lookup}=await import('./lookup.js');let n=0;
  const{failed}=await lookup([row('a','anime',{mal:'5'})],{rules,pause:0,fetchFn:async()=>++n<2?reply({},429):reply({data:{Page:{media:[]}}})});assert.equal(n,2);assert.deepEqual(failed,[])});
test('three games that open alike are one series',async()=>{const{guessSeries}=await import('./lookup.js');
  const m=guessSeries(['Pokémon Red','Pokémon Blue','Pokémon X','Portal'].map(t=>row(t,'game',{},t)));assert.equal(m.get('Pokémon X'),'Pokémon');assert(!m.has('Portal'))});
