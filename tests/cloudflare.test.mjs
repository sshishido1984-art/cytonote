import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {getPlatformProxy} from 'wrangler';
import {serializeSignedCookie} from 'better-call';
import {createAuth} from '../cloudflare/auth.mjs';
import worker from '../cloudflare/worker.mjs';
import {freshState} from '../dist/core.mjs';
test('Cloudflare D1: authentication, isolation, stale-cookie protection, CAS and CSRF',async()=>{
 const platform=await getPlatformProxy({configPath:'cloudflare/wrangler.jsonc',persist:false});
 try{
  const env={...platform.env,APP_ORIGIN:'http://localhost:8787',BETTER_AUTH_SECRET:'local-test-secret-32-characters-not-used-in-production',GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret'};
  for(const name of ['0001_auth.sql','0002_study.sql']){const sql=await readFile(new URL('../cloudflare/migrations/'+name,import.meta.url),'utf8');for(const statement of sql.split(';').filter(x=>x.trim()))await env.DB.prepare(statement).run();}
  const context=await createAuth(env).$context;
  const users=[];
  for(const name of ['A','B']){
   const user=await context.internalAdapter.createUser({name,email:`${name.toLowerCase()}@example.test`,emailVerified:true});
   const session=await context.internalAdapter.createSession(user.id);
   const cookie=(await serializeSignedCookie('cytonote.session_token',session.token,env.BETTER_AUTH_SECRET,{path:'/'})).split(';')[0];users.push({...user,cookie});
  }
  const [a,b]=users;
  const call=(path,u,method='GET',body,extra={})=>worker.fetch(new Request(env.APP_ORIGIN+path,{method,headers:{...(u?{Cookie:u.cookie,'X-Cytonote-User':u.id}:{}),...(body?{'Content-Type':'application/json',Origin:env.APP_ORIGIN}:{}),...extra},body:body?JSON.stringify(body):undefined}),env);
  assert.equal((await call('/api/records')).status,401);
  assert.equal((await (await call('/api/me',a)).json()).user.id,a.id);
  assert.equal((await call('/api/records',a,'PUT',{state:{...freshState(),notes:{q:'A private'}},version:0})).status,200);
  assert.equal(await (await call('/api/records',b)).json(),null);
  assert.equal((await call('/api/records',b,'PUT',{state:freshState(),version:0},{'X-Cytonote-User':a.id})).status,403);
  assert.equal((await call('/api/records',a,'PUT',{state:freshState(),version:1},{Origin:'https://evil.example'})).status,403);
  const writes=await Promise.all([call('/api/records',a,'PUT',{state:{...freshState(),notes:{q:'new1'}},version:1}),call('/api/records',a,'PUT',{state:{...freshState(),notes:{q:'new2'}},version:1})]);
  assert.deepEqual(writes.map(x=>x.status).sort(),[200,409]);
  assert.equal((await call('/api/records',a,'PUT',{state:{schema:1},version:2})).status,400);
  const forged={id:a.id,cookie:'cytonote.session_token=forged'};assert.equal((await call('/api/records',forged)).status,401);
  const signin=await call('/api/auth/sign-in/social',null,'POST',{provider:'google',callbackURL:env.APP_ORIGIN+'/#home'});
  assert.equal(signin.status,200);assert.equal(new URL((await signin.json()).url).hostname,'accounts.google.com');
  assert.equal((await call('/api/auth/sign-out',a,'POST',{})).status,200);
  assert.equal((await call('/api/records',a)).status,401);
 }finally{await platform.dispose();}
});
