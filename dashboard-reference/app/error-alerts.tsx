"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { Plus,X } from "lucide-react";
import { useEffect,useRef,useState } from "react";
import { categories,levels,statuses } from "../lib/error-monitor";
import { errorAlerts,formDefaults,type AlertDraft,type ErrorAlert } from "../lib/error-alerts";
import { statusText,type Scope } from "../lib/request-logs";
import { NotificationSlot,useNotification } from "./notifications";
import { time } from "./request-log-detail";
function Editor({scope,old,save,close,restore}:{scope:Scope;old?:ErrorAlert;save:(draft:AlertDraft)=>void;close:()=>void;restore:()=>void}){
 const [f,set]=useState<AlertDraft>(old??formDefaults),[error,setError]=useState("");
 const change=(p:Partial<AlertDraft>)=>{set({...f,...p});setError("");};
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail rl-drawer err-drawer"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="card-head"><Dialog.Title>{old?"Edit error alert":"Create error alert"}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close alert"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">Sample evaluation only. No emails or external notifications are sent.</Dialog.Description>
  <form className="form err-alert-form" onSubmit={e=>{e.preventDefault();try{save(f);}catch(err){setError(err instanceof Error?err.message:"Unable to save alert.");}}}>
   <label>Alert name<input required maxLength={80} value={f.name} onChange={e=>change({name:e.target.value})}/></label>
   <div className="rl-range">
    <label>Error category<select value={f.category} onChange={e=>change({category:e.target.value})}><option value="">All categories</option>{categories.map(x=><option key={x}>{x}</option>)}</select></label>
    <label>Severity<select value={f.level} onChange={e=>change({level:e.target.value})}><option value="">All severities</option>{levels.map(x=><option key={x}>{x}</option>)}</select></label>
   </div>
   <label>HTTP status code<select value={f.http} onChange={e=>change({http:e.target.value})}><option value="">All failure statuses</option>{statuses.map(x=><option value={x} key={x}>{x} {statusText(x)}</option>)}</select></label>
   <div className="rl-range">
    <label>Threshold type<select value={f.kind} onChange={e=>change({kind:e.target.value as AlertDraft["kind"]})}><option value="count">Error count</option><option value="percentage">Error rate (%)</option></select></label>
    <label>Threshold value<input required type="number" min={f.kind==="count"?1:.01} step={f.kind==="count"?1:"any"} max={f.kind==="percentage"?100:undefined}
     value={Number.isNaN(f.threshold)?"":f.threshold} onChange={e=>change({threshold:e.target.valueAsNumber})}/></label>
   </div>
   <div className="rl-range">
    <label>Evaluation window<select value={f.minutes} onChange={e=>change({minutes:Number(e.target.value)})}>{[5,10,15,30,60].map(x=><option key={x} value={x}>{x} minutes</option>)}</select></label>
    <label>Cooldown<select value={f.cooldown} onChange={e=>change({cooldown:Number(e.target.value)})}>{[5,15,30,60,120].map(x=><option key={x} value={x}>{x} minutes</option>)}</select></label>
   </div>
   <label>Minimum request volume<input type="number" required min={1} max={100000} step={1} value={Number.isNaN(f.minimum)?"":f.minimum} onChange={e=>change({minimum:e.target.valueAsNumber})}/></label>
   <label>Notification channel<select value={f.channel} onChange={e=>change({channel:e.target.value as AlertDraft["channel"]})}><option value="email">Email (simulation)</option><option value="in-app">In-app (simulation)</option></select></label>
   {f.channel==="email"&&<label>Recipient email<input type="email" required autoComplete="off" placeholder="developer@example.invalid" value={f.email} onChange={e=>change({email:e.target.value})}/></label>}
   <label>Environment<input readOnly value={scope.env==="test"?"Test mode":"Live mode (sample)"}/></label>
   <label className="err-check"><input type="checkbox" checked={f.enabled} onChange={e=>change({enabled:e.target.checked})}/> Enable alert</label>
   <label className="err-check"><input type="checkbox" checked={f.recovery} onChange={e=>change({recovery:e.target.checked})}/> Record sample threshold recovery</label>
   {error&&<p role="alert" className="rl-invalid">{error}</p>}
   <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button type="submit" className="primary">{old?"Save changes":"Create alert"}</button></div>
  </form><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function ErrorAlertSection({scope,manage}:{scope:Scope;manage:boolean}){
 const [state,setState]=useState(()=>manage?errorAlerts.list(scope,manage):null),[edit,setEdit]=useState<"new"|ErrorAlert|null>(null);
 const [change,setChange]=useState<{rule:ErrorAlert;action:"Enabled"|"Disabled"|"Deleted"}|null>(null),[busy,setBusy]=useState(false),[offset,setOffset]=useState(0);
 const origin=useRef<HTMLElement|null>(null),create=useRef<HTMLButtonElement>(null),abort=useRef<AbortController|null>(null),notify=useNotification();
 useEffect(()=>()=>abort.current?.abort(),[]);
 const restore=()=>{if(origin.current?.isConnected)origin.current.focus();else create.current?.focus();};
 async function evaluate(){
  if(abort.current)return;
  const ac=new AbortController();abort.current=ac;setBusy(true);
  try{setState(await errorAlerts.evaluate(scope,manage,offset,ac.signal));notify("success","Sample error alerts evaluated. No notices sent.");}
  catch{if(!ac.signal.aborted)notify("error","Unable to evaluate sample alerts.");}
  finally{abort.current=null;if(!ac.signal.aborted)setBusy(false);}
 }
 return <section className="panel us-panel err-panel" aria-labelledby="err-alerts-title">
  <div className="card-head us-section-head"><div><h2 id="err-alerts-title">Error alerts</h2><p className="muted">Receive notifications when integration errors exceed configured thresholds.</p></div>
   {manage&&<button type="button" ref={create} className="primary" onClick={e=>{origin.current=e.currentTarget;setEdit("new");}}><Plus size={15}/> Create alert</button>}</div>
  {!state?<p className="state">Your role cannot manage error alerts.</p>:<>
   <p className="muted err-alert-note">Sample rules only. Trigger and recovery checks stay in this preview.</p>
   {state.rules.length?<div className="table-scroll us-table-scroll" role="region" aria-label="Error alert rules" tabIndex={0}>
    <table className="rl-table us-table err-alert-table"><thead><tr>{["Alert","Condition","Channel","Status","Last triggered","Last recovery","Actions"].map(x=><th key={x} scope="col">{x}</th>)}</tr></thead>
    <tbody>{state.rules.map(r=><tr key={r.id}><td><strong>{r.name}</strong></td>
     <td>{r.threshold}{r.kind==="percentage"?"% error rate":" errors"} in {r.minutes} min<small className="muted">{r.category||"All categories"} · min {r.minimum} request{r.minimum===1?"":"s"}</small></td>
     <td>{r.channel==="email"?"Email":"In-app"}</td><td><span className={"pill "+(r.enabled?"good":"")}>{r.enabled?"Enabled":"Disabled"}</span><small>{r.status}</small></td>
     <td>{r.lastTriggered?time(r.lastTriggered):"—"}</td><td>{r.lastRecovery?time(r.lastRecovery):"—"}</td>
     <td><div className="inline us-alert-actions">
      <button type="button" className="text-link" aria-label={"Edit "+r.name} onClick={e=>{origin.current=e.currentTarget;setEdit(r);}}>Edit</button>
      <button type="button" className="text-link" aria-label={(r.enabled?"Disable ":"Enable ")+r.name} onClick={e=>{origin.current=e.currentTarget;setChange({rule:r,action:r.enabled?"Disabled":"Enabled"});}}>{r.enabled?"Disable":"Enable"}</button>
      <button type="button" className="text-link us-danger" aria-label={"Delete "+r.name} onClick={e=>{origin.current=e.currentTarget;setChange({rule:r,action:"Deleted"});}}>Delete</button>
     </div></td></tr>)}</tbody></table></div>:<p className="state">No error alerts configured.</p>}
   {state.rules.length>0&&<div className="err-evaluate"><label>Sample evaluation window<select value={offset} onChange={e=>setOffset(Number(e.target.value))}><option value={0}>Latest sample window</option><option value={1800000}>30 minutes earlier</option><option value={3600000}>1 hour earlier</option></select></label>
    <button type="button" className="secondary" disabled={busy} onClick={()=>void evaluate()}>{busy?"Evaluating…":"Evaluate sample alerts"}</button></div>}
  </>}
  {edit&&<Editor scope={scope} old={edit==="new"?undefined:edit} save={draft=>{setState(errorAlerts.save(scope,manage,draft,edit==="new"?undefined:edit.id));notify("success",edit==="new"?"Error alert created.":"Error alert updated.");setEdit(null);}}
   close={()=>setEdit(null)} restore={restore}/>}
  {change&&<Dialog.Root open onOpenChange={v=>{if(!v)setChange(null);}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog rl-confirm" onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
   <div className="card-head"><Dialog.Title>{change.action.slice(0,-1)} error alert?</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close confirmation"><X size={18}/></Dialog.Close></div>
   <Dialog.Description className="muted">{change.rule.name}. This changes only the current sample rule.</Dialog.Description>
   <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button type="button" className="primary" onClick={()=>{
    try{setState(errorAlerts.change(scope,manage,change.rule.id,change.action));notify("success","Error alert "+change.action.toLowerCase()+".");setChange(null);}
    catch(err){notify("error",err instanceof Error?err.message:"Unable to change this alert.");}
   }}>{change.action.slice(0,-1)} alert</button></div><NotificationSlot/>
  </Dialog.Content></Dialog.Portal></Dialog.Root>}
 </section>;
}
