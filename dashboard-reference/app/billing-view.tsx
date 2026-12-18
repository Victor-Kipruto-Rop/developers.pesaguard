"use client";
import "./billing.css";
import * as Tabs from "@radix-ui/react-tabs";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ArrowDownRight,ArrowRight,ArrowUpRight,CalendarClock,Check,ChevronDown,ChevronLeft,ChevronRight,CircleHelp, CreditCard,Download, FlaskConical,Info,Layers3,MoreHorizontal, Plus, Receipt,Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect,useMemo,useRef,useState,type ReactNode } from "react";
import { advancePeriod,formatDate,inFlight,invoiceStates,issueRenewal,mask,methodChange,metrics,money,outstanding,payable,plans,price,profileFields,read,reactivate,saveProfile,subscriptionStates,totalPaid,type Billing,type Cycle,type Invoice,type Method,type PlanId,type Scope } from "../lib/billing";
import { downloadBillingFile,invoiceCsv,invoicePdf } from "../lib/billing-documents";
import { BillingDialog,AddMethod,Brand,ChangeDialog,Checkout,InfoRows,InvoiceDetail,PaymentStatus,type Change,type Act } from "./billing-dialogs";
import { ResourceLink } from "./resource-link";
import { useNotification } from "./notifications";

const tabs=[["overview","Overview"],["plans","Plans"],["methods","Payment methods"],["invoices","Invoices"],["settings","Billing settings"]] as const;
type Tab=typeof tabs[number][0];
type Drawer={type:"checkout";change?:Change;invoiceId?:string}|{type:"change";change:Change}|{type:"status"}|{type:"invoice";id:string}|{type:"add"}|{type:"remove"|"label";method:Method}|{type:"manage"};
const getTab=():Tab=>{const v=new URLSearchParams(window.location.search).get("tab");return tabs.find(t=>t[0]===v)?.[0]??"overview";};
const fmt=(num:number)=>new Intl.NumberFormat("en-KE").format(num);
const mark=(status:string)=>["Paid","Active","Free"].includes(status)?"good":["Open","Trialing","Verification pending","Pending payment","Grace period"].includes(status)?"warn":["Past due","Overdue","Expired"].includes(status)?"bad":"plain";
function Badge({status}:{status:string}){return <span className={"pill "+mark(status)}>{status}</span>;}
function Panel({title,extra,children,className=""}:{title:string;extra?:ReactNode;children:ReactNode;className?:string}){
 return <section className={"panel bill-panel "+className}><div className="card-head"><h2>{title}</h2>{extra}</div>{children}</section>;
}
const unit=(n:number|null,s="")=>n===null?"Custom":fmt(n)+s;
export function BillingView({workspace,id,manage}:{workspace:string;id:string;manage:boolean}){
 const scope=useMemo(()=>({id,manage}),[id,manage]); const notify=useNotification();
 const [data,setData]=useState<Billing|null>(null),[error,setError]=useState(""),[tab,setTab]=useState<Tab>("overview"),[cycle,setCycle]=useState<Cycle>("monthly"),[drawer,setDrawer]=useState<Drawer|null>(null);
 const focus=useRef<HTMLElement|null>(null),heading=useRef<HTMLHeadingElement>(null);
 function open(next:Drawer){if(!drawer)focus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setDrawer(next);}
 function restore(){if(focus.current?.isConnected)focus.current.focus();else heading.current?.focus();}
 function refresh(){try{setData(read(scope));setError("");}catch(e){setError(e instanceof Error?e.message:"Could not read preview billing.");}}
 useEffect(()=>{try{setData(read(scope));setError("");}catch(e){setError(e instanceof Error?e.message:"Could not read preview billing.");}},[scope]);
 useEffect(()=>{const update=()=>{setTab(getTab());setDrawer(null);};update();window.addEventListener("popstate",update);return ()=>window.removeEventListener("popstate",update);},[]);
 const go=(value:Tab)=>{setTab(value);const url=new URL(window.location.href);if(value==="overview")url.searchParams.delete("tab");else url.searchParams.set("tab",value);if(url.href!==location.href)window.history.pushState(null,"",url);};
 const act:Act=(fn,msg,tone="success")=>{try{
  const next=fn();setData(next);
  if(tone==="payment"){const p=next.payment;notify(p?.status==="Verified (demo)"?"success":p?.status==="Failed"?"error":"info",p?.message??msg);}
  else notify(tone,msg);return true;}catch(e){refresh();notify("error",e instanceof Error?e.message:"Could not complete the sample action.");return false;}};
 function download(i:Invoice,receipt:boolean){if(!data)return;try{downloadBillingFile(invoicePdf(i,receipt),"application/pdf",i.id+(receipt?"-receipt":"")+".pdf");notify("success","Sample PDF download started.");}catch{notify("error","Could not download this sample document.");}}
 if(!data)return <div className="billing-page"><h1>Billing &amp; subscription</h1>{error?<p role="alert">{error} <button className="secondary" onClick={refresh}>Retry</button></p>:<div className="loading" role="status" aria-label="Loading billing"><i/><i/><i/></div>}</div>;
 const plan=plans[data.plan], balance=outstanding(data), method=data.methods.find(m=>m.id===data.defaultMethod);
 const pendingPayment=inFlight(data.payment), invoiceDue=data.invoices.find(payable);
 const nextDue=data.invoices.filter(payable).map(i=>i.due).sort()[0]??data.end;
 const choose=(change:Change)=>{
  if(pendingPayment){open({type:"status"});return;}
  if(change.id==="developer"||(price(change.id,data.cycle)??0)<(price(data.plan,data.cycle)??0))open({type:"change",change});else open({type:"checkout",change});
 };
 const viewInvoice=(invoice:Invoice)=>open({type:"invoice",id:invoice.id});
 const selectedInvoice=drawer?.type==="invoice"?data.invoices.find(i=>i.id===drawer.id):drawer?.type==="checkout"?data.invoices.find(i=>i.id===drawer.invoiceId):undefined;
 const close=()=>setDrawer(null);
 let modal: {title:string;description:string;child:ReactNode;wide?:boolean}|undefined;
 if(drawer?.type==="checkout"&&(selectedInvoice||drawer.change))modal={title:selectedInvoice?"Pay sample invoice":"Review plan change",description:"This checkout never contacts a payment provider.",wide:true,
  child:<Checkout data={data} scope={scope} change={drawer.change} invoice={selectedInvoice} act={act} go={()=>setDrawer({type:"status"})} stop={close}/>};
 if(drawer?.type==="status"&&data.payment){const p=data.payment;modal={title:"Payment status",description:"Demo payment verification",child:<PaymentStatus data={data} payment={p} scope={scope} act={act}
  back={()=>{close();go("overview");}} viewInvoice={id=>setDrawer({type:"invoice",id})} retry={()=>setDrawer({type:"checkout",invoiceId:p.invoice,change:p.quote?{id:p.quote.plan,cycle:p.quote.cycle}:undefined})}/>};}
 if(drawer?.type==="invoice"&&selectedInvoice)modal={title:selectedInvoice.id,description:"Workspace billing record",child:<InvoiceDetail i={selectedInvoice} scope={scope} download={receipt=>download(selectedInvoice,receipt)}
  pay={()=>setDrawer(pendingPayment?{type:"status"}:{type:"checkout",invoiceId:selectedInvoice.id})}/>};
 if(drawer?.type==="change")modal={title:drawer.change.id==="developer"?"Cancel paid subscription":"Schedule plan change",description:"Review the changes before confirming.",child:<ChangeDialog change={drawer.change} data={data} scope={scope} act={act} close={close}/>};
 if(drawer?.type==="add")modal={title:"Add payment method",description:"Save a sample payment method to this workspace preview.",child:<AddMethod onAdd={m=>{if(act(()=>methodChange(scope,data.revision,"add",m),"Sample payment method added."))close();}}/>};
 if(drawer?.type==="remove"||drawer?.type==="label"){const {method:m,type}=drawer;modal={title:type==="remove"?"Remove payment method":"Edit payment method",description:mask(m),
  child:<MethodEdit method={m} type={type} apply={(method)=>{if(act(()=>methodChange(scope,data.revision,type,method),"Sample payment methods updated."))close();}}/>};}
 if(drawer?.type==="manage")modal={title:"Manage subscription",description:"Changes apply to this workspace, not a project or API environment.",child:<div className="billing-stack">
  <InfoRows rows={[["Plan",plan.name],["Status",data.status],["Cycle",data.cycle],["Renewal",formatDate(data.end)],["Automatic renewal","Off"],["Scheduled change",data.pending?plans[data.pending.plan].name:"None"],["Preview date",formatDate(data.asOf)]]}/>
  <div className="billing-actions"><button className="primary" onClick={()=>{close();go("plans");}}>Change plan or billing cycle</button>
  {data.pending?<button className="secondary" disabled={!manage} onClick={()=>{if(act(()=>reactivate(scope,data.revision),"Scheduled sample change cleared."))close();}}>{data.status==="Cancelled"?"Reactivate subscription":"Keep current plan"}</button>:
  data.end&&<><button className="secondary" disabled={!manage||!!invoiceDue||pendingPayment} onClick={()=>{if(act(()=>issueRenewal(scope,data.revision),"Sample renewal invoice issued.")){close();go("invoices");}}}>Issue sample renewal</button>
  <button className="secondary bill-danger" disabled={!manage||pendingPayment} onClick={()=>setDrawer({type:"change",change:{id:"developer",cycle:"monthly"}})}>Cancel subscription</button></>}
  {data.end&&<button className="secondary" disabled={!manage||pendingPayment} onClick={()=>{if(act(()=>advancePeriod(scope,data.revision),"Sample billing period advanced."))close();}}>Simulate period end</button>}</div>
 </div>};
 const payInvoice=(i:Invoice)=>open(pendingPayment?{type:"status"}:{type:"checkout",invoiceId:i.id});
 return <div className="billing-page">
 <header className="bill-page-head"><div><div className="bill-kicker"><span><Wallet size={17}/></span> Workspace billing</div>
  <h1 tabIndex={-1} ref={heading}>Billing &amp; subscription</h1><p>Manage your subscription, payment methods, invoices and billing preferences.</p></div>
 <div className="billing-actions"><ResourceLink className="secondary" resource="support"><CircleHelp size={15}/> Billing support</ResourceLink><button className="primary" onClick={()=>go("plans")}><ArrowUpRight size={16}/> Upgrade plan</button></div></header>
 <div className="bill-demo"><FlaskConical size={16}/><div><strong>Billing preview</strong><span> Sample data for {workspace}. No providers are connected and no real payments are made in either Test or Live mode.</span></div></div>
 <Tabs.Root value={tab} onValueChange={v=>go(v as Tab)} className="billing-stack"><Tabs.List aria-label="Billing sections" className="bill-tabs">{tabs.map(([v,label])=><Tabs.Trigger value={v} key={v}>{label}</Tabs.Trigger>)}</Tabs.List>
 <Tabs.Content value="overview" className="billing-stack">
  {data.payment&&data.payment.status!=="Verified (demo)"&&<div className="bill-banner"><Info size={17}/><div><strong>{pendingPayment?"Your sample payment is awaiting confirmation.":"The sample payment did not complete."}</strong><small>{data.payment.message}</small></div><button className="secondary" onClick={()=>open({type:"status"})}>{pendingPayment?"Check status":"View payment"}</button></div>}
  {data.status==="Past due"&&<div className="bill-banner"><Info size={17}/><div><strong>Sample subscription payment overdue</strong><small>No grace period or access restrictions are enforced in the preview.</small></div></div>}
  {invoiceDue&&<div className="bill-banner"><Receipt size={17}/><div><strong>{money(balance)} in outstanding sample invoices</strong><small>Review the invoice before starting checkout.</small></div><button className="secondary" onClick={()=>viewInvoice(invoiceDue)}>View invoice</button></div>}
  {data.pending&&<div className="bill-banner"><CalendarClock size={17}/><div><strong>Change scheduled for {formatDate(data.end)}</strong><small>Your next plan is {plans[data.pending.plan].name}.</small></div><button className="secondary" onClick={()=>open({type:"manage"})}>Manage subscription</button></div>}
  <div className="bill-summary">
   <Summary icon={<Layers3 size={18}/>} title="Current plan" value={plan.name} detail={money(price(data.plan,data.cycle)??0)+(data.cycle==="annual"?" / year":" / month")} action={()=>go("plans")} label="View plans"/>
   <Summary icon={<Wallet size={18}/>} title="Current balance" value={balance?money(balance):"KES 0.00"} detail={balance?"Outstanding sample invoices":"No outstanding payments"} action={()=>go("invoices")} label="View invoices"/>
   <Summary icon={<CalendarClock size={18}/>} title="Next billing date" value={data.end?formatDate(data.end):"No upcoming payment"} detail={data.end?method?mask(method):"Manual payment":"Free plan"} action={()=>open({type:"manage"})} label="Manage subscription"/>
  </div>
  <Panel className="bill-subscription" title="Current subscription" extra={<Badge status={data.status}/>}>
   <div className="bill-subscription-head"><div><strong>{plan.name}</strong><p>{subscriptionStates[data.status]}</p></div><div><strong>{money(price(data.plan,data.cycle)??0)}</strong><small> / {data.cycle==="annual"?"year":"month"}</small></div></div>
   <InfoRows rows={[["Started",formatDate(data.start)],["Renewal",formatDate(data.end)],["Billing cycle",data.cycle==="annual"?"Annual":"Monthly"],["Automatic renewal","Off · demo"],["API requests per month",unit(plan.limits.requests)],["Webhook endpoints",unit(plan.limits.endpoints)],["Team members",unit(plan.limits.members)]]}/>
   <div className="billing-actions"><button className="primary" onClick={()=>go("plans")}>Upgrade plan</button><button className="secondary" onClick={()=>open({type:"manage"})}>Manage subscription</button><button className="text-link" onClick={()=>go("plans")}>View plan benefits <ArrowRight size={14}/></button></div>
  </Panel>
  <Panel title="Plan usage" extra={<Link className="text-link" href="/usage/">View detailed usage <ArrowUpRight size={14}/></Link>}>
   <p className="bill-subtext">Sample billing counters for the workspace. The Usage page has its own monitoring fixtures.</p>
   <div className="bill-usage">{metrics.map(([key,label,suffix])=>{const cap=plan.limits[key],used=data.usage[key],percent=cap?Math.round(used/cap*100):null;
    return <div key={key}><div className="bill-usage-label"><strong>{label}</strong><span>{unit(used,suffix)} / {unit(cap,suffix)}</span></div>
    {percent!==null&&<progress aria-label={label} value={Math.min(100,percent)} max={100}/>}<small>{cap===null?"Custom allowance":unit(Math.max(0,cap-used),suffix)+" remaining · "+percent+"%"}</small></div>;})}</div>
  </Panel>
  <div className="bill-bottom">
   <Panel title="Default payment method" extra={<button className="text-link" onClick={()=>go("methods")}>Manage <ArrowRight size={14}/></button>}>{method?<div className="billing-method-preview"><Brand key={method.brand} name={method.brand}/><div><strong>{mask(method)}</strong><small>{method.expiry?"Expires "+method.expiry:"Manual payments only"}</small></div></div>:<p>No default payment method.</p>}</Panel>
   <Panel title="Recent invoices" extra={<button className="text-link" onClick={()=>go("invoices")}>View all <ArrowRight size={14}/></button>}>{data.invoices.slice(0,3).map(i=><button type="button" className="bill-invoice-short" key={i.id} onClick={()=>viewInvoice(i)}><span><Receipt size={15}/> {i.id}</span><span>{money(i.total)} <ChevronRight size={14}/></span></button>)}</Panel>
  </div>
 </Tabs.Content>
 <Tabs.Content value="plans" className="billing-stack"><Plans data={data} scope={scope} cycle={cycle} setCycle={setCycle} choose={choose}/></Tabs.Content>
 <Tabs.Content value="methods" className="billing-stack">
 <Panel title="Payment methods" extra={<button className="primary" disabled={!manage} onClick={()=>open({type:"add"})}><Plus size={16}/> Add payment method</button>}><p className="bill-subtext">Manage how your workspace pays for subscriptions and invoices. These are saved samples only.</p>
  <div className="bill-methods">{data.methods.length?data.methods.map(m=><div className="bill-method" key={m.id}><Brand name={m.brand}/><div><strong>{mask(m)}</strong><small>{m.label}{m.expiry?" · Expires "+m.expiry:" · Manual payments only"}</small></div>{data.defaultMethod===m.id&&<Badge status="Default"/>}
   <Dropdown.Root><Dropdown.Trigger className="icon-button" aria-label={"Actions for "+mask(m)} disabled={!manage}><MoreHorizontal size={19}/></Dropdown.Trigger><Dropdown.Portal><Dropdown.Content className="bill-menu" sideOffset={6} align="end">
   <Dropdown.Item disabled={data.defaultMethod===m.id} onSelect={()=>act(()=>methodChange(scope,data.revision,"default",m),"Default sample method updated.")}>Set as default</Dropdown.Item>
   <Dropdown.Item onSelect={()=>open({type:"label",method:m})}>Edit label</Dropdown.Item>
   {m.brand!=="M-Pesa"&&<Dropdown.Item onSelect={()=>open({type:"add"})}>Add replacement card</Dropdown.Item>}
   <Dropdown.Item className="bill-danger" onSelect={()=>open({type:"remove",method:m})}>Remove method</Dropdown.Item></Dropdown.Content></Dropdown.Portal></Dropdown.Root></div>):<p className="state">No saved payment methods.</p>}</div>
 </Panel></Tabs.Content>
 <Tabs.Content value="invoices" className="billing-stack"><InvoiceTable data={data} due={nextDue} view={viewInvoice} pay={payInvoice} manage={manage} download={i=>download(i,false)}
 exportRows={rows=>{try{downloadBillingFile(invoiceCsv(rows),"text/csv;charset=utf-8","sample-invoice-history.csv");notify("success","Sample invoice export started.");}catch{notify("error","Could not export sample invoice history.");}}}/></Tabs.Content>
 <Tabs.Content value="settings" className="billing-stack"><SettingsForm data={data} scope={scope} act={act} manage={() => open({type:"manage"})}/></Tabs.Content>
 </Tabs.Root>
 {modal&&<BillingDialog title={modal.title} description={modal.description} close={close} restore={restore} wide={modal.wide}>{modal.child}</BillingDialog>}</div>;
}
function Summary({icon,title,value,detail,action,label}:{icon:ReactNode;title:string;value:string;detail:string;action?:()=>void;label?:string}){
 return <section className="panel bill-summary-card"><div><span className="bill-summary-icon">{icon}</span><h2>{title}</h2></div><strong>{value}</strong><p>{detail}</p>{action&&<button className="text-link" onClick={action}>{label} <ArrowRight size={14}/></button>}</section>;
}
function Plans({data,scope,cycle,setCycle,choose}:{data:Billing;scope:Scope;cycle:Cycle;setCycle:(c:Cycle)=>void;choose:(c:Change)=>void}){
 const rows=Object.values(plans);
 const includes:(keyof typeof plans.developer.limits)[]=["requests","keys","endpoints","deliveries","members","logs"];
 return <><div className="bill-section-head"><div><h2>Choose your plan</h2><p>Illustrative prices and allowances in KES. A paid plan does not approve Live access.</p></div><div className="bill-cycle" role="group" aria-label="Billing cycle"><button aria-pressed={cycle==="monthly"} onClick={()=>setCycle("monthly")}>Monthly</button><button aria-pressed={cycle==="annual"} onClick={()=>setCycle("annual")}>Annually</button></div></div>
 <div className="bill-plans">{rows.map(p=>{const current=p.id===data.plan&&(data.cycle===cycle||p.id==="developer"), val=p[cycle], savings=cycle==="annual"&&p.monthly&&p.annual?Math.round((1-p.annual/(12*p.monthly))*100):0,
 downgrade=p.id==="developer"||(price(p.id,data.cycle)??0)<(price(data.plan,data.cycle)??0);
 return <article key={p.id} className={"panel bill-plan "+(p.id==="professional"?"featured":"")}><div className="bill-plan-title"><h3>{p.name}</h3>{current?<Badge status="Current plan"/>:p.id==="professional"?<span className="pill bill-popular">Most popular</span>:null}</div>
 <p>{p.description}</p><div className="bill-price">{val===null?"Custom pricing":money(val)} {val!==null&&<small>/{cycle==="annual"?"yr":"mo"}</small>}</div>
 <small className="bill-save">{savings?"Save "+savings+"% vs. monthly":val===0?"Free forever in this example":" "}</small>
 {p.id==="enterprise"?<ResourceLink className="secondary" resource="support">Contact sales <ArrowUpRight size={14}/></ResourceLink>:<button className={current?"secondary":"primary"} disabled={current||!scope.manage} onClick={()=>choose({id:p.id,cycle})}>{current?"Current plan":p.id===data.plan?"Change billing cycle":downgrade?"Downgrade to "+p.name:"Upgrade to "+p.name}</button>}
 <ul>{p.features.map(f=><li key={f}><Check size={15} aria-hidden="true"/>{f}</li>)}</ul></article>;})}</div>
 <details className="panel bill-compare"><summary>Compare all plans <ChevronDown size={16}/></summary><div className="bill-table-wrap" tabIndex={0} role="region" aria-label="Plan comparison">
 <table><thead><tr><th scope="col">Entitlement</th>{rows.map(p=><th key={p.id} scope="col">{p.name}</th>)}</tr></thead><tbody>
 {(["monthly","annual"] as const).map(c=><tr key={c}><th scope="row">{c==="monthly"?"Monthly":"Annual"} price</th>{rows.map(p=><td key={p.id}>{p[c]===null?"Custom":money(p[c]!)}</td>)}</tr>)}
 {[["Test environment",()=> "Included"],["Live eligibility",(p:typeof plans.developer)=>p.id==="developer"?"Not included":"Requires approval"],
 ...includes.map(k=>[metrics.find(([id])=>id===k)![1],(p:typeof plans.developer)=>unit(p.limits[k],k==="logs"?" days":"")] as const),
 ["Event retention",(p:typeof plans.developer)=>p.events],["Usage analytics",(p:typeof plans.developer)=>p.id==="developer"?"Basic counters":"Included"],
 ["Error monitoring",(p:typeof plans.developer)=>p.id==="developer"?"Not included":"Included"],
 ["Usage alerts",(p:typeof plans.developer)=>p.alerts?"Included":"Not included"],["Event replay",(p:typeof plans.developer)=>p.replay?"Where supported":"Not included"],["Support",(p:typeof plans.developer)=>p.support]
 ].map(([name, value])=><tr key={name as string}><th scope="row">{name as string}</th>{rows.map(p=><td key={p.id}>{(value as (s:typeof p)=>string)(p)}</td>)}</tr>)}
 </tbody></table></div></details></>;
}
function InvoiceTable({data,due,view,pay,download,exportRows,manage}:{data:Billing;due:string|null;view:(i:Invoice)=>void;pay:(i:Invoice)=>void;download:(i:Invoice)=>void;exportRows:(i:Invoice[])=>void;manage:boolean}){
 const [search,setSearch]=useState(""),[status,setStatus]=useState("all"),[method,setMethod]=useState("all"),[from,setFrom]=useState(""),[to,setTo]=useState(""),[sort,setSort]=useState("newest"),[page,setPage]=useState(1);
 const datesValid=!from||!to||from<=to;
 const list=data.invoices.filter(i=>datesValid&&i.id.toLowerCase().includes(search.trim().toLowerCase())&&(status==="all"||i.status===status)&&(method==="all"||(i.method??"None")===method)&&(!from||i.issued>=from)&&(!to||i.issued<=to)).sort((a,b)=>sort==="amount"?b.total-a.total:sort==="oldest"?a.issued.localeCompare(b.issued):b.issued.localeCompare(a.issued)||b.id.localeCompare(a.id));
 const pages=Math.max(1,Math.ceil(list.length/5)), current=Math.min(page,pages);
 return <><div className="bill-summary"><Summary icon={<Check size={18}/>} title="Total paid, net of refunds" value={money(totalPaid(data))} detail="Sample invoice history"/><Summary icon={<Wallet size={18}/>} title="Outstanding" value={money(outstanding(data))} detail="Open and overdue invoices"/><Summary icon={<CalendarClock size={18}/>} title="Next due" value={due?formatDate(due):"No upcoming payment"} detail="Workspace billing"/></div>
 <Panel title="Invoices" extra={<button className="secondary" disabled={!list.length} onClick={()=>exportRows(list)}><Download size={15}/> Export CSV</button>}>
 <p className="bill-subtext">View, download and manage your sample invoices and payment records.</p>
 <div className="bill-filters" onChange={()=>setPage(1)}>
 <label className="billing-field">Find invoice<input type="search" placeholder="Search invoice number" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <label className="billing-field">Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option>{invoiceStates.map(s=><option key={s}>{s}</option>)}</select></label>
 <label className="billing-field">Method<select value={method} onChange={e=>setMethod(e.target.value)}><option value="all">All methods</option>{["M-Pesa","Visa","Mastercard","None"].map(s=><option key={s}>{s}</option>)}</select></label>
 <label className="billing-field">Issued from<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
 <label className="billing-field">Issued to<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
 <label className="billing-field">Sort<select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="amount">Highest amount</option></select></label></div>
 {!datesValid&&<p role="alert" className="bill-danger">End date must be on or after the start date.</p>}
 {list.length?<div className="bill-table-wrap" tabIndex={0} role="region" aria-label="Invoice history">
 <table><thead><tr>{["Invoice","Description","Billing period","Amount","Method","Status","Issued","Actions"].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
 <tbody>{list.slice((current-1)*5,current*5).map(i=><tr key={i.id}><th scope="row"><button className="text-link" onClick={()=>view(i)}>{i.id}</button></th><td>{i.description}</td><td>{formatDate(i.start)} – {formatDate(i.end)}</td><td>{money(i.total)}</td><td>{i.method??"None"}</td><td><Badge status={i.status}/></td><td>{formatDate(i.issued)}</td><td><div className="billing-actions">
 <button className="secondary" onClick={()=>view(i)} aria-label={"View "+i.id}>View</button><button className="icon-button" onClick={()=>download(i)} aria-label={"Download "+i.id}><Download size={15}/></button>
 {payable(i)&&<button className="primary" disabled={!manage} onClick={()=>pay(i)}>Pay</button>}</div></td></tr>)}</tbody></table></div>:datesValid&&<p className="state" role="status">No invoices match these filters.</p>}
 <div className="bill-pagination"><span>{list.length} invoices · Page {current} of {pages}</span><button className="icon-button" aria-label="Previous invoice page" disabled={current<=1} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button><button className="icon-button" aria-label="Next invoice page" disabled={current>=pages} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button></div>
 </Panel></>;
}
function MethodEdit({method,type,apply}:{method:Method;type:"remove"|"label";apply:(m:Method)=>void}){
 const [label,setLabel]=useState(method.label);
 return <form className="billing-stack" onSubmit={e=>{e.preventDefault();apply({...method,label});}}>{type==="label"?<label className="billing-field">Label<input value={label} onChange={e=>setLabel(e.target.value)} maxLength={60} required/></label>:<p>Remove this sample method from the workspace? Its past invoice records will remain.</p>}<button className={type==="remove"?"secondary bill-danger":"primary"}>{type==="remove"?"Confirm removal":"Save label"}</button></form>;
}
const noticeLabels=["Upcoming renewal","Invoice issued","Payment reminders","Usage approaching plan limits"];
function SettingsForm({data,scope,act,manage}:{data:Billing;scope:Scope;act:Act;manage:()=>void}){
 const [profile,setProfile]=useState(data.profile),[notices,setNotices]=useState(data.notices),[defaultId,setDefault]=useState(data.defaultMethod??"");
 return <form className="billing-stack" onSubmit={e=>{e.preventDefault();act(()=>saveProfile(scope,data.revision,profile,notices),"Sample billing information saved.");}}>
 <Panel title="Billing information"><p className="bill-subtext">Use illustrative details only. Changes live in this preview session and are not sent to PesaGuard or a provider.</p>
 <div className="bill-fields">{profileFields.map(([key,label])=><label className="billing-field" key={key}>{label}
 {key==="country"?<select value={profile[key]} onChange={e=>setProfile({...profile,[key]:e.target.value})} disabled={!scope.manage}><option>Kenya</option></select>:
 <input value={profile[key]} onChange={e=>setProfile({...profile,[key]:e.target.value})} disabled={!scope.manage} autoComplete="off"
 type={key==="email"||key==="delivery"||key==="recipients"?"email":key==="phone"?"tel":"text"} multiple={key==="recipients"} required={!label.includes("optional")} maxLength={255}/>}</label>)}</div></Panel>
 <Panel title="Billing preferences"><InfoRows rows={[["Currency","KES"],["Billing cycle",data.cycle==="annual"?"Annual":"Monthly"],["Automatic renewal","Not available in preview"]]}/>
 <label className="billing-field">Default payment method<select value={data.defaultMethod??defaultId} disabled={!scope.manage} onChange={e=>{const m=data.methods.find(x=>x.id===e.target.value);if(m&&act(()=>methodChange(scope,data.revision,"default",m),"Default sample method updated."))setDefault(m.id);}}>
 <option value="" disabled>No default selected</option>{data.methods.map(m=><option key={m.id} value={m.id}>{mask(m)}</option>)}</select></label></Panel>
 <Panel title="Billing notifications"><p className="bill-subtext">Choose optional email preferences for the preview. No emails are sent.</p><div className="bill-notices">{noticeLabels.map((l,i)=><label key={l}><input type="checkbox" checked={notices[i]} disabled={!scope.manage} onChange={e=>setNotices(prev=>prev.map((v,n)=>n===i?e.target.checked:v))}/>{l}</label>)}</div></Panel>
 <Panel title="Subscription management"><p className="bill-subtext">Review plan changes, renewal or cancellation.</p><button type="button" className="secondary" onClick={manage}><ArrowDownRight size={15}/> Manage subscription</button></Panel>
 <div><button className="primary" disabled={!scope.manage}>Save billing settings</button></div></form>;
}
