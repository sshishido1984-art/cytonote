import {betterAuth} from 'better-auth';
export function authOptions(env){
 return {
  appName:'CytoNote', baseURL:env.APP_ORIGIN, basePath:'/api/auth',
  secret:env.BETTER_AUTH_SECRET, database:env.DB,
  trustedOrigins:[env.APP_ORIGIN],
  socialProviders:{google:{clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET,prompt:'select_account'}},
  session:{expiresIn:60*60*24*7,updateAge:60*60*24,cookieCache:{enabled:false}},
  rateLimit:{enabled:true,storage:'database',window:60,max:30},
  advanced:{cookiePrefix:'cytonote',useSecureCookies:!env.APP_ORIGIN.startsWith('http://localhost'),ipAddress:{ipAddressHeaders:['cf-connecting-ip']}}
 };
}
export const createAuth=env=>betterAuth(authOptions(env));
