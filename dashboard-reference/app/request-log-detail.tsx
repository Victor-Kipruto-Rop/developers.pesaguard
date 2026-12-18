"use client";

import { ResourceLink } from "./resource-link";
import { errorResource } from "../lib/resources";

import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as Tabs from "@radix-ui/react-tabs";
import { Braces, ChevronDown, Copy, Download, Ellipsis, ExternalLink, History, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { cURL, details, exportRow, playgroundHref, statusText, type Log } from "../lib/request-logs";
import { MOCK_ORIGIN } from "../lib/playground";
import { NotificationSlot, useNotification } from "./notifications";

export const time=(at:number)=>new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"}).format(at)+" UTC";
export function Status({value}:{value:number}){
 return <span className={"pill "+(value<300?"good":value<400?"rl-redirect":value<500?"warn":"bad")} title={statusText(value)}>{value}</span>;
}
export function saveLogFile(data:string,filename:string,mime:string){
 const url=URL.createObjectURL(new Blob([data],{type:mime}));
 try{const a=document.createElement("a");a.href=url;a.download=filename;a.click();}
 finally{window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
export function useLogCopy(){
 const notify=useNotification();
 return async(value:string,label:string)=>{
  try{await navigator.clipboard.writeText(value);notify("success",label);}
  catch{notify("warning","Clipboard is unavailable.");}
 };
}
export function LogMenu({row,onSelect,onEvents,more=false}:{row:Log;onSelect:(el?:HTMLElement)=>void;onEvents:(el?:HTMLElement)=>void;more?:boolean}){
 const copy=useLogCopy(),notify=useNotification(), trigger=useRef<HTMLButtonElement>(null), moved=useRef(false);
 return <Dropdown.Root onOpenChange={open=>{if(open)moved.current=false;}}><Dropdown.Trigger asChild><button ref={trigger} type="button" className="icon-button key-action-trigger" aria-label={more?"More request actions":"Actions for "+row.id}><Ellipsis size={18}/></button></Dropdown.Trigger>
  <Dropdown.Portal><Dropdown.Content className="key-action-menu rl-menu" align="end" sideOffset={5} collisionPadding={8} onCloseAutoFocus={e=>{if(moved.current)e.preventDefault();}}>
   {!more&&<Dropdown.Item className="key-action-item" onSelect={()=>{moved.current=true;onSelect(trigger.current??undefined);}}><History size={15}/> View details</Dropdown.Item>}
   <Dropdown.Item className="key-action-item" onSelect={()=>void copy(row.id,"Request ID copied.")}><Copy size={15}/> Copy request ID</Dropdown.Item>
   <Dropdown.Item className="key-action-item" onSelect={()=>void copy(row.endpoint,"Endpoint copied.")}><Copy size={15}/> Copy endpoint</Dropdown.Item>
   <Dropdown.Item className="key-action-item" onSelect={()=>void copy(cURL(row),"Sanitized cURL command copied.")}><Copy size={15}/> Copy sanitized cURL command</Dropdown.Item>
   <Dropdown.Item className="key-action-item" asChild><Link href={playgroundHref(row)}><ExternalLink size={15}/> Open in API playground</Link></Dropdown.Item>
   <Dropdown.Item className="key-action-item" onSelect={()=>{try{saveLogFile(JSON.stringify(exportRow(row),null,2),row.id+".json","application/json");notify("success","Sanitized request log downloaded.");}catch{notify("error","Unable to download this request log.");}}}><Download size={15}/> Download sanitized request log</Dropdown.Item>
   <Dropdown.Item className="key-action-item" onSelect={()=>{moved.current=!more;onEvents(trigger.current??undefined);}}><History size={15}/> View related events</Dropdown.Item>
  </Dropdown.Content></Dropdown.Portal></Dropdown.Root>;
}
export function Pairs({items}:{items:Record<string,string|number>}){
 return Object.keys(items).length?<dl className="rl-pairs">{Object.entries(items).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>:<p className="muted">None recorded.</p>;
}
function Section({title,children,open=true}:{title:string;children:ReactNode;open?:boolean}){
 return <details open={open} className="rl-disclosure"><summary>{title}<ChevronDown size={15}/></summary><div>{children}</div></details>;
}
const highlight=/("(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|\b(?:true|false|null)\b|-?\b\d+(?:\.\d+)?)/g;
export function JsonBody({body,empty,light=false,filename}:{body:unknown;empty:string;light?:boolean;filename?:string}){
 const [expanded,expand]=useState(true),[raw,setRaw]=useState(false),[pretty,setPretty]=useState(true),[query,setQuery]=useState("");
 const copy=useLogCopy(),notify=useNotification();
 if(body===undefined)return <p className="muted">{empty}</p>;
 const formatted=JSON.stringify(body,null,pretty&&!raw?2:0);
 const parts=raw?[formatted]:formatted.split(highlight);
 const term=query.trim();
 const matches=term?formatted.toLowerCase().split(term.toLowerCase()).length-1:0;
 function marked(value:string){
  if(!term)return value;
  const out:ReactNode[]=[];let start=0,index=0;const lower=value.toLowerCase(),needle=term.toLowerCase();
  while((index=lower.indexOf(needle,start))!==-1){out.push(value.slice(start,index),<mark key={index}>{value.slice(index,index+needle.length)}</mark>);start=index+needle.length;}
  return [...out,value.slice(start)];
 }
 return <div className={light?"rl-json ev-json-light":"rl-json"}>
  <div className="rl-json-buttons">
   <button type="button" className="secondary" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?"Collapse JSON":"Expand JSON"}</button>
   <button type="button" className="secondary" aria-pressed={raw} onClick={()=>setRaw(!raw)}>{raw?"Formatted view":"Raw view"}</button>
   <button type="button" className="secondary" aria-pressed={pretty&&!raw} disabled={raw} onClick={()=>setPretty(!pretty)}>Pretty print</button>
   <button type="button" className="secondary" onClick={()=>void copy(formatted,"Sanitized JSON copied.")}><Copy size={14}/> Copy JSON</button>
   {filename&&<button type="button" className="secondary" onClick={()=>{
    try{saveLogFile(formatted,filename,"application/json");notify("success","Sanitized payload downloaded.");}
    catch{notify("error","Unable to download this payload.");}
   }}><Download size={14}/> Download payload</button>}
  </div>
  {filename&&<p className="muted">{new TextEncoder().encode(JSON.stringify(body)).length} B · Sanitized sample payload</p>}
  {expanded&&<><label className="rl-json-search"><span className="sr-only">Search within JSON</span><input placeholder="Search within JSON" value={query} onChange={e=>setQuery(e.target.value)}/>{term&&<small role="status">{matches} matches</small>}</label>
   <pre className="rl-code" tabIndex={0}><code>{parts.map((part,i)=><span key={i} className={!raw&&i%2?(part.trimEnd().endsWith(":")?"json-key":part.startsWith('"')?"json-string":"json-value"):undefined}>{marked(part)}</span>)}</code></pre></>}
 </div>;
}
function ErrorDetail({row}:{row:Log}){
 const err=details(row).error;
 if(row.status<400)return null;
 return <section className="rl-error-detail"><h3>{row.status} {statusText(row.status)}</h3>
  <p><code>{err?.[1]??"request_failed"}</code> · <code>{row.id}</code></p>
  <p>{err?.[2]??"The sample request failed."} {err?.[3]??"Use the request ID to investigate the failure."}</p>
  <ResourceLink className="text-link" resource={errorResource(row.status)}>Troubleshooting resources <ExternalLink size={13} aria-hidden="true"/></ResourceLink>
 </section>;
}
export function LogDetail({row,view,onView,onClose,restore}:{row:Log;view:string;onView:(v:string)=>void;onClose:()=>void;restore:()=>void}){
 const d=details(row), env=row.scope.env==="test"?"Test":"Live (sample)";
 return <Dialog.Root open onOpenChange={open=>{if(!open)onClose();}}>
  <Dialog.Portal><Dialog.Overlay className="overlay"/>
   <Dialog.Content className="dialog dialog-detail rl-drawer" onCloseAutoFocus={event=>{event.preventDefault();restore();}}>
    <div className="rl-detail-header">
     <div><Dialog.Title><span className="rl-method">{row.method}</span> <code>{row.endpoint}</code></Dialog.Title>
      <Dialog.Description asChild><div className="rl-detail-meta"><Status value={row.status}/> {statusText(row.status)} · {row.ms} ms <span><code>{row.id}</code> · {time(row.at)}</span></div></Dialog.Description></div>
     <LogMenu row={row} more onSelect={()=>onView("overview")} onEvents={()=>onView("related")}/>
     <Dialog.Close className="icon-button" aria-label="Close request details"><X size={19}/></Dialog.Close>
    </div>
    <Tabs.Root className="rl-detail-tabs" value={view} onValueChange={onView}>
     <Tabs.List className="pg-tab-list rl-tabs" aria-label="Request details">
      <Tabs.Trigger value="overview">Overview</Tabs.Trigger><Tabs.Trigger value="request">Request</Tabs.Trigger>
      <Tabs.Trigger value="response">Response</Tabs.Trigger><Tabs.Trigger value="timeline">Timeline</Tabs.Trigger>
      {view==="related"&&<Tabs.Trigger value="related">Related events</Tabs.Trigger>}
     </Tabs.List>
     <Tabs.Content value="overview" className="rl-tabcontent">
      <ErrorDetail row={row}/>
      <Pairs items={{"Request ID":row.id,"Trace ID":row.traceId,"HTTP method":row.method,"Request URL":new URL(row.endpoint,MOCK_ORIGIN).href,
       "Response status":row.status+" "+statusText(row.status),"Response duration":row.ms+" ms",Environment:env,"API version":"v1 (illustrative)",
       "API key name":row.keyName,"Client IP (masked)":"192.0.2.xxx","User agent":"PesaGuard Preview/1.0",
       "Content type":d.responseHeaders["Content-Type"]??"None","Request size":d.requestSize+" B","Response size":d.responseSize+" B",Timestamp:time(row.at)}}/>
     </Tabs.Content>
     <Tabs.Content value="request" className="rl-tabcontent">
      <Section title="Request headers"><Pairs items={d.requestHeaders}/></Section>
      <Section title="Query parameters"><Pairs items={d.query}/></Section>
      <Section title="Request body"><JsonBody body={d.requestBody} empty="No request body"/></Section>
     </Tabs.Content>
     <Tabs.Content value="response" className="rl-tabcontent">
      <div className="inline"><Status value={row.status}/> {statusText(row.status)} <span className="muted">{d.responseSize} B</span></div>
      <ErrorDetail row={row}/><Section title="Response headers"><Pairs items={d.responseHeaders}/></Section>
      <Section title="Response body"><JsonBody body={d.body} empty="No response body"/></Section>
     </Tabs.Content>
     <Tabs.Content value="timeline" className="rl-tabcontent"><p className="muted"><History size={15}/> Illustrative timing, not backend tracing.</p><ol className="rl-timeline">
      {d.timeline.map(stage=><li key={stage.stage}><span>{stage.stage}</span><code>{stage.at} ms</code></li>)}</ol></Tabs.Content>
     <Tabs.Content value="related" className="rl-tabcontent">
      {row.method==="POST"&&row.status===201&&row.category==="Expected payments"?<div className="rl-related"><Braces size={18}/><div><strong>Expected payment recorded (sample)</strong>
       <Pairs items={{"Event ID":"evt_"+row.id.slice(4),"Request ID":row.id,"Timestamp":time(row.at)}}/></div></div>:
       <p>No related sample events were recorded for this request.</p>}
     </Tabs.Content>
    </Tabs.Root>
    <NotificationSlot/>
   </Dialog.Content></Dialog.Portal>
 </Dialog.Root>;
}
