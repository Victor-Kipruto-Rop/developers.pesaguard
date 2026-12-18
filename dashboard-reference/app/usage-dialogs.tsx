"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { useQuery } from "@tanstack/react-query";
import { Copy, Download, ExternalLink, X } from "lucide-react";
import Link from "next/link";
import { useEffect,useMemo,useRef,useState } from "react";
import { alertResources,initialAlert,thresholdLabel,windows,type Alert,type AlertInput } from "../lib/usage-alerts";
import { activeBounds,bytes,dates,requestHref,reports,SNAPSHOT,usageSource,type Filters,type Query,type Quota,type Report,type UsageRow } from "../lib/usage";
import { NotificationSlot,useNotification } from "./notifications";
import { dateInput,num } from "./request-log-controls";
import { Pairs,saveLogFile,time,useLogCopy } from "./request-log-detail";
import { UsagePlot,colors } from "./usage-chart";

export const ratio=(a:number,b:number,digits=1)=>b?(a/b*100).toLocaleString("en-KE",{maximumFractionDigits:digits})+"%":"—";
export const pct=(n:number)=>n.toLocaleString("en-KE",{maximumFractionDigits:1})+"%";
export const delta=(n:number,prev?:number)=>prev?((n-prev)/prev*100).toLocaleString("en-KE",{maximumFractionDigits:1,signDisplay:"exceptZero"})+"%":null;
export const dateSpan=(b:[number,number])=>Number.isFinite(b[0])&&Number.isFinite(b[1])&&b[0]<b[1]?dateInput(b[0])+" to "+dateInput(b[1]-1)+" UTC":"No valid dates";
export const quotaValue=(q:Quota,value:number)=>q.unit==="bytes"?bytes(value):num(value);
export function DateField({filters,onChange}:{filters:Filters;onChange:(p:Partial<Filters>)=>void}){
 return <label>Date range<select value={filters.date} onChange={e=>onChange(e.target.value==="custom"?
  {date:"custom",from:filters.from||dateInput(SNAPSHOT-7*86400000),to:filters.to||dateInput(SNAPSHOT-1),bucket:""}:{date:e.target.value,from:"",to:"",bucket:""})}>
  {Object.entries(dates).map(([key,label])=><option key={key} value={key}>{label}</option>)}
 </select></label>;
}
export function DatesCustom({filters,onChange}:{filters:Filters;onChange:(p:Partial<Filters>)=>void}){
 return filters.date==="custom"?<div className="rl-range">
  <label>From (UTC)<input required type="date" value={filters.from} onChange={e=>onChange({from:e.target.value,bucket:""})}/></label>
  <label>Through (UTC)<input required type="date" min={filters.from||undefined} value={filters.to} onChange={e=>onChange({to:e.target.value,bucket:""})}/></label>
 </div>:null;
}
export function ExportUsage({query,allowed,resource,close,restore}:{query:Query;allowed:boolean;resource?:string;close:()=>void;restore:()=>void}){
 const notify=useNotification(),[report,setReport]=useState<Report>(resource==="key"?"key":resource==="endpoint"?"endpoint":resource==="webhook"?"webhook":"complete");
 const [format,setFormat]=useState<"csv"|"json">("csv"),[filters,setFilters]=useState(query.filters),[busy,setBusy]=useState(false);
 const job=useRef<AbortController|null>(null);
 useEffect(()=>()=>job.current?.abort(),[]);
 const b=activeBounds(filters), valid=b[1]>b[0];
 async function run(){
  if(!valid||!allowed||job.current)return;
  const ac=new AbortController();job.current=ac;setBusy(true);
  try{
   const out=await usageSource.export({...query,filters},report,format,allowed,ac.signal);
   if(ac.signal.aborted)return;
   if(!out.count){notify("warning","No usage data matches this export.");return;}
   saveLogFile(out.body,`pesaguard-${query.scope.env}-usage-${report}.${format}`,format==="csv"?"text/csv":"application/json");
   notify("success","Usage report exported.");close();
  }catch(e){if(!ac.signal.aborted)notify("error",e instanceof Error?e.message:"Unable to export usage.");}
  finally{job.current=null;if(!ac.signal.aborted)setBusy(false);}
 }
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog rl-export"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="card-head"><Dialog.Title>Export usage</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close export"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">Uses the active filters and selected scope. Reports include sample aggregates, never credentials or payload contents.</Dialog.Description>
  <form className="form" onSubmit={e=>{e.preventDefault();void run();}}>
   <label>Report type<select value={report} onChange={e=>setReport(e.target.value as Report)}>{Object.entries(reports).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <DateField filters={filters} onChange={p=>setFilters({...filters,...p})}/><DatesCustom filters={filters} onChange={p=>setFilters({...filters,...p})}/>
   <label>File format<select value={format} onChange={e=>setFormat(e.target.value as "csv"|"json")}><option value="csv">CSV</option><option value="json">JSON</option></select></label>
   <Pairs items={{Environment:query.scope.env==="test"?"Test mode":"Live mode (sample)",Range:dateSpan(b)}}/>
   {busy&&<p role="status">Preparing report…</p>}{!valid&&<p role="alert" className="rl-invalid">Select a valid date range with sample data.</p>}
   <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button type="submit" className="primary" disabled={!allowed||!valid||busy}><Download size={15}/> {busy?"Exporting…":"Export usage"}</button></div>
  </form><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export type Selection={kind:"key"|"endpoint"|"webhook";row:UsageRow}|{kind:"quota";row:Quota};
export function DetailUsage({selected,query,exportReport,allowed,close,restore}:{selected:Selection;query:Query;allowed:boolean;exportReport:(q:Query,kind:string)=>void;close:()=>void;restore:()=>void}){
 const [tab,setTab]=useState("overview"),copy=useLogCopy();
 const drill=useMemo<Query>(()=>({...query,filters:{...query.filters,
  ...(selected.kind==="key"?{key:selected.row.id}:selected.kind==="endpoint"?{endpoint:selected.row.id}:selected.kind==="webhook"?{resource:"webhook",hook:selected.row.id}:{})}}),[query,selected]);
 const result=useQuery({queryKey:["usage-drill",drill],queryFn:({signal})=>usageSource.data(drill,signal),retry:false});
 const activity=useQuery({queryKey:["usage-activity",drill],enabled:tab==="recent"&&selected.kind!=="webhook",
  queryFn:({signal})=>usageSource.activity(drill,selected.kind==="quota"?undefined:selected.row,signal),retry:false});
 const detail=selected.kind==="webhook"?selected.row:result.data?.total;
 const title=selected.kind==="endpoint"?selected.row.identifier:selected.row.name;
 const ref=selected.kind==="quota"?selected.row.id:selected.row.identifier;
 const values=detail?{Requests:num(detail.requests),"Success rate":ratio(detail.success,detail.requests),"Failed requests":num(detail.fail),"Average latency":detail.requests?detail.latency+" ms":"—",
  "P95 latency":detail.requests?detail.p95+" ms":"—","Payload transfer":bytes(detail.bytes),"HTTP 429":num(detail.limited)}:undefined;
 const links=selected.kind==="webhook"?"/events/?"+new URLSearchParams({endpoint:selected.row.id,date:query.filters.date==="30d"?"30d":"7d"}):requestHref(selected.kind==="quota"?undefined:selected.row,drill.filters);
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail rl-drawer us-drawer"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="card-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close usage details"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">{query.scope.env==="test"?"Test mode":"Live mode (sample)"} · {dateSpan(activeBounds(drill.filters))}</Dialog.Description>
  <div className="inline us-detail-actions"><button className="secondary" type="button" onClick={()=>void copy(ref,"Resource identifier copied.")}><Copy size={14}/> Copy resource identifier</button>
   <Link href={links} className="secondary">{selected.kind==="webhook"?"View related deliveries":"View request logs"} <ExternalLink size={14}/></Link>
   <button className="secondary" type="button" disabled={!allowed} onClick={()=>exportReport(drill,selected.kind)}><Download size={14}/> Export resource usage</button></div>
  <Tabs.Root value={tab} onValueChange={setTab} className="rl-detail-tabs"><Tabs.List className="pg-tab-list">
   <Tabs.Trigger value="overview">Overview</Tabs.Trigger><Tabs.Trigger value="requests">Request breakdown</Tabs.Trigger>
   <Tabs.Trigger value="performance">Performance</Tabs.Trigger><Tabs.Trigger value="recent">Recent activity</Tabs.Trigger>
  </Tabs.List>
  {result.isError&&<p className="state" role="alert">Unable to load usage data. <button type="button" className="text-link" onClick={()=>void result.refetch()}>Retry</button></p>}
  {result.isPending&&<p className="state" role="status">Loading usage details…</p>}
  <Tabs.Content value="overview" className="rl-tabcontent">
   {selected.kind==="quota"&&<><h3>{selected.row.recurring?"Current quota period":"Persistent inventory"}</h3><Pairs items={{Used:quotaValue(selected.row,selected.row.used),
    Limit:selected.row.limit===null?"Unlimited":quotaValue(selected.row,selected.row.limit)}}/><h3>Filtered analytical usage</h3></>}
   {selected.kind==="webhook"&&detail?<Pairs items={{"Unique events":num(detail.events),"Delivery attempts":num(detail.attempts),"Successful deliveries":num(detail.webOk),
    "Failed deliveries":num(detail.webFail),"Retry attempts":num(detail.retry),"Payload transfer":bytes(detail.webBytes)}}/>:values&&<Pairs items={{Identifier:ref,...values}}/>}
  </Tabs.Content>
  <Tabs.Content value="requests" className="rl-tabcontent">{detail&&<Pairs items={selected.kind==="webhook"?
   {"Successful deliveries":num(detail.webOk),"Failed deliveries":num(detail.webFail),"Retried attempts":num(detail.retry)}:
   {"2xx":num(detail.success),"4xx excluding 429":num(detail.client-detail.limited),"429":num(detail.limited),"5xx":num(detail.server)}}/>}
  </Tabs.Content>
  <Tabs.Content value="performance" className="rl-tabcontent">{selected.kind==="webhook"&&detail?<Pairs items={{"Average response time":detail.webMs+" ms","Webhook payload data":bytes(detail.webBytes)}}/>:
   result.data&&<><Pairs items={{"Average latency":result.data.total.latency+" ms","P95 latency":result.data.total.p95+" ms"}}/>
    <UsagePlot items={result.data.rate} series={[{key:"requests",label:"Requests",color:colors.indigo,kind:"area"},{key:"limited",label:"HTTP 429",color:colors.amber}]} ariaLabel="Resource request volume" height={175}/></>}
  </Tabs.Content>
  <Tabs.Content value="recent" className="rl-tabcontent">{selected.kind==="webhook"?<p className="state">Inspect payloads, attempts, and individual delivery records on <Link className="text-link" href={links}>Events</Link>.</p>:
   <><p className="muted">Matching examples from the separate Request Logs preview, not the source of these usage totals.</p>
    {activity.isPending?<p className="state" role="status">Loading examples…</p>:activity.isError?<p className="state" role="alert">Unable to load request examples. <button className="text-link" onClick={()=>void activity.refetch()}>Retry</button></p>:
      activity.data?.length?<ul className="rows">{activity.data.map(r=><li key={r.id}><Link className="text-link" href={"/logs/?date=30d&q="+r.id}><code>{r.id}</code></Link><span>{r.status} · {r.ms} ms · {time(r.at)}</span></li>)}</ul>:
      <p className="state">No matching sample request records.</p>}</>}
  </Tabs.Content>
  </Tabs.Root><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function AlertEditor({alert,env,save,close,restore}:{alert?:Alert;env:string;save:(value:AlertInput)=>void;close:()=>void;restore:()=>void}){
 const [draft,setDraft]=useState<AlertInput>(alert??initialAlert),[error,setError]=useState("");
 const put=(p:Partial<AlertInput>)=>{setDraft(d=>({...d,...p}));setError("");};
 const percentage=draft.thresholdType==="percentage", quotaPercent=percentage&&draft.resource!=="errors";
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail rl-drawer us-drawer"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="card-head"><Dialog.Title>{alert?"Edit usage alert":"Create usage alert"}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close alert"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">Simulation only. No emails or notifications are delivered.</Dialog.Description>
  <form className="form us-alert-form" onSubmit={e=>{e.preventDefault();try{save(draft);}catch(err){setError(err instanceof Error?err.message:"Unable to save this alert.");}}}>
   <label>Alert name<input required maxLength={80} value={draft.name} onChange={e=>put({name:e.target.value})}/></label>
   <label>Resource type<select value={draft.resource} onChange={e=>{
    const resource=e.target.value as AlertInput["resource"];put({resource,thresholdType:resource==="violations"||resource==="bytes"&&env==="Live mode"?"absolute":"percentage",window:resource==="violations"?"hour":"period"});
   }}>{Object.entries(alertResources).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
   <div className="rl-range"><label>Threshold type<select value={draft.thresholdType} onChange={e=>{
    const thresholdType=e.target.value as AlertInput["thresholdType"];put({thresholdType,...(thresholdType==="percentage"&&draft.resource!=="errors"?{window:"period"}:{})});
   }}><option value="percentage" disabled={draft.resource==="violations"||draft.resource==="bytes"&&env==="Live mode"}>Percentage</option>
   <option value="absolute" disabled={draft.resource==="errors"}>{draft.resource==="bytes"?"Payload size (MB)":"Count"}</option></select></label>
   <label>Threshold value<input required type="number" min={percentage||draft.resource==="bytes"?.01:1} max={percentage?100:undefined}
    step={percentage||draft.resource==="bytes"?"any":1} value={Number.isNaN(draft.threshold)?"":draft.threshold} onChange={e=>put({threshold:e.target.valueAsNumber})}/></label></div>
   <label>Evaluation window<select value={draft.window} onChange={e=>put({window:e.target.value as AlertInput["window"]})}>
    {Object.entries(windows).map(([v,label])=><option key={v} value={v} disabled={quotaPercent&&v!=="period"}>{label}</option>)}
   </select></label>
   <label>Notification channel<select value={draft.channel} onChange={e=>put({channel:e.target.value as AlertInput["channel"]})}><option value="email">Email (simulation)</option><option value="in-app">In-app (simulation)</option></select></label>
   {draft.channel==="email"&&<label>Recipient email<input required type="email" autoComplete="off" placeholder="developer@example.invalid" value={draft.email} onChange={e=>put({email:e.target.value})}/></label>}
   <label>Environment<input value={env} readOnly/></label>
   <label className="us-check"><input type="checkbox" checked={draft.enabled} onChange={e=>put({enabled:e.target.checked})}/> Enable alert</label>
   {error&&<p className="rl-invalid" role="alert">{error}</p>}
   <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button className="primary" type="submit">{alert?"Save changes":"Create alert"}</button></div>
  </form><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function AlertConfirm({alert,action,run,close,restore}:{alert:Alert;action:"enabled"|"disabled"|"deleted";run:()=>void;close:()=>void;restore:()=>void}){
 const verb=action==="enabled"?"Enable":action==="disabled"?"Disable":"Delete";
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog rl-confirm"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="card-head"><Dialog.Title>{verb} usage alert?</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close confirmation"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">{alert.name} · {thresholdLabel(alert)}. This only changes the sample rule.</Dialog.Description>
  <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button type="button" className={action==="deleted"?"secondary us-danger":"primary"} onClick={run}>{verb} alert</button></div>
  <NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
