"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Filter as FilterIcon, Pause, Play, RefreshCw, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ANCHOR, dates, durations, fields, initial, logClock, logSource, range, readFilters,
 type Field, type Filter, type Log, type PageRequest, type Scope, type Sort, type SortField } from "../lib/request-logs";
import { Chart, ExportLogs, Filters, Metrics, num } from "./request-log-controls";
import { LogDetail, LogMenu, Status, time } from "./request-log-detail";
import { NotificationSlot, useNotification } from "./notifications";

const columns:ReadonlyArray<[SortField,string]>=[["status","Status"],["method","Method"],["endpoint","Endpoint"],["id","Request ID"],["ms","Duration"],["keyName","API key"],["at","Timestamp"]];
type Stream="Disconnected"|"Connecting"|"Connected"|"Reconnecting"|"Paused";
const ageLabel=(at:number,clock:number)=>{
 const minutes=Math.max(0,Math.floor((clock-at)/60000));
 return minutes<1?"Just now":minutes<60?minutes+" min ago":minutes<1440?Math.floor(minutes/60)+" hr ago":time(at);
};
const newest:Sort={field:"at",direction:"desc"};
export function RequestLogs({scope,initialSize=25}:{scope:Scope;initialSize?:number}){
 const [filters,setFilters]=useState({...initial}),[input,setInput]=useState(""),[ready,setReady]=useState(false);
 const [sort,setSort]=useState<Sort>(newest),[page,setPage]=useState(1),[size,setSize]=useState(initialSize),[interval,setInterval]=useState(0);
 const [row,setRow]=useState<Log|null>(null),[view,setView]=useState("overview"),[exportRequest,setExport]=useState<PageRequest|null>(null),[showFilters,setShowFilters]=useState(false);
 const [enabled,setEnabled]=useState(false),[paused,setPaused]=useState(false),[stream,setStream]=useState<Stream>("Disconnected"),[extra,setExtra]=useState<Log[]>([]),[waiting,setWaiting]=useState<Log[]>([]),[clock,setClock]=useState(()=>logClock(scope));
 const pausedRef=useRef(false),cursor=useRef(logClock(scope)),origin=useRef<HTMLElement|null>(null),exportButton=useRef<HTMLButtonElement>(null),search=useRef<HTMLInputElement>(null);
 const notify=useNotification(), notifyRef=useRef(notify);
 useEffect(()=>{notifyRef.current=notify;},[notify]);
 useEffect(()=>{
  const read=()=>{const f=readFilters(new URLSearchParams(location.search));setFilters(f);setInput(f.q);setPage(1);};
  read();setReady(true);window.addEventListener("popstate",read);return()=>window.removeEventListener("popstate",read);
 },[]);
 useEffect(()=>{
  if(!ready)return;
  const timer=window.setTimeout(()=>{
   const q=readFilters(new URLSearchParams({q:input})).q;
   if(q!==filters.q){setFilters(f=>({...f,q}));setPage(1);}
  },250);
  return()=>window.clearTimeout(timer);
 },[input,ready,filters.q]);
 useEffect(()=>{
  if(!ready)return;
  const url=new URL(location.href);
  for(const k of fields){if(filters[k]&&filters[k]!==initial[k])url.searchParams.set(k,filters[k]);else url.searchParams.delete(k);}
  if(url.href!==location.href)history.replaceState(history.state,"",url);
 },[filters,ready]);
 useEffect(()=>{
  if(!enabled)return;
  let stop:undefined|(()=>void),timer:number|undefined;
  const disconnect=()=>{stop?.();stop=undefined;window.clearTimeout(timer);};
  const offline=()=>{disconnect();setStream("Disconnected");notifyRef.current("warning","Live tail disconnected. Waiting to reconnect.");};
  const connect=(retry=false)=>{
   disconnect();
   if(!navigator.onLine){setStream("Disconnected");return;}
   setStream(retry?"Reconnecting":"Connecting");
   timer=window.setTimeout(()=>{
    setStream(pausedRef.current?"Paused":"Connected");notifyRef.current("success","Sample live tail connected.");
    stop=logSource.subscribe(scope,cursor.current,record=>{
     cursor.current=record.at;
     const append=(list:Log[])=>list.some(x=>x.id===record.id)?list:[record,...list];
     if(pausedRef.current)setWaiting(append);
     else{setExtra(append);setClock(record.at);}
    });
   },retry?900:350);
  };
  const online=()=>connect(true);
  connect();
  window.addEventListener("offline",offline);window.addEventListener("online",online);
  return()=>{disconnect();window.removeEventListener("offline",offline);window.removeEventListener("online",online);};
 },[enabled,scope]);
 const request=useMemo<PageRequest>(()=>({scope,filters,sort,page,size,clock,extra}),[scope,filters,sort,page,size,clock,extra]);
 const queryScope=JSON.stringify([scope,filters,sort,page,size,interval]);
 const logs=useQuery({queryKey:["request-log-page",queryScope,clock],queryFn:({signal})=>logSource.list(request,interval,signal),
  placeholderData:(previous,query)=>query?.queryKey[1]===queryScope?previous:undefined,enabled:ready,staleTime:15000,gcTime:30000,retry:false});
 const total=logs.data?.total??0,current=logs.data?.page??1,pages=Math.max(1,Math.ceil(total/size));
 const invalidRange=range(filters,clock)[0]>range(filters,clock)[1];
 const loading=!ready||logs.isPending;
 function change(patch:Partial<Filter>){setFilters(current=>({...current,...patch}));setPage(1);}
 function clear(){setInput("");setFilters({...initial});setPage(1);}
 function toggle(){
  if(enabled){setEnabled(false);setStream("Disconnected");notify("info","Sample live tail disconnected.");return;}
  setSort(newest);setPage(1);pausedRef.current=false;setPaused(false);setEnabled(true);
  if(waiting.length){setExtra(rows=>[...waiting,...rows]);setClock(waiting[0].at);setWaiting([]);}
 }
 function pause(){
  if(paused){
   pausedRef.current=false;setPaused(false);setStream("Connected");
   if(waiting.length){setExtra(rows=>[...waiting,...rows]);setClock(waiting[0].at);setWaiting([]);}
  }else{pausedRef.current=true;setPaused(true);setStream("Paused");}
 }
 function open(r:Log,tab="overview",trigger?:HTMLElement){
  origin.current=trigger??(document.activeElement instanceof HTMLElement?document.activeElement:null);
  setRow(r);setView(tab);
 }
 const chips:Partial<Record<Field,{label:string;value:Partial<Filter>}>>={
  date:filters.date!==initial.date?{label:filters.date==="custom"?`${filters.from||"…"} to ${filters.to||"…"} UTC`:dates[filters.date as keyof typeof dates],value:{date:initial.date,from:"",to:"",bucket:""}}:undefined,
  method:filters.method?{label:filters.method,value:{method:""}}:undefined,
  status:filters.status?{label:filters.status==="specific"?"Specific status code":filters.status,value:{status:""}}:undefined,
  duration:filters.duration?{label:durations[filters.duration as keyof typeof durations],value:{duration:""}}:undefined,
  key:filters.key?{label:filters.key,value:{key:""}}:undefined,
  category:filters.category?{label:filters.category,value:{category:""}}:undefined,
  q:filters.q?{label:`Search: ${filters.q}`,value:{q:""}}:undefined,
  bucket:filters.bucket?{label:"Chart interval: "+time(Number(filters.bucket.split(":")[0])),value:{bucket:""}}:undefined,
 };
 const active=Object.entries(chips).filter((entry):entry is [Field,{label:string;value:Partial<Filter>}]=>!!entry[1]);
 const environment=scope.env==="test"?"Test mode":"Live mode";
 return <div className="rl-page">
  <header className="keys-heading rl-heading">
   <div className="page-heading"><h1>Request logs</h1><p>Inspect API requests, monitor response times and troubleshoot integration errors.</p></div>
   <div className="rl-actions">
    <button type="button" className="secondary" aria-pressed={enabled} onClick={toggle}><i className={enabled&&stream==="Connected"?"rl-live on":"rl-live"}/> Live tail</button>
    <button type="button" className="secondary" disabled={!ready||logs.isFetching} onClick={async()=>{const result=await logs.refetch();notify(result.isError?"error":"success",result.isError?"Unable to refresh request logs.":"Sample request logs refreshed.");}}><RefreshCw size={15}/> Refresh</button>
    <button ref={exportButton} type="button" className="primary" onClick={()=>setExport(request)} disabled={!logs.data}><Download size={15}/> Export logs</button>
   </div>
  </header>
  <div className="rl-context"><span className={scope.env==="test"?"pill warn":"pill rl-redirect"}>{environment}</span><span>Illustrative records, not production logs or API contracts</span>
   {logs.data&&<span>Last updated <time dateTime={new Date(logs.data.updatedAt).toISOString()}>{time(logs.data.updatedAt)}</time></span>}</div>
  {enabled&&<div className={"rl-connection "+(stream==="Disconnected"?"lost":"")} role="status">
   <i className={stream==="Connected"?"rl-live on":"rl-live"}/><strong>Sample live tail: {stream}</strong>
   {paused&&<span>{waiting.length} new {waiting.length===1?"request":"requests"} buffered</span>}
   {stream==="Disconnected"&&<span>Connection lost. The stream will reconnect when you’re back online.</span>}
   {(stream==="Connected"||stream==="Paused")&&<button type="button" className="secondary" onClick={pause}>{paused?<Play size={14}/>:<Pause size={14}/>} {paused?"Resume":"Pause"}</button>}
  </div>}
  <Metrics data={logs.data} loading={loading}/>
  <Chart data={logs.data} loading={loading} interval={interval} setInterval={n=>{setInterval(n);change({bucket:""});}} bucket={filters.bucket} onBucket={bucket=>change({bucket})}/>
  <section className="panel keys-panel rl-table-panel" aria-labelledby="rl-inventory">
   <div className="card-head"><h2 id="rl-inventory">API requests</h2><span className="muted" aria-live="polite">{logs.data&&num(total)+" matching requests"}</span></div>
   <div className="rl-toolbar">
    <label className="rl-search"><Search size={17}/><span className="sr-only">Search request logs</span><input ref={search} type="search" placeholder="Search by request ID, endpoint or API key..." maxLength={100} value={input} onChange={e=>setInput(e.target.value)}/></label>
    <button type="button" className="secondary rl-mobile-filter" onClick={()=>setShowFilters(true)}><FilterIcon size={15}/> Filters</button>
   </div>
   <div className="rl-desktop-filters"><Filters filters={filters} set={change} now={clock}/></div>
   {active.length>0&&<div className="rl-chips">{active.map(([k,f])=><button type="button" key={k} aria-label={"Remove filter "+f.label} onClick={()=>{if(k==="q")setInput("");change(f.value);}}>{f.label}<X size={13}/></button>)}<button type="button" className="text-link" onClick={clear}>Clear all filters</button></div>}
   {invalidRange&&<p role="alert" className="rl-invalid">Enter a valid start and end date (UTC).</p>}
   {logs.isError?<p role="alert" className="state">Unable to load request logs. <button type="button" className="text-link" onClick={()=>void logs.refetch()}>Retry</button></p>:
    loading?<div className="rl-loading-table" role="status" aria-label="Loading request logs">{Array.from({length:5},(_,i)=><span key={i} className="rl-skeleton"/>)}</div>:
    !total?<div className="rl-empty"><strong>{logs.data?.inventory?"No requests match your filters.":"No API requests yet."}</strong>
      {logs.data?.inventory?<button type="button" className="secondary" onClick={clear}>Clear filters</button>:<Link className="secondary" href="/playground/">Open API playground</Link>}</div>:
    <><div className="table-scroll keys-scroll rl-scroll" role="region" aria-label="API request inventory" tabIndex={0}>
      <table className="keys-table rl-table"><thead><tr>{columns.map(([field,title])=><th key={field} scope="col" aria-sort={field===sort.field?(sort.direction==="asc"?"ascending":"descending"):"none"}><button type="button" onClick={()=>{
       setSort({field,direction:sort.field===field&&sort.direction==="asc"?"desc":"asc"});setPage(1);
      }}>{title}{field===sort.field&&(sort.direction==="asc"?<ArrowUp size={13}/>:<ArrowDown size={13}/>)}</button></th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{logs.data?.rows.map(r=><tr key={r.id} onClick={e=>{if(!(e.target as HTMLElement).closest("button,a"))open(r,"overview",e.currentTarget.querySelector("button")??undefined);}}>
        <td><Status value={r.status}/></td><td><span className="rl-method">{r.method}</span></td>
        <td><button type="button" className="rl-row-link" onClick={e=>open(r,"overview",e.currentTarget)} aria-label={"View request "+r.id}><code>{r.endpoint}</code></button></td>
        <td><code>{r.id}</code></td><td>{r.ms.toLocaleString("en-KE")} ms</td><td>{r.keyName}</td><td><time dateTime={new Date(r.at).toISOString()} title={time(r.at)}>{ageLabel(r.at,clock)}</time></td>
        <td onClick={e=>e.stopPropagation()}><LogMenu row={r} onSelect={el=>open(r,"overview",el)} onEvents={el=>open(r,"related",el)}/></td>
      </tr>)}</tbody></table>
    </div><div className="rl-pager"><span>Showing {num((current-1)*size+1)}–{num(Math.min(current*size,total))} of {num(total)}</span><div>
      <label>Rows per page <select value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1);}}>{[25,50,100].map(n=><option key={n}>{n}</option>)}</select></label>
      <button className="icon-button" type="button" disabled={current===1} onClick={()=>setPage(current-1)} aria-label="Previous page"><ChevronLeft size={18}/></button>
      <span>Page {num(current)} of {num(pages)}</span>
      <button className="icon-button" type="button" disabled={current===pages} onClick={()=>setPage(current+1)} aria-label="Next page"><ChevronRight size={18}/></button>
    </div></div></>}
  </section>
  <Dialog.Root open={showFilters} onOpenChange={setShowFilters}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail rl-filter-drawer">
   <div className="card-head"><Dialog.Title>Filter requests</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close filters"><X size={18}/></Dialog.Close></div>
   <Dialog.Description className="muted">Changes apply to this sample request view.</Dialog.Description><Filters filters={filters} set={change} now={clock}/>
   <div className="inline"><button className="secondary" type="button" onClick={clear}>Clear filters</button><Dialog.Close className="primary">Show results</Dialog.Close></div><NotificationSlot/>
  </Dialog.Content></Dialog.Portal></Dialog.Root>
  {row&&<LogDetail key={row.id} row={row} view={view} onView={setView} onClose={()=>setRow(null)} restore={()=>origin.current?.isConnected?origin.current.focus():search.current?.focus()}/>}
  {exportRequest&&<ExportLogs request={exportRequest} close={()=>setExport(null)} restore={()=>exportButton.current?.focus()}/>}
 </div>;
}
