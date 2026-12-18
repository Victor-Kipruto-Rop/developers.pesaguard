import { type Context, type Environment } from "./navigation";
export type RequestRow = { id:string; method:"GET"|"POST"; endpoint:string; status:number; latency:number; time:string };
export type Dashboard = { setup: number; requests:number; success:number; p95:number; errors:number; openErrors:number; samples:RequestRow[]; series:{hour:string;requests:number}[]; health:{name:string;state:"Operational"|"Degraded"}[] };
export type KeyType = "Secret"|"Publishable";
export const KEY_SCOPES = ["items:write", "items:read", "events:read"] as const;
export type Key = { id:string; name:string; date:string; used:string; scope:string; type:KeyType; masked:string };
export type Hook = { id:string; url:string; types:string[]; status:"Active"|"Suspended"; attempts:number; created:string };
export type Member = { id:string; name:string; email:string; role:"Owner"|"Developer"|"Support"; status:"Active"|"Pending" };
export const EVENT_TYPES = ["item.created","item.updated","item.deleted","delivery.failed"];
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
] as Key[],hooks:[{id:"hook_demo",url:"https://example.invalid/webhooks/events",types:["item.created","item.updated"],status:"Active",attempts:0,created:"28d ago"}] as Hook[],rows:[...rows],setup:2},
  live:{keys:[] as Key[],hooks:[] as Hook[],rows:[] as RequestRow[],setup:0} };
let members:Member[] = [{id:"owner",name:"Developer",email:"developer@example.invalid",role:"Owner",status:"Active"}];
let workspace = "Acme Inc";
const clone = <T,>(value:T):T => structuredClone(value);
const wait = () => new Promise<void>(resolve=>setTimeout(resolve,120));
const opaque = () => globalThis.crypto.randomUUID();
const authorize = (env:Environment) => { if (env !== "test") throw Error("This prototype does not change Live resources."); };
function checkKeyFields(name:string,scope:string,type:KeyType) {
  if (!name.trim() || name.trim().length>80) throw Error("Enter a name between 1 and 80 characters.");
  if ((type!=="Secret" && type!=="Publishable") || !KEY_SCOPES.some(value=>value===scope) ||
    (type==="Publishable" && scope!=="items:read")) throw Error("Select a scope available for this key type.");
}
export const mockApi = {
  async context(env:Environment): Promise<Context> { await wait(); return {workspace,project:"Default project",name:"Developer",role:"Owner",permissions:["read","manage","billing"],status:"active",environment:env}; },
  async dashboard(env:Environment):Promise<Dashboard> { await wait(); const data=store[env]; return clone({setup:data.setup,requests:env==="test"?12480:0,success:env==="test"?99.4:0,p95:env==="test"?184:0,errors:env==="test"?74:0,openErrors:env==="test"?6:0,samples:data.rows,
    series:(env==="test"?[310,445,385,650,575,780,680,921,825,1020,940,1080]:[]).map((requests,index)=>({hour:`${String(index*2).padStart(2,"0")}:00`,requests})),
    health:[{name:"REST API",state:"Operational"},{name:"Webhooks",state:"Operational"},{name:"Dashboard",state:env==="test"?"Degraded":"Operational"}]}); },
  async keys(env:Environment) { await wait(); return clone(store[env].keys); },
  async issue(env:Environment,name:string,scope:string,type:KeyType) {
    authorize(env); await wait(); checkKeyFields(name,scope,type);
    const prefix=type==="Secret"?"sk_test_":"pk_test_";
    const sample=opaque();
    store[env].keys.unshift({id:opaque(),name:name.trim(),scope,type,masked:prefix+"…"+sample.slice(-4),date:"Today",used:"Never"});
    return "demo_"+prefix+sample;
  },
  async editKey(env:Environment,id:string,name:string,scope:string) {
    authorize(env); await wait();
    const key=store[env].keys.find(row=>row.id===id);
    if(!key) throw Error("This sample key no longer exists.");
    checkKeyFields(name,scope,key.type); key.name=name.trim(); key.scope=scope;
  },
  async deleteKey(env:Environment,id:string) {
    authorize(env); await wait();
    const index=store[env].keys.findIndex(row=>row.id===id);
    if(index<0) throw Error("This sample key no longer exists.");
    store[env].keys.splice(index,1);
  },
  async hooks(env:Environment) { await wait(); return clone(store[env].hooks); },
  async addHook(env:Environment,url:string,types:string[]) {
    authorize(env); await wait();
    const host=URL.canParse(url) ? new URL(url) : null;
    if(!host || host.protocol!=="https:" || host.username || host.password || host.hash || !types.length || types.some(t=>!EVENT_TYPES.includes(t)))
      throw Error("Enter a valid HTTPS endpoint without credentials or a fragment, and select at least one event.");
    if(store[env].hooks.some(h=>h.url===host.href))throw Error("This endpoint already exists. Enter a different URL.");
    store[env].hooks.unshift({id:opaque(),url:host.href,types:[...new Set(types)],status:"Active",attempts:0,created:"Today"});
    if(store[env].setup>=3)store[env].setup=4;
    return `whsec_demo_${opaque()}`;
  },
  async setHookEnabled(env:Environment,id:string,enabled:boolean) {
    authorize(env); await wait();
    const hook=store[env].hooks.find(h=>h.id===id);
    if(!hook)throw Error("This sample webhook no longer exists.");
    hook.status=enabled?"Active":"Suspended";
  },
  async deleteHook(env:Environment,id:string) {
    authorize(env); await wait();
    const index=store[env].hooks.findIndex(h=>h.id===id);
    if(index<0)throw Error("This sample webhook no longer exists.");
    store[env].hooks.splice(index,1);
  },
  async retry(env:Environment,id:string) {
    authorize(env); await wait();
    const hook=store[env].hooks.find(h=>h.id===id&&h.status==="Active");
    if(!hook)throw Error("Enable the sample endpoint before retrying.");
    hook.attempts++;
  },
  async run(env:Environment, method:RequestRow["method"], endpoint:string, raw:string) { authorize(env); await wait();
    if(!["/v1/items","/v1/items/it_123","/v1/events"].includes(endpoint))throw Error("Select a sample endpoint.");
    if(method==="POST")JSON.parse(raw); const result:RequestRow={id:opaque(),method,endpoint,status:method==="POST"?201:200,latency:114,time:"just now"};
    store[env].rows.unshift(result);store[env].setup=Math.max(store[env].hooks.some(h=>h.id!=="hook_demo")?4:3,store[env].setup);return { ...result, response:{id:"it_demo",mode:"test",sample:true} }; },
  async team() { await wait(); return clone(members); },
  async invite(env:Environment,email:string,role:"Developer"|"Support") { authorize(env); await wait();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||members.some(m=>m.email.toLowerCase()===email.toLowerCase()))throw Error("Enter a new valid email address.");
    members=[...members,{id:opaque(),name:email.split("@")[0],email,role,status:"Pending"}]; },
  async saveWorkspace(env:Environment,value:string) { authorize(env); await wait(); if(!value.trim())throw Error("Enter a workspace name.");workspace=value.trim(); },
};
