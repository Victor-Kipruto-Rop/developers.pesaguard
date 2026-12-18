"use client";

import { Github, ShieldCheck } from "lucide-react";

const providers = ["Google", "GitHub"] as const;
export type SignInProvider = typeof providers[number];

export function PreviewSignInProviders({connected,onChange}:{
 connected: readonly SignInProvider[];
 onChange: (provider:SignInProvider, connect:boolean)=>void;
}) {
 return <ul className="st-provider-list" aria-label="Sample sign-in providers">
  {providers.map(provider=>{
   const linked=connected.includes(provider);
   const Icon=provider==="GitHub"?Github:ShieldCheck;
   return <li className="st-row" key={provider}>
    <Icon size={18} aria-hidden="true"/>
    <div><strong>{provider}</strong><small role="status">{linked?"Connected (sample only)":"Not connected in preview"}</small></div>
    <button type="button" className="secondary" onClick={()=>onChange(provider,!linked)}>{linked?"Disconnect":"Connect"} sample {provider}</button>
   </li>;
  })}
 </ul>;
}
