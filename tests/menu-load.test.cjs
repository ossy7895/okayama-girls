// Actual scoped games manager; all users, timers, SDK and HTTP are fictional.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'stats-cache.test.cjs'),'utf8').split('\ntest(')[0];
const {fixture,game}=vm.runInNewContext(source+'\n({fixture,game})',{require,__dirname,console,Buffer,structuredClone});
const active=f=>f.subscriptions.filter(s=>!s.stopped);
const menu=f=>{f.visible('tab-home');return f.c.renderHomeTeamRecord();};
test('menu receives only completed games across all years, with lottery results and no full games subscription',async()=>{
 const f=fixture(),p=menu(f);assert.equal(active(f).length,1);assert.equal(active(f)[0].ref.clauses[0].field,'status');assert.equal(active(f)[0].ref.clauses[0].value,'finished');f.emit([game('old',2,{eventDate:'1999-05-01'}),game('draw',0,{tieDecision:'lottery-win'}),game('live',9,{status:'in_progress'})]);await p;assert.equal(f.document.getElementById('home-wins').textContent,2);assert.equal(f.read('sharedGameDocs.size'),2);assert.equal(f.read('sharedGamesLoadedScope'),'finished');assert.equal(f.counts.writes,0);
});
test('repeated menu rendering reuses its healthy subscription and historical edits/deletions update totals',async()=>{
 const f=fixture(),p=menu(f);f.emit([game('a',1),game('b',1)]);await p;for(let i=0;i<12;i++)await f.c.renderHomeTeamRecord();assert.equal(f.subscriptions.length,1);f.emit([game('a',0,{opponentScore:2})]);await f.c.renderHomeTeamRecord();assert.equal(f.document.getElementById('home-wins').textContent,0);assert.equal(f.document.getElementById('home-losses').textContent,1);assert.match(f.document.getElementById('home-record-games').textContent,/終了試合 1/);
});
test('leaving menu pauses game reads and retains same-account cache; returning reacquires completed games',async()=>{
 const f=fixture(),p=menu(f);f.emit([game('a',1)]);await p;f.document.getElementById('tab-home').classList.add('hidden');f.c.syncGamesReadScope();assert.equal(active(f).length,0);assert.equal(f.read('sharedGameDocs.size'),1);f.visible('tab-home');f.c.syncGamesReadScope();assert.equal(active(f).length,1);assert.equal(active(f)[0].ref.clauses[0].value,'finished');await f.c.renderHomeTeamRecord();assert.equal(f.document.getElementById('home-wins').textContent,1);assert.match(f.document.getElementById('home-record-games').textContent,/通信確認中/);f.emit([game('a',0)]);await f.c.renderHomeTeamRecord();assert.equal(f.document.getElementById('home-draws').textContent,1);
});
test('finished-only menu cache cannot satisfy complete personal data; stats upgrades and menu returns to completed-only',async()=>{
 const f=fixture(),p=menu(f);f.emit([game('a',1)]);await p;f.document.getElementById('tab-home').classList.add('hidden');f.visible('tab-stats');let done=false;const stats=f.c.loadPlayerStatsDashboard().then(()=>done=true);await f.drain();assert.equal(done,false);assert.equal(active(f).length,1);assert.equal(active(f)[0].ref.clauses,undefined);f.emit([game('a',2),game('live',9,{status:'in_progress'})]);await stats;assert.equal(f.read('seasonPlayerStats[0].h'),2);f.document.getElementById('tab-stats').classList.add('hidden');f.visible('tab-home');f.c.syncGamesReadScope();assert.equal(active(f).length,1);assert.equal(active(f)[0].ref.clauses[0].value,'finished');f.emit([game('a',3),game('live',9,{status:'in_progress'})]);assert.equal(f.read('sharedGameDocs.size'),1);
});
test('pausing a pending menu request cancels its fallback path without treating cancellation as an update error',async()=>{
 const f=fixture(),p=menu(f);f.document.getElementById('tab-home').classList.add('hidden');f.c.syncGamesReadScope();await p;assert.equal(active(f).length,0);assert.notEqual(f.document.getElementById('home-record-games').textContent,'成績の更新エラー');assert.equal(f.read('sharedGamesWaiters.size'),0);
});
test('logout clears completed history and ignores old feed callbacks across accounts',async()=>{
 const f=fixture(),p=menu(f),old=active(f)[0];f.emit([game('old',1)]);await p;f.c.auth.currentUser=null;f.c.resetSharedGames();f.c.auth.currentUser={uid:'new-user'};f.emit([game('old',99)],{sub:old});assert.equal(f.read('sharedGameDocs.size'),0);assert.equal(f.read('sharedGamesScope'),'none');
});
const prefix=fs.readFileSync(path.join(__dirname,'stats-loading.test.cjs'),'utf8').split('\ntest(')[0],ctx={require,__dirname,console,Buffer,structuredClone,AbortController};vm.createContext(ctx);vm.runInContext(prefix+'\nglobalThis.make=fixture;',ctx);
test('stalled stream and five sequential menu renders share one successful projected result without caching it as full history',async()=>{
 const f=ctx.make();for(let i=0;i<5;i++){const p=f.c.renderHomeTeamRecord();await f.tick(300);await p;}assert.equal(f.requests.length,1);assert.equal(f.read('sharedGamesReady'),false);assert.equal(f.read('sharedGameDocs.size'),0);assert.equal(f.counts.writes,0);
});
test('projected result expires after 60 seconds and explicit invalidation allows immediate fresh data',async()=>{
 const f=ctx.make();let now=Date.now();f.c.Date=class extends Date{static now(){return now;}};f.c.getSharedGamesSnapshot().catch(()=>{});await f.c.getTeamOverview();now+=59999;await f.c.getTeamOverview();assert.equal(f.requests.length,1);now++;await f.c.getTeamOverview();assert.equal(f.requests.length,2);f.c.invalidateTeamOverview();await f.c.getTeamOverview();assert.equal(f.requests.length,3);
});
test('manual refresh and server changes invalidate projected results; a late old response after scope pause cannot cache data',async()=>{
 const f=ctx.make();f.c.getSharedGamesSnapshot().catch(()=>{});await f.c.getTeamOverview();f.c.retrySharedGames();assert.equal(f.read('teamOverviewCache'),null);f.emit([game('changed',2)]);assert.equal(f.read('teamOverviewCache'),null);
 const g=ctx.make();g.c.getSharedGamesSnapshot().catch(()=>{});let release;g.c.fetch=async()=>new Promise(r=>release=()=>r({ok:true,json:async()=>[]}));const old=g.c.getTeamOverview().catch(e=>e.message);await g.drain();g.c.setSharedGamesScope('none');release();await old;assert.equal(g.read('teamOverviewCache'),null);
});

test('invalidating during an in-flight projection cannot repopulate the cache with its superseded result',async()=>{
 const f=ctx.make();f.c.getSharedGamesSnapshot().catch(()=>{});let release;f.c.fetch=async()=>new Promise(r=>release=()=>r({ok:true,json:async()=>[]}));const old=f.c.getTeamOverview();await f.drain();f.c.invalidateTeamOverview();release();await old;assert.equal(f.read('teamOverviewCache'),null);
});
