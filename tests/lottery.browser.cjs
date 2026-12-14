// Actual finish dialog, result cards and past-game correction. All data and HTTP are mocked.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const fixture=fs.readFileSync(path.join(__dirname,'game-revision.browser.cjs'),'utf8').split('\n(async()=>{')[0];
const {html,ORIGIN,sdk:baseSdk}=vm.runInNewContext(fixture+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
const sdk=baseSdk+`\nif(!mock.lotteryFixture){mock.lotteryFixture=true;const original=structuredClone(mock.games.saved_game);
 mock.makeLot=(id,team,opponent,decision='')=>({...structuredClone(original),eventName:'表示例',opponent:'サンプル'+id,teamScore:team,opponentScore:opponent,inningScores:{team:{1:team},opponent:{1:opponent}},tieDecision:decision});
 mock.games={win:mock.makeLot('A',4,2),loss:mock.makeLot('B',2,4),lotwin:mock.makeLot('C',3,3,'lottery-win'),lotloss:mock.makeLot('D',3,3,'lottery-loss'),draw:mock.makeLot('E',2,2,'draw')};
 mock.games.running={...mock.makeLot('F',3,3),status:'in_progress'};
}`;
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
  await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();await page.waitForFunction(()=>document.getElementById('home-record-games').textContent.includes('終了試合 5'));assert.equal(await page.locator('#home-wins').innerText(),'2');assert.equal(await page.locator('#home-losses').innerText(),'2');assert.equal(await page.locator('#home-draws').innerText(),'1');
  await page.locator('.nav-btn[data-tab="stats"]').click();await page.locator('.team-game-card').first().waitFor();assert.equal(await page.locator('#team-stats-winrate').innerText(),'.500');
  const card=id=>page.locator('.team-game-card').filter({has:page.locator('[data-revise-game="'+id+'"]')});
  for(const [id,badge,label]of [['lotwin','勝','抽選勝ち'],['lotloss','敗','抽選負け'],['draw','分','抽選なし']]){assert.equal(await card(id).locator('.team-game-result').innerText(),badge);assert.equal(await page.locator('[data-game-tie-label="'+id+'"]').innerText(),label);}
  assert.equal(await card('win').locator('[data-game-tie-label]').count(),0);assert.equal(await card('loss').locator('[data-game-tie-label]').count(),0);
  for(const width of [360,390,430]){await page.setViewportSize({width,height:844});for(const id of ['lotwin','lotloss','draw']){
   const label=await page.locator('[data-game-tie-label="'+id+'"]').boundingBox(),edit=await page.locator('[data-revise-game="'+id+'"]').boundingBox(),opponent=await card(id).locator('.team-game-score-opp').boundingBox(),deleteButton=await page.locator('[data-delete-game="'+id+'"]').boundingBox();assert.ok(label&&edit&&opponent&&deleteButton);assert.ok(label.x>=opponent.x+opponent.width-1);assert.ok(label.y+label.height<=edit.y+1);assert.ok(deleteButton.x+deleteButton.width<=width);assert.ok(Math.abs(label.x+label.width/2-edit.x-edit.width/2)<2);
  }}
  await page.setViewportSize({width:390,height:844});await page.locator('#team-stats-panel').screenshot({path:'/workspace/scratch/v9.99-lottery-cards.png'});assert.doesNotMatch(await page.locator('#team-stats-panel').innerText(),/勝＝|負＝|分＝/);assert.equal(await page.locator('[data-game-tie-label]').evaluateAll(els=>els.some(el=>el.style.borderStyle==='dashed'||el.style.outlineStyle==='dashed')),false);
  // Existing-game correction changes only its tie decision, preserving score/logs/player stats.
  const before=await page.evaluate(()=>({game:structuredClone(mock.games.lotwin),stats:structuredClone(mock.stats)}));await page.locator('[data-revise-game="lotwin"]').click();assert.equal(await page.locator('#revision-tie-decision').inputValue(),'lottery-win');await page.selectOption('#revision-tie-decision','lottery-loss');await page.locator('#log-revision-save').click();await page.locator('#log-revision-modal').waitFor({state:'hidden'});await page.waitForFunction(()=>document.getElementById('team-stats-wins').textContent==='1'&&document.getElementById('team-stats-losses').textContent==='3');
  const after=await page.evaluate(()=>({game:mock.games.lotwin,stats:mock.stats}));for(const key of ['teamScore','opponentScore','inningScores','logs','eventDate','status'])assert.deepEqual(after.game[key],before.game[key]);assert.deepEqual(after.stats,before.stats);assert.deepEqual(await page.evaluate(()=>Object.keys(mock.writes.at(-1).data).sort()),['tieDecision','updatedAt','updatedBy']);
  await page.locator('[data-revise-game="lotwin"]').click();await page.selectOption('#revision-tie-decision','draw');await page.locator('#log-revision-close').click();assert.equal(await page.evaluate(()=>mock.games.lotwin.tieDecision),'lottery-loss');
  async function resume(){await page.locator('.nav-btn[data-tab="home"]').click();await page.locator('#home-score-mode-button').click();if(!await page.locator('#live-resume-select').isVisible())await page.locator('#live-resume-details summary').click();await page.selectOption('#live-resume-select','running');await page.locator('#live-start-button').click();await page.locator('#live-order-close').click();}
  const finish=()=>page.locator('#live-finish-button'),modal=()=>page.locator('#tie-finish-modal');
  await resume();await finish().click();await modal().waitFor();assert.equal(await page.locator('#tie-finish-draw').isChecked(),true);assert.match(await page.locator('#tie-finish-score').innerText(),/3 − 3/);await page.locator('#tie-finish-cancel').click();await modal().waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>mock.games.running.status),'in_progress');assert.equal(await finish().isDisabled(),false);
  await finish().click();await page.locator('#tie-finish-win').check();assert.match(await page.locator('#tie-finish-summary').innerText(),/抽選勝ち.*勝に1加算/);
  for(const width of [360,390,430]){await page.setViewportSize({width,height:844});const b=await page.locator('#tie-finish-confirm').boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=width);}
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/workspace/scratch/v9.99-lottery-input.png'});
  await page.evaluate(()=>mock.holdFinish=true);await page.locator('#tie-finish-confirm').click();await page.waitForFunction(()=>!!mock.releaseFinish);await finish().evaluate(el=>el.click());await page.evaluate(()=>mock.releaseFinish());await modal().waitFor({state:'hidden'});await page.locator('.team-game-card').first().waitFor();
  assert.equal(await page.evaluate(()=>mock.games.running.tieDecision),'lottery-win');assert.equal(await page.evaluate(()=>mock.games.running.teamScore),3);assert.equal(await page.evaluate(()=>mock.games.running.opponentScore),3);assert.equal(await page.evaluate(()=>mock.writes.filter(w=>w.path==='games/running'&&w.data?.status==='finished').length),1);assert.equal(await page.locator('[data-game-tie-label="running"]').innerText(),'抽選勝ち');assert.equal(await page.evaluate(()=>mock.stats['games/running/playerStats/p1'].pitching.wins),0);
  // Reopening retains the decision; a failed final save retains the newly chosen value for retry.
  await resume();await finish().click();assert.equal(await page.locator('#tie-finish-win').isChecked(),true);await page.locator('#tie-finish-loss').check();await page.evaluate(()=>mock.failWrite=true);await page.locator('#tie-finish-confirm').click();await page.waitForFunction(()=>document.getElementById('live-save-state').textContent.includes('保存エラー'));await finish().click();assert.equal(await page.locator('#tie-finish-loss').isChecked(),true);await page.locator('#tie-finish-confirm').click();await page.locator('.team-game-card').first().waitFor();assert.equal(await page.locator('[data-game-tie-label="running"]').innerText(),'抽選負け');
  await resume();await finish().click();await page.locator('#tie-finish-draw').check();await page.locator('#tie-finish-confirm').click();await page.locator('.team-game-card').first().waitFor();assert.equal(await page.locator('[data-game-tie-label="running"]').innerText(),'抽選なし');assert.equal(await card('running').locator('.team-game-result').innerText(),'分');assert.equal(await page.locator('.team-game-card').count(),6);
  // Closing with Escape and logout during the choice cannot finish a different context.
  await resume();await finish().click();await page.keyboard.press('Escape');await modal().waitFor({state:'hidden'});await finish().click();await page.evaluate(()=>mock.logout());await page.locator('#login-screen').waitFor();assert.equal(await modal().isVisible(),false);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: ordinary/lottery/no-lottery totals and unchanged tied runs; 360/390/430px label above edit and right of scores, no yellow frame/legend; result-only correction; tied finish/cancel/double-save/retry/reopen; no automatic pitcher awards; Escape/logout. All data and traffic mocked.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
