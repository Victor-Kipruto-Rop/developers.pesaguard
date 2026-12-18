"use client";

import { ResourceLink } from "./resource-link";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowDown, ArrowLeftRight, ArrowUp, ChevronLeft, ChevronRight, Download, Ellipsis, Filter, Gauge, Info, Plus, RefreshCw, Search, Webhook, X } from "lucide-react";
import Link from "next/link";
import { useEffect,useMemo,useRef,useState,type ReactNode } from "react";
import { activeBounds,bytes,credentials,endpoints,granularity,methods,q0,readFilters,requestHref,statuses,usageSource,type Filters,type Interval,type Query,type Usage,type UsageRow } from "../lib/usage";
import { alertResources,alertsSource,thresholdLabel,windows,type Alert,type AlertInput } from "../lib/usage-alerts";
import type { Scope } from "../lib/request-logs";
import { NotificationSlot,useNotification } from "./notifications";
import { dateInput,num } from "./request-log-controls";
import { time } from "./request-log-detail";
import { AlertConfirm,AlertEditor,DateField,DatesCustom,DetailUsage,ExportUsage,dateSpan,delta,pct,quotaValue,ratio,type Selection } from "./usage-dialogs";
import { UsagePlot,colors,type PlotSeries } from "./usage-chart";
import "./usage.css";

const usageSeries:PlotSeries[]=[
 {key:"requests",label:"All requests",color:colors.indigo,kind:"area"},{key:"success",label:"Successful",color:colors.green},
 {key:"fail",label:"Failed",color:colors.red},{key:"limited",label:"HTTP 429",color:colors.amber},{key:"previous",label:"Previous period",color:colors.grey,dashed:true},
];
const webhookSeries:PlotSeries[]=[
 {key:"attempts",label:"Delivery attempts",color:colors.indigo,kind:"area"},{key:"webOk",label:"Successful",color:colors.green},
 {key:"webFail",label:"Failed",color:colors.red},{key:"retry",label:"Retried",color:colors.amber},
];
const transferSeries:PlotSeries[]=[
 {key:"incoming",label:"Incoming payloads",color:colors.violet,kind:"bar",stack:"bytes"},{key:"outgoing",label:"Outgoing payloads",color:colors.indigo,kind:"bar",stack:"bytes"},
 {key:"previousBytes",label:"Previous period total",color:colors.grey,dashed:true},
];
function Panel({id,title,description,action,children}:{id:string;title:string;description?:string;action?:ReactNode;children:ReactNode}){
 return <section id={id} className="panel us-panel" aria-labelledby={id+"-heading"}>
  <div className="card-head us-section-head"><div><h2 id={id+"-heading"}>{title}</h2>{description&&<p className="muted">{description}</p>}</div>{action}</div>{children}
 </section>;
}
const SelectFilter=({title,value,options,change}:{title:string;value:string;options:readonly [string,string][];change:(v:string)=>void})=><label>{title}<select aria-label={title} value={value} onChange={e=>change(e.target.value)}>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>;
function FiltersGrid({filters,change}:{filters:Filters;change:(p:Partial<Filters>)=>void}){
 return <div className="rl-filter-grid us-filter-grid">
  <SelectFilter title="API key" value={filters.key} change={key=>change({key})} options={[["","All API keys"],...credentials.map(k=>[k[0],k[1]] as [string,string])]} />
  <SelectFilter title="Endpoint" value={filters.endpoint} change={endpoint=>change({endpoint})} options={[["","All endpoints"],...endpoints.map(r=>[r[0],r[3]] as [string,string])]} />
  <SelectFilter title="HTTP method" value={filters.method} change={method=>change({method})} options={[["","All methods"],...methods.map(m=>[m,m] as [string,string])]} />
  <SelectFilter title="Response status" value={filters.status} change={status=>change({status})} options={[["","All statuses"],...statuses.map(s=>[s,s==="429"?"429 · Rate limited":s] as [string,string])]} />
  <SelectFilter title="Resource type" value={filters.resource} change={resource=>change({resource})} options={[["","All activity"],["api","API traffic only"],["webhook","Traffic linked to webhooks"]]} />
 </div>;
}
function Mini({items}:{items:readonly [string,string][]}){
 return <div className="us-mini">{items.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>;
}
const keyColumns=["Name","Masked identifier","Requests","Successful","Failed","Average latency","Last used"] as const;
const routeColumns=["Method","Endpoint","Requests","Successful","Error rate","Avg latency","P95 latency","Payload data","HTTP 429"] as const;
const hookColumns=["Endpoint","Unique events","Delivery attempts","Successful","Failed","Retried","Avg response","Payload data"] as const;
function UsageInventory({type,rows,query,open}:{type:"key"|"endpoint"|"webhook";rows:UsageRow[];query:Query;open:(s:Selection,trigger?:HTMLElement)=>void}){
 const [sort,setSort]=useState({i:2,asc:false}),[page,setPage]=useState(1),[size,setSize]=useState(5),[local,setLocal]=useState("");
 const cols=type==="key"?keyColumns:type==="webhook"?hookColumns:routeColumns;
 const search=local.trim().toLowerCase();
 const transformed=rows.filter(r=>!search||`${r.name} ${r.identifier} ${r.method}`.toLowerCase().includes(search)).map(r=>{
  const key=()=>[r.name,r.identifier,r.requests,r.success,r.fail,r.latency,r.last??0] as const;
  const route=()=>[r.method,r.identifier,r.requests,r.success,r.requests?r.fail/r.requests:0,r.latency,r.p95,r.bytes,r.limited] as const;
  const hook=()=>[r.name,r.events,r.attempts,r.webOk,r.webFail,r.retry,r.webMs,r.webBytes] as const;
  return {r,values:type==="key"?key():type==="webhook"?hook():route()};
 }).sort((a,b)=>{
  const x=a.values[sort.i],y=b.values[sort.i];return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y)))*(sort.asc?1:-1)||a.r.id.localeCompare(b.r.id);
 });
 const current=Math.min(page,Math.max(1,Math.ceil(transformed.length/size))),visible=transformed.slice((current-1)*size,current*size);
 const links=(r:UsageRow)=>type==="webhook"?"/events/?"+new URLSearchParams({endpoint:r.id,date:query.filters.date==="30d"?"30d":"7d"}):requestHref(r,query.filters);
 const tableTitle=type==="key"?"API key usage table":type==="webhook"?"Webhook usage table":"Endpoint usage table";
 const focusRef=useRef<HTMLButtonElement|null>(null), moved=useRef(false);
 return <>
  {type!=="webhook"&&<label className="rl-search us-local-search"><Search size={15}/><span className="sr-only">{type==="key"?"Search by API key name":"Search endpoints"}</span>
   <input type="search" placeholder={type==="key"?"Search by API key name":"Search endpoints"} value={local} onChange={e=>{setLocal(e.target.value);setPage(1);}}/></label>}
  {!visible.length?<div className="rl-empty"><strong>No {type==="key"?"API key":type} usage matches this view.</strong>{local&&<button type="button" className="secondary" onClick={()=>setLocal("")}>Clear table search</button>}</div>:
   <div className="table-scroll keys-scroll us-table-scroll" role="region" aria-label={tableTitle} tabIndex={0}><table className="keys-table rl-table us-table">
     <thead><tr>{cols.map((name,i)=><th key={name} scope="col" aria-sort={sort.i===i?(sort.asc?"ascending":"descending"):"none"}>
      <button type="button" onClick={()=>{setSort({i,asc:sort.i===i?!sort.asc:true});setPage(1);}}>{name}{sort.i===i&&(sort.asc?<ArrowUp size={12}/>:<ArrowDown size={12}/>)}</button>
     </th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
     <tbody>{visible.map(({r})=>{
      const details=(content:ReactNode)=><button className="rl-row-link" type="button" aria-label={"View usage "+(type==="endpoint"?r.identifier:r.name)} onClick={e=>open({kind:type,row:r},e.currentTarget)}>{content}</button>;
      return <tr key={r.id}>
       {type==="key"?<><td>{details(<strong>{r.name}</strong>)}</td><td><code>{r.identifier}</code></td><td>{num(r.requests)}</td><td>{num(r.success)}</td><td>{num(r.fail)}</td><td>{r.latency} ms</td><td>{r.last?time(r.last):"—"}</td></>:
        type==="endpoint"?<><td><span className="rl-method">{r.method}</span></td><td>{details(<code>{r.identifier}</code>)}</td><td>{num(r.requests)}</td><td>{num(r.success)}</td><td>{ratio(r.fail,r.requests)}</td><td>{r.latency} ms</td><td>{r.p95} ms</td><td>{bytes(r.bytes)}</td><td>{num(r.limited)}</td></>:
        <><td>{details(<strong>{r.name}</strong>)}<small className="muted">{r.identifier}</small></td><td>{num(r.events)}</td><td>{num(r.attempts)}</td><td>{num(r.webOk)}</td><td>{num(r.webFail)}</td><td>{num(r.retry)}</td><td>{r.webMs} ms</td><td>{bytes(r.webBytes)}</td></>}
       <td><Dropdown.Root onOpenChange={v=>{if(v)moved.current=false;}}>
        <Dropdown.Trigger asChild><button type="button" className="icon-button key-action-trigger" aria-label={"Usage actions for "+r.name} onPointerDown={e=>{focusRef.current=e.currentTarget;}} onFocus={e=>{focusRef.current=e.currentTarget;}}><Ellipsis size={17}/></button></Dropdown.Trigger>
        <Dropdown.Portal><Dropdown.Content className="key-action-menu rl-menu" align="end" sideOffset={4} onCloseAutoFocus={e=>{if(moved.current)e.preventDefault();}}>
         <Dropdown.Item className="key-action-item" onSelect={()=>{moved.current=true;open({kind:type,row:r},focusRef.current??undefined);}}>View usage details</Dropdown.Item>
         <Dropdown.Item className="key-action-item" asChild><Link href={links(r)}>{type==="webhook"?"View delivery records":"View request logs"}</Link></Dropdown.Item>
        </Dropdown.Content></Dropdown.Portal>
       </Dropdown.Root></td>
      </tr>;
     })}</tbody></table></div>}
  <div className="rl-pager"><span>{num(transformed.length)} matching {type==="key"?"keys":"endpoints"}</span><div>
   <label>Rows per page <select value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1);}}>{[5,10,25].map(n=><option key={n}>{n}</option>)}</select></label>
   <button className="icon-button" type="button" aria-label="Previous page" disabled={current<=1} onClick={()=>setPage(current-1)}><ChevronLeft size={17}/></button>
   <span>Page {current} of {Math.max(1,Math.ceil(transformed.length/size))}</span>
   <button className="icon-button" type="button" aria-label="Next page" disabled={current*size>=transformed.length} onClick={()=>setPage(current+1)}><ChevronRight size={17}/></button>
  </div></div>
 </>;
}
function EndpointBreakdown({data,pick}:{data:Usage;pick:(label:string)=>void}){
 const biggest=Math.max(1,...data.categories.map(x=>x.requests));
 return <div className="us-horizontal">{[...data.categories].sort((a,b)=>b.requests-a.requests).map(r=><button key={r.id} type="button"
  onClick={()=>pick(r.name)} title={`${num(r.requests)} requests · ${ratio(r.requests,data.total.requests)} of total`}>
  <span>{r.name}</span><span className="us-rail"><i style={{width:(r.requests/biggest*100)+"%"}}/></span><code>{num(r.requests)}</code><small>{ratio(r.requests,data.total.requests)}</small>
 </button>)}</div>;
}
function MethodDonut({data,pick}:{data:Usage;pick:(method:string)=>void}){
 const swatches=[colors.indigo,colors.blue,colors.violet,colors.green,colors.amber];
 const perimeter=2*Math.PI*47,total=data.total.requests;
 let offset=0;
 return <div className="us-donut"><div className="us-donut-icon">
   <svg viewBox="0 0 128 128" role="img" aria-label={num(total)+" requests by HTTP method"}><circle cx="64" cy="64" r="47" stroke="#E5E7EB" strokeWidth="13" fill="none"/>
    {data.methods.map((row,i)=>{
      const len=total?row.requests/total*perimeter:0,at=offset;offset+=len;
      return <circle key={row.id} cx="64" cy="64" r="47" strokeWidth="13" fill="none" stroke={swatches[i%swatches.length]}
       transform="rotate(-90 64 64)" strokeDasharray={len+" "+(perimeter-len)} strokeDashoffset={-at}><title>{row.name}: {num(row.requests)} requests</title></circle>;
    })}</svg>
   <div><strong>{num(total)}</strong><small>requests</small></div>
  </div><div className="us-methods">{data.methods.map((row,i)=><button type="button" key={row.id} onClick={()=>pick(row.id)}><i style={{background:swatches[i%swatches.length]}}/><code>{row.name}</code>
   <span>{num(row.requests)}</span><small>{ratio(row.requests,total)}</small></button>)}</div></div>;
}
function AlertList({scope,manage}:{scope:Scope;manage:boolean}){
 const [state,setState]=useState(()=>manage?alertsSource.read(scope,manage):null),[editing,setEditing]=useState<Alert|"new"|null>(null);
 const [confirm,setConfirm]=useState<{rule:Alert;action:"enabled"|"disabled"|"deleted"}|null>(null),[evaluating,setEvaluating]=useState(false);
 const origin=useRef<HTMLElement|null>(null),main=useRef<HTMLButtonElement>(null),job=useRef<AbortController|null>(null),notify=useNotification();
 useEffect(()=>()=>job.current?.abort(),[]);
 const env=scope.env==="test"?"Test mode":"Live mode";
 const restore=()=>{if(origin.current?.isConnected)origin.current.focus();else main.current?.focus();};
 function save(input:AlertInput){
  const updated=alertsSource.save(scope,manage,input,editing==="new"?undefined:editing?.id);
  setState(updated);notify("success",editing==="new"?"Usage alert created.":"Usage alert updated.");setEditing(null);
 }
 function changeState(){
  if(!confirm)return;
  try{setState(alertsSource.change(scope,manage,confirm.rule.id,confirm.action));notify("success","Usage alert "+confirm.action+".");setConfirm(null);}
  catch(err){notify("error",err instanceof Error?err.message:"Unable to update this rule.");}
 }
 async function evaluate(){
  if(job.current)return;
  const ac=new AbortController();job.current=ac;setEvaluating(true);
  try{const result=await alertsSource.evaluate(scope,manage,ac.signal);setState(result);notify("success","Sample thresholds evaluated. No notifications sent.");}
  catch{if(!ac.signal.aborted)notify("error","Unable to evaluate sample thresholds.");}
  finally{job.current=null;if(!ac.signal.aborted)setEvaluating(false);}
 }
 return <Panel id="usage-alerts" title="Usage alerts" description="Receive notifications when your integration approaches configured usage limits."
  action={manage?<button type="button" ref={main} className="primary" onClick={e=>{origin.current=e.currentTarget;setEditing("new");}}><Plus size={15}/> Create alert</button>:null}>
  <p className="muted us-section-note">Sample rules only. Checking thresholds records local crossings without sending notifications.</p>
  {!manage||!state?<p className="state">Your role does not have usage alert management access.</p>:<>
   <div className="table-scroll us-table-scroll" role="region" aria-label="Usage alert rules" tabIndex={0}>
    <table className="keys-table rl-table us-table us-alert-table"><thead><tr>{["Alert","Resource","Threshold","Evaluation window","Channel","Status","Last triggered","Actions"].map(x=><th scope="col" key={x}>{x}</th>)}</tr></thead>
    <tbody>{state.rules.map(rule=><tr key={rule.id}><td><strong>{rule.name}</strong></td><td>{alertResources[rule.resource]}</td><td>{thresholdLabel(rule)}</td><td>{windows[rule.window]}</td>
     <td>{rule.channel==="email"?"Email":"In-app"}</td><td><span className={"pill "+(rule.enabled?"good":"")}>{rule.enabled?"Enabled":"Disabled"}</span></td>
     <td>{rule.lastTriggered?time(rule.lastTriggered):"—"}</td><td><div className="inline us-alert-actions">
      <button type="button" className="text-link" aria-label={"Edit "+rule.name} onClick={e=>{origin.current=e.currentTarget;setEditing(rule);}}>Edit</button>
      <button type="button" className="text-link" aria-label={(rule.enabled?"Disable ":"Enable ")+rule.name} onClick={e=>{origin.current=e.currentTarget;setConfirm({rule,action:rule.enabled?"disabled":"enabled"});}}>{rule.enabled?"Disable":"Enable"}</button>
      <button type="button" className="text-link us-danger" aria-label={"Delete "+rule.name} onClick={e=>{origin.current=e.currentTarget;setConfirm({rule,action:"deleted"});}}>Delete</button>
     </div></td></tr>)}</tbody></table>
   </div>{!state.rules.length&&<p className="state">No usage alerts configured.</p>}
   <button type="button" className="secondary us-evaluate" onClick={()=>void evaluate()} disabled={evaluating||!state.rules.length}>{evaluating?"Evaluating…":"Evaluate sample alerts"}</button>
  </>}
  {editing&&<AlertEditor alert={editing==="new"?undefined:editing} env={env} save={save} close={()=>setEditing(null)} restore={restore}/>}
  {confirm&&<AlertConfirm alert={confirm.rule} action={confirm.action} run={changeState} close={()=>setConfirm(null)} restore={restore}/>}
 </Panel>;
}
export function UsageView({scope,manage}:{scope:Scope;manage:boolean}){
 const [filters,setFilters]=useState<Filters>(q0),[search,setSearch]=useState(""),[interval,setInterval]=useState<Interval>("day"),[focus,setFocus]=useState("all"),[ready,setReady]=useState(false);
 const [details,setDetails]=useState<Selection|null>(null),[exp,setExp]=useState<{query:Query;kind?:string}|null>(null),[mobile,setMobile]=useState(false);
 const origin=useRef<HTMLElement|null>(null), expOrigin=useRef<HTMLElement|null>(null), input=useRef<HTMLInputElement>(null),notify=useNotification();
 useEffect(()=>{
  function read(){const url=new URLSearchParams(location.search),next=readFilters(url),i=url.get("interval");setFilters(next);setSearch(next.q);setInterval(i&&Object.hasOwn(granularity,i)?i as Interval:"day");}
  read();setReady(true);window.addEventListener("popstate",read);return()=>window.removeEventListener("popstate",read);
 },[]);
 useEffect(()=>{
  if(!ready)return;
  const t=window.setTimeout(()=>{const q=readFilters(new URLSearchParams({q:search})).q;if(q!==filters.q)setFilters(f=>({...f,q}));},230);
  return()=>window.clearTimeout(t);
 },[search,filters.q,ready]);
 useEffect(()=>{
  if(!ready)return;
  const url=new URL(location.href);
  for(const key of Object.keys(q0) as (keyof Filters)[]){if(filters[key]&&filters[key]!==q0[key])url.searchParams.set(key,filters[key]);else url.searchParams.delete(key);}
  if(interval!=="day")url.searchParams.set("interval",interval);else url.searchParams.delete("interval");
  if(url.href!==location.href)history.replaceState(history.state,"",url);
 },[filters,interval,ready]);
 const query=useMemo<Query>(()=>({scope,filters,interval}),[scope,filters,interval]);
 const usage=useQuery({queryKey:["usage-analytics",query],queryFn:({signal})=>usageSource.data(query,signal),enabled:ready,staleTime:30_000,retry:false});
 const d=usage.data, loading=!ready||usage.isPending, selected=activeBounds(filters), valid=selected[1]>selected[0];
 const change=(patch:Partial<Filters>)=>setFilters(f=>({...f,...patch}));
 const clear=()=>{setFilters(q0);setSearch("");};
 const changeInterval=(value:Interval)=>{setInterval(value);change({bucket:""});};
 const open=(s:Selection,el?:HTMLElement)=>{origin.current=el??(document.activeElement instanceof HTMLElement?document.activeElement:null);setDetails(s);};
 const env=scope.env==="test"?"Test mode":"Live mode (sample)";
 const chips:Partial<Record<keyof Filters,string>>={
  key:credentials.find(r=>r[0]===filters.key)?.[1],endpoint:endpoints.find(r=>r[0]===filters.endpoint)?.[3],
  method:filters.method,status:filters.status,resource:filters.resource==="api"?"API traffic only":filters.resource?"Traffic linked to webhooks":"",
  q:filters.q?"Search: "+filters.q:"",bucket:filters.bucket?"Interval: "+dateSpan(filters.bucket.split(":").map(Number) as [number,number]):"",
  date:filters.date!==q0.date?"Date: "+dateSpan(selected):"",
 };
 const active=Object.entries(chips).filter((p):p is [keyof Filters,string]=>!!p[1]);
 const summary=[
  ["API requests",d?.total.requests,d?.previous?.requests,Activity,"Compared to the prior date range"],
  ["Webhook deliveries",d?.total.attempts,d?.previous?.attempts,Webhook,"Total delivery attempts"],
  ["Data transferred",d?.total.bytes,d?.previous?.bytes,ArrowLeftRight,"Request and response payloads"],
  ["Rate-limited requests",d?.total.limited,d?.previous?.limited,Gauge,"Requests returning HTTP 429"],
 ] as const;
 const requestSeries=focus==="all"?usageSeries:usageSeries.filter(s=>s.key===focus||focus==="requests"&&s.key==="previous");
 const intervals=<SelectFilter title="Time granularity" value={interval} change={v=>changeInterval(v as Interval)} options={Object.entries(granularity)}/>;
 return <div className="rl-page us-page">
  <header className="keys-heading rl-heading"><div className="page-heading"><h1>Usage</h1><p>Monitor API consumption, track usage limits and understand how your applications interact with PesaGuard.</p></div>
   <div className="rl-actions us-header-actions"><DateField filters={filters} onChange={change}/>
    <button type="button" className="secondary" disabled={!ready||usage.isFetching} onClick={async()=>{const result=await usage.refetch();notify(result.isError?"error":"success",result.isError?"Unable to load usage data.":"Usage data refreshed.");}}><RefreshCw size={15}/> Refresh</button>
    <button type="button" className="primary" disabled={!d||!manage} title={!manage?"Export requires manage access":undefined} onClick={e=>{expOrigin.current=e.currentTarget;setExp({query});}}><Download size={15}/> Export usage</button>
   </div>
  </header>
  <div className="rl-context"><span className={"pill "+(scope.env==="test"?"warn":"rl-redirect")}>{env}</span><span>{scope.workspace} / {scope.project}</span>
   <span>Illustrative sample metrics and limits</span><span>{d?"Last updated "+time(d.updated):""}</span></div>
  <div className="us-filter-toolbar panel"><div className="rl-toolbar"><label className="rl-search"><Search size={16}/><span className="sr-only">Search usage</span>
   <input ref={input} type="search" placeholder="Search endpoints or API keys..." maxLength={90} value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <button type="button" className="secondary rl-mobile-filter" onClick={()=>setMobile(true)}><Filter size={15}/> Filters</button>
   <DatesCustom filters={filters} onChange={change}/></div>
   <div className="rl-desktop-filters"><FiltersGrid filters={filters} change={change}/></div>
   {active.length>0&&<div className="rl-chips">{active.map(([key,label])=><button key={key} aria-label={"Remove filter "+label} type="button" onClick={()=>{
    if(key==="q")setSearch("");change(key==="date"?{date:q0.date,from:"",to:"",bucket:""}:{[key]:""});
   }}>{label}<X size={13}/></button>)}<button type="button" className="text-link" onClick={clear}>Clear all filters</button></div>}
   {!valid&&<p role="alert" className="rl-invalid">Select a valid sample date range (UTC).</p>}
   <small className="muted">Analysis: {dateSpan(selected)}. Quotas and forecast always use the current sample usage period.</small>
  </div>
  <div className="rl-metrics" aria-label="Usage summary">{summary.map(([label,value,prev,Icon,note],i)=><section key={label} className="panel rl-metric">
   <div><span>{label}</span><Icon size={16}/></div>{loading?<span className="rl-skeleton"/>:<strong>{value===undefined?"—":i===2?bytes(value):num(value)}</strong>}
   <small className="muted">{delta(value??0,prev)&&value!==undefined?<b>{delta(value,prev)} </b>:null}{note}</small>
  </section>)}</div>
  {loading?<section className="panel us-panel" role="status" aria-label="Loading usage data"><div className="rl-chart-skeleton rl-skeleton"/><div className="rl-loading-table">{[1,2,3].map(n=><span key={n} className="rl-skeleton"/>)}</div></section>:
   usage.isError||!d?<section className="panel us-panel"><p role="alert" className="state">Unable to load usage data. <button type="button" className="text-link" onClick={()=>void usage.refetch()}>Retry</button></p>
    <p className="state">Usage limit information is currently unavailable.</p></section>:<>
   {(!d.total.requests&&valid)&&<div className="panel rl-empty"><strong>{d.coverage?"No usage data matches your filters.":"No API usage recorded yet."}</strong>
    {d.coverage?<button type="button" className="secondary" onClick={clear}>Clear filters</button>:<div className="inline"><Link className="primary" href="/playground/">Open API playground</Link><ResourceLink className="secondary" resource="quickstart">View integration guide</ResourceLink></div>}</div>}
   <Panel id="usage-quotas" title="Current usage" description="Track consumption against your configured usage limits."
    action={<span className="pill">Sample usage period</span>}>
    <div className="us-period muted">{dateSpan(d.period)} · Resets <time dateTime={new Date(d.period[1]).toISOString()}>{dateInput(d.period[1])} at 00:00 UTC</time></div>
    {d.limits.length?<ul className="us-quota">{d.limits.map(slot=>{
     const percent=slot.limit===null?null:slot.used/slot.limit*100,tone=percent===null||percent<75?"normal":percent<90?"warn":percent<100?"near":"over";
     return <li key={slot.id}><div><button className="text-link us-resource" type="button" onClick={e=>open({kind:"quota",row:slot},e.currentTarget)}>{slot.name}</button>
      <span className="us-info" title={slot.description} tabIndex={0} aria-label={slot.description}><Info size={14}/></span>
      <small className="muted">{slot.recurring?"Monthly quota":"Persistent resource limit"}</small></div>
      <div className="us-quota-numbers"><strong>{quotaValue(slot,slot.used)}</strong><span className="muted"> / {slot.limit===null?"Unlimited":quotaValue(slot,slot.limit)}</span>
       <small>{slot.limit===null?"No configured cap":quotaValue(slot,Math.max(0,slot.limit-slot.used))+" remaining"}</small></div>
      <div className="us-quota-indicator">{percent===null?<span className="pill">Unlimited</span>:<><div className={"us-rail "+tone} role="progressbar" aria-label={slot.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(percent))} aria-valuetext={pct(percent)+" used"}><i style={{width:Math.min(100,percent)+"%"}}/></div><strong>{pct(percent)}</strong></>}</div>
     </li>;
    })}</ul>:<p className="state">Usage limit information is currently unavailable.</p>}
   </Panel>
   <Panel id="request-volume" title="API request volume" description="Compare against the preceding range. Select an interval to update the breakdowns."
    action={<div className="us-chart-controls">{intervals}<SelectFilter title="Request series" value={focus} change={setFocus} options={[["all","All series"],["requests","All requests"],["success","Successful requests"],["fail","Failed requests"],["limited","Rate-limited requests"]]}/></div>}>
    {interval==="hour"&&d.points[0]&&d.points[0].end-d.points[0].start>3600000&&<p className="muted us-section-note">This date range is too long for a compact hourly chart. The chart uses wider intervals.</p>}
    <UsagePlot key={focus} ariaLabel="API request volume" items={d.points} series={requestSeries} pick={bucket=>change({bucket})} bucket={filters.bucket}/>
   </Panel>
   <div className="us-two">
    <Panel id="usage-by-category" title="Usage by endpoint" action={<a className="text-link" href="#endpoint-usage">View endpoint breakdown</a>}>
     {d.categories.length?<EndpointBreakdown data={d} pick={category=>{setSearch(search===category?"":category);}}/>:<p className="state">No endpoint activity for this selection.</p>}
    </Panel>
    <Panel id="usage-by-method" title="Usage by HTTP method">
     {d.methods.length?<MethodDonut data={d} pick={method=>change({method:filters.method===method?"":method})}/>:<p className="state">No method activity for this selection.</p>}
    </Panel>
   </div>
   <Panel id="rate-limits" title="Rate limits" description="Monitor sample throughput against read-only policies. Peaks are the busiest sample minute in each plotted interval.">
    <Mini items={[["Configured limit",d.ratePolicies[0].limit+" requests/min"],["Latest sample throughput",d.rate.length?d.rate.at(-1)!.latest+" requests/min":"—"],
     ["Peak throughput",d.rate.length?num(Math.max(...d.rate.map(p=>p.peak)))+" requests/min":"—"]]}/>
    <UsagePlot items={d.rate} ariaLabel="Rate limit monitoring" height={185} limit={{value:d.ratePolicies[0].limit,label:"Core API / minute"}}
     series={[{key:"latest",label:"Latest sample minute",color:colors.indigo},{key:"peak",label:"Peak minute",color:colors.blue,kind:"area"},{key:"limited",label:"HTTP 429 count",color:colors.red,kind:"bar"}]}/>
    <div className="table-scroll us-table-scroll" role="region" aria-label="Rate limit policies" tabIndex={0}><table className="rl-table us-table us-policy">
     <thead><tr>{["Resource","Scope","Limit","Window","Sample peak","Status"].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
     <tbody>{d.ratePolicies.map(p=><tr key={p.name}><td><strong>{p.name}</strong></td><td>{p.scope}</td><td>{p.limit} requests</td><td>{p.name.endsWith("burst")?"1 second":"1 minute"}</td>
      <td>{d.total.requests?num(p.observed):"—"}</td><td><span className={"pill "+(!d.total.requests?"":p.observed>=p.limit?"warn":"good")}>{!d.total.requests?"No observations":p.observed>=p.limit?"At or above limit":"Within limit"}</span></td></tr>)}</tbody>
    </table></div>
    <p className="muted us-section-note">Sample counters reset at the start of their next window. After HTTP 429, check the response’s <code>Retry-After</code> header where present. <Link className="text-link" href={requestHref(undefined,{...filters,status:"429"})}>View sample HTTP 429 logs</Link>{" · "}<ResourceLink className="text-link" resource="rateLimits">API rate-limit documentation</ResourceLink></p>
   </Panel>
   <Panel id="api-key-usage" title="Usage by API key" description="Understand which credentials generate traffic. Identifiers are masked.">
    <UsageInventory type="key" rows={d.keys} query={query} open={open}/>
   </Panel>
   <Panel id="endpoint-usage" title="Endpoint usage" description="Dynamic identifiers are grouped under route templates. These are illustrative routes, not verified production contracts.">
    <UsageInventory type="endpoint" rows={d.routes} query={query} open={open}/>
   </Panel>
   <Panel id="webhook-usage" title="Webhook usage" description="Unique events and delivery attempts are separate. Attempts include retries and are attributed to their source request."
    action={<div className="inline"><Link href="/webhooks/" className="text-link">Webhooks</Link><Link href="/events/" className="text-link">Events</Link></div>}>
    {filters.resource==="api"?<p className="state">Webhook metrics are excluded by the API-only filter.</p>:<>
    <Mini items={[["Events generated",num(d.total.events)],["Delivery attempts",num(d.total.attempts)],["Successful deliveries",num(d.total.webOk)],["Retried delivery attempts",num(d.total.retry)]]}/>
    <UsagePlot items={d.rate} ariaLabel="Webhook delivery volume" height={190} series={webhookSeries}/>
    <UsageInventory type="webhook" rows={d.hooks} query={query} open={open}/></>}
   </Panel>
   <Panel id="transfer-usage" title="Data transfer" description="Request and response payload sizes only. Network and transport overhead is not measured."
    action={<SelectFilter title="Transfer granularity" value={interval} change={v=>changeInterval(v as Interval)} options={Object.entries(granularity)}/>}>
    <Mini items={[["Total transferred",bytes(d.total.bytes)],["Incoming request data",bytes(d.total.incoming)],["Outgoing response data",bytes(d.total.outgoing)]]}/>
    <UsagePlot items={d.reportPoints} ariaLabel="Incoming and outgoing payload data"
      height={200} series={transferSeries} metric={bytes}/>
    <div className="us-transfer-breakdown"><h3>Payload data by endpoint</h3>{[...d.routes].sort((a,b)=>b.bytes-a.bytes).map(r=><div key={r.id}><code>{r.identifier}</code><strong>{bytes(r.bytes)}</strong></div>)}
     {!d.routes.length&&<p className="muted">No payload data for this selection.</p>}</div>
   </Panel>
   <Panel id="usage-forecast" title="Usage forecast" description="Forecasts are estimates based on recent usage patterns and may change.">
    {d.forecast?<><Mini items={[["Current period API usage",num(d.forecast.current)],["Average daily consumption",num(Math.round(d.forecast.daily))],
     ["Estimated end-of-period usage",num(d.forecast.projected)],["Configured monthly limit",num(d.forecast.limit)],["Projected usage",ratio(d.forecast.projected,d.forecast.limit)]]}/>
     {d.forecast.projected>d.forecast.limit&&<p className="us-warning"><Info size={15}/> The current pace is projected to exceed the sample monthly API quota.</p>}
     <UsagePlot items={d.forecast.points} ariaLabel="Usage forecast" height={190} limit={{value:d.forecast.limit,label:"Monthly API quota"}}
      series={[{key:"actual",label:"Actual cumulative",color:colors.indigo,kind:"area"},{key:"projected",label:"Projected cumulative",color:colors.violet,dashed:true}]}/>
     <p className="muted us-section-note">Projection = current usage plus the last seven sample days’ daily average multiplied by time remaining in the period.</p>
    </>:<p className="state">Not enough usage data to generate a forecast.</p>}
   </Panel>
   <AlertList scope={scope} manage={manage}/>
  </>}
  <Dialog.Root open={mobile} onOpenChange={setMobile}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail rl-filter-drawer">
   <div className="card-head"><Dialog.Title>Filter usage</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close filters"><X size={18}/></Dialog.Close></div>
   <Dialog.Description className="muted">Filters apply to analytical usage. Workspace and environment follow the sidebar selection.</Dialog.Description>
   <FiltersGrid filters={filters} change={change}/><div className="inline"><button className="secondary" type="button" onClick={clear}>Clear filters</button><Dialog.Close className="primary">Show results</Dialog.Close></div><NotificationSlot/>
  </Dialog.Content></Dialog.Portal></Dialog.Root>
  {details&&<DetailUsage selected={details} query={query} allowed={manage} close={()=>setDetails(null)} restore={()=>origin.current?.isConnected?origin.current.focus():input.current?.focus()}
   exportReport={(query,kind)=>{expOrigin.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setExp({query,kind});}}/>}
  {exp&&<ExportUsage query={exp.query} resource={exp.kind} allowed={manage} close={()=>setExp(null)} restore={()=>expOrigin.current?.focus()}/>}
 </div>;
}
