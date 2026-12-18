"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {Activity as Pulse, ArrowRight, ArrowUpRight, Check, CircleAlert, Copy, Info, Plug, Search, X} from "lucide-react";
import Link from "next/link";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {catalog,categories,c2b,providerById,type Provider} from "../lib/integration-catalog";
import {defaultConfig,integrationSource,mayManage,scopeKey,validateConfig,type Activity,type Config,type Connection,type Feedback,type Fixture,type Scope,type TestResult} from "../lib/integration-preview";
import {resourceAnchorProps,resources} from "../lib/resources";
import {NotificationSlot,useNotification} from "./notifications";
import "./integrations.css";

type Tab="discover"|"connected"|"activity";
const isTab=(v:string|null):v is Tab=>v==="connected"||v==="activity"||v==="discover";
const environment=(v:Scope["environment"])=>v==="test"?"Test":"Live";
const providerName=(id:string)=>providerById(id)?.name??"Integration request";
const format=(v:number|null)=>v===null?"Not recorded":new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"}).format(v);
const fixtures:Fixture[]=["Valid demo credentials","Invalid demo credentials","Provider unavailable"];
const explain=(e:unknown)=>e instanceof Error?e.message:"Unable to complete the sample operation.";
const titleCase=(v:string)=>v[0].toUpperCase()+v.slice(1);
function Badge({value}:{value:string}){
 const tone=["Healthy","Available","Connected","Success"].includes(value)?"good":/Fail|error|Degraded|expired|Disconnected/i.test(value)?"bad":/paused|required|soon/i.test(value)?"warn":"";
 return <span className={"ig-status "+tone}>{value}</span>;
}
function Logo({provider}:{provider:Provider}){
 const [unavailable,setUnavailable]=useState(false);
 return provider.logo?<span className="ig-logo">{!unavailable&&<img src={provider.logo} alt="" width="42" height="42" loading={provider.id==="mpesa"?"eager":"lazy"} onError={()=>setUnavailable(true)}/>}</span>:null;
}
function SearchBox({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
 return <label className="ig-search"><Search size={16} aria-hidden="true"/><input type="search" aria-label={label} placeholder={label+"..."} value={value} onChange={e=>onChange(e.target.value)}/></label>;
}
function Select({label,value,options,onChange}:{label:string;value:string;options:readonly string[];onChange:(v:string)=>void}){
 return <label className="ig-filter">{label}<select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o}>{o}</option>)}</select></label>;
}
function Facts({items}:{items:[string,ReactNode][]}){
 return <dl className="ig-facts">{items.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
function Empty({title,children}:{title:string;children?:ReactNode}){
 return <div className="panel ig-empty"><Plug size={24}/><h3>{title}</h3>{children}</div>;
}
function Card({provider,connected,editable,details,action}:{provider:Provider;connected:boolean;editable:boolean;details:()=>void;action:()=>void}){
 const ready=provider.availability==="Available";
 return <article className="panel ig-card">
  <div className="ig-card-top"><Logo provider={provider}/><Badge value={connected?"Connected":provider.availability}/></div>
  <button type="button" onClick={details} className="ig-card-title">{provider.name}</button>
  <span className="muted">{provider.category}</span><p>{provider.summary}</p>
  <div className="ig-card-foot">
   <button className={ready&&editable?"primary":"secondary"} onClick={action}>{ready&&editable?(connected?"Manage":"Configure"):"View details"}<ArrowRight size={14}/></button>
   {ready&&<a href={c2b.docs} aria-label="M-Pesa C2B documentation" className="text-link" {...resourceAnchorProps}><ArrowUpRight size={17}/></a>}
  </div>
 </article>;
}
function Featured({onSetup}:{onSetup:()=>void}){
 return <section className="ig-featured">
  <div className="ig-featured-copy"><div className="ig-feature-label"><Logo provider={catalog[0]}/><span>Featured integration</span></div><h2>M-Pesa Daraja</h2>
  <p>Receive supported M-Pesa payment callbacks and reconcile recorded transactions. The preview demonstrates C2B setup without connecting to Safaricom.</p>
  <div className="ig-actions"><button className="primary" type="button" onClick={onSetup}>Configure integration <ArrowRight size={14}/></button>
   <a className="secondary" href={c2b.docs} {...resourceAnchorProps}>View documentation <ArrowUpRight size={14}/></a></div></div>
  <div className="ig-flow" aria-label="M-Pesa payment events go to PesaGuard for transaction processing and reconciliation. Developers receive authorized webhook deliveries.">
   <div><Logo provider={catalog[0]}/><strong>M-Pesa</strong><small>Payment events</small></div><ArrowRight size={16}/>
   <div><span className="ig-logo"><img src="/developer-mark.png" alt="" width="32" height="32"/></span><strong>PesaGuard</strong><small>Process & reconcile</small></div><ArrowRight size={16}/>
   <div><span className="ig-logo"><Plug size={24}/></span><strong>Your app</strong><small>Webhook delivery</small></div>
  </div>
 </section>;
}
function ConfigFields({value,change,scope}:{value:Config;change:(v:Config)=>void;scope:Scope}){
 return <div className="ig-fields">
  <label>Connection name<input required maxLength={80} value={value.name} onChange={e=>change({...value,name:e.target.value})}/></label>
  <label>Business shortcode <small>(sample digits only)</small><input required inputMode="numeric" pattern="[0-9]{5,10}" maxLength={10} value={value.shortcode} onChange={e=>change({...value,shortcode:e.target.value})}/></label>
  <Select label="Shortcode type" value={value.type} options={["PayBill","Buy Goods Till"]} onChange={v=>change({...value,type:v as Config["type"]})}/>
  <Facts items={[["Workspace / organization",scope.workspace],["Project",scope.project],["Environment",environment(scope.environment)],["Synchronization","Inbound callbacks · Event-driven"]]}/>
  <div className="ig-note">C2B confirmation is required. Validation is permitted only where Safaricom enables external validation.</div>
  <label className="ig-check"><input type="checkbox" checked={value.validation} onChange={e=>change({...value,validation:e.target.checked})}/> Include optional C2B validation</label>
 </div>;
}
function PermissionDetails({scope}:{scope:Scope}){
 return <><ul className="ig-bullets">{c2b.permissions.map(p=><li key={p}>{p}</li>)}</ul><p className="ig-note">Sample scope: {scope.project} · {environment(scope.environment)}. No information will be shared by this preview.</p></>;
}
function TestReport({value}:{value:TestResult}){
 return <div className="ig-test" role="status"><Badge value={value.ok?"Success":"Failed"}/><p>{value.message}</p>
 <Facts items={[["Authentication",value.credential],["Connectivity",value.connectivity],["Configuration",value.configuration],["Permissions",value.permission]]}/></div>;
}
function Setup({scope,done}:{scope:Scope;done:(c:Connection)=>void}){
 const names=["Overview","Authentication","Configuration","Permissions","Test connection","Review"];
 const [step,setStep]=useState(0),[config,setConfig]=useState({...defaultConfig,name:"New M-Pesa connection"}),[fixture,setFixture]=useState<Fixture>(fixtures[0]),[permitted,setPermitted]=useState(false);
 const [result,setResult]=useState<TestResult|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const active=useRef(true),lock=useRef(false),heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 useEffect(()=>{heading.current?.focus();},[step]);
 async function advance(){
  setError("");try {
   if(step===2)validateConfig(config);
   if(step===3&&!permitted)throw Error("Confirm the requested permissions.");
   if(step===4&&!result?.ok)throw Error("Run a successful sample connection test.");
   if(step===5){if(lock.current)return;lock.current=true;setBusy(true);const c=await integrationSource.connect(scope,"mpesa",config,fixture,permitted);if(active.current)done(c);return;}
   setStep(step+1);
  }catch(e){if(active.current)setError(explain(e));}finally{if(active.current){lock.current=false;setBusy(false);}}
 }
 async function test(){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError("");setResult(null);
  try{await new Promise(r=>setTimeout(r,350));if(active.current)setResult(await integrationSource.testSetup(scope,config,fixture));}
  catch(e){if(active.current)setError(explain(e));}finally{if(active.current){setBusy(false);lock.current=false;}}
 }
 return <form className="ig-form" onSubmit={e=>{e.preventDefault();void advance();}}>
  <ol className="ig-steps" aria-label="Setup progress">{names.map((n,i)=><li aria-current={i===step?"step":undefined} className={i<=step?"selected":""} key={n}><span>{i<step?<Check size={12}/>:i+1}</span><small>{n}</small></li>)}</ol>
  <h3 tabIndex={-1} ref={heading}>{names[step]}</h3>
  {step===0&&<><p>{c2b.requirements}</p><ul className="ig-bullets">{c2b.capabilities.map(c=><li key={c}>{c}</li>)}</ul></>}
  {step===1&&<><p>Real C2B setup uses a Daraja Consumer Key and Consumer Secret. Pick a fixture instead of entering credentials.</p>
   <Select label="Demo test scenario" value={fixture} options={fixtures} onChange={v=>{setFixture(v as Fixture);setResult(null);}}/></>}
  {step===2&&<ConfigFields scope={scope} value={config} change={v=>{setConfig(v);setResult(null);}}/>}
  {step===3&&<><PermissionDetails scope={scope}/><label className="ig-check"><input type="checkbox" checked={permitted} onChange={e=>{setPermitted(e.target.checked);setResult(null);}}/> I approve these sample permissions</label></>}
  {step===4&&<><button type="button" className="secondary" disabled={busy} onClick={()=>void test()}>{busy?"Testing sample connection…":"Run sample connection test"}</button>{result&&<TestReport value={result}/>}</>}
  {step===5&&<Facts items={[["Connection",config.name],["Shortcode",config.shortcode+" · "+config.type],["Project",scope.project],["Environment",environment(scope.environment)],["Events",config.validation?"C2B confirmation and validation":"C2B confirmation"],["Test","Sample checks passed"]]}/>}
  {error&&<p className="ig-error" role="alert">{error}</p>}
  <div className="ig-actions"><Dialog.Close className="secondary" type="button" disabled={busy}>Cancel</Dialog.Close>
   {step>0&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setStep(step-1);setError("");}}>Back</button>}
   <button className="primary" type="submit" disabled={busy||step===3&&!permitted||step===4&&!result?.ok}>{step===5?"Connect sample integration":"Continue"}<ArrowRight size={14}/></button></div>
 </form>;
}
type Operation="edit"|"test"|"rotate"|"pause"|"resume"|"disconnect";
function ManageConnection({scope,row,change}:{scope:Scope;row:Connection;change:(message:string,tone:"success"|"error")=>Promise<void>}){
 const [config,setConfig]=useState(row.config),[mode,setMode]=useState<Operation|"">(""),[fixture,setFixture]=useState<Fixture>(fixtures[0]),[result,setResult]=useState<TestResult|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const active=useRef(true),lock=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const editable=mayManage(scope)&&!row.demo&&row.health!=="Disconnected";
 const actions:[Operation,string][]=[["edit","Edit configuration"],["test","Test connection"],["rotate","Replace demo credentials"],[row.health==="Synchronization paused"?"resume":"pause",row.health==="Synchronization paused"?"Resume integration":"Pause integration"],["disconnect","Disconnect"]];
 async function submit(){
  if(!mode||lock.current||!editable)return;lock.current=true;setBusy(true);setError("");setResult(null);
  try{
   if(mode==="rotate"||mode==="test")await new Promise(r=>setTimeout(r,350));
   if(!active.current)return;
   const current=await integrationSource.manage(scope,{id:row.id,revision:row.revision,action:mode,config,fixture,confirmed:true});
   if(active.current){
    setResult(current.result??null);setMode("");
    await change(current.result?.message??"Sample connection updated.",current.result&&!current.result.ok?"error":"success");
   }
  }catch(e){if(active.current)setError(explain(e));}finally{if(active.current){lock.current=false;setBusy(false);}}
 }
 return <div className="ig-form">
  <div className="ig-actions">{editable&&actions.map(([key,title])=><button className={"secondary "+(key==="disconnect"?"ig-danger":"")} key={key} type="button" disabled={busy} onClick={()=>{setMode(key);setResult(null);setError("");setConfig(row.config);}}>{title}</button>)}</div>
  {mode&&editable&&<form className="ig-section ig-form" onSubmit={e=>{e.preventDefault();void submit();}}><h3>{actions.find(([key])=>key===mode)?.[1]}</h3>
   {mode==="edit"&&<ConfigFields value={config} change={setConfig} scope={scope}/>}
   {(mode==="test"||mode==="rotate")&&<Select label="Demo test scenario" value={fixture} options={fixtures} onChange={v=>setFixture(v as Fixture)}/>}
   {mode==="disconnect"&&<p>Disconnecting stops sample delivery to this connection. Activity history remains visible. This does not affect real workflows or delete financial records.</p>}
   {mode==="pause"&&<p>Pause sample delivery while keeping the configuration and history.</p>}
   {mode==="resume"&&<p>Resume the sample connection, then run a test to check its configuration.</p>}
   <div className="ig-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setMode("")}>Cancel</button>
    <button className="primary" disabled={busy} type="submit">{busy?"Working…":mode==="disconnect"?"Confirm disconnect":mode==="test"?"Run sample test":mode==="edit"?"Save configuration":"Confirm action"}</button></div>
  </form>}
  {result&&<TestReport value={result}/>}
  {error&&<p className="ig-error" role="alert">{error}</p>}
  {!editable&&<p className="ig-note">{row.demo?"This proposed provider’s sample record is read-only.":row.health==="Disconnected"?"This connection is disconnected. Its activity remains available.":"Live preview and restricted roles are read-only."}</p>}
  {row.provider==="mpesa"&&<CallbackConfig/>}
 </div>;
}
function CallbackConfig(){
 const notify=useNotification();
 return <div className="ig-section"><h3>Callback configuration</h3><p className="muted">Illustrative URLs only. Real, tokenized callback URLs must come from the authorized backend after setup. Registration is not proof of delivered or recorded transactions.</p>
 {Object.entries(c2b.callbacks).map(([label,url])=><div className="ig-callback" key={label}><strong>C2B {label}</strong>
  <code>{url}</code><button className="secondary" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);notify("success","Sample callback URL copied.");}catch{notify("error","Copy is unavailable. Select the sample URL to copy it.");}}}><Copy size={14}/> Copy sample URL</button></div>)}
  <a className="text-link" href={c2b.docs} {...resourceAnchorProps}>View configuration instructions <ArrowUpRight size={13}/></a></div>;
}
function HealthSummary({row}:{row:Connection}){
 return <div className="ig-section"><h3>Sample connection health</h3><Facts items={[
  ["Status",<Badge value={row.health}/>],["Sample successful operations",row.success],["Sample failed operations",row.failure],
  ["Last successful operation",format(row.lastSuccess)],["Last failed operation",format(row.lastFailure)],
  ["Last connection test",format(row.lastTest)],["Last configuration update",format(row.updated)],
  ["Credential status",row.demo?"Not configured":row.health==="Authentication expired"?"Demo credentials rejected":"Sample only"],
  ["Latency / next sync","Not measured · Event-driven"]]}/>
 <div className="ig-actions">{[["logs","Request logs"],["events","Events"],["errors","Errors"]].map(([href,label])=><Link key={href} className="text-link" href={"/"+href+"/"}>{label} <ArrowRight size={13}/></Link>)}</div></div>;
}
function Details({provider,scope,row,initial,activity,begin,request,refresh}:{provider:Provider;scope:Scope;row?:Connection;initial:string;activity:Activity[];begin:()=>void;request:()=>void;refresh:(message:string,tone:"success"|"error")=>Promise<void>}){
 const isMpesa=provider.id==="mpesa", editable=mayManage(scope)&&isMpesa;
 return <Tabs.Root defaultValue={initial} className="ig-detail-tabs">
  <Tabs.List className="pg-tab-list ig-tabs" aria-label="Integration details">{["overview","configuration","permissions","activity"].map(x=><Tabs.Trigger key={x} value={x}>{titleCase(x)}</Tabs.Trigger>)}</Tabs.List>
  <Tabs.Content value="overview" className="ig-form">
   <p>{provider.summary}</p>
   {row?<HealthSummary row={row}/>:isMpesa?<><h3>Supported capabilities</h3><ul className="ig-bullets">{c2b.capabilities.map(c=><li key={c}>{c}</li>)}</ul>
    <Facts items={[["Requirements",c2b.requirements],["Authentication",c2b.auth],["Environments","Test and Live in Core; this preview can only simulate Test setup"]]} />
    {editable&&<button className="primary" type="button" onClick={begin}>Start sample setup <ArrowRight size={14}/></button>}</>:<>
    <p className="ig-note">This provider is proposed. Authentication methods, permissions and environments have not been verified. No Connect action is available.</p>
    {mayManage(scope)&&<button type="button" className="secondary" onClick={request}>Express interest</button>}</>}
   <div className="ig-actions">{isMpesa&&<a href={c2b.docs} className="text-link" {...resourceAnchorProps}>M-Pesa documentation <ArrowUpRight size={14}/></a>}
    <a href={provider.website} className="text-link" {...resourceAnchorProps}>Provider website <ArrowUpRight size={14}/></a></div>
  </Tabs.Content>
  <Tabs.Content value="configuration" className="ig-form">
   {row?<ManageConnection scope={scope} row={row} change={refresh}/>:isMpesa?<><p>Configure a C2B shortcode, inbound callbacks, and sample authentication.</p>{editable&&<button className="primary" type="button" onClick={begin}>Start sample setup</button>}<CallbackConfig/></>:
    <p className="ig-note">Configuration is unavailable for proposed integrations.</p>}
  </Tabs.Content>
  <Tabs.Content value="permissions" className="ig-form">{isMpesa?<PermissionDetails scope={scope}/>:<p className="ig-note">No permissions are requested for this proposed provider.</p>}</Tabs.Content>
  <Tabs.Content value="activity" className="ig-form"><Timeline rows={activity.filter(a=>row?a.connectionId===row.id:a.provider===provider.id).slice(0,20)}/></Tabs.Content>
 </Tabs.Root>;
}
function Timeline({rows}:{rows:Activity[]}){
 return rows.length?<ul className="ig-timeline">{rows.map(a=><li key={a.id}><div><strong>{a.action}</strong><small>{format(a.at)} · {a.actor}</small></div><Badge value={a.result}/><p>{a.detail}</p></li>)}</ul>:<p className="ig-note">No sample activity yet.</p>;
}
function RequestForm({scope,provider,done}:{scope:Scope;provider?:Provider;done:()=>void}){
 const [value,setValue]=useState<Feedback>({name:provider?.name??"",website:provider?.website??"",category:provider?.category??"Payments",useCase:"",capabilities:"",notes:""});
 const [error,setError]=useState(""),[busy,setBusy]=useState(false);const lock=useRef(false);
 const field=(key:keyof Feedback,v:string)=>setValue(old=>({...old,[key]:v}));
 return <form className="ig-form ig-fields" onSubmit={async e=>{e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError("");
  try{await integrationSource.request(scope,value,provider?.id);done();}catch(e){setError(explain(e));}finally{lock.current=false;setBusy(false);}}}>
  <label>Integration or service name<input required maxLength={80} value={value.name} onChange={e=>field("name",e.target.value)}/></label>
  <label>Provider website (optional)<input type="url" placeholder="https://example.com" maxLength={240} value={value.website} onChange={e=>field("website",e.target.value)}/></label>
  <Select label="Category" value={value.category} options={categories} onChange={v=>field("category",v)}/>
  {([["useCase","Intended use case"],["capabilities","Required capabilities (optional)"],["notes","Additional information (optional)"]] as const).map(([k,n])=><label key={k}>{n}<textarea required={k==="useCase"} maxLength={500} rows={2} value={value[k]} onChange={e=>field(k,e.target.value)}/></label>)}
  <p className="ig-note">Use sample information only. This form does not send anything to PesaGuard or the provider. <a href={resources.support} {...resourceAnchorProps}>See support options <ArrowUpRight size={13}/></a></p>
  {error&&<p role="alert" className="ig-error">{error}</p>}
  <div className="ig-actions"><Dialog.Close type="button" className="secondary" disabled={busy}>Cancel</Dialog.Close><button className="primary" type="submit" disabled={busy||!mayManage(scope)}>{busy?"Recording…":"Submit sample request"}</button></div>
 </form>;
}
function Connected({rows,details,explore}:{rows:Connection[];details:(c:Connection,initial:string)=>void;explore:()=>void}){
 const [search,setSearch]=useState(""),[status,setStatus]=useState("All statuses");
 const active=rows.filter(r=>r.health!=="Disconnected"),healthy=active.filter(r=>r.health==="Healthy");
 const visible=rows.filter(r=>(status==="All statuses"||r.health===status||status==="Demo"&&r.demo)&&
  (r.config.name+" "+providerName(r.provider)).toLowerCase().includes(search.trim().toLowerCase()));
 return <div className="ig-stack"><div className="ig-summary">
  {([["Connected integrations",active.length],["Healthy connections",healthy.length],["Connections requiring attention",active.filter(r=>!r.demo&&r.health!=="Healthy").length]] as const).map(([label,n])=><div className="panel" key={label}><span>{label}</span><strong>{n}</strong></div>)}
 </div>
 {!rows.length?<Empty title="Connect your first integration"><p>Extend your developer workspace by connecting supported tools and services.</p><button className="primary" onClick={explore}>Explore integrations</button></Empty>:
 <section className="panel ig-table-card"><div className="ig-tools"><SearchBox label="Search connections" value={search} onChange={setSearch}/><Select label="Status" value={status} onChange={setStatus} options={["All statuses",...new Set(rows.map(r=>r.health)),...(rows.some(r=>r.demo)?["Demo"]:[])]}/></div>
 {visible.length?<div className="table-scroll" role="region" aria-label="Connected integrations table" tabIndex={0}><table><thead><tr>
 {["Integration","Connection name","Project","Environment","Status","Last activity","Actions"].map(x=><th scope="col" key={x}>{x}</th>)}
 </tr></thead><tbody>{visible.map(r=><tr key={r.id}><td>{providerName(r.provider)}</td><td><button className="text-link" onClick={()=>details(r,"overview")}>{r.config.name}</button></td><td>{r.scope.project}</td><td>{environment(r.scope.environment)}</td>
  <td><Badge value={r.demo?"Demo · read-only":r.health}/></td><td>{format(Math.max(r.updated,r.lastSuccess??0,r.lastFailure??0))}</td><td><div className="ig-actions">
  <button className="secondary" onClick={()=>details(r,"configuration")}>{r.demo?"View":"Manage"}<span className="sr-only"> {r.config.name}</span></button>
  <button className="text-link" onClick={()=>details(r,"activity")}>Activity<span className="sr-only"> for {r.config.name}</span></button></div></td></tr>)}</tbody></table></div>:
 <div className="ig-empty"><h3>No connections match these filters</h3><button className="secondary" onClick={()=>{setSearch("");setStatus("All statuses");}}>Clear filters</button></div>}</section>}
 </div>;
}
function ActivityTable({activity,onSelect}:{activity:Activity[];onSelect:(a:Activity)=>void}){
 const [search,setSearch]=useState(""),[provider,setProvider]=useState("All integrations"),[result,setResult]=useState("All results"),[env,setEnv]=useState("Current environment");
 const [period,setPeriod]=useState("All time"),[sort,setSort]=useState("Newest"),[page,setPage]=useState(1);
 const set=(fn:(v:string)=>void)=>(v:string)=>{fn(v);setPage(1);};
 const now=Date.now(),age=period==="Last 24 hours"?86400000:period==="Last 7 days"?604800000:Infinity;
 const filtered=activity.filter(a=>(provider==="All integrations"||providerName(a.provider)===provider)&&(result==="All results"||a.result===result)&&
  (env==="Current environment"||environment(a.environment)===env)&&now-a.at<=age&&
  (a.action+" "+providerName(a.provider)+" "+a.detail).toLowerCase().includes(search.trim().toLowerCase()))
  .sort((a,b)=>sort==="Newest"?b.at-a.at:a.at-b.at);
 const pages=Math.max(1,Math.ceil(filtered.length/8)),current=Math.min(pages,page);
 return <section className="panel ig-table-card"><h2>Integration activity</h2><div className="ig-tools">
  <SearchBox label="Search activity" value={search} onChange={set(setSearch)}/>
  <Select label="Integration" value={provider} options={["All integrations",...new Set(activity.map(a=>providerName(a.provider)))]} onChange={set(setProvider)}/>
  <Select label="Environment" value={env} options={["Current environment","Test","Live"]} onChange={set(setEnv)}/>
  <Select label="Result" value={result} options={["All results","Success","Failed","Recorded"]} onChange={set(setResult)}/>
  <Select label="Date range" value={period} options={["All time","Last 24 hours","Last 7 days"]} onChange={set(setPeriod)}/>
  <Select label="Sort" value={sort} options={["Newest","Oldest"]} onChange={set(setSort)}/>
 </div>
 {filtered.length?<><div className="table-scroll" role="region" aria-label="Integration activity table" tabIndex={0}><table><thead><tr>
 {["Integration","Action","Project","Environment","Result","Timestamp","Details"].map(x=><th scope="col" key={x}>{x}</th>)}</tr></thead>
 <tbody>{filtered.slice((current-1)*8,current*8).map(a=><tr key={a.id}><td>{providerName(a.provider)}</td><td>{a.action}</td><td>{a.project}</td><td>{environment(a.environment)}</td><td><Badge value={a.result}/></td><td>{format(a.at)}</td>
 <td><button className="text-link" type="button" onClick={()=>onSelect(a)}>View<span className="sr-only"> {a.action}</span></button></td></tr>)}</tbody></table></div>
 <div className="ig-pager"><span>{filtered.length} sample entries</span><div className="ig-actions"><button className="secondary" type="button" disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button><span>Page {current} of {pages}</span><button className="secondary" type="button" disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button></div></div></>:
 <div className="ig-empty"><Pulse size={24}/><h3>No integration activity matches</h3><p>Activity is limited to the current workspace, project and environment.</p></div>}
 </section>;
}
type Modal={kind:"details";provider:string;id?:string;initial:string}|{kind:"setup"}|{kind:"request";provider?:string}|{kind:"event";record:Activity};
export function Integrations({scope}:{scope:Scope}){
 return <Marketplace key={scopeKey(scope)+":"+scope.actorId+":"+scope.permissions.join(",")} scope={scope}/>;
}
function Marketplace({scope}:{scope:Scope}){
 const [tab,setTab]=useState<Tab>("discover"),[search,setSearch]=useState(""),[category,setCategory]=useState("All integrations"),[availability,setAvailability]=useState("All statuses"),[sort,setSort]=useState("Featured first"),[modal,setModal]=useState<Modal|null>(null);
 const focused=useRef<HTMLElement|null>(null),heading=useRef<HTMLHeadingElement>(null),notify=useNotification(),client=useQueryClient();
 const queryKey=["integrations",scopeKey(scope),scope.actorId];
 const query=useQuery({queryKey,queryFn:()=>integrationSource.read(scope),retry:false});
 const canWrite=mayManage(scope), rows=query.data?.rows??[], activity=query.data?.activity??[];
 useEffect(()=>{
  function sync(){const t=new URLSearchParams(location.search).get("tab");setTab(isTab(t)?t:"discover");}
  sync();window.addEventListener("popstate",sync);return()=>window.removeEventListener("popstate",sync);
 },[]);
 function changeTab(v:Tab){setTab(v);const u=new URL(location.href);if(v==="discover")u.searchParams.delete("tab");else u.searchParams.set("tab",v);if(u.href!==location.href)history.pushState(null,"",u);}
 function open(next:Modal){if(!modal)focused.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setModal(next);}
 const details=(provider:string,id?:string,initial="overview")=>open({kind:"details",provider,id,initial});
 const setup=()=>canWrite?open({kind:"setup"}):details("mpesa");
 const refresh=async(message:string,tone:"success"|"error")=>{await client.invalidateQueries({queryKey});notify(tone,message);};
 const connectionFor=(p:string)=>rows.find(r=>r.provider===p&&!r.demo&&r.health!=="Disconnected");
 const trimmed=search.trim().toLowerCase();
 const filtered=catalog.filter(p=>(category==="All integrations"||p.category===category)&&
  (availability==="All statuses"||p.availability===availability||availability==="Connected"&&connectionFor(p.id))&&
  (!trimmed||(p.name+" "+p.summary+" "+p.category).toLowerCase().includes(trimmed)));
 if(sort==="Name A–Z")filtered.sort((a,b)=>a.name.localeCompare(b.name));
 if(sort==="Name Z–A")filtered.sort((a,b)=>b.name.localeCompare(a.name));
 const provider=modal&&"provider" in modal&&modal.provider?providerById(modal.provider):null;
 const row=modal?.kind==="details"&&modal.id?rows.find(r=>r.id===modal.id):undefined;
 const clear=()=>{setSearch("");setCategory("All integrations");setAvailability("All statuses");};
 return <div className="ig-page">
  <header className="keys-heading"><div className="page-heading"><h1 tabIndex={-1} ref={heading}>Integrations</h1>
   <p>Discover integrations, configure connections and monitor activity in one place.</p></div>
   <div className="ig-actions"><button className="secondary" disabled={!canWrite} onClick={()=>open({kind:"request"})}>Request integration</button>
   <button className="primary" onClick={()=>changeTab("connected")}>Manage integrations <ArrowRight size={14}/></button></div></header>
  <aside className="ig-notice"><Info size={16}/><span><strong>Sample data</strong> · {scope.workspace} / {scope.project} / {environment(scope.environment)}. {canWrite?"Changes are simulated. No credentials or financial data are sent.":"Read-only view. No live connections or measurements."}</span></aside>
  <Tabs.Root value={tab} onValueChange={v=>{if(isTab(v))changeTab(v);}}>
   <Tabs.List className="pg-tab-list ig-tabs" aria-label="Integration tabs"><Tabs.Trigger value="discover">Discover</Tabs.Trigger><Tabs.Trigger value="connected">Connected</Tabs.Trigger><Tabs.Trigger value="activity">Activity</Tabs.Trigger></Tabs.List>
   {query.isError?<div className="panel ig-empty" role="alert"><CircleAlert size={22}/><h3>Unable to load integrations</h3><p>{explain(query.error)}</p><button className="secondary" onClick={()=>void query.refetch()}>Retry</button></div>:query.isPending?
    <div className="ig-grid" role="status" aria-label="Loading integrations">{[0,1,2].map(i=><div className="panel ig-skeleton" key={i}><span/><span/><span/></div>)}</div>:<>
    <Tabs.Content value="discover" className="ig-stack">
     <Featured onSetup={setup}/>
     <div className="ig-market-head"><div><h2>Explore integrations</h2><p className="muted">Planned providers appear for discovery only.</p></div><span>{filtered.length} integrations</span></div>
     <div className="ig-tools"><SearchBox label="Search integrations" value={search} onChange={setSearch}/>
      <Select label="Category" value={category} options={["All integrations",...categories]} onChange={setCategory}/>
      <Select label="Availability" value={availability} options={["All statuses","Available","Connected","Coming soon"]} onChange={setAvailability}/>
      <Select label="Sort by" value={sort} options={["Featured first","Name A–Z","Name Z–A"]} onChange={setSort}/></div>
     <div className="ig-categories" role="group" aria-label="Integration categories">{["All integrations",...categories].map(c=><button className="secondary" type="button" key={c} aria-pressed={c===category} onClick={()=>setCategory(c)}>
      {c} <span>{c==="All integrations"?catalog.length:catalog.filter(x=>x.category===c).length}</span></button>)}</div>
     {filtered.length?<div className="ig-grid">{filtered.map(p=><Card key={p.id} provider={p} connected={!!connectionFor(p.id)} editable={canWrite} details={()=>details(p.id)}
       action={()=>{const c=connectionFor(p.id);if(p.id==="mpesa"&&canWrite){if(c)details(p.id,c.id,"configuration");else setup();}else details(p.id);}}/>)}</div>:
      <Empty title="No matching integrations"><button className="secondary" type="button" onClick={clear}>Clear filters</button></Empty>}
     <div className="panel ig-foot"><div><h3>Can’t find your integration?</h3><p>Tell us what you would like to connect.</p></div><button className="secondary" disabled={!canWrite} onClick={()=>open({kind:"request"})}>Request an integration</button></div>
    </Tabs.Content>
    <Tabs.Content value="connected"><Connected rows={rows} details={(r,initial)=>details(r.provider,r.id,initial)} explore={()=>changeTab("discover")}/></Tabs.Content>
    <Tabs.Content value="activity"><ActivityTable activity={activity} onSelect={record=>open({kind:"event",record})}/></Tabs.Content>
   </>}
  </Tabs.Root>
  {modal&&<Dialog.Root open onOpenChange={v=>{if(!v)setModal(null);}}><Dialog.Portal>
   <Dialog.Overlay className="overlay"/><Dialog.Content className="dialog dialog-detail ig-drawer" onCloseAutoFocus={e=>{e.preventDefault();(focused.current?.isConnected?focused.current:heading.current)?.focus();}}>
    <div className="ig-drawer-head">
     {(provider||modal.kind==="setup")&&<Logo provider={provider??catalog[0]}/>}
     <div><Dialog.Title>{modal.kind==="setup"?"Configure M-Pesa Daraja":modal.kind==="request"?"Request an integration":modal.kind==="event"?modal.record.action:provider?.name??"Integration details"}</Dialog.Title>
      <Dialog.Description>{modal.kind==="request"?"Tell us which tools you would like to connect.":modal.kind==="setup"?"Sample C2B setup · no credentials or network requests":modal.kind==="event"?"Redacted sample activity details":provider?.category}</Dialog.Description></div>
     <Dialog.Close type="button" className="icon-button" aria-label="Close integration drawer"><X size={20}/></Dialog.Close>
    </div>
    {modal.kind==="details"&&provider&&<><div className="ig-actions ig-drawer-meta"><Badge value={row?.demo?"Demo · read-only":row?.health??provider.availability}/>
     {!row&&provider.id==="mpesa"&&canWrite&&<button type="button" className="primary" onClick={setup}>Configure sample</button>}</div>
     <Details key={provider.id+":"+(row?.id??"new")+":"+modal.initial} provider={provider} scope={scope} row={row} initial={modal.initial} activity={activity} begin={setup} request={()=>open({kind:"request",provider:provider.id})} refresh={refresh}/></>}
    {modal.kind==="setup"&&<Setup scope={scope} done={c=>{void refresh("Sample integration connected.","success");changeTab("connected");details(c.provider,c.id);}}/>}
    {modal.kind==="request"&&<RequestForm scope={scope} provider={provider??undefined} done={()=>{void refresh("Sample integration request recorded. Nothing was sent.","success");setModal(null);}}/>}
    {modal.kind==="event"&&<Facts items={[
     ["Integration",providerName(modal.record.provider)],["Action",modal.record.action],["Project",modal.record.project],["Environment",environment(modal.record.environment)],
     ["Result",<Badge value={modal.record.result}/>],["Timestamp",format(modal.record.at)],["Actor",modal.record.actor],["Sample reference",modal.record.id],["Details",modal.record.detail],
    ]}/>}
    <NotificationSlot/>
   </Dialog.Content>
  </Dialog.Portal></Dialog.Root>}
 </div>;
}
