import {createCloudflareClient} from './cloudflare-client.mjs';
import {AccountStore,mergeGuest} from './account-store.mjs';
import {STORAGE_KEY,freshState,normalizeState} from './core.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function initAccount({questions,getState,applyState,toast,clientFactory}){
 const box=document.querySelector('#account-panel'),badge=document.querySelector('#account-status');
 let client=null,user=null,release=null,switching=false,generation=0,enabled=false,mail='',authBusy=false,config=null;
 const normalize=raw=>normalizeState(raw,questions);
 const guest=()=>{const raw=localStorage.getItem(STORAGE_KEY);return raw?normalize(JSON.parse(raw)):freshState();};
 const store=new AccountStore({storage:localStorage,normalize,onStatus:()=>draw(),remote:{
  read:id=>client.read(id),
  save:(id,state,version)=>client.save(id,state,version)
 }});
 function draw(){
  badge.textContent=user?(store.statusText||'記録を確認中'):'ログインなし・この端末に保存';
  document.querySelector('#storage-description').textContent=user?'回答・メモ・お気に入りは、このアカウントの記録として保存します。保存状態を確認してから画面を閉じてください。共有端末では利用後にログアウトしてください。':'ログインなしの記録はこのブラウザに保存します。ログイン後、本人の記録をクラウドから読み込めます。端末の履歴を移す場合は「引き継ぐ」を選んでください。';
  if(!enabled){box.innerHTML='<p>アカウント機能は準備中です。現在は端末内の記録で学習できます。</p>';return;}
  if(user){box.innerHTML=`<p><strong>${esc(user.email)}</strong></p><p role="status">${esc(store.statusText)}</p><div class="settings-actions"><button class="button secondary" data-account="sync" ${switching?'disabled':''}>記録を再確認・再送</button><button class="button secondary" data-account="logout" ${switching?'disabled':''}>ログアウト</button></div>${store.conflict?'<p class="error">別端末の記録は上書きしていません。この端末のバックアップを保存した後、クラウドの記録を読み込んでください。</p><button class="button secondary" data-account="cloud">クラウドの記録を使う</button>':''}<button class="button quiet" data-account="migrate" ${!store.ready||store.conflict||switching?'disabled':''}>ログイン前の端末の履歴を引き継ぐ</button>`;}
  else box.innerHTML=`<p>Googleアカウントでログインし、ご本人の学習記録を保存します。</p><button class="button primary" data-account="login">Googleでログイン</button><p class="small">ログインに使うメールアドレスと学習記録をCloudflareに保存します。Googleのパスワードをこのサイトで入力することはありません。メモには患者情報などを書かないでください。</p>`;
 }
 async function acquire(id){
  if(!navigator.locks)throw new Error('このブラウザではログイン記録を安全に開けません。最新のブラウザをご利用ください。');
  return new Promise((resolve,reject)=>{navigator.locks.request(`cytonote-user-${id}`,{ifAvailable:true},async lock=>{
   if(!lock){reject(new Error('このアカウントを別のタブで使用中です。そのタブを閉じて再試行してください。'));return;}
   await new Promise(done=>{release=done;resolve();});
  }).catch(reject);});
 }
 async function switchUser(next){
  if(user?.id===next?.id)return;
  const gen=++generation;switching=true;store.close();release?.();release=null;user=next;applyState(freshState());draw();
  try{
   if(next){
    const verified=await client.user();if(gen!==generation)return;
    if(verified?.id!==next.id)throw new Error('本人確認ができません。再ログインしてください。');
    await acquire(next.id);if(gen!==generation){release?.();release=null;return;}
    await store.open(next);if(gen!==generation)return;
    applyState(store.ready?store.state:freshState());
   }else applyState(guest());
  }catch(err){toast(err.message);store.status(err.message);}
  finally{if(gen===generation){switching=false;draw();}}
 }
 box.addEventListener('click',async e=>{
  const action=e.target.closest('[data-account]')?.dataset.account;if(!action||switching)return;
  try{
   if(action==='login'){await client.signIn();return;}
   if(action==='logout'){
    await store.flush();if(store.dirty){toast('未送信の記録があります。再送または競合の確認を行ってください。');return;}
    await client.signOut();
    if(user)localStorage.removeItem(`cytonote.account.v1.${user.id}`);
    await switchUser(null);toast('ログアウトしました。');
   }
   if(action==='sync'){
    if(!release){const next=user;user=null;await switchUser(next);return;}
    if(store.conflict){toast('先にバックアップを保存し、競合を確認してください。');return;}
    if(store.dirty)await store.flush();else{switching=true;draw();await store.open(user);applyState(store.ready?store.state:freshState());switching=false;draw();}
   }
   if(action==='cloud'&&confirm('この端末の未送信分をバックアップに書き出しましたか？ 表示をクラウドの記録に切り替えます。')){switching=true;draw();try{await store.useCloud();applyState(store.state);}finally{switching=false;draw();}}
   if(action==='migrate'&&confirm('この端末のログイン前の履歴はご本人のものですか？ 現在のアカウントに追加します。同じ問題のメモはアカウント側を優先します。')){const merged=normalize(mergeGuest(getState(),guest()));store.save(merged);applyState(merged);await store.flush();toast('端末の履歴を引き継ぎました。元の記録も残しています。');}
  }catch(err){toast(err.message||'処理できませんでした。通信をご確認ください。');}
 });
 const api={canEdit:()=>!switching&&(!user||(store.ready&&!store.conflict)),save(state){if(user)store.save(state);else localStorage.setItem(STORAGE_KEY,JSON.stringify(state));},isLoggedIn:()=>!!user,identity:()=>`${user?.id??'guest'}:${generation}`};
 try{
  const response=await fetch('./account-config.json',{cache:'no-store'});if(!response.ok)throw new Error();config=await response.json();
  if(!config.cloudflareUrl){draw();return api;}
  const target=new URL(config.cloudflareUrl);
  if(target.protocol!=='https:'&&target.hostname!=='localhost')throw new Error();
  if(target.origin!==location.origin){
   box.innerHTML=`<p>ログインと同期はCloudflare版で利用できます。初回は下のボタンで現在の記録を書き出し、移動先で読み込んでください。</p><button class="button secondary" data-action="export">現在の記録をバックアップ</button><p><a class="button primary" href="${esc(target.origin)}">ログインできるCytoNoteを開く</a></p>`;
   return api;
  }
  client=(clientFactory??createCloudflareClient)(target.origin);enabled=true;
  const current=await client.user();if(current)await switchUser(current);else draw();
  window.addEventListener('focus',async()=>{try{const current=await client.user();await switchUser(current);}catch{toast('ログイン状態を確認できませんでした。');}});
 }catch{box.innerHTML='<p class="error">ログイン機能を読み込めませんでした。再読み込みしてください。</p>';}
 window.addEventListener('online',()=>store.flush());
 window.addEventListener('beforeunload',e=>{if(store.dirty){e.preventDefault();e.returnValue='';}});
 return api;
}
