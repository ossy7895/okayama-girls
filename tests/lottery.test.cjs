// Actual outcome helpers and both dashboards, with fictional games and no cloud writes.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
const helpers=fs.readFileSync(path.join(__dirname,'stats-cache.test.cjs'),'utf8').split('\ntest(')[0],h={require,__dirname,console,Buffer,structuredClone};vm.createContext(h);vm.runInContext(helpers+'\nglobalThis.makeFixture=fixture;globalThis.makeGame=game;',h);
function fixture(){const f=h.makeFixture();f.read=s=>JSON.parse(JSON.stringify(f.run(s)));f.c.currentRole='admin';f.c.escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));vm.runInContext(['liveMatchDateLabel','gameRecordMeta','renderTeamStatsDashboard'].map(name=>h.extract(name)).join('\n'),f.c);return f;}
test('ordinary results, all draw decisions, legacy scores and stale decisions classify correctly',()=>{
 const f=fixture();for(const [g,result,label]of [
  [{teamScore:4,opponentScore:2},'win',''],[{teamScore:2,opponentScore:4},'loss',''],
  [{teamScore:3,opponentScore:3,tieDecision:'lottery-win'},'win','抽選勝ち'],[{teamScore:3,opponentScore:3,tieDecision:'lottery-loss'},'loss','抽選負け'],
  [{teamScore:3,opponentScore:3,tieDecision:'draw'},'draw','抽選なし'],[{teamScore:0,opponentScore:0},'draw','抽選なし'],
  [{teamScore:4,opponentScore:2,tieDecision:'lottery-loss'},'win',''],[{teamScore:2,opponentScore:4,tieDecision:'lottery-win'},'loss',''],
  [{score:3,opponentScore:3,tieDecision:'lottery-win'},'win','抽選勝ち'],[{teamScore:3,opponentScore:3,tieDecision:'<img src=x>'},'draw','抽選なし']
 ]){assert.equal(f.c.gameOutcome(g),result);assert.equal(f.c.gameTieLabel(g),label);}
});
test('home and team count ordinary wins plus lottery wins, losses plus lottery losses, and unselected draws',async()=>{
 const f=fixture(),games=[h.makeGame('win',4,{opponentScore:1}),h.makeGame('loss',1,{opponentScore:4}),h.makeGame('lotwin',3,{opponentScore:3,tieDecision:'lottery-win'}),h.makeGame('lotloss',3,{opponentScore:3,tieDecision:'lottery-loss'}),h.makeGame('draw',2,{opponentScore:2})];const home=f.c.renderHomeTeamRecord(),team=f.c.loadTeamStatsDashboard();f.emit(games);await Promise.all([home,team]);
 for(const prefix of ['home','team-stats'])for(const [suffix,value]of [['wins',2],['losses',2],['draws',1],['winrate','.500']])assert.equal(String(f.document.getElementById(prefix+'-'+suffix).textContent),String(value));assert.equal(f.read('teamStatsGamesCache.length'),5);assert.equal(f.counts.writes,0);
});
test('cards retain separate result annotations and place matching edit/delete actions in their own stack',async()=>{
 const f=fixture(),loading=f.c.loadTeamStatsDashboard();f.emit([h.makeGame('lotwin',3,{opponentScore:3,tieDecision:'lottery-win'})]);await loading;const markup=f.document.getElementById('team-game-list').innerHTML;assert.match(markup,/team-game-card win/);assert.match(markup,/team-game-result">勝/);assert.match(markup,/data-game-tie-label="lotwin"[^>]*>抽選勝ち<\/span>/);assert.match(markup,/team-game-actions has-delete[\s\S]*data-revise-game="lotwin"[\s\S]*data-delete-game="lotwin"/);assert.doesNotMatch(markup,/yellow|dashed|勝＝|負＝|分＝/);assert.match(markup,/text-2xl font-black">3/);
});
test('non-admin cards retain their edit action and draw label without gaining a delete action',async()=>{
 const f=fixture();f.c.currentRole='member';const loading=f.c.loadTeamStatsDashboard();f.emit([h.makeGame('draw',0)]);await loading;const markup=f.document.getElementById('team-game-list').innerHTML;assert.match(markup,/抽選なし/);assert.match(markup,/data-revise-game="draw"/);assert.doesNotMatch(markup,/data-delete-game/);
});
test('changing a historical draw to lottery win/loss replaces its contribution and deletion removes it',async()=>{
 const f=fixture(),g=h.makeGame('old',2,{eventDate:'2005-05-01',opponentScore:2});const loading=f.c.loadTeamStatsDashboard();f.emit([g]);await loading;assert.equal(f.document.getElementById('team-stats-draws').textContent,1);
 for(const [tieDecision,wins,losses]of [['lottery-win',1,0],['lottery-loss',0,1],['draw',0,0]]){f.emit([{...g,tieDecision}]);await Promise.all([f.c.loadTeamStatsDashboard(),f.c.renderHomeTeamRecord()]);assert.equal(f.document.getElementById('team-stats-wins').textContent,wins);assert.equal(f.document.getElementById('team-stats-losses').textContent,losses);assert.equal(f.document.getElementById('home-wins').textContent,wins);assert.equal(f.document.getElementById('home-losses').textContent,losses);}
 f.emit([]);await f.c.loadTeamStatsDashboard();assert.equal(f.document.getElementById('team-stats-wins').textContent,0);assert.equal(f.read('teamStatsGamesCache.length'),0);
});
test('ongoing and suspended tied games remain excluded from team totals',async()=>{
 const f=fixture(),loading=f.c.loadTeamStatsDashboard();f.emit([h.makeGame('ongoing',3,{status:'in_progress',opponentScore:3,tieDecision:'lottery-win'}),h.makeGame('suspended',3,{status:'suspended',opponentScore:3,tieDecision:'lottery-win'})]);await loading;assert.equal(f.read('teamStatsGamesCache.length'),0);assert.equal(f.document.getElementById('team-stats-wins').textContent,0);
});
test('lottery-only corrections do not change any batting or pitching totals',async()=>{
 const f=fixture(),g=h.makeGame('a',2,{opponentScore:2});let pending=f.c.loadPlayerStatsDashboard();f.emit([g]);await pending;const before=f.read('seasonPlayerStats');f.emit([{...g,tieDecision:'lottery-win'}]);await f.c.loadPlayerStatsDashboard();assert.deepEqual(f.read('seasonPlayerStats'),before);assert.equal(f.counts.writes,0);
});
