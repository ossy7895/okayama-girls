const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const start=html.indexOf('    // v9.106: session-local read diagnostics;'),end=html.indexOf("    let sharedGamesUid=",start),source=html.slice(start,end);
function fixture(){
 let now=100000,serial=0;const timers=new Map(),subscriptions=[],events={},elements=new Map(),calls={pauses:0,resumes:0,games:0,writes:0};let live=false,modal=false;
 const el=id=>{if(!elements.has(id)){const flags=new Set(['hidden']);elements.set(id,{id,value:'',textContent:'',disabled:false,listeners:{},classList:{add:c=>flags.add(c),remove:c=>flags.delete(c),contains:c=>flags.has(c)},addEventListener(type,fn){this.listeners[type]=fn;},closest(){return flags.has('hidden')?this:null;},focus(){},select(){}});}return elements.get(id);};
 const document={hidden:false,activeElement:null,getElementById:el,querySelector:()=>({content:'9.106'}),querySelectorAll:()=>modal?[{closest:()=>null}]:[],addEventListener:(type,fn)=>(events[type]??=[]).push(fn)};
 const c={console,document,navigator:{onLine:true},auth:{currentUser:{uid:'PRIVATE_UID'}},db:{},window:{__ogUpdateWrites:0,addEventListener:(type,fn)=>(events[type]??=[]).push(fn)},Date:class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}},setTimeout(fn,ms){const id=++serial;timers.set(id,{at:now+ms,fn});return id;},clearTimeout:id=>timers.delete(id),onSnapshot(ref,options,next,error){const sub={ref,options,next,error,stopped:false};subscriptions.push(sub);return()=>sub.stopped=true;},disableNetwork:async()=>{calls.pauses++;},enableNetwork:async()=>{calls.resumes++;},retrySharedGames:()=>calls.games++,loadTeamStatsDashboard(){},sharedGamesUid:'',sharedGamesError:null,sharedGamesReady:true,sharedGamesFromCache:false,sharedGamesUnsubscribe:null};
 vm.createContext(c);vm.runInContext(source,c);
 const run=s=>vm.runInContext(s,c),drain=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
 async function advance(ms){const until=now+ms;for(let count=0;count<100;count++){await drain();const next=[...timers].filter(([,t])=>t.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];if(!next){now=until;await drain();return;}now=next[1].at;timers.delete(next[0]);next[1].fn();}throw Error('Unbounded recovery timers');}
 const open=(key='members',kind=key,next=()=>{})=>c.observeRead(key,kind,{path:key},next,()=>{});
 const emit=(sub=subscriptions.at(-1),{cache=false,docs=[{id:'PRIVATE_DOC',data:()=>({text:'PRIVATE_BODY'})}],changes=true}={})=>sub.next({docs,metadata:{fromCache:cache},docChanges:()=>changes?[{doc:docs[0]}]:[]});
 const fail=(code='unavailable',sub=subscriptions.at(-1))=>sub.error(Object.assign(Error('PRIVATE_TOKEN error text'),{code}));
 return {c,calls,subscriptions,events,elements,el,run,advance,drain,open,emit,fail,live(on){live=on;on?el('live-game-panel').classList.remove('hidden'):el('live-game-panel').classList.add('hidden');},modal(on){modal=on;}};
}
test('healthy reads stay quiet and do not reconnect; metadata-only acknowledgement does not rerender content',async()=>{
 const f=fixture();let rendered=0;f.open('members','members',()=>rendered++);f.emit(undefined,{cache:true});assert.equal(rendered,1);f.emit(undefined,{changes:false});assert.equal(rendered,1);await f.advance(120000);assert.equal(f.calls.pauses,0);assert.equal(f.subscriptions.length,1);assert.equal(f.el('data-read-health').classList.contains('hidden'),true);
});
test('unconfirmed empty cache is withheld and a delayed server response clears the warning',async()=>{
 const f=fixture();let rendered=0;f.open('events','events',()=>rendered++);f.emit(undefined,{cache:true,docs:[]});assert.equal(rendered,0);await f.advance(15000);assert.match(f.el('data-read-message').textContent,/応答が遅れ/);f.emit();assert.equal(rendered,1);assert.match(f.el('data-read-message').textContent,/回復/);await f.advance(3000);assert.equal(f.calls.pauses,0);assert.equal(f.run('readRecoveryAttempts'),0);
});
test('transient terminal errors recreate the listener once and ignore its late old callback',async()=>{
 const f=fixture();let rendered=0;f.open('members','members',()=>rendered++);const old=f.subscriptions[0];f.fail();await f.advance(3000);assert.equal(f.calls.pauses,1);assert.equal(f.calls.resumes,1);assert.equal(f.subscriptions.length,2);assert.equal(old.stopped,true);f.emit(old);assert.equal(rendered,0);f.emit();assert.equal(rendered,1);assert.match(f.c.readHealthReport(),/unavailable/);assert.equal(f.calls.writes,0);
});
test('automatic recovery is bounded to two attempts and coalesces page/network resume events',async()=>{
 const f=fixture();f.open();f.fail();for(let i=0;i<20;i++)for(const event of ['online','pageshow'])for(const fn of f.events[event]||[])fn();await f.advance(3000);f.fail();await f.advance(30000);f.fail();await f.advance(180000);assert.equal(f.subscriptions.length,3);assert.equal(f.calls.pauses,2);assert.equal(f.run('readRecoveryAttempts'),2);assert.equal(f.run('readRecoveryTimer'),null);
});
test('permission, login and quota errors are classified and never automatically retried',async()=>{
 for(const code of ['permission-denied','unauthenticated','resource-exhausted']){const f=fixture();f.open();f.fail(code);await f.advance(180000);assert.equal(f.subscriptions.length,1);assert.equal(f.calls.pauses,0);assert.match(f.c.readHealthReport(),new RegExp(code));await f.c.retryDataReads(true);assert.equal(f.subscriptions.length,2);assert.equal(f.calls.pauses,0);}
});
test('LIVE, active writes, editable fields and dialogs defer all connection switching',async()=>{
 for(const block of ['live','write','input','dialog']){const f=fixture();f.open();f.fail();if(block==='live')f.live(true);if(block==='write')f.c.window.__ogUpdateWrites=1;if(block==='input')f.c.document.activeElement={matches:()=>true};if(block==='dialog')f.modal(true);await f.advance(3000);assert.equal(f.calls.pauses,0,block);assert.equal(f.subscriptions.length,1,block);assert.match(f.el('data-read-hint').textContent,/入力・LIVE記録・保存/);}
});
test('offline and background pages make no recovery requests until they return',async()=>{
 const f=fixture();f.open();f.fail();f.c.navigator.onLine=false;await f.advance(3000);assert.equal(f.calls.pauses,0);f.c.navigator.onLine=true;f.c.document.hidden=true;await f.c.retryDataReads();assert.equal(f.calls.pauses,0);f.c.document.hidden=false;for(const fn of f.events.visibilitychange||[])fn();await f.advance(3000);assert.equal(f.calls.pauses,1);
});
test('an already healthy independent feed prevents a global network reset',async()=>{
 const f=fixture();f.open('header');f.emit();f.open('members');f.fail();await f.advance(3000);assert.equal(f.calls.pauses,0);assert.equal(f.subscriptions.length,3);f.emit();assert.equal(f.run("readHealthStates.get('members').status"),'ready');
});
test('logout during a network pause always resumes the SDK but cannot restart old-user listeners',async()=>{
 const f=fixture();let release;f.c.disableNetwork=()=>{f.calls.pauses++;return new Promise(r=>release=r);};f.open();f.fail();const task=f.c.retryDataReads();await f.drain();f.c.auth.currentUser=null;f.c.resetReadHealth();f.c.auth.currentUser={uid:'NEXT_PRIVATE_UID'};f.c.resetReadHealth('NEXT_PRIVATE_UID');release();await task;assert.equal(f.calls.resumes,1);assert.equal(f.subscriptions.length,1);assert.equal(f.run('readHealthStates.size'),0);assert.doesNotMatch(f.c.readHealthReport(),/PRIVATE_UID|unavailable/);
});
test('diagnostics contain only stage, code and timing; private IDs, data and token-like error text are excluded',async()=>{
 const f=fixture();f.open('attendance:PRIVATE_EVENT','attendance');f.emit();f.fail();const report=f.c.readHealthReport();assert.match(report,/"kind": "attendance"/);assert.doesNotMatch(report,/PRIVATE_EVENT|PRIVATE_BODY|PRIVATE_DOC|PRIVATE_UID|PRIVATE_TOKEN/);const object=JSON.parse(report);assert.ok(object.events.length<=24);assert.equal(object.appVersion,'9.106');
});
test('explicit stop cancels deadlines and protects against old callback delivery',async()=>{
 const f=fixture();let rendered=0;const stop=f.open('members','members',()=>rendered++),old=f.subscriptions[0];stop();await f.advance(120000);f.emit(old);assert.equal(rendered,0);assert.equal(f.calls.pauses,0);assert.equal(f.run('readHealthStreams.size'),0);
});
test('diagnostic classification preserves HTTP authentication, quota and service codes',()=>{
 const f=fixture();for(const [http,code]of [[401,'unauthenticated'],[403,'permission-denied'],[429,'resource-exhausted'],[503,'unavailable']]){const info=f.c.readErrorInfo({httpStatus:http});assert.equal(info.code,code);assert.equal(info.http,http);}assert.equal(f.c.readErrorInfo(new TypeError('private URL')).code,'network-request-failed');
});
const loadingPrefix=fs.readFileSync(path.join(__dirname,'stats-loading.test.cjs'),'utf8').split('\ntest(')[0],loading={require,__dirname,console,Buffer,structuredClone,AbortController};
vm.createContext(loading);vm.runInContext(loadingPrefix+'\nglobalThis.make=fixture;',loading);
test('actual team loader keeps REST 403/429/503 instead of replacing them with cache uncertainty',async()=>{
 for(const [status,code]of [[403,'permission-denied'],[429,'resource-exhausted'],[503,'unavailable']]){const f=loading.make(),errors=[];f.c.console={warn(){},error:(label,error)=>errors.push(error)};f.c.fetch=async()=>({ok:false,status,json:async()=>({error:{status:code.toUpperCase().replaceAll('-','_')}})});const pending=f.c.loadTeamStatsDashboard();f.emit([],{fromCache:true});await f.tick(300);await pending;assert.equal(errors.at(-1).code,code);assert.equal(errors.at(-1).httpStatus,status);}
});
test('a stalled token refresh reports authentication stage and cannot retain a token value',async()=>{
 const f=loading.make();f.c.auth.currentUser.getIdToken=()=>new Promise(()=>{});const pending=f.c.loadTeamStatsDashboard();f.emit([],{fromCache:true});await f.tick(300);await f.tick(10000);await pending;const state=f.read("readHealthStates.get('games-overview')");assert.equal(state.stage,'authentication');assert.equal(state.code,'deadline-exceeded');assert.doesNotMatch(f.c.readHealthReport(),/Bearer|mock-only/);
});
test('expired authentication retains its safe source code and asks for login instead of automatic loops',async()=>{
 const f=fixture();f.open();f.fail('auth/user-token-expired');await f.advance(120000);const report=JSON.parse(f.c.readHealthReport());assert.equal(report.streams[0].code,'unauthenticated');assert.equal(report.streams[0].sourceCode,'user-token-expired');assert.match(f.el('data-read-message').textContent,/ログイン/);assert.equal(f.calls.pauses,0);
});
test('a quota error combined with a slow stream still prevents automatic reconnect requests',async()=>{
 const f=fixture();f.open('events');f.fail('resource-exhausted');f.c.failedReadHealth('games-stream',f.c.makeReadError('deadline-exceeded'),'games-stream',{soft:true});await f.advance(120000);assert.equal(f.calls.pauses,0);assert.equal(f.run('readRecoveryAttempts'),0);
});
test('a slow active complete-game feed is retained when another server feed is already healthy',async()=>{
 const f=fixture();f.open('header');f.emit();f.c.sharedGamesUid=f.c.auth.currentUser.uid;f.c.sharedGamesReady=false;f.c.sharedGamesError=f.c.makeReadError('deadline-exceeded');f.c.sharedGamesUnsubscribe=()=>{};f.c.failedReadHealth('games-stream',f.c.sharedGamesError,'games-stream',{soft:true});await f.advance(3000);assert.equal(f.calls.pauses,0);assert.equal(f.calls.games,0);
});
test('metadata-only empty cache during reconnect cannot clear previously delivered server content',async()=>{
 const f=fixture();let renders=0;f.open('header','header',()=>renders++);const sub=f.subscriptions[0];sub.next({metadata:{fromCache:false},exists:()=>true});assert.equal(renders,1);sub.next({metadata:{fromCache:true},exists:()=>false});assert.equal(renders,1);
});
test('concurrent manual retries share the pending network switch',async()=>{
 const f=fixture();let release;f.c.disableNetwork=()=>{f.calls.pauses++;return new Promise(r=>release=r);};f.open();f.fail();const a=f.c.retryDataReads(),b=f.c.retryDataReads();await f.drain();assert.equal(f.calls.pauses,1);release();await Promise.all([a,b]);assert.equal(f.calls.resumes,1);assert.equal(f.subscriptions.length,2);
});
test('a previously healthy listener re-arms recovery if it falls back to cache and stays disconnected',async()=>{
 const f=fixture();f.open('header');f.emit();f.emit(undefined,{cache:true,changes:false});await f.advance(15000);assert.equal(f.run("readHealthStates.get('header').status"),'slow');assert.equal(f.run("readHealthStates.get('header').stage"),'reconnect');await f.advance(3000);assert.equal(f.calls.pauses,1);f.emit();assert.equal(f.run("readHealthStates.get('header').status"),'ready');
});
test('the original failure remains in the bounded report after many successful updates',async()=>{
 const f=fixture();f.open();const old=f.subscriptions[0];f.fail();f.emit(old);assert.equal(f.run("readHealthStates.get('members').status"),'error');await f.advance(3000);for(let i=0;i<40;i++)f.emit();const report=JSON.parse(f.c.readHealthReport());assert.ok(report.events.some(e=>e.code==='unavailable'));assert.ok(report.events.length<=24);assert.equal(f.el('data-read-health').classList.contains('hidden'),false);
});
test('an unconfirmed cache arriving after the deadline cannot clear the warning or cancel recovery',async()=>{
 const f=fixture();f.open();await f.advance(15000);f.emit(undefined,{cache:true});assert.equal(f.run("readHealthStates.get('members').status"),'slow');assert.equal(f.run("readHealthStates.get('members').code"),'deadline-exceeded');await f.advance(3000);assert.equal(f.calls.pauses,1);f.emit();assert.equal(f.run("readHealthStates.get('members').status"),'ready');
});
