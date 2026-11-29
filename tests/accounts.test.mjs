import test from 'node:test';
import assert from 'node:assert/strict';
import {AccountStore,userKey,mergeGuest} from '../dist/account-store.mjs';
import {freshState} from '../dist/core.mjs';
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const make=(remote,cache=storage())=>new AccountStore({remote,storage:cache,normalize:structuredClone});
test('account switch ignores delayed prior-user fetch',async()=>{
 const a=deferred(),b={...freshState(),notes:{q:'B only'}};
 const store=make({read:id=>id==='A'?a.promise:Promise.resolve({state:b,version:3})});
 const first=store.open({id:'A'});await store.open({id:'B'});a.resolve({state:{...freshState(),notes:{q:'A secret'}},version:9});await first;
 assert.equal(store.user.id,'B');assert.deepEqual(store.state,b);store.close();
});
test('in-flight save cannot contaminate another user or guest cache',async()=>{
 const request=deferred(),cache=storage(),s=make({read:async()=>null,save:()=>request.promise},cache);
 await s.open({id:'A'});s.save({...freshState(),notes:{q:'A'}});const saving=s.flush();await s.open({id:'B'});request.resolve(1);await saving;
 assert.equal(s.version,0);assert.deepEqual(s.state,freshState());assert.equal(JSON.parse(cache.getItem(userKey('A'))).dirty,true);assert.equal(cache.getItem('cytonote.study.v1'),null);s.close();
});
test('network failure retains pending edits and retry saves original version',async()=>{
 let fail=true;const cache=storage(),s=make({read:async()=>null,save:async(id,state,v)=>{assert.equal(v,0);if(fail)throw Error('offline');return 1;}},cache);
 await s.open({id:'A'});s.save({...freshState(),notes:{q:'offline note'}});await s.flush();assert.equal(s.dirty,true);assert.equal(JSON.parse(cache.getItem(userKey('A'))).state.notes.q,'offline note');fail=false;await s.flush();assert.equal(s.dirty,false);assert.equal(s.version,1);s.close();
});
test('CAS conflict stops autosave until explicit cloud choice',async()=>{
 const cache=storage(),s=make({read:async()=>({state:freshState(),version:4}),save:async()=>{throw Error('CYTONOTE_CONFLICT');}},cache);
 await s.open({id:'A'});s.save({...freshState(),notes:{q:'my edits'}});await s.flush();assert.equal(s.conflict,true);assert.throws(()=>s.save(freshState()));
 await s.useCloud();assert.equal(s.conflict,false);assert.equal(s.dirty,false);assert.deepEqual(s.state,freshState());s.close();
});
test('pending cache with old remote revision does not overwrite remote',async()=>{
 const cache=storage();cache.setItem(userKey('A'),JSON.stringify({version:1,dirty:true,state:{...freshState(),notes:{q:'pending'}}}));
 const s=make({read:async()=>({state:freshState(),version:2}),save:async()=>assert.fail('must not write')},cache);
 await s.open({id:'A'});assert.equal(s.conflict,true);assert.equal(s.state.notes.q,'pending');s.close();
});
test('edits during save are sent in order using new revision',async()=>{
 const req=deferred(),calls=[],s=make({read:async()=>null,save:async(id,state,v)=>{calls.push({state,v});return calls.length===1?req.promise:2;}});
 await s.open({id:'A'});s.save({...freshState(),notes:{q:'first'}});const run=s.flush();s.save({...freshState(),notes:{q:'second'}});req.resolve(1);await run;assert.deepEqual(calls.map(x=>x.v),[0,1]);assert.equal(calls[1].state.notes.q,'second');assert.equal(s.dirty,false);s.close();
});
test('guest migration is idempotent and preserves account notes and session',()=>{
 const a={...freshState(),notes:{q:'account'},session:{id:'current'},attempts:[{sessionId:'one',id:'q',at:'2026-01-01'}]},g={...freshState(),notes:{q:'guest',r:'new'},bookmarks:['q'],attempts:[...a.attempts,{sessionId:'two',id:'r',at:'2026-02-01'}]};
 const m=mergeGuest(a,g);assert.equal(m.attempts.length,2);assert.equal(m.notes.q,'account');assert.equal(m.notes.r,'new');assert.equal(m.session.id,'current');assert.deepEqual(mergeGuest(m,g),m);assert.equal(a.attempts.length,1);
});
