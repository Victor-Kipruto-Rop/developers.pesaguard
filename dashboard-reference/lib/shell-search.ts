import { NAV,lockReason,type Context } from "./navigation";
import { resources,type Resource } from "./resources";
import { readLogRecords,ANCHOR,logClock } from "./request-logs";
import { eventSource,defaults,readEventChanges } from "./events-monitor";
import { describe } from "./error-monitor";
import { mockApi } from "./mock-api";
import { defaultProject,type Project } from "./settings-preview";

export type Result={id:string;group:string;label:string;detail?:string;destination:{type:"page";href:string}|{type:"external";resource:Resource}|{type:"project";id:string}};
const page=(id:string,group:string,label:string,href:string,detail?:string):Result=>({id,group,label,detail,destination:{type:"page",href}});
export const sectionNames={profile:"Profile",preferences:"Preferences",security:"Security",notifications:"Notifications",sessions:"Sessions",general:"General",projects:"Projects",api:"API configuration",environments:"Environment settings",privacy:"Data & privacy",audit:"Audit activity",danger:"Danger zone"} as const;
const settings=Object.entries(sectionNames).map(([id,label])=>page("setting-"+id,"Settings",label,"/settings/?section="+id,"Workspace and account settings"));
const actionDefs=[
 ["api-keys","Create API key","/api-keys/?action=create","test"],["webhooks","Create webhook endpoint","/webhooks/?action=create","test"],
 ["playground","Open API playground","/playground/","both"],["team","Invite team member","/team/?action=invite","test"],
 ["usage","View API usage","/usage/","both"],["billing","Manage subscription","/billing/?tab=plans","both"]
] as const;
export const safeTerm=(term:string)=>term.trim().slice(0,90);
const words=(input:string)=>input.toLowerCase().split(/\s+/).filter(Boolean);
export const matches=(q:string,...parts:(string|undefined)[])=>words(q).every(w=>parts.join(" ").toLowerCase().includes(w));
const sensitive=/\b(?:bearer\s|sk_(?:test|live)_|pk_(?:test|live)_|whsec_|eyJ[a-z0-9_-]+\.)|(?:password|secret|token|api[-_ ]?key)\s*[:=]\s*\S+|https?:\/\/[^/\s]+@/i;
const safeLabel=(v:string)=>sensitive.test(v)?"Redacted name":v;
export function shellIndex(context:Context,projects:Project[]){
 const allowed=(id:string)=>NAV.some(e=>e.id===id&&!lockReason(e,context));
 const entries=NAV.filter(e=>!lockReason(e,context)).map(e=>e.resource?{id:e.id,group:"Documentation",label:e.label,detail:e.href,destination:{type:"external",resource:e.resource}} as Result:page(e.id,"Pages",e.label,e.href,e.section));
 const supportedActions=actionDefs.filter(([id,,,env])=>allowed(id)&&(env==="both"||env===context.environment)&&
  (id!=="team"||["Owner","Admin"].includes(context.role)));
 const actions=supportedActions.map(([id,label,href])=>page("action-"+id,"Suggested actions",label,href));
 if(allowed("docs"))actions.push({id:"action-docs",group:"Suggested actions",label:"Open documentation",destination:{type:"external",resource:"documentation"}});
 const docs:Result[]=allowed("docs")?([
  ["quickstart","Integration guides"],["authentication","Authentication guide"],["rateLimits","API rate limits"],["support","Developer support"],["troubleshooting","Troubleshooting"]
 ] as const).map(([resource,label])=>({id:"docs-"+resource,group:"Documentation",label,detail:resources[resource],destination:{type:"external",resource}})):[];
 const local=allowed("settings")?settings:[];
 const listed:Result[]=context.status==="active"&&context.permissions.includes("read")?projects.filter(p=>p.status==="Active").map(p=>({
  id:"project-"+p.id,group:"Projects",label:safeLabel(p.name),detail:p.id===context.projectId?"Current project":"Test preview project",destination:{type:"project",id:p.id}
 })):[];
 return {entries:[...entries,...local,...docs,...listed],actions,allowed};
}
export async function shellRecords(context:Context,term:string,signal:AbortSignal):Promise<Result[]>{
 if(!term||term.length<2||context.status!=="active"||sensitive.test(term))return [];
 const visible=(id:string)=>NAV.some(e=>e.id===id&&!lockReason(e,context));
 const env=context.environment,project=context.projectId,scope={env,project,workspace:context.workspaceId};
 const read=project===defaultProject&&visible("logs");
 const [keys,hooks,logs,events]=await Promise.all([
  visible("api-keys")?mockApi.keys(env,project):[],
  visible("webhooks")?mockApi.hooks(env,project):[],
  read?readLogRecords(scope,ANCHOR-7*86400000,logClock(scope),signal):[],
  project===defaultProject&&visible("events")?eventSource.list({scope,filters:{...defaults,q:term},field:"at",asc:false,page:1,size:5,clock:logClock(scope),extra:[],changes:readEventChanges(scope),includeOperational:false},3600000,signal):null
 ]);
 if(signal.aborted)throw new DOMException("Search canceled","AbortError");
 const keyRows=keys.filter(x=>matches(term,safeLabel(x.name),x.type)).slice(0,5).map(x=>page("key-"+x.id,"API keys",safeLabel(x.name),"/api-keys/?focus="+encodeURIComponent(x.id),x.type+" · Sample key"));
 const hookRows=hooks.filter(x=>matches(term,safeLabel(x.name),x.status)).slice(0,5).map(x=>page("hook-"+x.id,"Webhook endpoints",safeLabel(x.name),"/webhooks/?focus="+encodeURIComponent(x.id),x.status+" · Sample endpoint"));
 const logRows=read?logs.filter(x=>matches(term,x.method,x.endpoint,x.id,String(x.status))).slice(0,6)
  .map(x=>page("log-"+x.id,"Request logs",x.method+" "+x.endpoint,"/logs/?q="+encodeURIComponent(x.id),"HTTP "+x.status+" · "+x.id)):[];
 const errorRows:Result[]=[];const seen=new Set<string>();
 if(read&&visible("errors"))for(const x of logs){
  if(x.status<400)continue;const d=describe(x);
  if(seen.has(d.issueId)||!matches(term,d.code,d.message,d.route,d.issueId))continue;
  seen.add(d.issueId);errorRows.push(page("err-"+d.issueId,"Errors",d.message,"/errors/?q="+encodeURIComponent(d.issueId),d.code+" · "+d.route));
  if(errorRows.length>=5)break;
 }
 const eventRows=(events?.rows??[]).map(r=>page("event-"+r.id,"Events",r.type,"/events/?q="+encodeURIComponent(r.id),r.id));
 return [...keyRows,...hookRows,...logRows,...eventRows,...errorRows];
}
