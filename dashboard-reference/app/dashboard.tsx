"use client";

import { SettingsView } from "./settings-view";
import { usePreviewSettings } from "./use-preview-settings";
import { activeProject,defaultProject,projectWrite,type Prefs } from "../lib/settings-preview";
import { BillingView } from "./billing-view";
import { TeamView } from "./team-view";
import { ResourceLink } from "./resource-link";

import { ErrorsView } from "./errors-view";
import { UsageView } from "./usage-view";
import { EventsMonitor } from "./events-monitor";
import { RequestLogs } from "./request-logs";
import { DeveloperOverview } from "./overview";
import { NotificationBell, NotificationSlot, useNotification } from "./notifications";
import { SdkPage } from "./sdk-page";
import { Playground } from "./playground";
import { Webhooks } from "./webhooks";
import { ApiKeys } from "./api-keys";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import * as Tooltip from "@radix-ui/react-tooltip";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowUpRight, BarChart3, BookOpen, Box, Check, ChevronDown, ChevronsUpDown, CircleAlert, CircleHelp,
  Code, CreditCard, House, KeyRound, List, Menu, Radio, Rocket, Search, Settings, Sparkles, Terminal,
  Users, Webhook, X } from "lucide-react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { activeEntry, GROUPS, lockReason, NAV, type Context, type Environment, type IconName } from "../lib/navigation";
import { mockApi, type Dashboard, type RequestRow } from "../lib/mock-api";
const ICONS:Record<IconName,typeof House>={home:House,rocket:Rocket,key:KeyRound,webhook:Webhook,terminal:Terminal,box:Box,
  list:List,pulse:Activity,chart:BarChart3,error:CircleAlert,book:BookOpen,code:Code,spark:Sparkles,radio:Radio,users:Users,card:CreditCard,settings:Settings};
const FOOTER_TABS = ["cURL", "Node.js", "Python"] as const;
const API_EXAMPLE="https://api.example.com";
const STORAGE="developer-reference-environment";
const statusTone=(status:number)=>status<400?"good":status===429?"warn":"bad";
type Props={env:Environment;data:Dashboard};
function Pill({children,tone="plain"}:{children:ReactNode;tone?:"plain"|"good"|"warn"|"bad"}) { return <span className={`pill ${tone}`}>{children}</span>; }
function Card({title,extra,children,className=""}:{title?:string;extra?:ReactNode;children:ReactNode;className?:string}) {
  return <section className={`panel ${className}`}>{title&&<div className="card-head"><h2>{title}</h2>{extra}</div>}{children}</section>;
}
function State({kind,message,retry}:{kind:"loading"|"empty"|"error";message?:string;retry?:()=>void}) {
  if(kind==="loading")return <div className="loading" aria-label="Loading dashboard data" role="status"><i/><i/><i/></div>;
  return <p role={kind==="error"?"alert":"status"} className="state">{message}{retry&&<> <button type="button" className="text-link" onClick={retry}>Retry</button></>}</p>;
}
function Modal({open,onChange,title,description,children,drawer=false}:{open:boolean;onChange:(v:boolean)=>void;title:string;description:string;children:ReactNode;drawer?:boolean}) {
  return <Dialog.Root open={open} onOpenChange={onChange}><Dialog.Portal><Dialog.Overlay className="overlay"/>
    <Dialog.Content className={`dialog ${drawer?"dialog-detail":""}`}>
      <div className="card-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close dialog"><X size={18}/></Dialog.Close></div>
      <Dialog.Description className="muted">{description}</Dialog.Description>{children}<NotificationSlot/>
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
function NavLink({entry,context,progress,onNavigate}:{entry:(typeof NAV)[number];context:Context;progress?:Dashboard;onNavigate:()=>void}) {
 const selected=activeEntry(usePathname())?.id===entry.id; const Icon=ICONS[entry.icon];
 if(entry.resource)return <ResourceLink className="nav-item" resource={entry.resource} onClick={onNavigate}>
  <Icon aria-hidden="true" size={18} strokeWidth={1.8}/><span>{entry.label}</span><ArrowUpRight size={13} className="resource-arrow" aria-hidden="true"/>
 </ResourceLink>;
 const reason=lockReason(entry,context);
 const badge=entry.badge==="setup"&&progress&&context.environment==="test"?<Pill tone="warn">{progress.setup} of 4</Pill>:entry.badge==="errors"&&!!progress?.openErrors?<Pill tone="bad">{progress.openErrors}</Pill>:null;
 const label=<><Icon aria-hidden="true" size={18} strokeWidth={1.8}/><span>{entry.label}</span>{reason?<Pill>Locked</Pill>:badge}</>;
 return reason?<Tooltip.Root><Tooltip.Trigger asChild><button type="button" aria-disabled="true" className="nav-item locked">{label}</button></Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="tooltip">{reason}<Tooltip.Arrow/></Tooltip.Content></Tooltip.Portal></Tooltip.Root>:
 <Link className={`nav-item ${selected?"selected":""}`} href={entry.href} aria-current={selected?"page":undefined} onClick={onNavigate}>{label}</Link>;
}
function Sidebar({context,progress,setEnv,close,chooseWorkspace,playground=false,avatar="",logo="",tooltips=true}:{avatar?:string;logo?:string;tooltips?:boolean;playground?:boolean;context:Context;progress?:Dashboard;setEnv:(e:Environment)=>void;close:()=>void;chooseWorkspace:()=>void}) {
 return <div className="sidebar-layout">
   {playground&&<Link className="pg-sidebar-brand" href="/" onClick={close}><img src="/favicon.ico" alt="" width={35} height={35}/><span><strong>PesaGuard Dev</strong><small>Developer Platform</small></span></Link>}
   <button type="button" className="workspace" onClick={chooseWorkspace} aria-label={`Select workspace. Current workspace: ${context.workspace}, ${context.project}`} title={tooltips?"Choose a sample project":undefined}>
     <span className="workspace-logo">{logo?<img src={logo} alt="" style={{width:"100%",height:"100%",objectFit:"cover",borderRadius:8}}/>:context.workspace[0]}</span>
     <span className="workspace-text"><strong>{context.workspace}</strong><small>{context.project}</small></span>
     <ChevronsUpDown size={15} className="muted" />
   </button>
   <div className="environment" role="group" aria-label="Environment">
     <button type="button" aria-pressed={context.environment==="test"} onClick={()=>setEnv("test")}>Test mode</button>
     <button type="button" aria-pressed={context.environment==="live"} onClick={()=>setEnv("live")}>Live</button>
   </div>
   <nav className="nav-scroll" aria-label="Dashboard navigation">{GROUPS.map((group)=><div key={group||"start"}>{group&&<p className="section-label">{group}</p>}{NAV.filter(e=>e.section===group).map(entry=><NavLink key={entry.id} {...{entry,context,progress}} onNavigate={close}/>)}</div>)}</nav>
   <div className="user"><span className="avatar">{avatar?<img src={avatar} alt="" style={{width:"100%",height:"100%",borderRadius:"50%",objectFit:"cover"}}/>:context.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join("").toUpperCase()}</span><span><strong>{context.name}</strong><small>{context.role}</small></span></div>
 </div>;
}
function Shell({page}:{page:string}) {
 const [env,setEnvState]=useState<Environment>("test"); const [nav,setNav]=useState(false);const [palette,setPalette]=useState(false);
 const [profile,setProfile]=useState(false);
 const [workspaceMenu,setWorkspaceMenu]=useState(false);const [query,setQuery]=useState("");const [ready,setReady]=useState(false);const [goLive,setGoLive]=useState(false);
 const notify=useNotification();
 const router=useRouter();const search=useRef<HTMLInputElement>(null);
 const settings=usePreviewSettings(), project=activeProject(settings);
 useEffect(()=>{const stored=window.localStorage.getItem(STORAGE);if(stored==="live")setEnvState("live");setReady(true);},[]);
 const baseContext=useQuery({queryKey:["context",env],queryFn:()=>mockApi.context(env),enabled:ready});
 const context={...baseContext,data:baseContext.data?{...baseContext.data,workspace:settings.general.name,projectId:project.id,project:project.name,name:settings.profile.display}:undefined};
 const dashboard=useQuery({queryKey:["dashboard",env,project.id],queryFn:()=>mockApi.dashboard(env,project.id),enabled:!!context.data});
 const searchKeys=useQuery({queryKey:["keys",env,project.id],queryFn:()=>mockApi.keys(env,project.id),enabled:palette&&!!context.data?.permissions.includes("manage")});
 useEffect(()=>{if(!settings.prefs.shortcuts)return;const onKey=(event:KeyboardEvent)=>{
   if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"){event.preventDefault();setPalette(true);}
   else if(event.key==="/"&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!((event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable=true]"))){event.preventDefault();if(search.current?.offsetParent)search.current.focus();else setPalette(true);}
 };window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);},[settings.prefs.shortcuts]);
 const setEnv=(value:Environment)=>{setEnvState(value);window.localStorage.setItem(STORAGE,value);if(value!==env)notify("info",value==="live"?"Live mode is read-only in this preview.":"Test mode is active.");};
 const entry=NAV.find(x=>x.id===page)!;
 const results=NAV.filter(x=>!query.trim()||(`${x.label} ${x.section}`).toLowerCase().includes(query.trim().toLowerCase()));
 const term=query.trim().toLowerCase();
 const keyResults=term&&context.data?.permissions.includes("manage") ? (searchKeys.data??[]).filter(x=>x.name.toLowerCase().includes(term)) : [];
 const logResults=term&&context.data?.permissions.includes("read") ? (dashboard.data?.samples??[]).filter(x=>`${x.method} ${x.endpoint} ${x.id} ${x.status}`.toLowerCase().includes(term)).slice(0,5) : [];
 const chooseWorkspace=()=>{setNav(false);setWorkspaceMenu(true);};
 const pick=(href:string)=>{setPalette(false);setQuery("");router.push(href);};
 return <Tooltip.Provider delayDuration={250}>
 <a href="#main" className="skip">Skip to content</a>
 <div className={`shell ${page==="playground"?"pg-shell":""} ${settings.prefs.compact?"preview-compact":""} ${settings.prefs.motion?"":"preview-motion-off"}`}>
   <aside className="sidebar">{context.data?<Sidebar playground={page==="playground"} {...{context:context.data,avatar:settings.profile.avatar,logo:settings.general.avatar,tooltips:settings.prefs.tooltips,progress:dashboard.data,setEnv,close:()=>setNav(false),chooseWorkspace}}/>:<State kind={context.isError?"error":"loading"} message="The workspace could not load." retry={context.isError?()=>void context.refetch():undefined}/>}</aside>
   <Dialog.Root open={nav} onOpenChange={setNav}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="mobile-drawer">
      <Dialog.Title className="sr-only">Workspace navigation</Dialog.Title><Dialog.Description className="sr-only">Switch environment or navigate to a page.</Dialog.Description>
      <Dialog.Close className="mobile-close icon-button" aria-label="Close navigation"><X size={19}/></Dialog.Close>
      {context.data&&<Sidebar playground={page==="playground"} {...{context:context.data,avatar:settings.profile.avatar,logo:settings.general.avatar,tooltips:settings.prefs.tooltips,progress:dashboard.data,setEnv,close:()=>setNav(false),chooseWorkspace}}/>}
   </Dialog.Content></Dialog.Portal></Dialog.Root>
   <div className="main-column">
    <header className="topbar">
     <button type="button" className="menu icon-button" aria-label="Open navigation" onClick={()=>setNav(true)}><Menu size={22}/></button>
     <label className="search-bar"><Search size={16} aria-hidden="true"/><input ref={search} placeholder={page==="playground"?"Search docs, APIs, guides…":"Search docs, logs, keys…"} aria-label="Search docs, logs, keys" onChange={e=>{setQuery(e.target.value);setPalette(true);e.currentTarget.value="";}} onKeyDown={e=>{if(e.key==="Enter")setPalette(true);}}/>{settings.prefs.shortcuts&&<kbd>{page==="playground"?"Ctrl K":"/"}</kbd>}</label>
     <button type="button" className="search-mobile icon-button" aria-label="Search" onClick={()=>setPalette(true)}><Search size={20}/></button>
     <div className="top-actions"><Pill tone="warn">Sample data</Pill>{page==="playground" ?
      <><ResourceLink className="icon-button pg-icon pg-top-help" resource="support" aria-label="Help" title="Help"><CircleHelp size={19}/></ResourceLink>
        <NotificationBell/><button type="button" className="pg-profile" aria-label="Profile" onClick={()=>setProfile(true)}><span className="avatar">VK</span><ChevronDown size={14}/></button></>:
      <><NotificationBell/><ResourceLink className="docs-link" resource="documentation">Docs <ArrowUpRight size={13} aria-hidden="true"/></ResourceLink><button type="button" className="primary" onClick={()=>setGoLive(true)}>Go live</button></>}
     </div>
    </header>
    <main id="main" className="content">
     {!context.data ? <State kind={context.isError?"error":"loading"} message="Couldn’t load this sample workspace." retry={context.isError?()=>void context.refetch():undefined}/> :
      lockReason(entry,context.data)?<Card title={entry.label}><State kind="empty" message={lockReason(entry,context.data)}/></Card> :
      !dashboard.data?<State kind={dashboard.isError?"error":"loading"} message="Couldn’t load sample dashboard data." retry={dashboard.isError?()=>void dashboard.refetch():undefined}/>:
      <Page key={["team","settings","billing"].includes(page)?page:`${page}:${env}:${project.id}`} prefs={settings.prefs} setEnvironment={setEnv} openGoLive={()=>setGoLive(true)} context={context.data} page={page} env={env} data={dashboard.data} workspace={context.data.workspace} project={context.data.project} manage={context.data.permissions.includes("manage")}/>}
    </main>
   </div>
 </div>
 <Modal open={palette} onChange={v=>{setPalette(v);if(!v)setQuery("");}} title="Search workspace" description="Jump to an available dashboard page.">
    <input className="search-modal-input" aria-label="Search pages" placeholder="Search docs, logs, keys…" value={query} onChange={e=>setQuery(e.target.value)} autoFocus/>
    <div className="search-results">{results.length===0&&!keyResults.length&&!logResults.length&&<State kind="empty" message="No matching pages or records."/>}{results.map(e=>e.resource?<ResourceLink className="search-resource" key={e.id} resource={e.resource} onClick={()=>{setPalette(false);setQuery("");}}>{e.label}<small>{e.section} <ArrowUpRight size={13} aria-hidden="true"/></small></ResourceLink>:<button type="button" key={e.id} disabled={!context.data||!!lockReason(e,context.data)} onClick={()=>pick(e.href)}>{e.label}<small>{e.section}</small></button>)}
    {keyResults.map(key=><button type="button" key={key.id} onClick={()=>pick("/api-keys/")}>{key.name}<small>Sample API key</small></button>)}
    {logResults.map(row=><button type="button" key={row.id} onClick={()=>pick("/logs/")}><code>{row.method} {row.endpoint}</code><small>Request {row.status}</small></button>)}</div>
 </Modal>
 {page==="playground"&&<Modal open={profile} onChange={setProfile} title="Preview profile" description="PesaGuard Developer workspace">
 <Link href="/settings/" className="secondary" onClick={()=>setProfile(false)}>Open workspace settings</Link>
 </Modal>}
 <Modal open={workspaceMenu} onChange={setWorkspaceMenu} title="Switch workspace" description="Choose an active project in this sample workspace.">
   <div className="form"><button type="button" className="secondary" onClick={()=>setWorkspaceMenu(false)}>{context.data?.workspace??"Sample workspace"}</button>{settings.projects.filter(p=>p.status==="Active").map(p=><button type="button" key={p.id} className="secondary" onClick={()=>{if(p.id!==project.id&&context.data)try{projectWrite({workspace:context.data.workspaceId,actor:context.data.actorId,write:true,env},settings.rev,"select",{id:p.id});}catch(e){notify("error",e instanceof Error?e.message:"Unable to select sample project.");return;}setWorkspaceMenu(false);}}>{p.id===project.id&&<Check size={15}/>} {p.name}</button>)}
   <Link className="text-link" href="/settings/?section=projects" onClick={()=>setWorkspaceMenu(false)}>Manage projects</Link></div>
 </Modal>
 <Modal open={goLive} onChange={setGoLive} title="Go live" description="This frontend is a sample workspace. It cannot create or use a live key.">
  <p>Use Test mode to try the API playground and sample webhooks. Live mode is read-only in this prototype.</p><button className="primary" type="button" onClick={()=>{setEnv("live");setGoLive(false);}}>View Live mode</button>
 </Modal>
 </Tooltip.Provider>;
}
export function DashboardApp({page}:{page:string}) {const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:false,staleTime:12_000}}}));return <QueryClientProvider client={client}><Shell page={page}/></QueryClientProvider>;}

function Title({title,subtitle}:{title:string;subtitle?:string}) {return <div className="page-heading"><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div>;}
function ProgressCard({data}:{data:Dashboard}) {
 const steps=[["Create your account",""],["Create a test API key",""],["Make your first request","Run the snippet on the right"],["Add a webhook endpoint","Get notified about events"]];
 return <Card title="Getting started" extra={<span className="muted">{data.setup} of 4 done</span>} className="setup">
  <progress max={4} value={data.setup} aria-label="Getting started progress"/>
  <ol>{steps.map(([label,helper],i)=><li key={label}><span className={`step ${i<data.setup?"done":i===data.setup?"current":""}`}>{i<data.setup?<Check aria-label="Done" size={13} strokeWidth={3}/>:i+1}</span><div><strong>{label}</strong>{helper&&<small>{helper}</small>}</div></li>)}</ol>
 </Card>;
}
function Quickstart({env,language}:{env:Environment;language:Prefs["language"]}) {
 const [tab,setTab]=useState<string>(language); const notify=useNotification();
 const path=`${API_EXAMPLE}/v1/items`;
 const snippets:Record<string,string> = {
 "cURL":`# Create your first resource\ncurl ${path} \\\n  -H "Authorization: Bearer sk_test_…" \\\n  -d name="Hello"`,
 "Node.js":`// Create your first resource\nawait fetch("${path}", {\n  method: "POST",\n  headers: { Authorization: "Bearer sk_test_…" },\n  body: new URLSearchParams({ name: "Hello" })\n});`,
 "Python":`# Create your first resource\nimport requests\nrequests.post("${path}",\n    headers={"Authorization": "Bearer sk_test_…"},\n    data={"name": "Hello"})` };
 const text=snippets[tab];
 return <section className="code-panel" aria-label="Quickstart code samples">
  <Tabs.Root value={tab} onValueChange={setTab}><Tabs.List className="code-tabs" aria-label="Programming language">{FOOTER_TABS.map(t=><Tabs.Trigger key={t} value={t}>{t}</Tabs.Trigger>)}</Tabs.List>
   <Tabs.Content key={tab} value={tab}>
   <pre><code>{text.split("\n").map((line,i)=><span className="code-line" key={i}>{i===0?<span className="code-comment">{line}</span>:line.split(/("(?:[^"\\]|\\.)*")/g).map((piece,j)=>j%2===1?<span key={j} className={piece==='"Hello"'?"code-value":"code-string"}>{piece}</span>:piece)}</span>)}</code></pre>
   <div className="code-actions"><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(text);notify("success","Code copied.");}catch{notify("warning","Clipboard isn’t available. Select the code to copy it.");}}}>Copy</button><span>{env==="test"?"Uses your test key":"Test-only snippet"}</span></div>
   </Tabs.Content></Tabs.Root>
 </section>;
}
function Recent({rows,onSelect}:{rows:RequestRow[];onSelect?:(row:RequestRow)=>void}) {return rows.length?<div className="table-scroll"><table><thead><tr>{["Method","Endpoint","Status","Latency","Time"].map(x=><th key={x} scope="col">{x}</th>)}</tr></thead>
 <tbody>{rows.map(r=><tr key={r.id}><td><code>{r.method}</code></td><td>{onSelect?<button type="button" className="text-link mono" onClick={()=>onSelect(r)}>{r.endpoint}</button>:<code>{r.endpoint}</code>}</td><td><Pill tone={statusTone(r.status)}>{r.status}</Pill></td><td>{r.latency} ms</td><td>{r.time}</td></tr>)}</tbody></table></div>:<State kind="empty" message="No requests to show."/>;}
function ScopedTeam({context,manage}:{context:Context;manage:boolean}){
 const scope=useMemo(()=>({workspaceId:context.workspaceId,workspaceName:context.workspace,defaultProject:{id:defaultProject,name:"Default project"},
  actorId:context.actorId,manage}),[context.workspaceId,context.workspace,context.projectId,context.project,context.actorId,manage]);
 return <TeamView key={scope.workspaceId+":"+scope.actorId} scope={scope}/>;
}
function ScopedRequestLogs({workspace,project,env,size}:{workspace:string;project:string;env:Environment;size:number}){
 const scope=useMemo(()=>({workspace,project,env}),[workspace,project,env]);
 return <RequestLogs key={JSON.stringify(scope)} scope={scope} initialSize={size}/>;
}
function ScopedEvents({workspace,project,env,manage}:{workspace:string;project:string;env:Environment;manage:boolean}){
 const scope=useMemo(()=>({workspace,project,env}),[workspace,project,env]);
 return <EventsMonitor key={JSON.stringify(scope)} scope={scope} manage={manage}/>;
}
function ScopedUsage({workspace,project,env,manage}:{workspace:string;project:string;env:Environment;manage:boolean}){
 const scope=useMemo(()=>({workspace,project,env}),[workspace,project,env]);
 return <UsageView key={JSON.stringify([scope,manage])} scope={scope} manage={manage}/>;
}
function ScopedErrors({workspace,project,env,manage}:{workspace:string;project:string;env:Environment;manage:boolean}){
 const scope=useMemo(()=>({workspace,project,env}),[workspace,project,env]);
 return <ErrorsView key={JSON.stringify([scope,manage])} scope={scope} manage={manage}/>;
}
function Page(props:Props & {context:Context;page:string;workspace:string;project:string;manage:boolean;prefs:Prefs;setEnvironment:(e:Environment)=>void;openGoLive:()=>void}) {
 const {page,env,data}=props;
 if(props.context.projectId!==defaultProject&&["logs","events","usage","errors"].includes(page))return <><Title title={NAV.find(x=>x.id===page)?.label??"Monitoring"} subtitle={props.project}/><Card title="No monitoring data yet"><State kind="empty" message="This sample project has no telemetry fixtures. Default project fixtures are kept separate."/></Card></>;
 switch(page){
 case "home":return props.context.projectId!==defaultProject?<><Title title={props.project} subtitle="Sample project overview"/><ProgressCard {...props}/><Card title="Project activity"><State kind="empty" message="A new project starts without monitoring fixtures."/><Link className="secondary" href="/api-keys/">Manage project API keys</Link></Card></>:<DeveloperOverview workspace={props.workspace} env={env} setup={data.setup}/>;
 case "getting-started":return <><Title title="Getting started" subtitle="Make a test request and register a sample webhook."/><div className="pair"><ProgressCard {...props}/><Quickstart env={env} language={props.prefs.language}/></div><div className="inline"><Link className="primary" href="/playground/">Open API playground</Link><Link className="secondary" href="/webhooks/">Manage webhooks</Link></div></>;
 case "api-keys":return <ApiKeys env={env} projectId={props.context.projectId}/>;
 case "webhooks":return <Webhooks env={env} projectId={props.context.projectId}/>;
 case "playground":return <Playground initialLive={props.env==="live"} projectId={props.context.projectId}/>;
 case "logs":return <ScopedRequestLogs workspace={props.context.workspaceId} project={props.context.projectId} env={env} size={props.prefs.size}/>;
 case "events":return <ScopedEvents workspace={props.context.workspaceId} project={props.context.projectId} env={env} manage={props.manage}/>;
 case "errors":return <ScopedErrors workspace={props.context.workspaceId} project={props.context.projectId} env={env} manage={props.manage}/>;
 case "usage":return <ScopedUsage workspace={props.context.workspaceId} project={props.context.projectId} env={env} manage={props.manage}/>;
 case "team":return <ScopedTeam context={props.context} manage={props.manage}/>;
 case "billing":return <BillingView key={props.context.workspaceId} id={props.context.workspaceId} workspace={props.workspace} manage={props.context.role==="Owner"&&props.context.permissions.includes("billing")}/>;
 case "settings":return <SettingsView context={props.context} setEnvironment={props.setEnvironment} openGoLive={props.openGoLive}/>;
 case "sdks":return <SdkPage env={props.env}/>;
 default:return <State kind="empty" message="This page is not available." />;
 }
}
