import {categories,levels,noteValue,statuses,evaluateErrors} from "./error-monitor";
import {logClock,type Scope} from "./request-logs";
export type AlertDraft={name:string;category:string;level:string;http:string;kind:"count"|"percentage";threshold:number;minutes:number;minimum:number;cooldown:number;
 channel:"email"|"in-app";email:string;enabled:boolean;recovery:boolean};
export type ErrorAlert=AlertDraft&{id:string;env:Scope["env"];above:boolean;lastTriggered:number|null;lastRecovery:number|null;status:"Not evaluated"|"Below threshold"|"Above threshold"|"Insufficient volume"|"Cooldown"};
export const formDefaults:AlertDraft={name:"",category:"",level:"",http:"",kind:"count",threshold:5,minutes:5,minimum:1,cooldown:30,channel:"email",email:"",enabled:true,recovery:true};
type Audit={ruleId:string;at:number;event:"Created"|"Edited"|"Enabled"|"Disabled"|"Deleted"|"Sample trigger"|"Sample recovery"};
const store=new Map<string,{rules:ErrorAlert[];audit:Audit[]}>();
const key=(s:Scope)=>JSON.stringify([s.workspace,s.project,s.env]);
function get(scope:Scope){
 const token=key(scope),existing=store.get(token);if(existing)return existing;
 const seed=(id:string,name:string,p:Partial<AlertDraft>):ErrorAlert=>({...formDefaults,id,name,...p,email:"developer@example.invalid",env:scope.env,above:false,lastTriggered:null,lastRecovery:null,status:"Not evaluated"});
 const state={rules:[
  seed("rate","High error rate",{kind:"percentage",threshold:5,minimum:10}),seed("server","Server error spike",{category:"Server & service",threshold:20}),
  seed("auth","Authentication failures",{category:"Authentication",threshold:10,minutes:15}),seed("hooks","Webhook failures",{category:"Webhooks",threshold:5,minutes:10,enabled:false}),
 ],audit:[] as Audit[]};
 if(store.size>=12)store.delete(store.keys().next().value!);store.set(token,state);return state;
}
const assert=(allowed:boolean)=>{if(!allowed)throw Error("Your role cannot manage error alerts.");};
const audit=(s:ReturnType<typeof get>,id:string,event:Audit["event"],at=Date.now())=>{s.audit=[{ruleId:id,event,at},...s.audit].slice(0,150);};
const shape=(r:AlertDraft)=>JSON.stringify([r.category,r.level,r.http,r.kind,r.threshold,r.minutes,r.minimum,r.channel,r.email]);
export function normalizeAlert(input:AlertDraft):AlertDraft{
 const name=noteValue(input.name);if(!name||name.length>80)throw Error("Enter an alert name between 1 and 80 characters.");
 if(input.category&&!categories.some(c=>c===input.category)||input.level&&!levels.some(l=>l===input.level)||input.http&&!statuses.some(n=>String(n)===input.http))
  throw Error("Choose a supported category, severity and status.");
 if(!["count","percentage"].includes(input.kind)||!Number.isFinite(input.threshold)||input.threshold<=0||
   (input.kind==="count"&&!Number.isInteger(input.threshold))||(input.kind==="percentage"&&input.threshold>100))throw Error("Enter a valid count or percentage.");
 if(![5,10,15,30,60].includes(input.minutes)||!Number.isInteger(input.minimum)||input.minimum<1||input.minimum>100000||![5,15,30,60,120].includes(input.cooldown))throw Error("Choose a valid window, minimum volume and cooldown.");
 if(!["email","in-app"].includes(input.channel))throw Error("Choose a notification channel.");
 const email=input.channel==="email"?input.email.trim().toLowerCase():"";
 if(input.channel==="email"&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))throw Error("Enter a valid email recipient.");
 return {...input,name,email};
}
// One trigger per crossing. If cooldown blocks a new crossing, evaluate again later;
// never treat missing sample traffic as recovery.
export function evaluateRule(rule:ErrorAlert,summary:{count:number;requests:number},at:number){
 if(summary.requests<rule.minimum)return {rule:{...rule,status:"Insufficient volume" as const},event:null};
 const value=rule.kind==="percentage"?summary.count/summary.requests*100:summary.count;
 if(value<rule.threshold)return {rule:{...rule,above:false,status:"Below threshold" as const,lastRecovery:rule.above&&rule.recovery?at:rule.lastRecovery},
  event:rule.above&&rule.recovery?"Sample recovery" as const:null};
 if(rule.above)return {rule:{...rule,status:"Above threshold" as const},event:null};
 if(rule.lastTriggered!==null&&at-rule.lastTriggered<rule.cooldown*60000)return {rule:{...rule,status:"Cooldown" as const},event:null};
 return {rule:{...rule,above:true,status:"Above threshold" as const,lastTriggered:at},event:"Sample trigger" as const};
}
export const errorAlerts={
 list(scope:Scope,allowed:boolean){assert(allowed);return structuredClone(get(scope));},
 save(scope:Scope,allowed:boolean,input:AlertDraft,id?:string){
  assert(allowed);const draft=normalizeAlert(input),d=get(scope),old=d.rules.find(r=>r.id===id);
  if(id&&!old)throw Error("This alert no longer exists.");
  if(d.rules.some(r=>r.id!==id&&(r.name.toLowerCase()===draft.name.toLowerCase()||shape(r)===shape(draft))))throw Error("A matching rule or name already exists.");
  if(!old&&d.rules.length>=30)throw Error("This sample workspace allows up to 30 error alerts.");
  const rule:ErrorAlert={...draft,id:old?.id??crypto.randomUUID(),env:scope.env,above:old&&shape(old)===shape(draft)?old.above:false,
   status:old?.status??"Not evaluated",lastTriggered:old?.lastTriggered??null,lastRecovery:old?.lastRecovery??null};
  d.rules=old?d.rules.map(r=>r.id===id?rule:r):[...d.rules,rule];audit(d,rule.id,old?"Edited":"Created");return structuredClone(d);
 },
 change(scope:Scope,allowed:boolean,id:string,action:"Enabled"|"Disabled"|"Deleted"){
  assert(allowed);const d=get(scope),previous=d.rules.find(r=>r.id===id);if(!previous)throw Error("This alert no longer exists.");
  if(action==="Deleted")d.rules=d.rules.filter(r=>r.id!==id);else previous.enabled=action==="Enabled";
  audit(d,id,action);return structuredClone(d);
 },
 async evaluate(scope:Scope,allowed:boolean,offset:number,signal?:AbortSignal){
  assert(allowed);const d=get(scope),at=logClock(scope)-offset, enabled=d.rules.filter(r=>r.enabled);
  const outcomes=await Promise.all(enabled.map(r=>evaluateErrors(scope,r,r.minutes,at,signal)));
  if(signal?.aborted)throw new DOMException("Cancelled","AbortError");
  for(const [i,r] of enabled.entries()){
   const latest=d.rules.find(x=>x.id===r.id);if(!latest?.enabled||shape(latest)!==shape(r))continue;
   const res=evaluateRule(latest,outcomes[i],at);d.rules=d.rules.map(x=>x.id===r.id?res.rule:x);if(res.event)audit(d,r.id,res.event,at);
  }
  return structuredClone(d);
 },
};
