// Real individual-stat loader and HTTP fallback; all Firebase data/requests are fictional.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const prefix=fs.readFileSync(path.join(__dirname,'stats-loading.test.cjs'),'utf8').split('\ntest(')[0],ctx={require,__dirname,console,Buffer,structuredClone,AbortController};vm.createContext(ctx);vm.runInContext(prefix+'\nglobalThis.make=fixture;globalThis.game=h.makeGame;',ctx);
function value(v){if(v===null)return {nullValue:null};if(Array.isArray(v))return {arrayValue:{values:v.map(value)}};if(typeof v==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,v])=>[k,value(v)]))}};if(typeof v==='number')return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='boolean')return {booleanValue:v};return {stringValue:v};}
function fixture(count=12){const f=ctx.make(),calls=[];f.games=Array.from({length:count},(_,i)=>ctx.game('g'+String(i).padStart(3,'0'),1,{scoreRules:{sport:'softball'}}));f.calls=calls;
 f.row=g=>({readTime:'2026-12-15T12:44:00.000000Z',document:{name:'projects/okayama-girls/databases/(default)/documents/games/'+g.id,fields:Object.fromEntries(Object.entries(g).filter(([k])=>['status','logs','scoreRules','eventDate','eventName','opponent','updatedAt'].includes(k)).map(([k,v])=>[k,value(v)]))}});
 f.c.fetch=async(url,options)=>{const q=JSON.parse(options.body).structuredQuery;calls.push(q);const after=q.startAt?.values[0].referenceValue.split('/').at(-1)||'';return {ok:true,json:async()=>f.games.filter(g=>g.id>after).slice(0,q.limit).map(f.row)};};return f;}
test('stalled SDK: 12 completed games load in three pages and aggregate actual logs without creating a full LIVE snapshot',async()=>{
 const f=fixture(),p=f.c.loadPlayerStatsDashboard();await f.tick(3000);await p;assert.equal(f.calls.length,3);assert.equal(f.read('seasonPlayerStats.find(p=>p.memberId==="p1").h'),12);assert.equal(f.read('seasonPlayerStats.find(p=>p.memberId==="p1").games'),12);assert.equal(f.read('sharedGamesReady'),false);assert.equal(f.read('sharedGameDocs.size'),0);assert.match(f.document.getElementById('stats-summary').textContent,/ログは取得済み/);assert.equal(f.counts.writes,0);
 for(const q of f.calls){assert.equal(q.limit,5);assert.equal(q.where.fieldFilter.value.stringValue,'finished');assert.ok(q.select.fields.some(v=>v.fieldPath==='logs'));assert.ok(!q.select.fields.some(v=>['scoreState','inningScores','battingOrder'].includes(v.fieldPath)));}assert.equal(f.calls[1].startAt.before,false);assert.match(f.calls[1].startAt.values[0].referenceValue,/g004$/);
});
test('healthy SDK data wins with no fallback requests',async()=>{
 const f=fixture(),p=f.c.loadPlayerStatsDashboard();f.emit([ctx.game('fast',3)]);await p;await f.tick(3000);assert.equal(f.calls.length,0);assert.equal(f.read('seasonPlayerStats[0].h'),3);
});
test('overlapping requests and repeat opening share the successful log cache; explicit invalidation rereads and reflects an old edit',async()=>{
 const f=fixture(2),a=f.c.loadPlayerStatsDashboard(),b=f.c.loadPlayerStatsDashboard();await f.tick(3000);await Promise.all([a,b]);assert.equal(f.calls.length,1);const reopen=f.c.loadPlayerStatsDashboard();await f.tick(3000);await reopen;assert.equal(f.calls.length,1);f.games[0]=ctx.game('g000',4);f.c.invalidateTeamOverview();const next=f.c.loadPlayerStatsDashboard();await f.tick(3000);await next;assert.equal(f.calls.length,2);assert.equal(f.read('seasonPlayerStats[0].h'),5);
});
test('later SDK history replaces the HTTP contribution, including historical corrections and remote deletion',async()=>{
 const f=fixture(2),p=f.c.loadPlayerStatsDashboard();await f.tick(3000);await p;assert.equal(f.read('seasonPlayerStats[0].h'),2);f.emit([ctx.game('g000',4)]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),4);assert.equal(f.read('seasonPlayerStats[0].games'),1);assert.equal(f.read('playerLogsCache'),null);
});
test('a failed second page cannot display partial season totals and preserves quota/permission/service errors',async()=>{
 for(const [status,code]of [[429,'resource-exhausted'],[403,'permission-denied'],[503,'unavailable']]){const f=fixture();const fetch=f.c.fetch;f.c.fetch=async(u,o)=>f.calls.length?{ok:false,status,json:async()=>({error:{status:code.toUpperCase().replaceAll('-','_')}})}:fetch(u,o);const p=f.c.loadPlayerStatsDashboard();await f.tick(3000);assert.equal(f.read('seasonPlayerStats.length'),0);await f.tick(12000);await p;assert.equal(f.read("readHealthStates.get('player-logs').code"),code);assert.equal(f.read("readHealthStates.get('player-logs').http"),status);assert.equal(f.read('playerLogsCache'),null);assert.equal(f.read('seasonPlayerStats.length'),0);assert.match(f.document.getElementById('stats-summary').textContent,/読込エラー/);}
});
test('a healthy SDK feed cancels the in-flight HTTP path and ignores its late page',async()=>{
 const f=fixture();const fetch=f.c.fetch;let release;f.c.fetch=async(u,o)=>f.calls.length?new Promise(r=>release=()=>r({ok:true,json:async()=>f.games.slice(5,10).map(f.row)})):fetch(u,o);const p=f.c.loadPlayerStatsDashboard();await f.tick(3000);assert.ok(release);f.emit([ctx.game('fresh',7)]);await p;release();await f.drain();assert.equal(f.read('seasonPlayerStats[0].h'),7);assert.equal(f.read('playerLogsCache'),null);assert.equal(f.read('playerLogsRequest'),null);assert.equal(f.calls.length,1);
});
test('logout during token refresh aborts promptly without old-account requests, cache or rendering',async()=>{
 const f=fixture();f.c.auth.currentUser.getIdToken=()=>new Promise(()=>{});const p=f.c.loadPlayerStatsDashboard();await f.tick(3000);f.c.auth.currentUser=null;f.c.resetSharedGames();await p;assert.equal(f.calls.length,0);assert.equal(f.read('playerLogsCache'),null);assert.equal(f.read('seasonPlayerStats.length'),0);
});
test('malformed logs, repeated cursor and error rows cannot become valid empty or duplicate stats',async()=>{
 for(const mode of ['logs','cursor','error']){const f=fixture();if(mode==='logs')f.games[0].logs={bad:true};if(mode==='cursor'){const fetch=f.c.fetch;f.c.fetch=(u,o)=>fetch(u,{...o,body:JSON.stringify({...JSON.parse(o.body),structuredQuery:{...JSON.parse(o.body).structuredQuery,startAt:undefined}})});}if(mode==='error')f.c.fetch=async()=>({ok:true,json:async()=>[{error:{code:429,status:'RESOURCE_EXHAUSTED'}}]});const p=f.c.loadPlayerStatsDashboard();await f.tick(3000);await f.tick(12000);await p;assert.equal(f.read('playerLogsCache'),null);assert.equal(f.read('seasonPlayerStats.length'),0);assert.match(f.document.getElementById('stats-summary').textContent,/読込エラー/);}
});
test('known quota prevents HTTP reads, and the 45-second total deadline prevents an indefinite token wait',async()=>{
 const f=fixture();f.c.failedReadHealth('events',f.c.makeReadError('resource-exhausted'),'events');await f.c.loadPlayerStatsDashboard();assert.equal(f.calls.length,0);const g=fixture();g.c.auth.currentUser.getIdToken=()=>new Promise(()=>{});const p=g.c.loadPlayerStatsDashboard();await g.tick(3000);await g.tick(12000);await g.tick(45000);await p;assert.equal(g.read("readHealthStates.get('player-logs').code"),'deadline-exceeded');assert.equal(g.read('playerLogsRequest'),null);assert.match(g.document.getElementById('stats-summary').textContent,/読込エラー/);
});
test('nested custom log data stays data and unsupported values fail validation',()=>{
 const f=fixture();const data={logs:[{customReason:'<img src=x onerror=alert(1)>',earned:false,rbi:0,baseAdvances:[{from:1,to:3}],note:null}],scoreRules:{sport:'softball'}};assert.deepEqual(JSON.parse(JSON.stringify(f.c.decodePlayerRecordValue(value(data)))),data);assert.throws(()=>f.c.decodePlayerRecordValue({doubleValue:'NaN'}));assert.throws(()=>f.c.decodePlayerRecordValue({unknownValue:1}));
});
test('a quota notification arriving during a successful page prevents starting the next page',async()=>{
 const f=fixture();const fetch=f.c.fetch;f.c.fetch=async(...args)=>{const response=await fetch(...args);f.c.failedReadHealth('events',f.c.makeReadError('resource-exhausted'),'events');return response;};const p=f.c.loadPlayerStatsDashboard();await f.tick(3000);await f.tick(12000);await p;assert.equal(f.calls.length,1);assert.equal(f.read('playerLogsCache'),null);assert.equal(f.read('seasonPlayerStats.length'),0);
});

test('all pages share the first server readTime so concurrent edits cannot mix snapshots',async()=>{
 const f=fixture(12),bodies=[];const fetch=f.c.fetch;f.c.fetch=(url,options)=>{bodies.push(JSON.parse(options.body));return fetch(url,options);};const p=f.c.loadPlayerStatsDashboard();await f.tick(3000);await p;assert.equal(bodies[0].readTime,undefined);assert.equal(bodies[1].readTime,'2026-12-15T12:44:00.000000Z');assert.equal(bodies[2].readTime,bodies[1].readTime);
});
test('a full page missing its server snapshot time cannot continue as a consistent complete season',async()=>{
 const f=fixture(12),row=f.row;f.row=g=>{const r=row(g);delete r.readTime;return r;};const p=f.c.loadPlayerStatsDashboard();await f.tick(3000);await f.tick(12000);await p;assert.equal(f.calls.length,1);assert.equal(f.read('playerLogsCache'),null);assert.equal(f.read('seasonPlayerStats.length'),0);
});
