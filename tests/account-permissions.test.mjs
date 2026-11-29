import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {freshState} from '../dist/core.mjs';
test('database enforces owner isolation, anonymous denial, CAS and validation',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated;
 insert into auth.users values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');`);
 await db.exec(await readFile(new URL('../supabase/001_study_records.sql',import.meta.url),'utf8'));
 const login=async id=>db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id}';`);
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
 const save=async(state,v)=>db.query('select public.cytonote_save($1::jsonb,$2::bigint) as version',[JSON.stringify(state),v]);
 await login(a);assert.equal((await save({...freshState(),notes:{q:'A private'}},0)).rows[0].version,1);
 await assert.rejects(save(freshState(),0),/CYTONOTE_CONFLICT/);
 await assert.rejects(save({schema:1},1),/Invalid study record/);
 await login(b);assert.equal((await db.query('select * from public.cytonote_records')).rows.length,0);
 await assert.rejects(db.exec('update public.cytonote_records set version=100'),/permission denied/);
 await assert.rejects(db.exec('delete from public.cytonote_records'),/permission denied/);
 await save({...freshState(),notes:{q:'B private'}},0);
 assert.equal((await db.query('select state from public.cytonote_records')).rows[0].state.notes.q,'B private');
 await login(a);assert.equal((await db.query('select state from public.cytonote_records')).rows[0].state.notes.q,'A private');
 await db.exec('reset role; set role anon;');
 await assert.rejects(db.query('select * from public.cytonote_records'),/permission denied/);
 await assert.rejects(save(freshState(),0),/permission denied/);
 }finally{await db.close();}
});
