"use client";

import { ResourceLink } from "./resource-link";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowDown, ArrowUp, Banknote, ChevronLeft, ChevronRight, Download, Filter, GitMerge, Pause, Play, Radio, RefreshCw, Search, ShieldAlert, ShieldCheck, Webhook, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ANCHOR,dates,defaults,eventBounds,eventSource,localEndpoints,queueOperation,readEventChanges,readEventFilters,statusOf,typeValues,
 type Category,type Changes,type Delivery,type EventRow,type Filters,type Operation,type Order,type Query } from "../lib/events-monitor";
import { mockApi } from "../lib/mock-api";
import type { Scope } from "../lib/request-logs";
import { ConfirmOperation,EventDrawer,EventMenu,EventStatus } from "./events-detail";
import { EventChart,EventFilters,EventMetrics,ExportEvents } from "./events-controls";
import { NotificationSlot,useNotification } from "./notifications";
import { num } from "./request-log-controls";
import { time } from "./request-log-detail";
import "./events-monitor.css";

const cols:ReadonlyArray<[Order,string]>=[["type","Event type"],["id","Event ID"],["resourceId","Resource ID"],["source","Source"],["status","Delivery status"],["at","Timestamp"]];
const icons:Record<Category,typeof Activity>={"Transactions":Activity,"Expected payments":Banknote,"Reconciliation":GitMerge,"M-Pesa":Radio,"Fraud and risk":ShieldAlert,"Webhooks":Webhook,"Security":ShieldCheck};
type Stream="Disconnected"|"Connecting"|"Connected"|"Reconnecting"|"Paused";
type Pending={row:EventRow;kind:Operation["kind"];delivery?:Delivery};
const keeping=(rows:EventRow[],row:EventRow)=>rows.some(x=>x.id===row.id)?rows:[row,...rows].slice(0,2000);
export function EventsMonitor({scope,manage}:{scope:Scope;manage:boolean}){
 const [filters,setFilters]=useState<Filters>(defaults),[search,setSearch]=useState(""),[ready,setReady]=useState(false);
 const [page,setPage]=useState(1),[size,setSize]=useState(25),[interval,setInterval]=useState(0),[order,setOrder]=useState<{field:Order;asc:boolean}>({field:"at",asc:false});
 const [row,setRow]=useState<EventRow|null>(null),[tab,setTab]=useState("overview"),[exporting,setExporting]=useState<Query|null>(null),[filterOpen,setFilterOpen]=useState(false);
 const [pending,setPending]=useState<Pending|null>(null),[busy,setBusy]=useState(false),[changes,setChanges]=useState<Changes>(()=>readEventChanges(scope));
 const [enabled,setEnabled]=useState(false),[stream,setStream]=useState<Stream>("Disconnected"),[paused,setPaused]=useState(false);
 const [extra,setExtra]=useState<EventRow[]>([]),[buffer,setBuffer]=useState<EventRow[]>([]),[clock,setClock]=useState(ANCHOR);
 const epoch=useRef(ANCHOR),pausedRef=useRef(false),job=useRef<AbortController|null>(null),origin=useRef<HTMLElement|null>(null),
  actionOrigin=useRef<HTMLElement|null>(null),exportButton=useRef<HTMLButtonElement>(null),searchInput=useRef<HTMLInputElement>(null);
 const notify=useNotification(),toast=useRef(notify);
 useEffect(()=>{toast.current=notify;},[notify]);
 useEffect(()=>()=>job.current?.abort(),[]);
 useEffect(()=>{
  const fromUrl=()=>{const f=readEventFilters(new URLSearchParams(location.search));setFilters(f);setSearch(f.q);setPage(1);};
  fromUrl();setReady(true);window.addEventListener("popstate",fromUrl);
  return()=>window.removeEventListener("popstate",fromUrl);
 },[]);
 useEffect(()=>{
  if(!ready)return;
  const timer=window.setTimeout(()=>{
   const q=readEventFilters(new URLSearchParams({q:search})).q;
   if(q!==filters.q){setFilters(f=>({...f,q}));setPage(1);}
  },225);
  return()=>window.clearTimeout(timer);
 },[search,ready,filters.q]);
 useEffect(()=>{
  if(!ready)return;
  const url=new URL(location.href);
  for(const key of Object.keys(defaults) as (keyof Filters)[]){
   if(filters[key]&&filters[key]!==defaults[key])url.searchParams.set(key,filters[key]);else url.searchParams.delete(key);
  }
  if(url.href!==location.href)history.replaceState(history.state,"",url);
 },[filters,ready]);
 useEffect(()=>{
  if(!enabled)return;
  let unbind:undefined|(()=>void),timer:number|undefined;
  const stop=()=>{unbind?.();unbind=undefined;window.clearTimeout(timer);};
  const down=()=>{stop();setStream("Disconnected");toast.current("warning","Sample event stream lost its connection.");};
  const connect=(retry=false)=>{
   stop();if(!navigator.onLine){setStream("Disconnected");return;}
   setStream(retry?"Reconnecting":"Connecting");
   timer=window.setTimeout(()=>{
    setStream(pausedRef.current?"Paused":"Connected");toast.current("success","Sample event stream connected.");
    unbind=eventSource.subscribe(scope,epoch.current,next=>{
     epoch.current=next.published;
     if(pausedRef.current)setBuffer(rows=>keeping(rows,next));
     else{setExtra(rows=>keeping(rows,next));setClock(next.published);}
    });
   },retry?900:300);
  };
  const up=()=>connect(true);
  connect();window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{stop();window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[enabled,scope]);
 const query=useMemo<Query>(()=>({scope,filters,...order,page,size,clock,extra,changes,includeOperational:manage}),[scope,filters,order,page,size,clock,extra,changes,manage]);
 const queryScope=JSON.stringify([scope,filters,order,page,size,interval,manage]);
 const rows=useQuery({queryKey:["event-monitor",queryScope,clock,changes],enabled:ready,queryFn:({signal})=>eventSource.list(query,interval,signal),
  staleTime:15000,gcTime:30000,retry:false,placeholderData:(previous,q)=>q?.queryKey[1]===queryScope?previous:undefined});
 const configured=useQuery({queryKey:["hooks",scope.env],queryFn:()=>mockApi.hooks(scope.env)});
 const endpoints=useMemo(()=>[...localEndpoints(scope),...(configured.data??[]).map(h=>({id:h.id,name:h.name,url:h.url,active:h.status==="Active"}))],[scope,configured.data]);
 const loading=!ready||rows.isPending, total=rows.data?.summary.total??0, current=rows.data?.page??1,pages=Math.max(1,Math.ceil(total/size));
 const invalid=eventBounds(filters,clock)[0]>eventBounds(filters,clock)[1];
 const change=(patch:Partial<Filters>)=>{setFilters(f=>({...f,...patch}));setPage(1);};
 const clear=()=>{setSearch("");setFilters(defaults);setPage(1);};
 function startStop(){
  if(enabled){setEnabled(false);setStream("Disconnected");notify("info","Sample event stream disconnected.");return;}
  pausedRef.current=false;setPaused(false);setOrder({field:"at",asc:false});setPage(1);setEnabled(true);
  if(buffer.length){setExtra(rows=>[...buffer,...rows].slice(0,2000));setClock(buffer[0].published);setBuffer([]);}
 }
 function pauseResume(){
  if(paused){pausedRef.current=false;setPaused(false);setStream("Connected");
   if(buffer.length){setExtra(rows=>[...buffer,...rows].slice(0,2000));setClock(buffer[0].published);setBuffer([]);}
  }else{pausedRef.current=true;setPaused(true);setStream("Paused");}
 }
 function show(item:EventRow,next:string,trigger?:HTMLElement){
  origin.current=trigger??(document.activeElement instanceof HTMLElement?document.activeElement:null);setRow(item);setTab(next);
 }
 function begin(item:EventRow,kind:Pending["kind"],delivery?:Delivery,trigger?:HTMLElement){
  actionOrigin.current=trigger??(document.activeElement instanceof HTMLElement?document.activeElement:null);
  setPending({row:item,kind,delivery});
 }
 function restoreAction(){
  setPending(null);
  requestAnimationFrame(()=>{
   const active=actionOrigin.current;
   if(active?.isConnected&&!active.hasAttribute("disabled"))active.focus();else document.querySelector<HTMLElement>(".ev-drawer button[aria-label='Close event details']")?.focus();
  });
 }
 async function operate(op:Operation){
  if(!pending||job.current)return;
  const ctl=new AbortController();job.current=ctl;setBusy(true);
  try{
   const changed=await queueOperation(query,pending.row,op,manage,ctl.signal);
   if(ctl.signal.aborted)return;
   setChanges(changed);
   notify("success",op.kind==="Replay"?"Event replay queued in the simulation.":"Webhook delivery retry queued in the simulation.");
   restoreAction();
  }catch(error){if(!ctl.signal.aborted)notify("error",error instanceof Error?error.message:"Unable to queue the simulated delivery.");}
  finally{job.current=null;if(!ctl.signal.aborted)setBusy(false);}
 }
 const chipLabels:Partial<Record<keyof Filters,string>>={
  date:filters.date!==defaults.date?(filters.date==="custom"?`${filters.from||"…"} to ${filters.to||"…"} UTC`:dates[filters.date as keyof typeof dates]):undefined,
  q:filters.q?"Search: "+filters.q:undefined,category:filters.category,status:filters.status,source:filters.source,
  endpoint:filters.endpoint?(endpoints.find(e=>e.id===filters.endpoint)?.name??"Unavailable endpoint"):undefined,
  bucket:filters.bucket?"Chart interval: "+time(Number(filters.bucket.split(":")[0])):undefined,
 };
 const chips=Object.entries(chipLabels).filter((x):x is [keyof Filters,string]=>!!x[1]);
 const selectedTypes=typeValues(filters.type);
 function drop(key:keyof Filters){
  if(key==="q")setSearch("");
  change(key==="date"?{date:defaults.date,from:"",to:"",bucket:""}:{[key]:""});
 }
 const env=scope.env==="test"?"Test mode":"Live mode";
 return <div className="rl-page ev-page">
  <header className="keys-heading rl-heading">
   <div className="page-heading"><h1>Events</h1><p>Monitor events generated by your PesaGuard integration, inspect event payloads and track webhook deliveries.</p></div>
   <div className="rl-actions"><button type="button" className="secondary" aria-pressed={enabled} onClick={startStop}><i className={stream==="Connected"?"rl-live on":"rl-live"}/> Live stream</button>
    <button type="button" className="secondary" disabled={!ready||rows.isFetching} onClick={async()=>{const result=await rows.refetch();notify(result.isError?"error":"success",result.isError?"Unable to load events.":"Sample events refreshed.");}}><RefreshCw size={15}/> Refresh</button>
    <button ref={exportButton} type="button" className="primary" disabled={!rows.data} onClick={()=>setExporting(query)}><Download size={15}/> Export events</button>
   </div>
  </header>
  <div className="rl-context"><span className={"pill "+(scope.env==="test"?"warn":"rl-redirect")}>{env}</span>
   <span>Illustrative events only. These aren’t verified production contracts. <ResourceLink className="text-link" resource="eventCatalog">View documented webhook events</ResourceLink></span>
   {rows.data&&<span>Last updated <time dateTime={new Date(rows.data.updated).toISOString()}>{time(rows.data.updated)}</time></span>}</div>
  {enabled&&<div className={"rl-connection "+(stream==="Disconnected"?"lost":"")} role="status">
   <i className={stream==="Connected"?"rl-live on":"rl-live"}/><strong>Sample event stream: {stream}</strong>
   {paused&&<span>{buffer.length===2000?"2,000+":buffer.length} new {buffer.length===1?"event":"events"} buffered</span>}
   {stream==="Disconnected"&&<span>Connection lost. The preview reconnects when you’re back online.</span>}
   {(stream==="Connected"||stream==="Paused")&&<button className="secondary" type="button" onClick={pauseResume}>{paused?<Play size={14}/>:<Pause size={14}/>} {paused?"Resume":"Pause"}</button>}
  </div>}
  <EventMetrics result={rows.data} loading={loading}/>
  <EventChart ticks={rows.data?.ticks} loading={loading} interval={interval} setInterval={n=>{setInterval(n);change({bucket:""});}} bucket={filters.bucket} choose={bucket=>change({bucket})}/>
  <section className="panel keys-panel rl-table-panel" aria-labelledby="events-table-title">
   <div className="card-head"><h2 id="events-table-title">Events</h2><span className="muted" aria-live="polite">{rows.data&&num(total)+" matching events"}</span></div>
   <div className="rl-toolbar"><label className="rl-search"><Search size={17}/><span className="sr-only">Search events</span>
    <input type="search" ref={searchInput} maxLength={100} placeholder="Search by event ID, event type or resource ID..." value={search} onChange={e=>setSearch(e.target.value)}/>
   </label><button type="button" className="secondary rl-mobile-filter" onClick={()=>setFilterOpen(true)}><Filter size={15}/> Filters</button></div>
   <div className="rl-desktop-filters"><EventFilters filters={filters} set={change} clock={clock} endpoints={endpoints} includeOperational={manage}/></div>
   {(chips.length>0||selectedTypes.length>0)&&<div className="rl-chips">
    {chips.map(([key,label])=><button key={key} type="button" aria-label={"Remove filter "+label} onClick={()=>drop(key)}>{label}<X size={13}/></button>)}
    {selectedTypes.map(type=><button key={type} type="button" aria-label={"Remove filter "+type} onClick={()=>change({type:selectedTypes.filter(x=>x!==type).join(",")})}><code>{type}</code><X size={13}/></button>)}
    <button className="text-link" type="button" onClick={clear}>Clear all filters</button>
   </div>}
   {invalid&&<p className="rl-invalid" role="alert">Enter a valid start and end date (UTC).</p>}
   {rows.isError?<p className="state" role="alert">Unable to load events. <button className="text-link" type="button" onClick={()=>void rows.refetch()}>Retry</button></p>:
    loading?<div className="rl-loading-table" role="status" aria-label="Loading events">{Array.from({length:5},(_,i)=><span className="rl-skeleton" key={i}/>)}</div>:
    !total?<div className="rl-empty">{rows.data?.inventory?<><strong>No events match your filters.</strong><button type="button" className="secondary" onClick={clear}>Clear filters</button></>:
     <><strong>No events yet.</strong><Link className="secondary" href="/playground/">Open API playground</Link><ResourceLink className="text-link" resource="webhooks">View webhook documentation</ResourceLink></>}</div>:
    <><div className="table-scroll keys-scroll rl-scroll" role="region" aria-label="Event inventory" tabIndex={0}><table className="keys-table rl-table ev-table">
     <thead><tr>{cols.map(([field,label])=><th key={field} scope="col" aria-sort={order.field===field?(order.asc?"ascending":"descending"):"none"}>
      <button type="button" onClick={()=>{setOrder({field,asc:order.field===field?!order.asc:true});setPage(1);}}>{label}{field===order.field&&(order.asc?<ArrowUp size={13}/>:<ArrowDown size={13}/>)}</button>
     </th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
     <tbody>{rows.data?.rows.map(item=>{
      const Icon=icons[item.category];
      return <tr key={item.id} onClick={e=>{if(!(e.target as HTMLElement).closest("button,a"))show(item,"overview",e.currentTarget.querySelector("button")??undefined);}}>
       <td><button type="button" className="rl-row-link ev-event-title" aria-label={"View event "+item.id} onClick={e=>show(item,"overview",e.currentTarget)}><Icon size={15} aria-hidden="true"/><code>{item.type}</code></button></td>
       <td><code>{item.id}</code></td><td><code>{item.resourceId}</code></td><td>{item.source}</td>
       <td><EventStatus status={statusOf(item,changes)}/></td><td><time dateTime={new Date(item.at).toISOString()}>{time(item.at)}</time></td>
       <td onClick={e=>e.stopPropagation()}><EventMenu row={item} query={query} manage={manage} open={(next,el)=>show(item,next,el)} replay={el=>begin(item,"Replay",undefined,el)}/></td>
      </tr>;
     })}</tbody></table></div>
    <div className="rl-pager"><span>Showing {num((current-1)*size+1)}–{num(Math.min(current*size,total))} of {num(total)}</span><div>
     <label>Rows per page <select value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1);}}>{[25,50,100].map(n=><option key={n}>{n}</option>)}</select></label>
     <button className="icon-button" type="button" aria-label="Previous page" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={18}/></button>
     <span>Page {num(current)} of {num(pages)}</span>
     <button className="icon-button" type="button" aria-label="Next page" disabled={current===pages} onClick={()=>setPage(current+1)}><ChevronRight size={18}/></button>
    </div></div></>}
  </section>
  <Dialog.Root open={filterOpen} onOpenChange={setFilterOpen}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail rl-filter-drawer">
   <div className="card-head"><Dialog.Title>Filter events</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close filters"><X size={18}/></Dialog.Close></div>
   <Dialog.Description className="muted">Filters apply to sample events in the selected environment.</Dialog.Description>
   <EventFilters filters={filters} set={change} clock={clock} endpoints={endpoints} includeOperational={manage}/>
   <div className="inline"><button type="button" className="secondary" onClick={clear}>Clear filters</button><Dialog.Close className="primary">Show results</Dialog.Close></div><NotificationSlot/>
  </Dialog.Content></Dialog.Portal></Dialog.Root>
  {row&&<EventDrawer row={row} query={query} tab={tab} setTab={setTab} manage={manage}
   navigate={next=>{setRow(next);setTab("overview");}} close={()=>setRow(null)}
   restore={()=>origin.current?.isConnected?origin.current.focus():searchInput.current?.focus()} act={(kind,delivery)=>begin(row,kind,delivery)}/>}
  {pending&&<ConfirmOperation {...pending} query={query} busy={busy} close={restoreAction} confirm={op=>void operate(op)}/>}
  {exporting&&<ExportEvents query={exporting} close={()=>setExporting(null)} restore={()=>exportButton.current?.focus()}/>}
 </div>;
}
