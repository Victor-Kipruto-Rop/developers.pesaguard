"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Activity, Check, ChevronDown, CircleCheck, CircleX, Clock, Download, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { dates,eventBounds,eventSource,groups,sources,states,types,typeValues,
 type Category,type Endpoint,type ExportSelection,type Filters,type Query,type Result,type Summary,type Tick } from "../lib/events-monitor";
import type { Format } from "../lib/request-logs";
import { dateInput,num } from "./request-log-controls";
import { saveLogFile,time } from "./request-log-detail";
import { NotificationSlot,useNotification } from "./notifications";

function TypePicker({value,onChange,category,available}:{value:string;onChange:(value:string)=>void;category:string;available:Category[]}){
 const [search,searchFor]=useState(""),input=useRef<HTMLInputElement>(null),host=useRef<HTMLDivElement>(null);
 const current=typeValues(value);
 const shown=types.filter(t=>available.includes(t.group)&&(!category||t.group===category)&&t.name.toLowerCase().includes(search.trim().toLowerCase()));
 return <div ref={host}><Dropdown.Root modal={false} onOpenChange={open=>{if(!open)searchFor("");else requestAnimationFrame(()=>input.current?.focus());}}>
  <Dropdown.Trigger asChild><button type="button" className="secondary ev-type-trigger" aria-label="Event types">{current.length?current.length+" selected":"All event types"} <ChevronDown size={14}/></button></Dropdown.Trigger>
  <Dropdown.Portal container={host.current}><Dropdown.Content className="key-action-menu ev-type-menu" sideOffset={4} align="start" collisionPadding={10}
   aria-label="Choose event types">
   <label className="rl-search"><Search size={15}/><span className="sr-only">Search event types</span><input ref={input} placeholder="Search event types" value={search} onChange={e=>searchFor(e.target.value)}
    onKeyDown={e=>{if(!["Escape","ArrowDown","ArrowUp","Tab"].includes(e.key))e.stopPropagation();}}/></label>
   <div className="ev-type-list">
    {groups.filter(group=>shown.some(t=>t.group===group)).map(group=><Dropdown.Group key={group}>
     <Dropdown.Label>{group}</Dropdown.Label>
     {shown.filter(t=>t.group===group).map(t=><Dropdown.CheckboxItem className="key-action-item" key={t.name} checked={current.includes(t.name)}
      onSelect={e=>e.preventDefault()} onCheckedChange={checked=>onChange((checked?[...current,t.name]:current.filter(s=>s!==t.name)).sort().join(","))}>
      <span className="ev-checkbox"><Dropdown.ItemIndicator><Check size={13}/></Dropdown.ItemIndicator></span><code>{t.name}</code>
     </Dropdown.CheckboxItem>)}
    </Dropdown.Group>)}
    {!shown.length&&<p className="state">No event types match.</p>}
   </div>
  </Dropdown.Content></Dropdown.Portal>
 </Dropdown.Root></div>;
}
export function EventFilters({filters,set,clock,endpoints,includeOperational}:{filters:Filters;set:(f:Partial<Filters>)=>void;clock:number;endpoints:Endpoint[];includeOperational:boolean}){
 const available=includeOperational?groups:groups.filter(group=>group!=="Webhooks"&&group!=="Security");
 const select=(title:string,key:keyof Filters,choices:readonly [string,string][])=><label>{title}<select aria-label={title} value={filters[key]}
  onChange={e=>{
   const v=e.target.value;
   if(key==="date")set(v==="custom"?{date:v,from:filters.from||dateInput(clock-6*86400000),to:filters.to||dateInput(clock),bucket:""}:{date:v,from:"",to:"",bucket:""});
   else if(key==="category")set({category:v,type:typeValues(filters.type).filter(name=>!v||types.find(t=>t.name===name)?.group===v).join(",")});
   else set({[key]:v});
  }}>{choices.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>;
 const options=(first:string,values:readonly string[]):[string,string][]=>[["",first],...values.map(v=>[v,v] as [string,string])];
 return <div className="rl-filter-grid">
  {select("Date range","date",Object.entries(dates))}
  {select("Event category","category",options("All categories",available))}
  <div className="ev-filter-field"><span>Event type</span><TypePicker available={available} value={filters.type} category={filters.category} onChange={type=>set({type})}/></div>
  {select("Delivery status","status",options("All statuses",states))}
  {select("Event source","source",options("All sources",includeOperational?sources:sources.filter(source=>source!=="Webhook service"&&source!=="Security service")))}
  {select("Webhook endpoint","endpoint",[["","All endpoints"],...endpoints.map(e=>[e.id,e.name] as [string,string]),...(filters.endpoint&&!endpoints.some(e=>e.id===filters.endpoint)?[[filters.endpoint,"Unavailable sample endpoint"] as [string,string]]:[])])}
  {filters.date==="custom"&&<><label>From (UTC)<input type="date" value={filters.from} onChange={e=>set({from:e.target.value,bucket:""})}/></label>
   <label>Through (UTC)<input type="date" min={filters.from||undefined} value={filters.to} onChange={e=>set({to:e.target.value,bucket:""})}/></label></>}
 </div>;
}
const metric=[["total","Total events",Activity],["delivered","Successfully delivered",CircleCheck],["pending","Pending deliveries",Clock],["failed","Failed deliveries",CircleX]] as const;
export function EventMetrics({result,loading}:{result?:Result;loading:boolean}){
 return <><div className="rl-metrics" aria-label="Event summary">
 {metric.map(([field,label,Icon])=>{
  const value=result?.summary[field],previous=result?.prior?.[field],delta=value!==undefined&&previous!==undefined?value-previous:null;
  return <section className="panel rl-metric" key={field}><div><span>{label}</span><Icon size={16}/></div>
   {loading?<span className="rl-skeleton"/>:<strong>{value===undefined?"–":num(value)}</strong>}
   <small className="muted">{delta===null?"Selected period":(delta>0?"+":delta<0?"−":"")+num(Math.abs(delta))+" vs. prior period"}</small>
  </section>;
 })}</div>
 <p className="ev-summary-note muted">Counts use one delivery state per event. Pending includes retrying; failures include partial deliveries.
  {result&&" "+num(result.summary.notSubscribed)+" not subscribed (included only in total)."}</p></>;
}
const intervals={0:"Automatic",300000:"5 minutes",3600000:"1 hour",21600000:"6 hours",86400000:"1 day",604800000:"1 week"};
const legend=[["total","Total events"],["delivered","Delivered"],["pending","Pending"],["failed","Failed"]] as const;
export function EventChart({ticks,loading,interval,setInterval,bucket,choose}:{ticks?:Tick[];loading:boolean;interval:number;
 setInterval:(interval:number)=>void;bucket:string;choose:(bucket:string)=>void}){
 const values=ticks??[],max=Math.max(1,...values.map(x=>x.total)),scale=Math.ceil(max/(max>1000?500:max>100?50:2))*(max>1000?500:max>100?50:2);
 const tick=(i:number)=>new Intl.DateTimeFormat("en-GB",values.at(-1)!.end-values[0].start>172800000?
  {month:"short",day:"numeric",timeZone:"UTC"}:{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}).format(values[i].start);
 return <section className="panel rl-chart" aria-labelledby="event-chart-title">
  <div className="card-head"><div><h2 id="event-chart-title">Event activity</h2><p className="muted">Select a time bar to filter the table.</p></div>
   <select aria-label="Event chart interval" value={interval} onChange={e=>setInterval(Number(e.target.value))}>{Object.entries(intervals).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
  </div>
  {values.length>1&&interval>0&&interval<values[1].start-values[0].start&&<p className="muted">A wider interval is used to keep this date range readable.</p>}
  {loading?<div className="rl-chart-skeleton rl-skeleton" role="status" aria-label="Loading event activity"/>:values.length===0?<p className="state">No events for this date range.</p>:
  <><div className="rl-graph"><div className="rl-axis" aria-hidden="true">{[scale,Math.round(scale/2),0].map((v,i)=><span key={i}>{num(v)}</span>)}</div>
   <div className="rl-plot" role="group" aria-label="Event activity by interval">
    <div className="rl-gridlines" aria-hidden="true"><i/><i/><i/></div>
    {values.map((v,i)=>{
     const key=v.start+":"+v.end, selected=bucket===key;
     return <button key={key} type="button" className={"rl-bar ev-bar"+(selected?" chosen":"")} onClick={()=>choose(selected?"":key)} aria-pressed={selected}
      aria-label={`Filter event interval ${i+1}: ${time(v.start)}. `+legend.map(([k,l])=>l+" "+num(v[k])).join(", ")}>
      <span className={"rl-stack ev-stack"+(v.total?"":" is-empty")} style={{height:Math.max(1,v.total/scale*100)+"%"}}>
       {(["delivered","pending","failed","notSubscribed"] as const).map(k=>v[k]>0&&<i key={k} className={"ev-series-"+k} style={{flex:v[k]}}/>)}
      </span>
      <span className="rl-chart-tip" aria-hidden="true"><strong>{tick(i)} UTC</strong>{legend.map(([k,l])=><span key={k}>{l}<b>{num(v[k])}</b></span>)}</span>
     </button>;
    })}
   </div></div><div className="rl-x-axis" aria-hidden="true">{[...new Set([0,Math.floor((values.length-1)/2),values.length-1])].map(i=><span key={i}>{tick(i)}</span>)}</div></>}
  <div className="rl-legend">{legend.map(([k,label])=><span key={k}><i className={"ev-series-"+k}/>{label}</span>)}</div>
 </section>;
}
export function ExportEvents({query,close,restore}:{query:Query;close:()=>void;restore:()=>void}){
 const notify=useNotification(), [format,setFormat]=useState<Format>("csv"),[selection,setSelection]=useState<ExportSelection>("all");
 const [from,setFrom]=useState(dateInput(query.clock-6*86400000)),[to,setTo]=useState(dateInput(query.clock)),[include,setInclude]=useState(false),[busy,setBusy]=useState(false);
 const job=useRef<AbortController|null>(null);
 useEffect(()=>()=>job.current?.abort(),[]);
 const bounds=useMemo(()=>eventBounds({...query.filters,date:"custom",from,to},query.clock),[query,from,to]);
 const actual=bounds[0]<=bounds[1]?bounds:undefined;
 const count=useMemo(()=>eventSource.count(query,selection,actual),[query,selection,actual]);
 async function run(){
  if(!count||job.current)return;
  const ctl=new AbortController();job.current=ctl;setBusy(true);
  try{
   const file=await eventSource.export(query,selection,format,include,actual,ctl.signal);
   if(ctl.signal.aborted)return;
   saveLogFile(file.content,`pesaguard-${query.scope.env}-sample-events.${format}`,format==="csv"?"text/csv":format==="json"?"application/json":"application/x-ndjson");
   notify("success",num(file.count)+" sample events exported.");close();
  }catch{if(!ctl.signal.aborted)notify("error","Unable to export events.");}
  finally{job.current=null;if(!ctl.signal.aborted)setBusy(false);}
 }
 return <Dialog.Root open onOpenChange={open=>{if(!open)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog rl-export"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="card-head"><Dialog.Title>Export events</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close export"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">Downloads use sanitized sample data. Credentials, restricted customer details and sensitive financial data are excluded.</Dialog.Description>
  <form className="form" onSubmit={e=>{e.preventDefault();void run();}}>
   <label>File format<select value={format} disabled={busy} onChange={e=>setFormat(e.target.value as Format)}><option value="csv">CSV</option><option value="json">JSON</option><option value="jsonl">JSONL</option></select></label>
   <label>Records<select value={selection} disabled={busy} onChange={e=>setSelection(e.target.value as ExportSelection)}><option value="page">Current page</option><option value="all">All filtered events</option><option value="range">Selected date range</option></select></label>
   {selection==="range"&&<div className="rl-range"><label>Export from (UTC)<input type="date" required disabled={busy} value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label>Export through (UTC)<input type="date" required disabled={busy} value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label></div>}
   <label className="ev-check"><input type="checkbox" disabled={busy} checked={include} onChange={e=>setInclude(e.target.checked)}/> Include sanitized payloads</label>
   <p role="status">{busy?"Preparing export…":num(count)+" estimated events"}</p>
   <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button type="submit" className="primary" disabled={busy||!count}><Download size={15}/> {busy?"Exporting…":"Export events"}</button></div>
  </form><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
