import { ANCHOR, dates, initial as logInitial, range, type Format, type Scope } from "./request-logs";
export { ANCHOR, dates };
export const catalog = {
 "Transactions":"transaction.received transaction.created transaction.updated transaction.completed transaction.failed transaction.reversed transaction.duplicate_detected",
 "Expected payments":"payment.expected.created payment.expected.updated payment.expected.received payment.expected.partially_received payment.expected.completed payment.expected.overdue payment.expected.cancelled",
 "Reconciliation":"reconciliation.started reconciliation.completed reconciliation.matched reconciliation.unmatched reconciliation.failed reconciliation.exception.created reconciliation.exception.resolved",
 "M-Pesa":"mpesa.callback.received mpesa.callback.processed mpesa.callback.failed mpesa.c2b.received mpesa.stk.completed mpesa.stk.failed mpesa.b2c.completed mpesa.b2c.failed",
 "Fraud and risk":"fraud.alert.created fraud.alert.updated fraud.alert.resolved risk.transaction.flagged risk.transaction.reviewed",
 "Webhooks":"webhook.endpoint.created webhook.endpoint.updated webhook.endpoint.disabled webhook.delivery.succeeded webhook.delivery.failed webhook.delivery.retry_scheduled",
 "Security":"security.api_key.created security.api_key.revoked security.api_key.rotated security.rate_limit.exceeded security.suspicious_activity.detected"
} as const;
export type Category=keyof typeof catalog;
export const groups=Object.keys(catalog) as Category[];
export const sources=["Core API","M-Pesa integration","Reconciliation engine","Fraud detection engine","Webhook service","Security service"] as const;
const provider:Record<Category,typeof sources[number]>={"Transactions":"Core API","Expected payments":"Core API","Reconciliation":"Reconciliation engine","M-Pesa":"M-Pesa integration","Fraud and risk":"Fraud detection engine","Webhooks":"Webhook service","Security":"Security service"};
export const types=groups.flatMap(group=>catalog[group].split(" ").map(name=>({group,name})));
export const states=["Delivered","Pending","Failed","Retrying","Partially delivered","Not subscribed"] as const;
export type Status=typeof states[number];
type DeliveryState="Delivered"|"Pending"|"Failed"|"Retrying";
export type Endpoint={id:string;name:string;url:string;active:boolean};
export type Attempt={id:string;at:number;code:number|null;ms:number|null;kind:"Initial"|"Automatic retry"|"Manual retry"|"Replay"; signed?:boolean; outcome:"Queued"|"Acknowledged"|"Rejected"};
export type Delivery={id:string;endpoint:Endpoint;status:DeliveryState;attempts:Attempt[];last:number|null;next:number|null;failure:string|null};
type Audit={id:string;action:"Replay"|"Manual retry";at:number;endpoint:string;attemptId:string};
export type EventRow={
 id:string;scope:Scope;type:string;category:Category;source:typeof sources[number];resourceType:string;resourceId:string;correlation:string;
 cause:string|null;trace:string;request:string|null;at:number;published:number;apiVersion:"v1";schemaVersion:"1.0";route:readonly string[];base:Status;
};
export type Changes=Readonly<Record<string,{deliveries:Delivery[];audit:Audit[]}>>;
export type Summary={total:number;delivered:number;pending:number;failed:number;notSubscribed:number};
export type Tick=Summary&{start:number;end:number};
export const defaults={date:"7d",from:"",to:"",q:"",category:"",type:"",status:"",source:"",endpoint:"",bucket:""};
export type Filters=typeof defaults;
export type Order="type"|"id"|"resourceId"|"source"|"status"|"at";
export type Query={scope:Scope;filters:Filters;field:Order;asc:boolean;page:number;size:number;clock:number;extra:readonly EventRow[];changes:Changes;includeOperational:boolean};
export type Result={rows:EventRow[];summary:Summary;prior:Summary|null;ticks:Tick[];inventory:number;page:number;updated:number};
export const eventBounds=(f:Filters,clock:number)=>range({...logInitial,date:f.date,from:f.from,to:f.to},clock);
const minute=60000, day=86400000;
const equal=(a:Scope,b:Scope)=>a.env===b.env&&a.project===b.project&&a.workspace===b.workspace;
const blank=():Summary=>({total:0,delivered:0,pending:0,failed:0,notSubscribed:0});
export const typeValues=(v:string)=>v.split(",").filter(name=>types.some(t=>t.name===name));
export function readEventFilters(p:URLSearchParams):Filters {
 const hasDate=(s:string)=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 const q=p.get("q")??"", w=p.get("endpoint")??"", bucket=p.get("bucket")??"";
 const pick=(k:string,options:readonly string[])=>options.find(x=>x===p.get(k))??"";
 return {date:pick("date",Object.keys(dates))||defaults.date,from:hasDate(p.get("from")??"")?p.get("from")!:"",to:hasDate(p.get("to")??"")?p.get("to")!:"",
  q:/(?:^|\s)(?:bearer\s|basic\s|(?:sk|pk|whsec)[_-]|eyJ[\w-]+\.)/i.test(q)?"":q.replace(/[^a-zA-Z0-9 _.:/-]/g,"").slice(0,100),
  category:pick("category",groups),type:[...new Set(typeValues(p.get("type")??""))].sort().join(","),status:pick("status",states),source:pick("source",sources),
  endpoint:/^[\w-]{1,80}$/.test(w)?w:"",bucket:/^\d{13}:\d{13}$/.test(bucket)?bucket:""};
}
const featured=[
 ["8f2a91","transaction.received","txn_1024","Delivered",0,"req_8f2a91"],
 ["7c3b82","reconciliation.matched","rec_2048","Delivered",1,null],
 ["6d4c73","payment.expected.created","pay_3012","Delivered",2,"req_7c3b82"],
 ["5e5d64","mpesa.callback.received","cb_4096","Pending",3,null],
 ["4f6e55","reconciliation.failed","rec_2050","Failed",4,"req_1c9b28"],
 ["3a7f46","fraud.alert.created","alt_5012","Delivered",5,null],
 ["2b8a37","transaction.reversed","txn_1028","Retrying",7,null],
 ["1c9b28","payment.expected.overdue","pay_3018","Delivered",9,null],
 ["9d0c19","webhook.delivery.failed","dlv_6012","Not subscribed",11,null],
 ["8e1d20","reconciliation.exception.created","exc_7012","Delivered",12,null],
 ["70bc19","reconciliation.started","rec_2048","Delivered",14,null],
 ["70bc20","reconciliation.completed","rec_2048","Delivered",13,null]
] as const;
function id(scope:Scope,n:string){return "evt_"+(scope.env==="live"?"live_":"")+n;}
const internal=(type:string)=>type.startsWith("webhook.")||type.startsWith("security.");
export const localEndpoints=(scope:Scope):Endpoint[]=>[
 {id:"evt_finance",name:"Finance portal (sample)",url:`https://finance-${scope.env}.example.invalid/webhooks/pesaguard`,active:true},
 {id:"evt_staging",name:"Integration listener (sample)",url:`https://listener-${scope.env}.example.invalid/events`,active:true},
 {id:"evt_ops",name:"Archived endpoint (sample)",url:`https://archive-${scope.env}.example.invalid/events`,active:false}
];
const business=types.filter(t=>!internal(t.name));
const topStatus=(i:number,live:boolean):Status=>{
 const j=i-(live?0:featured.length);
 if(j>=0&&j<(live?63:146))return j%5===0?"Retrying":"Pending";
 if(j>=0&&j<(live?84:189))return j%5===0?"Partially delivered":"Failed";
 return "Delivered";
};
function sample(scope:Scope,i:number,at:number,era:"week"|"month"|"stream"):EventRow{
 const live=scope.env==="live", example=!live&&era==="week"?featured[i]:undefined;
 const n=i+(live?19:0), k=n*533+Math.floor(n/41);
 const type=example?types.find(t=>t.name===example[1])!: (era==="month"||era==="stream"?types:business)[k%(era==="week"?business.length:types.length)];
 const slug=example?.[0]??(era==="stream"?"stream_"+i.toString(36):(0x500000+i).toString(16));
 const resource=example?.[2]??["txn","pay","rec","cb","alt","wh","sec"][groups.indexOf(type.group)]+"_"+(8000+Math.floor(i/5)).toString(16);
 const base=example?.[3]??(internal(type.name)?"Not subscribed":era==="week"?topStatus(i,live):states[k%states.length]);
 // Correlation/causation are assigned in the fixtures, never inferred by time.
 const linked=!!example&&["8f2a91","7c3b82","70bc19","70bc20"].includes(example[0]);
 const cause=example?.[0]==="7c3b82"?"70bc20":example?.[0]==="70bc20"?"70bc19":null;
 return {id:id(scope,slug),scope,type:type.name,category:type.group,source:provider[type.group],resourceType:({"Transactions":"Transaction","Expected payments":"Expected payment",Reconciliation:"Reconciliation","M-Pesa":"Callback","Fraud and risk":"Alert",Webhooks:"Webhook",Security:"Security event"}[type.group]),resourceId:resource,
  correlation:"corr_"+(linked?"txn_reconcile_1024":resource),cause:cause?id(scope,cause):null,trace:"trace_"+slug,
  request:example?.[5]??null,at:at-600,published:at,apiVersion:"v1",schemaVersion:"1.0",base,
  route:base==="Not subscribed"?[]:base==="Partially delivered"?["evt_finance","evt_staging"]:base==="Failed"&&i%10===4?["evt_staging"]:["evt_finance"]};
}
const fixtures = new Map<string,EventRow[]>();
function scoped(scope:Scope){
 const key=JSON.stringify(scope),cached=fixtures.get(key);if(cached)return cached;
 const count=scope.env==="test"?12846:4850, intro=scope.env==="test"?featured.length:0;
 const base=Array.from({length:count},(_,i)=>{
  const f=(i-intro)/count,p=f+.013*Math.sin(6*Math.PI*f)+.007*Math.sin(14*Math.PI*f);
  const at=i<intro?ANCHOR-featured[i][4]*minute:ANCHOR-15*minute-Math.floor(p*(7*day-15*minute-2000));
  return sample(scope,i,at,"week");
 });
 const older=Array.from({length:Math.round(count*.9)},(_,i)=>sample(scope,count+i,ANCHOR-7*day-Math.floor(i*23*day/Math.round(count*.9)),"month"));
 if(fixtures.size>=4)fixtures.delete(fixtures.keys().next().value!);
 const rows=[...base,...older];fixtures.set(key,rows);return rows;
}
export function statusOf(row:EventRow,changes:Changes):Status{
 const all=changes[row.id]?.deliveries;if(!all)return row.base;
 if(!all.length)return "Not subscribed";
 if(all.every(d=>d.status==="Delivered"))return "Delivered";
 if(all.some(d=>d.status==="Retrying"))return "Retrying";
 if(all.some(d=>d.status==="Pending"))return "Pending";
 if(all.some(d=>d.status==="Delivered"))return "Partially delivered";
 return "Failed";
}
export function deliveriesOf(row:EventRow,changes:Changes):Delivery[]{
 return changes[row.id]?.deliveries??row.route.map((id,i)=>{
  const endpoint=localEndpoints(row.scope).find(endpoint=>endpoint.id===id)!;
  const status:DeliveryState=row.base==="Partially delivered"?i===0?"Delivered":"Failed":row.base==="Not subscribed"?"Pending":row.base;
  const attempts:Attempt[]=Array.from({length:status==="Pending"?0:status==="Delivered"?1:status==="Retrying"?2:3},(_,j)=>({
   id:"att_"+row.id.slice(4)+"_"+i+"_"+j,at:row.published+180+j*9000,code:status==="Delivered"?200:503,ms:status==="Delivered"?126:284+j*81,
   kind:j===0?"Initial":"Automatic retry",outcome:status==="Delivered"?"Acknowledged":"Rejected"
  }));
  return {id:"dlv_"+row.id.slice(4)+"_"+i,endpoint,status,attempts,last:attempts.at(-1)?.at??null,next:status==="Retrying"?row.published+10*minute:null,
    failure:status==="Failed"?"The sample endpoint returned HTTP 503 after the final attempt.":status==="Retrying"?"The sample endpoint returned HTTP 503.":null};
 });
}
export function payloadOf(r:EventRow){
 const object=r.type==="transaction.received"?{id:r.resourceId,amount:2500,currency:"KES",payment_method:"mpesa",reference:"INV-DEMO-1024",status:"received"}:
  {id:r.resourceId,kind:r.resourceType,stage:r.type.split(".").at(-1),sample:true};
 return {id:r.id,type:r.type,created_at:new Date(r.at).toISOString(),environment:r.scope.env,api_version:r.apiVersion,schema_version:r.schemaVersion,data:{object}};
}
export function endpointIds(row:EventRow,changes:Changes){return changes[row.id]?.deliveries.map(d=>d.endpoint.id)??row.route;}
export function replayEndpoints(row:EventRow,changes:Changes){
 if(internal(row.type)||!row.route.length)return [];
 const deliveries=deliveriesOf(row,changes);
 return localEndpoints(row.scope).filter(e=>e.active&&endpointIds(row,changes).includes(e.id)&&!deliveries.some(d=>d.endpoint.id===e.id&&(d.status==="Pending"||d.status==="Retrying")));
}
export function canRetry(row:EventRow,delivery:Delivery){
 return !internal(row.type)&&delivery.status==="Failed"&&delivery.endpoint.active;
}
const statuses=(row:EventRow,changes:Changes,into:Summary)=>{
 into.total++;
 switch(statusOf(row,changes)){
  case "Delivered":into.delivered++;break;
  case "Pending":case "Retrying":into.pending++;break;
  case "Failed":case "Partially delivered":into.failed++;break;
  case "Not subscribed":into.notSubscribed++;break;
 }
};
function all(q:Query){
 return [...new Map([...scoped(q.scope),...q.extra.filter(row=>equal(row.scope,q.scope))].map(r=>[r.id,r])).values()].filter(r=>q.includeOperational||!internal(r.type));
}
function criteria(r:EventRow,q:Query){
 const f=q.filters;
 return (!f.q||`${r.id} ${r.type} ${r.resourceId}`.toLowerCase().includes(f.q.trim().toLowerCase()))&&
  (!f.category||f.category===r.category)&&(!f.type||f.type.split(",").includes(r.type))&&
  (!f.status||f.status===statusOf(r,q.changes))&&(!f.source||f.source===r.source)&&(!f.endpoint||endpointIds(r,q.changes).includes(f.endpoint));
}
function prepare(q:Query,override?:[number,number]){
 const raw=all(q),filtered=raw.filter(r=>criteria(r,q));
 const [start,end]=override??eventBounds(q.filters,q.clock);
 const dated=filtered.filter(r=>r.at>=start&&r.at<=end);
 const [a,b]=q.filters.bucket.split(":").map(Number);
 return {inventory:raw.length,filtered,dated,rows:!override&&a&&b?dated.filter(r=>r.at>=a&&r.at<=b):dated,start,end};
}
function ordered(rows:EventRow[],q:Query){
 return rows.sort((a,b)=>{
  const x=q.field==="status"?statusOf(a,q.changes):a[q.field], y=q.field==="status"?statusOf(b,q.changes):b[q.field];
  return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y)))*(q.asc?1:-1)||b.at-a.at||a.id.localeCompare(b.id);
 });
}
function wait(signal?:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(new DOMException("Cancelled","AbortError"));};
  const timer=setTimeout(()=>{signal?.removeEventListener("abort",abort);resolve();},110);
  if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});
 });
}
function counts(rows:EventRow[],q:Query){const total=blank();for(const row of rows)statuses(row,q.changes,total);return total;}
function exportProjection(r:EventRow,q:Query,include:boolean){
 return {event_id:r.id,type:r.type,resource_id:r.resourceId,source:r.source,environment:r.scope.env,delivery_status:statusOf(r,q.changes),
  created_at:new Date(r.at).toISOString(),...(include?{payload:payloadOf(r)}:{})};
}
export type ExportSelection="page"|"all"|"range";
const maxPage=(n:number,size:number)=>Math.max(1,Math.ceil(n/size));
function exportRange(q:Query,selection:ExportSelection,bounds?:[number,number]){
 return selection==="range"&&!bounds?[]:prepare(q,selection==="range"?bounds:undefined).rows;
}
// Prototype adapter only. A live adapter must authenticate and authorize every list/export/
// mutation, filter and redact server-side, and queue idempotent deliveries, never business work.
export const eventSource={
 async list(q:Query,interval:number,signal?:AbortSignal):Promise<Result>{
  await wait(signal);
  const {inventory,filtered,dated,rows,start,end}=prepare(q), span=end-start+1;
  const step=Math.max(1,interval,Math.ceil(span/28));
  const ticks:Tick[]=span>0?Array.from({length:Math.ceil(span/step)},(_,i)=>({...blank(),start:start+i*step,end:Math.min(end,start+(i+1)*step-1)})):[];
  for(const r of dated)statuses(r,q.changes,ticks[Math.floor((r.at-start)/step)]);
  const page=Math.min(q.page,maxPage(rows.length,q.size));
  const prior=Number.isFinite(span)&&span>0&&!q.filters.bucket?filtered.filter(r=>r.at>=start-span&&r.at<start):[];
  return {inventory,ticks,page,rows:ordered(rows,q).slice((page-1)*q.size,page*q.size),summary:counts(rows,q),prior:prior.length?counts(prior,q):null,updated:Date.now()};
 },
 related(q:Query,r:EventRow){
  if(!equal(q.scope,r.scope))return [];
  return all(q).filter(x=>x.id!==r.id&&(x.resourceId===r.resourceId||x.correlation===r.correlation||x.cause===r.id||r.cause===x.id))
    .sort((a,b)=>a.at-b.at).slice(0,100);
 },
 count(q:Query,selection:ExportSelection,bounds?:[number,number]){
  const n=exportRange(q,selection,bounds).length;return selection==="page"?Math.min(q.size,Math.max(0,n-(Math.min(q.page,maxPage(n,q.size))-1)*q.size)):n;
 },
 async export(q:Query,selection:ExportSelection,format:Format,include:boolean,bounds?:[number,number],signal?:AbortSignal){
  await wait(signal);
  let rows=ordered(exportRange(q,selection,bounds),q);
  if(selection==="page"){const page=Math.min(q.page,maxPage(rows.length,q.size));rows=rows.slice((page-1)*q.size,page*q.size);}
  return {count:rows.length,content:formatEvents(rows.map(r=>exportProjection(r,q,include)),format)};
 },
 subscribe(scope:Scope,clock:number,emit:(row:EventRow)=>void){
  let value=clock-ANCHOR;
  const timer=setInterval(()=>{value+=6000;emit(sample(scope,value,ANCHOR+value,"stream"));},6000);
  return ()=>clearInterval(timer);
 },
};
export function formatEvents(rows:ReturnType<typeof exportProjection>[],format:Format){
 if(format==="json")return JSON.stringify(rows,null,2);
 if(format==="jsonl")return rows.map(row=>JSON.stringify(row)).join("\n")+"\n";
 const esc=(x:unknown)=>'"'+(typeof x==="object"?JSON.stringify(x):String(x)).replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
 return rows.length?[Object.keys(rows[0]).join(","),...rows.map(row=>Object.values(row).map(esc).join(","))].join("\r\n")+"\r\n":"";
}
export function eventDocument(row:EventRow,q:Query){return exportProjection(row,q,true);}
const changesByScope=new Map<string,Changes>();
// Sample audit survives in-app navigation, but never crosses a workspace, project or environment.
export const readEventChanges=(scope:Scope):Changes=>changesByScope.get(JSON.stringify(scope))??{};
const limits=new Map<string,number[]>();
const signatures=new Map<string,CryptoKey>();
async function signFixture(scope:Scope,row:EventRow,at:number,attemptId:string){
 const keyId=JSON.stringify(scope), encoder=new TextEncoder();
 let key=signatures.get(keyId);
 if(!key){key=await crypto.subtle.generateKey({name:"HMAC",hash:"SHA-256"},false,["sign"]);if(signatures.size>=4)signatures.delete(signatures.keys().next().value!);signatures.set(keyId,key);}
 const result=await crypto.subtle.sign("HMAC",key,encoder.encode(at+"."+attemptId+"."+JSON.stringify(payloadOf(row))));
 // Do not return the signing material, signature, or any authorization headers.
 return result.byteLength===32;
}
export type Operation={kind:"Replay";endpointIds:string[];confirmed:boolean}|{kind:"Manual retry";deliveryId:string;confirmed:boolean};
export async function queueOperation(q:Query,row:EventRow,operation:Operation,canManage:boolean,signal?:AbortSignal):Promise<Changes>{
 if(!canManage||!operation.confirmed||!equal(q.scope,row.scope)||internal(row.type))throw Error("This event is not eligible for this action.");
 const current=all(q).find(r=>r.id===row.id);
 if(!current||current.type!==row.type||current.at!==row.at)throw Error("This sample event is no longer available.");
 let deliveries=deliveriesOf(row,q.changes).map(delivery=>({...delivery,attempts:[...delivery.attempts]}));
 const eligible=replayEndpoints(row,q.changes);
 const targetIds=operation.kind==="Replay"?[...new Set(operation.endpointIds)]:[];
 const retry=operation.kind==="Manual retry"?deliveries.find(item=>item.id===operation.deliveryId&&canRetry(row,item)):null;
 if(operation.kind==="Replay"?(!targetIds.length||targetIds.some(x=>!eligible.some(e=>e.id===x))):!retry)throw Error("Choose an eligible sample endpoint or failed delivery.");
 const targets=retry?[retry.endpoint.id]:targetIds;
 if(operation.kind==="Replay"&&targets.some(id=>deliveries.some(d=>d.endpoint.id===id&&d.attempts.at(-1)?.outcome==="Queued")))throw Error("This event already has a queued simulation for that endpoint.");
 const key=JSON.stringify(q.scope), now=Date.now(), recent=(limits.get(key)??[]).filter(t=>now-t<60000);
 if(recent.length>=5)throw Error("Sample queue limit reached. Try again in a minute.");
 if(limits.size>=20&&!limits.has(key))limits.delete(limits.keys().next().value!);
 limits.set(key,[...recent,now]);
 await wait(signal);
 const audit=[...(q.changes[row.id]?.audit??[])];
 for(const endpointId of targets){
  const endpoint=eligible.find(e=>e.id===endpointId)??retry!.endpoint;
  const attemptId="att_"+crypto.randomUUID(), signed=await signFixture(q.scope,row,now,attemptId);
  if(signal?.aborted)throw new DOMException("Cancelled","AbortError");
  const attempt:Attempt={id:attemptId,kind:operation.kind,at:now,code:null,ms:null,outcome:"Queued",signed};
  audit.push({id:"audit_"+crypto.randomUUID(),action:operation.kind,at:now,endpoint:endpoint.name,attemptId});
  if(retry){deliveries=deliveries.map(d=>d.id===retry.id?{...d,status:"Retrying",attempts:[...d.attempts,attempt],next:null}:d);}
  else deliveries.push({id:"dlv_"+crypto.randomUUID(),endpoint,status:"Pending",attempts:[attempt],last:null,next:null,failure:null});
 }
 const result={...q.changes,[row.id]:{deliveries,audit}};
 if(changesByScope.size>=8&&!changesByScope.has(key))changesByScope.delete(changesByScope.keys().next().value!);
 changesByScope.set(key,result);
 return result;
}
