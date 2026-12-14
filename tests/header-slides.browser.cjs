// Real HTML + Worker; every HTTP request is intercepted. No production data is used.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),ORIGIN='https://okayama.test',API='https://white-leaf-338b.4khrhp97z8.workers.dev';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=','base64');
class R2{
 objects=new Map();n=0;
 async get(key){const o=this.objects.get(key);return o?{...o,body:o.value,json:async()=>JSON.parse(o.value)}:null;}
 async put(key,value,options={}){const prior=this.objects.get(key),condition=options.onlyIf;if(condition?.etagMatches&&condition.etagMatches!==prior?.etag||condition instanceof Headers&&prior)return null;const o={value,etag:'e'+(++this.n),httpMetadata:options.httpMetadata};this.objects.set(key,o);return o;}
 async delete(key){this.objects.delete(key);}
 async list({prefix}){return {objects:[...this.objects.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false};}
}
(async()=>{
 const {default:worker}=await import('../cloudflare/album/worker.mjs'),r2=new R2(),errors=[],requests=[];
 const env={MEDIA:r2,FIREBASE_WEB_API_KEY:'mock',FIREBASE_SERVICE_ACCOUNT:'mock-configured',MEDIA_SIGNING_KEY:'mock-signing-key-of-more-than-32-characters',ALLOWED_ORIGIN:ORIGIN};
 globalThis.fetch=async(url,options)=>String(url).includes('accounts:lookup')?Response.json({users:[{localId:JSON.parse(options.body).idToken}]}):Response.json({fields:{role:{stringValue:options.headers.Authorization.includes('member')?'member':'admin'}}});
 const api=async(body,token='admin')=>worker.fetch(new Request(API+'/header-slides',{method:body?'POST':'GET',headers:{Origin:ORIGIN,Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
 const read=async()=>(await api()).json();
 for(const name of ['1番の写真.png','2番の写真.png']){const state=await read();assert.equal((await api({version:state.version,operationId:crypto.randomUUID(),action:'add',name,photo:{type:'image/png',data:png.toString('base64')}})).status,200);}
 const sdk=`const user={uid:window.mockRole||'admin',email:'mock@example.test',getIdToken:async()=>window.mockRole||'admin'},auth={currentUser:user};let callback;
 export const initializeApp=()=>({}),getAuth=()=>auth,getFirestore=()=>({}),initializeFirestore=(app,settings)=>{if(settings.experimentalForceLongPolling!==true||settings.experimentalAutoDetectLongPolling!==false)throw Error('Unexpected Firestore transport settings');return {};};
 export function onAuthStateChanged(a,cb){callback=cb;setTimeout(()=>cb(a.currentUser),0);return ()=>{};}
 export const signInWithEmailAndPassword=async()=>{},signOut=async()=>{auth.currentUser=null;await callback(null);};
 const reference=(db,...parts)=>({path:parts.join('/')});export const doc=reference,collection=reference,query=r=>r,orderBy=()=>({}),where=()=>({}),limit=()=>({}),startAfter=()=>({}),arrayUnion=(...v)=>v,arrayRemove=(...v)=>v;
 export const getDoc=async()=>({exists:()=>true,data:()=>({role:window.mockRole||'admin'})}),getDocs=async()=>({docs:[],forEach(){}});
 export function onSnapshot(ref,cb,...rest){if(typeof cb!=='function')cb=rest[0];let active=true;setTimeout(()=>{if(!active)return;cb(ref.path==='settings/header'?{exists:()=>true,data:()=>({url:'https://assets.test/original.png'})}:ref.path.startsWith('settings/')?{exists:()=>false,data:()=>({})}:{docs:[],forEach(){}});},0);return ()=>{active=false;};}
 export const Timestamp={fromDate:d=>d,now:()=>new Date()};export const addDoc=async()=>{throw Error('Unexpected production-style write');},updateDoc=addDoc,setDoc=addDoc,deleteDoc=addDoc,runTransaction=addDoc;`;
 let loseNextWrite=false,holdPhoto=false,photoStarted,releasePhoto;
 const handle=async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin===ORIGIN&&url.pathname==='/assets/home-championship-text-v9.90.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(__dirname,'../assets/home-championship-text-v9.90.png'))});
  if(url.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
  if(url.hostname==='assets.test')return route.fulfill({contentType:'image/png',body:png});
  if(url.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
  if(url.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
  if(url.origin!==API)throw Error('Blocked unexpected request: '+request.url());
  requests.push({path:url.pathname,method:request.method(),body:request.postDataJSON()});
  if(holdPhoto&&/^\/header-slides\/[^/]+\/photo$/.test(url.pathname)){holdPhoto=false;photoStarted();await new Promise(resolve=>releasePhoto=resolve);}
  const response=await worker.fetch(new Request(request.url(),{method:request.method(),headers:{...request.headers(),origin:ORIGIN},...(request.postDataBuffer()?{body:request.postDataBuffer()}:{})}),env);
  if(loseNextWrite&&url.pathname==='/header-slides'&&request.method()==='POST'){loseNextWrite=false;return route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':ORIGIN},json:{error:'service_unavailable'}});}
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 };
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await context.route('**/*',handle);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  const bannerLoaded=page.waitForResponse(r=>new URL(r.url()).pathname==='/assets/home-championship-text-v9.90.png');
  await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();await(await bannerLoaded).finished();await page.locator('#header-slides-stage:not(.hidden)').waitFor();
  await page.evaluate(()=>window.testSlideName=()=>[...document.querySelectorAll('.header-slide-plane')].filter(i=>i.getAttribute('src')&&i.style.opacity==='1').sort((a,b)=>Number(b.style.zIndex)-Number(a.style.zIndex))[0]?.alt||'');
  const active=()=>page.evaluate(()=>window.testSlideName()),changed=previous=>page.waitForFunction(previous=>window.testSlideName()!==previous,previous,{polling:50});
  await page.waitForFunction(()=>window.testSlideName()==='1番の写真.png',null,{polling:50});
  assert.equal(await page.locator('#header-bg-img').getAttribute('src'),'https://assets.test/original.png');
  const beforeHeight=await page.locator('#header-hero').evaluate(el=>el.getBoundingClientRect().height);assert.equal(beforeHeight,192);
  assert.equal(await page.locator('#header-slides-manage').isVisible(),true);assert.equal(await page.locator('#header-slides-manage').evaluate(el=>el.classList.contains('home-menu-btn')&&!!el.closest('.grid')?.querySelector('#home-score-mode-button')),true);
  assert.equal(await page.locator('#header-slides-admin-row,#header-slides-controls,#header-slides-pause,#header-slides-position').count(),0);
  assert.equal(await page.locator('#home-celebration').getAttribute('aria-label'),'祝 秋季全国大会 優勝！！');
  await page.locator('#home-celebration').screenshot({path:'/tmp/okayama-home-champion-banner.png'});
  // Reset the 3-second clock by leaving and returning home; no visible controls are needed.
  await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+100));await page.locator('.nav-btn[data-tab="attendance"]').click();await page.locator('.nav-btn[data-tab="home"]').click();await page.locator('#header-slides-stage:not(.hidden)').waitFor();
  const first=await active();await page.clock.runFor(2999);assert.equal(await active(),first);await page.clock.runFor(1);await changed(first);
  assert.equal(await page.locator('.header-slide-plane').evaluateAll(images=>images.some(i=>i.style.transition.includes('600ms'))),true);await page.clock.runFor(600);
  const manual=await active();await page.locator('#header-hero').dispatchEvent('pointerdown',{clientX:280,clientY:70,pointerId:1,pointerType:'touch'});await page.locator('#header-hero').dispatchEvent('pointerup',{clientX:160,clientY:75,pointerId:1,pointerType:'touch'});await changed(manual);await page.clock.runFor(600);
  await page.locator('.nav-btn[data-tab="attendance"]').click();assert.equal(await page.locator('#header-slides-stage').isVisible(),false);await page.clock.runFor(9000);assert.equal(await active(),'');assert.equal(await page.locator('#header-bg-img').getAttribute('src'),'https://assets.test/original.png');
  await page.locator('.nav-btn[data-tab="home"]').click();await page.locator('#header-slides-stage:not(.hidden)').waitFor();assert.equal(await page.locator('#header-hero').evaluate(el=>el.getBoundingClientRect().height),beforeHeight);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});assert.equal(await page.locator('#header-slides-stage').isVisible(),false);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'));});await page.locator('#header-slides-stage:not(.hidden)').waitFor();
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches,null,{polling:50});const reduced=await active();await page.clock.runFor(6000);assert.equal(await active(),reduced);
  await page.locator('#header-hero').dispatchEvent('pointerdown',{clientX:280,clientY:70,pointerId:2,pointerType:'touch'});await page.locator('#header-hero').dispatchEvent('pointerup',{clientX:160,clientY:75,pointerId:2,pointerType:'touch'});await changed(reduced);assert.equal(await page.locator('.header-slide-plane').evaluateAll(images=>images.every(i=>getComputedStyle(i).transitionDuration==='0s')),true);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('#header-slides-manage').click();await page.locator('#header-slides-modal:not(.hidden)').waitFor();assert.equal(await page.locator('#header-slides-stage').isVisible(),false);await page.locator('#header-slides-list li').first().waitFor();
  await page.locator('[data-header-down]').first().click();await page.waitForFunction(()=>document.querySelector('#header-slides-list li>span')?.textContent==='1. 2番の写真.png',null,{polling:50});
  await page.locator('#header-slides-file').setInputFiles({name:'<img src=x onerror=alert(1)>.png',mimeType:'image/png',buffer:png});loseNextWrite=true;await page.locator('#header-slides-form button').click();await page.locator('#header-slides-retry:not(.hidden)').waitFor();
  assert.equal(await page.locator('#header-slides-file').evaluate(el=>el.files.length),1);const firstWrite=requests.filter(r=>r.path==='/header-slides'&&r.method==='POST').at(-1).body;await page.locator('#header-slides-retry').click();await page.waitForFunction(()=>document.getElementById('header-slides-count').textContent==='3 / 10枚',null,{polling:50});assert.equal(requests.filter(r=>r.path==='/header-slides'&&r.method==='POST').at(-1).body.operationId,firstWrite.operationId);assert.equal((await read()).slides.length,3);assert.equal(await page.locator('#header-slides-list img').count(),0);
  // A second admin's newer order cannot be overwritten by this older manager.
  let current=await read();await api({version:current.version,operationId:crypto.randomUUID(),action:'reorder',ids:current.slides.map(s=>s.id).reverse()},'admin2');await page.locator('[data-header-down]').first().click();await page.waitForFunction(()=>document.getElementById('header-slides-manager-status').textContent.includes('ほかの更新'),null,{polling:50});await page.locator('#header-slides-reload').click();await page.waitForFunction(()=>document.getElementById('header-slides-retry').classList.contains('hidden'),null,{polling:50});
  await page.waitForFunction(()=>document.querySelector('#header-slides-list li>span')?.textContent.includes('<img'),null,{polling:50});
  await page.locator('[data-header-remove]').first().click();await page.waitForFunction(()=>document.getElementById('header-slides-count').textContent==='2 / 10枚',null,{polling:50});
  await page.locator('#header-slides-close').click();await page.locator('#header-slides-stage:not(.hidden)').waitFor();await page.locator('#tab-home').screenshot({path:'/tmp/okayama-header-home-content.png'});await page.locator('#app-screen > header').screenshot({path:'/tmp/okayama-header-slideshow.png'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  // Zero photos use the untouched legacy header; one photo stays static.
  await page.locator('#header-slides-manage').click();await page.locator('#header-slides-list li').first().waitFor();
  for(let count=2;count>0;count--){await page.locator('[data-header-remove]').first().click();await page.waitForFunction(n=>document.getElementById('header-slides-count').textContent===n+' / 10枚',count-1,{polling:50});}
  await page.locator('#header-slides-close').click();assert.equal(await page.locator('#header-slides-stage').isVisible(),false);assert.equal(await page.locator('#header-bg-img').getAttribute('src'),'https://assets.test/original.png');
  await page.locator('#header-slides-manage').click();await page.locator('#header-slides-file').setInputFiles({name:'one.png',mimeType:'image/png',buffer:png});await page.locator('#header-slides-form button').click();await page.waitForFunction(()=>document.getElementById('header-slides-count').textContent==='1 / 10枚',null,{polling:50});await page.locator('#header-slides-close').click();await page.locator('#header-slides-stage:not(.hidden)').waitFor();assert.equal(await page.locator('#header-slides-controls').isVisible(),false);await page.clock.runFor(9000);assert.equal(await active(),'one.png');
  await page.locator('#logout-button').click();await page.locator('#login-screen:not(.hidden)').waitFor();assert.equal(await page.locator('#header-slides-stage').isVisible(),false);assert.equal(await page.locator('.header-slide-plane[src]').count(),0);assert.equal(await page.locator('#header-slides-list li').count(),0);
  // A member cannot manage photos and a late authenticated photo cannot reappear after logout.
  const member=await browser.newContext({viewport:{width:375,height:812},isMobile:true});await member.addInitScript(()=>window.mockRole='member');await member.route('**/*',handle);const second=await member.newPage();second.on('pageerror',e=>errors.push(e.message));const started=new Promise(resolve=>photoStarted=resolve);holdPhoto=true;
  await second.goto(ORIGIN);await second.locator('#app-screen:not(.hidden)').waitFor();await started;assert.equal(await second.locator('#header-slides-manage').isVisible(),false);const writes=requests.filter(r=>r.method==='POST').length;await second.locator('#header-slides-manage').evaluate(el=>el.click());assert.equal(await second.locator('#header-slides-modal').isVisible(),false);assert.equal(requests.filter(r=>r.method==='POST').length,writes);
  await second.locator('#logout-button').click();releasePhoto();await second.waitForTimeout(100);assert.equal(await second.locator('#header-slides-stage').isVisible(),false);assert.equal(await second.locator('.header-slide-plane[src]').count(),0);
  // An unreadable image also falls back to the original header without a blank frame.
  const only=(await read()).slides[0];r2.objects.get('header-slides/photos/'+only.id).value=Buffer.from('invalid-image');
  const invalid=await member.newPage();invalid.on('pageerror',e=>errors.push(e.message));const badPhoto=invalid.waitForResponse(r=>new URL(r.url()).pathname==='/header-slides/'+only.id+'/photo');await invalid.goto(ORIGIN);await(await badPhoto).finished();await invalid.waitForTimeout(100);assert.equal(await invalid.locator('#header-slides-stage').isVisible(),false);assert.equal(await invalid.locator('#header-bg-img').getAttribute('src'),'https://assets.test/original.png');
  assert.deepEqual(errors,[]);console.log('Header browser checks passed: 3000ms timer, 600ms fade, hidden controls, lower menu, champion banner, swipe, home-only, background/reduced-motion, original/broken-image fallback, 0/1 photos, admin CRUD/retry/conflict, member guard, logout/late response.');console.log(JSON.stringify({mockRequests:requests.length,screenshots:['/tmp/okayama-header-slideshow.png']}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
