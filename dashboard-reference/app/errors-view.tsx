"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { Activity,AlertCircle,ArrowDown,ArrowUp,CheckCircle,ChevronLeft,ChevronRight,Download,Filter,RefreshCw,Search,ShieldAlert,X } from "lucide-react";
import Link from "next/link";
import { useEffect,useMemo,useRef,useState } from "react";
import { autoReopen,defaults,errorFilters,issueAction,issueNote,loadErrors,logsHref,simulateRecurrence,windowFor,type ErrorQuery,type ErrorReport,type ExportSet,type Filters,type Interval,type Issue,type Occurrence,type Operation,type SortKey } from "../lib/error-monitor";
import { dates,statusText,type Scope } from "../lib/request-logs";
import { CustomErrors,ErrorDates,ErrorFilterGrid,ExportErrors } from "./error-controls";
import { ConfirmIssue,IssueDrawer,IssueMenu,Lifecycle,Severity } from "./error-detail";
import { ErrorAlertSection } from "./error-alerts";
import { NotificationSlot,useNotification } from "./notifications";
import { num } from "./request-log-controls";
import { Status,time } from "./request-log-detail";
import { delta,ratio } from "./usage-dialogs";
import { UsagePlot,colors,type PlotSeries } from "./usage-chart";
import "./errors.css";

const labels:[SortKey,string][]=[["level","Severity"],["code","Error"],["state","Status"],["count","Occurrences"],["integrations","Affected integrations"],["first","First seen"],["last","Last seen"]];
const plot:PlotSeries[]=[
 {key:"total",label:"All errors",color:colors.indigo,kind:"area"},{key:"client",label:"Client errors (4xx)",color:colors.amber},{key:"server",label:"Server errors (5xx)",color:colors.red},
 {key:"previous",label:"Previous period",color:colors.grey,dashed:true},
];
const palette=[colors.indigo,colors.amber,colors.violet,colors.blue,colors.grey,colors.green,colors.red,"#9F1239","#7C2D12"];
function StatusDonut({report,click}:{report:ErrorReport;click:(v:string)=>void}){
 const width=2*Math.PI*45;let offset=0;
 if(!report.total)return <p className="state">No status breakdown in this range.</p>;
 return <div className="us-donut err-donut">
  <div className="us-donut-icon"><svg viewBox="0 0 128 128" role="img" aria-label={num(report.total)+" error occurrences by HTTP status"}><circle cx="64" cy="64" r="45" stroke="#E5E7EB" strokeWidth="13" fill="none"/>
   {report.distribution.map((s,i)=>{
    const n=s.count/report.total*width,start=offset;offset+=n;
    return <circle key={s.status} cx="64" cy="64" r="45" fill="none" stroke={palette[i%palette.length]} strokeWidth="13"
     transform="rotate(-90 64 64)" strokeDasharray={n+" "+(width-n)} strokeDashoffset={-start}><title>{s.status} {statusText(s.status)} · {s.count} occurrences</title></circle>;
   })}</svg><div><strong>{num(report.total)}</strong><small>occurrences</small></div></div>
  <div className="us-methods">{report.distribution.map((s,i)=><button type="button" key={s.status} onClick={()=>click(String(s.status))} title={statusText(s.status)}>
   <i style={{background:palette[i%palette.length]}}/><span>{s.status} {statusText(s.status)}</span><strong>{s.count}</strong><small>{ratio(s.count,report.total)}</small>
  </button>)}</div>
 </div>;
}
function Endpoints({report,query,click}:{report:ErrorReport;query:ErrorQuery;click:(group:string)=>void}){
 const max=report.endpoints[0]?.count??1;
 return report.endpoints.length?<div className="err-endpoints">{report.endpoints.map(row=><div key={row.group}>
  <button type="button" onClick={()=>click(row.group)} aria-label={"Filter to "+row.group} title={`${num(row.count)} of ${num(row.requests)} sample requests failed`}>
   <span>{row.group}</span><span className="us-rail"><i style={{width:row.count/max*100+"%"}}/></span>
   <strong>{row.count}</strong><small>{ratio(row.count,report.total)} of errors</small>
  </button><Link className="text-link" href={logsHref(query.scope,query.filters,undefined,row.group)} aria-label={"View request logs for "+row.group} title={ratio(row.count,row.requests,2)+" endpoint error rate"}>
   {ratio(row.count,row.requests,2)} rate <ArrowUp size={12}/>
  </Link>
 </div>)}</div>:<p className="state">No affected endpoints in this range.</p>;
}
export function ErrorsView({scope,manage}:{scope:Scope;manage:boolean}){
 const [f,setF]=useState<Filters>(defaults),[input,setInput]=useState(""),[ready,setReady]=useState(false),[interval,setInterval]=useState<Interval>("day");
 const [sort,setSort]=useState<{key:SortKey;asc:boolean}>({key:"level",asc:true}),[size,setSize]=useState(25),[page,setPage]=useState(1),[revision,setRevision]=useState(0);
 const [selected,setSelected]=useState<string[]>([]),[focus,setFocus]=useState<{id:string;occurrence?:Occurrence}|null>(null);
 const [confirm,setConfirm]=useState<{items:Issue[];action:Operation}|null>(null),[exportSet,setExport]=useState<ExportSet|null>(null),[mobile,setMobile]=useState(false);
 const [outcomes,setOutcomes]=useState<{id:string;ok:boolean;detail:string}[]>([]);
 const issueOrigin=useRef<HTMLElement|null>(null), confirmOrigin=useRef<HTMLElement|null>(null), expOrigin=useRef<HTMLElement|null>(null),searchEl=useRef<HTMLInputElement>(null),notify=useNotification();
 useEffect(()=>{
  const read=()=>{const p=new URLSearchParams(location.search),v=errorFilters(p);setF(v);setInput(v.q);setSelected([]);setPage(1);
   const i=p.get("interval");if(i==="hour"||i==="day"||i==="week")setInterval(i);else setInterval("day");};
  read();setReady(true);window.addEventListener("popstate",read);return()=>window.removeEventListener("popstate",read);
 },[]);
 useEffect(()=>{
  if(!ready)return;
  const timer=window.setTimeout(()=>{const q=errorFilters(new URLSearchParams({q:input})).q;
   if(q!==f.q){setF(s=>({...s,q}));setPage(1);setSelected([]);}
  },225);
  return()=>window.clearTimeout(timer);
 },[ready,input,f.q]);
 useEffect(()=>{
  if(!ready)return;
  const url=new URL(location.href);
  for(const k of Object.keys(defaults) as (keyof Filters)[]){if(f[k]&&f[k]!==defaults[k])url.searchParams.set(k,f[k]);else url.searchParams.delete(k);}
  if(interval!=="day")url.searchParams.set("interval",interval);else url.searchParams.delete("interval");
  if(url.href!==location.href)history.replaceState(history.state,"",url);
 },[ready,f,interval]);
 const query=useMemo<ErrorQuery>(()=>({scope,filters:f,interval,page,size,sort:sort.key,asc:sort.asc}),[scope,f,interval,page,size,sort]);
 const result=useQuery({queryKey:["error-monitor",query,revision],queryFn:({signal})=>loadErrors(query,signal),enabled:ready,staleTime:15000,retry:false,
  placeholderData:(previous,queryState)=>JSON.stringify(queryState?.queryKey[1])===JSON.stringify(query)?previous:undefined});
 const d=result.data, loading=!ready||result.isPending,current=d?.page??1,pages=Math.max(1,Math.ceil((d?.count??0)/size));
 const [since,until]=windowFor(scope,f);
 const active=Object.entries(f).filter(([key,value])=>!!value&&key!=="from"&&key!=="to"&&!(key==="date"&&value===defaults.date));
 const picked=d?.groups.filter(i=>selected.includes(i.id))??[];
 const item=d?.matched.find(i=>i.id===focus?.id);
 function change(patch:Partial<Filters>){setF(s=>({...s,...patch}));setPage(1);setSelected([]);}
 function clear(){setInput("");setF(defaults);setPage(1);setSelected([]);}
 function saveFocus(el?:HTMLElement){issueOrigin.current=el??(document.activeElement instanceof HTMLElement?document.activeElement:null);}
 function openIssue(issue:Issue,el?:HTMLElement,occurrence?:Occurrence){saveFocus(el);setFocus({id:issue.id,occurrence});}
 function openExport(set:ExportSet,el:HTMLElement){expOrigin.current=el;setExport(set);}
 function startAction(items:Issue[],action:Operation,el?:HTMLElement){confirmOrigin.current=el??(document.activeElement instanceof HTMLElement?document.activeElement:null);setConfirm({items,action});}
 function rerun(){setRevision(n=>n+1);}
 function act(note:string,ignore:number|null){
  if(!confirm)return;
  const report=issueAction(scope,manage,confirm.items,confirm.action,note,ignore);
  const applied=report.filter(r=>r.ok);
  if(!applied.length&&report.length===1)throw Error(report[0].detail);
  setOutcomes(report.length>1?report:[]);
  setConfirm(null);setSelected(s=>s.filter(id=>!applied.some(r=>r.id===id)));rerun();
  if(report.length===1)notify("success",confirm.action==="Investigating"?"Issue marked as investigating.":"Issue "+confirm.action.toLowerCase()+".");
  else notify(applied.length===report.length?"success":"warning",`${applied.length} of ${report.length} issues updated.`);
 }
 function inspectRecent(r:Occurrence,el:HTMLElement){
  const i=d?.matched.find(x=>x.id===r.issueId);if(i)openIssue(i,el,r);
 }
 const handleNote=(note:string)=>{if(item){issueNote(scope,manage,item,note);rerun();notify("success","Investigation note added.");}};
 const handleAuto=(enabled:boolean)=>{if(item){autoReopen(scope,manage,item,enabled);rerun();notify("success",enabled?"Automatic reopening enabled.":"Automatic reopening disabled.");}};
 const handleSim=()=>{if(item){try{simulateRecurrence(scope,manage,item);rerun();notify("success","Sample occurrence recorded. No request was sent.");}catch(e){notify("error",e instanceof Error?e.message:"Unable to simulate recurrence.");}}};
 const env=scope.env==="test"?"Test mode":"Live mode (sample)";
 const pp=d?.previous?.rate!=null&&d.errorRate!==null?d.errorRate-d.previous.rate:null;
 const metrics=[
  {title:"Total errors",value:d?num(d.total):"—",label:d&&d.previous?(delta(d.total,d.previous.total)??"")+" vs. prior period":"Individual failed requests",Icon:AlertCircle},
  {title:"Error rate",value:d?.errorRate==null?"—":d.errorRate.toFixed(2)+"%",label:pp===null?"Percentage of API requests":pp.toLocaleString("en-KE",{maximumFractionDigits:2,signDisplay:"exceptZero"})+" pp vs. prior period",Icon:Activity},
  {title:"Unresolved issues",value:d?num(d.unresolved):"—",label:"Groups requiring investigation",Icon:Filter},
  {title:"Critical issues",value:d?num(d.critical):"—",label:"Unresolved high-impact groups",Icon:ShieldAlert},
 ];
 return <div className="rl-page err-page">
  <header className="keys-heading rl-heading"><div className="page-heading"><h1>Errors</h1><p>Monitor API errors, identify recurring integration issues and troubleshoot failed requests.</p></div>
   <div className="rl-actions us-header-actions"><ErrorDates values={f} set={change}/>
    <button type="button" className="secondary" disabled={!ready||result.isFetching} onClick={async()=>{const r=await result.refetch();notify(r.isError?"error":"success",r.isError?"Unable to load errors.":"Error data refreshed.");}}><RefreshCw size={15}/> Refresh</button>
    <button type="button" className="primary" disabled={!manage||!d} title={!manage?"Export requires manage access":undefined} onClick={e=>openExport("all",e.currentTarget)}><Download size={15}/> Export errors</button>
   </div>
  </header>
  <div className="rl-context"><span className={"pill "+(scope.env==="test"?"warn":"rl-redirect")}>{env}</span><span>{scope.workspace} / {scope.project}</span>
   <span>Illustrative errors from the Request Logs preview</span>{d&&<span>Last updated <time dateTime={new Date(d.updated).toISOString()}>{time(d.updated)}</time></span>}</div>
  {f.date==="custom"&&<div className="err-custom"><CustomErrors values={f} set={change}/>{since>until&&<p role="alert" className="rl-invalid">Enter a valid date range (UTC).</p>}</div>}
  <div className="rl-metrics" aria-label="Error summary">{metrics.map(({Icon,title,value,label})=><section className="panel rl-metric" key={title}><div><span>{title}</span><Icon size={16}/></div>
   {loading?<span className="rl-skeleton"/>:<strong>{value}</strong>}<small className="muted">{label}</small></section>)}</div>
  {result.isError?<section className="panel err-panel"><p className="state" role="alert">Unable to load error information. <button className="text-link" type="button" onClick={()=>void result.refetch()}>Retry</button></p></section>:
   <><section className="panel us-panel err-panel" aria-labelledby="err-chart-title">
    <div className="card-head us-section-head"><div><h2 id="err-chart-title">Error activity</h2><p className="muted">Select an interval to filter the issue list. Resolving or ignoring an issue does not erase the requests.</p></div>
     <label>Time granularity<select value={interval} onChange={e=>{setInterval(e.target.value as Interval);change({bucket:""});}}><option value="hour">Hourly</option><option value="day">Daily</option><option value="week">Weekly</option></select></label>
    </div>
    {loading?<div className="rl-chart-skeleton rl-skeleton" role="status" aria-label="Loading error activity"/>:
     <UsagePlot items={d?.points??[]} ariaLabel="Error activity" height={222} series={plot} bucket={f.bucket} pick={bucket=>change({bucket})}/>}
   </section>
   <div className="us-two err-distribution">
    <section className="panel us-panel err-panel"><h2>Errors by status code</h2>{d?<StatusDonut report={d} click={http=>change({http:f.http===http?"":http})}/>:<p className="state">Loading status breakdown…</p>}</section>
    <section className="panel us-panel err-panel"><h2>Most affected endpoints</h2>{d?<Endpoints report={d} query={query} click={endpoint=>change({endpoint:f.endpoint===endpoint?"":endpoint})}/>:<p className="state">Loading endpoint breakdown…</p>}</section>
   </div>
   <section className="panel keys-panel rl-table-panel err-panel" aria-labelledby="issue-table-heading">
    <div className="card-head"><h2 id="issue-table-heading">Issues</h2><span className="muted" aria-live="polite">{d&&num(d.count)+" matching issues"}</span></div>
    <div className="rl-toolbar"><label className="rl-search err-search"><Search size={16}/><span className="sr-only">Search issues</span>
     <input type="search" ref={searchEl} maxLength={100} placeholder="Search by error code, message, endpoint or issue ID..." value={input} onChange={e=>setInput(e.target.value)}/></label>
     <button type="button" className="secondary rl-mobile-filter" onClick={()=>setMobile(true)}><Filter size={15}/> Filters</button></div>
    <div className="rl-desktop-filters"><ErrorFilterGrid f={f} set={change} env={env}/></div>
    {active.length>0&&<div className="rl-chips">
     {active.flatMap(([k,value])=>value.split(",").map(v=>{
      const label=k==="bucket"?"Chart interval: "+time(Number(v.split(":")[0])):k==="date"?dates[v as keyof typeof dates]:k==="q"?"Search: "+v:k==="state"&&v==="all"?"All issues":v;
      return <button key={k+v} type="button" aria-label={"Remove filter "+label} onClick={()=>{
       if(k==="q")setInput("");change(k==="date"?{date:defaults.date,from:"",to:"",bucket:""}:{[k]:value.split(",").filter(x=>x!==v).join(",")});
      }}>{label}<X size={13}/></button>;
     }))}
     <button type="button" className="text-link" onClick={clear}>Clear all filters</button>
    </div>}
    {picked.length>0&&<div className="err-bulk" aria-label="Selected issue actions"><strong>{num(picked.length)} selected</strong>
     {(["Investigating","Resolved","Ignored","Reopened"] as const).map(action=><button key={action} className="secondary" type="button"
      onClick={e=>startAction(picked,action,e.currentTarget)}>{action==="Investigating"?"Investigate selected":action==="Resolved"?"Resolve selected":action==="Ignored"?"Ignore selected":"Reopen selected"}</button>)}
     <button type="button" className="secondary" onClick={e=>openExport("selected",e.currentTarget)}>Export selected</button>
     <button type="button" className="text-link" onClick={()=>setSelected([])}>Clear selection</button>
    </div>}
    {outcomes.length>0&&<section className="err-outcomes" aria-label="Bulk action results">
     <div className="card-head"><strong>Bulk action results</strong><button type="button" className="icon-button" aria-label="Dismiss bulk results" onClick={()=>setOutcomes([])}><X size={15}/></button></div>
     <ul>{outcomes.map(r=><li key={r.id}><code>{r.id}</code> · {r.ok?"Updated: ":"Skipped: "}{r.detail}</li>)}</ul>
    </section>}
    {loading?<div className="rl-loading-table" role="status" aria-label="Loading issues">{Array.from({length:5},(_,i)=><span className="rl-skeleton" key={i}/>)}</div>:
    !d?.count?<div className="rl-empty err-empty">
     {!d?.total&&!active.length?<><CheckCircle size={20}/><strong>No errors recorded during this period.</strong><Link className="secondary" href="/logs/">View request logs</Link></>:
      d?.total&&!f.state&&!d.unresolved?<><CheckCircle size={20}/><strong>You’re all caught up. No unresolved issues.</strong><button type="button" className="secondary" onClick={()=>change({state:"all"})}>View all issues</button></>:
      <><strong>No errors match your filters.</strong><button type="button" className="secondary" onClick={clear}>Clear filters</button></>}
    </div>:<>
    <div className="table-scroll keys-scroll rl-scroll" role="region" aria-label="Grouped error issues" tabIndex={0}><table className="keys-table rl-table err-table">
     <thead><tr>{manage&&<th scope="col"><input type="checkbox" checked={!!d.issues.length&&d.issues.every(i=>selected.includes(i.id))} aria-label="Select all visible issues" onChange={e=>{
      const pageIds=d.issues.map(i=>i.id);setSelected(s=>e.target.checked?[...new Set([...s,...pageIds])]:s.filter(x=>!pageIds.includes(x)));
     }}/></th>}
     {labels.map(([key,label])=><th key={key} scope="col" aria-sort={sort.key===key?(sort.asc?"ascending":"descending"):"none"}><button type="button" onClick={()=>{setSort({key,asc:sort.key===key?!sort.asc:true});setPage(1);}}>{label}
      {sort.key===key&&(sort.asc?<ArrowUp size={13}/>:<ArrowDown size={13}/>)}</button></th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
     <tbody>{d.issues.map(i=><tr key={i.id} onClick={e=>{if(!(e.target as HTMLElement).closest("a,button,input"))openIssue(i,e.currentTarget.querySelector("button")??undefined);}}>
      {manage&&<td><input type="checkbox" checked={selected.includes(i.id)} aria-label={"Select issue "+i.id} onChange={e=>setSelected(s=>e.target.checked?[...s,i.id]:s.filter(x=>x!==i.id))}/></td>}
      <td><Severity value={i.level}/></td><td><button type="button" className="rl-row-link err-name" aria-label={"View issue "+i.code+" "+i.id} onClick={e=>openIssue(i,e.currentTarget)}>
       <code>{i.code}</code><small>{i.message}</small></button><Status value={i.http}/></td>
      <td><Lifecycle value={i.state}/></td><td>{num(i.occurrences.length)}</td><td>{num(i.integrations.length)}</td><td>{time(i.first)}</td><td>{time(i.last)}</td>
      <td onClick={e=>e.stopPropagation()}><IssueMenu item={i} manage={manage} open={el=>openIssue(i,el)} act={(action,el)=>startAction([i],action,el)}/></td></tr>)}</tbody>
    </table></div>
    <div className="rl-pager"><span>Showing {num((current-1)*size+1)}–{num(Math.min(current*size,d.count))} of {num(d.count)}</span><div>
     <label>Rows per page <select value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1);}}>{[25,50,100].map(n=><option key={n}>{n}</option>)}</select></label>
     <button className="icon-button" type="button" aria-label="Previous page" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={17}/></button>
     <span>Page {current} of {pages}</span>
     <button className="icon-button" type="button" aria-label="Next page" disabled={current===pages} onClick={()=>setPage(current+1)}><ChevronRight size={17}/></button>
    </div></div></>}
   </section>
   <section className="panel us-panel err-panel" aria-labelledby="err-recent">
    <div className="card-head us-section-head"><h2 id="err-recent">Recent errors</h2><Link className="text-link" href={logsHref(scope,f)}>View all failed requests</Link></div>
    {d?.recent.length?<div className="table-scroll" role="region" aria-label="Recent failed requests" tabIndex={0}><table className="rl-table err-recent-table">
     <thead><tr>{["Error code","HTTP status","Method","Endpoint","Request ID","Timestamp"].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
     <tbody>{d.recent.map(r=><tr key={r.id}><td><button type="button" className="text-link" onClick={e=>inspectRecent(r,e.currentTarget)}><code>{r.code}</code></button></td>
      <td><Status value={r.log.status}/></td><td><span className="rl-method">{r.log.method}</span></td><td><code>{r.route}</code></td>
      <td><Link className="text-link" href={logsHref(scope,f,r.log)}><code>{r.log.id}</code></Link></td><td>{time(r.log.at)}</td></tr>)}</tbody></table></div>:
     <p className="state">{loading?"Loading recent errors…":"No failed requests in this selection."}</p>}
   </section>
   <ErrorAlertSection scope={scope} manage={manage}/>
  </>}
  <Dialog.Root open={mobile} onOpenChange={setMobile}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail rl-filter-drawer">
   <div className="card-head"><Dialog.Title>Filter errors</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close filters"><X size={18}/></Dialog.Close></div>
   <Dialog.Description className="muted">Filters apply to the selected workspace, project and environment.</Dialog.Description>
   <ErrorFilterGrid f={f} set={change} env={env}/><div className="inline"><button className="secondary" type="button" onClick={clear}>Clear filters</button><Dialog.Close className="primary">Show results</Dialog.Close></div><NotificationSlot/>
  </Dialog.Content></Dialog.Portal></Dialog.Root>
  {item&&d&&<IssueDrawer key={item.id+":"+(focus?.occurrence?.id??"")} issue={item} startOccurrence={focus?.occurrence} query={query} bounds={d.window} manage={manage}
   close={()=>setFocus(null)} restore={()=>issueOrigin.current?.isConnected?issueOrigin.current.focus():searchEl.current?.focus()}
   action={(action,el)=>startAction([item],action,el)} note={handleNote} toggle={handleAuto} simulate={handleSim}/>}
  {confirm&&<ConfirmIssue items={confirm.items} action={confirm.action} run={act} close={()=>setConfirm(null)}
   restore={()=>confirmOrigin.current?.isConnected?confirmOrigin.current.focus():searchEl.current?.focus()}/>}
  {exportSet&&<ExportErrors query={query} ids={picked.map(i=>i.id)} initialSet={exportSet} allowed={manage} close={()=>setExport(null)}
   restore={()=>expOrigin.current?.isConnected?expOrigin.current.focus():searchEl.current?.focus()}/>}
 </div>;
}
