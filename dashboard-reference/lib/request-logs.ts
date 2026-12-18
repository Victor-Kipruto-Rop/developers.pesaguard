import type { Environment } from "./navigation";
import { MOCK_ORIGIN, type Method } from "./playground";

export const ANCHOR = Date.parse("2026-12-18T21:25:00Z");
const minute = 60_000, day = 1440 * minute;
export const dates = {"15m":"Last 15 minutes","1h":"Last hour","24h":"Last 24 hours","7d":"Last 7 days","30d":"Last 30 days",custom:"Custom range"};
const spans:Record<string,number> = {"15m":15*minute,"1h":60*minute,"24h":day,"7d":7*day,"30d":30*day};
export const methods = ["GET","POST","PUT","PATCH","DELETE","OPTIONS"] as const;
export const categories = ["Transactions","Expected payments","Reconciliation","Webhooks","Authentication","Other endpoints","M-Pesa"] as const;
export const keys = ["Default secret key","Default publishable key","CI pipeline","Staging app"] as const;
export const durations = {short:"Under 100 ms",medium:"100–500 ms",long:"500–1,000 ms",slow:"Over 1,000 ms"};
const routes = ["/api/v1/transactions","/api/v1/expected-payments","/api/v1/reconciliation","/api/v1/webhooks","/api/v1/auth/session","/api/v1/health"];
export const errors:Record<number,[string,string,string,string]> = {
 400:["Bad Request","invalid_request","The request could not be parsed.","Check the content type, JSON structure, and query parameter format."],
 401:["Unauthorized","authentication_failed","The sample credential was not accepted.","Check that the integration uses an active key for the correct environment."],
 403:["Forbidden","permission_denied","The API key lacks the required permission.","Review the key’s permissions and request only the scope this operation needs."],
 404:["Not Found","resource_not_found","The requested resource was not found.","Verify the resource ID, path, environment, and workspace."],
 408:["Request Timeout","request_timeout","The request timed out.","Check the client timeout. Verify the previous result before retrying a write."],
 422:["Unprocessable Entity","validation_failed","One or more fields failed validation.","Check required fields and value types in the endpoint documentation."],
 429:["Too Many Requests","rate_limit_exceeded","Too many requests.","Honor Retry-After when present and back off with jitter."],
 500:["Internal Server Error","internal_error","The request could not be completed.","Keep the request ID for support. Verify the outcome before repeating a write."],
 503:["Service Unavailable","service_unavailable","The service could not accept the request.","Check service status and retry with backoff when safe."],
};
export const statusText=(status:number)=>errors[status]?.[0]??({200:"OK",201:"Created",204:"No Content",304:"Not Modified"} as Record<number,string>)[status]??"Response";
export type Scope={workspace:string;project:string;env:Environment};
export type Log={id:string;traceId:string;scope:Scope;method:Method;endpoint:string;status:number;ms:number;keyId:string;keyName:string;category:typeof categories[number];at:number};
export const fields=["date","from","to","method","status","category","duration","key","q","bucket"] as const;
export type Field=typeof fields[number];
export type Filter=Record<Field,string>;
export const initial:Filter={date:"7d",from:"",to:"",method:"",status:"",category:"",duration:"",key:"",q:"",bucket:""};
export type SortField="status"|"method"|"endpoint"|"id"|"ms"|"keyName"|"at";
export type Sort={field:SortField;direction:"asc"|"desc"};
export type Bucket={start:number;end:number;success:number;redirect:number;client:number;server:number};
export type PageRequest={scope:Scope; filters:Filter;sort:Sort;page:number;size:number;clock:number;extra:readonly Log[]};
export type LogResult={rows:Log[];total:number;inventory:number;page:number;success:number;failed:number;average:number;trend:{total:number;success:number;failed:number;average:number}|null;buckets:Bucket[];updatedAt:number};

const dateValue=(s:string)=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function range(f:Filter, now:number):[number,number] {
 if(f.date==="custom")return dateValue(f.from)&&dateValue(f.to)&&f.from<=f.to?[Date.parse(f.from),Date.parse(f.to)+day-1]:[Infinity,-Infinity];
 return [now-(spans[f.date]??spans["7d"])+1,now];
}
export function readFilters(params:URLSearchParams):Filter{
 const f={...initial};
 for(const field of fields)f[field]=params.get(field)??initial[field];
 if(!Object.hasOwn(dates,f.date))f.date=initial.date;
 if(!dateValue(f.from))f.from="";if(!dateValue(f.to))f.to="";
 if(!methods.some(x=>x===f.method))f.method="";
 if(!/^(?:[2345]xx|[2-5]\d\d|specific|failed)$/.test(f.status))f.status="";
 if(!categories.some(x=>x===f.category))f.category="";
 if(!Object.hasOwn(durations,f.duration))f.duration="";
 if(!keys.some(x=>x===f.key))f.key="";
 if(!/^\d{13}:\d{13}$/.test(f.bucket))f.bucket="";
 f.q=/(?:^|\s)(?:bearer\s|basic\s|(?:sk|pk|whsec)[_-]|eyJ[\w-]+\.)/i.test(f.q)?"":f.q.replace(/[^a-zA-Z0-9 _./:-]/g,"").slice(0,100);
 return f;
}
const same=(a:Scope,b:Scope)=>a.workspace===b.workspace&&a.project===b.project&&a.env===b.env;
const top=[
 ["8f2a91",0,"GET",200,124,0],["7c3b82",1,"POST",201,186,1],["6d4c73",2,"GET",200,98,2],
 ["5e5d64",0,"GET",404,72,3,"/txn_1024"],["4f6e55",0,"GET",401,42,4],["3a7f46",1,"POST",429,31,5],
 ["2b8a37",3,"GET",200,112,6],["1c9b28",2,"POST",500,842,8],["9d0c19",3,"DELETE",204,64,10,"/wh_102"],["8e1d20",2,"GET",403,38,12]
] as const;
const cache=new Map<string,Log[]>();
const spread=(p:number)=>p+0.017*Math.sin(p*6*Math.PI)+0.006*Math.sin(p*14*Math.PI);
function record(scope:Scope,i:number,at:number,stream=false):Log{
 const live=scope.env==="live", n=live?i+13:i, group=(n*7+Math.floor(n/19))%routes.length;
 const first=!live&&!stream?top[i]:undefined;
 const total=live?9324:24856;
 const fail=stream?i%7===0:!first&&(i<total?(i*227)%total<(live?22:41):i%307===0);
 const category=first?first[1]:group;
 const method=first?.[2]??(n%11===0?methods[n%6]:n%7===0?"POST":"GET");
 const failureCode=i<total&&!stream?((i*227)%total<=6?(i%2===0?500:503):[400,401,403,404,408,422,429][n%7]):Number(Object.keys(errors)[n%9]);
 const status=first?.[3]??(fail?failureCode:(n%67===0&&i>=total?304:method==="POST"?201:method==="DELETE"?204:200));
 const ms=first?.[4]??(n%389===12?1220+(n%350):n%47===0?540+(n%450):45+(n*17)%164+(live?24:-1));
 const slug=first?.[0]??(stream?"tail_"+i.toString(36):(0x100000+i).toString(16));
 return {id:"req_"+(live?"live_":"")+slug,traceId:"trace_"+(live?"live_":"")+slug,scope,method,status,ms,
  endpoint:routes[category]+(first&&first.length===7?first[6]:""),category:categories[category],at,keyId:"key_"+n%4,keyName:keys[n%4]};
}
function fixture(scope:Scope){
 const token=JSON.stringify([scope.workspace,scope.project,scope.env]);
 const existing=cache.get(token);if(existing)return existing;
 const count=scope.env==="test"?24856:9324;
 const sizes=[count,Math.round(count*2.05)];
 const rows=sizes.flatMap((size,block)=>Array.from({length:size},(_,j)=>{
  const i=(block?count:0)+j;
  const at=block?ANCHOR-7*day-1-Math.floor(j*23*day/size):
   scope.env==="test"&&i<top.length?ANCHOR-top[i][5]*minute:ANCHOR-13*minute-Math.floor(spread((i-(scope.env==="test"?10:0))/count)*(7*day-13*minute));
  return record(scope,i,at);
 }));
 if(cache.size>=4)cache.delete(cache.keys().next().value!);
 cache.set(token,rows);return rows;
}
function criteria(r:Log,f:Filter){
 const query=f.q.trim().toLowerCase();
 return (!f.method||r.method===f.method)&&(!f.status||f.status==="specific"||f.status==="failed"&&r.status>=400||String(r.status)===f.status||f.status===Math.floor(r.status/100)+"xx")&&
   (!f.category||r.category===f.category)&&(!f.key||r.keyName===f.key)&&(!query||[r.id,r.endpoint,r.keyName,r.keyId].some(x=>x.toLowerCase().includes(query)))&&
   (!f.duration||(f.duration==="short"?r.ms<100:f.duration==="medium"?r.ms>=100&&r.ms<=500:f.duration==="long"?r.ms>500&&r.ms<=1000:r.ms>1000));
}
const historyCache=new Map<string,Log[]>();
const sampleRecurrences=new Map<string,Log[]>();
const scopeId=(scope:Scope)=>JSON.stringify([scope.workspace,scope.project,scope.env]);
export const logClock=(scope:Scope)=>sampleRecurrences.get(scopeId(scope))?.at(-1)?.at??ANCHOR;
function historyFixtures(scope:Scope){
 const key=scopeId(scope),existing=historyCache.get(key);if(existing)return existing;
 const live=scope.env==="live",labels=Object.keys(errors).map(Number),size=live?42:78;
 const rows=Array.from({length:96*size},(_,i)=>{
  const offset=Math.floor(i/size),slot=i%size,n=(i*13+(live?19:0))%97,at=ANCHOR-(31+offset)*day-Math.floor(slot*day/size);
  const base=record(scope,280000+i,at);
  if(slot===0&&offset%4===0)return {...base,method:"POST" as const,category:"M-Pesa" as const,endpoint:"/api/v1/mpesa/callbacks",status:offset%8===0?503:400};
  return {...base,status:slot%(live?8:11)===0?labels[n%labels.length]:base.method==="POST"?201:200};
 });
 if(historyCache.size>=4)historyCache.delete(historyCache.keys().next().value!);historyCache.set(key,rows);
 return rows;
}
function scopedRows(scope:Scope,from:number){
 return [...fixture(scope),...(from<ANCHOR-30*day?historyFixtures(scope):[]),...(sampleRecurrences.get(scopeId(scope))??[])];
}
export async function readLogRecords(scope:Scope,start:number,end:number,signal?:AbortSignal){
 await delay(signal);
 if(start>end)return [];
 return scopedRows(scope,start).filter(r=>r.at>=start&&r.at<=end);
}
// Monitoring fixtures only: never invokes a request, replay, or payment operation.
export function addSampleRecurrence(scope:Scope,source:Log){
 if(!same(scope,source.scope)||source.status<400)throw Error("This sample occurrence is outside your workspace scope.");
 const key=scopeId(scope),history=sampleRecurrences.get(key)??[],id=crypto.randomUUID(),at=logClock(scope)+1000;
 const row={...source,id:"req_recur_"+id,traceId:"trace_recur_"+id,at};
 if(sampleRecurrences.size>=8&&!sampleRecurrences.has(key))sampleRecurrences.delete(sampleRecurrences.keys().next().value!);
 sampleRecurrences.set(key,[...history,row].slice(-100));return row;
}
function rowsFor(p:PageRequest){
 const [start,end]=range(p.filters,p.clock);
 const source=[...p.extra,...scopedRows(p.scope,start)].filter(r=>same(r.scope,p.scope));
 const dedup=[...new Map(source.map(r=>[r.id,r])).values()];
 const matching=dedup.filter(r=>criteria(r,p.filters));
 const dated=matching.filter(r=>r.at>=start&&r.at<=end);
 const [lo,hi]=p.filters.bucket.split(":").map(Number);
 const rows=lo&&hi?dated.filter(r=>r.at>=lo&&r.at<=hi):dated;
 return {dedup,matching,dated,rows,start,end};
}
function counters(rows:Log[]){
 let success=0,failed=0,avg=0;
 for(const r of rows){if(r.status<300)success++;if(r.status>=400)failed++;avg+=r.ms;}
 return {total:rows.length,success,failed,average:Math.round(avg/Math.max(1,rows.length))};
}
function sortRows(rows:Log[],sort:Sort){
 return rows.sort((a,b)=>{
  const x=a[sort.field],y=b[sort.field];
  return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y)))*(sort.direction==="asc"?1:-1)||b.at-a.at||a.id.localeCompare(b.id);
 });
}
function graph(rows:Log[],start:number,end:number,interval:number){
 if(start>end)return [];
 const step=Math.max(1,interval,Math.ceil((end-start+1)/30));
 const buckets:Array<Bucket>=Array.from({length:Math.ceil((end-start+1)/step)},(_,i)=>({start:start+i*step,end:Math.min(end,start+(i+1)*step-1),success:0,redirect:0,client:0,server:0}));
 for(const row of rows){const b=buckets[Math.floor((row.at-start)/step)];b[row.status<300?"success":row.status<400?"redirect":row.status<500?"client":"server"]++;}
 return buckets;
}
function delay(signal?:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(new DOMException("Cancelled","AbortError"));};
  const timer=setTimeout(()=>{signal?.removeEventListener("abort",abort);resolve();},120);
  if(signal?.aborted){abort();return;}
  signal?.addEventListener("abort",abort,{once:true});
 });
}
// Replace with an authenticated, scoped transport. A real server must enforce access,
// retention, cursor/page limits, field-level redaction and export permissions itself.
export const logSource={
 async list(p:PageRequest,interval:number,signal?:AbortSignal):Promise<LogResult>{
  await delay(signal);
  const {dedup,matching,dated,rows,start,end}=rowsFor(p);
  const summary=counters(rows), length=end-start+1;
  const previous=Number.isFinite(length)&&!p.filters.bucket?matching.filter(r=>r.at>=start-length&&r.at<start):[];
  const page=Math.min(p.page,Math.max(1,Math.ceil(rows.length/p.size)));
  return { ...summary, inventory:dedup.length,page,rows:sortRows(rows,p.sort).slice((page-1)*p.size,page*p.size),
   trend:previous.length?counters(previous):null,buckets:graph(dated,start,end,interval),updatedAt:Date.now() };
 },
 async export(p:PageRequest,scope:"page"|"filtered"|"range",bounds?:[number,number],signal?:AbortSignal){
  await delay(signal);
  const result=rowsFor(p);
  const rows=sortRows(scope==="range"&&bounds?result.matching.filter(r=>r.at>=bounds[0]&&r.at<=bounds[1]):result.rows,p.sort);
  const page=Math.min(p.page,Math.max(1,Math.ceil(rows.length/p.size)));
  return (scope==="page"?rows.slice((page-1)*p.size,page*p.size):rows).map(exportRow);
 },
 count(p:PageRequest,scope:"page"|"filtered"|"range",bounds?:[number,number]){
  const r=rowsFor(p);
  return scope==="range"?(bounds?r.matching.filter(x=>x.at>=bounds[0]&&x.at<=bounds[1]).length:0):
    scope==="page"?Math.min(p.size,Math.max(0,r.rows.length-(Math.min(p.page,Math.max(1,Math.ceil(r.rows.length/p.size)))-1)*p.size)):r.rows.length;
 },
 subscribe(scope:Scope,clock:number,emit:(r:Log)=>void){
  let sequence=clock-ANCHOR;
  const timer=setInterval(()=>{sequence+=6000;emit(record(scope,sequence,ANCHOR+sequence,true));},6000);
  return ()=>clearInterval(timer);
 },
};
export const exportRow=(row:Log)=>({request_id:row.id,trace_id:row.traceId,environment:row.scope.env,method:row.method,endpoint:row.endpoint,
 status:row.status,duration_ms:row.ms,api_key_name:row.keyName,timestamp:new Date(row.at).toISOString()});
export type Format="csv"|"json"|"jsonl";
export function serialize(rows:ReturnType<typeof exportRow>[],format:Format){
 if(format==="json")return JSON.stringify(rows,null,2);
 if(format==="jsonl")return rows.map(row=>JSON.stringify(row)).join("\n")+"\n";
 const escape=(value:unknown)=>'"'+String(value).replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
 return [Object.keys(rows[0]??exportRow(record({workspace:"",project:"",env:"test"},0,ANCHOR))).join(","),
  ...rows.map(r=>Object.values(r).map(escape).join(","))].join("\r\n")+"\r\n";
}
export const paramsFor=(row:Log):Record<string,string>=>row.method==="GET"&&row.category==="Transactions"&&!row.endpoint.endsWith("/txn_1024")?{limit:"10",page:"1",status:"reconciled"}:{};
export function cURL(row:Log){
 const url=new URL(row.endpoint,MOCK_ORIGIN);
 for(const [key,value] of Object.entries(paramsFor(row)))url.searchParams.set(key,value);
 return "# Illustrative only. No credentials included.\ncurl -i -X "+row.method+" '"+url.href+"' -H 'Accept: application/json'";
}
export function playgroundHref(row:Log){
 return "/playground/?"+new URLSearchParams({log:"1",method:row.method,path:row.endpoint,env:row.scope.env,...paramsFor(row)});
}
export function details(row:Log){
 const query=paramsFor(row), error=errors[row.status];
 const requestBody=["POST","PUT","PATCH"].includes(row.method)?{reference:"example_record",mode:"simulation"}:undefined;
 const body=error?{error:{code:error[1],message:error[2],request_id:row.id}}:row.status===204||row.status===304?undefined:
  row.category==="Transactions"?{success:true,data:[{id:"txn_1024",amount:2500,currency:"KES",status:"reconciled"}],pagination:{page:1,limit:10,total:1},sample:true}:{success:true,request_id:row.id,sample:true};
 const requestHeaders:Record<string,string>={Accept:"application/json",Authorization:"[redacted]","User-Agent":"PesaGuard Preview/1.0","X-Request-ID":row.id};
 if(requestBody){requestHeaders["Content-Type"]="application/json";requestHeaders["Idempotency-Key"]="idem_••••";}
 const responseHeaders:Record<string,string>={"X-Request-ID":row.id};
 if(body)responseHeaders["Content-Type"]="application/json";
 if(row.status===429)responseHeaders["Retry-After"]="30";
 const stages=row.status===401?["Request received","Authentication rejected","Response returned"]:
  row.status===403?["Request received","Authentication completed","Authorization rejected","Response returned"]:
  row.status===429?["Request received","Authentication completed","Rate limit rejected","Response returned"]:
  row.status<400?["Request received","Authentication completed","Rate limit validated","Request validation completed","Database operation completed","Response serialized","Response returned"]:
  ["Request received","Request processing stopped","Response returned"];
 const portions=stages.length===7?[0,12/124,18/124,24/124,98/124,116/124,1]:stages.map((_,i)=>i/(stages.length-1));
 return {requestHeaders,responseHeaders,query,requestBody,body,error,timeline:stages.map((stage,i)=>({stage,at:Math.round(row.ms*portions[i])})),
  requestSize:requestBody?new TextEncoder().encode(JSON.stringify(requestBody)).length:0,
  responseSize:body?new TextEncoder().encode(JSON.stringify(body)).length:0};
}
