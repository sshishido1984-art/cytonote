import {DatabaseSync} from 'node:sqlite';
import {getMigrations} from 'better-auth/db/migration';
import {authOptions} from '../cloudflare/auth.mjs';
import {writeFile} from 'node:fs/promises';
const db=new DatabaseSync(':memory:');
const plan=await getMigrations(authOptions({DB:db,APP_ORIGIN:'http://localhost:8787',BETTER_AUTH_SECRET:'schema-generation-only-not-a-production-secret',GOOGLE_CLIENT_ID:'schema',GOOGLE_CLIENT_SECRET:'schema'}));
await writeFile('cloudflare/migrations/0001_auth.sql',await plan.compileMigrations(),{flag:'wx'});db.close();
