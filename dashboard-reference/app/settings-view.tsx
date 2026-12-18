"use client";
import "./settings.css";
import { AccountLifecycle } from "./account-lifecycle";
import { PreviewSignInProviders, type SignInProvider } from "./preview-sign-in-providers";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight, ArrowUpRight, Bell, Building2, Check, ChevronDown, ClipboardList, Code2, Copy, CreditCard, Database, FolderKanban, Github, ImagePlus, Info, Layers, LockKeyhole, MonitorSmartphone, Search, ShieldCheck, SlidersHorizontal, TriangleAlert, UserRound, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname,useRouter,useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { activeProject, auditExport, auditRows, countries,dateLabel,defaultProject,email,issues,languages,mandatory,projectWrite,revoke,save,signIns,topics,zones,type Audit,type Category,type Editable,type Project,type Scope,type Session,type Snapshot } from "../lib/settings-preview";
import type { Context,Environment } from "../lib/navigation";
import { mockApi } from "../lib/mock-api";
import { developerAccountLinks } from "../lib/account-security-links";
import { resourceAnchorProps } from "../lib/resources";
import { ResourceLink } from "./resource-link";
import {useShellIntent,intentEvent} from "./use-shell-intent";
import { usePreviewSettings } from "./use-preview-settings";
import { NotificationSlot,useNotification } from "./notifications";
import { downloadBillingFile } from "../lib/billing-documents";

const sections=[
 ["profile","Profile",UserRound,"name email avatar phone country time zone"],
 ["preferences","Preferences",SlidersHorizontal,"language time zone date format currency compact density keyboard shortcuts animations code"],
 ["security","Security",ShieldCheck,"change reset password MFA 2FA recovery authentication OAuth GitHub Google passkeys"],
 ["notifications","Notifications",Bell,"alerts email app releases billing security"],
 ["sessions","Sessions",MonitorSmartphone,"devices sign in revoke other browser"],
 ["general","General",Building2,"workspace organization name slug logo default currency"],
 ["projects","Projects",FolderKanban,"create edit archive restore workspace project selector"],
 ["api","API configuration",Code2,"API version idempotency API keys webhooks sandbox url pagination"],
 ["environments","Environment settings",Layers,"Test Live activate go live reset Test"],
 ["privacy","Data & privacy",Database,"data export retention cookies legal privacy marketing analytics"],
 ["team","Team & permissions",Users,"members roles invites project ownership transfer"],
 ["billing","Billing & subscription",CreditCard,"payment methods invoices upgrade subscription"],
 ["audit","Audit activity",ClipboardList,"history actor exports changes"],
 ["danger","Danger zone",TriangleAlert,"delete workspace account archive reset transfer ownership"]
] as const;
type Section=typeof sections[number][0];
type FormKey=keyof Editable;
type Modal={kind:"leave";label:string;go:()=>void}|{kind:"project";project?:Project}|{kind:"archive"|"restore";project:Project}
 |{kind:"provider";provider:SignInProvider;connect:boolean}|{kind:"session";session:Session}|{kind:"revoke";id:string}|{kind:"audit";row:Audit}|{kind:"export"}|{kind:"blocked";title:string;detail:string};
const readSection=(query:string):Section=>{
 const s=new URLSearchParams(query).get("section");return sections.some(i=>i[0]===s&&s!=="team"&&s!=="billing")?s as Section:"profile";
};
const strings=(list:readonly string[])=>list.map(x=>[x,x] as const);
const legal=[
 ["Privacy policy","https://www.pesaguard.co.ke/privacy"],["Terms of service","https://www.pesaguard.co.ke/terms"],["Cookie policy","https://www.pesaguard.co.ke/cookies"],["Security and data protection","https://www.pesaguard.co.ke/security"]
] as const;
function Panel({title,id,description,extra,children}:{title:string;id?:string;description?:string;extra?:ReactNode;children:ReactNode}){
 return <section id={id} tabIndex={id?-1:undefined} className="panel st-panel"><header><div><h3>{title}</h3>{description&&<p>{description}</p>}</div>{extra}</header>{children}</section>;
}
function Fields({children}:{children:ReactNode}){return <div className="st-fields">{children}</div>;}
function Field({name,value,onChange,choices,error,max=120,type="text",disabled=false}:{name:string;value:string;onChange?:(x:string)=>void;choices?:readonly (readonly [string,string])[];error?:string;max?:number;type?:string;disabled?:boolean}){
 const a={value,onChange:(e:{target:{value:string}})=>onChange?.(e.target.value),disabled:disabled||!onChange,"aria-invalid":!!error};
 return <label className="st-field">{name}{choices?<select {...a}>{choices.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>:type==="area"?<textarea {...a} maxLength={max}/>:<input {...a} type={type} maxLength={max} autoComplete="off"/>}{error&&<small className="st-error">{error}</small>}</label>;
}
function Toggle({label,checked,onChange,disabled=false,detail}:{label:string;checked:boolean;onChange?:(x:boolean)=>void;disabled?:boolean;detail?:string}){
 return <label className="st-toggle"><input type="checkbox" role="switch" checked={checked} disabled={disabled||!onChange} onChange={e=>onChange?.(e.target.checked)}/><span><b>{label}</b>{detail&&<small>{detail}</small>}</span></label>;
}
function Empty({children}:{children:ReactNode}){return <p className="st-empty" role="status">{children}</p>;}
function Tag({children}:{children:ReactNode}){return <span className="pill">{children}</span>;}
function Facts({rows}:{rows:[string,ReactNode][]}){return <dl className="st-facts">{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;}
function Table({headers,children,label}:{headers:string[];children:ReactNode;label:string}){return <div className="st-scroll" role="region" aria-label={label} tabIndex={0}><table><thead><tr>{headers.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;}
function DialogBox({title,description,close,children,restore}:{title:string;description:string;close:()=>void;children:ReactNode;restore:()=>void}){
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail st-drawer" onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
 <div className="card-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close settings dialog"><X size={18}/></Dialog.Close></div><Dialog.Description className="muted">{description}</Dialog.Description>
 <div className="st-stack">{children}</div><NotificationSlot/></Dialog.Content></Dialog.Portal></Dialog.Root>;
}
async function image(file:File){
 if(file.size<1||file.size>2_000_000||!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("Choose a JPG, PNG or WebP up to 2 MB.");
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer()),txt=String.fromCharCode(...bytes);
 if(!(file.type==="image/jpeg"&&bytes[0]===255&&bytes[1]===216||file.type==="image/png"&&txt.slice(1,4)==="PNG"||file.type==="image/webp"&&txt.startsWith("RIFF")&&txt.endsWith("WEBP")))throw Error("The file is not a supported image.");
 const source=await createImageBitmap(file);
 try{
  if(source.width*source.height>16_000_000||!source.width||!source.height)throw Error("Use an image under 16 megapixels.");
  const canvas=document.createElement("canvas");canvas.width=128;canvas.height=128;
  const c=canvas.getContext("2d");if(!c)throw Error("Image editing is unavailable.");
  const square=Math.min(source.width,source.height);c.drawImage(source,(source.width-square)/2,(source.height-square)/2,square,square,0,0,128,128);
  const data=canvas.toDataURL("image/webp",.8);if(!data.startsWith("data:image/webp")||data.length>100000)throw Error("Image could not be prepared.");
  return data;
 }finally{source.close();}
}
function Avatar({name,url,change,disabled,label,role}:{name:string;url:string;change:(s:string)=>void;disabled?:boolean;label:string;role?:string}){
 const [busy,setBusy]=useState(false),input=useRef<HTMLInputElement>(null),notify=useNotification();
 return <div className="st-avatar-row"><div className="st-avatar">{url?<img src={url} alt=""/>:name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase()||"D"}</div>
 <div><strong>{name||"Developer"}</strong><small>{role??"JPG, PNG or WebP. Square-cropped on this device."}</small></div>
 <input hidden ref={input} aria-label={label+" file"} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled||busy} onChange={async e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(!file)return;setBusy(true);try{change(await image(file));}catch(e){notify("error",e instanceof Error?e.message:"Unable to preview that image.");}finally{setBusy(false);}}}/>
 <button className="secondary" disabled={busy||disabled} onClick={()=>input.current?.click()}><ImagePlus size={15}/>{busy?"Preparing image…":label}</button>{url&&<button className="text-link" disabled={busy||disabled} onClick={()=>change("")}>Remove image</button>}</div>;
}
const csv=(rows:Record<string,unknown>[])=>{
 if(!rows.length)return "";
 const cell=(v:unknown)=>{let s=String(v??"");if(/^[\s]*[+=@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return [Object.keys(rows[0]).map(cell).join(","),...rows.map(r=>Object.values(r).map(cell).join(","))].join("\r\n");
};
function download(rows:Record<string,unknown>[],kind:string,format:"csv"|"json"){
 if(!rows.length)throw Error("No sample rows match this export.");
 downloadBillingFile(format==="csv"?csv(rows):JSON.stringify(rows,null,2),format==="csv"?"text/csv;charset=utf-8":"application/json",kind+"-sample."+format);
}
export function SettingsView({context,setEnvironment,openGoLive}:{context:Context;setEnvironment:(e:Environment)=>void;openGoLive:()=>void}){
 const stored=usePreviewSettings(),router=useRouter(),pathname=usePathname(),query=useSearchParams(),notify=useNotification();
 const accountScope=useMemo(()=>({workspaceId:context.workspaceId,workspaceName:stored.general.name,
  defaultProject:{id:defaultProject,name:"Default project"},actorId:context.actorId,manage:context.permissions.includes("manage")}),
 [context.workspaceId,context.actorId,context.permissions,stored.general.name]);
 const scope:Scope={workspace:context.workspaceId,actor:context.actorId,write:context.permissions.includes("manage")&&context.role==="Owner",env:context.environment};
 const [section,setSection]=useState<Section>("profile"),[search,setSearch]=useState(""),[draft,setDraft]=useState<Editable>(stored),[base,setBase]=useState(stored),[modal,setModal]=useState<Modal|null>(null),[errors,setErrors]=useState<Record<string,string>>({});
 const [sampleProviders,setSampleProviders]=useState<SignInProvider[]>([]);
 const [busy,setBusy]=useState(false),submitting=useRef(false),trigger=useRef<HTMLElement|null>(null),heading=useRef<HTMLHeadingElement>(null),stableUrl=useRef("");
 const [inventory,setInventory]=useState<{keys:number;hooks:number;active:number;failed:number}[]|null>(null),[inventoryError,setInventoryError]=useState(false);
 const editable:Partial<Record<Section,FormKey>>={profile:"profile",preferences:"prefs",notifications:"notices",general:"general",privacy:"privacy"};
 const form=editable[section], dirty=!!form&&JSON.stringify(draft[form])!==JSON.stringify(base[form]), stale=stored.rev!==base.rev;
 const match=useMemo(()=>sections.filter(([,label,,keys])=>!search.trim()||[...search.trim().toLowerCase().split(/\s+/)].every(w=>(label+" "+keys).toLowerCase().includes(w))),[search]);
 useEffect(()=>{const u=new URL(location.href);stableUrl.current=u.href;setSection(readSection(u.search));},[]);
 useEffect(()=>{if(!dirty&&stale){setBase(stored);setDraft(stored);}},[dirty,stale,stored]);
 useEffect(()=>{
  if(section!=="api"&&section!=="environments")return;
  let active=true;setInventory(null);setInventoryError(false);
  Promise.all((["test","live"] as const).map(async env=>{const [keys,hooks,deliveries]=await Promise.all([mockApi.keys(env,context.projectId),mockApi.hooks(env,context.projectId),mockApi.hookDeliveries(env,context.projectId)]);
   return {keys:keys.length,hooks:hooks.length,active:hooks.filter(h=>h.status==="Active").length,failed:deliveries.filter(d=>d.status==="Failed").length};})).then(x=>{if(active)setInventory(x);}).catch(()=>{if(active)setInventoryError(true);});
  return()=>{active=false;};
 },[section,context.projectId]);
 function open(next:Modal){if(!modal)trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setModal(next);}
 const restore=()=>{if(trigger.current?.isConnected)trigger.current.focus();else heading.current?.focus();};
 const reset=()=>{setDraft(stored);setBase(stored);setErrors({});};
 function select(s:Section,focus=false,targetOverride?:string){
  const term=search.toLowerCase();
  const target=targetOverride??(s==="security"?(/password/.test(term)?"st-password":/mfa|authenticator|recover|passkey|2fa/.test(term)?"st-mfa":/github|google|oauth/.test(term)?"st-providers":"st-auth"):s==="privacy"&&/export/.test(term)?"st-export":s==="api"?"st-api":s==="danger"?"st-danger":null);
  const link=s==="team"?"/team/":s==="billing"?"/billing/":null;
  const go=()=>{setSearch("");if(link){router.push(link);return;}const u=new URL(location.href);if(s==="profile")u.searchParams.delete("section");else u.searchParams.set("section",s);
    if(u.href!==location.href)history.pushState(null,"",u);stableUrl.current=u.href;setSection(s);if(focus)requestAnimationFrame(()=>{const elem=target?document.getElementById(target):null;(elem??heading.current)?.focus();});};
  if(dirty&&s!==section)open({kind:"leave",label:sections.find(x=>x[0]===s)![1],go});else go();
 }
 useEffect(()=>{
  const pop=()=>{const u=new URL(location.href);
   if(!dirty){stableUrl.current=u.href;setSection(readSection(u.search));return;}
   if(u.pathname!==pathname)return;
   if(u.href===stableUrl.current)return;
   history.pushState(null,"",stableUrl.current);
   open({kind:"leave",label:"that settings section",go:()=>{history.replaceState(null,"",u.href);stableUrl.current=u.href;setSection(readSection(u.search));}});
  };
  const leave=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue="";}};
  const click=(e:MouseEvent)=>{if(!dirty||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
   const a=(e.target as HTMLElement)?.closest("a[href]");if(!(a instanceof HTMLAnchorElement)||a.target==="_blank"||a.hasAttribute("download"))return;
   const u=new URL(a.href);if(u.origin===location.origin&&u.pathname!==pathname){e.preventDefault();e.stopPropagation();open({kind:"leave",label:a.textContent?.trim()||"that page",go:()=>router.push(u.pathname+u.search+u.hash)});}
  };
  if(location.href!==stableUrl.current)pop();
  window.addEventListener(intentEvent,pop);window.addEventListener("popstate",pop);window.addEventListener("beforeunload",leave);document.addEventListener("click",click,true);
  return()=>{window.removeEventListener(intentEvent,pop);window.removeEventListener("popstate",pop);window.removeEventListener("beforeunload",leave);document.removeEventListener("click",click,true);};
 },[dirty,pathname,router,query]);
 useShellIntent("action",section==="projects"&&scope.write&&scope.env==="test",value=>{if(value!=="create")return false;open({kind:"project"});return true;});
 function field<K extends FormKey,P extends keyof Editable[K]>(key:K,p:P,v:Editable[K][P]){
  setDraft(d=>({...d,[key]:{...d[key],[p]:v}}));
 }
 function act(fn:()=>Snapshot,msg:string,close=true){try{const result=fn();setBase(result);setDraft(result);setErrors({});if(close)setModal(null);notify("success",msg);return true;}catch(e){notify("error",e instanceof Error?e.message:"That sample action could not be completed.");return false;}}
 function apply(e:FormEvent){e.preventDefault();if(!form||!dirty||submitting.current)return;
  const v=issues(draft);setErrors(v);if(Object.keys(v).length){notify("error","Correct the highlighted settings.");return;}
  submitting.current=true;setBusy(true);
  // Reuse the preview adapter. No data goes to the Developer API.
  Promise.resolve().then(()=>act(()=>save(scope,base.rev,form,draft[form]),"Sample settings saved.",false)).finally(()=>{setBusy(false);submitting.current=false;});
 }
 const close=()=>setModal(null);
 const block=(title:string,detail:string)=>open({kind:"blocked",title,detail});
 const copyId=async(id:string)=>{try{await navigator.clipboard.writeText(id);notify("success","Copied ID.");}catch{notify("warning","Clipboard unavailable. Select the displayed ID and copy it manually.");}};
 const p=draft.profile,g=draft.general,v=draft.prefs;
 const fld=<K extends "profile"|"general"|"prefs",P extends keyof Editable[K]>(key:K,k:P,label:string,options?:readonly(readonly[string,string])[],max?:number,type?:string)=>
  <Field name={label} value={String(draft[key][k])} choices={options} max={max} type={type} error={errors[String(k)]} disabled={key==="general"&&!scope.write}
   onChange={val=>field(key,k,(k==="size"?Number(val):val) as Editable[K][P])}/>;
 const defaults=activeProject(stored,stored.defaultId);
 const metrics=inventory?.[context.environment==="test"?0:1], noData=inventoryError?"Unable to read sample inventory":null;
 const descriptions:Partial<Record<Section,string>>={profile:"Manage your personal information and developer account identity.",preferences:"Customize your developer experience.",security:"Review authentication and security requirements.",notifications:"Choose which developer and workspace updates you receive.",sessions:"Review and manage sample device sessions.",general:"Manage your developer workspace information.",projects:"Organize integrations into separate projects.",api:"Review API contracts and integration settings.",environments:"Review Test and Live access for this project.",privacy:"Review retention, exports and privacy preferences.",audit:"Review settings changes and sample security activity.",danger:"Review sensitive account and workspace actions."};
 let body:ReactNode;
 switch(section){
 case "profile":body=<section className="st-profile" aria-label="Profile settings">
 <Panel title="Profile picture">
  <Avatar name={p.display} url={p.avatar} change={x=>field("profile","avatar",x)} label="Change photo" role={`Developer · ${context.role}`}/>
  <p className="st-profile-note">JPG, PNG or WebP. Up to 2 MB.</p>{errors.avatar&&<p className="st-error">{errors.avatar}</p>}
 </Panel>
 <Panel title="Personal information">
  <form onSubmit={apply} aria-label="Edit personal information">
   <Fields>
    {fld("profile","first","First name",undefined,60)}{fld("profile","last","Last name",undefined,60)}
    {fld("profile","display","Display name",undefined,70)}{fld("profile","title","Job title",undefined,100)}
    <div id="st-email" className="st-profile-email">
     <label className="st-field" htmlFor="sample-profile-email">Email address</label>
     <div className="st-profile-email-value"><input id="sample-profile-email" value={email} type="email" readOnly/><span className="st-profile-status positive">Sample verified</span></div>
    </div>
    {fld("profile","country","Country",strings(countries))}{fld("profile","zone","Time zone",strings(zones))}
   </Fields>
   <details className="st-profile-extra" open={errors.phone?true:undefined}>
    <summary>Additional details</summary>
    {fld("profile","phone","Phone number (optional)",undefined,22,"tel")}
    <button type="button" className="secondary" onClick={()=>block("Change email","This local preview cannot send a verification message or change a login identity.")}>Change email</button>
   </details>
   <div className="st-profile-actions">
    {stale&&dirty&&<p className="st-profile-note" role="status">Settings were updated elsewhere. Cancel to load the latest version.</p>}
    <button type="button" className="secondary" disabled={busy||!dirty} onClick={reset}>Cancel</button>
    <button className="primary" disabled={busy||stale||!dirty}>{busy?"Saving…":"Save changes"}</button>
   </div>
  </form>
 </Panel>
 <Panel title="Connected accounts">
  <ul className="st-profile-providers">
   {(["Google","GitHub"] as const).map(provider=>{
    const linked=sampleProviders.includes(provider), Icon=provider==="GitHub"?Github:ShieldCheck;
    return <li key={provider}><span className="st-profile-provider-icon"><Icon size={15} aria-hidden="true"/></span>
     <div><strong>{provider}</strong><small>Authentication provider</small></div>
     <span className={"st-profile-status"+(linked?" positive":"")}>{linked?"Connected (sample)":"Not connected"}</span></li>;
   })}
  </ul>
  <button type="button" className="text-link" onClick={()=>select("security",true,"st-providers")}>Manage sign-in providers <ArrowRight size={14}/></button>
 </Panel>
 </section>;break;
 case "preferences":body=<><Panel title="Language and region"><Fields><Field name="Display language" value="English"/>{fld("prefs","country","Country or region",strings(countries))}{fld("prefs","zone","Time zone",strings(zones))}
 {fld("prefs","date","Date format",[["medium","19 Dec 2026"],["short","19/12/2026"]])}{fld("prefs","time","Time format",[["24","24-hour"],["12","12-hour"]])}{fld("prefs","number","Number format",strings(["en-KE","en-US","en-GB"]))}
 {fld("prefs","currency","Preferred currency display",strings(["KES","USD","GBP"]))}</Fields><p className="st-help">Date, time and time zone apply to Settings activity. Number display example: {new Intl.NumberFormat(v.number,{style:"currency",currency:v.currency}).format(1234.5)}. This does not convert invoices.</p></Panel>
 <Panel title="Developer preferences"><Fields>{fld("prefs","language","Default code example language",strings(languages))}{fld("prefs","size","Default request log page size",strings(["25","50","100"]))}
 <Field name="API playground default" value="Uses the selected Test or Live mode"/><Field name="JSON viewer format" value="Formatted JSON"/></Fields></Panel>
 <Panel title="Interface preferences"><div className="st-switches">{([["compact","Compact monitoring tables"],["shortcuts","Enable global keyboard shortcuts"],["motion","Enable dashboard animations"],["tooltips","Show optional navigation tooltips"]] as const).map(([k,label])=><Toggle key={k} label={label} checked={v[k]} onChange={x=>field("prefs",k,x)}/>)}</div><p className="st-help">The dashboard remains light-only and respects device motion preferences.</p></Panel></>;break;
 case "security":body=<><Panel id="st-auth" title="Authentication methods"><Facts rows={[["Sign-in method","Email and password (sample)"],["Email address",email],["Status",<Tag>Preview identity</Tag>]]}/><ResourceLink className="secondary" resource="authentication">Authentication documentation <ArrowUpRight size={15}/></ResourceLink></Panel>
 <Panel id="st-password" title="Password management" description="Use the official Developer Portal to change or recover your password. This preview never asks for credentials.">
 <div className="st-actions"><a className="primary" href={developerAccountLinks.changePassword} {...resourceAnchorProps}>Change password <ArrowUpRight size={15}/></a>
 <a className="secondary" href={developerAccountLinks.resetPassword} {...resourceAnchorProps}>Reset password <ArrowUpRight size={15}/></a></div>
 <p className="st-help">To change it, sign in and open the Password tab in Account settings. If you can’t sign in, open password recovery in a signed-out or private window.</p></Panel>
 <Panel id="st-mfa" title="Two-factor authentication and recovery" description="Set up an authenticator in the Developer Portal. MFA status and recovery codes are never shown in this preview.">
 <a className="primary" href={developerAccountLinks.authenticator} {...resourceAnchorProps}>Set up or manage MFA <ArrowUpRight size={15}/></a>
 <p className="st-help">After signing in, open Sign-in &amp; recovery in Security Center. Confirm setup with a six-digit code and keep your recovery codes somewhere private.</p></Panel>
 <Panel id="st-providers" title="Connected sign-in providers" description="Try linking Google or GitHub with sample data. Real linking requires the Developer Portal’s OAuth rollout.">
 <PreviewSignInProviders connected={sampleProviders} onChange={(provider,connect)=>open({kind:"provider",provider,connect})}/>
 <div className="st-actions"><a className="secondary" href={developerAccountLinks.connectedSignIn} {...resourceAnchorProps}>Open Developer Portal account settings <ArrowUpRight size={15}/></a></div>
 <p className="st-help">After rollout, sign in and open Connected sign-in. Linking a real provider requires your current password and authenticator code. It does not replace MFA or connect a repository.</p></Panel>
 <Panel title="Essential security alerts" description="Security alerts remain required. Optional notifications are managed separately."><button className="secondary" onClick={()=>select("notifications")}>Open notification preferences</button></Panel></>;break;
 case "notifications":body=<>{Object.entries(topics).map(([group,rows])=><Panel key={group} title={group} description={group==="Security"?"Required security notifications cannot be disabled.":undefined}>
 <Table headers={["Notification","Email","In-app"]} label={group+" preferences"}>{rows.map(n=><tr key={n}><th scope="row">{n}{mandatory.has(n)&&<small className="st-required">Required</small>}</th>{(["email","app"] as const).map(k=><td key={k}><input type="checkbox" role="switch" aria-label={n+(k==="email"?" email":" in-app")} checked={mandatory.has(n)||!!draft.notices[n]?.[k]} disabled={mandatory.has(n)} onChange={e=>field("notices",n,{...draft.notices[n],[k]:e.target.checked})}/></td>)}</tr>)}</Table></Panel>)}</>;break;
 case "sessions":body=<><Panel title="Active sessions" description="Illustrative activity only. Revoking a sample session does not sign a device out of PesaGuard." extra={<button className="secondary" disabled={!stored.sessions.some(s=>!s.current)} onClick={()=>open({kind:"revoke",id:"others"})}>Sign out other sample sessions</button>}>
 {stored.sessions.map(s=><div key={s.id} className="st-row"><MonitorSmartphone size={20}/><div><strong>{s.browser} on {s.system}</strong><small>{s.device} · Last active {dateLabel(s.activity,stored.prefs)}</small></div>{s.current&&<Tag>Current session</Tag>}<button className="secondary" onClick={()=>open({kind:"session",session:s})}>View details<span className="sr-only"> for {s.browser} on {s.system}</span></button>
 {!s.current&&<button className="text-link st-danger-text" onClick={()=>open({kind:"revoke",id:s.id})}>Revoke<span className="sr-only"> {s.browser} on {s.system}</span></button>}</div>)}
 {stored.sessions.length===1&&<Empty>No additional sample sessions.</Empty>}</Panel>
 <Panel title="Recent sign-in activity"><Table label="Recent sample sign-ins" headers={["Method","Device","Location","Timestamp","Result"]}>{signIns.map((s,i)=><tr key={i}><td>{s.method}</td><td>{s.device}</td><td>Not collected</td><td>{dateLabel(s.time,stored.prefs)}</td><td><Tag>{s.result}</Tag></td></tr>)}</Table></Panel></>;break;
 case "general":body=<><Panel title="Workspace identity"><Avatar name={g.name} url={g.avatar} change={x=>field("general","avatar",x)} disabled={!scope.write} label="Change workspace logo"/><Fields>{fld("general","name","Workspace name",undefined,70)}<Field name="Workspace ID" value={context.workspaceId}/></Fields><button className="text-link" onClick={()=>void copyId(context.workspaceId)}><Copy size={14}/> Copy workspace ID</button></Panel>
 <Panel title="Organization information"><Fields>{fld("general","organization","Legal organization name",undefined,100)}{fld("general","organizationType","Organization type",strings(["Company","Individual","Nonprofit","Other"]))}{fld("general","industry","Industry",undefined,70)}{fld("general","website","Website (optional)",undefined,180,"url")}{fld("general","email","Business email",undefined,120,"email")}{fld("general","country","Country",strings(countries))}{fld("general","description","Description",undefined,350,"area")}</Fields></Panel>
 <Panel title="Workspace defaults"><Fields><Field name="Default project" value={defaults.name}/>{fld("general","zone","Default time zone",strings(zones))}{fld("general","currency","Default currency",strings(["KES","USD","GBP"]))}<Field name="Default environment" value="Test"/></Fields><button className="text-link" onClick={()=>select("projects")}>Manage default project <ArrowRight size={14}/></button></Panel></>;break;
 case "projects":body=<Panel title="Projects" description="Projects created here are Test-only previews. Team access is managed on the existing Team page." extra={<button className="primary" disabled={!scope.write||scope.env==="live"} onClick={()=>open({kind:"project"})}>Create project</button>}>
 {scope.env==="live"&&<p className="st-help">Switch to Test mode to edit projects.</p>}
 {stored.projects.length?<Table label="Workspace projects" headers={["Project","ID","Environment","Status","Created","Actions"]}>{stored.projects.map(x=><tr key={x.id}><th scope="row">{x.name} {defaults.id===x.id&&<Tag>Default</Tag>}</th><td><code>{x.id}</code></td><td>Test</td><td><Tag>{x.status}</Tag></td><td>{dateLabel(x.created,stored.prefs)}</td><td><button className="secondary" onClick={()=>open({kind:"project",project:x})}>View<span className="sr-only"> {x.name}</span></button></td></tr>)}</Table>:<Empty>No projects in this workspace.</Empty>}</Panel>;break;
 case "api":body=<><Panel id="st-api" title="API information" description="The dashboard preview does not send requests to PesaGuard. Use published documentation for routes, authentication and versions."><Facts rows={[["Preview transport","Local simulation"],["API version","See the API reference for product-specific versions"],["Sandbox origin","Not configured in this preview"]]}/><ResourceLink className="secondary" resource="apiReference">API reference <ArrowUpRight size={15}/></ResourceLink></Panel>
 <Panel title="Request policies" description="Timeouts, allowed origins, rate limits and idempotency rules are controlled by the service. No workspace-wide overrides are exposed here."><ResourceLink className="text-link" resource="rateLimits">Read rate-limit guidance <ArrowUpRight size={14}/></ResourceLink></Panel>
 <Panel title="API keys and webhooks">{noData?<Empty>{noData}</Empty>:metrics?<Facts rows={[["Active keys",metrics.keys],["Webhook endpoints",metrics.hooks],["Enabled endpoints",metrics.active],["Failed sample deliveries",metrics.failed]]}/>:<Empty>Loading sample inventory…</Empty>}
 <div className="st-actions"><Link className="secondary" href="/api-keys/">Manage API keys</Link><Link className="secondary" href="/webhooks/">Manage webhooks</Link></div></Panel></>;break;
 case "environments":body=<><div className="st-two">{(["test","live"] as const).map((env,i)=><Panel key={env} title={env==="test"?"Test environment":"Live environment"} description={env==="test"?"Run sample requests without modifying financial records.":"Live access requires backend authorization. No production credentials are connected."}>
 <Facts rows={[["Status",<Tag>{env==="test"?"Sample mode":"Read-only preview"}</Tag>],["API keys",inventory?.[i]?.keys??"Unavailable"],["Webhooks",inventory?.[i]?.hooks??"Unavailable"]]}/>
 <div className="st-actions">{env==="test"?<><button className="secondary" onClick={()=>{setEnvironment("test");router.push("/playground/");}}>Open Test playground</button><button className="text-link" onClick={()=>{setEnvironment("test");router.push("/api-keys/");}}>Manage Test keys</button><button className="text-link" onClick={()=>{setEnvironment("test");router.push("/webhooks/");}}>Manage Test webhooks</button></>:<button className="secondary" onClick={openGoLive}>View activation requirements</button>}</div></Panel>)}</div>
 <Panel title="Environment isolation" description="Test and Live have separate credential and webhook stores in this preview. It cannot modify Live resources or financial records."><ResourceLink className="text-link" resource="security">Environment security guidance <ArrowUpRight size={15}/></ResourceLink></Panel></>;break;
 case "privacy":body=<><Panel title="Data retention" description="Production retention and legal holds are not accessible from this preview. Billing shows the sample plan allowances.">
 <Facts rows={["Request logs","Events","Webhook deliveries","Error occurrences","Usage records","Audit activity"].map(x=>[x,"Production retention not configured here"])}/><Link className="secondary" href="/billing/?tab=plans">View sample plan allowances</Link></Panel>
 <Panel id="st-export" title="Data export" description="Export safe sample workspace, project or personal metadata. Use existing monitoring pages for their scoped reports." extra={<button className="secondary" disabled={!scope.write} onClick={()=>open({kind:"export"})}>Prepare export</button>}>
 <div className="st-actions">{[["/logs/","Request logs"],["/events/","Events"],["/usage/","Usage"],["/errors/","Errors"]].map(([href,label])=><Link key={href} className="text-link" href={href}>{label} <ArrowRight size={14}/></Link>)}</div></Panel>
 <Panel title="Privacy preferences" description="These flags are saved locally. This preview emits no marketing or analytics events."><div className="st-switches">{([["analytics","Optional product analytics"],["marketing","Marketing communications"],["cookies","Nonessential cookies"]] as const).map(([key,label])=><Toggle key={key} label={label} checked={draft.privacy[key]} onChange={x=>field("privacy",key,x)}/>)}</div></Panel>
 <Panel title="Legal resources"><div className="st-actions">{legal.map(([n,u])=><a className="text-link" key={u} href={u} {...resourceAnchorProps}>{n} <ArrowUpRight size={14}/></a>)}</div></Panel></>;break;
 case "audit":body=<AuditView data={stored} scope={scope} open={row=>open({kind:"audit",row})} onExport={(rows,format)=>{try{auditExport(scope,stored.rev,"Settings audit");download(auditRows(rows),"settings-audit",format);notify("success","Sample audit downloaded.");}catch(e){notify("error",e instanceof Error?e.message:"Unable to export audit.");}}}/>;break;
 case "danger":body=<><Panel title="Workspace actions" id="st-danger" description="Production deletion, archival and resets are deliberately unavailable here.">
 {[
 ["Reset Test environment","A reset requires a verified dependency report and can never target Live."],
 ["Archive workspace","Archival requires owner authorization, step-up verification and retention review."],
 ["Delete workspace","Deletion must review active integrations, subscriptions, outstanding invoices and retained legal records."]
 ].map(([title,detail])=><div className="st-row st-danger-row" key={title}><TriangleAlert size={18}/><div><strong>{title}</strong><small>{detail}</small></div><button className="secondary" onClick={()=>block(title,detail+" This action is not connected in the preview.")}>View requirements<span className="sr-only"> for {title}</span></button></div>)}
 <div className="st-row"><Users size={18}/><div><strong>Transfer ownership</strong><small>Review the Team permissions workflow. Verified transfer is not enabled in the preview.</small></div><button className="secondary" onClick={()=>select("team")}>Open Team</button></div></Panel>
 <AccountLifecycle key={context.workspaceId+":"+context.actorId} base={accountScope}/></>;break;
 default:body=null;
 }
 let dialog:{title:string;description:string;body:ReactNode}|undefined;
 if(modal?.kind==="leave")dialog={title:"Discard unsaved changes?",description:"Your edits have not been saved.",body:<div className="st-actions"><button className="primary" onClick={close}>Keep editing</button><button className="secondary st-danger-text" onClick={()=>{reset();close();modal.go();}}>Discard and continue<span className="sr-only"> to {modal.label}</span></button></div>};
 if(modal?.kind==="provider"){
  const {provider,connect}=modal;
  dialog={title:`${connect?"Connect":"Disconnect"} sample ${provider}?`,
   description:"This changes only the preview. It does not contact the provider, collect credentials, or change how you sign in.",
   body:<div className="st-actions"><button className="secondary" onClick={close}>Cancel</button>
    <button className="primary" onClick={()=>{setSampleProviders(list=>connect?[...new Set([...list,provider])]:list.filter(x=>x!==provider));close();
     notify("success",`Sample ${provider} ${connect?"connected":"disconnected"}.`);}}>{connect?"Connect sample account":"Disconnect sample account"}</button></div>};
 }
 if(modal?.kind==="blocked")dialog={title:modal.title,description:modal.detail,body:<button className="secondary" onClick={close}>Close</button>};
 if(modal?.kind==="project"){
  const x=modal.project;dialog={title:x?.name??"Create project",description:"Sample project identifiers stay the same when names change.",body:<ProjectForm key={x?.id??"new"} project={x} manage={scope.write&&scope.env==="test"} selected={stored.selected} defaultId={stored.defaultId}
   select={()=>{if(x)act(()=>projectWrite(scope,stored.rev,"select",{id:x.id}),"Sample project selected.");}}
   setDefault={()=>{if(x)act(()=>projectWrite(scope,stored.rev,"default",{id:x.id}),"Default project updated.");}}
   status={()=>{if(x)setModal({kind:x.status==="Active"?"archive":"restore",project:x});}}
   submit={v=>act(()=>projectWrite(scope,stored.rev,x?"edit":"create",{...v,id:x?.id}),x?"Sample project updated.":"Sample project created.")}/>} ;
 }
 if(modal?.kind==="archive"||modal?.kind==="restore"){const {project,kind}=modal;dialog={title:(kind==="archive"?"Archive ":"Restore ")+project.name,description:"This changes sample project availability. Keys and webhooks are not deleted.",body:<div className="st-actions"><button className="primary" onClick={()=>act(()=>projectWrite(scope,stored.rev,kind,{id:project.id}),"Sample project "+(kind==="archive"?"archived.":"restored."))}>{kind==="archive"?"Confirm archive":"Confirm restore"}</button><button className="secondary" onClick={close}>Cancel</button></div>};}
 if(modal?.kind==="session"){const s=modal.session;dialog={title:s.browser+" on "+s.system,description:"Sample session metadata. No actual device or location is tracked.",body:<><Facts rows={[["Device",s.device],["Last active",dateLabel(s.activity,stored.prefs)],["Created",dateLabel(s.created,stored.prefs)],["Current session",s.current?"Yes":"No"]]}/>{!s.current&&<button className="secondary" onClick={()=>setModal({kind:"revoke",id:s.id})}>Revoke sample session</button>}</>};}
 if(modal?.kind==="revoke"){const id=modal.id;dialog={title:id==="others"?"Sign out other sample sessions?":"Revoke this sample session?",description:"This does not revoke any live PesaGuard sessions. The current sample session stays active.",body:<div className="st-actions"><button className="primary" onClick={()=>act(()=>revoke(scope,stored.rev,id),"Sample session access removed.")}>Confirm revocation</button><button className="secondary" onClick={close}>Cancel</button></div>};}
 if(modal?.kind==="audit"){const a=modal.row;dialog={title:a.action,description:"Local audit record. Sensitive values are excluded.",body:<Facts rows={[["ID",a.id],["Actor",a.actor],["Resource",a.target],["Environment",a.env??"Workspace"],["Timestamp",dateLabel(a.at,stored.prefs)],["Result",a.result],["Fields affected",a.changes.join(", ")||"None"],["Correlation ID","Not generated for local changes"]]}/>};}
 if(modal?.kind==="export")dialog={title:"Export sample data",description:"Exports exclude credentials, tax identifiers and restricted customer details.",body:<ExportForm data={stored} run={(kind,format,filter)=>{try{
   const rows:Record<string,unknown>[]=kind==="projects"?stored.projects.filter(x=>!filter||x.created.slice(0,10)>=filter).map(x=>({id:x.id,name:x.name,created:x.created,status:x.status,environment:x.environment})):kind==="account"?[{display:stored.profile.display,country:stored.profile.country,timezone:stored.profile.zone}]:[{id:context.workspaceId,name:stored.general.name,country:stored.general.country,timezone:stored.general.zone}];
   if(!rows.length)throw Error("No sample records match the date filter.");
   auditExport(scope,stored.rev,kind);download(rows,kind,format);close();notify("success","Sample export prepared.");
  }catch(e){notify("error",e instanceof Error?e.message:"Unable to export sample data.");}}}/>};
 const renderNav=(start:number,end:number,label:string)=>{const rows=match.filter(row=>sections.indexOf(row)>=start&&sections.indexOf(row)<end);return rows.length>0&&<div className="st-nav-group"><p>{label}</p>{rows.map(([id,n,Icon])=><button key={id} type="button" aria-current={section===id?"page":undefined} onClick={()=>select(id,!!search)}><Icon size={17} aria-hidden="true"/><span>{n}</span>{(id==="team"||id==="billing")&&<ArrowRight size={13} aria-hidden="true"/>}</button>)}</div>;};
 return <div className="settings-page"><header className="st-page-head"><span className="st-crumb">Developer dashboard / Settings</span><h1>Settings</h1><p>Manage your account, workspace, security and developer preferences.</p></header>
 <div className="st-demo"><Info size={16}/><span><strong>Local preview.</strong> Use sample details only. Changes are saved in this browser, not to your live workspace.</span></div>
 <div className="st-layout"><aside className="panel st-sidebar"><label className="st-search"><Search size={16}/><input type="search" placeholder="Search settings..." aria-label="Search settings" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&match.length){e.preventDefault();select(match[0][0],true);}}}/></label>
 <nav aria-label="Settings sections" className="st-nav">{renderNav(0,5,"Personal")}{renderNav(5,10,"Workspace")}{renderNav(10,14,"Management")}</nav>
 <label className="st-mobile">Settings section <ChevronDown size={15}/><select value={section} onChange={e=>select(e.target.value as Section,true)} aria-label="Settings section">
 {sections.map(([id,n])=><option value={id} key={id}>{n}</option>)}</select></label>
 {!!search&&<div className="st-mobile-results">{match.map(([id,n])=><button type="button" key={id} onClick={()=>select(id,true)}>{n}</button>)}</div>}
 {!match.length&&<Empty>No matching settings.</Empty>}</aside>
 <div className="st-stack"><header className="st-section-head" tabIndex={-1} ref={heading}><h2>{section==="environments"?"Environments":sections.find(x=>x[0]===section)?.[1]}</h2><p>{descriptions[section]}</p></header>
 {body}
 {dirty&&section!=="profile"&&<form onSubmit={apply} className="st-save" aria-label="Unsaved settings"><div role="status"><strong>You have unsaved changes.</strong>{stale&&<small>Settings were updated elsewhere. Discard to load the latest version.</small>}</div><button type="button" className="secondary" onClick={reset} disabled={busy}>Discard changes</button><button className="primary" disabled={busy||stale||form==="general"&&!scope.write}>{busy?"Saving…":"Save changes"}</button></form>}
 </div></div>{dialog&&<DialogBox title={dialog.title} description={dialog.description} close={close} restore={restore}>{dialog.body}</DialogBox>}</div>;
}
function ProjectForm({project,manage,selected,defaultId,select,setDefault,status,submit}:{project?:Project;manage:boolean;selected:string;defaultId:string;select:()=>void;setDefault:()=>void;status:()=>void;submit:(values:{name:string;description:string})=>void}){
 const [name,setName]=useState(project?.name??""),[description,setDescription]=useState(project?.description??"");
 const active=project?.status!=="Archived";
 const labels=project?[["Project ID",project.id],["Environment","Test"],["State",project.status]] as [string,ReactNode][]:null;
 return <><form className="st-stack" onSubmit={e=>{e.preventDefault();submit({name,description});}}>
 {labels&&<Facts rows={labels}/>}
 <Field name="Project name" value={name} onChange={setName} max={70} disabled={!manage||!active}/><Field name="Description" value={description} onChange={setDescription} type="area" max={300} disabled={!manage||!active}/>
 {manage&&active&&<div><button className="primary" disabled={!name.trim()||(name===project?.name&&description===project?.description)}>{project?"Save project changes":"Create sample project"}</button></div>}</form>
 {project&&<div className="st-actions">
 {active&&<button className="secondary" onClick={select} disabled={selected===project.id}>Select project</button>}
 {manage&&active&&<button className="secondary" onClick={setDefault} disabled={defaultId===project.id}>Set as default</button>}
 {manage&&<button className="secondary" onClick={status} disabled={active&&(selected===project.id||defaultId===project.id||defaultProject===project.id)}>{active?"Archive project":"Restore project"}</button>}
 <Link className="text-link" href="/team/">Team & permissions <ArrowRight size={14}/></Link>
 </div>}</>;
}
function ExportForm({run}:{data:Snapshot;run:(kind:string,format:"csv"|"json",filter:string)=>void}){
 const [kind,setKind]=useState("workspace"),[format,setFormat]=useState<"csv"|"json">("json"),[filter,setFilter]=useState("");
 return <form className="st-stack" onSubmit={e=>{e.preventDefault();run(kind,format,filter);}}>
 <Field name="Export type" value={kind} onChange={setKind} choices={[["workspace","Workspace metadata"],["projects","Project metadata"],["account","Personal profile metadata"]]}/>
 <Field name="Format" value={format} onChange={x=>setFormat(x as typeof format)} choices={[["json","JSON"],["csv","CSV"]]}/>
 {kind==="projects"&&<Field name="Created on or after" type="date" value={filter} onChange={setFilter}/>}
 <Field name="Scope" value={kind==="projects"?"Workspace · Test projects":"Workspace settings"}/><button className="primary">Download sample export</button></form>;
}
function AuditView({data,scope,open,onExport}:{data:Snapshot;scope:Scope;open:(a:Audit)=>void;onExport:(a:Audit[],fmt:"csv"|"json")=>void}){
 const [text,setText]=useState(""),[actor,setActor]=useState(""),[category,setCategory]=useState(""),[env,setEnv]=useState(""),[result,setResult]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[sort,setSort]=useState("new"),[page,setPage]=useState(1);
 const change=(setter:(v:string)=>void)=>(value:string)=>{setter(value);setPage(1);};
 const source=data.audit.filter(a=>(!text||(a.action+" "+a.actor+" "+a.target).toLowerCase().includes(text.toLowerCase()))&&(!actor||a.actor===actor)&&(!category||a.category===category)&&(!env||(a.env??"workspace")===env)&&(!result||a.result===result)&&(!from||a.at.slice(0,10)>=from)&&(!to||a.at.slice(0,10)<=to)).sort((a,b)=>sort==="old"?a.at.localeCompare(b.at):b.at.localeCompare(a.at));
 const size=10,pages=Math.max(1,Math.ceil(source.length/size)),current=Math.min(page,pages);
 return <Panel title="Settings audit" description="Records of preview settings actions. Not a production security audit.">
 <div className="st-audit-filters"><Field name="Search audit" type="search" value={text} onChange={change(setText)}/>
 <Field name="Actor" value={actor} onChange={change(setActor)} choices={[["","All actors"],...strings([...new Set(data.audit.map(a=>a.actor))])]}/>
 <Field name="Category" value={category} onChange={change(setCategory)} choices={[["","All categories"],...strings([...new Set<Category>(data.audit.map(a=>a.category))])]}/>
 <Field name="Environment" value={env} onChange={change(setEnv)} choices={[["","All scopes"],["workspace","Workspace"],["test","Test"],["live","Live"]]}/>
 <Field name="Result" value={result} onChange={change(setResult)} choices={[["","All results"],...strings(["Completed","Illustrative"])]}/>
 <Field name="From date" value={from} type="date" onChange={change(setFrom)}/><Field name="To date" value={to} type="date" onChange={change(setTo)}/>
 <Field name="Sort" value={sort} onChange={change(setSort)} choices={[["new","Newest first"],["old","Oldest first"]]}/></div>
 {from&&to&&from>to&&<p className="st-error" role="alert">Choose an end date on or after the start date.</p>}
 {source.length?<Table label="Audit activity" headers={["Action","Actor","Resource","Environment","Result","Timestamp","Details"]}>
 {source.slice((current-1)*size,current*size).map(s=><tr key={s.id}><th scope="row">{s.action}</th><td>{s.actor}</td><td className="st-break">{s.target}</td><td>{s.env??"Workspace"}</td><td><Tag>{s.result}</Tag></td><td>{dateLabel(s.at,data.prefs)}</td><td><button className="secondary" onClick={()=>open(s)}>Details<span className="sr-only"> for {s.action}</span></button></td></tr>)}</Table>:<Empty>No matching audit records.</Empty>}
 <div className="st-actions st-pagination"><span>{source.length} records · Page {current} of {pages}</span><button className="secondary" disabled={current<=1} onClick={()=>setPage(current-1)}>Previous</button><button className="secondary" disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button>
 {scope.write&&<><button className="secondary" disabled={!source.length} onClick={()=>onExport(source,"csv")}>Export CSV</button><button className="secondary" disabled={!source.length} onClick={()=>onExport(source,"json")}>Export JSON</button></>}</div></Panel>;
}
