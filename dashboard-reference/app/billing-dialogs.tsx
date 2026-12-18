"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { Banknote,Check,CircleCheck,Clock3,CreditCard,LockKeyhole,Receipt,RefreshCw,ShieldCheck,Smartphone,X } from "lucide-react";
import { useState,type ReactNode } from "react";
import Link from "next/link";
import { NotificationSlot } from "./notifications";
import { ResourceLink } from "./resource-link";
import { conflicts,formatDate,mask,money,outcomes,payable,plans,quote,sampleMethod,type Billing,type Cycle,type Invoice,type Method,type Payment,type PlanId,type Rail,start,check,finishTimeout,type Scope,updatePlan } from "../lib/billing";
export type Change = {id:PlanId;cycle:Cycle};
export type Act=(fn:()=>Billing,message:string,tone?:"success"|"info"|"payment")=>boolean;
export function BillingDialog({title,description,close,restore,wide=false,children}:{title:string;description:string;close:()=>void;restore:()=>void;wide?:boolean;children:ReactNode}){
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/>
 <Dialog.Content className={"dialog dialog-detail billing-drawer"+(wide?" billing-drawer-wide":"")} onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
 <div className="card-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close billing drawer"><X size={18}/></Dialog.Close></div>
 <Dialog.Description className="muted">{description}</Dialog.Description>{children}<NotificationSlot/></Dialog.Content></Dialog.Portal></Dialog.Root>;
}
const asset:Partial<Record<Method["brand"],string>>={"Visa":"/billing-logos/visa.svg","Mastercard":"/billing-logos/mastercard.svg","M-Pesa":"/billing-logos/mpesa.svg"};
export function Brand({name}:{name:Method["brand"]}) {
 const [failed,setFailed]=useState(false);return <span className="billing-brand">{asset[name]&&!failed?<img src={asset[name]} alt={name} onError={()=>setFailed(true)}/>:name}</span>;
}
export function InfoRows({rows}:{rows:[string,ReactNode][]}){return <dl className="billing-facts">{rows.map(([a,b])=><div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>;}
export function Checkout({data,scope,change,invoice,act,go,stop}:{data:Billing;scope:Scope;change?:Change;invoice?:Invoice;act:Act;go:()=>void;stop:()=>void}){
 const [rail,setRail]=useState<Rail>("mpesa"),[brand,setBrand]=useState<"Visa"|"Mastercard">("Visa");
 const [outcome,setOutcome]=useState<typeof outcomes[number]>("Success"),[phone,setPhone]=useState("0700000000");
 const q=invoice??quote(data,change!.id,change!.cycle), amount=invoice?invoice.total-invoice.paid:q.total;
 const paymentOptions=outcomes.filter(x=>rail==="mpesa"?!/Card|Authentication/.test(x):x!=="Invalid test number");
 return <form className="billing-checkout" onSubmit={e=>{e.preventDefault();if(act(()=>start(scope,data.revision,{invoice:invoice?.id,plan:change?.id,cycle:change?.cycle??data.cycle,rail,brand,phone,outcome}),"Sample checkout started. No funds moved.","info"))go();}}>
 <div className="billing-stack"><h3>Payment details</h3><fieldset className="billing-choices"><legend>Payment method</legend>
 <label><input type="radio" name="rail" checked={rail==="mpesa"} onChange={()=>{setRail("mpesa");setOutcome("Success");}}/><Brand name="M-Pesa"/><span><b>M-Pesa</b><small>Preview a one-time phone prompt.</small></span></label>
 <label><input type="radio" name="rail" checked={rail==="card"} onChange={()=>{setRail("card");setOutcome("Success");}}/><Brand name="Visa"/><Brand name="Mastercard"/><span><b>Credit or debit card</b><small>Preview a hosted checkout.</small></span></label></fieldset>
 {rail==="mpesa"?<label className="billing-field">Sample phone number<div className="billing-phone"><span>+254</span><input value={phone} onChange={e=>setPhone(e.target.value)} inputMode="tel" autoComplete="off" maxLength={20} required aria-label="Sample phone number"/></div><small>Use 0700000000. Never enter a real number or PIN here.</small></label>:
 <><label className="billing-field">Sample card network<select value={brand} onChange={e=>setBrand(e.target.value as typeof brand)}><option>Visa</option><option>Mastercard</option></select></label><p className="billing-note"><LockKeyhole size={15}/> No card number or CVV is collected here.</p></>}
 <label className="billing-field">Simulated provider outcome<select value={outcome} onChange={e=>setOutcome(e.target.value as typeof outcome)}>{paymentOptions.map(o=><option key={o}>{o}</option>)}</select></label>
 </div><section className="billing-order"><h3>Order summary</h3><InfoRows rows={[
 ["Plan",plans[q.plan].name],["Cycle",q.cycle==="annual"?"Annual":"Monthly"],["Subscription price",money(q.subtotal)],["Annual savings",q.discount?money(q.discount):"None"],["Unused time credit",q.credit?money(q.credit):"None"],["Tax","Not calculated in demo"],["Reference",invoice?.id??"Assigned after verification"],["Next renewal",formatDate(q.end)],
 ]}/><div className="billing-order-total"><strong>Total payable</strong><strong>{money(amount)}</strong></div><p><ShieldCheck size={15}/> Demo only. No automatic renewal or real payment.</p><button className="primary" disabled={!scope.manage}>Simulate {money(amount)} payment</button><button type="button" className="secondary" onClick={stop}>Back</button></section></form>;
}
export function PaymentStatus({data,payment:p,scope,act,back,viewInvoice,retry}:{data:Billing;payment:Payment;scope:Scope;act:Act;back:()=>void;viewInvoice:(id:string)=>void;retry:()=>void}){
 const verified=p.status==="Verified (demo)", failed=p.status==="Failed";
 const noticeSuccess="Sample payment status updated.";
 return <div className="billing-stack"><div className={"billing-result "+(verified?"success":failed?"failed":"")} role="status">
 {verified?<CircleCheck size={28}/>:failed?<Banknote size={28}/>:<Clock3 size={28}/>}<div><h3>{verified?"Sample payment confirmed":p.status}</h3><p>{p.message}</p></div></div>
 <InfoRows rows={[["Amount",money(p.amount)],["Method",mask(p.method)],["Reference",p.receipt??p.id],["Plan",plans[p.quote?.plan??data.invoices.find(i=>i.id===p.invoice)?.plan??data.plan].name],
 ["Invoice",p.settledInvoice??p.invoice??"Not issued"],["Renewal",verified?formatDate(data.end):"Not confirmed"]]}/>
 {p.method.brand==="M-Pesa"&&!verified&&!failed&&<p className="billing-note"><Smartphone size={16}/> In a live checkout, approve the prompt on your phone. This demo does not send a prompt.</p>}
 <div className="billing-actions">{verified?<><button className="primary" onClick={()=>p.settledInvoice&&viewInvoice(p.settledInvoice)}>View invoice and receipt</button><button className="secondary" onClick={back}>View subscription</button><Link className="secondary" href="/">Go to dashboard</Link></>:
 failed?<><button className="primary" disabled={!scope.manage} onClick={retry}>Review and retry</button><button className="secondary" onClick={back}>Close</button></>:
 <>{p.status==="Authentication required"?<button className="primary" disabled={!scope.manage} onClick={()=>act(()=>check(scope,data.revision,p.id,true),noticeSuccess,"payment")}>Complete demo card authentication</button>:
 <button className="primary" disabled={!scope.manage} onClick={()=>act(()=>check(scope,data.revision,p.id),noticeSuccess,"payment")}><RefreshCw size={15}/> Check payment status</button>}
 {p.outcome==="Timed out"&&p.status==="Verification pending"&&<button className="secondary" disabled={!scope.manage} onClick={()=>act(()=>finishTimeout(scope,data.revision),"Sample provider confirmed failure.","payment")}>Simulate final provider response</button>}
 <button className="secondary" onClick={back}>Cancel waiting</button></>}</div></div>;
}
export function ChangeDialog({data,scope,change,act,close}:{data:Billing;scope:Scope;change:Change;act:Act;close:()=>void}){
 const [reason,setReason]=useState(""), exceeding=conflicts(data,change.id);
 const lost=plans[data.plan].features.filter(x=>!plans[change.id].features.includes(x));
 return <form className="billing-stack" onSubmit={e=>{e.preventDefault();if(act(()=>updatePlan(scope,data.revision,change.id,change.cycle,reason),"Sample plan change scheduled."))close();}}>
 <InfoRows rows={[["Current plan",plans[data.plan].name],["Next plan",plans[change.id].name],["Effective date",formatDate(data.end)],["Access until then","Current plan stays active"]]}/>
 {!!lost.length&&<section className="billing-note-list"><strong>Current benefits affected</strong><ul>{lost.map(l=><li key={l}>{l}</li>)}</ul></section>}
 {!!exceeding.length&&<section className="billing-note-list"><strong>Over the new limits</strong><ul>{exceeding.map(l=><li key={l}>{l}</li>)}</ul></section>}
 <p className="billing-note">Existing keys, members and webhook endpoints will not be deleted.</p>
 {change.id==="developer"&&<label className="billing-field">Cancellation reason (optional)<textarea value={reason} maxLength={250} onChange={e=>setReason(e.target.value)}/></label>}
 <div className="billing-actions"><button className="primary" disabled={!scope.manage}>{change.id==="developer"?"Schedule cancellation":"Schedule change"}</button><button type="button" className="secondary" onClick={close}>Keep current plan</button></div></form>;
}
export function InvoiceDetail({i,scope,download,pay}:{i:Invoice;scope:Scope;download:(receipt:boolean)=>void;pay:()=>void}) {
 return <div className="billing-stack"><div className="billing-invoice-brand"><img src="/favicon.ico" alt="" width={24} height={24}/><strong>PesaGuard</strong><span className="pill">Sample document</span></div>
 <InfoRows rows={[["Status",i.status],["Issued",formatDate(i.issued)],["Due",formatDate(i.due)],["Period",formatDate(i.start)+" to "+formatDate(i.end)],["Billed to",i.billTo.business],["Billing address",i.billTo.address],["Plan",plans[i.plan].name]]}/>
 <div className="billing-order"><h3>{i.description}</h3><InfoRows rows={[["Subtotal",money(i.subtotal)],["Discount",money(i.discount)],["Unused time credit",money(i.credit)],["Tax","Not calculated in demo"],["Total",money(i.total)],["Paid",money(i.paid)],["Refunded",money(i.refunded)],["Outstanding",money(payable(i)?i.total-i.paid:0)],["Method",i.method??"Not recorded"],["Reference",i.ref??"Not recorded"]]}/></div>
 <div className="billing-actions">{payable(i)&&<button className="primary" onClick={pay} disabled={!scope.manage}>Pay sample invoice</button>}<button className="secondary" onClick={()=>download(false)}>Download sample PDF</button>{i.status==="Paid"&&<button className="secondary" onClick={()=>download(true)}>Download sample receipt</button>}<ResourceLink className="text-link" resource="support">Billing support</ResourceLink></div>
 <p className="muted">For demonstration only. Not a tax invoice or proof of payment.</p></div>;
}
export function AddMethod({onAdd}:{onAdd:(m:Method)=>void}){
 const [kind,setKind]=useState<"Visa"|"Mastercard"|"M-Pesa">("Visa");
 return <form className="billing-stack" onSubmit={e=>{e.preventDefault();onAdd(kind==="M-Pesa"?sampleMethod("mpesa"):sampleMethod("card",kind));}}>
 <p className="billing-note"><CreditCard size={16}/> Only prefilled sample methods can be saved. A saved M-Pesa number is not permission to debit it.</p>
 <label className="billing-field">Payment method<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option>Visa</option><option>Mastercard</option><option>M-Pesa</option></select></label>
 <div className="billing-method-preview"><Brand key={kind} name={kind}/><strong>{mask(kind==="M-Pesa"?sampleMethod("mpesa"):sampleMethod("card",kind))}</strong></div>
 <button className="primary"><Check size={15}/> Save sample method</button></form>;
}
