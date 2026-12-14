// Actual HTML, delayed full SDK feed, small authenticated result projection; all HTTP mocked.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const fixture=fs.readFileSync(path.join(__dirname,'live-finish.browser.cjs'),'utf8').split('\n(async()=>{')[0];
const base=vm.runInNewContext(fixture+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
// Shorten deadlines only in the test page. Production remains 12s / 10s.
const html=base.html.replace('},12000);','},800);').replace('},10000);','},600);'),ORIGIN=base.ORIGIN;
const sdk=base.sdk.replace('const render=()=>{if(!active)return;','const render=()=>{if(!active)return;if(ref.path===\'games\'&&mock.holdGames)return;if(ref.path===\'games\')mock.fullDelivered=true;')+`
if(!mock.loadingFixture){mock.loadingFixture=true;mock.holdGames=true;mock.overviewRequested=0;
 mock.games.saved_game.status='finished';mock.games.saved_game.entrySource='manual';
 mock.games.history={...structuredClone(mock.games.saved_game),eventName:'過去試合',opponent:'過去の相手',eventDate:'2005-05-01T01:00:00Z',logs:[{mode:'攻撃',batterId:'p1',result:'単打'},{mode:'攻撃',batterId:'p1',result:'単打'}]};
}`;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),errors=[],external=[],requests=[],pending=[];let mode='ok',page;
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  async function projected(route,overrides){
   const body=route.request().postDataJSON(),fields=body.structuredQuery.select.fields.map(x=>x.fieldPath);requests.push(body);
   assert.equal(body.structuredQuery.where.fieldFilter.value.stringValue,'finished');assert.ok(!fields.includes('logs'));assert.ok(!fields.includes('scoreState'));assert.equal(body.structuredQuery.limit,undefined);
   const games=overrides||await page.evaluate(()=>structuredClone(mock.games));
   const rows=Object.entries(games).filter(([,g])=>g.status==='finished').map(([id,g])=>{const values={};for(const key of fields){if(g[key]==null)continue;values[key]=typeof g[key]==='number'?{integerValue:String(g[key])}:key.endsWith('Date')?{timestampValue:g[key]}:{stringValue:g[key]};}return {document:{name:'projects/okayama-girls/databases/(default)/documents/games/'+id,fields:values}};});
   return route.fulfill({json:rows.length?rows:[{readTime:'2026-12-14T03:00:00Z'}],headers:{'Access-Control-Allow-Origin':'*'}}).catch(()=>{});
  }
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
   if(u.hostname==='firestore.googleapis.com'){
    assert.equal(route.request().method(),'POST');assert.ok(route.request().headers().authorization?.startsWith('Bearer '));
    if(mode==='hold'){pending.push(route);await page.evaluate(()=>mock.overviewRequested++);return;}
    if(mode==='fail')return route.fulfill({status:503,json:{error:{message:'mock unavailable'}},headers:{'Access-Control-Allow-Origin':'*'}});
    return projected(route);
   }
   if(u.origin===ORIGIN&&u.pathname==='/assets/home-championship-text-v9.90.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(__dirname,'../assets/home-championship-text-v9.90.png'))});
   if(u.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
   if(u.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
   if(u.hostname==='white-leaf-338b.4khrhp97z8.workers.dev')return route.fulfill({json:{features:{},places:[],slides:[],items:[],folders:[]},headers:{'Access-Control-Allow-Origin':'*'}});
   external.push(u.href);return route.abort();
  });
  page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  async function fresh(){await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();await page.locator('.nav-btn[data-tab="stats"]').click();}
  await fresh();await page.locator('.team-game-card').first().waitFor();assert.equal(await page.locator('.team-game-card').count(),2);assert.equal(await page.evaluate(()=>!!mock.fullDelivered),false);assert.match(await page.locator('#team-game-list').innerText(),/2005/);assert.equal(await page.evaluate(()=>mock.writes.length),0);
  for(const width of [360,390,430]){await page.setViewportSize({width,height:844});const b=await page.locator('#team-stats-retry').boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=width);}
  await page.setViewportSize({width:390,height:844});await page.locator('#team-stats-panel').screenshot({path:'/workspace/scratch/v9.97-team-overview.png'});
  // The complete feed then replaces the overview; edited old games remain live.
  await page.evaluate(()=>{mock.games.history.opponent='過去試合の訂正後';mock.holdGames=false;mock.emitGames();});await page.waitForFunction(()=>document.getElementById('team-game-list').textContent.includes('過去試合の訂正後'));await page.locator('#stats-view-button').click();await page.locator('[data-stat-card="p1"]').waitFor();
  assert.equal(await page.locator('[data-stat-card="p1"] [data-stat-detail="hits"] .value').textContent(),'3');
  await page.evaluate(()=>{mock.games.history.logs.push({mode:'攻撃',batterId:'p1',result:'単打'});mock.emitGames();});await page.waitForFunction(()=>document.querySelector('[data-stat-card="p1"] [data-stat-detail="hits"] .value')?.textContent==='4');
  // Both requests stall. A deadline exposes retry, without inventing zero results.
  mode='hold';await fresh();await page.waitForFunction(()=>mock.overviewRequested>0);await page.waitForFunction(()=>document.getElementById('team-game-list').textContent.includes('取得できませんでした'));
  assert.equal(await page.locator('#team-stats-wins').innerText(),'—');assert.match(await page.locator('#team-stats-summary').innerText(),/取得未完了/);
  mode='ok';await page.locator('#team-stats-retry').click();await page.locator('.team-game-card').first().waitFor();assert.equal(await page.locator('.team-game-card').count(),2);for(const route of pending.splice(0))await projected(route);
  // Late old projected results cannot override a newly received full snapshot.
  mode='hold';await fresh();await page.waitForFunction(()=>mock.overviewRequested>0);const stale=await page.evaluate(()=>structuredClone(mock.games));await page.evaluate(()=>{mock.games.history.opponent='新しい完全データ';mock.holdGames=false;mock.emitGames();});await page.waitForFunction(()=>document.getElementById('team-game-list').textContent.includes('新しい完全データ'));for(const route of pending.splice(0))await projected(route,stale);assert.match(await page.locator('#team-game-list').innerText(),/新しい完全データ/);
  // Logout while both reads are pending, then a different account with no games.
  mode='hold';await fresh();await page.waitForFunction(()=>mock.overviewRequested>0);await page.evaluate(()=>mock.logout());await page.locator('#login-screen').waitFor();mode='ok';await page.evaluate(async()=>{mock.games={};mock.holdGames=true;await mock.login('u2');});await page.locator('#app-screen:not(.hidden)').waitFor();await page.locator('.nav-btn[data-tab="stats"]').click();await page.waitForFunction(()=>document.getElementById('team-game-list').textContent.includes('対象の試合結果はありません'));
  for(const route of pending.splice(0))await projected(route,stale);assert.equal(await page.locator('.team-game-card').count(),0);assert.equal(await page.evaluate(()=>mock.writes.length),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.ok(requests.length>0);
  console.log('PASS: projected results before a stalled full feed, 360/390/430px, all years, full-feed recovery and historical edits, stalled-read deadline/retry, stale result suppression and logout/account isolation. Deadlines accelerated only in test; no production traffic/writes.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
