// Real parent HTML and embedded score frame; every network request is intercepted.
// All accounts, schedules, games and writes below are fictional and stay in memory.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),ORIGIN='https://okayama.test';
const sdk=`
window.mock ||= {games:{
 old:{eventId:'scheduled',eventName:'保存された大会名',eventDate:'2026-10-01T04:00:00.000Z',opponent:'過去チームA',side:'先攻',status:'in_progress',teamScore:3,logs:[],inning:2},
 other:{eventName:'試合',eventDate:'2026-10-02T04:00:00.000Z',opponent:'過去チームB',side:'後攻',status:'suspended',logs:[]},
 duplicate:{eventName:'試合',eventDate:'2026-09-01T04:00:00.000Z',opponent:'過去チームA',status:'finished'},
 escaped:{eventDate:'2026-09-03T04:00:00.000Z',opponent:'<img src=x onerror=alert(1)>',status:'finished'},
 practice_fake:{opponent:'練習の相手',status:'in_progress'}},writes:[],reads:[],failWrite:false,loseWrite:false,failHistory:false,holdRead:false};const mock=window.mock;
const user={uid:'admin',email:'mock@example.test',getIdToken:async()=>'mock'},auth=mock.auth ||= {currentUser:user};
export const initializeApp=()=>({}),getAuth=()=>auth,getFirestore=()=>({}),initializeFirestore=(app,settings)=>{if(settings.experimentalForceLongPolling!==true||settings.experimentalAutoDetectLongPolling!==false)throw Error('Unexpected Firestore transport settings');window.mock.transportSettings=settings;return {};};
export const disableNetwork=async()=>{mock.networkPauses=(mock.networkPauses||0)+1;},enableNetwork=async()=>{mock.networkResumes=(mock.networkResumes||0)+1;};
export function onAuthStateChanged(a,cb){mock.callback=cb;setTimeout(()=>cb(a.currentUser),0);return ()=>{};}
mock.logout=async()=>{auth.currentUser=null;await mock.callback(null);};mock.login=async(uid='admin')=>{auth.currentUser={...user,uid};await mock.callback(auth.currentUser);};
export const signInWithEmailAndPassword=async()=>{},signOut=()=>mock.logout();
const reference=(db,...parts)=>({path:parts.join('/')});export const doc=reference,collection=reference,query=(r,...constraints)=>({...r,constraints}),orderBy=()=>({}),where=(field,op,value)=>({where:{field,op,value}}),limit=()=>({}),startAfter=()=>({}),arrayUnion=(...v)=>v,arrayRemove=(...v)=>v;
const snap=(id,data)=>({id,exists:()=>!!data,data:()=>structuredClone(data)}),snapshot=values=>({docs:values,forEach(fn){values.forEach(fn);}});
const events=[snap('scheduled',{name:'変更後の予定名',type:'試合',date:'2027-12-01T00:00:00Z',opponent:'予定の相手',place:'球場'})];
export const getDoc=async r=>{
 mock.reads.push(r.path);
 if(r.path.startsWith('users/'))return snap('admin',{role:'admin'});
 if(r.path.startsWith('games/')){if(mock.holdRead){mock.holdRead=false;await new Promise(resolve=>mock.releaseRead=resolve);}return snap(r.path.slice(6),mock.games[r.path.slice(6)]);}
 return snap('setting',null);
};
export const getDocs=async r=>{mock.reads.push(r.path);if(r.path==='games'){if(mock.failHistory)throw Error('offline');return snapshot(Object.entries(mock.games).map(([id,d])=>snap(id,d)));}return snapshot([]);};
export function onSnapshot(ref,cb,...rest){const error=typeof cb==='function'?rest[0]:rest[1];if(typeof cb!=='function')cb=rest[0];let active=true;const render=()=>{if(!active)return;let gameRows;if(ref.path==='games'){gameRows=Object.entries(mock.games).filter(([,g])=>(ref.constraints||[]).every(c=>!c.where||g[c.where.field]===c.where.value));const next=JSON.stringify(gameRows);if(render.lastGames===next)return;render.lastGames=next;mock.gameDeliveries=(mock.gameDeliveries||0)+1;}cb(ref.path.startsWith('settings/')?snap('settings',null):ref.path==='games'?snapshot(gameRows.map(([id,d])=>snap(id,d))):snapshot(ref.path==='events'?events:[]));};setTimeout(()=>{if(active&&ref.path==='games'&&mock.failHistory){error?.(Error('offline'));return;}render();},0);if(ref.path==='games'){mock.gameFeeds ||= [];mock.gameFeeds.push({render,error:()=>active&&error?.(Error('offline'))});mock.updateWatch=render;mock.emitGames=()=>mock.gameFeeds.forEach(f=>f.render());mock.failGamesFeeds=()=>mock.gameFeeds.forEach(f=>f.error());}return ()=>{active=false;};}
export const Timestamp={fromDate:d=>({toDate:()=>new Date(d),toJSON:()=>d.toISOString()}),now:()=>new Date()};
export const setDoc=async(r,data)=>{const d=JSON.parse(JSON.stringify(data));mock.writes.push({path:r.path,data:d});if(mock.failWrite){mock.failWrite=false;throw Error('offline');}if(r.path.startsWith('games/')&&r.path.split('/').length===2)mock.games[r.path.slice(6)]={...mock.games[r.path.slice(6)],...d};mock.emitGames?.();if(mock.loseWrite){mock.loseWrite=false;throw Error('lost response');}};
export const addDoc=async()=>{throw Error('unexpected addDoc');},updateDoc=async()=>{throw Error('unexpected updateDoc');},deleteDoc=async()=>{throw Error('unexpected deleteDoc');},runTransaction=async()=>{};
`;
(async()=>{
 const errors=[],external=[];const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'America/Los_Angeles'});
  await context.route('**/*',async route=>{const url=new URL(route.request().url());
   if(url.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
   if(url.origin===ORIGIN&&url.pathname==='/assets/home-championship-text-v9.90.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(__dirname,'../assets/home-championship-text-v9.90.png'))});
   if(url.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
   if(url.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
   if(url.hostname==='white-leaf-338b.4khrhp97z8.workers.dev')return route.fulfill({json:{features:{},places:[],slides:[],items:[],folders:[]},headers:{'Access-Control-Allow-Origin':'*'}});
   external.push(url.href);return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let accept=true;page.on('dialog',dialog=>accept?dialog.accept():dialog.dismiss());
  await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();
  await page.locator('#home-score-mode-button').click();await page.waitForFunction(()=>document.querySelectorAll('#live-resume-select option').length===5);
  assert.equal(await page.locator('#live-event-select').count(),0);
  const opponent=page.locator('#live-match-opponent'),popup=page.locator('#live-opponent-popup');
  await opponent.tap();await popup.waitFor();assert.deepEqual(await page.locator('[data-opponent-index]').allTextContents(),['過去チームB','過去チームA','<img src=x onerror=alert(1)>']);
  assert.equal(await page.locator('#live-opponent-options img').count(),0);
  await opponent.fill('チームA');assert.equal(await page.locator('[data-opponent-index]').count(),1);
  await page.locator('[data-opponent-index="0"]').tap();assert.equal(await opponent.inputValue(),'過去チームA');assert.equal(await popup.isVisible(),false);
  await opponent.tap();await popup.waitFor();await opponent.press('Escape');assert.equal(await popup.isVisible(),false);
  await opponent.fill('');await opponent.press('ArrowUp');await opponent.press('Enter');assert.equal(await opponent.inputValue(),'<img src=x onerror=alert(1)>');
  await opponent.fill('');await opponent.press('ArrowDown');await opponent.press('Enter');assert.equal(await opponent.inputValue(),'過去チームB');
  await opponent.fill('未登録の相手');assert.equal(await popup.isVisible(),false);
  // Calendar dropdowns clamp leap days. The selected time must be JST even in a US browser.
  await page.selectOption('#live-match-year','2028');await page.selectOption('#live-match-month','2');await page.selectOption('#live-match-day','29');await page.selectOption('#live-match-year','2027');assert.equal(await page.inputValue('#live-match-day'),'28');
  const date=async(y,m,d,h,min)=>{for(const [key,value]of Object.entries({year:y,month:m,day:d,hour:h,minute:min}))await page.selectOption('#live-match-'+key,String(value));};
  await date(2027,4,1,0,15);await opponent.fill('新しい相手');
  await page.locator('#live-start-button').click();await page.locator('#live-side-cancel').click();assert.equal(await page.evaluate(()=>mock.writes.length),0);
  // Save failures retain the draft and pending ID. Retrying an ambiguous success never creates a second game.
  await page.evaluate(()=>mock.loseWrite=true);await page.locator('#live-start-button').click();await page.locator('[data-live-side-choice="先攻"]').click();
  await page.waitForFunction(()=>document.getElementById('live-entry-status').textContent.includes('保存できません'));
  const pending=await page.evaluate(()=>mock.writes.at(-1).path);assert.match(pending,/games\/manual_/);assert.equal(await opponent.inputValue(),'新しい相手');
  await page.locator('#live-start-button').click();await page.locator('#live-game-panel.live-fullscreen').waitFor();await page.locator('#live-order-close').click();
  const game=await page.evaluate(id=>mock.games[id],pending.slice(6));assert.equal(game.eventDate,'2027-03-31T15:15:00.000Z');assert.equal(game.opponent,'新しい相手');assert.equal(game.eventId,'');assert.equal(game.eventName,'試合');assert.equal(game.batterId,'');
  assert.match(await page.locator('#live-game-title').innerText(),/2027\/4\/1.*0:15.*新しい相手/);
  assert.equal(await page.evaluate(()=>Object.keys(mock.games).filter(id=>id.startsWith('manual_')).length),1);
  // Changing a hidden draft never changes the match metadata of a later save.
  await page.evaluate(()=>{document.getElementById('live-match-opponent').value='別の入力';document.getElementById('live-match-hour').value='23';});
  await page.locator('#live-draft-save-button').click();await page.waitForFunction(()=>mock.writes.length>=2);
  assert.equal(await page.evaluate(()=>mock.writes.at(-1).data.opponent),'新しい相手');assert.equal(await page.evaluate(()=>mock.writes.at(-1).data.eventDate),'2027-03-31T15:15:00.000Z');
  await page.locator('#live-close-button').click();await page.locator('#live-start-panel').waitFor();
  // Reopen a legacy game using its existing ID and stored metadata, without taking metadata from the schedule.
  await page.locator('#live-resume-details summary').click();await page.selectOption('#live-resume-select','old');
  await page.locator('#live-start-button').click();await page.locator('#live-game-panel.live-fullscreen').waitFor();await page.locator('#live-order-close').click();
  assert.match(await page.locator('#live-game-title').innerText(),/2026\/10\/1.*13:00.*過去チームA/);
  await page.locator('#live-draft-save-button').click();await page.waitForFunction(()=>mock.writes.at(-1).path==='games/old');
  assert.equal(await page.evaluate(()=>mock.writes.at(-1).data.eventName),'保存された大会名');assert.equal(await page.evaluate(()=>mock.writes.at(-1).data.eventDate),'2026-10-01T04:00:00.000Z');
  await page.locator('#live-close-button').click();
  // Missing selected games cannot be recreated by a resume attempt.
  await page.selectOption('#live-resume-select','other');await page.evaluate(()=>delete mock.games.other);const before=await page.evaluate(()=>mock.writes.length);
  await page.locator('#live-start-button').click();await page.waitForFunction(()=>document.getElementById('live-entry-status').textContent.includes('削除されています'));assert.equal(await page.evaluate(()=>mock.writes.length),before);
  // Changing the form clears the resume selection instead of rewriting the old game.
  await page.selectOption('#live-resume-select','old');await opponent.fill('別チーム');assert.equal(await page.inputValue('#live-resume-select'),'');
  // A late read after logout must not open a match or write under a different account.
  await page.selectOption('#live-resume-select','old');await page.evaluate(()=>mock.holdRead=true);await page.locator('#live-start-button').click();await page.waitForFunction(()=>!!mock.releaseRead);
  await page.evaluate(async()=>{await mock.logout();mock.releaseRead();});await page.locator('#login-screen').waitFor();assert.equal(await page.evaluate(()=>mock.writes.length),before);
  await page.evaluate(()=>mock.login('member2'));await page.locator('#app-screen:not(.hidden)').waitFor();assert.equal(await opponent.inputValue(),'');
  // History failures keep typed input and offer retry; new names remain valid.
  await page.evaluate(()=>{mock.failHistory=true;mock.failGamesFeeds();});await page.locator('.nav-btn[data-tab="home"]').click();await page.locator('#home-score-mode-button').click();await opponent.fill('入力を保持');
  await page.waitForFunction(()=>document.getElementById('live-entry-status').textContent.includes('更新エラー'));assert.equal(await opponent.inputValue(),'入力を保持');
  await page.evaluate(()=>mock.failHistory=false);await page.locator('#live-resume-details summary').click();await page.locator('#live-history-refresh').click();await page.waitForFunction(()=>document.getElementById('live-entry-status').textContent==='');
  // Team records and spectator display use the selected match date/time and opponent, including the JST fiscal-year boundary.
  await page.evaluate(id=>{mock.games[id].status='finished';mock.emitGames();},pending.slice(6));
  await page.locator('#team-stats-view-button').click();await page.waitForFunction(()=>document.getElementById('team-game-list').textContent.includes('新しい相手'));
  assert.match(await page.locator('#team-game-list').innerText(),/2027\/4\/1.*0:15.*2027年度/);
  await page.locator('.nav-btn[data-tab="home"]').click();await page.locator('#home-watch-button').click();await page.selectOption('#watch-game',pending.slice(6));
  assert.match(await page.locator('#watch-game option:checked').innerText(),/2027\/4\/1.*0:15.*新しい相手/);assert.match(await page.locator('#watch-content').innerText(),/2027\/4\/1.*0:15/);assert.match(await page.locator('#watch-content').innerText(),/新しい相手/);
  await page.locator('.nav-btn[data-tab="home"]').click();await page.locator('#home-score-mode-button').click();await opponent.fill('');await opponent.focus();await popup.waitFor();
  await page.locator('#live-start-panel').screenshot({path:'/tmp/okayama-v9.91-live-entry.png'});
  for(const width of [375,390]){await page.setViewportSize({width,height:844});assert.ok(await page.locator('#live-start-panel').evaluate(el=>el.scrollWidth<=el.clientWidth));}
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: real HTML mobile entry, suggestions, JST date/time, leap days, cancel, ambiguous save retry, metadata isolation, legacy resume, deleted game, logout, history errors, records/watch, and widths 375/390. No production traffic.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
