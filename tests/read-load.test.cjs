// Actual application helpers, fictional reads only. No Firebase/R2 connection.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const prefix=fs.readFileSync(path.join(__dirname,'read-recovery.test.cjs'),'utf8').split("test('healthy reads")[0];
const {fixture,html}=vm.runInNewContext(prefix+'\n({fixture,html})',{require,__dirname,console});
function attendance(){
 const f=fixture(),c=f.c;let tab='home';
 c.document.getElementById=id=>{const el=f.el(id);if(id.startsWith('tab-'))el.closest=()=>id==='tab-'+tab?null:{};return el;};
 Object.assign(c,{currentEvents:[],currentMembers:[{id:'p1'},{id:'p2'}],attendanceEventWatchers:new Map(),attendanceEventStatuses:new Map(),expandedAttendanceEvents:new Set(),attendancePageView:'upcoming',attendanceSyncTimer:null,collection:(_db,...parts)=>({path:parts.join('/')}),updateAttendanceEventCard(){},eventDateObject:value=>new c.Date(value),eventDateValue:value=>new c.Date(value)});
 const start=html.indexOf('    // v9.107: current screen only;'),end=html.indexOf('    function setAttendancePageView',start);
 vm.runInContext(html.slice(start,end),c);
 c.currentEvents=[...Array.from({length:30},(_,i)=>({id:'past-'+i,date:'1969-12-'+String(31-i).padStart(2,'0')+'T00:00:00Z'})),...Array.from({length:8},(_,i)=>({id:'future-'+i,date:'1970-01-'+String(i+2).padStart(2,'0')+'T00:00:00Z'}))];
 const active=()=>f.subscriptions.filter(s=>!s.stopped),pending=()=>active().filter(s=>f.run('readHealthStates').get('attendance:'+s.ref.path.split('/')[1])?.status!=='ready');
 return {...f,active,pending,tab(value){tab=value;c.syncAttendanceWatchers();}};
}
test('home reads only its next event; repeated renders and other tabs create no duplicate or past attendance reads',async()=>{
 const f=attendance();for(let i=0;i<12;i++)f.c.syncAttendanceWatchers();assert.equal(f.active().length,1);assert.equal(f.active()[0].ref.path,'events/future-0/attendance');f.emit(f.active()[0],{docs:[{id:'p1',data:()=>({status:'出席'})}]});await f.advance(0);assert.match(f.el('home-attendance-count').textContent,/出席 1人.*未回答 1人/);
 f.tab('stats');assert.equal(f.active().length,0);assert.equal(f.c.attendanceEventStatuses.size,1);f.tab('home');assert.equal(f.active().length,1);assert.equal(f.subscriptions.length,2);
});
test('attendance starts at most three pending reads and advances only when one receives a server response',async()=>{
 const f=attendance();f.tab('attendance');assert.equal(f.pending().length,3);assert.ok(f.active().every(s=>s.ref.path.includes('future-')));f.emit(f.active()[0],{cache:true});await f.advance(0);assert.equal(f.pending().length,3);assert.equal(f.active().length,3);
 f.emit(f.active()[0],{changes:false});await f.advance(0);assert.equal(f.active().length,4);assert.equal(f.pending().length,3);
 for(let i=0;i<8;i++){for(const s of f.pending())f.emit(s,{docs:[]});await f.advance(0);}assert.equal(f.active().length,8);assert.equal(f.pending().length,0);assert.equal(f.c.currentEvents.length,38);
});
test('past attendance is acquired only on its page; expanding a queued event prioritizes it without changing list ordering',async()=>{
 const f=attendance();f.c.attendancePageView='past';f.c.expandedAttendanceEvents.add('past-20');f.tab('attendance');assert.equal(f.active().length,3);assert.equal(f.active()[0].ref.path,'events/past-20/attendance');assert.ok(f.active().every(s=>s.ref.path.includes('past-')));f.tab('members');assert.equal(f.active().length,0);assert.equal(f.c.currentEvents.length,38);
});
test('unreceived attendance is distinct from confirmed empty attendance, and offscreen cache is retained until event deletion',async()=>{
 const f=attendance();f.tab('home');f.c.renderHomeAttendanceSummary();assert.match(f.el('home-attendance-count').textContent,/読み込んで/);assert.equal(f.c.attendanceEventStatuses.has('future-0'),false);f.emit(f.active()[0],{docs:[]});await f.advance(0);assert.match(f.el('home-attendance-count').textContent,/出席 0人.*未回答 2人/);
 f.tab('stats');assert.equal(f.c.attendanceEventStatuses.has('future-0'),true);f.c.currentEvents=f.c.currentEvents.filter(e=>e.id!=='future-0');f.c.syncAttendanceWatchers();assert.equal(f.c.attendanceEventStatuses.has('future-0'),false);
});
test('quota stops queued attendance and manual retries for 60 seconds, retains healthy streams, then permits explicit recovery',async()=>{
 const f=attendance();f.tab('attendance');const initial=f.subscriptions.length;f.fail('resource-exhausted',f.active()[0]);await f.advance(0);await f.c.retryDataReads(true);assert.equal(f.subscriptions.length,initial);assert.equal(f.calls.pauses,0);assert.match(f.el('data-read-hint').textContent,/60秒/);f.tab('stats');assert.match(f.el('data-read-message').textContent,/利用制限/);await f.advance(59999);await f.c.retryDataReads(true);assert.equal(f.subscriptions.length,initial);await f.advance(1);f.tab('home');assert.equal(f.active().length,1);assert.equal(f.calls.pauses,0);
});
test('leaving the account cancels queued scope work and quota state without issuing old-account reads',async()=>{
 const f=attendance();f.tab('home');f.emit(f.active()[0],{docs:[]});f.c.auth.currentUser=null;f.c.resetReadHealth();await f.advance(0);assert.equal(f.active().length,0);assert.equal(f.subscriptions.length,1);assert.equal(f.run('readQuotaUntil'),0);
});
test('quota categories use only provider metadata and never expose the raw response or identify a daily quota from generic 429',()=>{
 const f=fixture();for(const [message,scope] of [['Quota exceeded','unknown'],['Read requests per day exceeded PRIVATE_PROJECT','daily'],['per minute','per-minute'],['per second','per-second'],['concurrent requests','concurrent']]){const info=f.c.readErrorInfo({httpStatus:429,message});assert.equal(info.quotaScope,scope);}
 assert.equal(f.c.readQuotaScope({error:{details:[{metadata:{quota_limit:'ReadRequestsPerDayPerProject'}}]}}),'daily');assert.equal(f.c.readQuotaScope({error:{details:{not:'an array'}}}),'unknown');
 f.open();f.fail('resource-exhausted');const report=JSON.parse(f.c.readHealthReport());assert.equal(report.quotaWaitMs,60000);assert.equal(report.streams[0].quotaScope,'unknown');assert.doesNotMatch(JSON.stringify(report),/PRIVATE_PROJECT|PRIVATE_TOKEN|PRIVATE_UID/);
});
test('a successful retry clears the stream quota category while retaining the historical failure category',async()=>{
 const f=fixture();f.open();f.fail('resource-exhausted');await f.advance(60000);await f.c.retryDataReads(true);f.emit();const report=JSON.parse(f.c.readHealthReport());assert.equal(report.streams[0].quotaScope,'none');assert.equal(report.events.find(e=>e.code==='resource-exhausted').quotaScope,'unknown');
});
const loadingPrefix=fs.readFileSync(path.join(__dirname,'stats-loading.test.cjs'),'utf8').split('\ntest(')[0],loading={require,__dirname,console,Buffer,structuredClone,AbortController};
vm.createContext(loading);vm.runInContext(loadingPrefix+'\nglobalThis.make=fixture;',loading);
test('actual REST 429 retains provider quota type and suppresses new token/HTTP requests and game-feed restarts during cooldown',async()=>{
 const f=loading.make();let requests=0,tokens=0;f.c.auth.currentUser.getIdToken=async()=>{tokens++;return 'PRIVATE_TOKEN';};f.c.fetch=async()=>{requests++;return {ok:false,status:429,json:async()=>({error:{status:'RESOURCE_EXHAUSTED',message:'Read requests per day exceeded PRIVATE_PROJECT'}})};};
 f.c.getSharedGamesSnapshot().catch(()=>{});await assert.rejects(f.c.getTeamOverview(),e=>e.code==='resource-exhausted'&&e.quotaScope==='daily');const feeds=f.subscriptions.length;
 for(let i=0;i<4;i++){await assert.rejects(f.c.getTeamOverview(),e=>e.code==='resource-exhausted');f.c.retrySharedGames();}assert.equal(requests,1);assert.equal(tokens,1);assert.equal(f.subscriptions.length,feeds);assert.doesNotMatch(f.c.readHealthReport(),/PRIVATE_TOKEN|PRIVATE_PROJECT/);
 f.run('readQuotaUntil=Date.now()-1');await assert.rejects(f.c.getTeamOverview(),e=>e.code==='resource-exhausted');assert.equal(requests,2);assert.equal(tokens,2);
});
