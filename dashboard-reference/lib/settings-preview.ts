import type { Environment } from "./navigation";
export const workspaceId="ws_preview_acme", defaultProject="prj_default", actorId="mem_owner";
export const storageKey="pesaguard.reference.settings.v1:"+workspaceId+":"+actorId;
export const countries=["Kenya","Uganda","Tanzania","Rwanda","United Kingdom","United States","Other"];
export const zones=["Africa/Nairobi","Africa/Kampala","Africa/Dar_es_Salaam","Africa/Kigali","Europe/London","America/New_York","UTC"];
export const languages=["cURL","Node.js","Python"] as const;
export const topics={
 "API and integration":["API key created","API key rotated","API key revoked","API usage approaching limits","API quota exceeded","Rate limit violations"],
 "Webhooks and events":["Webhook delivery failures","Webhook endpoint disabled","Event delivery recovered","Repeated delivery failures"],
 "Errors and monitoring":["Critical integration errors","Error rate threshold exceeded","Server error spikes","Integration recovery"],
 Billing:["Upcoming subscription renewal","Invoice issued","Payment reminders","Subscription changes"],
 "Team and workspace":["Team invitation accepted","Member role changed","Workspace configuration changed","Project access updated"],
 "Product updates":["API releases","SDK updates","Platform announcements","Changelog notifications","Developer newsletters"],
 Security:["New device login","Password changed","MFA configuration changed","Suspicious login activity","Account recovery activity"]
} as const;
export const mandatory=new Set<string>([...topics.Security,"Invoice issued","Subscription changes"]);
export type Profile={first:string;last:string;display:string;phone:string;title:string;country:string;zone:string;avatar:string};
export type Prefs={country:string;zone:string;date:"medium"|"short";time:"24"|"12";number:"en-KE"|"en-US"|"en-GB";currency:"KES"|"USD"|"GBP";language:typeof languages[number];size:25|50|100;compact:boolean;shortcuts:boolean;motion:boolean;tooltips:boolean};
export type General={name:string;organization:string;organizationType:string;industry:string;website:string;email:string;country:string;zone:string;currency:string;description:string;avatar:string};
export type Project={id:string;name:string;description:string;created:string;status:"Active"|"Archived";environment:"test"};
export type Session={id:string;device:string;system:string;browser:string;created:string;activity:string;current:boolean};
export type Category="Profile"|"Preferences"|"Security"|"Workspace"|"Projects"|"Notifications"|"Data export"|"Sessions"|"Environment";
export type Audit={id:string;action:string;actor:string;target:string;at:string;env:Environment|null;category:Category;result:"Completed"|"Illustrative";changes:string[]};
export type Privacy={analytics:boolean;marketing:boolean;cookies:boolean};
export type Channel={email:boolean;app:boolean};
export type Snapshot={rev:number;profile:Profile;prefs:Prefs;general:General;privacy:Privacy;notices:Record<string,Channel>;projects:Project[];selected:string;defaultId:string;sessions:Session[];audit:Audit[]};
export type Editable=Pick<Snapshot,"profile"|"prefs"|"general"|"privacy"|"notices">;
export const signIns=[
 {method:"Email and password",device:"Chrome on Ubuntu",time:"2026-12-18T21:30:00Z",result:"Successful"},
 {method:"Email verification",device:"Firefox on Windows",time:"2026-12-18T19:30:00Z",result:"Successful"},
 {method:"Email and password",device:"Chrome on Android",time:"2026-12-17T21:30:00Z",result:"Failed"}
];
export const seed:Snapshot={
 rev:1,profile:{first:"",last:"",display:"Developer",phone:"",title:"",country:"Kenya",zone:"Africa/Nairobi",avatar:""},
 prefs:{country:"Kenya",zone:"Africa/Nairobi",date:"medium",time:"24",number:"en-KE",currency:"KES",language:"cURL",size:25,compact:false,shortcuts:true,motion:true,tooltips:true},
 general:{name:"Acme Inc",organization:"Acme Demo Ltd",organizationType:"Company",industry:"Technology",website:"",email:"team@acme.invalid",country:"Kenya",zone:"Africa/Nairobi",currency:"KES",description:"",avatar:""},
 privacy:{analytics:false,marketing:false,cookies:false},notices:Object.fromEntries(Object.values(topics).flat().map(n=>[n,{email:mandatory.has(n),app:mandatory.has(n)}])),
 projects:[{id:defaultProject,name:"Default project",description:"Seeded integration with sample requests and events.",created:"2026-12-02T09:00:00Z",status:"Active",environment:"test"}],
 selected:defaultProject,defaultId:defaultProject,
 sessions:[{id:"demo_current",device:"This sample desktop",system:"Ubuntu",browser:"Chrome",current:true,created:"2026-12-18T21:30:00Z",activity:"2026-12-18T21:45:00Z"},
 {id:"demo_windows",device:"Sample desktop",system:"Windows",browser:"Firefox",current:false,created:"2026-12-16T17:00:00Z",activity:"2026-12-18T19:30:00Z"},
 {id:"demo_android",device:"Sample phone",system:"Android",browser:"Chrome",current:false,created:"2026-12-15T10:00:00Z",activity:"2026-12-17T18:00:00Z"}],
 audit:[{id:"demo_audit_seed",action:"Preview workspace initialized",actor:"Preview",target:workspaceId,at:"2026-12-02T09:00:00Z",env:null,category:"Workspace",result:"Illustrative",changes:[]}]
};
const copy=<T,>(v:T):T=>structuredClone(v);
export const email="developer@acme.invalid";
const browser=()=>typeof window!=="undefined";
const validAvatar=(v:string)=>!v||/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<=100000;
function normalize(raw:unknown):Snapshot {
 if(!raw||typeof raw!=="object")return copy(seed);
 // Only accept the preview schema; ignore malformed or outdated browser storage.
 const p=raw as Snapshot;
 try{
  if(!Number.isSafeInteger(p.rev)||p.rev<1||!Array.isArray(p.projects)||p.projects.length>16||
  !p.projects.some(x=>x.id===defaultProject)||!Array.isArray(p.sessions)||!Array.isArray(p.audit)||p.audit.length>160)return copy(seed);
  for(const k of Object.keys(issues(p))){if(k)return copy(seed);}
  if(p.projects.some(x=>!/^prj_[a-z0-9_]{1,48}$/.test(x.id)||!x.name||x.name.length>70||x.environment!=="test"||!["Active","Archived"].includes(x.status)))return copy(seed);
  return {...p,selected:activeProject(p,p.selected).id,defaultId:activeProject(p,p.defaultId).id};
 }catch{return copy(seed);}
}
export function activeProject(s:Snapshot,id=s.selected){return s.projects.find(p=>p.id===id&&p.status==="Active")??s.projects.find(p=>p.id===defaultProject)!;}
let cache:Snapshot=seed,loaded=false;
const listeners=new Set<()=>void>();
export function initialize(){
 if(!browser()||loaded)return;
 loaded=true;try{cache=normalize(JSON.parse(window.localStorage.getItem(storageKey)??"null"));}catch{cache=copy(seed);}
 listeners.forEach(fn=>fn());
 window.addEventListener("storage",e=>{if(e.key!==storageKey&&e.key!==null)return;try{cache=normalize(JSON.parse(e.newValue??"null"));}catch{cache=copy(seed);}listeners.forEach(fn=>fn());});
}
export function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
export const snapshot=()=>cache;
export const serverSnapshot=()=>seed;
export type Scope={workspace:string;actor:string;write:boolean;env:Environment};
function update(scope:Scope,expected:number,owner:boolean,action:string,category:Category,target:string,patch:(n:Snapshot)=>string[]){
 initialize();
 if(scope.workspace!==workspaceId||scope.actor!==actorId||(owner&&!scope.write))throw Error("This preview role cannot make that change.");
 if(browser()){
  const latest=normalize(JSON.parse(window.localStorage.getItem(storageKey)??"null"));
  if(latest.rev!==cache.rev){cache=latest;listeners.forEach(fn=>fn());}
 }
 if(cache.rev!==expected)throw Error("Settings changed in another tab. Discard or review and try again.");
 const n=copy(cache);const summary=patch(n);
 n.rev++;n.audit=[{id:"audit_"+globalThis.crypto.randomUUID(),action,actor:cache.profile.display,target,at:new Date().toISOString(),
 env:category==="Environment"?scope.env:null,category,result:"Completed" as const,changes:summary},...n.audit].slice(0,160);
 if(browser())window.localStorage.setItem(storageKey,JSON.stringify(n));
 cache=n;listeners.forEach(fn=>fn());return n;
}
const pattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function issues(n:Editable){
 const out:Record<string,string>={}, p=n.profile,g=n.general,v=n.prefs;
 if(!p.display.trim()||p.display.length>70)out.display="Enter a display name of 1 to 70 characters.";
 if(p.first.length>60||p.last.length>60||p.title.length>100)out.title="Names or job title exceed the allowed length.";
 if(p.phone&&!/^\+?[\d() -]{7,22}$/.test(p.phone))out.phone="Enter a valid phone format or leave this blank.";
 if(!countries.includes(p.country)||!zones.includes(p.zone))out.zone="Choose a supported country and time zone.";
 if(!validAvatar(p.avatar)||!validAvatar(g.avatar))out.avatar="Select a supported preview image.";
 if(!g.name.trim()||g.name.length>70)out.name="Enter a workspace name of 1 to 70 characters.";
 if(!g.organization.trim()||g.organization.length>100||g.industry.length>70||g.description.length>350)out.organization="Check organization name, industry and description lengths.";
 if(!pattern.test(g.email)||g.email.length>120)out.email="Enter a valid sample business email.";
 if(g.website){
  try{const u=new URL(g.website);if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||g.website.length>180)throw Error();}catch{out.website="Enter an HTTPS website without credentials, query or fragment.";}
 }
 if(!countries.includes(g.country)||!zones.includes(g.zone)||!["KES","USD","GBP"].includes(g.currency)||!["Company","Individual","Nonprofit","Other"].includes(g.organizationType))out.country="Choose supported organization options.";
 if(!countries.includes(v.country)||!zones.includes(v.zone)||!languages.includes(v.language)||![25,50,100].includes(v.size)||
 !["medium","short"].includes(v.date)||!["24","12"].includes(v.time)||!["en-KE","en-US","en-GB"].includes(v.number)||!["KES","USD","GBP"].includes(v.currency)||
 [v.compact,v.shortcuts,v.motion,v.tooltips].some(x=>typeof x!=="boolean"))out.language="Choose supported preference values.";
 if(Object.values(n.privacy).some(x=>typeof x!=="boolean"))out.privacy="Invalid privacy choice.";
 return out;
}
export function save<K extends keyof Editable>(scope:Scope,rev:number,key:K,value:Editable[K]){
 const labels={profile:"Profile",prefs:"Preferences",general:"Workspace",privacy:"Workspace",notices:"Notifications"} as const;
 return update(scope,rev,key==="general",labels[key]+" settings saved",labels[key],key==="general"?workspaceId:actorId,n=>{
  const old=n[key];const editable:Editable=n;editable[key]=copy(value);
  if(key==="notices"){
   const next=n.notices;
   n.notices=Object.fromEntries(Object.values(topics).flat().map(name=>[name,mandatory.has(name)?{email:true,app:true}:{email:next[name]?.email===true,app:next[name]?.app===true}]));
  }
  const errors=issues(n);if(Object.keys(errors).length)throw Error(Object.values(errors)[0]);
  // Audit field names only. Never persist previous personal details, URLs or images in audit.
  return Object.keys(n[key]).filter(k=>JSON.stringify((n[key] as Record<string,unknown>)[k])!==JSON.stringify((old as Record<string,unknown>)[k]));
 });
}
export function projectWrite(scope:Scope,rev:number,mode:"create"|"edit"|"archive"|"restore"|"default"|"select",value:{id?:string;name?:string;description?:string}){
 return update(scope,rev,mode!=="select","Project "+({create:"created",edit:"updated",archive:"archived",restore:"restored",default:"set as default",select:"selected"}[mode]),"Projects",value.id??workspaceId,n=>{
  if(mode!=="select"&&scope.env!=="test")throw Error("Switch to Test mode to edit preview projects.");
  const name=value.name?.trim()??"",desc=value.description?.trim()??"",p=n.projects.find(x=>x.id===value.id);
  if(mode==="create"||mode==="edit"){
   if(!name||name.length>70||desc.length>300||n.projects.some(x=>x.id!==p?.id&&x.name.toLowerCase()===name.toLowerCase()))throw Error("Enter a unique name up to 70 characters and a description up to 300.");
  }
  if(mode==="create"){if(n.projects.length>=16)throw Error("The preview supports up to 16 projects.");n.projects.push({id:"prj_"+globalThis.crypto.randomUUID().replaceAll("-",""),name,description:desc,created:new Date().toISOString(),environment:"test",status:"Active"});}
  else{
   if(!p)throw Error("Project not found.");
   if(mode==="restore"){if(p.status!=="Archived")throw Error("Project is not archived.");p.status="Active";}
   else if(p.status!=="Active")throw Error("Restore this project first.");
   else if(mode==="select"){n.selected=p.id;}
   else if(mode==="default"){n.defaultId=p.id;}
   else if(mode==="edit"){p.name=name;p.description=desc;}
   else if(mode==="archive"){if(p.id===defaultProject||n.selected===p.id||n.defaultId===p.id)throw Error("Choose another active and default project before archiving.");p.status="Archived";}
  }
  return ["Project "+mode];
 });
}
export function revoke(scope:Scope,rev:number,id:string|"others"){
 return update(scope,rev,false,"Sample sessions revoked","Sessions",actorId,n=>{
  const remaining=n.sessions.filter(s=>s.current||(id!=="others"&&s.id!==id));
  if(remaining.length===n.sessions.length)throw Error("No matching noncurrent sample session.");
  n.sessions=remaining;return ["Removed "+(id==="others"?"other sample sessions":"one sample session")];
 });
}
export function auditExport(scope:Scope,rev:number,kind:string){
 return update(scope,rev,true,"Sample export prepared","Data export",workspaceId,()=>[kind]);
}
export function dateLabel(value:string,prefs:Prefs){
 return new Intl.DateTimeFormat("en-KE",{dateStyle:prefs.date,timeStyle:"short",hour12:prefs.time==="12",timeZone:prefs.zone}).format(new Date(value));
}
export function auditRows(rows:Audit[]){return rows.map(a=>({id:a.id,action:a.action,actor:a.actor,resource:a.target,timestamp:a.at,environment:a.env??"workspace",category:a.category,result:a.result,fields:a.changes.join("; ")}));}
