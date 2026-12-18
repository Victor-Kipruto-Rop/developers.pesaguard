"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { LockKeyhole, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { accountSource, type AccountAction, type AccountRequest, type TeamScope } from "../lib/team-workspace";
import { NotificationSlot, useNotification } from "./notifications";

type Data = Awaited<ReturnType<typeof accountSource.read>>;
type Decision = "approve" | "decline" | "cancel";
type Intent = {kind:AccountAction} | {kind:Decision;request:AccountRequest};
const date = (value:number) => new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"}).format(value);
const requestLabel = (kind:AccountAction) => kind==="delete"?"Account deletion":"Account suspension";
const titles = {delete:"Request account deletion",suspend:"Request account suspension",approve:"Approve request?",decline:"Decline request?",cancel:"Cancel account request?"};

export function AccountLifecycle({base}:{base:TeamScope}) {
 const [actor,setActor]=useState(base.actorId),[data,setData]=useState<Data|null>(null),[loadError,setLoadError]=useState("");
 const [intent,setIntent]=useState<Intent|null>(null),[all,setAll]=useState(true),[selected,setSelected]=useState<string[]>([]);
 const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[failure,setFailure]=useState("");
 const actionLock=useRef(false),trigger=useRef<HTMLElement|null>(null),heading=useRef<HTMLHeadingElement>(null);
 const notify=useNotification();

 useEffect(()=>{
  let active=true;
  void accountSource.read({...base,actorId:actor}).then(next=>{if(active){setData(next);setLoadError("");}},
    ()=>{if(active){setData(null);setLoadError("This sample account is no longer available.");}});
  return ()=>{active=false;};
 },[actor,base]);

 function open(next:Intent,origin:HTMLElement){
  trigger.current=origin;
  setSelected([]);setAll(true);setConfirmed(false);setFailure("");setIntent(next);
 }

 const waiting=data?.requests.some(r=>r.memberId===actor&&["Pending","Scheduled"].includes(r.status));
 const ready=!!data&&!data.blocker&&data.reviewers.length>0&&!waiting;
 const draft=intent?.kind==="delete"||intent?.kind==="suspend";
 async function submit(){
  if(!intent||actionLock.current||!confirmed||draft&&!all&&!selected.length)return;
  actionLock.current=true;setBusy(true);setFailure("");
  try{
   const scope={...base,actorId:actor};
   if("request" in intent){
    const status=await accountSource.decide(scope,intent.request.id,intent.request.revision,intent.kind);
    notify("success",status==="Scheduled"?"Sample deletion scheduled for 30 days from final approval.":
     status==="Suspended"?"Sample account suspended.":status==="Pending"?"Approval saved. Waiting for the remaining reviewers.":"Sample request "+status.toLowerCase()+".");
   }else{
    await accountSource.request(scope,intent.kind,all?"all":selected,true);
    notify("success","Sample request submitted. No notifications were sent.");
   }
   setData(await accountSource.read(scope));setIntent(null);
  }catch(e){
   setFailure(e instanceof Error?e.message:"Unable to update the sample request.");
  }finally{actionLock.current=false;setBusy(false);}
 }

 return <section className="panel st-panel" aria-labelledby="account-lifecycle-title">
  <header><div><h3 id="account-lifecycle-title" tabIndex={-1} ref={heading}>Personal account</h3>
  <p className="st-help">Request a suspension or deletion. This preview changes sample data only. It sends no notifications and cannot disable or delete a real account.</p></div></header>
  <div className="st-account-controls">
   <label>Preview as a sample member <select className="st-account-select" value={actor} disabled={busy} onChange={e=>{setData(null);setActor(e.target.value);}}>
    {(data?.personas??[{id:actor,name:"Loading sample member",role:""}]).map(p=><option value={p.id} key={p.id}>{p.name}{p.role?" · "+p.role:""}</option>)}
   </select></label>
   <p className="st-help">Switch to a reviewer here to test their side of the request. This is not an account switch in PesaGuard.</p>
  </div>
  {loadError&&<p role="alert">{loadError}</p>}
  {data&&<>
   <div className="st-row st-danger-row"><LockKeyhole size={18}/><div><strong>Suspend account</strong><small>Blocks sample account access immediately after the required approvals. Keeps account data.</small></div>
    <button className="secondary" disabled={!ready} onClick={e=>open({kind:"suspend"},e.currentTarget)}>Request suspension</button></div>
   <div className="st-row st-danger-row"><TriangleAlert size={18}/><div><strong>Delete account</strong><small>The 30-day cancellation period starts after the last required approval.</small></div>
    <button className="secondary st-danger-text" disabled={!ready} onClick={e=>open({kind:"delete"},e.currentTarget)}>Request deletion</button></div>
   {(data.blocker||waiting||!data.reviewers.length)&&<p className="st-help" role="status">{data.personalSuspended?"This sample account is suspended.":data.blocker||
    (waiting?"You already have an open account request.":"No other active, MFA-verified members can review your request.")}</p>}
   <div className="st-account-requests"><h3>Account request activity</h3>
    {!data.requests.length&&<p className="st-help">No requests to review or track.</p>}
    {[...data.requests].reverse().map(r=>{
     const mine=r.memberId===actor,review=r.status==="Pending"&&!mine&&r.reviewers.some(v=>v.id===actor&&v.approvedAt===null);
     return <article className="st-account-request" key={r.id}>
      <div><strong>{requestLabel(r.kind)}{!mine&&" · "+r.memberName}</strong> <span className="pill">{r.status}</span></div>
      <p className="st-help">{r.reviewers.filter(v=>v.approvedAt!==null).length} of {r.reviewers.length} approved · Requested {date(r.createdAt)}</p>
      <ul aria-label="Reviewer decisions">{r.reviewers.map(v=><li key={v.id}>{v.name}: {v.approvedAt!==null?"Approved":"No approval recorded"}</li>)}</ul>
      {r.scheduledAt!==null&&r.status==="Scheduled"&&<p className="st-help">Sample deletion date: <time dateTime={new Date(r.scheduledAt).toISOString()}>{date(r.scheduledAt)}</time></p>}
      <div className="st-actions">
       {mine&&(r.status==="Pending"||r.status==="Scheduled"&&r.scheduledAt!==null&&r.scheduledAt>Date.now())&&<button className="secondary" onClick={e=>open({kind:"cancel",request:r},e.currentTarget)}>Cancel request</button>}
       {review&&<><button className="secondary" onClick={e=>open({kind:"approve",request:r},e.currentTarget)}>Approve request</button>
        <button className="secondary st-danger-text" onClick={e=>open({kind:"decline",request:r},e.currentTarget)}>Decline request</button></>}
      </div>
     </article>;
    })}
   </div>
  </>}
  {intent&&<Dialog.Root open onOpenChange={open=>{if(!open&&!actionLock.current)setIntent(null);}}><Dialog.Portal>
   <Dialog.Overlay className="overlay"/><Dialog.Content className="dialog st-account-dialog" onCloseAutoFocus={e=>{e.preventDefault();(trigger.current?.isConnected&&!trigger.current.matches(":disabled")?trigger.current:heading.current)?.focus();}}>
    <div className="card-head"><Dialog.Title>{titles[intent.kind]}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close account request" disabled={busy}><X size={18}/></Dialog.Close></div>
    <Dialog.Description className="muted">{draft?"Choose who reviews the request. Everyone selected must approve. Only active members with verified MFA can review.":"This decision applies only to the sample account request."}</Dialog.Description>
    <form className="form st-account-form" onSubmit={e=>{e.preventDefault();void submit();}}>
     {draft&&<fieldset disabled={busy}><legend>Send for approval</legend>
      <label><input type="radio" name="reviewer-mode" checked={all} onChange={()=>setAll(true)}/> All eligible members ({data?.reviewers.length??0})</label>
      <label><input type="radio" name="reviewer-mode" checked={!all} onChange={()=>setAll(false)}/> Selected members</label>
      {!all&&<div className="st-reviewers">{data?.reviewers.map(v=><label key={v.id}><input type="checkbox" checked={selected.includes(v.id)} onChange={e=>setSelected(e.target.checked?[...selected,v.id]:selected.filter(id=>id!==v.id))}/> {v.name}</label>)}</div>}
     </fieldset>}
     {"request" in intent&&<p className="st-help">{requestLabel(intent.request.kind)} · {intent.request.memberName}</p>}
     <label className="st-account-check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Confirm this sample action</label>
     {failure&&<p role="alert" className="rl-invalid">{failure}</p>}
     <div className="st-actions"><Dialog.Close type="button" className="secondary" disabled={busy}>Back</Dialog.Close>
      <button className="primary" type="submit" disabled={busy||!confirmed||draft&&!all&&!selected.length}>{draft?"Submit request":"Confirm decision"}</button></div>
    </form><NotificationSlot/>
   </Dialog.Content>
  </Dialog.Portal></Dialog.Root>}
 </section>;
}
