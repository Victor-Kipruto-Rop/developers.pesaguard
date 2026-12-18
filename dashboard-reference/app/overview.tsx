"use client";

import { PortalLink, ResourceLink } from "./resource-link";
import { isResourceUrl, resources as official } from "../lib/resources";

import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertCircle, ArrowRight, BookOpen, Boxes, Check, CheckCircle2, ChevronRight, Clock, Code,
  ExternalLink, History, KeyRound, RefreshCw, Terminal, Webhook, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { type Environment } from "../lib/navigation";
import { checkRange, getOverview, preset, steps, type DateRange, type Overview as OverviewData, type Request } from "../lib/overview";
import { mockApi } from "../lib/mock-api";
import { NotificationSlot, useNotification } from "./notifications";
import { SDKLogo } from "./sdk-logo";

const integer=new Intl.NumberFormat("en-KE");
const fmt=(value:number)=>integer.format(value);
const dateLabel=(value:string)=>new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(value));
const fmtTime=(value:string)=>new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"UTC"}).format(new Date(value))+" UTC";
const reason:Record<number,string>={200:"OK",201:"Created",404:"Not Found",429:"Too Many Requests"};
const quick=[
  {title:"API keys",description:"Create and manage API credentials.",action:"Manage API keys",href:"/api-keys/",Icon:KeyRound},
  {title:"Webhooks",description:"Configure event notifications.",action:"Configure webhooks",href:"/webhooks/",Icon:Webhook},
  {title:"API playground",description:"Try endpoints using sample data.",action:"Open playground",href:"/playground/",Icon:Terminal},
  {title:"SDKs & libraries",description:"Explore clients and developer tools.",action:"Explore SDKs",href:"/sdks/",Icon:Boxes},
];
const resources=[
  {title:"Documentation",description:"Read the developer guides.",href:official.documentation,Icon:BookOpen},
  {title:"API reference",description:"Browse the official OpenAPI contract.",href:official.apiReference,Icon:Code},
  {title:"SDKs & libraries",description:"Read the published client guides.",href:official.sdks,Icon:Boxes},
  {title:"Integration examples",description:"Walk through the official quickstart.",href:official.quickstart,Icon:Terminal},
  {title:"Postman collection",description:"Find the sample download under Developer tools.",href:"/sdks/#developer-tools",brand:"postman" as const},
  {title:"Changelog",description:"Review documentation and API changes.",href:official.changelog,Icon:History},
];

function Panel({title,action,children,className=""}:{title:string;action?:ReactNode;children:ReactNode;className?:string}) {
  return <section className={`panel ov-panel ${className}`} aria-label={title}>
    <div className="card-head"><h2>{title}</h2>{action}</div>{children}
  </section>;
}
function More({href,children}:{href:string;children:ReactNode}) {
  return <Link className="text-link ov-more" href={href}>{children}<ArrowRight size={14} aria-hidden="true"/></Link>;
}

export function DeveloperOverview({workspace,env,setup}:{workspace:string;env:Environment;setup:number}) {
  const [selection,setSelection]=useState("7");
  const [range,setRange]=useState<DateRange>(preset(7));
  const [custom,setCustom]=useState<DateRange>(preset(7));
  const [error,setError]=useState("");
  const [shown,setShown]=useState<Request|null>(null);
  const [hidden,setHidden]=useState(false);
  const from=useRef<HTMLButtonElement|null>(null);
  const notify=useNotification();
  const query=useQuery({queryKey:["overview",workspace,env,range.start,range.end],queryFn:()=>getOverview(workspace,env,range)});
  const endpointQuery=useQuery({queryKey:["hooks",env],queryFn:()=>mockApi.hooks(env),enabled:!!workspace});
  const endpoints=endpointQuery.data??[];
  const configured=env==="test"&&setup>=steps.length;
  const hideKey=`preview-overview-setup-hidden:${workspace}:${env}`;
  useEffect(()=>{try{setHidden(localStorage.getItem(hideKey)==="1");}catch{setHidden(false);}},[hideKey]);
  const onDateChange=(value:string)=>{
    setSelection(value);setError("");
    if(value==="custom"){setCustom(range);return;}
    setRange(preset(Number(value)));notify("info","Date range updated.");
  };
  function apply(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const problem=checkRange(custom);
    if(problem){setError(problem);return;}
    setError("");setRange({...custom});notify("info","Date range updated.");
  }
  async function refresh(){
    const result=await query.refetch();
    if(result.isError)notify("error","Unable to refresh API activity.");
    else notify("success","Overview refreshed.");
  }
  const pageEnv=env==="test"?"Test":"Live";
  return <>
    <header className="keys-heading ov-heading">
      <div className="page-heading"><h1>Overview</h1><p>Monitor your API integrations, manage developer resources and track application activity.</p></div>
      <div className="inline ov-heading-controls">
        <label className="ov-date-label">Date range <select aria-label="Date range" value={selection} onChange={e=>onDateChange(e.target.value)}>
          <option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option><option value="custom">Custom range</option>
        </select></label>
        <button className="icon-button key-action-trigger" type="button" aria-label="Refresh overview" title="Refresh overview" disabled={query.isFetching} onClick={()=>void refresh()}><RefreshCw size={17} aria-hidden="true"/></button>
      </div>
    </header>
    <div className="inline ov-environment"><span className={env==="test"?"pill warn":"pill"}>{pageEnv} mode</span><span className="muted">Sample snapshot · {dateLabel(range.start)} to {dateLabel(range.end)} {range.end.slice(0,4)} (UTC)</span></div>
    {selection==="custom"&&<form className="panel inline ov-custom" onSubmit={apply}>
      <label>Start date<input type="date" required value={custom.start} onChange={e=>setCustom({...custom,start:e.target.value})}/></label>
      <label>End date<input type="date" required value={custom.end} onChange={e=>setCustom({...custom,end:e.target.value})}/></label>
      <button type="submit" className="primary">Apply range</button>
      {error&&<p role="alert" className="ov-form-error">{error}</p>}
    </form>}
    {query.isPending?<div className="ov-metrics" role="status" aria-label="Loading overview"><span className="sr-only">Loading overview…</span>{[0,1,2,3].map(i=><div className="panel ov-placeholder" key={i}/>)}</div>:
    query.isError?<Panel title="Overview unavailable"><p role="alert" className="state">Couldn’t load this workspace’s overview. <button type="button" className="text-link" onClick={()=>void refresh()}>Retry</button></p></Panel>:
    query.data&&<>
      <Metrics data={query.data}/>
      <Analytics data={query.data}/>
      {(!hidden||!configured)&&<Checklist env={env} setup={setup} dismiss={()=>{
        setHidden(true);try{localStorage.setItem(hideKey,"1");}catch{}notify("success","Completed setup checklist dismissed.");
      }}/>}
      <Panel title="Quick actions">
        <div className="ov-quick-grid">{quick.map(item=><Link className="ov-quick" href={item.href} key={item.title}>
          <span className="ov-icon"><item.Icon size={18} aria-hidden="true"/></span>
          <span><strong>{item.title}</strong><small>{item.description}</small><span className="ov-card-action">{item.action}<ArrowRight size={13}/></span></span>
        </Link>)}</div>
      </Panel>
      <Panel title="Recent API requests" action={<More href="/logs/">View all requests</More>}>
        {query.data.requests.length?<div className="table-scroll ov-table-scroll" role="region" aria-label="Recent API requests table" tabIndex={0}>
          <table className="ov-table"><thead><tr>{["Method","Endpoint","Status","Response time","Environment","Timestamp","Actions"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{query.data.requests.map(row=><tr key={row.id}>
            <td><code className="pill">{row.method}</code></td><td><code>{row.path}</code></td><td><Status code={row.status}/></td>
            <td>{row.ms} ms</td><td>{pageEnv}</td><td><time dateTime={row.time}>{fmtTime(row.time)}</time></td>
            <td><button type="button" className="text-link" aria-label={`View request ${row.id}`} onClick={e=>{from.current=e.currentTarget;setShown(row);}}>View details</button></td>
          </tr>)}</tbody></table>
        </div>:<p className="state">No sample requests in this date range.</p>}
      </Panel>
      <Panel title="Webhook activity" action={<More href="/webhooks/">View webhook activity</More>}>
        <div className="ov-inline-metrics">
          <div><span className="muted">Active preview endpoints</span><strong>{endpointQuery.data?fmt(endpoints.filter(hook=>hook.status==="Active").length):"—"}</strong></div>
          <div><span className="muted">Sample events delivered</span><strong>{fmt(query.data.current.delivered)}</strong></div>
          <div><span className="muted">Sample delivery success rate</span><strong>{query.data.current.webhookAttempts?(100*query.data.current.delivered/query.data.current.webhookAttempts).toFixed(1)+"%":"—"}</strong></div>
        </div>
        {query.data.deliveries.length?<div className="table-scroll ov-table-scroll" role="region" aria-label="Recent sample webhook deliveries" tabIndex={0}>
          <table className="ov-table"><thead><tr>{["Event","Destination","Delivery status","Attempts","Timestamp"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{query.data.deliveries.map(row=><tr key={row.id}><td><code>{row.event}</code></td><td>{row.destination}</td>
            <td><span className={`pill ${row.status==="Delivered"?"good":row.status==="Pending"?"warn":"bad"}`}>{row.status}</span></td><td>{row.attempts}</td>
            <td><time dateTime={row.time}>{fmtTime(row.time)}</time></td></tr>)}</tbody></table>
        </div>:<p className="state">No sample deliveries in this date range.</p>}
      </Panel>
      <Usage data={query.data.usage}/>
      <Panel title="Developer resources">
        <ul className="ov-resources">{resources.map(item=><li key={item.title}>
          <PortalLink href={item.href} className="ov-resource">
            {"brand" in item&&item.brand?<SDKLogo brand={item.brand} placement="tool"/>:item.Icon&&<item.Icon size={19} aria-hidden="true"/>}
            <span><strong>{item.title}</strong><small>{item.description}</small></span>{isResourceUrl(item.href)?<ExternalLink size={15} aria-hidden="true"/>:<ChevronRight size={15} aria-hidden="true"/>}
          </PortalLink>
        </li>)}</ul>
      </Panel>
      <Panel title="API system status" action={<ResourceLink className="text-link ov-more" resource="status">View live status page<ExternalLink size={14} aria-hidden="true"/></ResourceLink>}>
        <p className="muted">Last live check: not connected. Preview refreshed <time dateTime={query.data.refreshedAt}>{fmtTime(query.data.refreshedAt)}</time>.</p>
        <ul className="ov-service-list">{query.data.services.map(service=><li key={service.name}>{service.name}
          <span className={`pill ${service.status==="Operational"?"good":service.status==="Degraded performance"?"warn":service.status==="Unknown"?"":"bad"}`}>{service.status}</span>
        </li>)}</ul>
      </Panel>
    </>}
    <Dialog.Root open={!!shown} onOpenChange={open=>{if(!open)setShown(null);}}>
      <Dialog.Portal><Dialog.Overlay className="overlay"/>
        <Dialog.Content className="dialog dialog-detail" onCloseAutoFocus={event=>{event.preventDefault();from.current?.focus();}}>
          <div className="card-head"><Dialog.Title>Request details</Dialog.Title><Dialog.Close type="button" className="icon-button" aria-label="Close request details"><X size={18}/></Dialog.Close></div>
          <Dialog.Description className="muted">Sample request metadata only. No headers, credentials, or payloads are shown.</Dialog.Description>
          {shown&&<dl className="hook-facts">
            <div><dt>Request ID</dt><dd><code>{shown.id}</code></dd></div><div><dt>Environment</dt><dd>{pageEnv}</dd></div>
            <div><dt>Method</dt><dd>{shown.method}</dd></div><div><dt>Status</dt><dd><Status code={shown.status}/></dd></div>
            <div><dt>Response time</dt><dd>{shown.ms} ms</dd></div><div><dt>Timestamp</dt><dd>{fmtTime(shown.time)}</dd></div>
            <div><dt>Endpoint</dt><dd><code>{shown.path}</code></dd></div>
          </dl>}
          <More href="/logs/">Open request logs</More><NotificationSlot/>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}

function Status({code}:{code:number}) {
  return <span className={`pill ${code<400?"good":code===429?"warn":"bad"}`}>{code} {reason[code]}</span>;
}

function change(value:number,old:number,unit:string,percent=false) {
  if(percent&&!old)return null;
  const difference=percent?(value-old)/old*100:value-old;
  return {text:`${difference>0?"+":""}${difference.toFixed(unit===" pp"?2:unit===" ms"?0:1)}${unit}`,difference};
}
function Metrics({data}:{data:OverviewData}){
  const {current,previous}=data;
  const rate=current.requests?100*current.success/current.requests:null, oldRate=previous.requests?100*previous.success/previous.requests:null;
  const failures=current.client+current.server, oldFailures=previous.client+previous.server;
  const cards=[
    {label:"API requests",value:fmt(current.requests),trend:change(current.requests,previous.requests,"%",true),desc:"Across the selected period",href:"/usage/",Icon:Activity,lower:false},
    {label:"Success rate",value:rate===null?"—":`${rate.toFixed(2)}%`,trend:rate!==null&&oldRate!==null?change(rate,oldRate," pp"):null,desc:"Successful API requests",href:"/logs/",Icon:CheckCircle2,lower:false},
    {label:"Average latency",value:current.average===null?"—":`${Math.round(current.average)} ms`,trend:current.average!==null&&previous.average!==null?change(current.average,previous.average," ms"):null,desc:"Average response time",href:"/usage/",Icon:Clock,lower:true},
    {label:"Failed requests",value:fmt(failures),trend:change(failures,oldFailures,"%",true),desc:"Client and server errors",href:"/errors/",Icon:AlertCircle,lower:true},
  ];
  return <div className="ov-metrics" aria-label="Integration metrics">{cards.map(({label,value,trend,desc,href,Icon,lower})=><Link className="panel ov-metric" href={href} key={label}>
    <div className="ov-metric-label"><span>{label}</span><span className="ov-icon"><Icon size={16} aria-hidden="true"/></span></div>
    <strong className="ov-metric-value">{value}</strong><small className="muted">{desc}</small>
    {trend&&current.requests>0&&<div className="ov-trend" title="Change compared to the previous period"><span className={`pill ${trend.difference===0?"":(lower?trend.difference<0:trend.difference>0)?"good":"warn"}`}>{trend.text}</span><small>vs previous period</small></div>}
  </Link>)}</div>;
}
function Analytics({data}:{data:OverviewData}){
  const [chart,setChart]=useState("requests");
  const {current}=data;
  const series=data.days.map(row=>({...row,label:dateLabel(row.date),successful:row.requests-row.client-row.server,failed:row.client+row.server}));
  const breakdown=[
    {name:"2xx Successful",count:current.success,color:"#15803d"},
    {name:"4xx Client errors",count:current.client,color:"#d97706"},
    {name:"5xx Server errors",count:current.server,color:"#b91c1c"},
  ];
  return <div className="ov-analytics">
    <Panel title="API activity" action={<label className="ov-chart-label"><span className="sr-only">Show chart</span>
      <select aria-label="Show chart" value={chart} onChange={e=>setChart(e.target.value)}><option value="requests">Requests</option><option value="errors">Errors</option></select>
    </label>}>
      <div className="ov-chart-summary"><strong>{fmt(chart==="errors"?current.client+current.server:current.requests)}</strong><span className="muted">{chart==="errors"?"failed requests":"sample requests"}</span></div>
      {series.length?<div className="ov-line" role="group" aria-label={chart==="requests"?"Successful and failed requests by date":"Client and server errors by date"}>
        <ResponsiveContainer width="100%" height="100%" minWidth={1}><LineChart data={series} margin={{top:8,right:11,left:0,bottom:1}} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="#e5e7eb" strokeDasharray="3 4"/>
          <XAxis dataKey="label" tick={{fontSize:11,fill:"#6b7280"}} tickLine={false} axisLine={false} minTickGap={19}/>
          <YAxis allowDecimals={false} tick={{fontSize:11,fill:"#6b7280"}} tickLine={false} axisLine={false} width={41} tickFormatter={value=>value>=1000?`${value/1000}k`:String(value)}/>
          <Tooltip formatter={value=>fmt(Number(value))} contentStyle={{borderRadius:8,borderColor:"#e5e7eb"}}/>
          {chart==="requests"?<>
            <Line type="monotone" dataKey="successful" name="Successful" stroke="#4f46e5" strokeWidth={2.2} dot={series.length<2} activeDot={{r:4}} isAnimationActive={false}/>
            <Line type="monotone" dataKey="failed" name="Failed" stroke="#b91c1c" strokeWidth={2} dot={series.length<2} activeDot={{r:4}} isAnimationActive={false}/>
          </>:<>
            <Line type="monotone" dataKey="client" name="Client errors" stroke="#d97706" strokeWidth={2} dot={series.length<2} isAnimationActive={false}/>
            <Line type="monotone" dataKey="server" name="Server errors" stroke="#b91c1c" strokeWidth={2} dot={series.length<2} isAnimationActive={false}/>
          </>}
        </LineChart></ResponsiveContainer>
      </div>:<p className="state">No API activity in this sample date range.</p>}
      <div className="ov-chart-end"><div className="inline">
        <span><i style={{background:chart==="requests"?"#4f46e5":"#d97706"}}/>{chart==="requests"?"Successful":"Client errors"}</span>
        <span><i style={{background:"#b91c1c"}}/>{chart==="requests"?"Failed":"Server errors"}</span>
      </div><More href="/logs/">View request logs</More></div>
    </Panel>
    <Panel title="Response status">
      <div className="ov-donut">
        {current.requests>0?<ResponsiveContainer width="100%" height="100%" minWidth={1}><PieChart accessibilityLayer>
          <Pie data={breakdown} dataKey="count" nameKey="name" innerRadius="69%" outerRadius="90%" stroke="none" isAnimationActive={false}>
            {breakdown.map(row=><Cell key={row.name} fill={row.color}/>)}
          </Pie><Tooltip formatter={value=>fmt(Number(value))}/></PieChart></ResponsiveContainer>:<div className="ov-empty-ring" aria-hidden="true"/>}
        <div className="ov-donut-label"><strong>{fmt(current.requests)}</strong><small>Requests</small></div>
      </div>
      <ul className="ov-breakdown">{breakdown.map(row=><li key={row.name}><span><i style={{background:row.color}}/>{row.name}</span>
        <strong>{fmt(row.count)}</strong><small>{current.requests?(100*row.count/current.requests).toFixed(2)+"%":"—"}</small></li>)}</ul>
    </Panel>
  </div>;
}
function Checklist({env,setup,dismiss}:{env:Environment;setup:number;dismiss:()=>void}) {
  const count=env==="test"?Math.max(0,Math.min(steps.length,setup)):0;
  const completed=(id:string)=>steps.findIndex(step=>step.id===id)<count;
  const next=steps.find(step=>!completed(step.id));
  return <Panel title="Getting started" action={<span className={`pill ${count===4?"good":"warn"}`}>{count} of 4 completed</span>}>
    <p className="muted">{env==="test"?"Complete these steps to try an integration in Test mode.":"Setup is tracked in the Test workspace, not in the Live sample snapshot."}</p>
    <progress className="ov-progress" value={count} max={4} aria-label="Integration checklist progress"/>
    <ul className="ov-checklist">{steps.map(step=><li key={step.id}>
      <span className={`pill ov-step ${completed(step.id)?"good":""}`}>{completed(step.id)?<Check size={15} aria-label="Completed"/>:<span aria-label="Pending">○</span>}</span>
      <span><strong>{step.title}</strong><small>{step.description}</small></span>
      <Link className="text-link ov-more" href={step.href}>{step.action}<ChevronRight size={14} aria-hidden="true"/></Link>
    </li>)}</ul>
    {next&&env==="test"?<Link className="secondary" href={next.href}>Continue setup <ArrowRight size={14}/></Link>:
      count===4?<button type="button" className="secondary" onClick={dismiss}>Dismiss completed checklist</button>:null}
  </Panel>;
}
function Usage({data}:{data:OverviewData["usage"]}){
  const percent=data.used*100/data.limit, remaining=Math.max(0,data.limit-data.used);
  return <Panel title="API usage" action={<More href="/usage/">View usage</More>}>
    <div className="ov-usage-title"><div><strong>{fmt(data.used)} <span>/ {fmt(data.limit)} requests</span></strong><p className="muted">Sample usage period · {dateLabel(data.start)} to {dateLabel(data.end)}</p></div>
      <span className={`pill ${percent>=100?"bad":percent>=80?"warn":""}`}>{percent.toFixed(1)}% used</span></div>
    <progress className="ov-progress" value={Math.min(data.used,data.limit)} max={data.limit} aria-label="Sample API usage"/>
    <p className={percent>=80?"ov-usage-warning":"muted"}>{fmt(remaining)} requests remaining · Sample reset {dateLabel(data.reset)}. {percent>=100?"Sample limit reached.":percent>=80?"Approaching sample limit.":""}</p>
  </Panel>;
}
