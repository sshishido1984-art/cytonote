export const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function readBody(request){
 const reader=request.body?.getReader();if(!reader)throw Error('INVALID_BODY');let size=0;const chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1_500_000){await reader.cancel();throw Error('TOO_LARGE');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 return JSON.parse(new TextDecoder().decode(bytes));
}
export function validState(s){return !!s&&s.schema===1&&Array.isArray(s.attempts)&&s.attempts.length<=50000&&Array.isArray(s.bookmarks)&&s.bookmarks.every(x=>typeof x==='string')&&s.notes&&typeof s.notes==='object'&&!Array.isArray(s.notes)&&Object.values(s.notes).every(x=>typeof x==='string'&&x.length<=4000)&&(s.session===null||typeof s.session==='object')&&s.attempts.every(a=>a&&typeof a.id==='string'&&typeof a.sessionId==='string'&&Array.isArray(a.selected)&&a.selected.every(x=>Number.isInteger(x)&&x>=1&&x<=5)&&Number.isFinite(Date.parse(a.at)));}
export async function records(request,env,user){
 if(!user)return json({message:'ログインが必要です'},401);
 if(request.headers.get('X-Cytonote-User')!==user.id)return json({message:'ログインしたユーザーが変わりました。再読み込みしてください。'},403);
 if(request.method==='GET'){
  const row=await env.DB.prepare('SELECT state,version FROM study_records WHERE user_id=?').bind(user.id).first();
  return json(row?{state:JSON.parse(row.state),version:row.version}:null);
 }
 if(request.method!=='PUT')return json({message:'Method not allowed'},405);
 if(request.headers.get('origin')!==env.APP_ORIGIN)return json({message:'Origin not allowed'},403);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return json({message:'JSON required'},415);
 let body;try{body=await readBody(request);}catch(err){return json({message:'記録の形式またはサイズを確認してください'},err.message==='TOO_LARGE'?413:400);}
 if(!Number.isSafeInteger(body?.version)||body.version<0||!validState(body.state))return json({message:'Invalid study record'},400);
 const data=JSON.stringify(body.state);
 const row=body.version===0
  ? await env.DB.prepare('INSERT INTO study_records(user_id,state,version) VALUES(?,?,1) ON CONFLICT(user_id) DO NOTHING RETURNING version').bind(user.id,data).first()
  : await env.DB.prepare("UPDATE study_records SET state=?,version=version+1,updated_at=datetime('now') WHERE user_id=? AND version=? RETURNING version").bind(data,user.id,body.version).first();
 return row?json(row.version):json({message:'CYTONOTE_CONFLICT'},409);
}
