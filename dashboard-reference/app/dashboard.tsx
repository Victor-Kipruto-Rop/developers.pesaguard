"use client";

import { SettingsView } from "./settings-view";
import { defaultProject,type Prefs } from "../lib/settings-preview";
import { BillingView } from "./billing-view";
import { TeamView } from "./team-view";
import { AppShell } from "./app-shell";

import { ErrorsView } from "./errors-view";
import { UsageView } from "./usage-view";
import { EventsMonitor } from "./events-monitor";
import { RequestLogs } from "./request-logs";
import { DeveloperOverview } from "./overview";
import { useNotification } from "./notifications";
import { Integrations } from "./integrations";
import { SdkPage } from "./sdk-page";
import { Playground } from "./playground";
import { Webhooks } from "./webhooks";
import { ApiKeys } from "./api-keys";
import * as Tabs from "@radix-ui/react-tabs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Check } from "lucide-react";
import Link from "next/link";
import { Suspense,useMemo, useState, type ReactNode } from "react";
import { NAV, type Context, type Environment } from "../lib/navigation";
import { type Dashboard, type RequestRow } from "../lib/mock-api";
const FOOTER_TABS = ["cURL", "Node.js", "Python"] as const;
const API_EXAMPLE="https://api.example.com";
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
export function DashboardApp({page}:{page:string}) {
 const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:false,staleTime:12_000}}}));
 return <QueryClientProvider client={client}><AppShell page={page}>{({pageKey,env,context,data,prefs,setEnvironment,openGoLive})=>
  <Page key={pageKey} env={env} context={context} data={data} prefs={prefs} setEnvironment={setEnvironment} openGoLive={openGoLive} page={page}
   workspace={context.workspace} project={context.project} manage={context.permissions.includes("manage")}/>}</AppShell></QueryClientProvider>;
}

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
 case "settings":return <Suspense fallback={<State kind="loading"/>}><SettingsView context={props.context} setEnvironment={props.setEnvironment} openGoLive={props.openGoLive}/></Suspense>;
 case "integrations":return <Integrations scope={props.context}/>;
 case "sdks":return <SdkPage env={props.env}/>;
 default:return <State kind="empty" message="This page is not available." />;
 }
}
