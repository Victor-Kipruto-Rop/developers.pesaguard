"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as Tabs from "@radix-ui/react-tabs";
import { Activity, ArrowUpRight, CircleCheck, CircleDot, Copy, Download, Ellipsis, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { canRetry, deliveriesOf, eventDocument, eventSource, payloadOf, replayEndpoints, statusOf,
 type Delivery,type EventRow,type Operation,type Query,type Status } from "../lib/events-monitor";
import { JsonBody, Pairs, saveLogFile, time, useLogCopy } from "./request-log-detail";
import { NotificationSlot, useNotification } from "./notifications";

export function EventStatus({status}:{status:Status}){
 const tone=status==="Delivered"?"good":status==="Failed"?"bad":status==="Retrying"?"rl-redirect":status==="Not subscribed"?"ev-neutral":"warn";
 return <span className={"pill "+tone}>{status}</span>;
}
const requestHref=(id:string)=>"/logs/?"+new URLSearchParams({q:id,date:"30d"});
export function EventMenu({row,query,manage,open,replay,more=false}:{row:EventRow;query:Query;manage:boolean;
 open:(tab:string,trigger?:HTMLElement)=>void;replay:(trigger?:HTMLElement)=>void;more?:boolean}){
 const copy=useLogCopy(), notify=useNotification(), trigger=useRef<HTMLButtonElement>(null), switched=useRef(false);
 const available=manage&&replayEndpoints(row,query.changes).length>0;
 return <Dropdown.Root onOpenChange={visible=>{if(visible)switched.current=false;}}><Dropdown.Trigger asChild>
  <button type="button" ref={trigger} className="icon-button key-action-trigger" aria-label={more?"More event actions":"Actions for "+row.id}><Ellipsis size={18}/></button>
 </Dropdown.Trigger><Dropdown.Portal><Dropdown.Content className="key-action-menu rl-menu" sideOffset={5} align="end" collisionPadding={8}
  onCloseAutoFocus={e=>{if(switched.current)e.preventDefault();}}>
  {!more&&<Dropdown.Item className="key-action-item" onSelect={()=>{switched.current=true;open("overview",trigger.current??undefined);}}><Activity size={15}/> View details</Dropdown.Item>}
  <Dropdown.Item className="key-action-item" onSelect={()=>void copy(row.id,"Event ID copied.")}><Copy size={15}/> Copy event ID</Dropdown.Item>
  <Dropdown.Item className="key-action-item" onSelect={()=>void copy(row.type,"Event type copied.")}><Copy size={15}/> Copy event type</Dropdown.Item>
  <Dropdown.Item className="key-action-item" onSelect={()=>void copy(JSON.stringify(payloadOf(row),null,2),"Sanitized event payload copied.")}><Copy size={15}/> Copy sanitized payload</Dropdown.Item>
  <Dropdown.Item className="key-action-item" onSelect={()=>{try{saveLogFile(JSON.stringify(eventDocument(row,query),null,2),row.id+".json","application/json");notify("success","Event JSON downloaded.");}catch{notify("error","Unable to download this event.");}}}><Download size={15}/> Download event JSON</Dropdown.Item>
  {row.request?<Dropdown.Item className="key-action-item" asChild><Link href={requestHref(row.request)}><ArrowUpRight size={15}/> View related request</Link></Dropdown.Item>:
    <Dropdown.Item className="key-action-item" disabled><ArrowUpRight size={15}/> No linked request</Dropdown.Item>}
  <Dropdown.Item className="key-action-item" onSelect={()=>{switched.current=!more;open("deliveries",trigger.current??undefined);}}><CircleDot size={15}/> View webhook deliveries</Dropdown.Item>
  <Dropdown.Item className="key-action-item" disabled={!available} onSelect={()=>{switched.current=true;replay(trigger.current??undefined);}}><RotateCcw size={15}/> {available?"Replay event":manage?"Replay unavailable: no eligible endpoint":"Replay requires manage access"}</Dropdown.Item>
 </Dropdown.Content></Dropdown.Portal></Dropdown.Root>;
}
function CopyId({label,value}:{label:string;value:string}){
 const copy=useLogCopy();
 return <div className="ev-copy-line"><span>{label}</span><code>{value}</code>
  <button className="icon-button key-action-trigger" type="button" aria-label={"Copy "+label.toLowerCase()} onClick={()=>void copy(value,label+" copied.")}><Copy size={14}/></button>
 </div>;
}
function DeliveryDetail({row,delivery,manage,act}:{row:EventRow;delivery:Delivery;manage:boolean;act:(d:Delivery)=>void}){
 const received=delivery.attempts.filter(d=>d.code!==null).at(-1);
 return <section className="ev-delivery-detail" aria-label="Delivery details">
  <div className="card-head"><h3>Delivery details</h3><EventStatus status={delivery.status}/></div>
  <Pairs items={{"Delivery ID":delivery.id,"Destination URL":delivery.endpoint.url,"Response duration":received?.ms==null?"Not available":received.ms+" ms",
    "Delivery timestamp":delivery.last?time(delivery.last):"Not attempted","Next scheduled retry":delivery.next?time(delivery.next):"None scheduled",
    "Failure reason":delivery.failure??"None recorded"}}/>
  <h3>Attempt history</h3>
  {!delivery.attempts.length?<p className="muted">No attempts yet.</p>:<ol className="rl-timeline">{delivery.attempts.map(item=><li key={item.id}>
    <div><strong>{item.kind} · {item.outcome}</strong><br/><code>{item.id}</code><br/><small className="muted">{time(item.at)}</small></div>
    <div>{item.code??"—"}{item.ms!==null?" · "+item.ms+" ms":""}{item.signed&&<small className="muted"> · Fresh sample signature</small>}</div>
  </li>)}</ol>}
  <details className="rl-disclosure"><summary>Sanitized request headers</summary><div><Pairs items={{"Content-Type":"application/json","X-PesaGuard-Event-ID":row.id,"X-Webhook-Signature":"[redacted]"}}/></div></details>
  <details className="rl-disclosure"><summary>Sanitized response headers</summary><div>{received?<Pairs items={{"Content-Type":"application/json"}}/>:<p className="muted">No response headers recorded.</p>}</div></details>
  <details className="rl-disclosure"><summary>Sanitized response body</summary><div><JsonBody light body={received?{status:received.code===200?"acknowledged":"temporarily_unavailable",sample:true}:undefined} empty="No response body"/></div></details>
  {manage&&canRetry(row,delivery)&&<button type="button" className="secondary" onClick={()=>act(delivery)}><RotateCcw size={15}/> Retry delivery</button>}
 </section>;
}
export function EventDrawer({row,query,tab,setTab,navigate,close,restore,manage,act}:{row:EventRow;query:Query;tab:string;
 setTab:(tab:string)=>void;navigate:(row:EventRow)=>void;close:()=>void;restore:()=>void;manage:boolean;act:(kind:"Replay"|"Manual retry",delivery?:Delivery)=>void}){
 const details=deliveriesOf(row,query.changes), summary=statusOf(row,query.changes);
 const [selection,select]=useState("");
 const picked=details.find(x=>x.id===selection);
 const relations=useMemo(()=>tab==="related"?eventSource.related(query,row):[],[query,row,tab]);
 const stamp=(at:number)=>time(at);
 const targets=new Set(details.map(d=>d.endpoint.id));
 const audit=query.changes[row.id]?.audit??[];
 const lifecycle=[
  {title:"Event created",at:row.at,note:"Event ID assigned"},
  {title:"Event validated",at:row.at+90,note:"Sample schema "+row.schemaVersion},
  {title:"Event persisted",at:row.at+320,note:"Immutable preview payload"},
  {title:"Event published",at:row.published,note:"Sample event stream"},
  {title:"Webhook subscriptions resolved",at:row.published+20,note:targets.size?targets.size+" subscribed endpoints":"No subscribers"},
  ...(details.length?[{title:"Delivery queued",at:row.published+75,note:"Sample queue only"}]:[]),
  ...details.flatMap(d=>d.attempts.map(a=>({title:a.outcome==="Acknowledged"?"Delivery acknowledged":a.outcome==="Rejected"?"Delivery failed":"Simulation queued",
    at:a.at,note:d.endpoint.name+(a.code?" · HTTP "+a.code:"")+(a.ms!==null?" · "+a.ms+" ms":"")+" · "+a.kind}))),
 ].sort((a,b)=>a.at-b.at);
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/>
  <Dialog.Content className="dialog dialog-detail rl-drawer ev-drawer" onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="rl-detail-header">
   <div><Dialog.Title><code>{row.type}</code></Dialog.Title>
    <Dialog.Description asChild><div className="rl-detail-meta"><EventStatus status={summary}/> {row.scope.env==="test"?"Test mode":"Live mode (simulation)"}
     <span><code>{row.id}</code> · {stamp(row.at)}</span></div></Dialog.Description></div>
   <EventMenu row={row} query={query} manage={manage} more open={setTab} replay={()=>act("Replay")}/>
   <Dialog.Close className="icon-button" aria-label="Close event details"><X size={19}/></Dialog.Close>
  </div>
  <Tabs.Root className="rl-detail-tabs" value={tab} onValueChange={setTab}><Tabs.List className="pg-tab-list rl-tabs" aria-label="Event detail views">
   {[["overview","Overview"],["payload","Payload"],["deliveries","Deliveries"],["timeline","Timeline"],["related","Related events"]].map(([k,v])=><Tabs.Trigger key={k} value={k}>{v}</Tabs.Trigger>)}
  </Tabs.List>
  <Tabs.Content value="overview" className="rl-tabcontent">
   <CopyId label="Event ID" value={row.id}/><CopyId label="Resource ID" value={row.resourceId}/><CopyId label="Correlation ID" value={row.correlation}/><CopyId label="Trace ID" value={row.trace}/>
   {row.request&&<><CopyId label="Request ID" value={row.request}/><Link className="text-link" href={requestHref(row.request)}>View linked request <ArrowUpRight size={13}/></Link></>}
   <Pairs items={{"Event type":row.type,Category:row.category,Source:row.source,"Resource type":row.resourceType,Environment:row.scope.env,"API version":row.apiVersion,
     "Schema version":row.schemaVersion,"Caused by":row.cause??"Not recorded","Created":stamp(row.at),Published:stamp(row.published),"Delivery status":summary,
     "Subscribed endpoints":targets.size,"Successful deliveries":details.filter(d=>d.status==="Delivered").length,"Failed deliveries":details.filter(d=>d.status==="Failed").length}}/>
  </Tabs.Content>
  <Tabs.Content value="payload" className="rl-tabcontent"><JsonBody body={payloadOf(row)} light filename={row.id+"-payload.json"} empty="No payload"/></Tabs.Content>
  <Tabs.Content value="deliveries" className="rl-tabcontent">
   <p className="muted">These delivery records are illustrative. The preview never sends a webhook.</p>
   {details.length?<div className="table-scroll ev-delivery-scroll" role="region" aria-label="Delivery history" tabIndex={0}><table className="ev-delivery-table">
    <thead><tr>{["Endpoint","Status","HTTP response","Duration","Attempts","Last attempted","Actions"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{details.map(d=>{
     const attempted=d.attempts.filter(a=>a.code!==null).at(-1);
     return <tr key={d.id}><td><strong>{d.endpoint.name}</strong><small>{d.endpoint.url}</small></td><td><EventStatus status={d.status}/></td>
      <td>{attempted?.code??"—"}</td><td>{attempted?.ms==null?"—":attempted.ms+" ms"}</td><td>{d.attempts.filter(a=>a.outcome!=="Queued").length}{d.attempts.some(a=>a.outcome==="Queued")?" + queued":""}</td><td>{d.last?stamp(d.last):"—"}</td>
      <td><button type="button" className="text-link" aria-expanded={selection===d.id} onClick={()=>select(d.id===selection?"":d.id)}>View</button></td></tr>;
    })}</tbody>
   </table></div>:<p className="state">No webhook deliveries. This event was not subscribed.</p>}
   {picked&&<DeliveryDetail row={row} delivery={picked} manage={manage} act={d=>act("Manual retry",d)}/>}
  </Tabs.Content>
  <Tabs.Content value="timeline" className="rl-tabcontent"><p className="muted">Illustrative processing timeline, not production tracing.</p>
   <ol className="rl-timeline">{lifecycle.map((entry,i)=><li key={entry.title+entry.at+i}><div><strong>{entry.title}</strong><br/><small>{entry.note}</small></div>
    <div><code>{entry.at-row.at<60000?"+"+(entry.at-row.at)+" ms":stamp(entry.at)}</code><br/><small className="muted">{stamp(entry.at)}</small></div></li>)}</ol>
   {!!audit.length&&<section className="ev-delivery-detail"><h3>Replay and retry audit</h3><ul className="rows">{audit.map(a=><li key={a.id}>
    <span><strong>{a.action} queued</strong><small className="muted">{a.endpoint} · {a.attemptId}</small></span><time dateTime={new Date(a.at).toISOString()}>{stamp(a.at)}</time>
   </li>)}</ul></section>}
  </Tabs.Content>
  <Tabs.Content value="related" className="rl-tabcontent"><p className="muted">Linked by resource, correlation or causation IDs, not timestamps.</p>
   {relations.length?<ul className="ev-related">{relations.map(r=><li key={r.id}><button type="button" onClick={()=>navigate(r)}>
    <CircleDot size={16}/><span><code>{r.type}</code><small>{r.id} · {r.resourceId}</small></span><EventStatus status={statusOf(r,query.changes)}/><ArrowUpRight size={14}/>
   </button></li>)}</ul>:<p className="state">No related events were recorded.</p>}
  </Tabs.Content>
  </Tabs.Root><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function ConfirmOperation({row,query,kind,delivery,busy,close,confirm}:{row:EventRow;query:Query;kind:Operation["kind"];delivery?:Delivery;
 busy:boolean;close:()=>void;confirm:(op:Operation)=>void}){
 const [selected,setSelected]=useState<string[]>([]);
 const eligible=replayEndpoints(row,query.changes);
 const isReplay=kind==="Replay";
 return <Dialog.Root open onOpenChange={v=>{if(!v&&!busy)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog rl-confirm ev-confirm">
  <div className="card-head"><Dialog.Title>{isReplay?"Replay event":"Retry webhook delivery"}</Dialog.Title><Dialog.Close aria-label="Close confirmation" disabled={busy} className="icon-button"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">This queues a sample attempt only. It never sends a webhook or repeats a financial operation. In a real integration, a replay can cause duplicate processing unless the receiver deduplicates by event ID.</Dialog.Description>
  <Pairs items={{"Event type":row.type,"Original event ID":row.id,Environment:row.scope.env==="test"?"Test":"Live (simulation)",...(delivery?{"Destination":delivery.endpoint.name,"Delivery ID":delivery.id}:{})}}/>
  <form className="form" onSubmit={e=>{e.preventDefault();if(isReplay&&selected.length)confirm({kind:"Replay",endpointIds:selected,confirmed:true});
    else if(!isReplay&&delivery)confirm({kind:"Manual retry",deliveryId:delivery.id,confirmed:true});}}>
   {isReplay&&<fieldset><legend>Target webhook endpoints</legend>{eligible.map(endpoint=><label className="ev-check" key={endpoint.id}>
    <input type="checkbox" disabled={busy} checked={selected.includes(endpoint.id)} onChange={e=>setSelected(e.target.checked?[...selected,endpoint.id]:selected.filter(id=>id!==endpoint.id))}/> {endpoint.name}
   </label>)}</fieldset>}
   <div className="inline"><Dialog.Close className="secondary" disabled={busy}>Cancel</Dialog.Close>
    <button type="submit" className="primary" disabled={busy||(isReplay&&!selected.length)}><CircleCheck size={15}/> {busy?"Queuing…":isReplay?"Confirm replay":"Confirm retry"}</button>
   </div>
  </form><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
