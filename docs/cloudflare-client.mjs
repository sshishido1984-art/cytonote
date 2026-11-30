export function createCloudflareClient(baseURL){
 async function request(path,{method='GET',body,userId}={}){
  const response=await fetch(`${baseURL}${path}`,{method,credentials:'same-origin',headers:{...(body?{'Content-Type':'application/json'}:{}),...(userId?{'X-Cytonote-User':userId}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});
  const data=await response.json();if(!response.ok)throw new Error(data.message??'通信に失敗しました');return data;
 }
 return {
  user:async()=>(await request('/api/me')).user,
  read:id=>request('/api/records',{userId:id}),
  save:(id,state,version)=>request('/api/records',{method:'PUT',userId:id,body:{state,version}}),
  async signIn(){const data=await request('/api/auth/sign-in/social',{method:'POST',body:{provider:'google',callbackURL:`${baseURL}/#home`}});if(!data.url)throw Error('ログインを開始できませんでした');location.assign(data.url);},
  signOut:()=>request('/api/auth/sign-out',{method:'POST',body:{}})
 };
}
