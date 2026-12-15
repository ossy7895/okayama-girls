const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const cacheSource=html.slice(html.indexOf('    // v9.93: one authenticated games'),html.indexOf('    // v7.8: finished-game player stats'));
function extract(name){const start=html.search(new RegExp('    (?:async )?function '+name+'\\('));assert.ok(start>=0,name);const tail=html.slice(start),first=tail.split('\n')[0];return first.trimEnd().endsWith('}')?first:tail.slice(0,tail.indexOf('\n    }')+6);}
function game(id,hits=1,extra={}){return {id,status:'finished',eventDate:'2026-05-01T04:00:00Z',side:'先攻',teamScore:hits,opponentScore:0,scoreRules:{sport:'softball'},logs:Array.from({length:hits},()=>({mode:'攻撃',batterId:'p1',result:'単打'})),...extra};}
function fixture(){
 const elements=new Map(),subscriptions=[],timers=new Map(),events={},counts={calculate:0,playerRender:0,teamRender:0,reads:0,writes:0};let serial=0;
 const document={getElementById(id){if(!elements.has(id)){const flags=new Set(['hidden']);elements.set(id,{id,innerHTML:'',textContent:'',value:'',dataset:{},classList:{contains:x=>flags.has(x),add:x=>flags.add(x),remove:x=>flags.delete(x)},closest(){return flags.has('hidden')?this:null;}});}return elements.get(id);}};
 const c={console:{error(){},warn(){}},document,auth:{currentUser:{uid:'u1'}},navigator:{onLine:true},window:{addEventListener:(type,fn)=>(events[type]??=[]).push(fn)},currentMembers:[{id:'p1',name:'選手A',num:'1',memberType:'player'},{id:'p2',name:'未出場選手',num:'2'},{id:'s1',name:'監督',memberType:'staff'}],currentEvents:[],db:{},counts,
 setTimeout(fn){timers.set(++serial,fn);return serial;},clearTimeout(id){timers.delete(id);},collection:(db,...parts)=>({path:parts.join('/')}),query:(ref,...clauses)=>({...ref,clauses}),where:(field,op,value)=>({field,op,value}),getDocs(){counts.reads++;throw Error('Unexpected full read');},setDoc(){counts.writes++;throw Error('Unexpected write');},
 onSnapshot(ref,options,ok,error){assert.equal(ref.path,'games');assert.equal(options.includeMetadataChanges,true);const sub={ref,options,ok,error,stopped:false,previous:new Map()};subscriptions.push(sub);return ()=>sub.stopped=true;},
 renderPlayerStatsDashboard(){counts.playerRender++;},renderTeamStatsDashboard(){counts.teamRender++;},loadLiveEntryHistory(){},currentSchoolYear(date=new Date()){return date.getMonth()>=3?date.getFullYear():date.getFullYear()-1;},
 };
 vm.createContext(c);
 vm.runInContext(`let seasonPlayerStats=[],seasonStatLogs=[],teamStatsGamesCache=[],teamStatsYearFilter='all';const expandedStatPlayers=new Set();\n`+['isStaffMember','eventDateValue','liveMatchParts','n','emptyPlayerStats','formatInningsFromOuts','calculatePlayerStatsFromLogs','gameRecordDate','gameRecordFiscalYear','closeStatDetail'].map(extract).join('\n')+'\n'+cacheSource+'\n'+['loadPlayerStatsDashboard','loadTeamStatsDashboard','renderHomeTeamRecord'].map(extract).join('\n')+`\nconst originalCalculate=calculatePlayerStatsFromLogs;calculatePlayerStatsFromLogs=logs=>{counts.calculate++;return originalCalculate(logs);};`,c);
 const run=code=>vm.runInContext(code,c),read=code=>JSON.parse(JSON.stringify(run(code))),drain=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
 function emit(games,{sub=subscriptions.at(-1),fromCache=false,pending=false,force=false}={}){
  const filtered=sub.ref.clauses?.length?games.filter(g=>sub.ref.clauses.every(q=>g[q.field]===q.value)):games;
  const current=new Map(filtered.map(g=>[g.id,structuredClone(g)])),snap=(id,data)=>({id,data:()=>data});
  const docs=[...current].map(([id,data])=>snap(id,data)),changes=[];
  for(const [id,data]of current){const prior=sub.previous.get(id);if(!prior||JSON.stringify(prior)!==JSON.stringify(data)||force)changes.push({type:prior?'modified':'added',doc:snap(id,data)});}
  for(const [id,data]of sub.previous)if(!current.has(id))changes.push({type:'removed',doc:snap(id,data)});
  sub.previous=current;sub.ok({docs,docChanges:()=>changes,metadata:{fromCache,hasPendingWrites:pending}});
 }
 async function flush(){for(let i=0;i<20;i++){await drain();if(!timers.size)return;const jobs=[...timers.values()];timers.clear();for(const fn of jobs)fn();}throw Error('UI refresh loop');}
 const visible=id=>document.getElementById(id).classList.remove('hidden');
 return {c,counts,subscriptions,document,run,read,emit,drain,flush,visible,events};
}
test('home, team and individual views share one complete subscription, retaining all years',async()=>{
 const f=fixture(),home=f.c.renderHomeTeamRecord(),team=f.c.loadTeamStatsDashboard(),players=f.c.loadPlayerStatsDashboard();
 assert.equal(f.subscriptions.filter(s=>!s.stopped).length,1);assert.equal(f.subscriptions[0].ref.clauses[0].value,'finished');f.emit([game('1998',2,{eventDate:'1998-04-01'}),game('2026',3),game('2030',4,{eventDate:'2030-04-01'}),game('live',9,{status:'in_progress'})]);await Promise.all([home,team,players]);
 assert.equal(f.read('seasonPlayerStats.find(p=>p.memberId==="p1").h'),9);assert.equal(f.read('teamStatsGamesCache.length'),3);assert.equal(f.counts.calculate,3);assert.equal(f.counts.reads,0);assert.equal(f.counts.writes,0);assert.equal(f.document.getElementById('home-wins').textContent,3);
});
test('reopening and overlapping requests reuse both the feed and already assembled season',async()=>{
 const f=fixture(),loading=f.c.loadPlayerStatsDashboard();f.emit([game('a',2),game('b',3)]);await loading;const renders=f.counts.playerRender;
 await Promise.all(Array.from({length:12},()=>f.c.loadPlayerStatsDashboard()));assert.equal(f.counts.calculate,2);assert.equal(f.counts.playerRender,renders);assert.equal(f.subscriptions.length,1);assert.equal(f.read('seasonPlayerStats[0].h'),5);
});
test('an edited historical game recalculates only that game and replaces its prior contribution',async()=>{
 const f=fixture(),a=game('old',2,{eventDate:'2000-05-01'}),b=game('new',3);const loading=f.c.loadPlayerStatsDashboard();f.emit([a,b]);await loading;
 f.emit([game('old',4,{eventDate:'2000-05-01'}),b]);await f.c.loadPlayerStatsDashboard();assert.equal(f.counts.calculate,3);assert.equal(f.read('seasonPlayerStats[0].h'),7);assert.equal(f.read('seasonPlayerStats[0].games'),2);
});
test('remote deletion, suspension and re-finishing remove obsolete totals and logs without double counting',async()=>{
 const f=fixture(),a=game('a',2),b=game('b',3);let loading=f.c.loadPlayerStatsDashboard();f.emit([a,b]);await loading;
 f.emit([b]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),3);assert.equal(f.read('seasonStatLogs.length'),3);assert.equal(f.counts.calculate,2);
 f.emit([{...b,status:'suspended'}]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),0);
 f.emit([b]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),3);assert.equal(f.counts.calculate,3);
});
test('new completed games and remote edits automatically refresh an open individual page',async()=>{
 const f=fixture();f.visible('player-stats-panel');const loading=f.c.loadPlayerStatsDashboard();f.emit([game('a',1)]);await loading;await f.flush();
 f.emit([game('a',2),game('b',3)]);await f.flush();assert.equal(f.read('seasonPlayerStats[0].h'),5);assert.equal(f.counts.calculate,3);
});
test('ongoing score updates and server metadata acknowledgements do not recalculate finished games',async()=>{
 const f=fixture(),finished=game('a',2);const loading=f.c.loadPlayerStatsDashboard();f.emit([finished,game('live',1,{status:'in_progress'})]);await loading;
 f.emit([finished,game('live',4,{status:'in_progress'})]);await f.c.loadPlayerStatsDashboard();f.emit([finished,game('live',4,{status:'in_progress'})],{pending:true});await f.c.loadPlayerStatsDashboard();assert.match(f.document.getElementById('stats-summary').textContent,/保存確認中/);
 f.emit([finished,game('live',4,{status:'in_progress'})]);await f.c.loadPlayerStatsDashboard();assert.equal(f.counts.calculate,1);assert.equal(f.read('seasonPlayerStats[0].h'),2);
});
test('staff exclusion and roster changes are reflected without recalculating unchanged plays',async()=>{
 const f=fixture(),g=game('a',1);g.logs.push({mode:'攻撃',batterId:'s1',result:'本塁打'});const loading=f.c.loadPlayerStatsDashboard();f.emit([g]);await loading;
 assert.deepEqual(f.read('seasonPlayerStats.map(p=>p.memberId)'),['p1','p2']);f.c.currentMembers[0].memberType='staff';await f.c.loadPlayerStatsDashboard();assert.deepEqual(f.read('seasonPlayerStats.map(p=>p.memberId)'),['p2']);assert.equal(f.counts.calculate,1);
 f.c.currentMembers[0].memberType='player';f.c.currentMembers[0].name='新しい名前';await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].name'),'新しい名前');assert.equal(f.read('seasonPlayerStats[0].h'),1);
});
test('cached/offline and failed-update results are labelled and a rejected write rollback restores totals',async()=>{
 const f=fixture(),a=game('a',2);const loading=f.c.loadPlayerStatsDashboard();f.emit([a]);await loading;f.emit([a],{fromCache:true});await f.c.loadPlayerStatsDashboard();assert.match(f.document.getElementById('stats-summary').textContent,/更新未確認/);
 f.emit([game('a',4)],{pending:true});await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),4);f.emit([a]);await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),2);assert.doesNotMatch(f.document.getElementById('stats-summary').textContent,/更新未確認|保存確認中/);
 f.c.navigator.onLine=false;for(const fn of f.events.offline)fn();await f.c.loadPlayerStatsDashboard();assert.match(f.document.getElementById('stats-summary').textContent,/オフライン/);
 f.subscriptions[0].error(Error('denied'));await f.c.loadPlayerStatsDashboard();assert.match(f.document.getElementById('stats-summary').textContent,/更新エラー/);assert.equal(f.subscriptions.length,1);
});
test('explicit refresh reconciles deleted games even when the replacement initial snapshot has no removed changes',async()=>{
 const f=fixture(),a=game('a',2),b=game('b',3);const loading=f.c.loadPlayerStatsDashboard();f.emit([a,b]);await loading;const old=f.subscriptions[0];
 f.c.retrySharedGames();assert.equal(old.stopped,true);assert.equal(f.subscriptions.length,2);f.emit([a]);await f.drain();await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),2);assert.equal(f.counts.calculate,2);
 f.emit([game('a',9),b],{sub:old});await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),2);
});
test('logout rejects pending reads, clears private caches, and ignores late results across accounts',async()=>{
 const f=fixture(),pending=f.run('getSharedGamesSnapshot()').catch(e=>e.message),old=f.subscriptions[0];f.c.auth.currentUser=null;f.c.resetSharedGames();assert.equal(await pending,'games_session_changed');assert.equal(old.stopped,true);
 f.c.auth.currentUser={uid:'u2'};const loading=f.c.loadPlayerStatsDashboard();f.emit([game('private',99)],{sub:old});f.emit([]);await loading;assert.equal(f.read('seasonPlayerStats[0].h'),0);assert.equal(f.read('sharedPlayerGameCache.size'),0);
});
test('initial subscription errors have a retry path and cannot create an automatic retry loop',async()=>{
 const f=fixture(),loading=f.c.loadPlayerStatsDashboard();f.subscriptions[0].error(Error('offline'));await loading;await f.flush();assert.match(f.document.getElementById('stats-summary').textContent,/読込エラー/);assert.equal(f.subscriptions.length,1);
 f.c.retrySharedGames();f.emit([game('a',2)]);await f.drain();await f.c.loadPlayerStatsDashboard();assert.equal(f.read('seasonPlayerStats[0].h'),2);assert.equal(f.subscriptions.length,2);
});
test('large histories calculate once and a single correction adds only one further game calculation',async()=>{
 const f=fixture(),games=Array.from({length:200},(_,i)=>game('g'+i,40));const loading=f.c.loadPlayerStatsDashboard();f.emit(games);await loading;assert.equal(f.counts.calculate,200);
 for(let i=0;i<5;i++)await f.c.loadPlayerStatsDashboard();assert.equal(f.counts.calculate,200);games[98]=game('g98',41);f.emit(games);await f.c.loadPlayerStatsDashboard();assert.equal(f.counts.calculate,201);assert.equal(f.read('seasonPlayerStats[0].h'),8001);assert.equal(f.counts.reads,0);assert.equal(f.counts.writes,0);
});
