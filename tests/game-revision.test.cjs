// Actual revision handlers, with fictional Firestore transactions and DOM only.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const helpers=fs.readFileSync(path.join(__dirname,'score.test.cjs'),'utf8').split('const results=[];')[0],h={require,__dirname,console,Buffer};
vm.createContext(h);vm.runInContext(helpers+'\nglobalThis.makeDom=dom;globalThis.makeFixture=fixture;',h);
const source=html.slice(html.indexOf('    let revision=null,'),html.indexOf('    function revisionScoreDocument()'));
const clone=x=>JSON.parse(JSON.stringify(x));
function fixture({active=false,noHalves=false,tied=false}={}){
 const document=h.makeDom(),base={eventId:'e1',eventName:'旧試合名',opponent:'旧対戦相手',eventDate:'2026-12-14T01:00:00Z',entrySource:'manual',status:'finished',inning:noHalves?1:2,half:'表',side:'先攻',teamScore:2,opponentScore:tied?2:1,inningScores:noHalves?{team:{},opponent:{}}:{team:{1:2},opponent:{1:tied?2:1}},logs:noHalves?[]:[{id:'a',inning:1,half:'表',mode:'攻撃',batterId:'p1',playerId:'p1',result:'単打',runs:1}]};
 const store={g:clone(base)},writes=[],stats=[],messages=[];let calculations=0;
 const c={document,db:{},auth:{currentUser:{uid:'u1'}},sharedGamesEpoch:1,practiceSession:null,currentEvents:[],liveGameId:active?'g':'',currentLiveSide:'先攻',liveState:clone(base),liveGameMetadata:{eventName:base.eventName,opponent:base.opponent,eventDate:base.eventDate},liveSavedSnapshot:null,revisionScore:null,revisionScoreModal:document.getElementById('revision-score-modal'),revisionScoreFrame:document.getElementById('revision-score-frame'),cloneLiveState:clone,normalizeInningScores:x=>clone(x||{team:{},opponent:{}}),Timestamp:{now:()=>new Date('2026-12-14T02:00:00Z')},doc:(db,...p)=>({path:p.join('/')}),collection:(db,...p)=>({path:p.join('/')}),escapeHtml:x=>String(x),showLiveToast:(...args)=>messages.push(args),alert:x=>messages.push(x),startPractice(){},startRevisionScore(){},updateLiveUI(){},window:{},liveMatchDateLabel:()=> '2026/12/14 10:00',officialLiveMetadata:()=>c.liveGameMetadata,saveLiveGame:async()=>true,loadTeamStatsDashboard:()=>{},console:{error(){}}};
 c.getDoc=async ref=>{if(c.beforeRead)await c.beforeRead();const data=store[ref.path.split('/')[1]];return {exists:()=>!!data,data:()=>clone(data)};};
 c.runTransaction=async(db,fn)=>{if(c.beforeTransaction)await c.beforeTransaction();if(c.failTransaction){c.failTransaction=false;throw Error('offline');}const pending=[];await fn({get:c.getDoc,update:(ref,data)=>pending.push({ref,data:clone(data)})});for(const {ref,data}of pending){writes.push({path:ref.path,data});store[ref.path.split('/')[1]]={...store[ref.path.split('/')[1]],...data};}};
 c.calculatePlayerStatsFromLogs=logs=>{calculations++;return h.makeFixture().p.calculatePlayerStatsFromLogs(logs);};
 c.getDocs=async ref=>{stats.push({operation:'read',path:ref.path});if(c.failStats){c.failStats=false;throw Error('stats offline');}return {docs:[{ref:{path:ref.path+'/old'}}]};};
 c.deleteDoc=async ref=>stats.push({operation:'delete',path:ref.path});c.setDoc=async(ref,data)=>stats.push({operation:'write',path:ref.path,data});
 vm.createContext(c);vm.runInContext(['gameIsTied','gameTieDecision'].map(name=>h.extract(name)).join('\n')+'\n'+source,c);
 return {c,document,store,writes,stats,messages,base,read:s=>vm.runInContext(s,c),calculations:()=>calculations,open:()=>c.openLogRevision('g'),save:()=>c.saveGameRevision(),name:value=>document.getElementById('revision-game-name').value=value,opponent:value=>document.getElementById('revision-opponent').value=value,error:()=>document.getElementById('revision-message').textContent};
}
test('rename only updates the existing game names; preserves score, logs, dates, linkage and player stats',async()=>{
 const f=fixture();await f.open();f.name('新試合名');f.opponent('新対戦相手');await f.save();assert.equal(f.writes.length,1);assert.deepEqual(Object.keys(f.writes[0].data).sort(),['eventName','opponent','updatedAt','updatedBy']);assert.equal(f.store.g.opponent,'新対戦相手');
 for(const key of ['logs','inningScores','teamScore','opponentScore','eventDate','eventId','side','status'])assert.deepEqual(f.store.g[key],f.base[key]);assert.deepEqual(f.stats,[]);assert.equal(f.calculations(),0);
});
test('closing discards names; unchanged save does not write',async()=>{
 const f=fixture();await f.open();f.opponent('保存しない');f.c.resetGameRevision();assert.equal(f.writes.length,0);await f.open();assert.equal(f.document.getElementById('revision-opponent').value,'旧対戦相手');await f.save();assert.equal(f.writes.length,0);
});
test('rename can be saved even if no finished inning exists',async()=>{
 const f=fixture({noHalves:true});await f.open();assert.equal(f.document.getElementById('log-revision-add').disabled,true);f.opponent('変更後');await f.save();assert.equal(f.store.g.opponent,'変更後');assert.deepEqual(f.store.g.logs,[]);
});
test('blank or overlong edited names are rejected without changing the game',async()=>{
 for(const value of ['　 ','あ'.repeat(161)]){const f=fixture();await f.open();f.opponent(value);await f.save();assert.equal(f.writes.length,0);assert.match(f.error(),/1〜160/);assert.equal(f.document.getElementById('log-revision-save').disabled,false);}
});
test('deleted game is never recreated',async()=>{
 const f=fixture();await f.open();f.opponent('新しい名前');delete f.store.g;await f.save();assert.equal(f.writes.length,0);assert.equal(f.store.g,undefined);assert.match(f.error(),/削除/);
});
test('another name change is detected instead of overwritten',async()=>{
 const f=fixture();await f.open();f.opponent('自分の訂正');f.store.g.opponent='別端末の訂正';await f.save();assert.equal(f.store.g.opponent,'別端末の訂正');assert.equal(f.writes.length,0);assert.match(f.error(),/別の操作/);
});
test('name-only edit preserves newer logs from another operation',async()=>{
 const f=fixture();await f.open();f.opponent('新しい名前');f.store.g.logs.push({id:'new'});f.store.g.teamScore=9;await f.save();assert.equal(f.store.g.logs.at(-1).id,'new');assert.equal(f.store.g.teamScore,9);assert.equal(f.store.g.opponent,'新しい名前');assert.deepEqual(f.stats,[]);
});
test('name and log edits save together and regenerate the edited stats',async()=>{
 const f=fixture();await f.open();f.opponent('新しい名前');f.read("revision.data.logs.push({id:'b',inning:1,half:'表',mode:'攻撃',batterId:'p1',playerId:'p1',result:'単打',runs:1})");await f.save();assert.equal(f.store.g.teamScore,3);assert.equal(f.store.g.opponent,'新しい名前');assert.equal(f.store.g.logs.length,2);assert.equal(f.stats.find(x=>x.operation==='write').data.batting.h,2);
});
test('conflicting log changes reject both names and logs atomically',async()=>{
 const f=fixture();await f.open();f.opponent('自分の訂正');f.read('revision.data.logs=[]');f.store.g.logs.push({id:'other'});await f.save();assert.equal(f.writes.length,0);assert.equal(f.store.g.opponent,'旧対戦相手');assert.match(f.error(),/試合記録が別の操作/);
});
test('a failed stats update can retry after the game and names have already saved',async()=>{
 const f=fixture();await f.open();f.opponent('新しい名前');f.read('revision.data.logs=[]');f.c.failStats=true;await f.save();assert.equal(f.store.g.opponent,'新しい名前');assert.match(f.error(),/試合は保存済み/);await f.save();assert.equal(f.read('revision'),null);assert.equal(f.calculations(),2);assert.equal(f.stats.filter(x=>x.operation==='delete').length,1);
});
test('a failed transaction can be retried with the form values intact',async()=>{
 const f=fixture();await f.open();f.opponent('新しい名前');f.c.failTransaction=true;await f.save();assert.equal(f.writes.length,0);assert.equal(f.document.getElementById('revision-opponent').value,'新しい名前');await f.save();assert.equal(f.store.g.opponent,'新しい名前');
});
test('active-game rename updates the captured metadata so later saves keep the new name',async()=>{
 const f=fixture({active:true});await f.open();f.opponent('LIVE変更後');await f.save();assert.equal(f.c.officialLiveMetadata().opponent,'LIVE変更後');assert.equal(f.document.getElementById('live-game-title').textContent,'2026/12/14 10:00 vs LIVE変更後');
});
test('changing account or auth epoch prevents saving an old draft',async()=>{
 for(const kind of ['account','epoch']){const f=fixture();await f.open();f.opponent('保存しない');if(kind==='account')f.c.auth.currentUser={uid:'u2'};else f.c.sharedGamesEpoch++;await f.save();assert.equal(f.writes.length,0);}
});
test('a delayed read after logout cannot reopen the revision screen',async()=>{
 const f=fixture();let release;f.c.beforeRead=()=>new Promise(resolve=>release=resolve);const pending=f.open();f.c.auth.currentUser=null;f.c.sharedGamesEpoch++;f.c.resetGameRevision();release();await pending;assert.equal(f.read('revision'),null);assert.equal(f.document.getElementById('log-revision-modal').classList.contains('hidden'),true);
});
test('duplicate save is ignored while the first transaction is in flight',async()=>{
 const f=fixture();await f.open();f.opponent('一度だけ保存');let release;f.c.beforeTransaction=()=>new Promise(resolve=>release=resolve);const pending=f.save();await f.save();release();await pending;assert.equal(f.writes.length,1);
});
test('lottery-only correction preserves runs, logs, metadata and all individual stats',async()=>{
 const f=fixture({tied:true});await f.open();assert.equal(f.document.getElementById('revision-tie-section').classList.contains('hidden'),false);f.document.getElementById('revision-tie-decision').value='lottery-win';await f.save();assert.equal(f.store.g.tieDecision,'lottery-win');assert.deepEqual(Object.keys(f.writes[0].data).sort(),['tieDecision','updatedAt','updatedBy']);for(const key of ['teamScore','opponentScore','logs','inningScores','eventId','eventDate','eventName','opponent','status'])assert.deepEqual(f.store.g[key],f.base[key]);assert.equal(f.calculations(),0);assert.deepEqual(f.stats,[]);
});
test('legacy tied games default to a draw and an unchanged save does not migrate them',async()=>{
 const f=fixture({tied:true});await f.open();assert.equal(f.document.getElementById('revision-tie-decision').value,'draw');await f.save();assert.equal(f.writes.length,0);assert.equal('tieDecision'in f.store.g,false);
});
test('a saved lottery decision is restored, and can be changed to a loss or no lottery',async()=>{
 const f=fixture({tied:true});f.store.g.tieDecision='lottery-win';await f.open();assert.equal(f.document.getElementById('revision-tie-decision').value,'lottery-win');f.document.getElementById('revision-tie-decision').value='lottery-loss';await f.save();assert.equal(f.store.g.tieDecision,'lottery-loss');await f.open();f.document.getElementById('revision-tie-decision').value='draw';await f.save();assert.equal(f.store.g.tieDecision,'draw');assert.deepEqual(f.stats,[]);
});
test('another change to scores or lottery decision blocks a stale result-only update',async()=>{
 for(const field of ['opponentScore','tieDecision']){const f=fixture({tied:true});await f.open();f.document.getElementById('revision-tie-decision').value='lottery-win';f.store.g[field]=field==='opponentScore'?5:'lottery-loss';await f.save();assert.equal(f.writes.length,0);assert.match(f.error(),/試合結果が別の操作/);}
});
test('result-only correction preserves newer non-scoring logs',async()=>{
 const f=fixture({tied:true});await f.open();f.document.getElementById('revision-tie-decision').value='lottery-win';f.store.g.logs.push({id:'new-non-scoring-log'});await f.save();assert.equal(f.store.g.logs.at(-1).id,'new-non-scoring-log');assert.equal(f.store.g.tieDecision,'lottery-win');
});
test('revising a tied score to unequal runs clears its old lottery result',async()=>{
 const f=fixture({tied:true});f.store.g.tieDecision='lottery-win';await f.open();f.read('revision.data.logs=[]');f.c.renderRevisionList();assert.equal(f.document.getElementById('revision-tie-section').classList.contains('hidden'),true);await f.save();assert.equal(f.store.g.teamScore,1);assert.equal(f.store.g.opponentScore,2);assert.equal(f.store.g.tieDecision,'');
});
test('revising an unequal score to tied runs shows the result choice and saves it together',async()=>{
 const f=fixture();await f.open();assert.equal(f.document.getElementById('revision-tie-section').classList.contains('hidden'),true);f.read('revision.data.logs=[]');f.c.renderRevisionList();assert.equal(f.document.getElementById('revision-tie-section').classList.contains('hidden'),false);f.document.getElementById('revision-tie-decision').value='lottery-win';await f.save();assert.equal(f.store.g.teamScore,1);assert.equal(f.store.g.opponentScore,1);assert.equal(f.store.g.tieDecision,'lottery-win');
});
test('an active result-only correction is retained by later LIVE saves',async()=>{
 const f=fixture({active:true,tied:true});await f.open();f.document.getElementById('revision-tie-decision').value='lottery-loss';await f.save();assert.equal(f.c.liveState.tieDecision,'lottery-loss');assert.equal(f.c.liveState.teamScore,2);assert.equal(f.c.liveState.opponentScore,2);assert.deepEqual(f.stats,[]);
});
test('a partial stats failure can retry a combined log and lottery correction',async()=>{
 const f=fixture({tied:true});await f.open();f.read("revision.data.logs.push({id:'extra',inning:1,half:'表',mode:'攻撃',batterId:'p1',result:'単打',runs:0})");f.document.getElementById('revision-tie-decision').value='lottery-win';f.c.failStats=true;await f.save();assert.equal(f.store.g.tieDecision,'lottery-win');assert.match(f.error(),/試合は保存済み/);await f.save();assert.equal(f.read('revision'),null);assert.equal(f.calculations(),2);
});
