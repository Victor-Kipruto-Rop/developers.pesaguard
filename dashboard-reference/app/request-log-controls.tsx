"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Activity, CircleCheck, CircleAlert, Clock, Download, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { categories, dates, durations, errors, keys, logSource, methods, range, serialize,
 type Bucket, type Filter, type Field, type Format, type LogResult, type PageRequest } from "../lib/request-logs";
import { saveLogFile, time } from "./request-log-detail";
import { NotificationSlot, useNotification } from "./notifications";

export const num=(n:number)=>new Intl.NumberFormat("en-KE").format(n);
export const dateInput=(n:number)=>new Date(n).toISOString().slice(0,10);
export function Filters({filters,set,now}:{filters:Filter;set:(f:Partial<Filter>)=>void;now:number}){
 const change=(key:Field,v:string)=>set(key==="date"?{date:v,bucket:"",...(v==="custom"?{from:filters.from||dateInput(now-6*86400000),to:filters.to||dateInput(now)}:{from:"",to:""})}:{[key]:v});
 const array=(v:readonly string[])=>Object.fromEntries(v.map(x=>[x,x]));
 const field=(label:string,key:Field,opts:Record<string,string>)=><label>{label}<select aria-label={label} value={filters[key]||""} onChange={e=>change(key,e.target.value)}>{Object.entries(opts).map(([v,title])=><option key={v} value={v}>{title}</option>)}</select></label>;
 return <div className="rl-filter-grid">
  {field("Date range","date",dates)}
  {field("HTTP method","method",{"":"All methods",...array(methods)})}
  <label>Response status<select aria-label="Response status" value={/^\d{3}$/.test(filters.status)?"specific":filters.status} onChange={e=>change("status",e.target.value)}>
   <option value="">All statuses</option><option value="failed">All failures (4xx / 5xx)</option><option value="2xx">2xx · Successful</option><option value="3xx">3xx · Redirection</option><option value="4xx">4xx · Client errors</option><option value="5xx">5xx · Server errors</option><option value="specific">Specific status code</option>
  </select></label>
  {field("API endpoint","category",{"":"All endpoints",...array(categories)})}
  {field("Response time","duration",{"":"All durations",...durations})}
  {field("API key","key",{"":"All API keys",...array(keys)})}
  {(filters.status==="specific"||/^\d{3}$/.test(filters.status))&&<label>Specific status code<select aria-label="Specific status code" value={filters.status==="specific"?"":filters.status} onChange={e=>change("status",e.target.value||"specific")}>
   <option value="">Choose a code</option>{[200,201,204,304,...Object.keys(errors).map(Number)].map(code=><option key={code}>{code}</option>)}
  </select></label>}
  {filters.date==="custom"&&<><label>From (UTC)<input type="date" value={filters.from} onChange={e=>set({from:e.target.value,bucket:""})}/></label>
   <label>Through (UTC)<input type="date" value={filters.to} min={filters.from||undefined} onChange={e=>set({to:e.target.value,bucket:""})}/></label></>}
 </div>;
}
export function Metrics({data,loading}:{data?:LogResult;loading:boolean}){
 return <div className="rl-metrics" aria-label="Request summary">
  {([{title:"Total requests",field:"total",icon:Activity},{title:"Successful requests",field:"success",icon:CircleCheck},
   {title:"Failed requests",field:"failed",icon:CircleAlert},{title:"Average response time",field:"average",icon:Clock}] as const).map(({title,field,icon:Icon})=>{
   const value=data?.[field], previous=data?.trend?.[field], delta=value!==undefined&&previous!==undefined?value-previous:null;
   return <section key={field} className="panel rl-metric"><div><span>{title}</span><Icon size={16} aria-hidden="true"/></div>
    {loading?<span className="rl-skeleton"/>:<strong>{value===undefined?"–":num(value)+(field==="average"?" ms":"")}</strong>}
    <small className={delta&&((field==="failed"||field==="average")?delta>0:delta<0)?"rl-trend-warn":"muted"}>{delta===null?"Selected period":(delta>0?"+":delta<0?"−":"")+num(Math.abs(delta))+(field==="average"?" ms":"")+" vs. prior period"}</small>
   </section>;
  })}
 </div>;
}
const intervals:Record<number,string>={0:"Automatic",300000:"5 minutes",3600000:"1 hour",21600000:"6 hours",86400000:"1 day",604800000:"1 week"};
const series=[["success","Successful"],["redirect","Redirects"],["client","Client errors"],["server","Server errors"]] as const;
export function Chart({data,loading,interval,setInterval,bucket,onBucket}:{data?:LogResult;loading:boolean;interval:number;setInterval:(n:number)=>void;bucket:string;onBucket:(v:string)=>void}){
 const values=data?.buckets??[];
 const total=(b:Bucket)=>b.success+b.redirect+b.client+b.server;
 const max=Math.max(1,...values.map(total));
 const maxTick=Math.ceil(max/(max>1000?500:max>100?50:1))*(max>1000?500:max>100?50:1);
 const ticks=[maxTick,Math.round(maxTick/2),0];
 const tickDate=(i:number)=>new Intl.DateTimeFormat("en-GB",values.at(-1)!.end-values[0].start>172800000?
  {month:"short",day:"numeric",timeZone:"UTC"}:{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}).format(values[i].start);
 return <section className="panel rl-chart" aria-labelledby="rl-chart-title">
  <div className="card-head"><div><h2 id="rl-chart-title">Request activity</h2><p className="muted">Select a time bar to filter the table.</p></div>
   <label><span className="sr-only">Chart interval</span><select value={interval} onChange={e=>setInterval(Number(e.target.value))}>{Object.entries(intervals).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
  </div>
  {values.length>1&&interval>0&&interval<values[1].start-values[0].start&&<p className="muted">A wider interval is used to keep this date range readable.</p>}
  {loading?<div className="rl-chart-skeleton rl-skeleton" role="status" aria-label="Loading request activity"/>:!values.length?<p className="state">No activity for this date range.</p>:
    <><div className="rl-graph"><div className="rl-axis" aria-hidden="true">{ticks.map((t,i)=><span key={i}>{num(t)}</span>)}</div>
     <div className="rl-plot" aria-label="Request volume by interval">
      <div className="rl-gridlines" aria-hidden="true"><i/><i/><i/></div>
      {values.map((b,i)=>{
       const key=b.start+":"+b.end, desc=series.map(([k,label])=>label+": "+num(b[k])).join(", ");
       return <button type="button" className={"rl-bar"+(bucket===key?" chosen":"")} key={key} aria-pressed={bucket===key} aria-label={`Filter interval ${i+1}: ${time(b.start)}. ${desc}`} onClick={()=>onBucket(bucket===key?"":key)}>
        <span className={"rl-stack"+(!total(b)?" is-empty":"")} style={{height:`${Math.max(1,total(b)/maxTick*100)}%`}}>{series.map(([k])=>b[k]>0&&<i key={k} className={"rl-series-"+k} style={{flex:b[k]}}/>)}</span>
        <span className="rl-chart-tip" aria-hidden="true"><strong>{tickDate(i)} UTC</strong>{series.map(([k,label])=><span key={k}>{label} <b>{num(b[k])}</b></span>)}</span>
       </button>;
      })}
     </div>
    </div><div className="rl-x-axis" aria-hidden="true">{[...new Set([0,Math.floor((values.length-1)/2),values.length-1])].map(i=><span key={i}>{tickDate(i)}</span>)}</div></>}
  <div className="rl-legend">{series.map(([k,label])=><span key={k}><i className={"rl-series-"+k}/>{label}</span>)}</div>
 </section>;
}
type ExportScope="page"|"filtered"|"range";
export function ExportLogs({request,close,restore}:{request:PageRequest;close:()=>void;restore:()=>void}){
 const notify=useNotification(),[format,setFormat]=useState<Format>("csv"),[scope,setScope]=useState<ExportScope>("filtered");
 const [from,setFrom]=useState(dateInput(request.clock-6*86400000)),[to,setTo]=useState(dateInput(request.clock)),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 const bounds=useMemo(()=>range({...request.filters,date:"custom",from,to},request.clock),[from,to,request.filters,request.clock]);
 const valid=bounds[0]<=bounds[1];
 const count=useMemo(()=>logSource.count(request,scope,valid?bounds:undefined),[request,scope,valid,bounds]);
 async function run(){
  if(pending.current||!count)return;
  const ctl=new AbortController();pending.current=ctl;setBusy(true);
  try{
   const rows=await logSource.export(request,scope,valid?bounds:undefined,ctl.signal);
   if(ctl.signal.aborted)return;
   saveLogFile(serialize(rows,format),`pesaguard-${request.scope.env}-sample-request-logs.${format}`,format==="csv"?"text/csv":format==="jsonl"?"application/x-ndjson":"application/json");
   notify("success",`${num(rows.length)} sanitized request logs exported.`);close();
  }catch{if(!ctl.signal.aborted)notify("error","Unable to export request logs.");}
  finally{pending.current=null;if(!ctl.signal.aborted)setBusy(false);}
 }
 return <Dialog.Root open onOpenChange={open=>{if(!open)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/>
  <Dialog.Content className="dialog rl-export" onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
   <div className="card-head"><Dialog.Title>Export logs</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close export"><X size={19}/></Dialog.Close></div>
   <Dialog.Description className="muted">Downloads include sample request metadata only, without headers, payloads, cookies, or credentials.</Dialog.Description>
   <form className="form" onSubmit={e=>{e.preventDefault();void run();}}>
    <label>File format<select disabled={busy} value={format} onChange={e=>setFormat(e.target.value as Format)}><option value="csv">CSV</option><option value="json">JSON</option><option value="jsonl">JSONL</option></select></label>
    <label>Records<select value={scope} disabled={busy} onChange={e=>setScope(e.target.value as ExportScope)}><option value="page">Current page</option><option value="filtered">All filtered results</option><option value="range">Selected date range</option></select></label>
    {scope==="range"&&<div className="rl-range"><label>Export from (UTC)<input type="date" required value={from} disabled={busy} onChange={e=>setFrom(e.target.value)}/></label><label>Export through (UTC)<input type="date" required min={from} value={to} disabled={busy} onChange={e=>setTo(e.target.value)}/></label></div>}
    <p role="status">{busy?"Preparing sanitized export…":num(count)+" estimated records"}</p>
    <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button className="primary" type="submit" disabled={!count||busy}><Download size={15}/> {busy?"Exporting…":"Export logs"}</button></div>
   </form><NotificationSlot/>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
