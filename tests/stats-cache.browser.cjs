// Full app with mocked SDK and intercepted HTTP only; no production accounts/data.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const source=fs.readFileSync(path.join(__dirname,'live-entry.browser.cjs'),'utf8').split('(async()=>{')[0];
const base=vm.runInNewContext(source+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
const html=base.html.replace('    // v9.93: one authenticated games',`    window.mockCalculations=0;const mockOriginalCalculation=calculatePlayerStatsFromLogs;calculatePlayerStatsFromLogs=logs=>{window.mockCalculations++;return mockOriginalCalculation(logs);};
    // v9.93: one authenticated games`),ORIGIN=base.ORIGIN;
let sdk=base.sdk.replace('const mock=window.mock;',`const mock=window.mock;
if(!mock.statsFixture){mock.statsFixture=true;mock.sharedStarts=0;mock.fromCache=false;mock.pending=false;mock.members=[{id:'p1',name:'選手A',num:'1',memberType:'player'},{id:'p2',name:'未出場選手',num:'2'},{id:'s1',name:'監督',num:'99',memberType:'staff'}];
 mock.makeGame=(id,hits,date='2026-05-01T04:00:00Z')=>({id,status:'finished',eventName:'検証試合',opponent:'検証相手',eventDate:date,updatedAt:date,entrySource:'manual',scoreRules:{sport:'softball'},teamScore:hits,opponentScore:0,logs:[...Array.from({length:hits},()=>({mode:'攻撃',batterId:'p1',result:'単打',playerName:'選手A'})),{mode:'守備',pitcherId:'p1',result:'三振',outsRecorded:1},{fielding:{id:'p1',kind:'putout',count:1}},{mode:'攻撃',batterId:'s1',result:'本塁打'}]});
 mock.games={a:mock.makeGame('a',2,'2005-05-01T04:00:00Z'),b:mock.makeGame('b',3),live:{id:'live',status:'in_progress',logs:[],updatedAt:'2026-05-02T04:00:00Z'}};
}`)
.replace('snapshot=values=>({docs:values,','snapshot=values=>({metadata:{fromCache:mock.fromCache,hasPendingWrites:mock.pending},docs:values,')
.replace("snapshot(ref.path==='events'?events:[])","snapshot(ref.path==='events'?events:ref.path==='members'?mock.members.map(m=>snap(m.id,m)):[])")
.replace("if(ref.path==='games'){mock.gameFeeds", "if(ref.path==='members')mock.emitMembers=render;if(ref.path==='games'){if(rest.length===2)mock.sharedStarts++;mock.gameFeeds");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),errors=[],external=[];
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await context.route('**/*',async route=>{const url=new URL(route.request().url());
   if(url.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
   if(url.origin===ORIGIN&&url.pathname==='/assets/home-championship-text-v9.90.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(__dirname,'../assets/home-championship-text-v9.90.png'))});
   if(url.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
   if(url.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
   if(url.hostname==='white-leaf-338b.4khrhp97z8.workers.dev')return route.fulfill({json:{features:{},places:[],slides:[],items:[],folders:[]},headers:{'Access-Control-Allow-Origin':'*'}});
   external.push(url.href);return route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();await page.waitForFunction(()=>document.getElementById('home-record-games').textContent==='終了試合 2');
  assert.equal(await page.evaluate(()=>mock.sharedStarts),1);assert.equal(await page.evaluate(()=>window.mockCalculations),0);
  const openStats=async()=>{await page.locator('.nav-btn[data-tab="stats"]').click();await page.locator('#stats-view-button').click();await page.locator('[data-stat-card="p1"]').waitFor();};
  await openStats();assert.equal(await page.evaluate(()=>window.mockCalculations),2);assert.equal(await page.locator('[data-stat-card="s1"]').count(),0);
  for(let i=0;i<3;i++){await page.locator('.nav-btn[data-tab="home"]').click();await openStats();}
  assert.equal(await page.evaluate(()=>mock.sharedStarts),1);assert.equal(await page.evaluate(()=>window.mockCalculations),2);assert.equal(await page.evaluate(()=>mock.reads.filter(p=>p==='games').length),0);
  if(await page.locator('[data-stat-toggle="p1"]').getAttribute('aria-expanded')!=='true')await page.locator('[data-stat-toggle="p1"]').click();await page.locator('[data-stat-card="p1"] [data-stat-detail="hits"]').click();assert.equal(await page.locator('#stat-detail-total').innerText(),'合計 5');
  await page.evaluate(()=>{mock.games.a=mock.makeGame('a',4,'2005-05-01T04:00:00Z');mock.emitGames();});await page.waitForFunction(()=>document.getElementById('stat-detail-total').textContent==='合計 7');assert.equal(await page.evaluate(()=>window.mockCalculations),3);
  await page.evaluate(()=>{delete mock.games.b;mock.emitGames();});await page.waitForFunction(()=>document.getElementById('stat-detail-total').textContent==='合計 4');assert.equal(await page.evaluate(()=>window.mockCalculations),3);
  await page.locator('#stat-detail-close').click();await page.locator('#team-stats-view-button').click();await page.waitForFunction(()=>document.getElementById('team-stats-summary').textContent.includes('終了試合 1試合'));assert.match(await page.locator('#team-game-list').innerText(),/2005\/5\/1/);
  await page.evaluate(()=>{mock.games.live=mock.makeGame('live',2);mock.emitGames();});await page.waitForFunction(()=>document.getElementById('team-stats-summary').textContent.includes('終了試合 2試合'));await page.locator('#stats-view-button').click();await page.waitForFunction(()=>window.mockCalculations===4);
  await page.evaluate(()=>{mock.games.a.status='suspended';mock.emitGames();});await page.waitForFunction(()=>document.querySelector('[data-stat-card="p1"] [data-stat-detail="hits"] .value')?.textContent==='2');assert.equal(await page.evaluate(()=>window.mockCalculations),4);
  await page.evaluate(()=>{mock.games.a.status='finished';mock.emitGames();});await page.waitForFunction(()=>document.querySelector('[data-stat-card="p1"] [data-stat-detail="hits"] .value')?.textContent==='6');assert.equal(await page.evaluate(()=>window.mockCalculations),5);
  await page.locator('#pitching-stats-button').click();assert.equal(await page.locator('#player-stats-list .player-stat-card').count(),1);await page.locator('#fielding-stats-button').click();assert.equal(await page.locator('#player-stats-list .player-stat-card').count(),2);await page.locator('#batting-stats-button').click();
  await page.evaluate(()=>{mock.pending=true;mock.emitGames();});await page.waitForFunction(()=>document.getElementById('stats-summary').textContent.includes('保存確認中'));
  await page.evaluate(()=>{mock.pending=false;mock.fromCache=true;mock.emitGames();});await page.waitForFunction(()=>document.getElementById('stats-summary').textContent.includes('更新未確認'));
  await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:false});window.dispatchEvent(new Event('offline'));});await page.waitForFunction(()=>document.getElementById('stats-summary').textContent.includes('オフライン'));
  await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:true});mock.fromCache=false;mock.emitGames();window.dispatchEvent(new Event('online'));});await page.waitForFunction(()=>!document.getElementById('stats-summary').textContent.includes('更新未確認'));assert.equal(await page.evaluate(()=>window.mockCalculations),5);
  await page.evaluate(()=>mock.failGamesFeeds());await page.waitForFunction(()=>document.getElementById('stats-summary').textContent.includes('更新エラー'));assert.equal(await page.evaluate(()=>mock.sharedStarts),1);
  await page.locator('#refresh-stats-button').click();await page.waitForFunction(()=>!document.getElementById('stats-summary').textContent.includes('更新エラー'));assert.equal(await page.evaluate(()=>mock.sharedStarts),2);assert.equal(await page.evaluate(()=>window.mockCalculations),5);
  if(await page.locator('[data-stat-toggle="p1"]').getAttribute('aria-expanded')!=='true')await page.locator('[data-stat-toggle="p1"]').click();await page.locator('[data-stat-card="p1"] [data-stat-detail="hits"]').click();await page.evaluate(()=>{mock.members[0].memberType='staff';mock.emitMembers();});await page.locator('#stat-detail-modal').waitFor({state:'hidden'});assert.equal(await page.locator('[data-stat-card="p1"]').count(),0);assert.equal(await page.evaluate(()=>window.mockCalculations),5);
  await page.evaluate(()=>{mock.members[0].memberType='player';mock.members[0].name='変更後の選手名';mock.emitMembers();});await page.locator('[data-stat-card="p1"]').waitFor();assert.match(await page.locator('[data-stat-card="p1"]').innerText(),/変更後の選手名/);
  await page.locator('#player-stats-panel').screenshot({path:'/tmp/okayama-v9.93-stats-cache.png'});
  await page.locator('#logout-button').click();await page.locator('#login-screen').waitFor();assert.equal(await page.locator('#player-stats-list').innerText(),'');assert.equal(await page.locator('#stat-detail-chart').innerText(),'');
  await page.evaluate(async()=>{mock.games={};mock.members=[{id:'new',name:'別アカウントの選手',num:'8',memberType:'player'}];await mock.login('u2');mock.emitGames();});await page.locator('#app-screen:not(.hidden)').waitFor();await page.locator('.nav-btn[data-tab="stats"]').click();await page.locator('#stats-view-button').click();await page.locator('[data-stat-card="new"]').waitFor();assert.equal(await page.locator('[data-stat-card="p1"]').count(),0);
  assert.equal(await page.evaluate(()=>mock.writes.length),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: one full games subscription across home/team/individual; unchanged games calculated once; 2005 edit, deletion, completion, suspension/re-finish, live open detail refresh, all 3 views, offline/pending/error/retry, staff changes and logout/account isolation. No production traffic or writes.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
