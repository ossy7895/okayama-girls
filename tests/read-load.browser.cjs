// Real HTML, fictional 38-event history; every request intercepted, no backend traffic.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const prefix=fs.readFileSync(path.join(__dirname,'read-recovery.browser.cjs'),'utf8').split('\n(async()=>{')[0];
const {html,sdk:baseSdk,ORIGIN}=vm.runInNewContext(prefix+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
const sdk=baseSdk.replace(/^const events=.+;$/m,"const events=Array.from({length:38},(_,i)=>snap((i<8?'future-':'past-')+(i<8?i:i-8),{name:'模擬予定'+i,type:'練習',date:new Date(Date.now()+(i<8?i+1:-(i-7))*86400000).toISOString(),place:'模擬球場'}));if(!mock.scopeFixture){mock.scopeFixture=true;mock.holdPaths=events.map(e=>'events/'+e.id+'/attendance');}");
assert.notEqual(sdk,baseSdk);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),errors=[],external=[];
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
  if(u.hostname==='firestore.googleapis.com')return route.fulfill({status:503,json:{error:{status:'UNAVAILABLE'}},headers:{'Access-Control-Allow-Origin':'*'}});
  if(u.origin===ORIGIN&&u.pathname.startsWith('/assets/'))return route.fulfill({body:fs.readFileSync(path.join(__dirname,'..',u.pathname))});
  if(u.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
  if(u.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
  if(u.hostname==='white-leaf-338b.4khrhp97z8.workers.dev')return route.fulfill({json:{features:{},places:[],slides:[],items:[],folders:[]},headers:{'Access-Control-Allow-Origin':'*'}});
  external.push(u.href);return route.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 const reads=()=>page.evaluate(()=>mock.readRecords.filter(r=>r.path.endsWith('/attendance')&&r.active()).map(r=>r.path));
 const release=id=>page.evaluate(id=>{const p='events/'+id+'/attendance';mock.holdPaths=mock.holdPaths.filter(x=>x!==p);mock.readRecords.filter(r=>r.path===p&&r.active()).forEach(r=>r.emit());},id);
 await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();await page.waitForFunction(()=>mock.readRecords.some(r=>r.path==='events/future-0/attendance'));assert.deepEqual(await reads(),['events/future-0/attendance']);assert.match(await page.locator('#home-attendance-count').innerText(),/読み込んで/);
 await page.locator('.nav-btn[data-tab="stats"]').click();assert.deepEqual(await reads(),[]);
 await page.locator('.nav-btn[data-tab="attendance"]').click();await page.waitForFunction(()=>mock.readRecords.filter(r=>r.path.endsWith('/attendance')&&r.active()).length===3);assert.equal(await page.locator('.attendance-event-card').count(),8);assert.ok((await reads()).every(p=>p.includes('/future-')));
 assert.equal(await page.locator('[data-event-id="future-0"] [data-summary="present"] .value').innerText(),'—');await page.locator('[data-toggle-event="future-0"]').click();assert.match(await page.locator('#attendance-members-future-0').innerText(),/読み込んで/);
 await release('future-0');await page.waitForFunction(()=>mock.readRecords.filter(r=>r.path.endsWith('/attendance')&&r.active()).length===4);assert.equal(await page.locator('[data-event-id="future-0"] [data-summary="present"] .value').innerText(),'0');assert.equal(await page.locator('#attendance-members-future-0 select').count(),12);
 await page.locator('#past-events-button').click();await page.waitForFunction(()=>mock.readRecords.filter(r=>r.path.endsWith('/attendance')&&r.active()).length===3);assert.equal(await page.locator('.attendance-event-card').count(),30);assert.ok((await reads()).every(p=>p.includes('/past-')));
 await page.evaluate(()=>mock.readRecords.find(r=>r.path.endsWith('/attendance')&&r.active()).fail('resource-exhausted'));await page.locator('.nav-btn[data-tab="stats"]').click();assert.deepEqual(await reads(),[]);assert.match(await page.locator('#data-read-message').innerText(),/利用制限/);await page.locator('#data-read-retry').click();assert.match(await page.locator('#data-read-hint').innerText(),/秒後/);
 assert.equal(await page.evaluate(()=>mock.reads.filter(p=>p.endsWith('/attendance')).length),0);assert.equal(await page.evaluate(()=>mock.writes.length),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('PASS: home 1 / other screens 0; initial pending 3; 30 past events read only in past view; unreceived counts vs confirmed empty; no duplicate getDocs; quota guard after navigation; no writes or real traffic.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
