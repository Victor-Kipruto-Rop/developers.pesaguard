"use client";

import { PortalLink, ResourceLink } from "./resource-link";
import { errorResource, resources } from "../lib/resources";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowUpRight,ChevronLeft,ChevronRight,Copy,Ellipsis,Search,X } from "lucide-react";
import Link from "next/link";
import { useMemo,useRef,useState } from "react";
import { actionsFor,guidance,logsHref,trendFor,type ErrorQuery,type Issue,type Level,type Occurrence,type Operation,type State } from "../lib/error-monitor";
import { details,initial,playgroundHref,range,statusText } from "../lib/request-logs";
import { endpointFor } from "../lib/playground";
import { NotificationSlot,useNotification } from "./notifications";
import { JsonBody,Pairs,Status,time,useLogCopy } from "./request-log-detail";
import { num } from "./request-log-controls";
import { UsagePlot,colors } from "./usage-chart";

export function Severity({value}:{value:Level}){return <span className={"pill err-severity "+({Critical:"bad",High:"err-orange",Medium:"warn",Low:""}[value])}>{value}</span>;}
export function Lifecycle({value}:{value:State}){return <span className={"pill "+({New:"rl-redirect",Investigating:"warn",Resolved:"good",Ignored:"",Reopened:"rl-redirect"}[value])}>{value}</span>;}
export const operationLabel:Record<Operation,string>={Investigating:"Mark as investigating",Resolved:"Resolve issue",Ignored:"Ignore issue",Reopened:"Reopen issue"};
export function IssueMenu({item,manage,open,act,more=false}:{item:Issue;manage:boolean;more?:boolean;open:(el?:HTMLElement)=>void;act:(action:Operation,el?:HTMLElement)=>void}){
 const copy=useLogCopy(),trigger=useRef<HTMLButtonElement>(null),moved=useRef(false);
 return <Dropdown.Root onOpenChange={v=>{if(v)moved.current=false;}}><Dropdown.Trigger asChild><button type="button" className="icon-button key-action-trigger"
  aria-label={more?"More issue actions":"Actions for "+item.code+" "+item.id} ref={trigger}><Ellipsis size={17}/></button></Dropdown.Trigger>
  <Dropdown.Portal><Dropdown.Content className="key-action-menu rl-menu" align="end" sideOffset={4} collisionPadding={8} onCloseAutoFocus={e=>{if(moved.current)e.preventDefault();}}>
   {!more&&<Dropdown.Item className="key-action-item" onSelect={()=>{moved.current=true;open(trigger.current??undefined);}}>View issue details</Dropdown.Item>}
   {manage&&actionsFor(item.state).map(action=><Dropdown.Item key={action} className="key-action-item" onSelect={()=>{moved.current=true;act(action,trigger.current??undefined);}}>{operationLabel[action]}</Dropdown.Item>)}
   <Dropdown.Item className="key-action-item" onSelect={()=>void copy(item.id,"Issue ID copied.")}><Copy size={14}/> Copy issue ID</Dropdown.Item>
   <Dropdown.Item className="key-action-item" asChild><ResourceLink resource={errorResource(item.http)}>View documentation <ArrowUpRight size={14} aria-hidden="true"/></ResourceLink></Dropdown.Item>
  </Dropdown.Content></Dropdown.Portal>
 </Dropdown.Root>;
}
function DetailsFor({occurrence,query}:{occurrence:Occurrence;query:ErrorQuery}){
 const r=occurrence.log, data=details(r),copy=useLogCopy();
 return <>
  <div className="inline err-actions"><Link className="secondary" href={logsHref(query.scope,query.filters,r)}>View full request log <ArrowUpRight size={14}/></Link>
   <button className="secondary" type="button" onClick={()=>void copy(r.id,"Request ID copied.")}><Copy size={14}/> Copy request ID</button></div>
  <Pairs items={{"Request ID":r.id,"Trace ID":r.traceId,"HTTP method":r.method,"Request URL":"https://api.example.invalid"+r.endpoint,
   "Response status":r.status+" "+statusText(r.status),"Response duration":r.ms+" ms","Timestamp":time(r.at)}}/>
  <details className="rl-disclosure"><summary>Sanitized request headers</summary><div><Pairs items={data.requestHeaders}/></div></details>
  <details className="rl-disclosure"><summary>Sanitized query parameters</summary><div><Pairs items={data.query}/></div></details>
  <details className="rl-disclosure"><summary>Sanitized request body</summary><div><JsonBody light body={data.requestBody} empty="No request body"/></div></details>
  <details className="rl-disclosure"><summary>Sanitized response headers</summary><div><Pairs items={data.responseHeaders}/></div></details>
  <section aria-labelledby="err-response-body"><h3 id="err-response-body">Error response body</h3>
  <JsonBody light body={r.status===429?{error:{code:occurrence.code,message:occurrence.message,request_id:r.id,
    details:{retry_after_seconds:Number(data.responseHeaders["Retry-After"]??30),sample:true}}}:data.body} empty="No response body" filename={r.id+"-error.json"}/></section>
 </>;
}
function Occurrences({issue,query,inspect}:{issue:Issue;query:ErrorQuery;inspect:(r:Occurrence)=>void}){
 const copy=useLogCopy(),[term,setTerm]=useState(""),[period,setPeriod]=useState("selection"),[page,setPage]=useState(1);
 const source=period==="selection"?issue.occurrences:[...issue.all].reverse(),last=issue.last;
 const [from,to]=period==="selection"||period==="retention"?[-Infinity,Infinity]:range({...initial,date:period},last);
 const rows=source.filter(r=>r.log.at>=from&&r.log.at<=to&&`${r.log.id} ${r.log.method} ${r.route} ${r.log.keyName}`.toLowerCase().includes(term.trim().toLowerCase()));
 const count=Math.max(1,Math.ceil(rows.length/10)),current=Math.min(count,page);
 return <>
  <div className="err-occurrence-controls"><label className="rl-search"><Search size={15}/><span className="sr-only">Search occurrences</span><input type="search" placeholder="Search occurrences" value={term} onChange={e=>{setTerm(e.target.value);setPage(1);}}/></label>
   <label>Occurrence date range<select value={period} onChange={e=>{setPeriod(e.target.value);setPage(1);}}><option value="selection">Current selection</option><option value="24h">24 hours before last seen</option><option value="7d">7 days before last seen</option><option value="30d">30 days before last seen</option><option value="retention">All retained occurrences</option></select></label>
  </div>
  {!rows.length?<p className="state">No matching occurrences.</p>:<div className="table-scroll err-occurrence-scroll" role="region" aria-label="Issue occurrences" tabIndex={0}><table className="rl-table err-small-table">
  <thead><tr>{["Request ID","Method and endpoint","HTTP","Duration","API key","Time","Actions"].map(x=><th key={x} scope="col">{x}</th>)}</tr></thead>
  <tbody>{rows.slice((current-1)*10,current*10).map(r=><tr key={r.id}>
   <td><button type="button" className="text-link" onClick={()=>inspect(r)}><code>{r.log.id}</code></button></td>
   <td><span className="rl-method">{r.log.method}</span> <code>{r.route}</code></td><td><Status value={r.log.status}/></td><td>{r.log.ms} ms</td><td>{r.log.keyName}</td><td>{time(r.log.at)}</td>
   <td><div className="inline"><button className="icon-button key-action-trigger" type="button" aria-label={"Copy request ID "+r.log.id} onClick={()=>void copy(r.log.id,"Request ID copied.")}><Copy size={14}/></button>
    <Link className="text-link" href={logsHref(query.scope,query.filters,r.log)}>Open in Request Logs</Link></div></td>
  </tr>)}</tbody></table></div>}
  <div className="rl-pager"><small>{num(rows.length)} occurrences</small><div><button className="icon-button" type="button" aria-label="Previous occurrences" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button>
   <span>Page {current} of {count}</span><button className="icon-button" type="button" aria-label="Next occurrences" disabled={current===count} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button></div></div>
 </>;
}
export function IssueDrawer({issue,query,bounds,manage,close,restore,action,note,toggle,simulate,startOccurrence}:{issue:Issue;query:ErrorQuery;bounds:[number,number];manage:boolean;startOccurrence?:Occurrence;
 close:()=>void;restore:()=>void;action:(action:Operation,el?:HTMLElement)=>void;note:(s:string)=>void;toggle:(enabled:boolean)=>void;simulate:()=>void}){
 const [tab,setTab]=useState(startOccurrence?"request":"overview"),[request,setRequest]=useState<Occurrence|null>(startOccurrence??null),[draft,setDraft]=useState(""),[error,setError]=useState("");
 const notify=useNotification(),latest=issue.occurrences[0]??issue.all.at(-1)!;
 const chart=useMemo(()=>trendFor(issue.occurrences,bounds),[issue.occurrences,bounds]);
 const peak=[...chart].sort((a,b)=>b.total-a.total)[0];
 const dominant=[...new Map(issue.integrations.map(key=>[key,issue.occurrences.filter(r=>r.log.keyName===key).length])).entries()].sort((a,b)=>b[1]-a[1])[0]?.[0];
 const guide=guidance[issue.http];
 const active=issue.occurrences.find(r=>r.id===request?.id)??request??latest;
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail rl-drawer err-drawer"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
   <div className="rl-detail-header"><div><Dialog.Title><code>{issue.code}</code></Dialog.Title>
    <Dialog.Description asChild><div className="rl-detail-meta"><Status value={issue.http}/><Severity value={issue.level}/><Lifecycle value={issue.state}/>
     <p>{issue.message}</p><span><code>{issue.id}</code> · {query.scope.env==="test"?"Test mode":"Live mode (sample)"}</span></div></Dialog.Description>
    </div><IssueMenu item={issue} manage={manage} more open={()=>setTab("overview")} act={action}/><Dialog.Close className="icon-button" aria-label="Close issue details"><X size={18}/></Dialog.Close></div>
   <Tabs.Root className="rl-detail-tabs" value={tab} onValueChange={setTab}><Tabs.List className="pg-tab-list rl-tabs" aria-label="Issue views">
    {[["overview","Overview"],["occurrences","Occurrences"],["request","Request details"],["guide","Troubleshooting"],["activity","Activity"]].map(([v,l])=><Tabs.Trigger key={v} value={v}>{l}</Tabs.Trigger>)}
   </Tabs.List>
   <Tabs.Content value="overview" className="rl-tabcontent">
    <Pairs items={{"Issue ID":issue.id,"Error code":issue.code,Category:issue.category,Message:issue.message,"HTTP status":issue.http+" "+statusText(issue.http),
     Severity:issue.level,"Lifecycle":issue.state,Environment:query.scope.env,"API version":"v1 (sample)","Selected occurrences":num(issue.occurrences.length),
     "Retained occurrences":num(issue.all.length),"Affected API keys":issue.integrations.join(", "),"Normalized endpoint":issue.method+" "+issue.route,"First seen":time(issue.first),
     "Last seen":time(issue.last),"Most recent request ID":issue.all.at(-1)!.log.id,
     ...(issue.state==="Resolved"&&issue.resolvedAt?{"Resolved at":time(issue.resolvedAt)}:{}),...(issue.state==="Ignored"?{"Ignored until":issue.ignoredUntil?time(issue.ignoredUntil):"Indefinitely"}:{})}}/>
    <h3>Impact in selected range</h3>
    <Pairs items={{"Endpoint/method requests affected":issue.affectedPct===null?"Unavailable":issue.affectedPct.toFixed(2)+"%","Affected integrations":issue.integrations.length,
     Endpoint:issue.route,"Most affected key":dominant??"Unknown","Peak occurrence period":peak&&peak.total?time(peak.start)+" · "+peak.total:"None"}}/>
    <UsagePlot items={chart} height={154} ariaLabel="Issue occurrence trend" series={[{key:"total",label:"Occurrences",color:colors.indigo,kind:"bar"}]}/>
   </Tabs.Content>
   <Tabs.Content value="occurrences" className="rl-tabcontent"><Occurrences issue={issue} query={query} inspect={r=>{setRequest(r);setTab("request");}}/></Tabs.Content>
   <Tabs.Content value="request" className="rl-tabcontent"><DetailsFor key={active.id} occurrence={active} query={query}/></Tabs.Content>
   <Tabs.Content value="guide" className="rl-tabcontent">
    {guide?<><h3>{issue.http} {statusText(issue.http)}</h3><p>{issue.message}</p><h3>Possible causes</h3><ul className="err-guide-list">{guide.causes.map(r=><li key={r}>{r}</li>)}</ul>
     <h3>What to do next</h3><ol className="err-guide-list">{guide.steps.map(r=><li key={r}>{r}</li>)}</ol>
     <h3>Retry guidance</h3><p>{guide.retry} For financial writes, retry only when safe idempotency is supported or after verifying the original outcome.</p>
     <p><strong>Related endpoint:</strong> <code>{issue.method} {issue.route}</code></p>
     <div className="err-resource-links"><PortalLink className="secondary" href={guide.link}>{guide.label}</PortalLink>
      <Link className="secondary" href={logsHref(query.scope,query.filters,latest.log)}>Request Logs</Link>
      <Link className="secondary" href={endpointFor(latest.log.endpoint,latest.log.method)?playgroundHref(latest.log):"/playground/"}>API Playground</Link>
      <Link className="secondary" href="/events/">Events</Link>
      {guide.link!=="/usage/"&&<Link className="secondary" href="/usage/">Usage</Link>}
      {guide.link!==resources.apiReference&&<ResourceLink className="secondary" resource="apiReference">API reference</ResourceLink>}
      {guide.link!==resources.status&&<ResourceLink className="secondary" resource="status">API status</ResourceLink>}
      <ResourceLink className="secondary" resource="support">Developer support</ResourceLink>
     </div></>:<p className="state">Troubleshooting guidance is not available for this error. <ResourceLink className="text-link" resource="support">Developer support</ResourceLink></p>}
   </Tabs.Content>
   <Tabs.Content value="activity" className="rl-tabcontent">
    {manage&&<><label className="err-check"><input type="checkbox" checked={issue.autoReopen} onChange={e=>toggle(e.target.checked)}/> Automatically reopen on a matching occurrence</label>
     {issue.state==="Resolved"&&<button type="button" className="secondary" onClick={simulate}>Simulate a new occurrence</button>}
     <form className="form err-note" onSubmit={e=>{e.preventDefault();try{note(draft);setDraft("");setError("");}catch(err){const message=err instanceof Error?err.message:"Unable to save note.";setError(message);notify("warning",message);}}}>
      <label>Investigation note<textarea required maxLength={350} value={draft} onChange={e=>{setDraft(e.target.value);setError("");}} placeholder="Add a short sample investigation note. No secrets or customer details."/></label>
      {error&&<p role="alert" className="rl-invalid">{error}</p>}<button className="secondary" type="submit">Add note</button>
     </form></>}
    <ol className="rl-timeline">{issue.activity.map(a=><li key={a.id}><div><strong>{a.kind}</strong><br/><small>{a.actor}{a.before&&a.after?" · "+a.before+" → "+a.after:a.after?" · "+a.after:""}</small>
     {a.note&&<p className="muted break">{a.note}</p>}</div><time dateTime={new Date(a.at).toISOString()}>{time(a.at)}</time></li>)}</ol>
   </Tabs.Content>
   </Tabs.Root><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function ConfirmIssue({items,action,run,close,restore}:{items:Issue[];action:Operation;run:(note:string,ignore:number|null)=>void;close:()=>void;restore:()=>void}){
 const [note,setNote]=useState(""),[duration,setDuration]=useState("3600000"),[error,setError]=useState("");
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog rl-confirm err-modal"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="card-head"><Dialog.Title>{items.length===1?operationLabel[action]:operationLabel[action].replace(/ issue$/,"")+" · "+items.length+" selected"}</Dialog.Title>
   <Dialog.Close className="icon-button" aria-label="Close confirmation"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">{items.length===1?<code>{items[0].code}</code>:num(items.length)+" sample issues selected."} This changes issue tracking only. It cannot fix the integration or remove any request records.</Dialog.Description>
  <form className="form" onSubmit={e=>{e.preventDefault();try{run(note,duration==="indefinite"?null:Number(duration));}catch(err){setError(err instanceof Error?err.message:"Unable to update issues.");}}}>
   {action==="Ignored"&&<label>Ignore duration<select value={duration} onChange={e=>setDuration(e.target.value)}><option value="3600000">1 hour</option><option value="86400000">24 hours</option><option value="604800000">7 days</option><option value="indefinite">Indefinitely</option></select></label>}
   <label>{action==="Resolved"?"Resolution note (optional)":"Note (optional)"}<textarea maxLength={350} value={note} onChange={e=>setNote(e.target.value)}/></label>
   {error&&<p role="alert" className="rl-invalid">{error}</p>}
   <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button type="submit" className="primary">Confirm</button></div>
  </form><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
