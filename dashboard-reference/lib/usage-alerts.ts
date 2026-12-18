import { D,H,SNAPSHOT,usageSource,bytes,q0,type Usage } from "./usage";
import type { Scope } from "./request-logs";

export const alertResources={"requests":"API requests",webhooks:"Webhook deliveries",bytes:"Data transfer",violations:"Rate limit violations",errors:"Error rate"} as const;
export const windows={period:"Current usage period",day:"Last 24 hours",hour:"Last hour"} as const;
export type Resource=keyof typeof alertResources;
export type Window=keyof typeof windows;
export type AlertInput={name:string;resource:Resource;thresholdType:"percentage"|"absolute";threshold:number;window:Window;channel:"email"|"in-app";email:string;enabled:boolean};
export type Alert=AlertInput&{id:string;env:Scope["env"];lastTriggered:number|null;above:boolean};
export type AlertAudit={id:string;action:"created"|"updated"|"enabled"|"disabled"|"deleted"|"sample threshold crossed";at:number;ruleId:string};
type State={rules:Alert[];audit:AlertAudit[]};
const state=new Map<string,State>();
const scoped=(s:Scope)=>JSON.stringify([s.workspace,s.project,s.env]);
export const initialAlert:AlertInput={name:"",resource:"requests",thresholdType:"percentage",threshold:75,window:"period",channel:"email",email:"",enabled:true};
function audit(data:State,action:AlertAudit["action"],ruleId:string){
 data.audit=[{id:crypto.randomUUID(),action,at:Date.now(),ruleId},...data.audit].slice(0,80);
}
function find(scope:Scope){
 const key=scoped(scope), prior=state.get(key);if(prior)return prior;
 const seed=(id:string,name:string,threshold:number,extra:Partial<AlertInput>={}):Alert=>({
  ...initialAlert,id,name,threshold,email:"developer@example.invalid",...extra,env:scope.env,lastTriggered:null,above:false,
 });
 const data:State={rules:[
  seed("rule-warning","API usage warning",75),seed("rule-critical","API usage critical",90),seed("rule-cap","API quota reached",100),
  seed("rule-rate","Rate limit violations",50,{resource:"violations",thresholdType:"absolute",window:"hour",enabled:false}),
 ],audit:[]};
 if(state.size>=12)state.delete(state.keys().next().value!);state.set(key,data);return data;
}
export function thresholdLabel(rule:AlertInput){
 if(rule.thresholdType==="percentage")return rule.threshold+"%";
 return rule.resource==="bytes"?bytes(rule.threshold*1e6):rule.threshold.toLocaleString("en-KE");
}
export function validateRule(scope:Scope,input:AlertInput):AlertInput{
 const result={...input,name:input.name.trim(),email:input.channel==="email"?input.email.trim().toLowerCase():""};
 if(!result.name||result.name.length>80)throw Error("Enter an alert name between 1 and 80 characters.");
 if(!Object.hasOwn(alertResources,input.resource)||!Object.hasOwn(windows,input.window))throw Error("Choose a supported alert resource and window.");
 if(!["email","in-app"].includes(input.channel)||!["percentage","absolute"].includes(input.thresholdType))throw Error("Choose a supported threshold and channel.");
 if(!Number.isFinite(input.threshold)||input.threshold<=0||(input.thresholdType==="percentage"&&input.threshold>100))throw Error("Enter a positive threshold. Percentages cannot exceed 100.");
 if(input.resource!=="bytes"&&input.thresholdType==="absolute"&&!Number.isInteger(input.threshold))throw Error("Enter a whole-number count.");
 if(input.resource==="errors"&&input.thresholdType!=="percentage"||input.resource==="violations"&&input.thresholdType!=="absolute")throw Error("Select the threshold type supported by this resource.");
 if(input.thresholdType==="percentage"&&input.resource!=="errors"&&input.window!=="period")throw Error("Quota percentages use the current usage period.");
 if(scope.env==="live"&&input.resource==="bytes"&&input.thresholdType==="percentage")throw Error("Sample Live transfer is unlimited. Use a payload size threshold instead.");
 if(input.channel==="email"&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)||result.email.length>254))throw Error("Enter a valid email recipient.");
 return result;
}
const comparable=(a:AlertInput,b:AlertInput)=>a.resource===b.resource&&a.thresholdType===b.thresholdType&&a.threshold===b.threshold&&a.window===b.window&&a.channel===b.channel&&a.email===b.email;
function measure(resource:Resource,d:Usage,hour:boolean){
 if(resource==="requests")return d.total.requests;
 if(resource==="webhooks")return d.total.attempts;
 if(resource==="bytes")return d.total.bytes/1e6;
 if(resource==="violations")return hour?d.rate.at(-1)?.limited??0:d.total.limited;
 return d.total.requests?100*d.total.fail/d.total.requests:0;
}
export const alertsSource={
 read(scope:Scope,manage:boolean){if(!manage)throw Error("Alert management is unavailable for your role.");return structuredClone(find(scope));},
 save(scope:Scope,manage:boolean,input:AlertInput,id?:string){
  if(!manage)throw Error("Alert management is unavailable for your role.");
  const values=validateRule(scope,input),data=find(scope),prior=data.rules.find(r=>r.id===id);
  if(id&&!prior)throw Error("This alert no longer exists.");
  if(data.rules.some(r=>r.id!==id&&(comparable(r,values)||r.name.toLowerCase()===values.name.toLowerCase())))throw Error("An alert with this name or threshold is already configured.");
  if(!id&&data.rules.length>=30)throw Error("The preview supports up to 30 rules per scope.");
  const same=prior&&comparable(prior,values);
  const rule:Alert={...values,id:id??crypto.randomUUID(),env:scope.env,lastTriggered:prior?.lastTriggered??null,above:same?prior.above:false};
  data.rules=prior?data.rules.map(r=>r.id===prior.id?rule:r):[...data.rules,rule];audit(data,prior?"updated":"created",rule.id);return structuredClone(data);
 },
 change(scope:Scope,manage:boolean,id:string,op:"enabled"|"disabled"|"deleted"){
  if(!manage)throw Error("Alert management is unavailable for your role.");
  const data=find(scope),rule=data.rules.find(r=>r.id===id);
  if(!rule)throw Error("This alert no longer exists.");
  if(op==="deleted")data.rules=data.rules.filter(r=>r.id!==id);
  else if(rule.enabled===(op==="enabled"))return structuredClone(data);
  else rule.enabled=op==="enabled";
  audit(data,op,id);return structuredClone(data);
 },
 async evaluate(scope:Scope,manage:boolean,signal?:AbortSignal){
  if(!manage)throw Error("Alert management is unavailable for your role.");
  const [monthly,daily]=await Promise.all([
   usageSource.data({scope,interval:"hour",filters:{...q0,date:"current"}},signal),
   usageSource.data({scope,interval:"hour",filters:{...q0,date:"24h"}},signal),
  ]);
  const data=find(scope);
  for(const rule of data.rules){
   if(!rule.enabled)continue;
   const dailyValues=daily.rate.at(-1), report=rule.window==="period"?monthly:daily;
   let value=measure(rule.resource,report,rule.window==="hour");
   if(rule.window==="hour"&&dailyValues&&rule.resource!=="violations"){
    value=rule.resource==="requests"?dailyValues.requests:rule.resource==="webhooks"?dailyValues.attempts:rule.resource==="bytes"?dailyValues.bytes/1e6:
     dailyValues.requests?dailyValues.fail*100/dailyValues.requests:0;
   }
   if(rule.thresholdType==="percentage"&&rule.resource!=="errors"){
    const max=monthly.limits.find(r=>r.id===rule.resource)?.limit;
    if(!max)continue;
    value=value*100/(rule.resource==="bytes"?max/1e6:max);
   }
   const reached=value>=rule.threshold;
   if(reached&&!rule.above){rule.lastTriggered=SNAPSHOT-(rule.window==="hour"?H:rule.window==="day"?D:0);audit(data,"sample threshold crossed",rule.id);}
   rule.above=reached;
  }
  return structuredClone(data);
 },
};
