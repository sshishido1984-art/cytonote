import {freshState} from './core.mjs';
export const userKey = id => `cytonote.account.v1.${id}`;
export function mergeGuest(account, guest) {
 const merged=structuredClone(account), seen=new Set(account.attempts.map(a=>`${a.sessionId}:${a.id}`));
 for(const a of guest.attempts)if(!seen.has(`${a.sessionId}:${a.id}`)){merged.attempts.push(a);seen.add(`${a.sessionId}:${a.id}`);}
 merged.attempts.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 merged.bookmarks=[...new Set([...account.bookmarks,...guest.bookmarks])];
 // Account notes and active session take precedence; guest data is never deleted.
 merged.notes={...guest.notes,...account.notes};
 return merged;
}
export class AccountStore {
 constructor({remote,storage,normalize,onStatus=()=>{}}){Object.assign(this,{remote,storage,normalize,onStatus});this.epoch=0;this.reset();}
 reset(){this.user=null;this.ready=false;this.dirty=false;this.conflict=false;this.version=0;this.state=freshState();this.serial=0;this.running=null;}
 close(){this.epoch++;clearTimeout(this.timer);this.reset();}
 status(value){this.statusText=value;this.onStatus(value);}
 cache(){this.storage.setItem(userKey(this.user.id),JSON.stringify({state:this.state,version:this.version,dirty:this.dirty}));}
 async open(user){
  this.close();this.user=user;const epoch=this.epoch;this.status('記録を読み込み中');
  try{
   const row=await this.remote.read(user.id);if(epoch!==this.epoch)return;
   const raw=this.storage.getItem(userKey(user.id)), local=raw?JSON.parse(raw):null;
   this.version=row?.version??0;
   if(local?.dirty){this.state=this.normalize(local.state);this.dirty=true;this.conflict=local.version!==this.version;this.version=local.version;}
   else this.state=row?this.normalize(row.state):freshState();
   this.ready=true;this.cache();
   this.status(this.conflict?'別の端末の更新と競合しています':this.dirty?'未送信の記録があります':'クラウドの記録を読み込みました');
   if(this.dirty&&!this.conflict)await this.flush();
  }catch{if(epoch===this.epoch){this.ready=false;this.status('記録を読み込めません。通信を確認して再試行してください。');}}
 }
 save(state){
  if(!this.ready||this.conflict)throw new Error('記録の読み込み・競合の確認が必要です。');
  this.state=structuredClone(state);this.dirty=true;this.serial++;this.cache();this.status('端末に保存済み・送信待ち');
  clearTimeout(this.timer);this.timer=setTimeout(()=>this.flush(),700);
 }
 async flush(){
  if(this.running)return this.running;
  if(!this.user||!this.ready||!this.dirty||this.conflict)return;
  const epoch=this.epoch;
  const task=(async()=>{
   while(this.dirty&&!this.conflict&&epoch===this.epoch){
    const serial=this.serial,snapshot=structuredClone(this.state),id=this.user.id;
    this.status('クラウドへ保存中');
    try{
     const version=await this.remote.save(id,snapshot,this.version);
     if(epoch!==this.epoch)return;
     this.version=version;this.dirty=this.serial!==serial;this.cache();
     this.status(this.dirty?'追加の変更を保存中':'クラウドに保存済み');
    }catch(err){
     if(epoch!==this.epoch)return;
     this.conflict=String(err.message).includes('CYTONOTE_CONFLICT');
     this.status(this.conflict?'別の端末の更新と競合しています':'端末に保存済み・通信回復後に再送してください');break;
    }
   }
  })();
  this.running=task;try{await task;}finally{if(epoch===this.epoch)this.running=null;}
 }
 async useCloud(){
  if(!this.user||this.running)throw new Error('保存が終了してから再試行してください。');
  const epoch=this.epoch,row=await this.remote.read(this.user.id);if(epoch!==this.epoch)return;
  const next=row?this.normalize(row.state):freshState();
  // Preserve an independent recovery copy before explicitly discarding pending edits.
  if(this.dirty)this.storage.setItem(`${userKey(this.user.id)}.recovery.${Date.now()}`,JSON.stringify(this.state));
  this.state=next;this.version=row?.version??0;this.dirty=false;this.conflict=false;this.ready=true;this.cache();this.status('クラウドの記録を読み込みました');
 }
}
