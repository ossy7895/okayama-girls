// Actual game/individual loaders, interleaved cache and server snapshots; no real backend.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const prefix=fs.readFileSync(path.join(__dirname,'player-read.test.cjs'),'utf8').split("test('stalled SDK")[0];const {fixture,ctx}=vm.runInNewContext(prefix+'\n({fixture,ctx})',{require,__dirname,console,Buffer,structuredClone,AbortController});
async function loaded(){const f=fixture(2),p=f.c.loadPlayerStatsDashboard();await f.tick(3000);await p;return f;}
test('HTTP-confirmed stats survive empty or partial SDK cache snapshots without new HTTP or zero totals',async()=>{
 const f=await loaded(),requests=f.calls.length;for(const docs of [[],[ctx.game('unconfirmed_live',0,{status:'in_progress'})]]){f.emit(docs,{fromCache:true});assert.equal(f.read('sharedGamesReady'),false);assert.equal(f.read('sharedGameDocs.size'),0);assert.ok(f.read('playerLogsCache'));const p=f.c.loadPlayerStatsDashboard();await f.tick(3000);await p;assert.equal(f.read('seasonPlayerStats[0].h'),2);assert.equal(f.read('seasonPlayerStats[0].games'),2);assert.equal(f.calls.length,requests);}
});
test('cache-only initial SDK data cannot masquerade as the complete season',async()=>{
 const f=fixture(2),p=f.c.loadPlayerStatsDashboard();f.emit([ctx.game('partial',99)],{fromCache:true});assert.equal(f.read('sharedGamesReady'),false);assert.equal(f.read('seasonPlayerStats.length'),0);await f.tick(3000);await p;assert.equal(f.read('seasonPlayerStats[0].h'),2);
});
test('repeat opening with a successful HTTP cache preserves the rendered list rather than leaving a loader',async()=>{
 const f=await loaded(),box=f.document.getElementById('player-stats-list');box.innerHTML='EXISTING_VALID_ROWS';const renders=f.counts.playerRender;const p=f.c.loadPlayerStatsDashboard();assert.equal(box.innerHTML,'EXISTING_VALID_ROWS');await f.tick(3000);await p;assert.equal(box.innerHTML,'EXISTING_VALID_ROWS');assert.equal(f.counts.playerRender,renders);assert.equal(f.read('seasonPlayerStats[0].h'),2);
});
test('while a refresh waits or fails, previous values and rows remain with an explicit update-failure label',async()=>{
 const f=await loaded(),box=f.document.getElementById('player-stats-list');box.innerHTML='EXISTING_VALID_ROWS';f.c.invalidateTeamOverview();f.c.fetch=async()=>({ok:false,status:503,json:async()=>({error:{status:'UNAVAILABLE'}})});const p=f.c.loadPlayerStatsDashboard();assert.equal(box.innerHTML,'EXISTING_VALID_ROWS');await f.tick(3000);await f.tick(12000);await p;assert.equal(box.innerHTML,'EXISTING_VALID_ROWS');assert.equal(f.read('seasonPlayerStats[0].h'),2);assert.match(f.document.getElementById('stats-summary').textContent,/更新できません.*前回/);
});
test('genuine server-confirmed empty history still clears old totals after caches were ignored',async()=>{
 const f=await loaded();f.emit([ctx.game('partial',99)],{fromCache:true});f.emit([]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),0);assert.equal(f.read('seasonPlayerStats[0].games'),0);assert.match(f.document.getElementById('stats-summary').textContent,/終了済みの試合はまだありません/);
});
test('known complete server state survives cache omissions; pending edits merge; next server snapshot reconciles real deletion',async()=>{
 const f=fixture(2),p=f.c.loadPlayerStatsDashboard();const a=ctx.game('a',2),b=ctx.game('b',3);f.emit([a,b]);await p;f.emit([],{fromCache:true});await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),5);f.emit([ctx.game('a',4)],{fromCache:true,pending:true});await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),7);f.emit([ctx.game('a',1)]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),1);assert.equal(f.read('seasonPlayerStats[0].games'),1);
});
test('preserving an old display during refresh never retains another account after logout',async()=>{
 const f=await loaded();f.document.getElementById('player-stats-list').innerHTML='PRIVATE_ROWS';f.c.auth.currentUser=null;f.c.resetSharedGames();assert.equal(f.document.getElementById('player-stats-list').textContent,'');assert.equal(f.read('seasonPlayerStats.length'),0);assert.equal(f.read('seasonStatsCacheKey'),'');assert.equal(f.read('playerLogsCache'),null);
});
