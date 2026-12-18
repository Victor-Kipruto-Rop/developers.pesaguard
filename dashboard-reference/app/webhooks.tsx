"use client";

import { ResourceLink } from "./resource-link";

import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, ChevronDown, Ellipsis, Plus, X } from "lucide-react";
import { useRef, useState, type FormEvent, type MouseEvent } from "react";
import { hookDefaults, mockApi, type Hook, type HookConfig, type HookDelivery } from "../lib/mock-api";
import { demoEvents, examplePayload, type DemoEvent } from "../lib/webhook-catalog";
import {useShellIntent} from "./use-shell-intent";
import type { Environment } from "../lib/navigation";
import { Catalog, SubscriptionPicker } from "./webhook-events";
import { NotificationSlot, useNotification } from "./notifications";

const SIZES=[40,80,120] as const;
const formatDate=(value:string)=>new Intl.DateTimeFormat("en-KE",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"}).format(new Date(value));
const defaults:HookConfig={name:"",url:"",description:"",types:[],...hookDefaults};

type View={kind:"create";source?:Hook}|{kind:"edit"|"delete"|"rotate"|"test";id:string}|{kind:"secret";value:string}|
 {kind:"event";event:DemoEvent}|{kind:"delivery";id:string};
type Tab="endpoints"|"catalog"|"deliveries"|"settings";

export function Webhooks({env,projectId="prj_default"}:{env:Environment;projectId?:string}) {
  const client=useQueryClient();
  const endpoints=useQuery({queryKey:["hooks",env,projectId],queryFn:()=>mockApi.hooks(env,projectId)});
  const deliveries=useQuery({queryKey:["hook-deliveries",env,projectId],queryFn:()=>mockApi.hookDeliveries(env,projectId)});
  const notify=useNotification();
  const [tab,setTab]=useState<Tab>("endpoints");
  const [filter,setFilter]=useState("");
  const [sort,setSort]=useState("newest");
  const [status,setStatus]=useState("all");
  const [size,setSize]=useState(40);
  const [page,setPage]=useState(1);
  const [deliveryFilter,setDeliveryFilter]=useState("");
  const [deliveryOutcome,setDeliveryOutcome]=useState("all");
  const [endpointFilter,setEndpointFilter]=useState("all");
  const [settingsId,setSettingsId]=useState("");
  const [view,setView]=useState<View|null>(null);
  const [config,setConfig]=useState<HookConfig>(defaults);
  const [testEvent,setTestEvent]=useState("");
  const [testFailure,setTestFailure]=useState(false);
  const [busy,setBusy]=useState(false);
  const [touched,setTouched]=useState(false);
  const lock=useRef(false);
  const opener=useRef<HTMLButtonElement|null>(null);
  const createButton=useRef<HTMLButtonElement>(null);
  const createForm=useRef<HTMLFormElement>(null);
  const editable=env==="test";
  const rows=endpoints.data??[];
  const logs=deliveries.data??[];
  const settings=rows.find(row=>row.id===settingsId)??rows[0];
  const visible=rows.filter(row=>(status==="all"||status===row.status)&&`${row.name} ${row.url}`.toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a,b)=>sort==="name"?a.name.localeCompare(b.name):sort==="oldest"?a.created.localeCompare(b.created):b.created.localeCompare(a.created));
  const count=Math.max(1,Math.ceil(visible.length/size)), current=Math.min(count,page);
  const filteredLogs=logs.filter(row=>(endpointFilter==="all"||row.endpointId===endpointFilter)&&
    (deliveryOutcome==="all"||row.status===deliveryOutcome)&&`${row.id} ${row.event} ${row.endpointName}`.toLowerCase().includes(deliveryFilter.trim().toLowerCase()));
  const selected=view&&"id" in view&&view.kind!=="delivery" ?rows.find(row=>row.id===view.id):undefined;
  const delivery=view?.kind==="delivery"?logs.find(row=>row.id===view.id):undefined;
  const validUrl=isHttps(config.url);
  const canSave=!!config.name.trim()&&validUrl&&config.types.length>0&&!busy;

  function open(next:View,origin:HTMLButtonElement|null) {
    if(lock.current)return;
    opener.current=origin;setTouched(false);
    if(next.kind==="create")setConfig(next.source ? {
      name:`Copy of ${next.source.name}`.slice(0,120),url:"",description:next.source.description,types:next.source.types,
      timeout:next.source.timeout,maxAttempts:next.source.maxAttempts,
    } : {...defaults,types:[]});
    if(next.kind==="edit"){
      const hook=rows.find(row=>row.id===next.id);
      if(!hook)return;
      setConfig({name:hook.name,url:hook.url,description:hook.description,types:hook.types,timeout:hook.timeout,maxAttempts:hook.maxAttempts});
    }
    if(next.kind==="test"){setTestEvent(rows.find(row=>row.id===next.id)?.types[0]??"");setTestFailure(false);}
    setView(next);
  }
  useShellIntent("action",editable,value=>{if(value!=="create")return false;open({kind:"create"},createButton.current);return true;});
  useShellIntent("focus",!!endpoints.data,id=>{
    const row=rows.find(r=>r.id===id);if(!row)return false;
    setTab("endpoints");setFilter(row.name);setStatus("all");setPage(1);
    requestAnimationFrame(()=>{const el=document.getElementById("sh-hook-"+id);el?.focus();el?.scrollIntoView({block:"nearest"});});
    return true;
  });
  const openFrom=(next:View)=>(event:MouseEvent<HTMLButtonElement>)=>open(next,event.currentTarget);
  const update=<K extends keyof HookConfig>(key:K,value:HookConfig[K])=>setConfig(current=>({...current,[key]:value}));
  const refresh=()=>Promise.all([client.invalidateQueries({queryKey:["hooks",env,projectId]}),
    client.invalidateQueries({queryKey:["hook-deliveries",env,projectId]}),client.invalidateQueries({queryKey:["dashboard",env,projectId]})]);
  async function mutate(action:()=>Promise<void>,message:string) {
    if(!editable||lock.current)return;
    lock.current=true;setBusy(true);
    try {await action();notify("success",message);}
    catch(error){notify("error",error instanceof Error?error.message:"The sample action couldn’t be completed.");}
    finally{lock.current=false;setBusy(false);}
  }
  function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!canSave||!view)return;
    if(view.kind==="edit")void mutate(async()=>{await mockApi.editHook(env,view.id,config,projectId);await refresh();setView(null);},"Sample webhook updated.");
    if(view.kind==="create")void mutate(async()=>{const value=await mockApi.addHook(env,config,projectId);await refresh();setPage(1);setView({kind:"secret",value});},"Sample webhook created. No request was sent.");
  }
  async function copy(value:string,message:string){
    try{await navigator.clipboard.writeText(value);notify("success",message);}
    catch{notify("warning","Clipboard isn’t available. Select the displayed text to copy it.");}
  }
  function viewLogs(id:string){setEndpointFilter(id);setDeliveryOutcome("all");setDeliveryFilter("");setTab("deliveries");}
  function showSettings(id:string){setSettingsId(id);setTab("settings");}
  function runTest(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!selected||!testEvent||!editable||lock.current)return;
    lock.current=true;setBusy(true);
    void mockApi.testHook(env,selected.id,testEvent,testFailure,projectId).then(async row=>{
      await refresh();setView({kind:"delivery",id:row.id});
      notify(row.status==="Failed"?"warning":"success",row.status==="Failed"?"The simulated receiver returned HTTP 503.":"Simulated delivery completed. No request was sent.");
    }).catch((error:unknown)=>notify("error",error instanceof Error?error.message:"Could not simulate this delivery."))
      .finally(()=>{lock.current=false;setBusy(false);});
  }
  const metric=(id:string)=>{
    const attempts=logs.filter(row=>row.endpointId===id);
    return {total:attempts.length,rate:attempts.length?`${Math.round(attempts.filter(row=>row.status==="Delivered").length*100/attempts.length)}%`:"—",last:attempts[0]?.created};
  };
  const drawer=view?.kind==="create"||view?.kind==="edit";
  const labels:Record<View["kind"],string>={create:"Create webhook",edit:"Edit webhook",secret:"Copy your sample signing secret",
    delete:"Delete webhook",rotate:"Rotate signing secret",event:"Event details",test:"Simulate test event",delivery:"Delivery details"};
  const event=demoEvents.find(item=>item.id===testEvent);

  return <>
    <div className="keys-heading hooks-heading">
      <div className="page-heading"><h1>Webhooks</h1><p>Manage event destinations and inspect deliveries.</p></div>
      <div className="inline">
        <ResourceLink className="secondary" resource="webhooks"><BookOpen size={15} aria-hidden="true"/> Documentation</ResourceLink>
        <button ref={createButton} type="button" className="primary key-create" onClick={openFrom({kind:"create"})} disabled={!editable}><Plus size={15} aria-hidden="true"/> Create webhook</button>
      </div>
    </div>
    <p className="hook-preview-note">{editable?"Sandbox simulation · Endpoint changes and delivery results are local to this preview. No webhooks are sent.":"Live mode is read-only in this preview."}</p>
    <div className="metrics" aria-label="Sample webhook summary">
      {[
        ["Total endpoints",endpoints.data?rows.length:"—"],["Active endpoints",endpoints.data?rows.filter(row=>row.status==="Active").length:"—"],
        ["Successful deliveries",deliveries.data?logs.filter(row=>row.status==="Delivered").length:"—"],["Failed deliveries",deliveries.data?logs.filter(row=>row.status==="Failed").length:"—"],
      ].map(([label,value])=><article className="panel" key={label}><span className="muted">{label}</span><strong>{value}</strong></article>)}
    </div>
    <nav className="hook-tabs" aria-label="Webhook views">
      {([["endpoints","Endpoints"],["catalog","Event catalog"],["deliveries","Delivery logs"],["settings","Settings"]] as const).map(([id,label])=>
        <button key={id} type="button" className="hook-tab" aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}
    </nav>
    {tab==="endpoints"&&<section className="panel hooks-inventory" aria-labelledby="hook-inventory-heading">
      <div className="card-head"><h2 id="hook-inventory-heading">Endpoints</h2><span className={editable?"pill warn":"pill"}>{editable?"Sandbox":"Live"}</span></div>
      <div className="form form-row hook-filters">
        <label>Search endpoints<input type="search" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}} placeholder="Name or URL"/></label>
        <label>Endpoint status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="all">All statuses</option><option>Active</option><option>Suspended</option></select></label>
        <label>Sort endpoints<select value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option></select></label>
      </div>
      {endpoints.isError?<p role="alert" className="state">Couldn’t load sample endpoints. <button className="text-link" type="button" onClick={()=>void endpoints.refetch()}>Retry</button></p>:
        endpoints.isPending?<p className="state" role="status">Loading endpoints…</p>:!visible.length?
        <p className="state">{rows.length?"No endpoints match these filters.":"No endpoints are registered here."}</p>:<>
          <div className="table-scroll hooks-scroll" role="region" aria-label="Webhook inventory" tabIndex={0}>
            <table className="hook-full-table"><thead><tr>{["Endpoint","Environment","Events","Status","Success rate","Last delivery","Created","Actions"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
              <tbody>{visible.slice((current-1)*size,current*size).map(row=>{
                const stats=metric(row.id);
                return <tr key={row.id} id={"sh-hook-"+row.id} tabIndex={-1}>
                  <td><button className="text-link hook-name" type="button" onClick={()=>showSettings(row.id)}>{row.name}</button><code>{row.url}</code></td>
                  <td>Sandbox</td><td>{row.types.length}</td><td><span className={row.status==="Active"?"pill good":"pill"}>{row.status==="Active"?"Enabled":"Disabled"}</span></td>
                  <td>{stats.rate}</td><td>{stats.last?formatDate(stats.last):"—"}</td><td>{formatDate(row.created)}</td>
                  <td><HookMenu row={row} editable={editable} Busy={busy} select={(action,element)=>{
                    if(action==="details")showSettings(row.id);
                    else if(action==="logs")viewLogs(row.id);
                    else if(action==="duplicate")open({kind:"create",source:row},element);
                    else if(action==="toggle")void mutate(async()=>{await mockApi.setHookEnabled(env,row.id,row.status!=="Active",projectId);await refresh();},
                      row.status==="Active"?"Sample endpoint disabled.":"Sample endpoint enabled.");
                    else open({kind:action,id:row.id},element);
                  }}/></td>
                </tr>;
              })}</tbody></table>
          </div>
          <Pager {...{current,count,size}} total={visible.length} changeSize={value=>{setSize(value);setPage(1);}} changePage={setPage}/>
        </>}
    </section>}
    {tab==="catalog"&&<Catalog inspect={(event,element)=>open({kind:"event",event},element)}/>}
    {tab==="deliveries"&&<section className="panel" aria-labelledby="hook-deliveries-heading">
      <div className="card-head"><h2 id="hook-deliveries-heading">Delivery logs</h2><span className="pill">Simulated results</span></div>
      <div className="form form-row hook-filters">
        <label>Search deliveries<input type="search" value={deliveryFilter} onChange={e=>setDeliveryFilter(e.target.value)} placeholder="ID, event, or endpoint"/></label>
        <label>Delivery outcome<select value={deliveryOutcome} onChange={e=>setDeliveryOutcome(e.target.value)}><option value="all">All outcomes</option><option>Delivered</option><option>Failed</option></select></label>
        <label>Delivery endpoint<select value={endpointFilter} onChange={e=>setEndpointFilter(e.target.value)}><option value="all">All endpoints</option>
          {Array.from(new Map([...logs.map(row=>[row.endpointId,row.endpointName] as const),...rows.map(row=>[row.id,row.name] as const)]).entries()).map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>
      </div>
      {deliveries.isPending?<p className="state" role="status">Loading delivery logs…</p>:
      deliveries.isError?<p className="state" role="alert">Couldn’t load sample deliveries. <button type="button" className="text-link" onClick={()=>void deliveries.refetch()}>Retry</button></p>:
      !filteredLogs.length?<p className="state">{logs.length?"No deliveries match these filters.":"No sample deliveries recorded yet."}</p>:
      <div className="table-scroll" role="region" aria-label="Delivery inventory" tabIndex={0}>
        <table className="hook-full-table"><thead><tr>{["Delivery ID","Event","Endpoint","HTTP","Outcome","Attempt","Latency","Timestamp"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{filteredLogs.map(row=><tr key={row.id}>
            <td><button type="button" className="text-link" onClick={openFrom({kind:"delivery",id:row.id})}>{row.id}</button></td>
            <td><code>{row.event}</code></td><td>{row.endpointName}</td><td>{row.code}</td>
            <td><span className={row.status==="Delivered"?"pill good":"pill bad"}>{row.status}</span></td>
            <td>{row.attempt}</td><td>{row.latency} ms</td><td>{formatDate(row.created)}</td>
          </tr>)}</tbody></table>
      </div>}
    </section>}
    {tab==="settings"&&<section className="panel" aria-labelledby="hook-settings-heading">
      <div className="card-head"><h2 id="hook-settings-heading">Endpoint settings</h2></div>
      {!settings?<p className="state">Create a Sandbox endpoint before configuring it.</p>:<>
        <div className="form"><label>Endpoint to configure<select value={settings.id} onChange={e=>setSettingsId(e.target.value)}>
          {rows.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label></div>
        <dl className="hook-facts"><div><dt>Endpoint URL</dt><dd>{settings.url}</dd></div>
          <div><dt>Description</dt><dd>{settings.description||"—"}</dd></div>
          <div><dt>Signing secret</dt><dd><code>{settings.fingerprint}</code></dd></div>
          <div><dt>Timeout</dt><dd>{settings.timeout} seconds</dd></div>
          <div><dt>Maximum attempts</dt><dd>{settings.maxAttempts}</dd></div>
          <div><dt>Subscribed events</dt><dd>{settings.types.map(type=><code key={type} className="pill">{type}</code>)}</dd></div>
        </dl>
        <div className="inline hook-setting-actions">
          {editable&&<button type="button" className="primary" onClick={openFrom({kind:"edit",id:settings.id})}>Edit configuration</button>}
          {editable&&<button type="button" className="secondary" onClick={openFrom({kind:"rotate",id:settings.id})}>Rotate signing secret</button>}
          <button type="button" className="secondary" onClick={()=>viewLogs(settings.id)}>View delivery logs</button>
        </div>
      </>}
    </section>}
    <Dialog.Root open={!!view} onOpenChange={open=>{if(!open&&!lock.current)setView(null);}}>
      <Dialog.Portal><Dialog.Overlay className="overlay"/>
        <Dialog.Content className={`dialog ${drawer?"dialog-detail webhook-drawer":""} hook-dialog`} onCloseAutoFocus={event=>{
          event.preventDefault();(opener.current?.isConnected?opener.current:createButton.current)?.focus();
        }}>
          <div className="card-head"><Dialog.Title>{view?.kind==="create"&&view.source?"Duplicate webhook":view?labels[view.kind]:"Webhook"}</Dialog.Title>
            <Dialog.Close type="button" className="icon-button" aria-label="Close dialog" disabled={busy}><X size={18}/></Dialog.Close>
          </div>
          <Dialog.Description className="muted">
            {drawer?"Configure the Sandbox simulation. No requests leave the preview.":view?.kind==="secret"?"This generated sample is shown once. It is not a real credential.":"Sandbox preview · no external requests"}
          </Dialog.Description>
          {drawer&&<form ref={createForm} className="form hook-form webhook-drawer-form" onSubmit={save} onKeyDown={e=>{
            if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&canSave){e.preventDefault();createForm.current?.requestSubmit();}
          }}>
            <fieldset className="webhook-picker">
              <legend>Endpoint configuration</legend>
              <label>Endpoint name<input autoFocus required maxLength={120} value={config.name} onChange={e=>update("name",e.target.value)} placeholder="e.g. Workspace events"/></label>
              <label>Endpoint URL<input type="url" required maxLength={2048} aria-invalid={touched&&!!config.url&&!validUrl} aria-describedby="demo-hook-url-help"
                placeholder="https://" value={config.url} onBlur={()=>setTouched(true)} onChange={e=>update("url",e.target.value)}/></label>
              <p id="demo-hook-url-help" className={touched&&config.url&&!validUrl?"hook-field-error":"muted"}>Use HTTPS without embedded credentials or a URL fragment.</p>
              <label>Description (optional)<textarea rows={2} maxLength={500} placeholder="What will this endpoint receive?" value={config.description} onChange={e=>update("description",e.target.value)}/></label>
              <label>Environment<input readOnly value="Sandbox (Test)"/></label>
            </fieldset>
            <SubscriptionPicker value={config.types} onChange={value=>update("types",value)}/>
            <details className="hook-catalog-group">
              <summary>Advanced delivery settings</summary>
              <p className="muted">Saved on the sample endpoint. There is no real delivery worker, timeout or automatic retry.</p>
              <label>Timeout (seconds)<input type="number" min={1} max={30} required value={config.timeout||""} onChange={e=>update("timeout",Number(e.target.value))}/></label>
              <label>Maximum attempts<input type="number" min={1} max={10} required value={config.maxAttempts||""} onChange={e=>update("maxAttempts",Number(e.target.value))}/></label>
            </details>
            <div className="inline hook-dialog-buttons">
              <button type="submit" className="primary" disabled={!canSave}>{busy?"Saving…":view?.kind==="edit"?"Save changes":"Create"}</button>
              <Dialog.Close type="button" className="secondary" disabled={busy}>Cancel</Dialog.Close>
            </div>
          </form>}
          {view?.kind==="secret"&&<><pre className="secret">{view.value}</pre><div className="inline">
            <button type="button" className="primary" onClick={()=>void copy(view.value,"Sample signing secret copied.")}>Copy secret</button>
            <Dialog.Close className="secondary" type="button">Done</Dialog.Close>
          </div></>}
          {view?.kind==="event"&&<><strong>{view.event.name}</strong><p>{view.event.description}</p><code>{view.event.id} · v{view.event.version}</code>
            <h3>Sample payload</h3><pre className="secret">{JSON.stringify(examplePayload(view.event),null,2)}</pre>
            <button type="button" className="secondary" onClick={()=>void copy(JSON.stringify(examplePayload(view.event),null,2),"Example payload copied.")}>Copy payload</button></>}
          {view?.kind==="test"&&selected&&<form className="form" onSubmit={runTest}>
            <strong>{selected.name}</strong>
            <label>Event<select value={testEvent} onChange={e=>setTestEvent(e.target.value)}>{selected.types.map(type=><option key={type}>{type}</option>)}</select></label>
            <label>Simulated outcome<select value={testFailure?"failed":"success"} onChange={e=>setTestFailure(e.target.value==="failed")}><option value="success">Success (204)</option><option value="failed">Failure (503)</option></select></label>
            {event&&<pre className="secret">{JSON.stringify(examplePayload(event),null,2)}</pre>}
            <button type="submit" className="primary" disabled={!testEvent||busy||!editable||selected.status!=="Active"}>Simulate delivery</button>
          </form>}
          {view?.kind==="delivery"&&delivery&&<><DeliveryDetails row={delivery}/>
            {editable&&delivery.status==="Failed"&&rows.some(h=>h.id===delivery.endpointId)&&<button type="button" className="secondary" disabled={busy||logs.some(row=>row.replayOf===delivery.id)}
              onClick={()=>void mutate(async()=>{const result=await mockApi.replayHook(env,delivery.id,projectId);await refresh();setView({kind:"delivery",id:result.id});},"Simulated replay recorded. No request was sent.")}>Simulate replay</button>}
          </>}
          {(view?.kind==="delete"||view?.kind==="rotate")&&selected&&<>
            <p>{view.kind==="delete"?`Remove “${selected.name}” from the sample inventory? Recorded simulations will remain in the logs.`:
              `Replace the sample signing secret for “${selected.name}”? Its new value will be shown once.`}</p>
            <div className="inline hook-dialog-buttons">
              <button type="button" className={view.kind==="delete"?"primary key-danger":"primary"} disabled={busy}
                onClick={()=>void mutate(async()=>{
                  if(view.kind==="delete"){
                    await mockApi.deleteHook(env,selected.id,projectId);await refresh();setView(null);
                  }else{
                    const value=await mockApi.rotateHookSecret(env,selected.id,projectId);await refresh();setView({kind:"secret",value});
                  }
                },view.kind==="delete"?"Sample webhook deleted.":"Sample signing secret rotated.")}>{view.kind==="delete"?"Delete webhook":"Rotate secret"}</button>
              <Dialog.Close type="button" className="secondary" disabled={busy}>Cancel</Dialog.Close>
            </div>
          </>}
          <NotificationSlot/>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}

type RowAction="details"|"logs"|"edit"|"duplicate"|"toggle"|"test"|"rotate"|"delete";
function HookMenu({row,editable,Busy,select}:{row:Hook;editable:boolean;Busy:boolean;
  select:(action:RowAction,button:HTMLButtonElement|null)=>void}){
  const button=useRef<HTMLButtonElement>(null);
  const opensDialog=useRef(false);
  const actions:[RowAction,string][]=[["details","View details"],["logs","View delivery logs"]];
  if(editable)actions.push(["edit","Edit configuration"],["duplicate","Duplicate webhook"],["test","Simulate test event"],["rotate","Rotate signing secret"],
    ["toggle",row.status==="Active"?"Disable endpoint":"Enable endpoint"],["delete","Delete webhook"]);
  return <Dropdown.Root onOpenChange={open=>{if(open)opensDialog.current=false;}}>
    <Dropdown.Trigger ref={button} type="button" className="icon-button key-action-trigger" aria-label={`Actions for ${row.name}`} disabled={Busy}><Ellipsis size={17} aria-hidden="true"/></Dropdown.Trigger>
    <Dropdown.Portal><Dropdown.Content className="key-action-menu" align="end" sideOffset={6} collisionPadding={8}
      onCloseAutoFocus={event=>{if(opensDialog.current)event.preventDefault();}}>
      {actions.map(([id,label])=><Dropdown.Item key={id} className={`key-action-item ${id==="delete"?"key-action-delete":""}`}
        disabled={id==="test"&&row.status!=="Active"} onSelect={()=>{
          opensDialog.current=["edit","duplicate","test","rotate","delete"].includes(id);select(id,button.current);
        }}>{label}</Dropdown.Item>)}
    </Dropdown.Content></Dropdown.Portal>
  </Dropdown.Root>;
}
function Pager({current,count,size,total,changeSize,changePage}:{current:number;count:number;size:number;total:number;changeSize:(value:number)=>void;changePage:(value:number)=>void}){
  return <nav className="key-pagination hook-pagination" aria-label="Webhook pagination">
    <span>Page {current} of {count} · {total} {total===1?"endpoint":"endpoints"}</span>
    <Dropdown.Root>
      <Dropdown.Trigger type="button" className="key-page-size" aria-label={`Webhooks per page: ${size}`}>{size} items <ChevronDown size={14} aria-hidden="true"/></Dropdown.Trigger>
      <Dropdown.Portal><Dropdown.Content className="key-action-menu" align="start" sideOffset={4} collisionPadding={8}>
        <Dropdown.RadioGroup value={String(size)} onValueChange={value=>changeSize(Number(value))}>
          {SIZES.map(s=><Dropdown.RadioItem className="key-action-item key-page-option" key={s} value={String(s)}>
            {s} items <Dropdown.ItemIndicator><Check aria-hidden="true" size={14}/></Dropdown.ItemIndicator>
          </Dropdown.RadioItem>)}
        </Dropdown.RadioGroup>
      </Dropdown.Content></Dropdown.Portal>
    </Dropdown.Root>
    {count>1&&<><button type="button" className="secondary" disabled={current===1} onClick={()=>changePage(current-1)}>Previous</button>
      <button type="button" className="secondary" disabled={current===count} onClick={()=>changePage(current+1)}>Next</button></>}
  </nav>;
}
function DeliveryDetails({row}:{row:HookDelivery}){
  return <><dl className="hook-facts">
    {([["Delivery ID",row.id],["Event",row.event],["Endpoint",row.endpointName],["Outcome",row.status],["HTTP status",row.code],["Response time",`${row.latency} ms`],["Attempt",row.attempt],["Timestamp",formatDate(row.created)]] as const)
      .map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
  </dl><p className="muted">{row.status==="Failed"?"The synthetic receiver returned a service-unavailable response.":"The synthetic receiver returned a successful response."} No raw requests, credentials, or customer data are stored here.</p></>;
}
function isHttps(value:string) {
  const input=value.trim();
  if(!URL.canParse(input))return false;
  const parsed=new URL(input);
  return parsed.protocol==="https:"&&!parsed.username&&!parsed.password&&!input.includes("#");
}
