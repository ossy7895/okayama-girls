// Actual parent/iframe UI and persistence; every request uses fictional fixtures.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const fixture=fs.readFileSync(path.join(__dirname,'live-finish.browser.cjs'),'utf8').split('\n(async()=>{')[0];
const {html,sdk,ORIGIN}=vm.runInNewContext(fixture+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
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
  await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();await page.locator('#home-score-mode-button').click();
  async function resume(){if(!await page.locator('#live-resume-select').isVisible())await page.locator('#live-resume-details summary').click();await page.selectOption('#live-resume-select','saved_game');await page.locator('#live-start-button').click();await page.locator('#live-game-panel.live-fullscreen').waitFor();await page.locator('#live-order-close').click();return (await page.locator('#live-v98-frame').elementHandle()).contentFrame();}
  let frame=await resume();
  await frame.locator('#noBallBtn').click();await frame.locator('[data-noball="walk"]').click();await frame.getByRole('button',{name:'打点を確認',exact:true}).click();await frame.getByRole('button',{name:'この内容で確定',exact:true}).click();
  await frame.locator('#helmetFirst').click();const other=frame.locator('[data-runner-action="reason"]');assert.equal(await other.innerText(),'その他');await other.click();
  const reason=()=>frame.locator('#scoreField_reason'),custom=()=>frame.locator('#scoreField_customReason'),submit=()=>frame.locator('#scoreToolsForm button[type="submit"]');
  assert.equal(await custom().isVisible(),false);await reason().selectOption('custom');assert.equal(await custom().isVisible(),true);assert.equal(await custom().evaluate(el=>document.activeElement===el),true);
  await submit().click();assert.equal(await custom().evaluate(el=>el.validity.valueMissing),true);assert.equal(await frame.locator('#scoreToolsDialog').isVisible(),true);
  await custom().fill('　 ');await submit().click();assert.match(await frame.locator('.score-form-error').innerText(),/理由を1〜160文字/);
  await custom().fill('審判確認後の進塁');await reason().selectOption('捕逸');assert.equal(await custom().isVisible(),false);assert.equal(await custom().isDisabled(),true);await reason().selectOption('custom');assert.equal(await custom().inputValue(),'審判確認後の進塁');
  for(const width of [360,390,430]){await page.setViewportSize({width,height:844});const b=await custom().boundingBox();assert.ok(b&&b.width>0&&b.x>=0&&b.x+b.width<=width);}
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/workspace/scratch/v9.95-runner-custom.png'});
  await frame.locator('#scoreField_to').selectOption('second');await submit().click();await frame.locator('#scoreToolsDialog').waitFor({state:'hidden'});
  await page.waitForFunction(()=>mock.games.saved_game.logs.some(l=>l.customReason==='審判確認後の進塁'));
  assert.equal(await page.evaluate(()=>mock.games.saved_game.logs.find(l=>l.customReason).result),'その他');
  await page.locator('#live-save-exit-button').click();await page.locator('#live-start-panel').waitFor();frame=await resume();
  await frame.locator('#helmetSecond').waitFor();await frame.locator('.log-section summary').click();assert.equal(await frame.locator('#logList').innerText().then(t=>t.includes('審判確認後の進塁')),true);
  // Text remains text, including HTML-like input, when shown in the score log.
  await frame.locator('#helmetSecond').click();await frame.locator('[data-runner-action="reason"]').click();await reason().selectOption('custom');
  const literal='<img src=x onerror=alert(1)> & 任意の理由';await custom().fill(literal);await frame.locator('#scoreField_to').selectOption('third');await submit().click();
  assert.equal(await frame.locator('#logList img').count(),0);assert.ok((await frame.locator('#logList').innerText()).includes(literal));
  await frame.locator('#undoBtn').click();await frame.locator('#helmetSecond').waitFor();assert.equal((await frame.locator('#logList').innerText()).includes(literal),false);
  // Cancelling a later draft leaves the saved reason intact.
  await frame.locator('#helmetSecond').click();await frame.locator('[data-runner-action="reason"]').click();await reason().selectOption('custom');await custom().fill('保存しない理由');await frame.locator('#scoreToolsClose').click();
  assert.equal(await frame.locator('#scoreToolsDialog').isVisible(),false);await page.locator('#live-draft-save-button').click();
  await page.waitForFunction(()=>mock.games.saved_game.logs.some(l=>l.customReason==='審判確認後の進塁')&&!mock.games.saved_game.logs.some(l=>l.customReason==='保存しない理由'||l.customReason?.startsWith('<img')));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: runner その他, preset/custom switching, focus/required/whitespace validation, 360/390/430px, confirmed official save/resume, literal text, Undo and cancellation. All traffic mocked.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
