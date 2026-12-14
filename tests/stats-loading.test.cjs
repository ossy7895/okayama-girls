// Delayed Firestore feed, projected reads and fake deadlines; no real network or writes.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
let helpers=fs.readFileSync(path.join(__dirname,'stats-cache.test.cjs'),'utf8').split('\ntest(')[0];
helpers=helpers.replace('setTimeout(fn){timers.set(++serial,fn);','setTimeout(fn,delay=0){timers.set(++serial,Object.assign(fn,{delay}));').replace('return {c,counts,subscriptions,','return {timers,c,counts,subscriptions,');
const h={require,__dirname,console,Buffer,structuredClone};vm.createContext(h);vm.runInContext(helpers+'\nglobalThis.makeFixture=fixture;globalThis.makeGame=game;',h);
function row(id,extra={}){const data={status:'finished',eventName:'試合',opponent:'相手',eventDate:'1999-05-01T01:00:00Z',entrySource:'manual',teamScore:3,opponentScore:1,...extra};const fields={};for(const [key,value]of Object.entries(data))fields[key]=typeof value==='number'?{integerValue:String(value)}:key.endsWith('Date')?{timestampValue:value}:{stringValue:value};return {document:{name:'projects/okayama-girls/databases/(default)/documents/games/'+id,fields}};}
function fixture(){
 const f=h.makeFixture(),requests=[];f.read=s=>JSON.parse(JSON.stringify(f.run(s)));f.c.AbortController=AbortController;f.c.firebaseConfig={projectId:'okayama-girls'};f.c.auth.currentUser.getIdToken=async()=>'mock-only';
 f.c.fetch=async(url,options)=>{requests.push({url,options,body:JSON.parse(options.body)});return {ok:true,json:async()=>[row('old'),row('new',{eventDate:'2026-05-01T01:00:00Z',teamScore:0,opponentScore:2})]};};
 f.tick=async delay=>{for(const [id,fn]of [...f.timers])if(fn.delay===delay){f.timers.delete(id);fn();}await f.drain();await f.drain();};
 return Object.assign(f,{requests});
}
test('slow full feed: one projected request renders all-year team/home results without loading logs',async()=>{
 const f=fixture(),team=f.c.loadTeamStatsDashboard(),home=f.c.renderHomeTeamRecord();assert.equal(f.requests.length,0);await f.tick(300);await Promise.all([team,home]);assert.equal(f.requests.length,1);const q=f.requests[0].body.structuredQuery;
 assert.equal(q.where.fieldFilter.value.stringValue,'finished');assert.equal(q.from[0].collectionId,'games');assert.ok(q.select.fields.some(x=>x.fieldPath==='score'));assert.ok(!q.select.fields.some(x=>['logs','scoreState','battingOrder'].includes(x.fieldPath)));assert.equal(q.limit,undefined);
 assert.deepEqual(f.read('teamStatsGamesCache.map(g=>g.id)'),['old','new']);assert.equal(f.document.getElementById('home-wins').textContent,1);assert.equal(f.document.getElementById('home-losses').textContent,1);assert.equal(f.read('sharedGamesReady'),false);assert.equal(f.read('sharedGameDocs.size'),0);assert.equal(f.counts.calculate,0);assert.equal(f.counts.writes,0);
});
test('normal full feed wins before fallback delay and makes no extra request',async()=>{
 const f=fixture(),pending=f.c.loadTeamStatsDashboard();f.emit([h.makeGame('a',2)]);await pending;await f.tick(300);assert.equal(f.requests.length,0);assert.equal(f.read('teamStatsOverviewOnly'),false);
});
test('projected lottery results agree with the complete feed without placing empty logs into personal stats',async()=>{
 const f=fixture();f.c.fetch=async()=>({ok:true,json:async()=>[row('lottery',{teamScore:3,opponentScore:3,tieDecision:'lottery-win'})]});const home=f.c.renderHomeTeamRecord();await f.tick(300);await home;assert.equal(f.document.getElementById('home-wins').textContent,1);assert.equal(f.read('sharedGameDocs.size'),0);assert.equal(f.counts.calculate,0);
 const next=f.c.renderHomeTeamRecord();f.emit([h.makeGame('lottery',3,{opponentScore:3,tieDecision:'lottery-win'})]);await next;assert.equal(f.document.getElementById('home-wins').textContent,1);
});
test('an empty unconfirmed SDK cache does not replace server results with zero games',async()=>{
 const f=fixture(),pending=f.c.loadTeamStatsDashboard();f.emit([],{fromCache:true});await f.tick(300);await pending;assert.deepEqual(f.read('teamStatsGamesCache.map(g=>g.id)'),['old','new']);assert.equal(f.read('teamStatsOverviewOnly'),true);assert.equal(f.requests.length,1);
});
test('late projected response cannot overwrite newer completed records',async()=>{
 const f=fixture();let release;f.c.fetch=async()=>new Promise(resolve=>release=()=>resolve({ok:true,json:async()=>[row('stale')]}));const pending=f.c.loadTeamStatsDashboard();await f.tick(300);f.emit([h.makeGame('fresh',7)]);await pending;release();await f.drain();assert.deepEqual(f.read('teamStatsGamesCache.map(g=>g.id)'),['fresh']);assert.equal(f.read('teamStatsOverviewOnly'),false);
});
test('overview never counts as complete personal-stat data; the full feed and later edits remain authoritative',async()=>{
 const f=fixture(),team=f.c.loadTeamStatsDashboard(),players=f.c.loadPlayerStatsDashboard();await f.tick(300);await team;assert.equal(f.read('seasonPlayerStats.length'),0);assert.equal(f.counts.calculate,0);
 f.emit([h.makeGame('a',2)]);await players;await f.c.loadTeamStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),2);assert.deepEqual(f.read('teamStatsGamesCache.map(g=>g.id)'),['a']);
 f.emit([h.makeGame('a',5)]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),5);f.emit([]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),0);
});
test('both reads stall: bounded deadlines, no false empty result, and no automatic retry loop',async()=>{
 const f=fixture();let calls=0;f.c.fetch=async()=>{calls++;return new Promise(()=>{});};const pending=f.c.loadTeamStatsDashboard();await f.tick(300);await f.tick(10000);await f.tick(12000);await pending;
 assert.match(f.document.getElementById('team-game-list').innerHTML,/取得できませんでした/);assert.match(f.document.getElementById('team-stats-summary').textContent,/取得未完了/);assert.equal(f.document.getElementById('team-stats-wins').textContent,'—');assert.equal(f.read('sharedGamesWaiters.size'),0);assert.equal(calls,1);
 await f.tick(0);assert.equal(calls,1);assert.equal(f.subscriptions.length,1);
});
test('a slow full feed can still recover after its initial deadline',async()=>{
 const f=fixture();f.visible('team-stats-panel');f.c.fetch=async()=>({ok:false,status:503});const pending=f.c.loadTeamStatsDashboard();await f.tick(300);await f.tick(12000);await pending;assert.match(f.document.getElementById('team-game-list').innerHTML,/取得できませんでした/);
 f.emit([h.makeGame('recovered',4)]);await f.tick(0);assert.deepEqual(f.read('teamStatsGamesCache.map(g=>g.id)'),['recovered']);assert.equal(f.read('sharedGamesError'),null);
});
test('an overview permission error does not become an empty record and the full feed can succeed',async()=>{
 const f=fixture();f.c.fetch=async()=>({ok:false,status:403});const pending=f.c.loadTeamStatsDashboard();await f.tick(300);assert.equal(f.read('teamStatsOverviewOnly'),false);f.emit([h.makeGame('allowed',2)]);await pending;assert.equal(f.read('teamStatsGamesCache[0].id'),'allowed');
});
test('error payloads and malformed projected records are rejected, not interpreted as zero games',async()=>{
 for(const rows of [[{error:{code:403}}],[{document:{name:'x',fields:{}}}],{}]){const f=fixture();f.c.fetch=async()=>({ok:true,json:async()=>rows});const pending=f.c.loadTeamStatsDashboard();await f.tick(300);await f.tick(12000);await pending;assert.match(f.document.getElementById('team-game-list').innerHTML,/取得できませんでした/);}
});
test('logout aborts a pending token/request and prevents old-account results being displayed',async()=>{
 const f=fixture();let release;f.c.auth.currentUser.getIdToken=()=>new Promise(resolve=>release=resolve);const pending=f.c.loadTeamStatsDashboard();await f.tick(300);f.c.auth.currentUser=null;f.c.resetSharedGames();release('mock-only');await pending;await f.drain();assert.equal(f.requests.length,0);assert.equal(f.read('teamStatsGamesCache.length'),0);
 f.c.auth.currentUser={uid:'u2',getIdToken:async()=>'mock-only'};const next=f.c.loadTeamStatsDashboard();f.emit([h.makeGame('account-2',1)]);await next;assert.equal(f.read('teamStatsGamesCache[0].id'),'account-2');
});
test('explicit retry aborts the previous fallback and uses the replacement full feed',async()=>{
 const f=fixture();let oldSignal;f.c.fetch=async(url,options)=>{oldSignal=options.signal;return new Promise(()=>{});};const first=f.c.loadTeamStatsDashboard();await f.tick(300);const old=f.subscriptions[0];f.c.retrySharedGames();assert.equal(oldSignal.aborted,true);assert.equal(old.stopped,true);const next=f.c.loadTeamStatsDashboard();f.emit([h.makeGame('retry',2)]);await Promise.all([first,next]);assert.equal(f.read('teamStatsGamesCache[0].id'),'retry');
});
