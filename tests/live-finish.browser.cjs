// Actual app HTML, iframe, finish button, games writes and stats rendering; all data/HTTP is mocked.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const source=fs.readFileSync(path.join(__dirname,'live-entry.browser.cjs'),'utf8').split('(async()=>{')[0];
const {html,ORIGIN,sdk:originalSdk}=vm.runInNewContext(source+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
let sdk=originalSdk.replace('const mock=window.mock;',`const mock=window.mock;
if(!mock.finishFixture){mock.finishFixture=true;mock.stats={'games/saved_game/playerStats/stale':{batting:{h:99}}};
 mock.members=Array.from({length:12},(_,i)=>({id:'p'+(i+1),name:'検証選手'+(i+1),num:String(i+1),memberType:'player'}));
 mock.games={saved_game:{eventId:'',eventName:'試合',opponent:'模擬相手',eventDate:'2026-11-15T01:00:00Z',updatedAt:'2026-11-15T01:00:00Z',entrySource:'manual',side:'先攻',status:'in_progress',inning:2,half:'表',teamScore:3,opponentScore:1,inningScores:{team:{1:3},opponent:{1:1}},batterId:'p1',pitcherId:'p1',battingOrder:mock.members.slice(0,9).map(m=>m.id),battingIndex:0,fieldingPositions:Object.fromEntries(mock.members.slice(0,9).map((m,i)=>[m.id,['投','捕','一','二','三','遊','左','中','右'][i]])),logs:[{id:'hit-1',inning:1,half:'表',mode:'攻撃',batterId:'p1',playerId:'p1',playerName:'検証選手1',result:'単打',rbi:1}],scoreRules:{sport:'softball',innings:7}}};
}`)
.replace("snapshot(ref.path==='events'?events:[])","snapshot(ref.path==='events'?events:ref.path==='members'?mock.members.map(m=>snap(m.id,m)):[])")
.replace('export const getDocs=async r=>{',`export const getDocs=async r=>{if(r.path.endsWith('/playerStats')){if(mock.holdStatsRead){mock.holdStatsRead=false;await new Promise(resolve=>mock.releaseStatsRead=resolve);}return {docs:Object.entries(mock.stats).filter(([p])=>p.startsWith(r.path+'/')).map(([p,d])=>({...snap(p.split('/').at(-1),d),ref:{path:p}}))};}`)
.replace("mock.writes.push({path:r.path,data:d});if(mock.failWrite)","mock.writes.push({path:r.path,data:d});if(d.status==='finished'&&mock.holdFinish){mock.holdFinish=false;await new Promise(resolve=>mock.releaseFinish=resolve);}if(mock.failWrite)")
.replace("if(r.path.startsWith('games/')&&r.path.split('/').length===2)","if(r.path.includes('/playerStats/')){if(mock.failStats){mock.failStats=false;throw Error('stats denied');}mock.stats[r.path]=d;}if(r.path.startsWith('games/')&&r.path.split('/').length===2)")
.replace("deleteDoc=async()=>{throw Error('unexpected deleteDoc');}","deleteDoc=async r=>{mock.writes.push({path:r.path,operation:'delete'});delete mock.stats[r.path];}");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),errors=[],external=[],dialogs=[];let accept=true;
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await context.route('**/*',async route=>{const u=new URL(route.request().url());
   if(u.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
   if(u.origin===ORIGIN&&u.pathname==='/assets/home-championship-text-v9.90.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(__dirname,'../assets/home-championship-text-v9.90.png'))});
   if(u.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
   if(u.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
   if(u.hostname==='white-leaf-338b.4khrhp97z8.workers.dev')return route.fulfill({json:{features:{},places:[],slides:[],items:[],folders:[]},headers:{'Access-Control-Allow-Origin':'*'}});
   external.push(u.href);return route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push({type:d.type(),message:d.message()});return d.type()==='confirm'&&!accept?d.dismiss():d.accept();});
  async function fresh(){await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();}
  async function resume(){await page.locator('#home-score-mode-button').click();await page.locator('#live-resume-details summary').click();await page.selectOption('#live-resume-select','saved_game');await page.locator('#live-start-button').click();await page.locator('#live-game-panel.live-fullscreen').waitFor();await page.locator('#live-order-close').click();await page.locator('#live-finish-button').waitFor();}
  const finish=()=>page.locator('#live-finish-button'),state=()=>page.evaluate(()=>mock.games.saved_game.status);
  await fresh();await resume();assert.equal(await page.locator('#live-finish-button').count(),1);assert.equal(await finish().innerText(),'試合終了・成績へ反映');assert.equal(await page.locator('#live-game-panel > .live-body').isVisible(),false);
  assert.equal(await finish().evaluate(el=>!!el.closest('.live-v98-topbar')&&!el.closest('.live-body')),true);
  for(const [width,height]of [[360,667],[375,667],[390,844],[430,932]]){await page.setViewportSize({width,height});const b=await finish().boundingBox();assert.ok(b&&b.y>=0&&b.y+b.height<=height&&b.height>=44);assert.ok((await page.locator('#live-v98-frame').boundingBox()).height>=250);}
  await page.setViewportSize({width:390,height:844});await page.locator('#live-game-panel').screenshot({path:'/workspace/scratch/v9.94-live-finish.png'});
  accept=false;await finish().click();accept=true;assert.equal(await state(),'in_progress');assert.equal(await page.evaluate(()=>mock.writes.length),0);
  // Include a confirmed play from the actual child UI immediately before finishing.
  const scoreFrame=await(await page.locator('#live-v98-frame').elementHandle()).contentFrame();
  await scoreFrame.evaluate(()=>noBallAction('walk'));
  await page.waitForFunction(()=>document.getElementById('play-log').textContent.includes('四球'));
  // A real visible click must save exactly this existing game and prevent a duplicate finish.
  await page.evaluate(()=>mock.holdFinish=true);await finish().click();await page.waitForFunction(()=>!!mock.releaseFinish);assert.equal(await finish().isDisabled(),true);assert.equal(await page.locator('#live-game-panel').evaluate(el=>el.inert),true);
  await page.evaluate(()=>document.getElementById('live-finish-button').dispatchEvent(new MouseEvent('click',{bubbles:true})));assert.equal(await page.evaluate(()=>mock.writes.filter(w=>w.data?.status==='finished').length),1);
  await page.evaluate(()=>mock.releaseFinish());await page.locator('#team-stats-panel').waitFor();await page.locator('.team-game-card').waitFor();assert.equal(await state(),'finished');assert.match(await page.locator('#team-stats-summary').innerText(),/全年度・終了試合 1試合/);assert.equal(await page.locator('#team-stats-wins').innerText(),'1');
  assert.equal(await page.evaluate(()=>mock.stats['games/saved_game/playerStats/p1'].batting.h),1);assert.equal(await page.evaluate(()=>mock.stats['games/saved_game/playerStats/p1'].batting.bb),1);assert.equal(await page.evaluate(()=>!!mock.stats['games/saved_game/playerStats/stale']),false);assert.equal(await page.evaluate(()=>Object.keys(mock.games).length),1);
  await page.locator('#stats-view-button').click();await page.locator('[data-stat-card="p1"]').waitFor();assert.equal(await page.locator('[data-stat-card="p1"] [data-stat-detail="hits"] .value').textContent(),'1');
  // Failed final game save must leave the input available and allow retry.
  await fresh();await resume();await page.evaluate(()=>mock.failWrite=true);await finish().click();await page.waitForFunction(()=>!document.getElementById('live-finish-button').disabled);assert.equal(await state(),'in_progress');assert.equal(await page.locator('#live-game-panel.live-fullscreen').isVisible(),true);assert.equal(await page.locator('#live-game-panel').evaluate(el=>el.inert),false);
  await finish().click();await page.locator('.team-game-card').waitFor();assert.equal(await state(),'finished');
  // Failed playerStats persistence retains the saved score, shows an error and retries in-place.
  await fresh();await resume();await page.evaluate(()=>mock.failStats=true);await finish().click();await page.waitForFunction(()=>document.getElementById('live-save-state').textContent.includes('成績集計エラー'));assert.equal(await state(),'finished');assert.equal(await finish().isEnabled(),true);assert.equal(await page.locator('#live-game-panel.live-fullscreen').isVisible(),true);assert.ok(dialogs.some(d=>d.type==='alert'&&d.message.includes('試合データは保存')));
  await finish().click();await page.locator('.team-game-card').waitFor();assert.equal(await page.evaluate(()=>mock.stats['games/saved_game/playerStats/p1'].batting.h),1);assert.equal(await page.locator('.team-game-card').count(),1);
  // Practice uses the same visible position while staying out of official games/stats.
  await fresh();await page.locator('#home-score-mode-button').click();await page.locator('.feature-practice summary').click();await page.locator('#practice-start').click();assert.equal(await finish().innerText(),'練習を終了');await finish().click();await page.locator('#live-start-panel').waitFor();assert.equal(await page.evaluate(()=>mock.writes.length),0);assert.equal(await state(),'in_progress');
  // A delayed stats read cannot delete or write after logout/account change.
  await fresh();await resume();await page.evaluate(()=>mock.holdStatsRead=true);await finish().click();await page.waitForFunction(()=>!!mock.releaseStatsRead);await page.evaluate(()=>mock.logout());await page.locator('#login-screen').waitFor();await page.evaluate(()=>mock.releaseStatsRead());await page.evaluate(()=>mock.login('u2'));await page.locator('#app-screen:not(.hidden)').waitFor();
  assert.equal(await page.evaluate(()=>mock.writes.filter(w=>w.operation==='delete'||w.path.includes('/playerStats/')).length),0);assert.equal(await page.locator('#live-game-panel').evaluate(el=>el.inert),false);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: visible single finish button at 360/375/390/430px; existing-game resume; cancellation; in-flight lock/double-click; finished games and individual stats; save/stat failure retries; practice isolation; logout during stats read. No production traffic.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
