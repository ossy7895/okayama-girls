// Real application with 13 fictional games; every network call intercepted.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const prefix=fs.readFileSync(path.join(__dirname,'read-recovery.browser.cjs'),'utf8').split('\n(async()=>{')[0];
const {html,sdk:baseSdk,ORIGIN}=vm.runInNewContext(prefix+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
const sdk=baseSdk.replace("cb(ref.path.startsWith('settings/')?","record.deliveries=(record.deliveries||0)+1;cb(ref.path.startsWith('settings/')?")+"\nif(!mock.menuFixture){mock.menuFixture=true;mock.games=Object.fromEntries(Array.from({length:13},(_,i)=>['menu-'+i,{eventName:'模擬試合',opponent:'模擬相手',eventDate:'2026-12-01T00:00:00Z',status:i===12?'in_progress':'finished',teamScore:1,opponentScore:0,logs:[]}]));}";
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),errors=[],external=[];
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await context.route('**/*',async route=>{const u=new URL(route.request().url());
  if(u.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
  if(u.hostname==='firestore.googleapis.com')return route.fulfill({status:503,json:{error:{status:'UNAVAILABLE'}},headers:{'Access-Control-Allow-Origin':'*'}});
  if(u.origin===ORIGIN&&u.pathname.startsWith('/assets/'))return route.fulfill({body:fs.readFileSync(path.join(__dirname,'..',u.pathname))});
  if(u.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
  if(u.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
  if(u.hostname==='white-leaf-338b.4khrhp97z8.workers.dev')return route.fulfill({json:{features:{},places:[],slides:[],items:[],folders:[]},headers:{'Access-Control-Allow-Origin':'*'}});
  external.push(u.href);return route.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 const feeds=()=>page.evaluate(()=>mock.readRecords.filter(r=>r.path==='games'&&r.active()).map(r=>({constraints:r.constraints,deliveries:r.deliveries||0})));
 await page.goto(ORIGIN);await page.waitForFunction(()=>document.getElementById('home-wins').textContent==='12');let before=await feeds();assert.equal(before.length,1);assert.equal(before[0].constraints[0].where.value,'finished');
 await page.evaluate(()=>{for(let i=0;i<100;i++){mock.games['menu-12'].teamScore=i;mock.emitGames();}});assert.deepEqual(await feeds(),before);assert.equal(await page.locator('#home-wins').innerText(),'12');
 await page.locator('.nav-btn[data-tab="members"]').click();assert.deepEqual(await feeds(),[]);await page.locator('.nav-btn[data-tab="home"]').click();await page.waitForFunction(()=>mock.readRecords.filter(r=>r.path==='games'&&r.active()).length===1);
 await page.evaluate(()=>{mock.games['menu-0'].teamScore=0;mock.games['menu-0'].opponentScore=2;mock.emitGames();});await page.waitForFunction(()=>document.getElementById('home-wins').textContent==='11'&&document.getElementById('home-losses').textContent==='1');
 await page.evaluate(()=>{delete mock.games['menu-1'];mock.emitGames();});await page.waitForFunction(()=>document.getElementById('home-wins').textContent==='10');assert.match(await page.locator('#home-record-games').innerText(),/終了試合 11/);
 await page.locator('.nav-btn[data-tab="stats"]').click();await page.waitForFunction(()=>mock.readRecords.some(r=>r.path==='games'&&r.active()&&r.constraints.length===0));assert.equal((await feeds()).length,1);await page.locator('#stats-view-button').click();await page.locator('#player-stats-panel:not(.hidden)').waitFor();
 await page.locator('.nav-btn[data-tab="home"]').click();await page.waitForFunction(()=>mock.readRecords.some(r=>r.path==='games'&&r.active()&&r.constraints[0]?.where?.value==='finished'));assert.equal((await feeds()).length,1);
 for(const width of [320,390,430]){await page.setViewportSize({width,height:844});const b=await page.locator('#home-team-record').boundingBox().catch(()=>null);if(b)assert.ok(b.x>=0&&b.x+b.width<=width);assert.equal(await page.locator('.nav-btn').count(),4);}
 await page.locator('.nav-btn[data-tab="attendance"]').click();assert.deepEqual(await feeds(),[]);assert.equal(await page.evaluate(()=>mock.writes.length),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('PASS: menu completed-only query; 100 LIVE saves generate zero menu callbacks; historical correction/deletion reflected; other screens zero games feeds; stats complete feed; no duplicate active games feed; mobile navigation unchanged; no writes or production traffic.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
