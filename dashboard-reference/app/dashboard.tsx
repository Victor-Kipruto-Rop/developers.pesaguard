"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import * as Tooltip from "@radix-ui/react-tooltip";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowUpRight, BarChart3, BookOpen, Box, Check, ChevronsUpDown, CircleAlert,
  Code, CreditCard, House, KeyRound, List, Menu, Radio, Rocket, Search, Settings, Sparkles, Terminal,
  Users, Webhook, X } from "lucide-react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as GraphTooltip } from "recharts";
import { activeEntry, GROUPS, lockReason, NAV, type Context, type Environment, type IconName } from "../lib/navigation";
import { CHANGELOG, EVENT_TYPES, mockApi, type Dashboard, type RequestRow } from "../lib/mock-api";
const ICONS:Record<IconName,typeof House>={home:House,rocket:Rocket,key:KeyRound,webhook:Webhook,terminal:Terminal,box:Box,
  list:List,pulse:Activity,chart:BarChart3,error:CircleAlert,book:BookOpen,code:Code,spark:Sparkles,radio:Radio,users:Users,card:CreditCard,settings:Settings};
const FOOTER_TABS = ["cURL", "Node.js", "Python"] as const;
const API_EXAMPLE="https://api.example.com";
const STORAGE="developer-reference-environment";
const fmt=new Intl.NumberFormat("en-KE");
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
      <Dialog.Description className="muted">{description}</Dialog.Description>{children}
    </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
function NavLink({entry,context,progress,onNavigate}:{entry:(typeof NAV)[number];context:Context;progress?:Dashboard;onNavigate:()=>void}) {
 const selected=activeEntry(usePathname())?.id===entry.id; const Icon=ICONS[entry.icon];
 const reason=lockReason(entry,context);
 const badge=entry.badge==="setup"&&progress&&context.environment==="test"?<Pill tone="warn">{progress.setup} of 4</Pill>:entry.badge==="errors"&&!!progress?.openErrors?<Pill tone="bad">{progress.openErrors}</Pill>:null;
 const label=<><Icon aria-hidden="true" size={18} strokeWidth={1.8}/><span>{entry.label}</span>{reason?<Pill>Locked</Pill>:badge}</>;
 return reason?<Tooltip.Root><Tooltip.Trigger asChild><button type="button" aria-disabled="true" className="nav-item locked">{label}</button></Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="tooltip">{reason}<Tooltip.Arrow/></Tooltip.Content></Tooltip.Portal></Tooltip.Root>:
 <Link className={`nav-item ${selected?"selected":""}`} href={entry.href} aria-current={selected?"page":undefined} onClick={onNavigate}>{label}</Link>;
}
function Sidebar({context,progress,setEnv,close,chooseWorkspace}:{context:Context;progress?:Dashboard;setEnv:(e:Environment)=>void;close:()=>void;chooseWorkspace:()=>void}) {
 return <div className="sidebar-layout">
   <button type="button" className="workspace" onClick={chooseWorkspace} aria-label={`Select workspace. Current workspace: ${context.workspace}, ${context.project}`} title="One sample workspace is available">
     <span className="workspace-logo">{context.workspace[0]}</span>
     <span className="workspace-text"><strong>{context.workspace}</strong><small>{context.project}</small></span>
     <ChevronsUpDown size={15} className="muted" />
   </button>
   <div className="environment" role="group" aria-label="Environment">
     <button type="button" aria-pressed={context.environment==="test"} onClick={()=>setEnv("test")}>Test mode</button>
     <button type="button" aria-pressed={context.environment==="live"} onClick={()=>setEnv("live")}>Live</button>
   </div>
   <nav className="nav-scroll" aria-label="Dashboard navigation">{GROUPS.map((group)=><div key={group||"start"}>{group&&<p className="section-label">{group}</p>}{NAV.filter(e=>e.section===group).map(entry=><NavLink key={entry.id} {...{entry,context,progress}} onNavigate={close}/>)}</div>)}</nav>
   <div className="user"><span className="avatar">DV</span><span><strong>{context.name}</strong><small>{context.role}</small></span></div>
 </div>;
}
function Shell({page}:{page:string}) {
 const [env,setEnvState]=useState<Environment>("test"); const [nav,setNav]=useState(false);const [palette,setPalette]=useState(false);
 const [workspaceMenu,setWorkspaceMenu]=useState(false);const [query,setQuery]=useState("");const [ready,setReady]=useState(false);const [goLive,setGoLive]=useState(false);
 const router=useRouter();const search=useRef<HTMLInputElement>(null);
 useEffect(()=>{const stored=window.localStorage.getItem(STORAGE);if(stored==="live")setEnvState("live");setReady(true);},[]);
 const context=useQuery({queryKey:["context",env],queryFn:()=>mockApi.context(env),enabled:ready});
 const dashboard=useQuery({queryKey:["dashboard",env],queryFn:()=>mockApi.dashboard(env),enabled:!!context.data});
 const searchKeys=useQuery({queryKey:["keys",env],queryFn:()=>mockApi.keys(env),enabled:palette&&!!context.data?.permissions.includes("manage")});
 useEffect(()=>{const onKey=(event:KeyboardEvent)=>{
   if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"){event.preventDefault();setPalette(true);}
   else if(event.key==="/"&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!((event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable=true]"))){event.preventDefault();if(search.current?.offsetParent)search.current.focus();else setPalette(true);}
 };window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);},[]);
 const setEnv=(value:Environment)=>{setEnvState(value);window.localStorage.setItem(STORAGE,value);};
 const entry=NAV.find(x=>x.id===page)!;
 const results=NAV.filter(x=>!query.trim()||(`${x.label} ${x.section}`).toLowerCase().includes(query.trim().toLowerCase()));
 const term=query.trim().toLowerCase();
 const keyResults=term&&context.data?.permissions.includes("manage") ? (searchKeys.data??[]).filter(x=>x.name.toLowerCase().includes(term)) : [];
 const logResults=term&&context.data?.permissions.includes("read") ? (dashboard.data?.samples??[]).filter(x=>`${x.method} ${x.endpoint} ${x.id} ${x.status}`.toLowerCase().includes(term)).slice(0,5) : [];
 const chooseWorkspace=()=>{setNav(false);setWorkspaceMenu(true);};
 const pick=(href:string)=>{setPalette(false);setQuery("");router.push(href);};
 return <Tooltip.Provider delayDuration={250}>
 <a href="#main" className="skip">Skip to content</a>
 <div className="shell">
   <aside className="sidebar">{context.data?<Sidebar {...{context:context.data,progress:dashboard.data,setEnv,close:()=>setNav(false),chooseWorkspace}}/>:<State kind={context.isError?"error":"loading"} message="The workspace could not load." retry={context.isError?()=>void context.refetch():undefined}/>}</aside>
   <Dialog.Root open={nav} onOpenChange={setNav}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="mobile-drawer">
      <Dialog.Title className="sr-only">Workspace navigation</Dialog.Title><Dialog.Description className="sr-only">Switch environment or navigate to a page.</Dialog.Description>
      <Dialog.Close className="mobile-close icon-button" aria-label="Close navigation"><X size={19}/></Dialog.Close>
      {context.data&&<Sidebar {...{context:context.data,progress:dashboard.data,setEnv,close:()=>setNav(false),chooseWorkspace}}/>}
   </Dialog.Content></Dialog.Portal></Dialog.Root>
   <div className="main-column">
    <header className="topbar">
     <button type="button" className="menu icon-button" aria-label="Open navigation" onClick={()=>setNav(true)}><Menu size={22}/></button>
     <label className="search-bar"><Search size={16} aria-hidden="true"/><input ref={search} placeholder="Search docs, logs, keys…" aria-label="Search docs, logs, keys" onChange={e=>{setQuery(e.target.value);setPalette(true);e.currentTarget.value="";}} onKeyDown={e=>{if(e.key==="Enter")setPalette(true);}}/><kbd>/</kbd></label>
     <button type="button" className="search-mobile icon-button" aria-label="Search" onClick={()=>setPalette(true)}><Search size={20}/></button>
     <div className="top-actions"><Pill tone="warn">Sample data</Pill><Link className="docs-link" href="/docs/">Docs <ArrowUpRight size={13}/></Link><button type="button" className="primary" onClick={()=>setGoLive(true)}>Go live</button></div>
    </header>
    <main id="main" className="content">
     {!context.data ? <State kind={context.isError?"error":"loading"} message="Couldn’t load this sample workspace." retry={context.isError?()=>void context.refetch():undefined}/> :
      lockReason(entry,context.data)?<Card title={entry.label}><State kind="empty" message={lockReason(entry,context.data)}/></Card> :
      !dashboard.data?<State kind={dashboard.isError?"error":"loading"} message="Couldn’t load sample dashboard data." retry={dashboard.isError?()=>void dashboard.refetch():undefined}/>:
      <Page key={`${page}:${env}`} page={page} env={env} data={dashboard.data} workspace={context.data.workspace}/>}
    </main>
   </div>
 </div>
 <Modal open={palette} onChange={v=>{setPalette(v);if(!v)setQuery("");}} title="Search workspace" description="Jump to an available dashboard page.">
    <input className="search-modal-input" aria-label="Search pages" placeholder="Search docs, logs, keys…" value={query} onChange={e=>setQuery(e.target.value)} autoFocus/>
    <div className="search-results">{results.length===0&&!keyResults.length&&!logResults.length&&<State kind="empty" message="No matching pages or records."/>}{results.map(e=><button type="button" key={e.id} disabled={!context.data||!!lockReason(e,context.data)} onClick={()=>pick(e.href)}>{e.label}<small>{e.section}</small></button>)}
    {keyResults.map(key=><button type="button" key={key.id} onClick={()=>pick("/api-keys/")}>{key.name}<small>Sample API key</small></button>)}
    {logResults.map(row=><button type="button" key={row.id} onClick={()=>pick("/logs/")}><code>{row.method} {row.endpoint}</code><small>Request {row.status}</small></button>)}</div>
 </Modal>
 <Modal open={workspaceMenu} onChange={setWorkspaceMenu} title="Switch workspace" description="This isolated frontend has one sample workspace.">
   <button type="button" className="secondary" onClick={()=>setWorkspaceMenu(false)}><Check size={15}/>{context.data?.workspace??"Sample workspace"}</button>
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
function Quickstart({env}:{env:Environment}) {
 const [tab,setTab]=useState("cURL"); const [copy,setCopy]=useState("");
 const path=`${API_EXAMPLE}/v1/items`;
 const snippets:Record<string,string> = {
 "cURL":`# Create your first resource\ncurl ${path} \\\n  -H "Authorization: Bearer sk_test_…" \\\n  -d name="Hello"`,
 "Node.js":`// Create your first resource\nawait fetch("${path}", {\n  method: "POST",\n  headers: { Authorization: "Bearer sk_test_…" },\n  body: new URLSearchParams({ name: "Hello" })\n});`,
 "Python":`# Create your first resource\nimport requests\nrequests.post("${path}",\n    headers={"Authorization": "Bearer sk_test_…"},\n    data={"name": "Hello"})` };
 const text=snippets[tab];
 return <section className="code-panel" aria-label="Quickstart code samples">
  <Tabs.Root value={tab} onValueChange={v=>{setTab(v);setCopy("");}}><Tabs.List className="code-tabs" aria-label="Programming language">{FOOTER_TABS.map(t=><Tabs.Trigger key={t} value={t}>{t}</Tabs.Trigger>)}</Tabs.List>
   <Tabs.Content key={tab} value={tab}>
   <pre><code>{text.split("\n").map((line,i)=><span className="code-line" key={i}>{i===0?<span className="code-comment">{line}</span>:line.split(/("(?:[^"\\]|\\.)*")/g).map((piece,j)=>j%2===1?<span key={j} className={piece==='"Hello"'?"code-value":"code-string"}>{piece}</span>:piece)}</span>)}</code></pre>
   <div className="code-actions"><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(text);setCopy("Copied");}catch{setCopy("Select the code to copy it.");}}}>Copy</button><span role="status">{copy||(env==="test"?"Uses your test key":"Test-only snippet")}</span></div>
   </Tabs.Content></Tabs.Root>
 </section>;
}
function Metrics({data}:{data:Dashboard}) {return <div className="metrics">{[["Requests (24h)",fmt.format(data.requests),""],["Success rate",data.requests?`${data.success}%`:"—","num-success"],["p95 latency",data.requests?`${data.p95} ms`:"—",""],["Errors",fmt.format(data.errors),"num-warning"]].map(([label,value,tone])=><Card key={label}><span className="muted">{label}</span><strong className={tone}>{value}</strong></Card>)}</div>;}
function UsageChart({data}:{data:Dashboard}) {return <Card title="API usage" extra={<span className="muted">Last 24 hours</span>} className="usage-chart">
 {data.series.length?<div className="chart" role="img" aria-label="API requests over the last 24 hours" aria-describedby="chart-summary">
 <p className="sr-only" id="chart-summary">Sample requests increased from {data.series[0].requests} to {data.series.at(-1)?.requests} per two-hour interval.</p>
 <ResponsiveContainer width="100%" height="100%" minWidth={0}><AreaChart data={data.series} margin={{top:13,right:0,bottom:0,left:0}}>
  <CartesianGrid vertical={false} stroke="#E5E7EB"/><GraphTooltip labelFormatter={i=>data.series[Number(i)]?.hour??""}/>
  <Area type="linear" dataKey="requests" stroke="#4F46E5" strokeWidth={2.5} fill="#EEF2FF" fillOpacity={1} isAnimationActive={false}/>
 </AreaChart></ResponsiveContainer></div>:<State kind="empty" message="No API requests in this environment yet."/>}</Card>;}
function Health({data}:{data:Dashboard}) {return <Card title="API status"><ul className="health">{data.health.map(s=><li key={s.name}>{s.name}<Pill tone={s.state==="Operational"?"good":"warn"}>{s.state}</Pill></li>)}</ul></Card>;}
function Recent({rows,onSelect}:{rows:RequestRow[];onSelect?:(row:RequestRow)=>void}) {return rows.length?<div className="table-scroll"><table><thead><tr>{["Method","Endpoint","Status","Latency","Time"].map(x=><th key={x} scope="col">{x}</th>)}</tr></thead>
 <tbody>{rows.map(r=><tr key={r.id}><td><code>{r.method}</code></td><td>{onSelect?<button type="button" className="text-link mono" onClick={()=>onSelect(r)}>{r.endpoint}</button>:<code>{r.endpoint}</code>}</td><td><Pill tone={statusTone(r.status)}>{r.status}</Pill></td><td>{r.latency} ms</td><td>{r.time}</td></tr>)}</tbody></table></div>:<State kind="empty" message="No requests to show."/>;}
function News({full=false}:{full?:boolean}) {return <Card title={full?"Changelog":"What's new"}><ul className="news">{CHANGELOG.map(x=><li key={x.title}><p>{x.title}</p><span className="muted">{x.time}</span>{full&&<p className="muted">{x.body}</p>}</li>)}</ul>{!full&&<Link className="text-link" href="/changelog/">View changelog →</Link>}</Card>;}
function Home(props:Props){return <><Title title="Welcome back" subtitle="Make your first API call, then watch it appear in your logs."/><div className="pair"><ProgressCard {...props}/><Quickstart env={props.env}/></div><Metrics data={props.data}/><div className="wide-pair"><UsageChart data={props.data}/><Health data={props.data}/></div><div className="wide-pair"><Card title="Recent requests"><Recent rows={props.data.samples.slice(0,4)}/></Card><News/></div></>;}
function useFormAction() {
 const client=useQueryClient();const [busy,setBusy]=useState(false);const [feedback,setFeedback]=useState("");const [failure,setFailure]=useState("");
 async function run(fn:()=>Promise<void>,message:string){if(busy)return;setBusy(true);setFailure("");setFeedback("");try{await fn();await client.invalidateQueries();setFeedback(message);}catch(e){setFailure(e instanceof Error?e.message:"Could not complete this sample action.");}finally{setBusy(false);}}
 return {busy,run,failure,feedback};
}
function Feedback({failure,feedback}:{failure:string;feedback:string}) {return <>{failure&&<p role="alert" className="feedback bad">{failure}</p>}{feedback&&<p role="status" className="feedback good">{feedback}</p>}</>;}
function Secret({value,close}:{value:string;close:()=>void}){
 const [copied,setCopied]=useState(false);
 return <Modal open={!!value} onChange={v=>{if(!v){close();setCopied(false);}}} title="Copy your sample secret" description="Shown once. This value is generated locally and is not a real credential.">
 <pre className="secret">{value}</pre><button type="button" className="primary" onClick={async()=>{try{await navigator.clipboard.writeText(value);setCopied(true);}catch{setCopied(false);}}}>{copied?"Copied":"Copy secret"}</button></Modal>;
}
function Keys({env}:Props){
 const q=useQuery({queryKey:["keys",env],queryFn:()=>mockApi.keys(env)});const a=useFormAction();const [name,setName]=useState("");const [scope,setScope]=useState("items:write");const [secret,setSecret]=useState("");
 const [pending,setPending]=useState<{id:string;name:string;action:"rotate"|"revoke"}|null>(null);
 return <><Title title="API keys" subtitle="Manage and rotate credentials in this sample workspace."/>
 <Card title="Create a test API key"><form className="form" onSubmit={e=>{e.preventDefault();void a.run(async()=>{setSecret(await mockApi.issue(env,name,scope));setName("");},"Sample API key created.");}}>
  <label>Key name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Quickstart"/></label>
  <label>Permission<select value={scope} onChange={e=>setScope(e.target.value)}><option>items:write</option><option>items:read</option><option>events:read</option></select></label>
  <button type="submit" className="primary" disabled={a.busy||env!=="test"}>Create key</button>
 </form>{env==="live"&&<p className="muted">Live key creation is disabled in this prototype.</p>}<Feedback {...a}/></Card>
 <Card title="Keys">{q.isError?<State kind="error" message="Couldn’t load sample keys." retry={()=>void q.refetch()}/>:q.isPending?<State kind="loading"/>:q.data.length?<div className="table-scroll"><table><thead><tr>{["Name","Created","Last used","Scopes","Status","Actions"].map(x=><th scope="col" key={x}>{x}</th>)}</tr></thead>
 <tbody>{q.data.map(k=><tr key={k.id}><td>{k.name}</td><td>{k.date}</td><td>{k.used}</td><td><code>{k.scope}</code></td><td><Pill tone={k.state==="Active"?"good":"plain"}>{k.state}</Pill></td><td>{k.state==="Active"&&env==="test"&&<div className="inline"><button className="secondary" onClick={()=>setPending({id:k.id,name:k.name,action:"rotate"})}>Rotate</button><button className="secondary" onClick={()=>setPending({id:k.id,name:k.name,action:"revoke"})}>Revoke</button></div>}</td></tr>)}</tbody></table></div>:<State kind="empty" message="No keys in this environment."/>}</Card>
 <Modal open={!!pending} onChange={v=>{if(!v&&!a.busy)setPending(null);}} title={pending?.action==="rotate"?"Rotate sample key":"Revoke sample key"} description={pending?`This changes the sample key “${pending.name}”.`:""}>
 <Feedback {...a}/><button type="button" className="primary" disabled={a.busy} onClick={()=>{if(pending)void a.run(async()=>{const value=await mockApi.keyAction(env,pending.id,pending.action);setPending(null);if(value)setSecret(value);},pending.action==="rotate"?"Sample key rotated.":"Sample key revoked.");}}>Confirm</button></Modal>
 {!pending&&<Secret value={secret} close={()=>setSecret("")}/>}</>;
}
function Hooks({env}:Props) {
 const q=useQuery({queryKey:["hooks",env],queryFn:()=>mockApi.hooks(env)}); const a=useFormAction();
 const [url,setUrl]=useState("");const [types,setTypes]=useState<string[]>([]);const [secret,setSecret]=useState("");
 return <><Title title="Webhooks" subtitle="Select sample event types, then inspect delivery attempts."/>
 <Card title="Add a webhook endpoint"><form className="form" onSubmit={e=>{e.preventDefault();void a.run(async()=>{setSecret(await mockApi.addHook(env,url,types));setUrl("");setTypes([]);},"Sample endpoint registered. No request was sent.");}}>
  <label>HTTPS destination<input type="url" required value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://example.com/webhook"/></label>
  <fieldset className="event-pick"><legend>Event types</legend><div className="inline"><button className="text-link" type="button" onClick={()=>setTypes(EVENT_TYPES)}>Select all</button><button type="button" className="text-link" onClick={()=>setTypes([])}>Clear</button></div>
   {EVENT_TYPES.map(t=><label key={t}><input type="checkbox" checked={types.includes(t)} onChange={e=>setTypes(e.target.checked?[...types,t]:types.filter(x=>x!==t))}/><code>{t}</code></label>)}
  </fieldset><button className="primary" type="submit" disabled={!types.length||a.busy||env!=="test"}>Register endpoint</button>
 </form><Feedback {...a}/></Card>
 <Card title="Endpoints and delivery attempts">{q.isError?<State kind="error" message="Couldn’t load endpoints." retry={()=>void q.refetch()}/>:q.isPending?<State kind="loading"/>:q.data.length?
 <ul className="rows">{q.data.map(h=><li key={h.id}><div><strong className="break">{h.url}</strong><p className="muted">{h.types.join(", ")}</p><p>{h.attempts} simulated retry attempts</p></div><button className="secondary" disabled={a.busy||env!=="test"} onClick={()=>void a.run(()=>mockApi.retry(env,h.id),"Sample retry recorded.")}>Retry delivery</button></li>)}</ul>:<State kind="empty" message="No endpoints are registered here."/>}</Card><Secret value={secret} close={()=>setSecret("")}/></>;
}
function Playground({env}:Props){
 const [method,setMethod]=useState<RequestRow["method"]>("POST");const [endpoint,setEndpoint]=useState("/v1/items");const [raw,setRaw]=useState('{ "name": "Hello" }');const [output,setOutput]=useState<Awaited<ReturnType<typeof mockApi.run>>|null>(null);const a=useFormAction();
 return <><Title title="API playground" subtitle="Build a request and inspect a simulated response. Nothing is sent over the network."/>
 <div className="pair"><Card title="Request builder"><form className="form" onSubmit={e=>{e.preventDefault();void a.run(async()=>setOutput(await mockApi.run(env,method,endpoint,raw)),"Sample response received.");}}>
 <label>Method<select value={method} onChange={e=>setMethod(e.target.value==="GET"?"GET":"POST")}><option>POST</option><option>GET</option></select></label><label>Endpoint<select value={endpoint} onChange={e=>setEndpoint(e.target.value)}><option>/v1/items</option><option>/v1/items/it_123</option><option>/v1/events</option></select></label>
 {method==="POST"&&<label>JSON body<textarea rows={5} value={raw} onChange={e=>setRaw(e.target.value)} spellCheck={false}/></label>}
 <button type="submit" className="primary" disabled={a.busy}>Send test request</button></form><Feedback {...a}/></Card>
 <Card title="Response">{output?<><Pill tone={statusTone(output.status)}>{output.status}</Pill><pre className="secret">{JSON.stringify(output.response,null,2)}</pre></>:<State kind="empty" message="Send a sample request to see a response."/>}</Card></div></>;
}
function Logs({data,kind}:{data:Dashboard;kind:string}){
 const [filter,setFilter]=useState("");const [status,setStatus]=useState("all");const [selected,setSelected]=useState<RequestRow|null>(null);
 const rows=data.samples.filter(r=>(kind!=="events"||r.endpoint.includes("events"))&&(kind!=="errors"||r.status>=400)&&
  (status==="all"||(status==="error")===(r.status>=400))&&`${r.method} ${r.endpoint} ${r.id}`.toLowerCase().includes(filter.toLowerCase()));
 return <><Title title={kind==="events"?"Events":kind==="errors"?"Errors":"Request logs"} subtitle="Inspect sample activity for the selected environment."/>
 <Card title={kind==="errors"?"Request errors":"Activity"}><div className="form form-row"><label>Filter activity<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Endpoint or request ID"/></label><label>Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="success">Success</option><option value="error">Errors</option></select></label></div>
 <Recent rows={rows} onSelect={setSelected}/></Card>
 <Modal drawer open={!!selected} onChange={v=>{if(!v)setSelected(null);}} title="Request detail" description={selected?`${selected.method} ${selected.endpoint}`:""}>{selected&&<>
  <div className="inline"><Pill tone={statusTone(selected.status)}>{selected.status}</Pill><span>{selected.latency} ms</span></div>
  <h3>Headers</h3><pre className="secret">{JSON.stringify({"content-type":"application/json","x-request-id":selected.id},null,2)}</pre>
  <h3>Response body</h3><pre className="secret">{JSON.stringify(selected.status>=400?{error:"sample_request_rejected",sample:true}:{id:"it_demo",sample:true},null,2)}</pre></>}</Modal></>;
}
function Account({page,env,workspace}:{page:string;env:Environment;workspace:string}){
 const a=useFormAction();const [value,setValue]=useState(page==="settings"?workspace:"");const [role,setRole]=useState<"Developer"|"Support">("Developer");const q=useQuery({queryKey:["team",env],queryFn:()=>mockApi.team(),enabled:page==="team"});
 const onSubmit=(e:FormEvent)=>{e.preventDefault();void a.run(async()=>{if(page==="settings")await mockApi.saveWorkspace(env,value);else{await mockApi.invite(env,value,role);setValue("");}},page==="settings"?"Sample settings saved.":"Sample invitation added. No email was sent.");};
 return <><Title title={page==="team"?"Team members":page==="settings"?"Settings":"Billing"}/>
 {page==="billing"?<Card title="Plan"><Pill>Prototype</Pill><State kind="empty" message="No billing provider or payment data is connected."/></Card>:
 <Card title={page==="team"?"Invite a member":"Workspace settings"}><form className="form" onSubmit={onSubmit}><label>{page==="team"?"Email address":"Workspace name"}<input type={page==="team"?"email":"text"} required value={value} onChange={e=>setValue(e.target.value)}/></label>
 {page==="team"&&<label>Role<select value={role} onChange={e=>setRole(e.target.value==="Support"?"Support":"Developer")}><option>Developer</option><option>Support</option></select></label>}
 <button type="submit" className="primary" disabled={a.busy||env!=="test"}>{page==="team"?"Invite":"Save changes"}</button></form><Feedback {...a}/></Card>}
 {page==="team"&&<Card title="Members">{q.isPending?<State kind="loading"/>:q.isError?<State kind="error" message="Couldn’t load team members." retry={()=>void q.refetch()}/>:
 <ul className="rows">{q.data.map(m=><li key={m.id}><span><strong>{m.name}</strong><small className="muted">{m.email}</small></span><span>{m.role} <Pill tone={m.status==="Active"?"good":"warn"}>{m.status}</Pill></span></li>)}</ul>}</Card>}</>;
}
function Page(props:Props & {page:string;workspace:string}) {
 const {page,env,data}=props;
 switch(page){
 case "home":return <Home {...props}/>;
 case "getting-started":return <><Title title="Getting started" subtitle="Make a test request and register a sample webhook."/><div className="pair"><ProgressCard {...props}/><Quickstart env={env}/></div><div className="inline"><Link className="primary" href="/playground/">Open API playground</Link><Link className="secondary" href="/webhooks/">Manage webhooks</Link></div></>;
 case "api-keys":return <Keys {...props}/>;
 case "webhooks":return <Hooks {...props}/>;
 case "playground":return <Playground {...props}/>;
 case "logs":case "events":case "errors":return <Logs data={data} kind={page}/>;
 case "usage":return <><Title title="Usage" subtitle="Sample request and latency trends."/><Metrics data={data}/><UsageChart data={data}/><Card title="Request breakdown"><Recent rows={data.samples}/></Card></>;
 case "status":return <><Title title="API status" subtitle="Simulated health, not live service status."/><Health data={data}/></>;
 case "changelog":return <><Title title="Changelog" subtitle="Sample product updates."/><News full/></>;
 case "team":case "billing":case "settings":return <Account {...props}/>;
 case "reference":case "docs":case "sdks":return <><Title title={NAV.find(x=>x.id===page)!.label} subtitle="These endpoints and SDK examples are for this frontend prototype only."/><div className="pair"><Card title={page==="reference"?"Sample endpoints":"Make a sample API request"}>
  <ul className="rows"><li><code>POST /v1/items</code><span>Create a sample item</span></li><li><code>GET /v1/items/it_123</code><span>Retrieve a sample item</span></li><li><code>GET /v1/events</code><span>List sample events</span></li></ul><Link className="text-link" href="/playground/">Open API playground →</Link></Card><Quickstart env={env}/></div></>;
 default:return <State kind="empty" message="This page is not available." />;
 }
}
