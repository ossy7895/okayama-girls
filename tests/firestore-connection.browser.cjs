// Shared Firestore initialization and reads across features. All data and HTTP are mocked.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const fixture=fs.readFileSync(path.join(__dirname,'live-finish.browser.cjs'),'utf8').split('\n(async()=>{')[0];
const {html,ORIGIN,sdk:baseSdk}=vm.runInNewContext(fixture+'\n({html,sdk,ORIGIN})',{require,__dirname,console,Buffer});
const check=`if(!mock.transportSettings?.experimentalForceLongPolling||mock.transportSettings.experimentalAutoDetectLongPolling!==false)throw Error('mock WebChannel offline');(mock.connectionReads||=[]).push(`;
const sdk=baseSdk
 .replace('export const getDoc=async r=>{','export const getDoc=async r=>{'+check+'r.path);')
 .replace('export const getDocs=async r=>{','export const getDocs=async r=>{'+check+'r.path);')
 .replace('export function onSnapshot(ref,cb,...rest){','export function onSnapshot(ref,cb,...rest){'+check+'ref.path);')
 .replace("date:'2027-12-01T00:00:00Z'","date:new Date(Date.now()+86400000).toISOString()")
 .replace("snapshot(ref.path==='events'?events:ref.path==='members'?mock.members.map(m=>snap(m.id,m)):[])","snapshot(ref.path==='events'?events:ref.path==='notices'?[snap('notice_1',{text:'共通接続の連絡確認',dateLabel:'テスト投稿日',createdAt:new Date().toISOString()})]:ref.path==='members'?mock.members.map(m=>snap(m.id,m)):[])")
 +`\nif(!mock.connectionFixture){mock.connectionFixture=true;mock.games.saved_game.status='finished';}`;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),errors=[],external=[];
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Asia/Tokyo'});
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
  await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();assert.equal(await page.locator('#role-badge').innerText(),'admin');
  await page.waitForFunction(()=>document.getElementById('home-notice-text').textContent.includes('共通接続の連絡確認'));assert.match(await page.locator('#home-next-name').innerText(),/変更後の予定名/);
  await page.locator('.nav-btn[data-tab="attendance"]').click();await page.waitForFunction(()=>document.getElementById('event-list').textContent.includes('変更後の予定名'));
  await page.locator('.nav-btn[data-tab="members"]').click();await page.waitForFunction(()=>document.getElementById('tab-members').textContent.includes('検証選手1'));
  await page.locator('.nav-btn[data-tab="stats"]').click();await page.locator('.team-game-card').waitFor();await page.locator('[data-revise-game="saved_game"]').click();await page.locator('#log-revision-modal:not(.hidden)').waitFor();assert.equal(await page.locator('#revision-opponent').inputValue(),'模擬相手');await page.locator('#log-revision-close').click();
  const reads=await page.evaluate(()=>mock.connectionReads);for(const name of ['users/admin','notices','events','members','games','games/saved_game'])assert.ok(reads.includes(name),name);
  assert.equal(await page.evaluate(()=>mock.writes.length),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: shared forced-long-polling initialization precedes profile, notices, events, members and games reads; all views and existing-game revision load; no production traffic or writes.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
