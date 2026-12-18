export type Cycle = "monthly" | "annual";
export type PlanId = "developer" | "starter" | "professional" | "enterprise";
export const metrics = [
 ["requests","API requests",""], ["deliveries","Webhook deliveries",""], ["keys","Active API keys",""],
 ["endpoints","Webhook endpoints",""], ["members","Team members",""], ["transfer","Data transfer"," MB"], ["logs","Log retention"," days"]
] as const;
type Metric = typeof metrics[number][0];
type Limits = Record<Metric,number|null>;
type Plan = {id:PlanId;name:string;description:string;monthly:number|null;annual:number|null;limits:Limits;events:string;support:string;alerts:boolean;replay:boolean;features:string[]};
const limits=(requests:number|null,deliveries:number|null,keys:number|null,endpoints:number|null,members:number|null,transfer:number|null,logs:number|null)=>({requests,deliveries,keys,endpoints,members,transfer,logs});
export const plans:Record<PlanId,Plan> = {
 developer:{id:"developer",name:"Developer",description:"Explore PesaGuard and build your first integration.",monthly:0,annual:0,limits:limits(1000,1000,2,1,1,100,7),events:"7 days",support:"Documentation",alerts:false,replay:false,features:["1,000 API requests per month","Test environment","2 API keys and 1 webhook endpoint","7-day request logs","1 team member","Playground, SDKs and docs"]},
 starter:{id:"starter",name:"Starter",description:"For small applications and early integrations.",monthly:150000,annual:1620000,limits:limits(25000,25000,5,5,3,1000,30),events:"30 days",support:"Email",alerts:false,replay:false,features:["25,000 API requests per month","Live access subject to approval","5 API keys and 5 webhook endpoints","30-day request logs","3 team members","Usage and error monitoring"]},
 professional:{id:"professional",name:"Professional",description:"For growing teams and production workloads.",monthly:450000,annual:4860000,limits:limits(100000,100000,15,15,10,5000,90),events:"90 days",support:"Priority",alerts:true,replay:true,features:["100,000 API requests per month","Live access subject to approval","15 API keys and 15 webhook endpoints","90-day request logs","10 team members","Usage alerts and supported event replay"]},
 enterprise:{id:"enterprise",name:"Enterprise",description:"For organizations with advanced integration needs.",monthly:null,annual:null,limits:limits(null,null,null,null,null,null,null),events:"Custom",support:"Dedicated",alerts:true,replay:true,features:["Custom limits and retention","Advanced access controls","Dedicated integration support","Custom service agreement","Organization-specific configuration"]},
};
export const subscriptionStates = {Free:"No payment is required for this plan.",Active:"Your workspace can use its current plan.",Trialing:"Trial access lasts until the date shown.", "Pending payment":"Your paid plan does not start until payment is verified.", "Past due":"An invoice is overdue. Review the invoice before making a payment.", "Grace period":"Access continues through the grace period shown.",Cancelled:"Your plan remains available until the scheduled end date.",Expired:"This paid subscription has ended."};
export const invoiceStates = ["Draft","Open","Paid","Overdue","Void","Refunded","Partially refunded"] as const;
type InvoiceState = typeof invoiceStates[number];
export const outcomes = ["Success","Delayed confirmation","Insufficient funds","Customer cancelled","Timed out","Invalid test number","Card declined","Authentication required","Authentication failed","Provider unavailable"] as const;
type Outcome = typeof outcomes[number];
export type Rail = "mpesa"|"card";
export type Method = {id:string;brand:"M-Pesa"|"Visa"|"Mastercard";ending:string;expiry?:string;label:string};
export type Invoice = {id:string;plan:PlanId;description:string;cycle:Cycle;start:string;issued:string;due:string;end:string; subtotal:number;discount:number;credit:number;total:number;paid:number;refunded:number;status:InvoiceState;billTo:{business:string;address:string};method?:Method["brand"];ref?:string};
type Quote = {plan:PlanId;cycle:Cycle;start:string;end:string;subtotal:number;discount:number;credit:number;total:number};
export type Payment = {id:string;status:"Awaiting confirmation"|"Verification pending"|"Authentication required"|"Verified (demo)"|"Failed";method:Method;invoice?:string;quote?:Quote;amount:number;outcome:Outcome;checks:number;message:string;receipt?:string;settledInvoice?:string};
export const profileFields = [
 ["business","Legal business name"],["contact","Billing contact name"],["email","Billing email address"],["phone","Phone number (optional)"],
 ["country","Country"],["region","County or region"],["city","City"],["address","Billing address"],["postal","Postal code (optional)"],
 ["tax","Tax identifier (optional)"],["delivery","Invoice delivery email"],["recipients","Additional billing recipients (optional)"]
] as const;
type ProfileField = typeof profileFields[number][0];
export type Profile = Record<ProfileField,string>;
export type Billing = {revision:number;next:number;asOf:string;plan:PlanId;cycle:Cycle;status:keyof typeof subscriptionStates;start:string;end:string|null;
 pending:{plan:PlanId;cycle:Cycle;reason?:string}|null; usage:Record<Metric,number>; invoices:Invoice[];methods:Method[];defaultMethod:string|null;
 payment:Payment|null; profile:Profile; notices:boolean[]; activity:string[]};
export type Scope={id:string;manage:boolean};
const clock="2026-12-19";
const day=(d:Date)=>d.toISOString().slice(0,10);
export const formatDate=(value:string|null)=>value?new Intl.DateTimeFormat("en-KE",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value)):"Not scheduled";
export const money=(minor:number)=>"KES "+new Intl.NumberFormat("en-KE",{minimumFractionDigits:minor%100===0?0:2,maximumFractionDigits:2}).format(minor/100);
export const price=(id:PlanId,cycle:Cycle)=>plans[id][cycle];
export const payable=(i:Invoice)=>["Open","Overdue"].includes(i.status)&&i.total>i.paid;
export const inFlight=(p:Payment|null)=>!!p&&!["Failed","Verified (demo)"].includes(p.status);
export const outstanding=(s:Billing)=>s.invoices.filter(payable).reduce((n,i)=>n+i.total-i.paid,0);
export const totalPaid=(s:Billing)=>s.invoices.reduce((n,i)=>n+i.paid-i.refunded,0);
export const endDate=(start:string,cycle:Cycle)=>{
 const d=new Date(start),date=d.getUTCDate();
 d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+(cycle==="annual"?12:1));
 d.setUTCDate(Math.min(date,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
 return day(d);
};
const saved:Method[]=[{id:"sample-card",brand:"Mastercard",ending:"4242",expiry:"08/2028",label:"Workspace card"},
 {id:"sample-phone",brand:"M-Pesa",ending:"321",label:"Sample mobile number"}];
export function sampleMethod(rail:Rail,brand:"Visa"|"Mastercard"="Visa"):Method {
 return rail==="mpesa"?{...saved[1]}:{id:"sample-"+brand.toLowerCase(),brand,ending:brand==="Visa"?"1881":"4242",expiry:"08/2028",label:"Sample hosted card"};
}
export const mask=(method:Method)=>method.brand==="M-Pesa"?"+254 7•• ••• "+method.ending:method.brand+" •••• "+method.ending;
export const normalPhone=(value:string)=>{const s=value.trim().replace(/[ ()-]/g,"");return /^(?:\+?254|0)?[17]\d{8}$/.test(s)?"+254"+s.slice(-9):null;};
function seed():Billing {
 const billTo={business:"Acme Demo Ltd",address:"Preview address, Nairobi, Kenya"};
 const examples:Invoice[]= [
  ["0012","professional","2026-11-01","M-Pesa"],["0011","professional","2026-10-01","Visa"],["0010","starter","2026-09-01","M-Pesa"],
  ["0009","starter","2026-08-01",""],["0008","starter","2026-07-01","Visa"],["0007","starter","2026-06-01","Mastercard"],
 ].map(([id,p,start,method])=>{
  const plan=p as PlanId, total=plans[plan].monthly!, paid=method?total:0;
  const status:InvoiceState=id==="0009"?"Void":id==="0008"?"Refunded":id==="0007"?"Partially refunded":"Paid";
  return {id:"DEMO-INV-2026-"+id,plan,description:status==="Void"?"Historical renewal (void)":plans[plan].name+" subscription",cycle:"monthly",start,issued:start,due:start,end:endDate(start,"monthly"),subtotal:total,discount:0,credit:0,total,paid,refunded:status==="Refunded"?paid:status==="Partially refunded"?50000:0,status,billTo,method:method?method as Method["brand"]:undefined,ref:method?"DEMO-PMT-"+id:undefined};
 });
 return {revision:1,next:13,asOf:clock,plan:"developer",cycle:"monthly",status:"Free",start:"2026-12-01",end:null,pending:null,
  usage:{requests:624,deliveries:318,keys:2,endpoints:1,members:1,transfer:48.2,logs:7},
  invoices:examples,methods:structuredClone(saved),defaultMethod:saved[0].id,payment:null,
  profile:{business:"Acme Demo Ltd",contact:"Sample billing contact",email:"billing@acme.invalid",phone:"",country:"Kenya",region:"Nairobi",city:"Nairobi",address:"Preview address",postal:"00100",tax:"",delivery:"billing@acme.invalid",recipients:""},
  notices:[true,true,true,false],activity:[]};
}
const books=new Map<string,Billing>();
export function read(scope:Scope):Billing {
 if(!scope.id)throw Error("A workspace is required.");
 if(!books.has(scope.id))books.set(scope.id,seed());
 return structuredClone(books.get(scope.id)!);
}
function mutate(scope:Scope,revision:number,action:string,fn:(state:Billing)=>void) {
 if(!scope.manage)throw Error("Only the workspace owner can change preview billing.");
 const s=read(scope);
 if(s.revision!==revision)throw Error("Billing changed. Refresh and review the latest state.");
 fn(s); s.revision++;s.activity.unshift(action);s.activity=s.activity.slice(0,100);books.set(scope.id,s);return structuredClone(s);
}
export function quote(s:Billing,plan:PlanId,cycle:Cycle,at=s.asOf):Quote {
 const value=price(plan,cycle),subtotal=cycle==="annual"&&plans[plan].monthly!==null?plans[plan].monthly!*12:value;
 if(value===null||subtotal===null)throw Error("Contact billing support for custom pricing.");
 const remain=s.end?Math.max(0,Date.parse(s.end)-Date.parse(at)):0, period=s.end?Date.parse(s.end)-Date.parse(s.start):1;
 const credit=Math.min(value,Math.floor((price(s.plan,s.cycle)??0)*Math.min(remain,period)/Math.max(1,period)));
 return {plan,cycle,start:at,end:endDate(at,cycle),subtotal,discount:subtotal-value,credit,total:value-credit};
}
export function conflicts(s:Billing,id:PlanId) {return metrics.filter(([key])=>plans[id].limits[key]!==null&&s.usage[key]>plans[id].limits[key]!).map(([key,label,unit])=>label+": "+s.usage[key]+unit+" used, "+plans[id].limits[key]+unit+" included");}
export function updatePlan(scope:Scope,version:number,plan:PlanId,cycle:Cycle,reason?:string) {
 return mutate(scope,version,"Scheduled sample plan change",s=>{
  if(inFlight(s.payment))throw Error("Check the pending payment first.");
  if(s.invoices.some(payable))throw Error("Review the outstanding invoice before changing plans.");
  if(!s.end||plan==="enterprise"|| (price(plan,cycle)??0)>(price(s.plan,cycle)??0) || (plan===s.plan&&cycle===s.cycle))throw Error("This plan change cannot be scheduled.");
  s.pending={plan,cycle,reason:reason?.trim().slice(0,250)};if(plan==="developer")s.status="Cancelled";
 });
}
export function reactivate(scope:Scope,version:number){return mutate(scope,version,"Removed scheduled sample plan change",s=>{if(!s.pending)throw Error("No change is scheduled.");s.pending=null;s.status="Active";});}
export function issueRenewal(scope:Scope,version:number){
 return mutate(scope,version,"Issued sample renewal invoice",s=>{
  if(!s.end||s.pending||inFlight(s.payment)||s.invoices.some(payable))throw Error("A renewal cannot be issued yet.");
  const q=quote({...s,end:null},s.plan,s.cycle,s.end);
  s.invoices.unshift(invoice(s,q,false));
 });
}
export function advancePeriod(scope:Scope,version:number){
 return mutate(scope,version,"Advanced the sample billing clock",s=>{
  if(!s.end||inFlight(s.payment))throw Error("No period can end while payment is unresolved.");
  const end=s.end;s.asOf=end;
  if(s.pending){
   const change=s.pending;s.pending=null;
   if(change.plan==="developer"){s.plan="developer";s.cycle="monthly";s.status="Free";s.start=end;s.end=null;return;}
   const q=quote({...s,end:null},change.plan,change.cycle,end);
   if(s.invoices.some(payable))throw Error("Settle the outstanding sample invoice before changing plans.");
   s.invoices.unshift(invoice(s,q,false));s.status="Pending payment";s.end=null;return;
  }
  const open=s.invoices.find(payable);
  if(open){open.status="Overdue";s.status="Past due";s.end=null;return;}
  const q=quote({...s,end:null},s.plan,s.cycle,end);
  s.invoices.unshift(invoice(s,q,false));s.status="Past due";s.end=null;
 });
}
function invoice(s:Billing,q:Quote,paid:boolean,method?:Method["brand"],ref?:string):Invoice {
 return {id:"DEMO-INV-2026-"+String(s.next++).padStart(4,"0"),plan:q.plan,cycle:q.cycle,description:plans[q.plan].name+(paid?" subscription":" renewal"),
 start:q.start,end:q.end,issued:s.asOf,due:q.start,subtotal:q.subtotal,discount:q.discount,credit:q.credit,total:q.total,
 paid:paid?q.total:0,refunded:0,status:paid?"Paid":"Open",billTo:{business:s.profile.business,address:[s.profile.address,s.profile.city,s.profile.country].join(", ")},method,ref};
}
export function start(scope:Scope,version:number,request:{invoice?:string;plan?:PlanId;cycle:Cycle;rail:Rail;brand:"Visa"|"Mastercard";outcome:Outcome;phone:string}) {
 return mutate(scope,version,"Started sample payment",s=>{
  if(inFlight(s.payment))throw Error("Check the existing payment before trying again.");
  if(!outcomes.includes(request.outcome) || (request.rail==="mpesa"&&/Card|Authentication/.test(request.outcome)) || (request.rail==="card"&&request.outcome==="Invalid test number"))throw Error("Choose an outcome for this method.");
  if(request.rail==="mpesa"&&normalPhone(request.phone)!=="+254700000000")throw Error("Use the provided sample number only.");
  const i=request.invoice?s.invoices.find(x=>x.id===request.invoice):undefined;
  if(request.invoice&&(!i||!payable(i)))throw Error("This invoice is not payable.");
  if(!i&&(!request.plan||request.plan==="developer"||request.plan==="enterprise"||(request.plan===s.plan&&request.cycle===s.cycle)||
    (price(request.plan,request.cycle)??0)<(price(s.plan,request.cycle)??0)||s.invoices.some(payable)))throw Error("This change is not payable. Review your subscription and outstanding invoices.");
  const q=i?undefined:quote(s,request.plan!,request.cycle);
  s.payment={id:"DEMO-PMT-"+s.next++,status:"Awaiting confirmation",method:request.rail==="mpesa"?{...sampleMethod("mpesa"),ending:"000"}:sampleMethod("card",request.brand),invoice:i?.id,quote:q,
   amount:i?i.total-i.paid:q!.total,outcome:request.outcome,checks:0,message:"No payment prompt was sent. Check the simulated status to continue."};
 });
}
export function check(scope:Scope,version:number,id:string,authenticated=false) {
 return mutate(scope,version,"Checked sample payment status",s=>{
  const p=s.payment;if(!p||p.id!==id||!inFlight(p))throw Error("No matching payment is awaiting verification.");
  p.checks++;
  if(p.outcome==="Delayed confirmation"&&p.checks<3){p.status="Verification pending";p.message="Still waiting for the sample provider. Do not start a second attempt.";return;}
  if(p.outcome==="Timed out"){p.status="Verification pending";p.message="The sample request timed out. The outcome is unknown; retries are blocked.";return;}
  if(p.outcome==="Authentication required"&&!authenticated){p.status="Authentication required";p.message="Complete the simulated card authentication. No provider page opens.";return;}
  if(!["Success","Delayed confirmation","Authentication required"].includes(p.outcome)){p.status="Failed";p.message=p.outcome+" (simulated). No funds moved.";return;}
  if(p.outcome==="Authentication required"&&p.status!=="Authentication required")throw Error("Check status before completing authentication.");
  const existing=p.invoice?s.invoices.find(i=>i.id===p.invoice):undefined;
  if(p.invoice&&(!existing||!payable(existing)||existing.total-existing.paid!==p.amount))throw Error("Invoice details changed.");
  const q=p.quote;
  if(!q&&!existing)throw Error("Missing payment target.");
  p.status="Verified (demo)";p.message="The simulated provider verified this payment. No funds moved.";
  p.receipt=p.method.brand==="M-Pesa"?"DEMO-MPESA-"+p.id.split("-").at(-1):p.id;
  const i=existing??invoice(s,q!,true,p.method.brand,p.receipt);
  if(existing){i.paid=i.total;i.status="Paid";i.method=p.method.brand;i.ref=p.receipt;}else s.invoices.unshift(i);
  p.settledInvoice=i.id;
  // A paid early renewal extends access without moving the preview clock.
  s.plan=i.plan;s.cycle=i.cycle;s.start=i.start;s.end=i.end;s.status="Active";s.pending=null;
 });
}
export function finishTimeout(scope:Scope,version:number){return mutate(scope,version,"Received simulated final failure",s=>{if(s.payment?.outcome!=="Timed out"||s.payment.status!=="Verification pending")throw Error("No unresolved timeout.");s.payment.status="Failed";s.payment.message="The simulated provider confirmed no funds moved. You can retry safely.";});}
export function methodChange(scope:Scope,version:number,action:"add"|"default"|"remove"|"label",method:Method){
 return mutate(scope,version,"Updated sample payment methods",s=>{
  const found=s.methods.find(m=>m.id===method.id);
  if(action==="add"){if(found||s.methods.some(m=>m.brand===method.brand&&m.ending===method.ending))throw Error("That sample method is already saved.");s.methods.push(method);s.defaultMethod??=method.id;return;}
  if(!found)throw Error("Payment method no longer exists.");
  if(action==="default")s.defaultMethod=found.id;
  if(action==="remove"){s.methods=s.methods.filter(m=>m.id!==found.id);if(s.defaultMethod===found.id)s.defaultMethod=null;}
  if(action==="label"){if(!method.label.trim()||method.label.length>60)throw Error("Enter a label of 1 to 60 characters.");found.label=method.label.trim();}
 });
}
export function saveProfile(scope:Scope,version:number,profile:Profile,notices:boolean[]){
 return mutate(scope,version,"Saved sample billing settings",s=>{
  const values=Object.fromEntries(profileFields.map(([key])=>[key,profile[key].trim()])) as Profile;
  const email=(v:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  if(profileFields.some(([key])=>values[key].length>255)||["business","contact","country","region","city","address"].some(key=>!values[key as ProfileField])||
   !email(values.email)||!email(values.delivery)||(values.phone&&!normalPhone(values.phone))||
   (values.recipients&&!values.recipients.split(",").every(x=>email(x.trim()))))throw Error("Check the required fields, email addresses and Kenyan phone format.");
  s.profile=values;s.notices=[...notices];
 });
}
