// Actual stats list, revision UI, LIVE iframe and custom action; no production traffic.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const fixture=fs.readFileSync(path.join(__dirname,'live-finish.browser.cjs'),'utf8').split('\n(async()=>{')[0];
const {html,ORIGIN,sdk:baseSdk}=vm.runInNewContext(fixture+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
const sdk=baseSdk.replace('runTransaction=async()=>{}',`runTransaction=async(db,fn)=>{
 if(mock.holdTransaction){mock.holdTransaction=false;await new Promise(resolve=>mock.releaseTransaction=resolve);}
 if(mock.failTransaction){mock.failTransaction=false;throw Error('offline');}
 const updates=[];await fn({get:async ref=>snap(ref.path.split('/')[1],mock.games[ref.path.split('/')[1]]),update:(ref,data)=>updates.push({path:ref.path,data:JSON.parse(JSON.stringify(data))})});
 for(const u of updates){mock.writes.push({...u,transaction:true});mock.games[u.path.split('/')[1]]={...mock.games[u.path.split('/')[1]],...u.data};}mock.emitGames?.();
}`)+`\nif(!mock.revisionFixture){mock.revisionFixture=true;mock.games.saved_game.status='finished';}`;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),errors=[],external=[];
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
   if(u.origin===ORIGIN&&u.pathname==='/assets/home-championship-text-v9.90.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(__dirname,'../assets/home-championship-text-v9.90.png'))});
   if(u.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
   if(u.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
   if(u.hostname==='white-leaf-338b.4khrhp97z8.workers.dev')return route.fulfill({json:{features:{},places:[],slides:[],items:[],folders:[]},headers:{'Access-Control-Allow-Origin':'*'}});
   external.push(u.href);return route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();await page.locator('.nav-btn[data-tab="stats"]').click();
  const before=await page.evaluate(()=>structuredClone(mock.games.saved_game)),statsBefore=await page.evaluate(()=>structuredClone(mock.stats));
  const open=()=>page.locator('[data-revise-game="saved_game"]').click(),save=()=>page.locator('#log-revision-save').click();
  await open();assert.equal(await page.locator('#revision-opponent').inputValue(),'模擬相手');await page.locator('#revision-opponent').fill('保存しない相手');await page.locator('#log-revision-close').click();assert.equal(await page.evaluate(()=>mock.writes.length),0);
  await open();await page.locator('#revision-game-name').fill('冬季大会');await page.locator('#revision-opponent').fill('訂正した対戦相手');
  for(const width of [360,390,430]){await page.setViewportSize({width,height:844});const b=await page.locator('#revision-opponent').boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=width);}
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>mock.failTransaction=true);await save();await page.waitForFunction(()=>document.getElementById('revision-message').textContent.includes('保存できませんでした'));
  assert.equal(await page.locator('#revision-opponent').inputValue(),'訂正した対戦相手');await page.evaluate(()=>mock.holdTransaction=true);await save();await page.waitForFunction(()=>!!mock.releaseTransaction);await page.locator('#log-revision-save').evaluate(el=>el.click());await page.evaluate(()=>mock.releaseTransaction());
  await page.locator('#log-revision-modal').waitFor({state:'hidden'});await page.waitForFunction(()=>document.getElementById('team-game-list').textContent.includes('訂正した対戦相手'));
  const after=await page.evaluate(()=>mock.games.saved_game);for(const key of ['logs','inningScores','teamScore','opponentScore','eventDate','status','eventId'])assert.deepEqual(after[key],before[key]);assert.deepEqual(await page.evaluate(()=>mock.stats),statsBefore);
  assert.deepEqual(await page.evaluate(()=>mock.writes[0].data&&Object.keys(mock.writes[0].data).sort()),['eventName','opponent','updatedAt','updatedBy']);assert.equal(await page.evaluate(()=>mock.writes.length),1);
  // A later editor cannot overwrite another name or recreate a deleted game.
  await open();await page.locator('#revision-opponent').fill('古い画面の訂正');await page.evaluate(()=>{mock.games.saved_game.opponent='別端末の訂正';mock.emitGames();});await save();await page.waitForFunction(()=>document.getElementById('revision-message').textContent.includes('別の操作'));assert.equal(await page.evaluate(()=>mock.games.saved_game.opponent),'別端末の訂正');await page.locator('#log-revision-close').click();
  await open();await page.locator('#revision-opponent').fill('削除後の訂正');const saved=await page.evaluate(()=>structuredClone(mock.games.saved_game));await page.evaluate(()=>{delete mock.games.saved_game;mock.emitGames();});await save();await page.waitForFunction(()=>document.getElementById('revision-message').textContent.includes('削除'));assert.equal(await page.evaluate(()=>!!mock.games.saved_game),false);await page.locator('#log-revision-close').click();await page.evaluate(g=>{mock.games.saved_game=g;mock.emitGames();},saved);
  // Edit a past play using the actual custom no-ball action, and save its name together.
  await open();await page.locator('#revision-opponent').fill('再編集後の相手');await page.locator('[data-revision-edit]').first().click();
  let frame=await(await page.locator('#revision-score-frame').elementHandle()).contentFrame();await frame.locator('#noBallBtn').click();await frame.locator('[data-noball="custom"]').click();
  await frame.locator('#scoreField_customReason').fill('IPアウト');await frame.locator('#scoreToolsForm button[type="submit"]').click();assert.match(await frame.locator('.score-form-error').innerText(),/扱いを選択/);
  await frame.locator('#scoreField_battingCount').selectOption('ab');await frame.locator('#scoreToolsForm button[type="submit"]').click();assert.equal(await page.evaluate(()=>mock.games.saved_game.logs.some(l=>l.customReason==='IPアウト')),false);
  await frame.getByRole('button',{name:'打点を確認',exact:true}).click();await frame.getByRole('button',{name:'この内容で確定',exact:true}).click();await page.locator('#revision-score-commit').click();await save();await page.locator('#log-revision-modal').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>mock.games.saved_game.opponent),'再編集後の相手');assert.equal(await page.evaluate(()=>mock.games.saved_game.logs.find(l=>l.customReason==='IPアウト').outsRecorded),1);assert.equal(await page.evaluate(()=>mock.stats['games/saved_game/playerStats/p1'].batting.so),0);assert.equal(await page.evaluate(()=>mock.stats['games/saved_game/playerStats/p1'].batting.ab),1);
  // Resume and rename an active game, then save again without reverting the metadata.
  await page.locator('.nav-btn[data-tab="home"]').click();await page.locator('#home-score-mode-button').click();await page.locator('#live-resume-details summary').click();await page.selectOption('#live-resume-select','saved_game');await page.locator('#live-start-button').click();await page.locator('#live-order-close').click();assert.match(await page.locator('#live-game-title').innerText(),/再編集後の相手/);
  await page.locator('#live-revision-button').click();await page.locator('#revision-opponent').fill('LIVE訂正後');await save();await page.locator('#log-revision-modal').waitFor({state:'hidden'});await page.locator('#live-draft-save-button').click();assert.equal(await page.evaluate(()=>mock.games.saved_game.opponent),'LIVE訂正後');
  frame=await(await page.locator('#live-v98-frame').elementHandle()).contentFrame();await frame.locator('#noBallBtn').click();await frame.locator('[data-noball="custom"]').click();await frame.locator('#scoreField_customReason').fill('IPアウト');await frame.locator('#scoreField_battingCount').selectOption('none');await frame.locator('#scoreToolsForm button[type="submit"]').click();await frame.getByRole('button',{name:'打点を確認',exact:true}).click();await frame.getByRole('button',{name:'この内容で確定',exact:true}).click();
  await page.locator('#live-draft-save-button').click();await page.waitForFunction(()=>mock.games.saved_game.logs.some(l=>l.inning===2&&l.customReason==='IPアウト'));await frame.locator('#undoBtn').click();await page.locator('#live-draft-save-button').click();await page.waitForFunction(()=>!mock.games.saved_game.logs.some(l=>l.inning===2&&l.customReason==='IPアウト'));
  await page.locator('#live-revision-button').click();await page.locator('#revision-opponent').fill('別アカウントへ持ち越さない');await page.evaluate(()=>mock.holdTransaction=true);await save();await page.waitForFunction(()=>!!mock.releaseTransaction);await page.evaluate(()=>mock.logout());await page.locator('#login-screen').waitFor();await page.evaluate(()=>mock.releaseTransaction());await page.evaluate(()=>mock.login('u2'));await page.locator('#app-screen:not(.hidden)').waitFor();assert.equal(await page.locator('#log-revision-modal').isVisible(),false);assert.equal(await page.evaluate(()=>mock.games.saved_game.opponent),'LIVE訂正後');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: 360/390/430px, stats-list rename/cancel/failure retry/double-save/conflict/deletion, names-only data protection, combined name+custom IP-out revision and stats, LIVE rename/persistence/custom/Undo, logout during transaction. All traffic mocked.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
