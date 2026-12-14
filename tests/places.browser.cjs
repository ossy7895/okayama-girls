// Optional browser regression: requires Playwright + Chromium. All network calls are intercepted.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const ORIGIN='https://okayama.test';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=','base64');
class R2{
 objects=new Map();n=0;
 async get(key){const o=this.objects.get(key);return o?{...o,body:o.value,json:async()=>JSON.parse(o.value)}:null;}
 async put(key,value,opts={}){const prev=this.objects.get(key);if(opts.onlyIf?.etagMatches&&prev?.etag!==opts.onlyIf.etagMatches||opts.onlyIf instanceof Headers&&prev)return null;const o={value,etag:'e'+(++this.n),httpMetadata:opts.httpMetadata};this.objects.set(key,o);return o;}
 async delete(key){this.objects.delete(key);}
 async list({prefix}){return {objects:[...this.objects.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false};}
}
(async()=>{
 const {default:worker}=await import('../cloudflare/album/worker.mjs'),r2=new R2(),errors=[],requests=[],eventWrites=[];
 globalThis.fetch=async(url,options)=>{if(String(url).includes('accounts:lookup'))return Response.json({users:[{localId:JSON.parse(options.body).idToken}]});return Response.json({fields:{role:{stringValue:options.headers.Authorization.includes('member')?'member':'admin'}}});};
 const env={MEDIA:r2,FIREBASE_WEB_API_KEY:'mock',FIREBASE_SERVICE_ACCOUNT:'mock-configured',MEDIA_SIGNING_KEY:'mock-signing-key-of-more-than-32-characters',ALLOWED_ORIGIN:ORIGIN};
 let failNextPlaceWrite=false,failNextPlaceList=false,holdPhoto=false,photoStarted,releasePhoto;
 const placeId=crypto.randomUUID(),apiBase='https://white-leaf-338b.4khrhp97z8.workers.dev';
 await worker.fetch(new Request(apiBase+'/places/'+placeId,{method:'PUT',headers:{Origin:ORIGIN,Authorization:'Bearer admin'},body:JSON.stringify({name:'検証球場',address:'岡山市 検証町1',mapUrl:'',version:'',operationId:crypto.randomUUID()})}),env);
 const sdk=`const user={uid:window.mockRole||'admin',email:'mock@example.test',getIdToken:async()=>window.mockRole||'admin'};const auth={currentUser:user};let callback;
 export const initializeApp=()=>({}),getAuth=()=>auth,getFirestore=()=>({}),initializeFirestore=(app,settings)=>{if(settings.experimentalForceLongPolling!==true||settings.experimentalAutoDetectLongPolling!==false)throw Error('Unexpected Firestore transport settings');return {};};
 export function onAuthStateChanged(a,cb){callback=cb;setTimeout(()=>cb(a.currentUser),0);return ()=>{};}
 export const signInWithEmailAndPassword=async()=>{},signOut=async()=>{auth.currentUser=null;await callback(null);};
 const reference=(db,...parts)=>({path:parts.join('/')});export const doc=reference,collection=reference,query=r=>r,orderBy=()=>({}),where=()=>({}),limit=()=>({}),startAfter=()=>({}),arrayUnion=(...v)=>v,arrayRemove=(...v)=>v;
 const snap=(id,data)=>({id,exists:()=>true,data:()=>data});
 const future=new Date(Date.now()+86400000*10);const events=[snap('linked',{name:'ID紐付けの予定',type:'練習',date:future,place:'検証球場',placeId:'${placeId}'}),snap('legacy',{name:'旧予定',type:'練習',date:future,place:'検証球場'}),snap('missing',{name:'未登録の予定',type:'練習',date:future,place:'未登録グラウンド'})];
 export const getDoc=async r=>snap('mock',{role:window.mockRole||'admin'}),getDocs=async()=>({docs:[],forEach(){}});
 export function onSnapshot(ref,cb,...rest){if(typeof cb!=='function')cb=rest[0];let active=true;setTimeout(()=>{if(!active)return;cb(ref.path.startsWith('settings/')?{exists:()=>false,data:()=>({})}:{docs:ref.path==='events'?events:[],forEach(){}});},0);return ()=>{active=false;};}
 export const Timestamp={fromDate:d=>d,now:()=>new Date()};
 export const addDoc=async(r,data)=>{await window.recordEventWrite({kind:'add',path:r.path,data});return {id:'new-event'};},updateDoc=async(r,data)=>window.recordEventWrite({kind:'update',path:r.path,data}),setDoc=async()=>{},deleteDoc=async()=>{},runTransaction=async()=>{};`;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1});
 await context.exposeBinding('recordEventWrite',(_,data)=>eventWrites.push(data));
 const handleRoute=async route=>{
   const request=route.request(),url=new URL(request.url());
  if(url.origin===ORIGIN&&url.pathname==='/assets/home-championship-text-v9.90.png')return route.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(__dirname,'../assets/home-championship-text-v9.90.png'))});
   if(url.origin===ORIGIN)return route.fulfill({contentType:'text/html',body:html});
   if(url.hostname==='www.gstatic.com')return route.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:sdk});
   if(url.hostname==='cdnjs.cloudflare.com')return route.fulfill({contentType:'text/css',body:''});
   if(url.origin===apiBase){
     requests.push({method:request.method(),path:url.pathname,body:request.postDataJSON()});
     if(failNextPlaceList&&request.method()==='GET'&&url.pathname==='/places'){failNextPlaceList=false;return route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':ORIGIN},json:{error:'service_unavailable'}});}
     if(holdPhoto&&url.pathname.endsWith('/photo')){holdPhoto=false;photoStarted();await new Promise(resolve=>releasePhoto=resolve);}
     if(failNextPlaceWrite&&request.method()==='PUT'){failNextPlaceWrite=false;return route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':ORIGIN},json:{error:'service_unavailable'}});}
     const headers=request.headers();headers.origin=ORIGIN;
     const response=await worker.fetch(new Request(request.url(),{method:request.method(),headers,...(request.postDataBuffer()?{body:request.postDataBuffer()}:{})}),env);
     return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   }
   throw Error('Unexpected request (blocked): '+request.url());
 };
 await context.route('**/*',handleRoute);
 const page=await context.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error('Page error:',e.message);});page.on('dialog',d=>d.accept());
 await page.goto(ORIGIN);await page.locator('#app-screen:not(.hidden)').waitFor();
 await page.locator('.nav-btn[data-tab="attendance"]').click();await page.locator('[data-event-place="linked"]').click();
 await page.locator('#place-photo-frame').waitFor();assert.equal(await page.locator('#place-photo-frame').innerText(),'写真未登録');
 await page.locator('[data-place-open]').click();assert.equal(await page.locator('#place-photo-frame').count(),0);assert.equal(await page.locator('[data-place-open]').getAttribute('aria-expanded'),'false');
 await page.locator('[data-place-open]').press('Enter');assert.equal(await page.locator('[data-place-open]').getAttribute('aria-expanded'),'true');await page.locator('#place-photo-frame').waitFor();
 assert.match(await page.locator('.place-card:has([aria-expanded="true"]) .place-actions a').getAttribute('href'),/google\.com\/maps\/search/);
 await page.locator('#tab-map').screenshot({path:'/tmp/okayama-map-detail.png'});
 await page.locator('#tab-map [data-tab="attendance"]').click();await page.locator('[data-event-place="legacy"]').click();await page.locator('#place-photo-frame').waitFor();
 await page.locator('.place-card:has([aria-expanded="true"]) [data-place-edit]').click();await page.locator('#place-name').fill('変更後の球場');await page.locator('#place-address').fill('岡山市 検証町2');
 await page.locator('#place-photo').setInputFiles({name:'mock.png',mimeType:'image/png',buffer:png});failNextPlaceWrite=true;await page.locator('#place-form button[type=submit]').click();await page.waitForFunction(()=>document.getElementById('place-editor-status').textContent.includes('再試行'));assert.equal(await page.locator('#place-name').inputValue(),'変更後の球場');await page.locator('#place-form button[type=submit]').click();
 await page.locator('#place-editor-modal').waitFor({state:'hidden'});assert.equal(requests.filter(r=>r.method==='PUT').at(-1).body.operationId,requests.filter(r=>r.method==='PUT').at(-2).body.operationId);await page.locator('#place-photo-frame img').waitFor();
 assert.ok(await page.locator('#place-photo-frame img').evaluate(img=>img.complete&&img.naturalWidth>0));
 await page.locator('#tab-map [data-tab="attendance"]').click();await page.locator('[data-event-place="linked"]').click();await page.waitForFunction(()=>document.querySelector('.place-card h3')?.textContent==='変更後の球場');
 // Existing IDs survive renames. Old unmatched text opens the map page with an explicit fallback.
 await page.locator('#tab-map [data-tab="attendance"]').click();await page.locator('[data-event-place="missing"]').click();await page.waitForFunction(()=>document.getElementById('place-status').textContent.includes('該当する登録場所'));
 assert.match(await page.locator('#place-list a').getAttribute('href'),/google\.com\/maps\/search/);
 await page.locator('#tab-map [data-tab="attendance"]').click();await page.locator('#add-event-button').click();await page.locator('#event-place-choice').selectOption(placeId);assert.equal(await page.locator('#event-place').inputValue(),'変更後の球場');
 await page.locator('#event-name').fill('模擬予定');await page.locator('#event-date').fill('2026-12-01T09:00');await page.locator('#save-event-button').click();await page.locator('#event-modal').waitFor({state:'hidden'});assert.equal(eventWrites.at(-1).data.placeId,placeId);
 await page.locator('#add-event-button').click();await page.locator('#event-place-choice').selectOption(placeId);await page.locator('#event-place').fill('直接入力');assert.equal(await page.locator('#event-place-choice').inputValue(),'');await page.locator('#cancel-event-button').click();
 await page.locator('.nav-btn[data-tab="home"]').click();await page.locator('#tab-home [data-tab="map"]').click();await page.locator('#place-add').click();await page.locator('#place-name').fill('<img src=x onerror=alert(1)>');await page.locator('#place-address').fill('検証住所');await page.locator('#place-map-url').fill('https://maps.app.goo.gl/mock');await page.locator('#place-form button[type=submit]').click();await page.locator('#place-editor-modal').waitFor({state:'hidden'});
 assert.equal(await page.locator('.place-card h3 img').count(),0);assert.equal(await page.locator('.place-card:has([aria-expanded="true"]) h3').innerText(),'<img src=x onerror=alert(1)>');
 assert.equal(await page.locator('.place-card:has([aria-expanded="true"]) .place-actions a').getAttribute('href'),'https://maps.app.goo.gl/mock');
 await page.locator('.place-card:has([aria-expanded="true"]) [data-place-delete]').click();await page.waitForFunction(()=>document.getElementById('place-status').textContent.includes('削除しました'));
 assert.equal((await r2.list({prefix:'map-places/'})).objects.length,2); // one live and one tombstone
 // Members can use all place actions; requests run through the actual Worker.
 await context.addInitScript(()=>window.mockRole='member');await page.reload();await page.locator('#app-screen:not(.hidden)').waitFor();await page.locator('#tab-home [data-tab="map"]').click();await page.locator('[data-place-open]').waitFor();
 assert.equal(await page.locator('#place-add').isVisible(),true);assert.equal(await page.locator('[data-place-edit]').count(),1);
 await page.locator('[data-place-edit]').click();assert.equal(await page.locator('#place-name').inputValue(),'変更後の球場');await page.locator('#place-cancel').click();
 await page.locator('[data-place-open]').click();await page.locator('#place-photo-frame img').waitFor();await page.locator('#tab-map').screenshot({path:'/tmp/okayama-map-member.png'});
 assert.equal(await page.locator('[data-place-edit]').count(),1);assert.equal(await page.locator('[data-place-delete]').count(),1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.locator('.place-card:has([aria-expanded="true"]) [data-place-edit]').click();await page.locator('#place-name').fill('メンバーが変更した球場');await page.locator('#place-form button[type=submit]').click();await page.locator('#place-editor-modal').waitFor({state:'hidden'});assert.equal(await page.locator('.place-card h3').innerText(),'メンバーが変更した球場');
 await page.locator('#place-add').click();await page.locator('#place-name').fill('メンバー追加の場所');await page.locator('#place-address').fill('岡山市 模擬住所');await page.locator('#place-form button[type=submit]').click();await page.locator('#place-editor-modal').waitFor({state:'hidden'});assert.equal(await page.locator('.place-card:has([aria-expanded="true"]) h3').innerText(),'メンバー追加の場所');
 await page.locator('.place-card:has([aria-expanded="true"]) [data-place-delete]').click();await page.waitForFunction(()=>document.getElementById('place-status').textContent.includes('削除しました'));assert.equal(await page.locator('.place-card h3').innerText(),'メンバーが変更した球場');

 // iOS uses a native app link in the same tab and retains the exact HTTPS fallback.
 assert.equal(await page.locator('.place-map-app').count(),0);
 const longUrl='https://www.google.com/maps/search/?api=1&query=Okayama&query_place_id=mock-place';
 for(const place of [{name:'iOS通常URL',address:'岡山市 模擬住所',mapUrl:longUrl},{name:'iOS短縮URL & 検証',address:'岡山市 模擬住所2',mapUrl:'https://maps.app.goo.gl/mock'}]){
   const response=await worker.fetch(new Request(apiBase+'/places/'+crypto.randomUUID(),{method:'PUT',headers:{Origin:ORIGIN,Authorization:'Bearer member'},body:JSON.stringify({...place,version:'',operationId:crypto.randomUUID()})}),env);assert.equal(response.status,201);
 }
 const ios=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
 await ios.addInitScript(()=>window.mockRole='member');await ios.route('**/*',handleRoute);
 const iphone=await ios.newPage();iphone.on('pageerror',e=>errors.push(e.message));
 await iphone.goto(ORIGIN);await iphone.locator('#app-screen:not(.hidden)').waitFor();await iphone.locator('#tab-home [data-tab="map"]').click();await iphone.locator('.place-card').first().waitFor();
 assert.equal(await iphone.locator('#place-map-app-help').count(),0);assert.equal(await iphone.locator('#place-status').isVisible(),false);
 const longCard=iphone.locator('.place-card').filter({hasText:'iOS通常URL'}),shortCard=iphone.locator('.place-card').filter({hasText:'iOS短縮URL & 検証'}),searchCard=iphone.locator('.place-card').filter({hasText:'メンバーが変更した球場'});
 for(const card of [longCard,shortCard,searchCard])for(const selector of ['.place-map-app','.place-map-web','[data-place-edit]','[data-place-delete]'])assert.equal(await card.locator(selector).isVisible(),true);
 // The toggle shares the action row; there is no reserved blank row beneath it.
 async function checkCompactRow(card){
   const geometry=await card.evaluate(el=>{
     const box=el.getBoundingClientRect(),toggle=el.querySelector('[data-place-open]').getBoundingClientRect(),actions=[...el.querySelectorAll('.place-actions a,.place-actions button')].map(node=>node.getBoundingClientRect());
     return {cardBottom:box.bottom,toggleBottom:toggle.bottom,toggleLeft:toggle.left,toggleTop:toggle.top,toggleHeight:toggle.height,actions:actions.map(a=>({top:a.top,bottom:a.bottom,right:a.right}))};
   });
   assert.ok(geometry.cardBottom-geometry.toggleBottom<=20,JSON.stringify(geometry));assert.equal(geometry.toggleHeight,44);
   for(const action of geometry.actions){assert.ok(action.right<=geometry.toggleLeft);assert.ok(action.top<geometry.toggleBottom&&action.bottom>geometry.toggleTop);}
   assert.ok(Math.max(...geometry.actions.map(a=>a.top))-Math.min(...geometry.actions.map(a=>a.top))<2);
 }
 await checkCompactRow(longCard);await iphone.setViewportSize({width:375,height:812});await checkCompactRow(longCard);assert.equal(await iphone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await iphone.setViewportSize({width:390,height:844});
 await iphone.locator('#tab-map').screenshot({path:'/tmp/okayama-map-closed-actions.png'});
 assert.equal(await iphone.locator('.place-card').count(),3);assert.equal(await iphone.locator('[data-place-open][aria-expanded="true"]').count(),0);const writesBeforeToggle=requests.filter(r=>r.method!=='GET').length;
 await longCard.locator('[data-place-open]').click();assert.equal(await iphone.locator('.place-card').count(),3);
 await checkCompactRow(longCard);
 const corner=await longCard.evaluate(card=>{const c=card.getBoundingClientRect(),b=card.querySelector('[data-place-open]').getBoundingClientRect();return {right:c.right-b.right,bottom:c.bottom-b.bottom,width:b.width,height:b.height};});assert.ok(corner.right>=0&&corner.right<=20&&corner.bottom>=0&&corner.bottom<=20&&corner.width>=44&&corner.height>=44);
 assert.equal(await longCard.locator('.place-map-app').getAttribute('href'),longUrl.replace(/^https:/,'comgooglemapsurl:'));
 assert.equal(await longCard.locator('.place-map-web').getAttribute('href'),longUrl);
 assert.equal(await longCard.locator('.place-map-app').getAttribute('target'),null);assert.equal(await longCard.locator('.place-map-web').getAttribute('target'),'_blank');
 assert.equal(await longCard.getByRole('link',{name:'アプリで開く',exact:true}).count(),1);assert.equal(await longCard.getByRole('link',{name:'Web版で開く',exact:true}).count(),1);
 await shortCard.locator('[data-place-open]').click();assert.equal(await longCard.locator('[data-place-open]').getAttribute('aria-expanded'),'false');assert.equal(await iphone.locator('.place-card').count(),3);
 assert.equal(await shortCard.locator('.place-map-app').getAttribute('href'),'comgooglemaps://?q='+encodeURIComponent('iOS短縮URL & 検証 岡山市 模擬住所2'));
 assert.equal(await shortCard.locator('.place-map-web').getAttribute('href'),'https://maps.app.goo.gl/mock');
 await shortCard.locator('[data-place-open]').click();assert.equal(await shortCard.locator('[data-place-open]').getAttribute('aria-expanded'),'false');assert.equal(await iphone.locator('.place-map-app').count(),3);assert.equal(await iphone.locator('.place-card').count(),3);
 await searchCard.locator('[data-place-open]').click();assert.equal(await iphone.locator('.place-map-app').count(),3);
 await searchCard.locator('#place-photo-frame img').waitFor();assert.equal(requests.at(-1).path,'/places/'+placeId+'/photo');
 assert.match(await searchCard.locator('.place-map-app').getAttribute('href'),/^comgooglemapsurl:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
 // A late photo response from a closed card cannot populate another expanded card.
 await searchCard.locator('[data-place-open]').click();const started=new Promise(resolve=>photoStarted=resolve);holdPhoto=true;
 await searchCard.locator('[data-place-open]').click();await started;await searchCard.locator('[data-place-open]').click();await longCard.locator('[data-place-open]').click();
 const late=iphone.waitForResponse(r=>r.url().includes('/places/'+placeId+'/photo'));releasePhoto();await(await late).finished();await iphone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await longCard.locator('#place-photo-frame').innerText(),'写真未登録');assert.equal(await iphone.locator('#place-photo-frame img').count(),0);
 await searchCard.locator('[data-place-open]').click();await searchCard.locator('#place-photo-frame img').waitFor();assert.equal(requests.filter(r=>r.method!=='GET').length,writesBeforeToggle);
 await iphone.locator('#tab-map').screenshot({path:'/tmp/okayama-map-iphone-links.png'});assert.equal(await iphone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 failNextPlaceList=true;await iphone.locator('#place-refresh').click();await iphone.waitForFunction(()=>document.getElementById('place-status').textContent.includes('再試行'));assert.equal(await iphone.locator('#place-status').isVisible(),true);assert.equal(await iphone.locator('#place-status').evaluate(el=>el.classList.contains('bg-white')),false);await iphone.locator('#place-refresh').click();await iphone.waitForFunction(()=>document.getElementById('place-status').textContent==='');assert.equal(await iphone.locator('#place-status').isVisible(),false);
 await iphone.locator('#tab-map [data-tab="attendance"]').click();await iphone.locator('[data-event-place="missing"]').click();await iphone.waitForFunction(()=>document.getElementById('place-status').textContent.includes('該当する登録場所'));
 assert.match(await iphone.locator('.place-map-app').getAttribute('href'),/^comgooglemapsurl:/);assert.match(await iphone.locator('.place-map-web').getAttribute('href'),/^https:/);
 await ios.close();

 await page.locator('#logout-button').click();await page.locator('#login-screen:not(.hidden)').waitFor();assert.equal(await page.locator('#place-list').innerHTML(),'');
 assert.deepEqual(errors,[]);console.log('Browser checks passed: real HTML + Worker, mobile viewport, CRUD, original photo, iOS app/web links, ID/name navigation, event selection, member permissions, logout.');console.log(JSON.stringify({mockRequests:requests.length,eventWrites:eventWrites.length,screenshots:['/tmp/okayama-map-detail.png','/tmp/okayama-map-member.png','/tmp/okayama-map-iphone-links.png','/tmp/okayama-map-closed-actions.png']}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
