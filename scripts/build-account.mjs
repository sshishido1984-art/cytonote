import {readFile} from 'node:fs/promises';
const config=JSON.parse(await readFile('dist/account-config.json','utf8'));
if(Object.keys(config).some(k=>k!=='cloudflareUrl'))throw new Error('Only cloudflareUrl is allowed. Never put secrets in public files.');
if(config.cloudflareUrl){const u=new URL(config.cloudflareUrl);if(u.protocol!=='https:'||u.origin!==config.cloudflareUrl)throw new Error('Use the HTTPS origin of your Cloudflare app');}
