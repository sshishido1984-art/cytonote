import {createAuth} from './auth.mjs';
import {records,json} from './records.mjs';
export default {async fetch(request,env){
 const url=new URL(request.url);
 const configured=!!(env.DB&&env.APP_ORIGIN&&env.BETTER_AUTH_SECRET&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET);
 if(url.pathname==='/account-config.json')return json({cloudflareUrl:configured?env.APP_ORIGIN:''});
 if(url.pathname.startsWith('/api/')){
  if(!configured)return json({message:'ログイン機能は準備中です'},503);
  if(url.origin!==env.APP_ORIGIN)return json({message:'Host not allowed'},403);
  try{
   const auth=createAuth(env);
   if(url.pathname.startsWith('/api/auth/'))return auth.handler(request);
   const session=await auth.api.getSession({headers:request.headers});
   if(url.pathname==='/api/me')return request.method==='GET'?json({user:session?.user?{id:session.user.id,email:session.user.email}:null}):json({message:'Method not allowed'},405);
   if(url.pathname==='/api/records')return records(request,env,session?.user??null);
   return json({message:'Not found'},404);
  }catch{return json({message:'処理できませんでした。時間をおいて再試行してください。'},500);}
 }
 return env.ASSETS.fetch(request);
}};
