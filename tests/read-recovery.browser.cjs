// Actual application and error UI; all users/data/HTTP are mocked.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const fixture=fs.readFileSync(path.join(__dirname,'game-revision.browser.cjs'),'utf8').split('\n(async()=>{')[0];
const base=vm.runInNewContext(fixture+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer}),ORIGIN=base.ORIGIN;
const begin=base.html.indexOf('    // v9.106: session-local read diagnostics;'),end=base.html.indexOf('    let sharedGamesUid=',begin);
const health=base.html.slice(begin,end).replace('},15000);','},180);').replace('Math.max(3000,30000-','Math.max(40,220-').replace('(manual?5000:30000)','(manual?100:220)').replace('readQuotaUntil=Date.now()+60000','readQuotaUntil=Date.now()+3000');
const html=base.html.slice(0,begin)+health+base.html.slice(end);
let sdk=base.sdk.replace('let active=true;const render=()=>{if(!active)return;',[
 'let active=true;',
 'const record={path:ref.path,constraints:ref.constraints||[],active:()=>active,emit:()=>render(),fail(code){if(!active)return;active=false;error?.(Object.assign(Error("PRIVATE_BEARER_TOKEN PRIVATE_BODY"),{code}));}};(mock.readRecords||=[]).push(record);',
 'const render=()=>{if(!active||mock.holdPaths?.includes(ref.path))return;'
].join('\n'));
assert.notEqual(sdk,base.sdk);
sdk=sdk.replace("getIdToken:async()=>'mock'","getIdToken:async()=>{if(mock.holdToken)await new Promise(r=>(mock.tokenReleases||=[]).push(r));return 'PRIVATE_BEARER_TOKEN';}");
sdk=sdk.replace("enableNetwork=async()=>{mock.networkResumes=(mock.networkResumes||0)+1;}","enableNetwork=async()=>{mock.networkResumes=(mock.networkResumes||0)+1;if(!mock.keepBroken){mock.holdPaths=[];for(const r of mock.readRecords||[])r.emit();}}");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),errors=[],external=[];let mode='normal';
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='www.gstatic.com'){
   const paths=['stall','never'].includes(mode)?['settings/eventTypes','settings/header','notices','events','members','games']:[];
   const setup='const mock=window.mock;if(!mock.healthFixture){mock.healthFixture=true;mock.holdPaths='+JSON.stringify(paths)+';mock.keepBroken='+(mode==='never')+';}';
   return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk.replace('const mock=window.mock;',setup)});
  }
  if(u.hostname==='firestore.googleapis.com')return route.fulfill({status:503,json:{error:{status:'UNAVAILABLE'}},headers:{'Access-Control-Allow-Origin':'*'}});
  if(u.origin===ORIGIN&&u.pathname.startsWith('/assets/')){const file=path.join(__dirname,'..',u.pathname);return route.fulfill({contentType:file.endsWith('.webp')?'image/webp':'image/png',body:fs.readFileSync(file)});}
  if(u.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
  if(u.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
  if(u.hostname==='white-leaf-338b.4khrhp97z8.workers.dev')return route.fulfill({json:{features:{},places:[],slides:[],items:[],folders:[]},headers:{'Access-Control-Allow-Origin':'*'}});
  external.push(u.href);return route.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 async function fresh(next='normal'){mode=next;await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();}
 const fail=(ref,code)=>page.evaluate(({ref,code})=>mock.readRecords.filter(r=>r.path===ref&&r.active()).forEach(r=>r.fail(code)),{ref,code});
 await fresh();await page.waitForFunction(()=>mock.readRecords?.length>=5);assert.equal(await page.locator('#data-read-health').isVisible(),false);
 await fail('members','unavailable');await page.waitForFunction(()=>mock.readRecords.filter(r=>r.path==='members').length===2);assert.equal(await page.evaluate(()=>mock.networkPauses||0),0);assert.equal(await page.locator('#data-read-health').isVisible(),true);assert.match(await page.locator('#data-read-message').innerText(),/回復/);
 let report=JSON.parse(await page.locator('#data-read-report').inputValue());assert.ok(report.events.some(e=>e.code==='unavailable'));assert.doesNotMatch(JSON.stringify(report),/PRIVATE_BEARER_TOKEN|PRIVATE_BODY|mock@example|users\/|events\//);
 await page.locator('#data-read-dismiss').click();assert.equal(await page.locator('#data-read-health').isVisible(),false);
 const oldCount=await page.evaluate(()=>mock.readRecords.length);await fail('events','resource-exhausted');await page.waitForTimeout(400);assert.equal(await page.evaluate(()=>mock.readRecords.length),oldCount);assert.match(await page.locator('#data-read-message').innerText(),/利用制限/);
 await page.locator('#data-read-health details summary').click();
 for(const width of [320,390,430]){await page.setViewportSize({width,height:844});const b=await page.locator('#data-read-health').boundingBox();assert.ok(b&&b.x>=0&&b.x+b.width<=width);const r=await page.locator('#data-read-retry').boundingBox();assert.ok(r&&r.width>40);}
 await page.setViewportSize({width:390,height:844});await page.locator('#data-read-health').screenshot({path:'/workspace/scratch/read-recovery-v9106/quota-diagnostic.png'});
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>window.copiedDiagnostic=text}}));await page.locator('#data-read-copy').click();assert.doesNotMatch(await page.evaluate(()=>window.copiedDiagnostic),/PRIVATE_BEARER_TOKEN|PRIVATE_BODY|mock@example/);assert.match(await page.locator('#data-read-copy-status').innerText(),/コピーしました/);
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined}));await page.locator('#data-read-copy').click();assert.match(await page.locator('#data-read-copy-status').innerText(),/選択して/);assert.equal(await page.locator('#data-read-report').evaluate(el=>el.selectionEnd===el.value.length),true);
 await page.locator('#data-read-retry').click();assert.equal(await page.evaluate(()=>mock.readRecords.filter(r=>r.path==='events').length),1);await page.waitForTimeout(3100);await page.locator('#data-read-retry').click();await page.waitForFunction(()=>mock.readRecords.filter(r=>r.path==='events').length===2);assert.equal(await page.evaluate(()=>mock.writes.length),0);
 await fresh('stall');await page.waitForFunction(()=>mock.networkResumes===1);await page.waitForFunction(()=>document.getElementById('data-read-message').textContent.includes('回復'));assert.equal(await page.evaluate(()=>mock.networkPauses),1);
 await fresh('never');await page.waitForFunction(()=>JSON.parse(document.getElementById('data-read-report').value).automaticRetries===2);await page.waitForTimeout(500);assert.equal(await page.evaluate(()=>mock.networkPauses),2);assert.match(await page.locator('#data-read-hint').innerText(),/2回/);
 await fresh('normal');await page.evaluate(()=>window.__ogUpdateWrites=1);await fail('members','unavailable');await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>mock.networkPauses||0),0);assert.equal(await page.evaluate(()=>mock.readRecords.filter(r=>r.path==='members').length),1);assert.match(await page.locator('#data-read-hint').innerText(),/保存/);
 await page.evaluate(()=>window.__ogUpdateWrites=0);await page.locator('#data-read-retry').click();await page.waitForFunction(()=>mock.readRecords.filter(r=>r.path==='members').length===2);
 await fail('events','permission-denied');await page.evaluate(async()=>{await mock.logout();await mock.login('u2');});await page.locator('#app-screen:not(.hidden)').waitFor();assert.equal(await page.locator('#data-read-health').isVisible(),false);await page.waitForFunction(()=>document.getElementById('role-badge').textContent==='admin');
 assert.equal(await page.evaluate(()=>mock.writes.length),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('PASS: healthy UI unchanged; transient target recovery; quota without auto retry; 320/390/430px diagnostics; shared reconnect; max 2 attempts; write guard; login isolation; no writes or real traffic. Timers shortened only in fixture.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
