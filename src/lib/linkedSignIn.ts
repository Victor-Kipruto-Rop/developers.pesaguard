import { apiData } from "./api";
import type { AuthSession } from "../types/auth";

export type Provider = "GITHUB" | "GOOGLE";
const endpoint = "/api/v1/auth/linked-sign-in";
const storage = "pesaguard.linked-sign-in.pending.v1";
const paths = {GITHUB: "https://github.com/login/oauth/authorize", GOOGLE: "https://accounts.google.com/o/oauth2/v2/auth"} as const;
const returnPath = "/auth/provider";
const noncePattern = /^[A-Za-z0-9_-]{43}$/;
type Pending = {provider:Provider; mode:"connect"|"sign-in"; browser:string;state:string; at:number};

export function isProvider(v:unknown):v is Provider {return v==="GITHUB"||v==="GOOGLE";}
function post<T>(path:string,data:object,anonymous=false){
 return apiData<T>(endpoint+path,{method:"POST",body:JSON.stringify(data),anonymous,skipRefresh:anonymous});
}
export async function providers(signal?:AbortSignal){
 const values=await apiData<unknown>(endpoint+"/providers",{anonymous:true,signal});
 return Array.isArray(values)?[...new Set(values.filter(isProvider))]:[];
}
export async function connections(signal?:AbortSignal){
 const values=await apiData<unknown>(endpoint+"/connections",{signal});
 return Array.isArray(values)?values.filter(isProvider):[];
}
export async function startLinkedSignIn(provider:Provider,proof?:{password:string;otp:string}){
 const browser=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
 // Require working tab-local storage before an authentication redirect.
 sessionStorage.removeItem(storage);
 const result=await post<{authorizationUrl:string}>(proof?"/connect/start":"/start",{provider,browser,...proof},!proof);
 const url=new URL(result.authorizationUrl);
 const state=url.searchParams.get("state")??"";
 if((url.origin+url.pathname)!==paths[provider]||url.username||url.password||url.hash||!noncePattern.test(state))
   throw new Error("The provider destination was not valid.");
 const pending:Pending={provider,mode:proof?"connect":"sign-in",browser,state,at:Date.now()};
 sessionStorage.setItem(storage,JSON.stringify(pending));
 window.location.assign(url.href);
}
export function disconnectProvider(provider:Provider,password:string,otp:string){
 // The disconnect endpoint uses the same validated proof shape as connect.
 const browser=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
 return post<Provider[]>("/disconnect",{provider,password,otp,browser});
}

type Completion = {mode:"connect"}|{mode:"sign-in";browser:string;grant:string};
let callback:Promise<Completion>|null=null;
export function finishProviderCallback(authenticated:boolean):Promise<Completion>{
 if(callback)return callback;
 callback=(async()=>{
  const query=new URLSearchParams(location.search);
  // Remove authorization code/state before initiating any API call or navigation.
  history.replaceState(history.state,"",returnPath);
  let item:Pending|null=null;
  try{item=JSON.parse(sessionStorage.getItem(storage)??"null") as Pending|null;}finally{sessionStorage.removeItem(storage);}
  const code=query.get("code"),state=query.get("state");
  if(!item||!isProvider(item.provider)||!["connect","sign-in"].includes(item.mode)||typeof item.at!=="number"||!Number.isFinite(item.at)||
    Date.now()-item.at>300000||Date.now()<item.at||!noncePattern.test(item.browser)||!noncePattern.test(item.state)||
    query.has("error")||query.getAll("state").length!==1||query.getAll("code").length!==1||state!==item.state||!code||code.length>2048||
    (item.mode==="connect")!==authenticated)throw new Error("Provider sign-in was canceled or expired. Start again in the same tab.");
  const data={provider:item.provider,browser:item.browser,state,code};
  if(item.mode==="connect"){await post<unknown>("/connect/finish",data);return {mode:"connect"};}
  const result=await post<{grant:string}>("/verify",data,true);
  if(!noncePattern.test(result.grant))throw new Error("The verification request was not valid.");
  return {mode:"sign-in",browser:item.browser,grant:result.grant};
 })();
 return callback;
}
export function verifyLinkedSignIn(grant:string,browser:string,otp:string){
 return post<AuthSession>("/sign-in",{grant,browser,otp},true);
}
