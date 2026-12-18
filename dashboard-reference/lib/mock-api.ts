import { demoEventIds } from "./webhook-catalog";
import { type Context, type Environment } from "./navigation";
export type RequestRow = { id:string; method:"GET"|"POST"; endpoint:string; status:number; latency:number; time:string };
export type Dashboard = { setup: number; requests:number; success:number; p95:number; errors:number; openErrors:number; samples:RequestRow[]; series:{hour:string;requests:number}[]; health:{name:string;state:"Operational"|"Degraded"}[] };
export type KeyType = "Secret"|"Publishable";
export const KEY_SCOPES = ["items:write", "items:read", "events:read"] as const;
export type Key = { id:string; name:string; date:string; used:string; scope:string; type:KeyType; masked:string };
export type HookConfig = { name:string; url:string; description:string; types:string[]; timeout:number; maxAttempts:number };
export type Hook = HookConfig & {id:string; status:"Active"|"Suspended"; created:string; fingerprint:string};
export type HookDelivery = {id:string; endpointId:string; endpointName:string; event:string; status:"Delivered"|"Failed"; code:number; latency:number; attempt:number; created:string; replayOf?:string};
export const hookDefaults = {timeout:10,maxAttempts:3};
export const CHANGELOG = [{title:"New SDK version released",time:"2 days ago",body:"Sample release notes: refresh the example SDK to see the new code snippets."},{title:"Webhook retries now configurable",time:"1 week ago",body:"Sample release notes: retry controls are available in the prototype’s Webhooks view."}];
const rows:RequestRow[] = [
  {id:"req_001",method:"POST",endpoint:"/v1/items",status:201,latency:142,time:"just now"},
  {id:"req_002",method:"GET",endpoint:"/v1/items/it_123",status:200,latency:88,time:"1 min ago"},
  {id:"req_003",method:"POST",endpoint:"/v1/items",status:401,latency:45,time:"4 min ago"},
  {id:"req_004",method:"GET",endpoint:"/v1/events",status:200,latency:120,time:"9 min ago"}
];
const store = { test:{keys:[
  {id:"key_01",name:"Default secret key",masked:"sk_test_…4f2a",type:"Secret",date:"Dec 2, 2026",used:"2 min ago",scope:"items:write"},
  {id:"key_02",name:"Default publishable key",masked:"pk_test_…91bc",type:"Publishable",date:"Dec 2, 2026",used:"1 hr ago",scope:"items:read"},
  {id:"key_03",name:"CI pipeline",masked:"sk_test_…c07d",type:"Secret",date:"Today",used:"Never",scope:"events:read"},
  {id:"key_04",name:"Staging app",masked:"pk_test_…3e55",type:"Publishable",date:"Dec 14, 2026",used:"3 days ago",scope:"items:read"}
] as Key[],hooks:[
  {id:"hook_demo",name:"Sample workspace endpoint",url:"https://example.invalid/webhooks/events",description:"Sample record lifecycle events.",types:["item.created","item.updated"],status:"Active",created:"2026-12-02T09:00:00Z",fingerprint:"whsec_demo_…4b9f",...hookDefaults},
  {id:"hook_paused",name:"Paused sample endpoint",url:"https://example.invalid/webhooks/paused",description:"A disabled sample endpoint.",types:["delivery.failed"],status:"Suspended",created:"2026-12-14T09:00:00Z",fingerprint:"whsec_demo_…713b",...hookDefaults},
] as Hook[],deliveries:[
  {id:"del_demo_failure",endpointId:"hook_demo",endpointName:"Sample workspace endpoint",event:"item.updated",status:"Failed",code:503,latency:240,attempt:1,created:"2026-12-18T11:04:00Z"},
  {id:"del_demo_success",endpointId:"hook_demo",endpointName:"Sample workspace endpoint",event:"item.created",status:"Delivered",code:204,latency:87,attempt:1,created:"2026-12-18T10:04:00Z"},
] as HookDelivery[],rows:[...rows],setup:3},
  live:{keys:[] as Key[],hooks:[] as Hook[],deliveries:[] as HookDelivery[],rows:[] as RequestRow[],setup:0} };
type Data=typeof store.test;
const projectStores=new Map<string,Data>();
function projectData(env:Environment,project="prj_default"):Data{
 if(project==="prj_default")return store[env];
 const id=JSON.stringify([project,env]);let data=projectStores.get(id);
 if(!data){data={keys:[],hooks:[],deliveries:[],rows:[],setup:0};projectStores.set(id,data);}
 return data;
}
const clone = <T,>(value:T):T => structuredClone(value);
const wait = () => new Promise<void>(resolve=>setTimeout(resolve,120));
const opaque = () => globalThis.crypto.randomUUID();
const authorize = (env:Environment) => { if (env !== "test") throw Error("This prototype does not change Live resources."); };
function checkKeyFields(name:string,scope:string,type:KeyType) {
  if (!name.trim() || name.trim().length>80) throw Error("Enter a name between 1 and 80 characters.");
  if ((type!=="Secret" && type!=="Publishable") || !KEY_SCOPES.some(value=>value===scope) ||
    (type==="Publishable" && scope!=="items:read")) throw Error("Select a scope available for this key type.");
}
function findHook(env:Environment,id:string,project:string) {
  const hook=projectData(env,project).hooks.find(item=>item.id===id);
  if(!hook)throw Error("This sample endpoint no longer exists.");
  return hook;
}
function checkHook(env:Environment,config:HookConfig,project:string,id?:string):HookConfig {
  const input=config.url.trim();
  const url=URL.canParse(input) ? new URL(input) : null;
  if(!url||url.protocol!=="https:"||url.username||url.password||input.includes("#")||input.length>2048)
    throw Error("Enter a valid HTTPS destination without credentials or a fragment.");
  const name=config.name.trim(), description=config.description.trim();
  if(!name||name.length>120||description.length>500)throw Error("Enter a name up to 120 characters and a description up to 500.");
  if(!config.types.length||config.types.some(type=>!demoEventIds.includes(type)))throw Error("Select at least one simulation event.");
  if(!Number.isInteger(config.timeout)||config.timeout<1||config.timeout>30||!Number.isInteger(config.maxAttempts)||config.maxAttempts<1||config.maxAttempts>10)
    throw Error("Use a timeout of 1–30 seconds and 1–10 attempts.");
  if(projectData(env,project).hooks.some(hook=>hook.id!==id&&hook.url===url.href))throw Error("An endpoint already uses this URL.");
  return {name,description,url:url.href,types:[...new Set(config.types)],timeout:config.timeout,maxAttempts:config.maxAttempts};
}
function recordDelivery(env:Environment,hook:Hook,event:string,fail:boolean,project:string,previous?:HookDelivery) {
  // Intentionally local: no HTTP client, headers, real payload or signing secret.
  const root=previous?.replayOf??previous?.id;
  if(root&&projectData(env,project).deliveries.some(row=>row.replayOf===root))throw Error("A simulated replay was already recorded.");
  const row:HookDelivery={id:`del_demo_${opaque().slice(0,8)}`,endpointId:hook.id,endpointName:hook.name,event,
    status:fail?"Failed":"Delivered",code:fail?503:204,latency:fail?240:87,attempt:previous?previous.attempt+1:1,
    created:new Date().toISOString(),...(root?{replayOf:root}:{})};
  projectData(env,project).deliveries.unshift(row);
  return clone(row);
}
export const mockApi = {
  async context(env:Environment): Promise<Context> { await wait(); return {workspace:"Acme Inc",workspaceId:"ws_preview_acme",actorId:"mem_owner",projectId:"prj_default",project:"Default project",name:"Developer",role:"Owner",permissions:["read","manage","billing"],status:"active",environment:env}; },
  async dashboard(env:Environment,project="prj_default"):Promise<Dashboard> { await wait(); const data=projectData(env,project); const populated=env==="test"&&project==="prj_default"; return clone({setup:data.setup,requests:populated?12480:0,success:populated?99.4:0,p95:populated?184:0,errors:populated?74:0,openErrors:populated?6:0,samples:data.rows,
    series:(populated?[310,445,385,650,575,780,680,921,825,1020,940,1080]:[]).map((requests,index)=>({hour:`${String(index*2).padStart(2,"0")}:00`,requests})),
    health:[{name:"REST API",state:"Operational"},{name:"Webhooks",state:"Operational"},{name:"Dashboard",state:populated?"Degraded":"Operational"}]}); },
  async keys(env:Environment,project="prj_default") { await wait(); return clone(projectData(env,project).keys); },
  async issue(env:Environment,name:string,scope:string,type:KeyType,project="prj_default") {
    authorize(env); await wait(); checkKeyFields(name,scope,type);
    const prefix=type==="Secret"?"sk_test_":"pk_test_";
    const sample=opaque();
    projectData(env,project).keys.unshift({id:opaque(),name:name.trim(),scope,type,masked:prefix+"…"+sample.slice(-4),date:"Today",used:"Never"});
    return "demo_"+prefix+sample;
  },
  async editKey(env:Environment,id:string,name:string,scope:string,project="prj_default") {
    authorize(env); await wait();
    const key=projectData(env,project).keys.find(row=>row.id===id);
    if(!key) throw Error("This sample key no longer exists.");
    checkKeyFields(name,scope,key.type); key.name=name.trim(); key.scope=scope;
  },
  async deleteKey(env:Environment,id:string,project="prj_default") {
    authorize(env); await wait();
    const index=projectData(env,project).keys.findIndex(row=>row.id===id);
    if(index<0) throw Error("This sample key no longer exists.");
    projectData(env,project).keys.splice(index,1);
  },
  async hooks(env:Environment,project="prj_default") { await wait(); return clone(projectData(env,project).hooks); },
  async hookDeliveries(env:Environment,project="prj_default") { await wait(); return clone(projectData(env,project).deliveries); },
  async addHook(env:Environment, config:HookConfig,project="prj_default") {
    authorize(env); await wait();
    const fields=checkHook(env,config,project);
    const value=`whsec_demo_${opaque()}`;
    projectData(env,project).hooks.unshift({...fields,id:opaque(),status:"Active",created:new Date().toISOString(),fingerprint:"whsec_demo_…"+value.slice(-4)});
    if(projectData(env,project).setup>=3)projectData(env,project).setup=4;
    return value;
  },
  async editHook(env:Environment,id:string,config:HookConfig,project="prj_default") {
    authorize(env); await wait();
    const hook=findHook(env,id,project);
    Object.assign(hook,checkHook(env,config,project,id));
  },
  async rotateHookSecret(env:Environment,id:string,project="prj_default") {
    authorize(env); await wait();
    const hook=findHook(env,id,project);
    const value=`whsec_demo_${opaque()}`;
    hook.fingerprint="whsec_demo_…"+value.slice(-4);
    return value;
  },
  async setHookEnabled(env:Environment,id:string,enabled:boolean,project="prj_default") {
    authorize(env); await wait();
    findHook(env,id,project).status=enabled?"Active":"Suspended";
  },
  async deleteHook(env:Environment,id:string,project="prj_default") {
    authorize(env); await wait();findHook(env,id,project);
    const index=projectData(env,project).hooks.findIndex(h=>h.id===id);
    projectData(env,project).hooks.splice(index,1);
    if(!projectData(env,project).hooks.some(h=>!["hook_demo","hook_paused"].includes(h.id)))projectData(env,project).setup=3;
  },
  async testHook(env:Environment,id:string,event:string,fail:boolean,project="prj_default") {
    authorize(env); await wait();
    const hook=findHook(env,id,project);
    if(hook.status!=="Active"||!hook.types.includes(event))throw Error("Enable the endpoint and select an event subscribed to by this endpoint.");
    return recordDelivery(env,hook,event,fail,project);
  },
  async replayHook(env:Environment,id:string,project="prj_default") {
    authorize(env); await wait();
    const previous=projectData(env,project).deliveries.find(row=>row.id===id&&row.status==="Failed");
    if(!previous)throw Error("Only failed sample deliveries can be replayed.");
    const hook=findHook(env,previous.endpointId,project);
    if(hook.status!=="Active"||!hook.types.includes(previous.event))throw Error("Enable this sample endpoint and event before replaying.");
    return recordDelivery(env,hook,previous.event,false,project,previous);
  },
  async run(env:Environment, method:RequestRow["method"], endpoint:string, raw:string,project="prj_default") { authorize(env); await wait();
    if(!["/v1/items","/v1/items/it_123","/v1/events"].includes(endpoint))throw Error("Select a sample endpoint.");
    if(method==="POST")JSON.parse(raw); const result:RequestRow={id:opaque(),method,endpoint,status:method==="POST"?201:200,latency:114,time:"just now"};
    projectData(env,project).rows.unshift(result);projectData(env,project).setup=Math.max(projectData(env,project).hooks.some(h=>!["hook_demo","hook_paused"].includes(h.id))?4:3,projectData(env,project).setup);return { ...result, response:{id:"it_demo",mode:"test",sample:true} }; },
};
