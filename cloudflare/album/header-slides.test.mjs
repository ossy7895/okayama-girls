import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
const ORIGIN='https://ossy7895.github.io',STATE='header-slides/settings.json',PREFIX='header-slides/photos/';
const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString('base64');
class R2{
 objects=new Map();writes=[];removed=[];sequence=0;race=false;failDelete=false;lostWrite=false;
 async get(key){const value=this.objects.get(key);return value?{...value,body:value.value,json:async()=>JSON.parse(value.value)}:null;}
 async put(key,value,options={}){
  const old=this.objects.get(key),condition=options.onlyIf;
  if(condition){if(this.race){this.race=false;return null;}if(condition.etagMatches&&old?.etag!==condition.etagMatches||condition instanceof Headers&&old)return null;}
  const object={value,etag:'e'+(++this.sequence),httpMetadata:options.httpMetadata};this.objects.set(key,object);this.writes.push(key);if(this.lostWrite&&key===STATE){this.lostWrite=false;throw Error('response lost after commit');}return object;
 }
 async delete(key){if(this.failDelete)throw Error('unavailable');this.objects.delete(key);this.removed.push(key);}
}
function fixture(){
 const r2=new R2(),calls=[],env={MEDIA:r2,FIREBASE_WEB_API_KEY:'mock',FIREBASE_SERVICE_ACCOUNT:'mock-configured',MEDIA_SIGNING_KEY:'mock-signing-key-of-more-than-32-characters',ALLOWED_ORIGIN:ORIGIN};
 for(const key of ['album-media/protected','fee-ledgers/protected','map-places/protected','map-place-photos/protected'])r2.objects.set(key,{value:'original',etag:'protected'});
 globalThis.fetch=async(url,options)=>{calls.push(String(url));if(String(url).includes('accounts:lookup')){const token=JSON.parse(options.body).idToken;return ['admin','admin2','member','viewer'].includes(token)?Response.json({users:[{localId:token}]}):Response.json({}, {status:400});}if(String(url).includes('/users/'))return Response.json({fields:{role:{stringValue:String(url).endsWith('/viewer')?'viewer':String(url).endsWith('/member')?'member':'admin'}}});throw Error('Unexpected upstream');};
 const api=(path='/header-slides',{method='GET',body,token='admin',origin=ORIGIN}={})=>worker.fetch(new Request('https://worker.test'+path,{method,headers:{Origin:origin,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})}),env);
 const read=async()=>{const response=await api();assert.equal(response.status,200);return response.json();};
 const change=(version,action,extra={})=>({version,action,operationId:crypto.randomUUID(),...extra});
 const add=async(name='写真.png')=>{const before=await read(),body=change(before.version,'add',{name,photo:{type:'image/png',data:png}}),response=await api('/header-slides',{method:'POST',body});assert.equal(response.status,200);return {body,data:await response.json()};};
 return {r2,env,api,read,change,add,calls};
}
test('health advertises the feature; empty settings need no writes or new Firestore collection',async()=>{
 const f=fixture(),data=await f.read();assert.deepEqual(data.slides,[]);assert.equal(data.version,'');assert.equal(data.features.headerSlideshow,true);assert.equal((await(await f.api('/health')).json()).features.headerSlideshow,true);assert.equal(f.r2.writes.length,0);assert.ok(f.calls.every(u=>u.includes('accounts:lookup')||u.includes('/users/')));
});
test('anonymous, expired and unrelated roles cannot access metadata or photos',async()=>{
 const f=fixture(),id=crypto.randomUUID();for(const token of ['', 'expired','viewer'])for(const path of ['/header-slides','/header-slides/'+id+'/photo'])assert.equal((await f.api(path,{token})).status,token==='viewer'?403:401);assert.equal(f.r2.writes.length,0);
});
test('members can read private images but every mutation is checked as admin on the Worker',async()=>{
 const f=fixture(),{data}=await f.add(),photoPath='/header-slides/'+data.slides[0].id+'/photo';
 assert.equal((await f.api('/header-slides',{token:'member'})).status,200);assert.equal((await f.api(photoPath,{token:'member'})).status,200);
 for(const action of ['add','remove','reorder','cleanup'])assert.equal((await f.api('/header-slides',{method:'POST',token:'member',body:f.change(data.version,action)})).status,403);
 assert.equal((await f.api(photoPath,{method:'DELETE',token:'member',body:{}})).status,403);
});
test('wrong origin rejects before auth and never changes storage',async()=>{const f=fixture();assert.equal((await f.api('/header-slides',{origin:'https://evil.test'})).status,403);assert.equal(f.calls.length,0);assert.equal(f.r2.writes.length,0);});
test('non-string and prototype-named actions are rejected without writing storage',async()=>{const f=fixture();for(const action of ['constructor','toString','__proto__',{},['add']])assert.equal((await f.api('/header-slides',{method:'POST',body:f.change('',action)})).status,400);assert.equal(f.r2.writes.length,0);});
test('original bytes remain private, names are metadata only, and IDs cannot traverse storage',async()=>{
 const f=fixture(),{data}=await f.add('<img src=x onerror=alert(1)>'),id=data.slides[0].id,response=await f.api('/header-slides/'+id+'/photo',{token:'member'});
 assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('Content-Type'),'image/png');assert.deepEqual(Buffer.from(await response.arrayBuffer()),Buffer.from(png,'base64'));assert.equal(JSON.stringify(data).includes(png),false);assert.equal(data.slides[0].photoKey,undefined);
 for(const path of ['/header-slides/invalid/photo','/header-slides/%2Falbum-media%2Fprotected/photo','/header-slides/'+crypto.randomUUID()+'/photo'])assert.equal((await f.api(path)).status,404);
 assert.ok(f.r2.writes.every(k=>k.startsWith('header-slides/')));
});
test('add retry and an ambiguous lost commit cannot duplicate the photo',async()=>{
 const f=fixture(),{body,data}=await f.add();const count=f.r2.writes.length;
 assert.equal((await f.api('/header-slides',{method:'POST',body})).status,200);assert.equal(f.r2.writes.length,count);
 assert.equal((await f.api('/header-slides',{method:'POST',body:{...body,name:'different'}})).status,409);assert.equal((await f.api('/header-slides',{method:'POST',body,token:'admin2'})).status,409);
 const request=f.change(data.version,'add',{name:'lost.png',photo:{type:'image/png',data:png}});f.r2.lostWrite=true;assert.equal((await f.api('/header-slides',{method:'POST',body:request})).status,500);assert.equal((await f.api('/header-slides',{method:'POST',body:request})).status,200);assert.equal((await f.read()).slides.length,2);
});
test('reorder preserves exact membership; stale updates, repeated IDs and invented references fail',async()=>{
 const f=fixture();await f.add('a');let {data}=await f.add('b');const ids=data.slides.map(s=>s.id),body=f.change(data.version,'reorder',{ids:[...ids].reverse()});
 const response=await f.api('/header-slides',{method:'POST',body});assert.equal(response.status,200);let after=await response.json();assert.deepEqual(after.slides.map(s=>s.id),[...ids].reverse());assert.equal((await f.api('/header-slides',{method:'POST',body})).status,200);
 assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(data.version,'reorder',{ids})})).status,409);
 assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(after.version,'reorder',{ids:[ids[0],ids[0]]})})).status,400);
 assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(after.version,'reorder',{ids:[ids[0],crypto.randomUUID()]})})).status,409);
 assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(after.version,'reorder',{ids:[]})})).status,409);
});
test('conditional conflict removes only the losing uncommitted photo and preserves published slides',async()=>{
 const f=fixture(),{data}=await f.add(),id=data.slides[0].id;f.r2.race=true;
 assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(data.version,'add',{name:'race',photo:{type:'image/png',data:png}})})).status,409);
 assert.deepEqual((await f.read()).slides,data.slides);assert.ok(f.r2.objects.has(PREFIX+id));assert.equal([...f.r2.objects.keys()].filter(k=>k.startsWith(PREFIX)).length,1);
});
test('remove revokes photo access and repeat remove remains safe after later additions',async()=>{
 const f=fixture(),{data}=await f.add(),id=data.slides[0].id,body=f.change(data.version,'remove',{id});assert.equal((await f.api('/header-slides',{method:'POST',body})).status,200);assert.equal((await f.api('/header-slides/'+id+'/photo')).status,404);assert.equal(f.r2.objects.has(PREFIX+id),false);
 await f.add('new');assert.equal((await f.api('/header-slides',{method:'POST',body})).status,200);assert.equal((await f.read()).slides.length,1);
});
test('failed deletion stays committed and resumes via exact retry or cleanup without restoring the slide',async()=>{
 const f=fixture(),{data}=await f.add(),id=data.slides[0].id,body=f.change(data.version,'remove',{id});f.r2.failDelete=true;
 assert.equal((await f.api('/header-slides',{method:'POST',body})).status,503);let current=await f.read();assert.equal(current.slides.length,0);assert.equal(current.cleanupPending,true);assert.equal((await f.api('/header-slides/'+id+'/photo')).status,404);
 f.r2.failDelete=false;assert.equal((await f.api('/header-slides',{method:'POST',body})).status,200);current=await f.read();assert.equal(current.cleanupPending,false);assert.equal(f.r2.objects.has(PREFIX+id),false);
 const {data:second}=await f.add('second'),secondId=second.slides[0].id;f.r2.failDelete=true;await f.api('/header-slides',{method:'POST',body:f.change(second.version,'remove',{id:secondId})});current=await f.read();f.r2.failDelete=false;
 assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(current.version,'cleanup')})).status,200);assert.equal((await f.read()).cleanupPending,false);
});
test('ten-photo limit, image signature/type/size and unexpected fields are enforced',async()=>{
 const f=fixture();let current=await f.read();
 for(const photo of [{type:'image/svg+xml',data:png},{type:'image/jpeg',data:png},{type:'image/png',data:'invalid'},{type:'image/png',data:''}])assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(current.version,'add',{name:'bad',photo})})).status,photo.data===''?413:400);
 assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(current.version,'add',{name:'bad',photo:{type:'image/png',data:'A'.repeat(7000000)}})})).status,400);
 assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(current.version,'reorder',{ids:[],key:'album-media/protected'})})).status,400);
 for(let i=0;i<10;i++)await f.add(String(i));current=await f.read();assert.equal((await f.api('/header-slides',{method:'POST',body:f.change(current.version,'add',{name:'eleventh',photo:{type:'image/png',data:png}})})).status,400);assert.equal((await f.read()).slides.length,10);
 for(const key of ['album-media/protected','fee-ledgers/protected','map-places/protected','map-place-photos/protected'])assert.equal(f.r2.objects.get(key).value,'original');
});
