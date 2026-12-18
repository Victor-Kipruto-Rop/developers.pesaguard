import "./linked-provider.css";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {useAuth} from "../../context/AuthContext";
import {connections,disconnectProvider,finishProviderCallback,providers,startLinkedSignIn,verifyLinkedSignIn,type Provider} from "../../lib/linkedSignIn";

const title:Record<Provider,string>={GITHUB:"GitHub",GOOGLE:"Google"};
const securityPath="/?page=account-settings&section=security";
const generic="This sign-in request could not be completed. Try again or sign in with your password.";

export function LinkedProviderLogin(){
 const [available,setAvailable]=useState<Provider[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 useEffect(()=>{const a=new AbortController();void providers(a.signal).then(v=>{if(!a.signal.aborted)setAvailable(v);},()=>{});return()=>a.abort();},[]);
 if(!available.length)return null;
 return <fieldset className="linked-provider-buttons"><legend>Or use a linked account</legend>
 {error&&<p role="alert">{error}</p>}
 {available.map(p=><button key={p} type="button" className="button button--secondary" disabled={busy} onClick={async()=>{
  if(lock.current)return;lock.current=true;setBusy(true);setError("");
  try{await startLinkedSignIn(p);}catch{setError(generic);lock.current=false;setBusy(false);}
 }}>Continue with {title[p]}</button>)}
 <p>Link the provider in Account settings first. An authenticator code is still required.</p></fieldset>;
}

export function LinkedProviderSettings(){
 const [available,setAvailable]=useState<Provider[]|null>(null),[linked,setLinked]=useState<Provider[]>([]);
 const [pending,setPending]=useState<{provider:Provider;remove:boolean}|null>(null);
 const [password,setPassword]=useState(""),[otp,setOtp]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 useEffect(()=>{
  const a=new AbortController();
  void Promise.all([providers(a.signal),connections(a.signal)]).then(([supported,current])=>{if(!a.signal.aborted){setAvailable(supported);setLinked(current);}},
  ()=>{if(!a.signal.aborted){setAvailable([]);setError("Provider settings are not available on this deployment.");}});
  return()=>a.abort();
 },[]);
 function open(provider:Provider,remove:boolean){setPassword("");setOtp("");setError("");setPending({provider,remove});}
 async function submit(e:FormEvent){
  e.preventDefault();if(lock.current||!pending||!password||!/^\d{6}$/.test(otp))return;
  lock.current=true;setBusy(true);setError("");
  try{
   if(pending.remove){setLinked(await disconnectProvider(pending.provider,password,otp));setPending(null);}
   else await startLinkedSignIn(pending.provider,{password,otp});
  }catch{setError("Could not verify this change. Confirm your password and authenticator code, then try again.");}
  finally{setPassword("");setOtp("");lock.current=false;setBusy(false);}
 }
 return <section className="panel linked-provider-settings" aria-labelledby="linked-provider-heading">
 <h2 id="linked-provider-heading">Connected sign-in providers</h2>
 <p>Connect GitHub or Google as another way to sign in. Linking requires your current password and an enrolled authenticator. Provider email addresses never link accounts automatically.</p>
 <a href="/?page=security-center">Manage authenticator in Security Center</a>
 {error&&<p role="alert">{error}</p>}
 {available===null?<p role="status">Checking availability…</p>:
 (["GITHUB","GOOGLE"] as const).map(p=><div className="linked-provider-row" key={p}>
  <div><strong>{title[p]}</strong><span>{linked.includes(p)?"Connected":available.includes(p)?"Not connected":"Not configured"}</span></div>
  {linked.includes(p)?<button type="button" className="button button--secondary" disabled={busy} onClick={()=>open(p,true)}>Disconnect {title[p]}</button>:
   available.includes(p)?<button type="button" className="button button--secondary" disabled={busy} onClick={()=>open(p,false)}>Connect {title[p]}</button>:null}
 </div>)}
 {pending&&<form className="linked-provider-proof" onSubmit={e=>void submit(e)}>
  <h3>{pending.remove?"Disconnect":"Connect"} {title[pending.provider]}</h3>
  {pending.remove&&<p>This prevents new sign-ins using this provider. To sign out existing devices, use Sessions in Security Center.</p>}
  <label>Current password<input className="field-control" type="password" autoComplete="current-password" maxLength={128} required disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}/></label>
  <label>Six-digit authenticator code<input className="field-control" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={busy} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))}/></label>
  <div className="linked-provider-buttons"><button className="button button--primary" disabled={busy}>{busy?"Verifying…":pending.remove?"Confirm disconnect":"Continue to "+title[pending.provider]}</button>
  <button className="button button--secondary" type="button" disabled={busy} onClick={()=>{setPassword("");setOtp("");setPending(null);}}>Cancel</button></div>
 </form>}</section>;
}

export function LinkedProviderCallback(){
 const {status,acceptSession}=useAuth();
 const [grant,setGrant]=useState<{grant:string;browser:string}|null>(null);
 const [error,setError]=useState(""),[otp,setOtp]=useState(""),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{
  if(status==="checking"||status==="authenticating")return;
  let current=true;
  void finishProviderCallback(status==="authenticated").then(result=>{
   if(!current)return;
   if(result.mode==="connect")window.location.replace(securityPath);
   else setGrant(result);
  },()=>{if(current)setError(generic);});
  return()=>{current=false;};
 },[status]);
 async function submit(e:FormEvent){
  e.preventDefault();if(lock.current||!grant||!/^\d{6}$/.test(otp)||status==="authenticated")return;
  lock.current=true;setBusy(true);
  try{
   const session=await verifyLinkedSignIn(grant.grant,grant.browser,otp);
   setGrant(null);setOtp("");acceptSession(session);window.location.replace("/");
  }catch{setGrant(null);setOtp("");setError(generic);setBusy(false);lock.current=false;}
 }
 return <main className="linked-callback"><section className="panel linked-provider-settings">
  <h1>{grant?"Verify your sign-in":"Connected account sign-in"}</h1>
  {error?<><p role="alert">{error}</p><a href={status==="authenticated"?securityPath:"/login"}>Return to {status==="authenticated"?"account settings":"sign-in"}</a></>:
  grant?<form className="linked-provider-proof" onSubmit={e=>void submit(e)}><p>Enter the code from your PesaGuard authenticator to finish signing in.</p>
   <label>Six-digit authenticator code<input className="field-control" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={busy} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))}/></label>
   <button className="button button--primary" disabled={busy}>{busy?"Verifying…":"Verify sign-in"}</button><a href="/login">Cancel</a>
  </form>:<p role="status">Checking the provider response…</p>}
 </section></main>;
}
