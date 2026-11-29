import test from 'node:test';
import assert from 'node:assert/strict';
import {initAccount} from '../dist/account.mjs';
import {freshState,STORAGE_KEY} from '../dist/core.mjs';
test('account UI isolates guest, A and B; captured JWT accompanies save',async()=>{
 const originals=Object.getOwnPropertyDescriptors(globalThis),elements=new Map(),cache=new Map(),callbacks=[];
 const el=id=>{if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',events:{},addEventListener(t,fn){this.events[t]=fn;}});return elements.get(id);};
 const storage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
 const guest={...freshState(),bookmarks:['q']};storage.setItem(STORAGE_KEY,JSON.stringify(guest));
 const q={id:'q',selectCount:1,answer:[1],revision:1};let state=guest,session=null,saveHeaders=null;
 const client={auth:{onAuthStateChange(fn){callbacks.push(fn);},getSession:async()=>({data:{session}}),getUser:async()=>({data:{user:session?.user}})},from(){let id;return {select(){return this;},eq(k,v){id=v;return this;},maybeSingle(){return this;},abortSignal:async()=>({data:{state:{...freshState(),notes:{q:`${id} only`}},version:1}})};}};
 try{
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async(name,opts,fn)=>fn({name})}}});
  globalThis.document={querySelector:el};globalThis.localStorage=storage;globalThis.sessionStorage=storage;globalThis.window={addEventListener(){}};
  globalThis.fetch=async(url,options)=>{if(String(url).includes('account-config'))return {ok:true,json:async()=>({supabaseUrl:'https://example.supabase.co',publishableKey:'sb_publishable_test'})};saveHeaders=options.headers;return {ok:true,json:async()=>2};};
  const account=await initAccount({questions:[q],getState:()=>state,applyState:s=>state=s,toast(){},clientFactory:()=>client});
  assert.match(el('#account-panel').innerHTML,/メールアドレス/);assert.equal(state,guest);
  const settle=async()=>{for(let i=0;i<6;i++)await new Promise(r=>setTimeout(r,0));};
  session={user:{id:'A',email:'a@example.test'},access_token:'token-for-A'};callbacks[0]('SIGNED_IN',session);await settle();
  assert.equal(state.notes.q,'A only');assert.match(el('#account-panel').innerHTML,/a@example.test/);assert.equal(account.canEdit(),true);
  account.save({...state,notes:{q:'edited A'}});await el('#account-panel').events.click({target:{closest:()=>({dataset:{account:'sync'}})}});
  assert.equal(saveHeaders.Authorization,'Bearer token-for-A');
  session={user:{id:'B',email:'b@example.test'},access_token:'token-for-B'};callbacks[0]('SIGNED_IN',session);await settle();
  assert.equal(state.notes.q,'B only');assert.doesNotMatch(el('#account-panel').innerHTML,/a@example.test/);
  session=null;callbacks[0]('SIGNED_OUT',null);await settle();assert.deepEqual(state,guest);assert.equal(account.isLoggedIn(),false);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)),guest);
 }finally{
  for(const key of ['navigator','document','localStorage','sessionStorage','window','fetch']){if(originals[key])Object.defineProperty(globalThis,key,originals[key]);else delete globalThis[key];}
 }
});
