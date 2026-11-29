import {AccountStore,mergeGuest} from './account-store.mjs';
import {STORAGE_KEY,freshState,normalizeState} from './core.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function initAccount({questions,getState,applyState,toast,clientFactory}){
 const box=document.querySelector('#account-panel'),badge=document.querySelector('#account-status');
 let client=null,user=null,release=null,switching=false,generation=0,enabled=false,mail='',authBusy=false,config=null;
 const normalize=raw=>normalizeState(raw,questions);
 const guest=()=>{const raw=localStorage.getItem(STORAGE_KEY);return raw?normalize(JSON.parse(raw)):freshState();};
 const store=new AccountStore({storage:localStorage,normalize,onStatus:()=>draw(),remote:{
  async read(id){const {data,error}=await client.from('cytonote_records').select('state,version').eq('user_id',id).maybeSingle().abortSignal(AbortSignal.timeout(20000));if(error)throw error;return data;},
  async save(id,state,version){
   const {data:{session},error}=await client.auth.getSession();
   if(error||session?.user.id!==id)throw new Error('認証の確認が必要です');
   // Bind each request to its captured token, never a later user's session.
   const response=await fetch(`${config.supabaseUrl}/rest/v1/rpc/cytonote_save`,{method:'POST',headers:{apikey:config.publishableKey,Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({p_state:state,p_version:version}),signal:AbortSignal.timeout(20000)});
   const data=await response.json();if(!response.ok)throw new Error(data.message??'保存できませんでした');return data;
  }
 }});
 function draw(){
  badge.textContent=user?(store.statusText||'記録を確認中'):'ログインなし・この端末に保存';
  document.querySelector('#storage-description').textContent=user?'回答・メモ・お気に入りは、このアカウントの記録として保存します。保存状態を確認してから画面を閉じてください。共有端末では利用後にログアウトしてください。':'ログインなしの記録はこのブラウザに保存します。ログイン後、本人の記録をクラウドから読み込めます。端末の履歴を移す場合は「引き継ぐ」を選んでください。';
  if(!enabled){box.innerHTML='<p>アカウント機能は準備中です。現在は端末内の記録で学習できます。</p>';return;}
  if(user){box.innerHTML=`<p><strong>${esc(user.email)}</strong></p><p role="status">${esc(store.statusText)}</p><div class="settings-actions"><button class="button secondary" data-account="sync" ${switching?'disabled':''}>記録を再確認・再送</button><button class="button secondary" data-account="logout" ${switching?'disabled':''}>ログアウト</button></div>${store.conflict?'<p class="error">別端末の記録は上書きしていません。この端末のバックアップを保存した後、クラウドの記録を読み込んでください。</p><button class="button secondary" data-account="cloud">クラウドの記録を使う</button>':''}<button class="button quiet" data-account="migrate" ${!store.ready||store.conflict||switching?'disabled':''}>ログイン前の端末の履歴を引き継ぐ</button>`;}
  else box.innerHTML=`<p>メールで届く確認コードでログインします。初めての方はアカウントを作成します。</p><form id="account-email"><label for="login-email">メールアドレス</label><input id="login-email" type="email" autocomplete="email" required maxlength="254" value="${esc(mail)}"><button class="button primary" ${authBusy?'disabled':''}>確認コードを送る</button></form>${mail?`<form id="account-code"><label for="login-code">確認コード</label><input id="login-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" minlength="6" maxlength="10" required><button class="button primary" ${authBusy?'disabled':''}>ログイン</button></form>`:''}<p class="small">メールアドレスは認証サービスに、回答・メモ・お気に入りは本人の記録として保存します。メモには患者情報などを書かないでください。</p>`;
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
    const {data,error}=await client.auth.getUser();if(gen!==generation)return;
    if(error||data.user?.id!==next.id)throw new Error('本人確認ができません。再ログインしてください。');
    await acquire(next.id);if(gen!==generation){release?.();release=null;return;}
    await store.open(next);if(gen!==generation)return;
    applyState(store.ready?store.state:freshState());
   }else applyState(guest());
  }catch(err){toast(err.message);store.status(err.message);}
  finally{if(gen===generation){switching=false;draw();}}
 }
 box.addEventListener('submit',async e=>{
  e.preventDefault();if(authBusy)return;const id=e.target.id;
  const email=id==='account-email'?document.querySelector('#login-email').value.trim():mail;
  const token=id==='account-code'?document.querySelector('#login-code').value.trim():null;
  authBusy=true;mail=email;draw();
  try{const {error}=id==='account-email'?await client.auth.signInWithOtp({email}):await client.auth.verifyOtp({email,token,type:'email'});if(error)throw error;toast(id==='account-email'?'確認コードを送信しました。届かない場合は迷惑メールも確認してください。':'ログインしました。');}
  catch{toast(id==='account-email'?'送信できませんでした。メールアドレスを確認し、時間をおいてお試しください。':'確認コードが無効または期限切れです。もう一度送信してください。');}
  finally{authBusy=false;draw();}
 });
 box.addEventListener('click',async e=>{
  const action=e.target.closest('[data-account]')?.dataset.account;if(!action||switching)return;
  try{
   if(action==='logout'){
    await store.flush();if(store.dirty){toast('未送信の記録があります。再送または競合の確認を行ってください。');return;}
    const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;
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
  if(!config.supabaseUrl||!config.publishableKey){draw();return api;}
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.supabaseUrl)||!config.publishableKey.startsWith('sb_publishable_'))throw new Error();
  const createClient=clientFactory??(await import('./vendor/supabase.mjs')).createClient;
  client=createClient(config.supabaseUrl,config.publishableKey,{auth:{storage:sessionStorage,storageKey:'cytonote.auth.v1',persistSession:true,detectSessionInUrl:false}});enabled=true;
  client.auth.onAuthStateChange((event,session)=>{if(event!=='INITIAL_SESSION')setTimeout(()=>switchUser(session?.user??null),0);});
  const {data,error}=await client.auth.getSession();if(error)throw error;
  if(data.session)await switchUser(data.session.user);else draw();
 }catch{box.innerHTML='<p class="error">ログイン機能を読み込めませんでした。再読み込みしてください。</p>';}
 window.addEventListener('online',()=>store.flush());
 window.addEventListener('beforeunload',e=>{if(store.dirty){e.preventDefault();e.returnValue='';}});
 return api;
}
