import type {Context} from "./navigation";
import {categories,providerById,type Category} from "./integration-catalog";

export type Scope=Pick<Context,"workspaceId"|"workspace"|"projectId"|"project"|"environment"|"actorId"|"permissions"|"status">;
export type Health="Healthy"|"Degraded"|"Disconnected"|"Authentication expired"|"Configuration required"|"Synchronization paused"|"Unknown";
export type Fixture="Valid demo credentials"|"Invalid demo credentials"|"Provider unavailable";
export type Config={name:string;shortcode:string;type:"PayBill"|"Buy Goods Till";validation:boolean};
export type Connection={id:string;provider:string;scope:Scope;config:Config;demo:boolean;health:Health;revision:number;created:number;updated:number;lastTest:number|null;lastSuccess:number|null;lastFailure:number|null;success:number;failure:number;createdBy:string};
export type Activity={id:string;connectionId:string|null;provider:string;action:string;result:"Success"|"Failed"|"Recorded";at:number;actor:string;detail:string;project:string;environment:Scope["environment"]};
export type Feedback={name:string;website:string;category:Category;useCase:string;capabilities:string;notes:string};
export type TestResult={ok:boolean;message:string;credential:"Valid"|"Rejected"|"Not checked";connectivity:"Reachable"|"Unavailable";configuration:"Valid";permission:"Allowed"|"Not checked"};
export const defaultConfig:Config={name:"Sandbox integration",shortcode:"600001",type:"PayBill",validation:false};
export const scopeKey=(s:Scope)=>JSON.stringify([s.workspaceId,s.projectId,s.environment]);
export const mayManage=(s:Scope)=>s.environment==="test"&&s.status==="active"&&s.permissions.includes("read")&&s.permissions.includes("manage");
const db=new Map<string,{rows:Connection[];activity:Activity[];requests:Map<string,Feedback & {created:number}>}>();
const id=()=>crypto.randomUUID();
const clean=(v:string,max:number,label:string,required=false)=>{
 const x=v.trim();if(x.length>max||required&&!x)throw Error(`${label}: enter ${required?"1 to":"up to"} ${max} characters.`);
 if(/(?:password|secret|token|api.?key|authorization)\s*[:=]|\b(?:sk|whsec)[_-][\w-]{8,}|\beyJ[\w.-]{18,}/i.test(x))throw Error("Do not enter credentials, access tokens or sensitive records.");
 return x;
};
function authority(s:Scope,write=false){if(!s.workspaceId||!s.projectId||s.status!=="active"||!s.permissions.includes("read")||write&&!mayManage(s))throw Error("Your current project or environment does not allow this action.");}
const demoActor="Sample developer";
function store(s:Scope){
 const key=scopeKey(s);
 let d=db.get(key);
 if(!d){
  const now=Date.now(), sample=s.workspaceId==="ws_preview_acme"&&s.projectId==="prj_default";
  function row(provider:string,name:string,demo:boolean,health:Health):Connection{
   return {id:id(),provider,scope:{...s},config:{...defaultConfig,name},demo,health,revision:1,created:now-86400000*5,updated:now-7200000,lastTest:now-7200000,lastSuccess:provider==="mpesa"?now-3600000:null,lastFailure:null,success:provider==="mpesa"?24:0,failure:0,createdBy:demoActor};
  }
  const rows=sample?(s.environment==="live"?[row("mpesa","Production payments",false,"Healthy")]:
   [row("mpesa","Sandbox integration",false,"Healthy"),row("slack","Developer alerts",true,"Unknown"),row("postgresql","Reporting database",true,"Unknown")]):[];
  d={rows,activity:[],requests:new Map()};
  for(const r of rows){event(s,d,r,"Integration connected","Recorded",r.demo?"Illustrative connection only. This provider is not available.":"Sample connection only.",r.created);
   if(!r.demo)event(s,d,r,"Callback received","Success","Fixture callback metadata only; no real transaction was processed.",r.lastSuccess!);}
  db.set(key,d);
 }
 return d;
}
type Db=ReturnType<typeof store>;
function event(s:Scope,d:Db,r:Connection|null,action:string,result:Activity["result"],detail:string,at=Date.now(),provider=""){
 d.activity.unshift({id:id(),connectionId:r?.id??null,provider:r?.provider??provider,action,result,at,actor:demoActor,detail,project:s.project,environment:s.environment});
}
function connection(d:Db,id:string,revision:number){
 const r=d.rows.find(x=>x.id===id);if(!r||r.revision!==revision)throw Error("This connection changed or is outside the current scope.");
 if(r.demo||r.health==="Disconnected")throw Error("This sample record is read-only.");return r;
}
export function validateConfig(config:Config):Config{
 const name=clean(config.name,80,"Connection name",true),shortcode=config.shortcode.trim();
 if(!/^\d{5,10}$/.test(shortcode))throw Error("Use a sample shortcode of 5–10 digits.");
 if(!["PayBill","Buy Goods Till"].includes(config.type))throw Error("Select a supported shortcode type.");
 return {name,shortcode,type:config.type,validation:config.validation===true};
}
export function fixtureTest(s:Scope,config:Config,fixture:Fixture):TestResult{
 authority(s,true);validateConfig(config);
 if(fixture==="Provider unavailable")return {ok:false,message:"Sample provider is unavailable. Select valid demo credentials to retry.",credential:"Not checked",connectivity:"Unavailable",configuration:"Valid",permission:"Not checked"};
 if(fixture==="Invalid demo credentials")return {ok:false,message:"The simulator rejected the demo credentials.",credential:"Rejected",connectivity:"Reachable",configuration:"Valid",permission:"Not checked"};
 if(fixture!=="Valid demo credentials")throw Error("Choose a supported test scenario.");
 return {ok:true,message:"Sample checks passed. No provider was contacted.",credential:"Valid",connectivity:"Reachable",configuration:"Valid",permission:"Allowed"};
}
// Replace this browser-only implementation with the authenticated integrations API.
// No network, secret storage, actual credentials, or production mutations.
export const integrationSource={
 async read(s:Scope){authority(s);const {rows,activity}=store(s);return structuredClone({rows,activity});},
 async testSetup(s:Scope,config:Config,fixture:Fixture){
  const result=fixtureTest(s,config,fixture);
  event(s,store(s),null,"Sample setup test",result.ok?"Success":"Failed",result.message,Date.now(),"mpesa");
  return result;
 },
 async connect(s:Scope,provider:string,config:Config,fixture:Fixture,permissions:boolean){
  if(providerById(provider)?.availability!=="Available"||!permissions)throw Error("A supported provider and explicit permissions approval are required.");
  const check=fixtureTest(s,config,fixture); if(!check.ok)throw Error(check.message);
  const d=store(s),value=validateConfig(config),now=Date.now();
  if(d.rows.some(r=>r.health!=="Disconnected"&&r.config.name.toLowerCase()===value.name.toLowerCase()))throw Error("This project already has a connection with that name.");
  const r:Connection={id:id(),scope:{...s},provider,config:value,demo:false,health:"Healthy",revision:1,created:now,updated:now,lastTest:now,lastSuccess:null,lastFailure:null,success:0,failure:0,createdBy:demoActor};
  d.rows.unshift(r);event(s,d,r,"Integration connected","Success","Sample configuration and permissions confirmed.");return structuredClone(r);
 },
 async manage(s:Scope,input:{id:string;revision:number;action:"edit"|"test"|"rotate"|"pause"|"resume"|"disconnect";config?:Config;fixture?:Fixture;confirmed?:boolean}){
  authority(s,true);const d=store(s),r=connection(d,input.id,input.revision),now=Date.now();let result:TestResult|undefined;
  if(!(input.action==="disconnect"||input.action==="pause"||input.action==="resume"||input.action==="edit"||input.action==="test"||input.action==="rotate"))throw Error("Unsupported action.");
  if((input.action==="disconnect"||input.action==="rotate")&&!input.confirmed)throw Error("Confirmation is required.");
  if(input.action==="edit"){
   if(!input.config)throw Error("Enter a configuration.");
   const config=validateConfig(input.config);
   if(d.rows.some(x=>x.id!==r.id&&x.health!=="Disconnected"&&x.config.name.toLowerCase()===config.name.toLowerCase()))throw Error("This project already has a connection with that name.");
   if(r.health!=="Synchronization paused"&&(r.config.shortcode!==config.shortcode||r.config.type!==config.type||r.config.validation!==config.validation))r.health="Configuration required";
   r.config=config;
  }
  if(input.action==="pause"){if(r.health==="Synchronization paused")throw Error("Already paused.");r.health="Synchronization paused";}
  if(input.action==="resume"){if(r.health!=="Synchronization paused")throw Error("Connection is not paused.");r.health="Configuration required";}
  if(input.action==="disconnect")r.health="Disconnected";
  if(input.action==="rotate"||input.action==="test"){
   result=fixtureTest(s,r.config,input.fixture??"Valid demo credentials");r.lastTest=now;
   if(result.ok){r.success++;r.lastSuccess=now;}else{r.failure++;r.lastFailure=now;}
   if(r.health!=="Synchronization paused")r.health=result.ok?"Healthy":result.credential==="Rejected"?"Authentication expired":"Degraded";
  }
  r.updated=now;r.revision++;
  const title={edit:"Configuration updated",test:"Connection tested",rotate:"Demo credentials replaced",pause:"Integration paused",resume:"Integration resumed",disconnect:"Integration disconnected"}[input.action];
  event(s,d,r,title,result&&!result.ok?"Failed":"Success",result?.message??"Sample operation. No external service or financial records changed.");
  return {record:structuredClone(r),result};
 },
 async request(s:Scope,input:Feedback,provider=""){
  authority(s,true); if(!categories.includes(input.category))throw Error("Select a valid category.");
  const name=clean(input.name,80,"Integration name",true), website=clean(input.website,240,"Website");
  if(website){let u:URL;try{u=new URL(website);}catch{throw Error("Enter a valid HTTPS provider website.");}if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||!u.hostname.includes("."))throw Error("Use a public HTTPS website without credentials or query parameters.");}
  const useCase=clean(input.useCase,500,"Use case",true),capabilities=clean(input.capabilities,500,"Capabilities"),notes=clean(input.notes,500,"Additional information");
  const d=store(s),key=name.toLowerCase();if(d.requests.has(key))throw Error("A sample request for this provider already exists.");
  if(d.requests.size>=100)throw Error("The sample feedback limit has been reached.");
  d.requests.set(key,{name,website,category:input.category,useCase,capabilities,notes,created:Date.now()});event(s,d,null,"Integration interest recorded","Recorded","Sample feedback only. Nothing sent to support or a provider.",Date.now(),provider);
 }
};
