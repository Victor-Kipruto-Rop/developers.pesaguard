import { ANCHOR, initial, logSource, range, type Scope } from "./request-logs";

export const H=3600000, D=24*H;
export const SNAPSHOT=Math.floor(ANCHOR/H)*H+H; // End-exclusive UTC sample hour.
export const dates={"24h":"Last 24 hours","7d":"Last 7 days","30d":"Last 30 days",current:"Current usage period",previous:"Previous usage period",custom:"Custom date range"};
export const granularity={hour:"Hourly",day:"Daily",week:"Weekly",month:"Monthly"} as const;
export type Interval=keyof typeof granularity;
export const endpoints=[
 ["txn-list","Transactions","GET","/api/v1/transactions",8420,124],["payments","Expected payments","POST","/api/v1/expected-payments",5420,186],
 ["reconciliation","Reconciliation","GET","/api/v1/reconciliation",4186,98],["webhooks","Webhooks","GET","/api/v1/webhooks",2850,112],
 ["txn-record","Transactions","GET","/api/v1/transactions/:id",1820,82],["auth","Authentication","POST","/api/v1/auth/session",1460,64],
 ["other","Other endpoints","OPTIONS","/api/v1/health",700,156]
] as const;
export const credentials=[["primary","Default secret key","key_••••4A91"],["app","Default publishable key","key_••••2B1C"],["staging","Staging app","key_••••09C4"],["ci","CI pipeline","key_••••719D"]] as const;
const webhookFixtures=[["evt_finance","Finance portal","finance"],["evt_staging","Integration listener","listener"],["evt_ops","Archived endpoint","archive"]] as const;
export const methods=[...new Set(endpoints.map(x=>x[2]))];
export const q0={date:"7d",from:"",to:"",key:"",endpoint:"",method:"",status:"",resource:"",q:"",bucket:"",hook:""};
export type Filters=typeof q0;
export type Bounds=[number,number]; // [start, end)
export const statuses=["2xx","4xx","429","5xx"] as const;
type BucketStatus=typeof statuses[number];
export type Query={scope:Scope;filters:Filters;interval:Interval};
type Cell={at:number;route:number;key:number;hook:number;status:BucketStatus;n:number;inB:number;outB:number;ms:number;peak:number;latest:number;events:number;attempts:number;retry:number;webOk:number;webB:number};
export type Totals={requests:number;success:number;fail:number;limited:number;client:number;server:number;incoming:number;outgoing:number;bytes:number;latency:number;p95:number;
 events:number;attempts:number;retry:number;webOk:number;webFail:number;webBytes:number;webMs:number};
export type Point=Totals&{start:number;end:number;previous:number;previousBytes:number;peak:number;latest:number;label:string};
export type UsageRow=Totals&{id:string;name:string;identifier:string;method:string;last:number|null};
export type Quota={id:string;name:string;used:number;limit:number|null;unit:"count"|"bytes";recurring:boolean;description:string};
type ForecastPoint={start:number;label:string;actual:number|null;projected:number|null};
export type Usage={total:Totals;previous:Totals|null;points:Point[];rate:Point[];routes:UsageRow[];keys:UsageRow[];hooks:UsageRow[];methods:UsageRow[];
 categories:UsageRow[];limits:Quota[];coverage:number;reportPoints:Point[];ratePolicies:{name:string;limit:number;observed:number;scope:string}[];selected:Bounds;period:Bounds;updated:number;
 forecast:{current:number;daily:number;projected:number;limit:number;points:ForecastPoint[]}|null};
const selected=(s:string,list:readonly string[])=>list.includes(s)?s:"";
export function readFilters(params:URLSearchParams):Filters{
 const value=(key:keyof Filters)=>params.get(key)??"";
 const date=(key:"from"|"to")=>/^\d{4}-\d{2}-\d{2}$/.test(value(key))?value(key):"";
 const q=value("q");
 return {date:selected(value("date"),Object.keys(dates))||q0.date,from:date("from"),to:date("to"),
  key:selected(value("key"),credentials.map(r=>r[0])),endpoint:selected(value("endpoint"),endpoints.map(r=>r[0])),
  method:selected(value("method"),methods),status:selected(value("status"),statuses),
  resource:selected(value("resource"),["api","webhook"]),hook:selected(value("hook"),webhookFixtures.map(r=>r[0])),
  q:/(?:^|\s)(?:bearer\s|(?:sk|pk|whsec)[_-]|eyJ[\w-]+\.)/i.test(q)?"":q.replace(/[^a-zA-Z0-9 _./:-]/g,"").slice(0,90),
  bucket:/^\d{13}:\d{13}$/.test(value("bucket"))?value("bucket"):""};
}
export function quotaPeriod():Bounds{
 const t=new Date(SNAPSHOT-1);return [Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),1),Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,1)];
}
export function bounds(f:Filters):Bounds{
 const [a,b]=quotaPeriod();
 if(f.date==="previous"){const p=new Date(a);return [Date.UTC(p.getUTCFullYear(),p.getUTCMonth()-1,1),a];}
 if(f.date==="current")return [a,SNAPSHOT];
 if(f.date==="custom"){const [x,y]=range({...initial,date:"custom",from:f.from,to:f.to},SNAPSHOT);return [x,Math.min(y+1,SNAPSHOT)];}
 return [SNAPSHOT-(f.date==="24h"?1:f.date==="30d"?30:7)*D,SNAPSHOT];
}
const scopeKey=(scope:Scope)=>JSON.stringify([scope.workspace,scope.project,scope.env]);
const scopedCache=new Map<string,Cell[]>();
// Integer largest-remainder allocation keeps the request, byte and attempt totals reconcilable.
function allocate(total:number,weights:number[]){
 const sum=weights.reduce((a,b)=>a+b,0);if(!sum)return weights.map(()=>0);
 const fractions=weights.map(w=>total*w/sum), out=fractions.map(Math.floor);
 const rest=total-out.reduce((a,b)=>a+b,0);
 const rank=fractions.map((v,i)=>[v-out[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
 for(let k=0;k<rest;k++)out[rank[k][1]]++;
 return out;
}
function make(scope:Scope){
 const id=scopeKey(scope),saved=scopedCache.get(id);if(saved)return saved;
 const live=scope.env==="live",scale=live?.51:1, rows:Cell[]=[];
 // 17 deterministic weekly blocks. The leading Test week matches the sample request and transfer totals.
 for(let week=0;week<17;week++){
  const factor=week===0?scale:scale*(.886+(week%4===1?0:(week%4-2)*.07));
  const band:Cell[]=[];
  endpoints.forEach((route,r)=>{
   const total=Math.round(route[4]*factor);
   const hours=allocate(total,Array.from({length:168},(_,h)=>{
    const hour=new Date(SNAPSHOT-(week*168+h+1)*H).getUTCHours();
    return .55+(hour>=7&&hour<20?.94:.19)+.34*Math.sin(h/5+week+r/4)+.20*Math.cos(h/17);
   }));
   hours.forEach((count,h)=>{
    if(!count)return;
    const slot=week*168+h,at=SNAPSHOT-(slot+1)*H;
    const split=allocate(count,[58+(h%11),24+(r%3),10,5]);
    split.forEach((n,key)=>{if(n)band.push({at,route:r,key,hook:(r+key+Math.floor(h/12))%3,status:"2xx",n,inB:0,outB:0,
     ms:route[5]+(key%3)*9+(h%7)*8-21,peak:Math.floor(n*(h%47===3?.94:.3)),latest:Math.floor(n*.11),
     events:0,attempts:0,retry:0,webOk:0,webB:0});});
   });
  });
  const weights=band.map(c=>c.n), take=(n:number)=>allocate(Math.round(n*factor),weights);
  const inbound=take(128400000),outbound=take(357800000), events=take(12400);
  const webhookRetries=allocate(Math.round(446*factor),events);
  const webErrors=allocate(Math.round(192*factor),events);
  // Put rare HTTP outcomes on dispersed eligible cells to keep 429s and tail latency visible.
  const cases=band.map(()=>[] as BucketStatus[]);
  const picked=band.map((_,i)=>i).sort((a,b)=>((a*197+week*19)%band.length)-((b*197+week*19)%band.length));
  let cursor=0;
  for(const [status,n] of [["429",128],["4xx",143],["5xx",32]] as const){
   for(let j=0;j<Math.round(n*factor);j++){const i=picked[cursor++%picked.length];if(cases[i].length<band[i].n)cases[i].push(status);}
  }
  band.forEach((c,i)=>{
   const counts=statuses.map(status=>status==="2xx"?c.n-cases[i].length:cases[i].filter(s=>s===status).length);
   const a=allocate(inbound[i],counts),b=allocate(outbound[i],counts),e=allocate(events[i],counts),rr=allocate(webhookRetries[i],counts),wf=allocate(webErrors[i],counts),pe=allocate(c.peak,counts),now=allocate(c.latest,counts);
   statuses.forEach((status,j)=>{const n=counts[j];if(!n)return;
    rows.push({...c,status,n,inB:a[j],outB:b[j],ms:Math.max(10,c.ms+(j===3?440:j===2?-40:j===1?17:0)),peak:pe[j],latest:now[j],
     events:e[j],retry:rr[j],attempts:e[j]+rr[j],webOk:e[j]+rr[j]-wf[j],webB:(e[j]+rr[j])*(1300+(c.route%4)*470)});
   });
  });
 }
 if(scopedCache.size>=4)scopedCache.delete(scopedCache.keys().next().value!);scopedCache.set(id,rows);return rows;
}
const blank=():Totals=>({requests:0,success:0,fail:0,limited:0,client:0,server:0,incoming:0,outgoing:0,bytes:0,latency:0,p95:0,
 events:0,attempts:0,retry:0,webOk:0,webFail:0,webBytes:0,webMs:0});
function accumulate(rows:Cell[]):Totals{
 const t=blank(),hist=new Map<number,number>();
 for(const c of rows){
  t.requests+=c.n;t.success+=c.status==="2xx"?c.n:0;t.limited+=c.status==="429"?c.n:0;t.client+=c.status==="4xx"||c.status==="429"?c.n:0;t.server+=c.status==="5xx"?c.n:0;
  t.incoming+=c.inB;t.outgoing+=c.outB;t.latency+=c.ms*c.n;hist.set(c.ms,(hist.get(c.ms)??0)+c.n);
  t.events+=c.events;t.attempts+=c.attempts;t.retry+=c.retry;t.webOk+=c.webOk;t.webBytes+=c.webB;t.webMs+=(104+c.hook*34+(c.status==="5xx"?80:0))*c.attempts;
 }
 t.fail=t.client+t.server;t.bytes=t.incoming+t.outgoing;t.webFail=t.attempts-t.webOk;
 t.latency=Math.round(t.latency/(t.requests||1));t.webMs=Math.round(t.webMs/(t.attempts||1));
 let n=0;for(const [ms,count] of [...hist].sort((a,b)=>a[0]-b[0])){n+=count;if(n>=Math.ceil(t.requests*.95)){t.p95=ms;break;}}
 return t;
}
const byRange=(r:Cell[],a:number,b:number)=>r.filter(x=>x.at>=a&&x.at<b);
function matches(c:Cell,f:Filters){
 const route=endpoints[c.route],key=credentials[c.key];
 return (!f.endpoint||f.endpoint===route[0])&&(!f.key||f.key===key[0])&&(!f.method||f.method===route[2])&&
  (!f.status||f.status===c.status||(f.status==="4xx"&&c.status==="429"))&&(!f.q||`${route[1]} ${route[2]} ${route[3]} ${key[1]}`.toLowerCase().includes(f.q.trim().toLowerCase()))&&
  (f.resource!=="webhook"||c.attempts>0)&&(!f.hook||f.hook===webhookFixtures[c.hook][0]);
}
function resourceTotals(rows:Cell[],f:Filters){
 const t=accumulate(rows);
 return f.resource==="api"?{...t,events:0,attempts:0,retry:0,webOk:0,webFail:0,webBytes:0,webMs:0}:t;
}
const labelDate=(t:number,i:Interval)=>new Date(t).toISOString().slice(0,i==="hour"?13:i==="month"?7:10).replace("T"," ")+(i==="hour"?":00":"");
function timeGroups(bound:Bounds,wanted:Interval){
 const [start,end]=bound;if(!Number.isFinite(start)||end<=start)return [];
 const n=(end-start)/H, interval:Interval=wanted==="hour"&&n>192?(n>24*62?"week":"day"):wanted==="day"&&n>24*125?"week":wanted;
 const step=interval==="hour"?H:interval==="day"?D:D*7;
 const next=(t:number)=>{if(interval!=="month")return Math.min(end,t+step);const d=new Date(t);return Math.min(end,Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1));};
 const slots:{start:number;end:number;label:string}[]=[];
 for(let from=start;from<end&&slots.length<200;){
  const adjusted=interval==="hour"?from:Math.floor(from/D)*D;
  const to=next(adjusted);
  slots.push({start:from,end:to,label:labelDate(from,interval)});from=to;
 }
 return slots;
}
function ratePerHour(rows:Cell[]){
 const result=new Map<number,[number,number]>();
 for(const c of rows){const value=result.get(c.at)??[0,0];value[0]+=c.peak;value[1]+=c.latest;result.set(c.at,value);}
 return result;
}
function chart(rows:Cell[],previous:Cell[],b:Bounds,i:Interval,f:Filters):Point[]{
 const span=b[1]-b[0],rate=ratePerHour(rows);
 return timeGroups(b,i).map(t=>{
  const now=resourceTotals(byRange(rows,t.start,t.end),f), prev=resourceTotals(byRange(previous,t.start-span,t.end-span),f);
  let peak=0;for(let hour=Math.floor(t.start/H)*H;hour<t.end;hour+=H)peak=Math.max(peak,rate.get(hour)?.[0]??0);
  return {...t,...now,previous:prev.requests,previousBytes:prev.bytes,peak,latest:rate.get(Math.floor((t.end-1)/H)*H)?.[1]??0};
 });
}
export function activeBounds(f:Filters):Bounds{
 const [a,b]=bounds(f),[x,y]=f.bucket.split(":").map(Number);
 return x&&y?[Math.max(a,x),Math.min(b,y)]:[a,b];
}
function summarize(q:Query):Usage{
 const all=make(q.scope), selected=activeBounds(q.filters), b=bounds(q.filters), span=selected[1]-selected[0];
 const filtered=all.filter(c=>matches(c,q.filters)), rows=byRange(filtered,...selected), before=byRange(filtered,selected[0]-span,selected[0]);
 const period=quotaPeriod(), periodRows=byRange(all,...period), use=accumulate(periodRows), live=q.scope.env==="live";
 const aggregate=(id:string,name:string,identifier:string,method:string,subset:Cell[]):UsageRow=>({id,name,identifier,method,last:subset.length?subset.reduce((max,r)=>Math.max(max,r.at),0):null,...resourceTotals(subset,q.filters)});
 const routes=endpoints.map(([id,name,method,path],r)=>aggregate(id,name,path,method,rows.filter(c=>c.route===r))).filter(r=>r.requests);
 const keys=credentials.map(([id,name,masked],i)=>aggregate(id,name,masked,"",rows.filter(r=>r.key===i))).filter(r=>r.requests);
 const hooks=webhookFixtures.map(([id,name,host],i)=>aggregate(id,name,`https://${host}-${q.scope.env}.example.invalid/events`,"",rows.filter(c=>c.hook===i))).filter(r=>r.attempts);
 const cats=[...new Set(endpoints.map(x=>x[1]))];const categories=cats.map(name=>aggregate(name,name,name,"",rows.filter(c=>endpoints[c.route][1]===name))).filter(r=>r.requests);
 const max=live?200000:100000;
 const limits:Quota[]=[
  {id:"requests",name:"API requests",used:use.requests,limit:max,unit:"count",recurring:true,description:"Sample API requests in the UTC monthly usage period."},
  {id:"webhooks",name:"Webhook delivery attempts",used:use.attempts,limit:live?100000:50000,unit:"count",recurring:true,description:"Initial deliveries plus retry attempts. This is not a count of unique events."},
  {id:"bytes",name:"Data transfer",used:use.bytes,limit:live?null:5000000000,unit:"bytes",recurring:true,description:"Combined request and response payload bytes. Transport overhead is excluded."},
  {id:"keys",name:"Active API keys",used:live?2:4,limit:10,unit:"count",recurring:false,description:"Sample active credential inventory. Does not reset monthly."},
  {id:"endpoints",name:"Webhook endpoints",used:3,limit:10,unit:"count",recurring:false,description:"Configured sample destinations, including paused endpoints. Does not reset monthly."},
 ];
 const recent=byRange(all,SNAPSHOT-7*D,SNAPSHOT),d=accumulate(recent).requests/7;
 const plot:ForecastPoint[]=[];let cumulative=0;
 for(let t=period[0];t<period[1];t+=D){const cutoff=Math.min(SNAPSHOT,t+D);
  if(t<SNAPSHOT){cumulative+=accumulate(byRange(periodRows,t,cutoff)).requests;plot.push({start:t,label:labelDate(t,"day"),actual:cumulative,projected:null});}
  else plot.push({start:t,label:labelDate(t,"day"),actual:null,projected:Math.round(use.requests+d*((t+D-SNAPSHOT)/D))});
 }
 const included=byRange(filtered,...b), compare=byRange(filtered,b[0]-(b[1]-b[0]),b[0]);
 const rate=chart(rows,[],selected,q.interval,q.filters);
 const policyDefs=[["Core API",live?240:120,"Workspace"],["Transactions",live?100:60,"Endpoint"],["Reconciliation",30,"Endpoint"],["Webhooks",60,"Endpoint"],["Authentication",10,"Endpoint"],
  ["Default project",live?180:90,"Project"],["Default secret key",60,"API key"],["Core API burst",live?60:30,"Workspace"] ] as const;
 const ratePolicies=policyDefs.map(([name,limit,scope])=>{
  const relevant=rows.filter(c=>scope==="Project"||scope==="Workspace"||scope==="API key"&&c.key===0||scope==="Endpoint"&&endpoints[c.route][1]===name);
  // Burst fixture uses a separate one-second slot inside the synthetic peak minute.
  const observed=[...ratePerHour(relevant).values()].reduce((peak,[n])=>Math.max(peak,scope==="Workspace"&&name.endsWith("burst")?Math.ceil(n*.22):n),0);
  return {name,limit,observed,scope};
 });
 return {total:resourceTotals(rows,q.filters),previous:before.length?resourceTotals(before,q.filters):null,points:chart(included,compare,b,q.interval,q.filters),rate,
  routes,keys,hooks,methods:methods.map(method=>aggregate(method,method,method,method,rows.filter(c=>endpoints[c.route][2]===method))).filter(r=>r.requests),categories,limits,reportPoints:chart(rows,before,selected,q.interval,q.filters),
  coverage:all.length,ratePolicies,selected,period,updated:Date.now(),forecast:recent.length>=24*5&&d>0?{current:use.requests,daily:d,projected:Math.round(use.requests+d*((period[1]-SNAPSHOT)/D)),limit:max,points:plot}:null};
}
export function requestHref(row:UsageRow|undefined,filters:Filters){
 const route=endpoints.find(e=>e[0]===row?.id),key=credentials.find(k=>k[0]===row?.id);
 const [a,b]=activeBounds(filters);
 if(!Number.isFinite(a)||b<=a)return "/logs/";
 const q=new URLSearchParams({date:"custom",from:new Date(a).toISOString().slice(0,10),to:new Date(b-1).toISOString().slice(0,10)});
 if(route){q.set("q",route[3].replace("/:id","/txn_1024"));q.set("method",route[2]);}
 if(key)q.set("key",key[1]);
 if(filters.key&&!key)q.set("key",credentials.find(k=>k[0]===filters.key)![1]);
 if(filters.status)q.set("status",filters.status);
 return "/logs/?"+q;
}
function delay(signal?:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  const cancel=()=>{clearTimeout(timer);reject(new DOMException("Cancelled","AbortError"));};
  const timer=setTimeout(()=>{signal?.removeEventListener("abort",cancel);resolve();},110);
  if(signal?.aborted)cancel();else signal?.addEventListener("abort",cancel,{once:true});
 });
}
export const reports={summary:"Usage summary",volume:"API request volume",endpoint:"Endpoint usage",key:"API key usage",webhook:"Webhook usage",rate:"Rate limit violations",transfer:"Data transfer",complete:"Complete usage report"};
export type Report=keyof typeof reports;
type ReportRow=Record<string,string|number|null>;
function dataFor(report:Report,d:Usage):ReportRow[]{
 const annotate=(value:string,rows:ReportRow[])=>rows.map(r=>({report:value,...r}));
 const route=(r:UsageRow)=>({id:r.id,name:r.name,method:r.method,route:r.method?r.identifier:"",requests:r.requests,successful:r.success,errors:r.fail,average_ms:r.latency,p95_ms:r.p95,payload_bytes:r.bytes,http_429:r.limited});
 switch(report){
  case "summary":return [d.total];
  case "volume":return d.reportPoints.map(p=>({interval:new Date(p.start).toISOString(),requests:p.requests,successful:p.success,errors:p.fail,http_429:p.limited,previous:p.previous}));
  case "endpoint":return d.routes.map(route);
  case "key":return d.keys.map(r=>({...route(r),reference:r.identifier,last_used:r.last?new Date(r.last).toISOString():null}));
  case "webhook":return d.hooks.map(r=>({id:r.id,name:r.name,unique_events:r.events,attempts:r.attempts,retries:r.retry,successful:r.webOk,failed:r.webFail,average_ms:r.webMs,payload_bytes:r.webBytes}));
  case "rate":return d.rate.map(p=>({interval:new Date(p.start).toISOString(),http_429:p.limited,sample_peak_rpm:p.peak}));
  case "transfer":return d.reportPoints.map(p=>({interval:new Date(p.start).toISOString(),incoming_bytes:p.incoming,outgoing_bytes:p.outgoing,previous_bytes:p.previousBytes}));
  case "complete":return (["summary","volume","endpoint","key","webhook","rate","transfer"] as const).flatMap(r=>annotate(reports[r],dataFor(r,d)));
 }
}
const csv=(rows:ReportRow[])=>{
 const fields=[...new Set(rows.flatMap(r=>Object.keys(r)))];
 const escape=(s:unknown)=>'"'+String(s??"").replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
 return [fields.join(","),...rows.map(r=>fields.map(k=>escape(r[k])).join(","))].join("\r\n")+"\r\n";
};
export const usageSource={
 async data(q:Query,signal?:AbortSignal){await delay(signal);return summarize(q);},
 async export(q:Query,report:Report,format:"csv"|"json",allowed:boolean,signal?:AbortSignal){
  if(!allowed)throw Error("Your role cannot export sample usage.");
  await delay(signal);const data=summarize(q), period=data.selected;
  const safe=period[1]>period[0]?dataFor(report,data).map(r=>({...r,environment:q.scope.env,date_from:new Date(period[0]).toISOString(),date_to_exclusive:new Date(period[1]).toISOString()})):[];
  return {count:safe.length,body:format==="csv"?csv(safe):JSON.stringify(safe,null,2)};
 },
 async activity(q:Query,row?:UsageRow,signal?:AbortSignal){
  const [a,b]=activeBounds(q.filters);if(b<=a)return [];
  const url=new URL(requestHref(row,q.filters),"https://example.invalid");
  const p=url.searchParams;
  const result=await logSource.list({scope:q.scope,filters:{...initial,date:"custom",from:p.get("from")??"",to:p.get("to")??"",q:p.get("q")??"",method:p.get("method")??"",key:p.get("key")??"",status:p.get("status")??""},
    sort:{field:"at",direction:"desc"},page:1,size:25,clock:ANCHOR,extra:[]},0,signal);
  return result.rows.filter(r=>r.at>=a&&r.at<b).slice(0,5);
 },
};
export const bytes=(n:number)=>{
 const p=n>=1e9?3:n>=1e6?2:n>=1e3?1:0;return (n/1000**p).toLocaleString("en-KE",{maximumFractionDigits:p?1:0})+" "+["B","KB","MB","GB"][p];
};
