import { resources } from "./resources";
import { ANCHOR, addSampleRecurrence, categories as domains, errors, initial, keys, logClock, methods, range, readFilters, readLogRecords, type Log, type Scope } from "./request-logs";

export const levels=["Critical","High","Medium","Low"] as const;
export const states=["New","Investigating","Resolved","Ignored","Reopened"] as const;
export const categories=["Authentication","Authorization","Validation","Transactions","Expected payments","Reconciliation","M-Pesa integration","Webhooks","Rate limits","Server & service"] as const;
export const statuses=Object.keys(errors).map(Number);
export const codes=Object.values(errors).map(entry=>entry[1]);
export { methods, keys };
export type Level=typeof levels[number];
export type State=typeof states[number];
export type Category=typeof categories[number];
export type Filters={date:string;from:string;to:string;q:string;category:string;code:string;http:string;level:string;state:string;endpoint:string;method:string;key:string;bucket:string};
export const defaults:Filters={date:"7d",from:"",to:"",q:"",category:"",code:"",http:"",level:"",state:"",endpoint:"",method:"",key:"",bucket:""};
export type Occurrence={log:Log;id:string;code:string;category:Category;message:string;route:string;group:string;fingerprint:string;issueId:string};
export type Activity={id:string;kind:string;actor:string;at:number;before?:State;after?:State;note?:string};
type Life={state:State;changedAt:number;resolvedAt:number|null;ignoredUntil:number|null;autoReopen:boolean;audit:Activity[]};
export type Issue={id:string;scope:Scope;code:string;category:Category;message:string;route:string;http:number;method:Log["method"];fingerprint:string;
  level:Level;state:State;all:Occurrence[];occurrences:Occurrence[];first:number;last:number;integrations:string[];affectedPct:number|null;activity:Activity[];
  resolvedAt:number|null;ignoredUntil:number|null;autoReopen:boolean};
export type Interval="hour"|"day"|"week";
export type SortKey="level"|"code"|"state"|"count"|"integrations"|"first"|"last";
export type ErrorQuery={scope:Scope;filters:Filters;interval:Interval;page:number;size:number;sort:SortKey;asc:boolean};
type Tick={start:number;end:number;label:string;total:number;client:number;server:number;previous:number};
export type ErrorReport={issues:Issue[];groups:Issue[];matched:Issue[];page:number;count:number;total:number;requests:number;errorRate:number|null;previous:{total:number;rate:number|null}|null;
  critical:number;unresolved:number;window:[number,number];points:Tick[];distribution:{status:number;count:number}[];endpoints:{group:string;count:number;requests:number}[];recent:Occurrence[];updated:number};
export type Operation="Investigating"|"Resolved"|"Ignored"|"Reopened";
export const actionsFor=(state:State):Operation[]=>state==="New"||state==="Reopened"?["Investigating","Resolved","Ignored"]:
 state==="Investigating"?["Resolved","Ignored"]:["Reopened"];
const hour=3600000,day=24*hour;
const timeline=new Map<string,Map<string,Life>>();
const scopeKey=(s:Scope)=>JSON.stringify([s.workspace,s.project,s.env]);
const equivalent=(a:Scope,b:Scope)=>scopeKey(a)===scopeKey(b);
export const normalizeRoute=(s:string)=>s.replace(/([/])(?:txn_|wh_)[A-Za-z0-9_-]+(?=\/|$)/g,"$1:id");
const safeText=(s:string)=>s.replace(/\b(?:Bearer|Basic)\s+[\w.+/=-]+|\b(?:sk|pk|whsec)[_-][\w-]+|\beyJ[\w.-]+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s().-]?){8,}\d|\b(?:postgres(?:ql)?|redis|mysql):\/\/[^\s]+/gi,"[redacted]");
export function noteValue(s:string){
 const why=s.trim();
 if(why.length>350)throw Error("Use 350 characters or fewer.");
 if(/(?:password|authorization|cookie|otp|api[\s_-]?key|token|signing secret)\s*[:=]|(?:https?:\/\/)[^\s/]+:[^\s/]+@|\b(?:\d{1,3}\.){3}\d{1,3}\b|traceback|stack trace/i.test(why))throw Error("Do not enter credentials, IP addresses, or stack traces.");
 return safeText(why);
}
function bucketCategory(log:Log):Category{
 if(log.status===401)return "Authentication";if(log.status===403)return "Authorization";if(log.status===429)return "Rate limits";
 if(log.category==="M-Pesa")return "M-Pesa integration";
 if(log.status===400||log.status===422)return "Validation";if(log.status===503||log.category==="Other endpoints")return "Server & service";
 return log.category==="Authentication"?"Authentication":log.category==="Webhooks"?"Webhooks":log.category==="Reconciliation"?"Reconciliation":
  log.category==="Expected payments"?"Expected payments":log.status>=500?"Server & service":"Transactions";
}
function hash(s:string,seed=0x811c9dc5){
 let v=seed;for(let i=0;i<s.length;i++)v=Math.imul(v^s.charCodeAt(i),0x01000193);
 return (v>>>0).toString(16).padStart(8,"0");
}
export function describe(log:Log):Occurrence{
 const [_,code,message]=errors[log.status]??["Failure","request_failed","The sample request failed."];
 const route=normalizeRoute(log.endpoint),category=bucketCategory(log);
 const signature=JSON.stringify([scopeKey(log.scope),code,log.status,log.method,route,category]);
 const fingerprint=hash(signature)+hash(signature,0x5851f42d);
 return {id:"occ_"+log.id.slice(4),issueId:"iss_"+fingerprint,log,code,category,message,route,group:log.category,fingerprint};
}
function issueStateStore(scope:Scope){
 const key=scopeKey(scope),current=timeline.get(key);if(current)return current;
 if(timeline.size>=12)timeline.delete(timeline.keys().next().value!);
 const next=new Map<string,Life>();timeline.set(key,next);return next;
}
function issueLife(samples:Occurrence[]):Life{
 const first=samples[0],last=samples.at(-1)!;
 const state:State=first.log.status===500&&first.group==="Reconciliation"?"Investigating":first.log.status===422?"Ignored":first.log.status===400||first.log.status===404?"Resolved":"New";
 const audit:Activity[]=[{id:first.id+"-first",kind:"Issue first detected",actor:"Sample monitor",at:first.log.at,after:"New"}];
 if(samples.length>1)audit.push({id:last.id+"-additional",kind:"Additional occurrences recorded",actor:"Sample monitor",at:last.log.at,note:(samples.length-1)+" additional sample requests."});
 if(state!=="New")audit.push({id:first.id+"-status",kind:state==="Investigating"?"Marked as investigating":state==="Ignored"?"Issue ignored":"Issue resolved",
  actor:"Sample developer",at:last.log.at,before:"New",after:state,...(state==="Investigating"?{note:"Review the correlated request before repeating this operation."}:{})});
 return {state,changedAt:last.log.at,resolvedAt:state==="Resolved"?last.log.at:null,ignoredUntil:null,autoReopen:true,audit};
}
export function effectiveSeverity(rows:Occurrence[],endpointRequests:number,settings={criticalRate:.04,criticalCount:2,highCount:4,persistence:hour}):Level{
 const first=rows[0],last=rows.at(-1)!;
 const persisted=last.log.at-first.log.at>=settings.persistence,keys=new Set(rows.map(r=>r.log.keyId)).size;
 const rate=endpointRequests?100*rows.length/endpointRequests:0;
 const important=first.group==="Reconciliation"||first.group==="Transactions"||first.group==="Expected payments";
 if(first.log.status>=500&&important&&rows.length>=settings.criticalCount&&persisted&&(keys>=2||rate>=settings.criticalRate))return "Critical";
 if(first.log.status>=500||first.log.status===429&&rows.length>=2||first.log.status===401&&rows.length>=2||rows.length>=settings.highCount&&rate>=settings.criticalRate)return "High";
 if(rows.length>=2||first.log.status===401||first.log.status===403||first.log.status===429)return "Medium";
 return "Low";
}
const cancel=()=>new DOMException("Cancelled","AbortError");
const permitted=(scope:Scope,i:Issue)=>equivalent(scope,i.scope)&&i.all.length>0&&i.all.every(r=>equivalent(scope,r.log.scope)&&r.issueId===i.id);
const parseMulti=(v:string,allowed:readonly string[])=>[...new Set(v.split(",").filter(x=>allowed.includes(x)))].sort().join(",");
const selected=(want:string,value:string)=>!want||want.split(",").includes(value);
export function errorFilters(p:URLSearchParams):Filters{
 const base=readFilters(p),get=(k:string)=>p.get(k)??"";
 return {...defaults,date:base.date,from:base.from,to:base.to,q:base.q,bucket:base.bucket,
  category:parseMulti(get("category"),categories),code:parseMulti(get("code"),codes),http:parseMulti(get("http"),statuses.map(String)),level:parseMulti(get("level"),levels),
  state:parseMulti(get("state"),[...states,"all"]),endpoint:parseMulti(get("endpoint"),domains),method:parseMulti(get("method"),methods),key:parseMulti(get("key"),keys)};
}
export const windowFor=(scope:Scope,f:Filters)=>range({...initial,date:f.date,from:f.from,to:f.to},logClock(scope));
function chosen(scope:Scope,f:Filters):[number,number]{
 const [a,b]=windowFor(scope,f),[x,y]=f.bucket.split(":").map(Number);
 return x&&y?[Math.max(a,x),Math.min(b,y)]:[a,b];
}
const open=(s:State)=>s!=="Resolved"&&s!=="Ignored";
function reconcile(l:Life,at:number,latest:number){
 const before=l.state;
 const timeout=before==="Ignored"&&l.ignoredUntil!==null&&at>=l.ignoredUntil;
 const again=before==="Resolved"&&l.autoReopen&&l.resolvedAt!==null&&latest>l.resolvedAt;
 if(timeout||again){l.state="Reopened";l.changedAt=at;l.ignoredUntil=null;l.audit.push({id:crypto.randomUUID(),kind:timeout?"Ignore expired":"Automatically reopened",actor:"Sample monitor",
  at:timeout?at:latest,before,after:"Reopened",note:again?"A new request matched the same error fingerprint.":undefined});}
 return l;
}
function currentState(scope:Scope,i:Issue){
 const map=issueStateStore(scope);let state=map.get(i.fingerprint);
 if(!state){state=issueLife(i.all);map.set(i.fingerprint,state);}return state;
}
export function issueAction(scope:Scope,manage:boolean,issues:Issue[],action:Operation,note:string,ignore:number|null){
 if(!manage)throw Error("Your role cannot manage issues.");
 const message=noteValue(note), seen=new Set<string>();
 return issues.filter(i=>!seen.has(i.id)&&!!seen.add(i.id)).map(i=>{
  if(!permitted(scope,i))return {id:i.id,ok:false,detail:"This issue is outside the active scope."};
  const state=currentState(scope,i), before=state.state;
  if(!actionsFor(before).includes(action))return {id:i.id,ok:false,detail:`${before} issues cannot be set to ${action.toLowerCase()}.`};
  if(action==="Ignored"&&ignore!==null&&![hour,day,7*day].includes(ignore))return {id:i.id,ok:false,detail:"Choose a valid ignore duration."};
  const at=logClock(scope);
  state.state=action;state.changedAt=at;
  state.resolvedAt=action==="Resolved"?at:null;
  state.ignoredUntil=action==="Ignored"&&ignore!==null?at+ignore:null;
  state.audit.push({id:crypto.randomUUID(),kind:action==="Investigating"?"Marked as investigating":"Issue "+action.toLowerCase(),actor:"Sample developer",at,before,after:action,note:message||undefined});
  return {id:i.id,ok:true,detail:action};
 });
}
export function issueNote(scope:Scope,manage:boolean,i:Issue,note:string){
 if(!manage||!permitted(scope,i))throw Error("Your role cannot update this issue.");
 const text=noteValue(note);if(!text)throw Error("Enter an investigation note.");
 const record=currentState(scope,i);
 record.audit.push({id:crypto.randomUUID(),kind:"Investigation note added",actor:"Sample developer",at:logClock(scope),before:record.state,after:record.state,note:text});
}
export function autoReopen(scope:Scope,manage:boolean,i:Issue,enabled:boolean){
 if(!manage||!permitted(scope,i))throw Error("Your role cannot update this issue.");
 const record=currentState(scope,i);if(record.autoReopen===enabled)return;
 record.autoReopen=enabled;record.audit.push({id:crypto.randomUUID(),kind:enabled?"Automatic reopening enabled":"Automatic reopening disabled",actor:"Sample developer",at:logClock(scope)});
}
export function simulateRecurrence(scope:Scope,manage:boolean,i:Issue){
 if(!manage||!permitted(scope,i))throw Error("Your role cannot simulate this occurrence.");
 if(currentState(scope,i).state!=="Resolved")throw Error("Resolve this issue before testing recurrence.");
 const sample=addSampleRecurrence(scope,i.all.at(-1)!.log),record=currentState(scope,i);
 record.audit.push({id:crypto.randomUUID(),kind:"Additional occurrence detected",actor:"Sample monitor",at:sample.at,note:"A synthetic failed request was added. No API request was made."});
 reconcile(record,logClock(scope),sample.at);
 return sample;
}
function dimension(row:Log,f:Filters){
 return selected(f.method,row.method)&&selected(f.endpoint,row.category)&&selected(f.key,row.keyName);
}
function countBreakdown(occurrences:Occurrence[],since:number,through:number,step:number,previous:Occurrence[]):Tick[]{
 if(!Number.isFinite(since)||through<since)return [];
 const aligned=Math.max(step,Math.ceil((through-since+1)/100/step)*step), width=through-since+1;
 const slots:Tick[]=Array.from({length:Math.ceil(width/aligned)},(_,i)=>{
  const start=since+i*aligned;return {start,end:Math.min(through,start+aligned-1),label:new Date(start).toISOString().slice(5,aligned<hour?16:aligned<day?13:10).replace("T",aligned>=hour?" ":" ")+(aligned>=hour&&aligned<day?":00":""),total:0,client:0,server:0,previous:0};
 });
 for(const each of occurrences){const i=Math.floor((each.log.at-since)/aligned);if(slots[i]){slots[i].total++;slots[i][each.log.status>=500?"server":"client"]++;}}
 for(const each of previous){const i=Math.floor((each.log.at-since+width)/aligned);if(slots[i])slots[i].previous++;}
 return slots;
}
function severityFor(records:Occurrence[],requests:Log[]){
 return effectiveSeverity(records,requests.filter(r=>normalizeRoute(r.endpoint)===records[0].route).length);
}
export const trendFor=(rows:Occurrence[],bounds:[number,number])=>countBreakdown(rows,...bounds,Math.min(day,Math.max(60_000,Math.ceil((bounds[1]-bounds[0])/14/60000)*60000)),[]);
function sortValue(i:Issue,key:SortKey){
 switch(key){case "level":return levels.indexOf(i.level);case "count":return i.occurrences.length;case "integrations":return i.integrations.length;default:return i[key];}
}
export async function loadErrors(q:ErrorQuery,signal?:AbortSignal):Promise<ErrorReport>{
 const [a,b]=windowFor(q.scope,q.filters),[start,end]=chosen(q.scope,q.filters),width=b-a+1;
 const from=Number.isFinite(width)&&width>0?Math.min(a-width,ANCHOR-127*day):ANCHOR-127*day;
 const raw=await readLogRecords(q.scope,from,logClock(q.scope),signal);
 if(signal?.aborted)throw cancel();
 const all=raw.filter(r=>r.status>=400).map(describe).sort((x,y)=>x.log.at-y.log.at||x.id.localeCompare(y.id));
 const grouped=new Map<string,Occurrence[]>();
 for(const r of all){const same=grouped.get(r.fingerprint);if(same)same.push(r);else grouped.set(r.fingerprint,[r]);}
 const f=q.filters, matching=raw.filter(r=>dimension(r,f)), denominator=matching.filter(r=>r.at>=start&&r.at<=end), broader=matching.filter(r=>r.at>=a&&r.at<=b);
 const previous=matching.filter(r=>r.at>=a-width&&r.at<a), stateStore=issueStateStore(q.scope);
 const volumes=(rows:Log[])=>{
  const map=new Map<string,number>();for(const r of rows){const route=normalizeRoute(r.endpoint),key=r.method+" "+route;map.set(route,(map.get(route)??0)+1);map.set(key,(map.get(key)??0)+1);}return map;
 };
 const inDateVolumes=volumes(broader.length?broader:previous), filteredVolumes=volumes(denominator);
 const groups:Issue[]=[], recentWide:Occurrence[]=[], recent:Occurrence[]=[],prevOccurrences:Occurrence[]=[];
 const term=f.q.trim().toLowerCase();
 for(const records of grouped.values()){
  const x=records[0],last=records.at(-1)!;
  if(!selected(f.category,x.category)||!selected(f.code,x.code)||!selected(f.http,String(x.log.status))||
    term&&![x.issueId,x.message,x.code,x.route].some(s=>s.toLowerCase().includes(term)))continue;
  const prior=records.filter(r=>r.log.at>=a-width&&r.log.at<a&&dimension(r.log,f));
  const inRange=records.filter(r=>r.log.at>=a&&r.log.at<=b&&dimension(r.log,f));
  const visible=inRange.filter(r=>r.log.at>=start&&r.log.at<=end),pop=visible.length?visible:inRange.length?inRange:prior;
  if(!pop.length)continue;
  const severity=effectiveSeverity(pop,inDateVolumes.get(x.route)??0);
  if(!selected(f.level,severity))continue;
  const stored=stateStore.get(x.fingerprint),life=reconcile(stored??issueLife(records),logClock(q.scope),last.log.at);
  if(f.state&&f.state!=="all"&&!selected(f.state,life.state))continue;
  if(!stored&&life.state==="Reopened")stateStore.set(x.fingerprint,life);
  prevOccurrences.push(...prior);recentWide.push(...inRange);recent.push(...visible);
  if(!visible.length)continue;
  const integrations=[...new Set(visible.map(r=>r.log.keyName))].sort();
  const denom=filteredVolumes.get(x.log.method+" "+x.route)??0;
  groups.push({id:x.issueId,scope:q.scope,code:x.code,category:x.category,message:x.message,route:x.route,http:x.log.status,method:x.log.method,fingerprint:x.fingerprint,
   level:severity,state:life.state,all:records,occurrences:[...visible].reverse(),first:x.log.at,last:last.log.at,integrations,
   affectedPct:denom?100*visible.length/denom:null,activity:[...life.audit,{id:x.id+"-severity",kind:"Severity assigned for this view",actor:"Sample monitor",at:x.log.at,note:severity+" · calculated from selected occurrences, endpoint volume and persistence."}].sort((x,y)=>x.at-y.at),
   resolvedAt:life.resolvedAt,ignoredUntil:life.ignoredUntil,autoReopen:life.autoReopen});
 }
 const sorted=groups.filter(i=>f.state||open(i.state)).sort((x,y)=>{
  const a=sortValue(x,q.sort),b=sortValue(y,q.sort);
  return (typeof a==="number"&&typeof b==="number"?a-b:String(a).localeCompare(String(b)))*(q.asc?1:-1)||y.last-x.last;
 });
 const page=Math.min(q.page,Math.max(1,Math.ceil(sorted.length/q.size)));
 const distribution=statuses.map(status=>({status,count:recent.filter(x=>x.log.status===status).length})).filter(s=>s.count);
 const endpoints=domains.map(group=>({group,count:recent.filter(r=>r.group===group).length,requests:denominator.filter(r=>r.category===group).length})).filter(x=>x.count).sort((x,y)=>y.count-x.count);
 const target=q.interval==="hour"?hour:q.interval==="week"?7*day:day;
 const step=width<=hour?Math.max(60_000,Math.ceil(width/12/60000)*60000):target;
 return {issues:sorted.slice((page-1)*q.size,page*q.size),groups:sorted,matched:groups,count:sorted.length,page,total:recent.length,requests:denominator.length,
  errorRate:denominator.length?recent.length/denominator.length*100:null,previous:!f.bucket&&previous.length?{total:prevOccurrences.length,rate:prevOccurrences.length/previous.length*100}:null,
  critical:groups.filter(i=>open(i.state)&&i.level==="Critical").length,unresolved:groups.filter(i=>open(i.state)).length,window:[start,end],
  points:countBreakdown(recentWide,a,b,step,prevOccurrences),distribution,endpoints,recent:recent.sort((x,y)=>y.log.at-x.log.at).slice(0,7),updated:Date.now()};
}
export async function evaluateErrors(scope:Scope,filters:{category:string;http:string;level:string},minutes:number,end=logClock(scope),signal?:AbortSignal){
 const rows=await readLogRecords(scope,end-minutes*60000+1,end,signal);
 const groups=new Map<string,Occurrence[]>();
 for(const log of rows){if(log.status<400)continue;const r=describe(log),old=groups.get(r.issueId)??[];old.push(r);groups.set(r.issueId,old);}
 let count=0;
 for(const group of groups.values()){
  group.sort((a,b)=>a.log.at-b.log.at);const r=group[0];
  if(selected(filters.category,r.category)&&selected(filters.http,String(r.log.status))&&selected(filters.level,severityFor(group,rows)))count+=group.length;
 }
 return {count,requests:rows.length};
}
export function logsHref(scope:Scope,f:Filters,log?:Log,group?:string){
 if(log)return "/logs/?"+new URLSearchParams({date:"custom",from:new Date(log.at).toISOString().slice(0,10),to:new Date(log.at).toISOString().slice(0,10),q:log.id});
 const [a,b]=chosen(scope,f), p=new URLSearchParams({status:f.http&&!f.http.includes(",")?f.http:"failed"});
 if(Number.isFinite(a)&&Number.isFinite(b)&&a<=b){p.set("date","custom");p.set("from",new Date(a).toISOString().slice(0,10));p.set("to",new Date(b).toISOString().slice(0,10));p.set("bucket",a+":"+b);}
 if(group)p.set("category",group);else if(f.endpoint&&!f.endpoint.includes(","))p.set("category",f.endpoint);
 if(f.method&&!f.method.includes(","))p.set("method",f.method);
 if(f.key&&!f.key.includes(","))p.set("key",f.key);
 return "/logs/?"+p;
}
export const guidance:Record<number,{causes:string[];steps:string[];retry:string;link:string;label:string}>={
 400:{causes:["Malformed JSON or an unsupported request content type.","Incorrect request parameters."],steps:["Compare the request method and body with the API reference.","Validate JSON and required query parameters before sending."],retry:"Correct the request before resubmitting.",link:resources.apiReference,label:"API reference"},
 401:{causes:["Missing, expired, revoked, or wrong-environment API credential."],steps:["Check the Authorization header in your own integration without sharing the value.","Confirm the key is active and belongs to the selected environment."],retry:"Retry only after restoring authentication.",link:"/api-keys/",label:"API keys"},
 403:{causes:["The key lacks the required scope or workspace access."],steps:["Check resource ownership and required scopes.","Use a permitted key without expanding permissions unnecessarily."],retry:"Wait until authorization has been corrected.",link:"/api-keys/",label:"API keys"},
 404:{causes:["Incorrect route, resource ID or environment."],steps:["Compare the route and method with the API reference.","Confirm the resource exists in this workspace and environment."],retry:"Do not retry an unchanged invalid identifier.",link:resources.apiReference,label:"API reference"},
 408:{causes:["The client deadline expired before an outcome was confirmed."],steps:["Check request duration and the client timeout.","Look up the original request or resource before repeating a write."],retry:"Use bounded retries only for safe operations.",link:"/logs/",label:"Request Logs"},
 422:{causes:["One or more required fields or data types are invalid."],steps:["Review allowed values and field types in the API reference.","Validate the updated request in the playground with sample data."],retry:"Correct validation failures first.",link:resources.apiReference,label:"API reference"},
 429:{causes:["A configured request window or quota was exceeded."],steps:["Inspect usage and identify bursts or redundant calls.","Honor Retry-After when provided; apply exponential backoff with jitter."],retry:"Ramp traffic back up gradually and avoid unbounded retry loops.",link:"/usage/",label:"Usage & rate limits"},
 500:{causes:["The service could not complete the request."],steps:["Save the request ID and check API status.","Contact developer support if repeated failures persist."],retry:"Retry only when safe and the original outcome is known.",link:resources.status,label:"API status"},
 503:{causes:["The service was temporarily unable to accept the request."],steps:["Check API status and honor Retry-After when provided.","Use bounded backoff to prevent repeated load during recovery."],retry:"Avoid uncontrolled retries.",link:resources.status,label:"API status"},
};
export type ExportSet="page"|"selected"|"all"|"occurrences"|"complete";
export type ExportFormat="csv"|"json"|"jsonl";
type ExportRow=Record<string,string|number>;
export async function exportRows(q:ErrorQuery,set:ExportSet,ids:string[],details:boolean,allowed:boolean,signal?:AbortSignal){
 if(!allowed)throw Error("Your role cannot export issues.");
 const report=await loadErrors(q,signal), group=set==="page"?report.issues:set==="selected"?report.groups.filter(i=>ids.includes(i.id)):set==="occurrences"||set==="complete"?report.matched:report.groups;
 const issue=(i:Issue):ExportRow=>({record_type:"issue",issue_id:i.id,environment:q.scope.env,error_code:i.code,status:i.http,route:i.route,
  severity:i.level,lifecycle:i.state,occurrences:i.occurrences.length,first_seen:new Date(i.first).toISOString(),last_seen:new Date(i.last).toISOString(),...(details?{message:i.message,category:i.category}:{})});
 const occurrence=(r:Occurrence):ExportRow=>({record_type:"occurrence",issue_id:r.issueId,request_id:r.log.id,environment:q.scope.env,error_code:r.code,
  status:r.log.status,route:r.route,method:r.log.method,duration_ms:r.log.ms,timestamp:new Date(r.log.at).toISOString(),...(details?{message:r.message,category:r.category}:{})});
 if(set==="occurrences")return group.flatMap(i=>i.occurrences.map(occurrence));
 if(set==="complete")return [...group.map(issue),...group.flatMap(i=>i.occurrences.map(occurrence))];
 return group.map(issue);
}
export function serialize(rows:ExportRow[],format:ExportFormat){
 if(format==="json")return JSON.stringify(rows,null,2);
 if(format==="jsonl")return rows.map(row=>JSON.stringify(row)).join("\n")+"\n";
 const headings=[...new Set(rows.flatMap(r=>Object.keys(r)))];
 const quote=(x:string|number|undefined)=>'"'+String(x??"").replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
 return [headings.join(","),...rows.map(row=>headings.map(h=>quote(row[h])).join(","))].join("\r\n")+"\r\n";
}
