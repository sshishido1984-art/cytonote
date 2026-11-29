import {build} from 'esbuild';
await build({stdin:{contents:"export {createClient} from '@supabase/supabase-js';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,outfile:'dist/vendor/supabase.mjs',legalComments:'eof'});
import {readFile} from 'node:fs/promises';
const config=JSON.parse(await readFile('dist/account-config.json','utf8'));
if(config.supabaseUrl||config.publishableKey){
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.supabaseUrl)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))throw new Error('Use only a Supabase HTTPS project URL and sb_publishable_ public key. Never publish a secret key.');
}
if(Object.keys(config).some(k=>!['supabaseUrl','publishableKey'].includes(k)))throw new Error('Unexpected account configuration field');
