"use client";

import { PortalLink } from "./resource-link";
import { resources } from "../lib/resources";
import * as Tabs from "@radix-ui/react-tabs";
import { Activity, BookOpen, Braces, Code, Copy, Download, ExternalLink, Play, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { buildSnippet, bytes, endpointFor, firstBody, hasBody, loadRoute, METHODS, requestUrl, ROUTES, statuses,
  type BodyMode, type Endpoint, type Pair, type RequestDraft, type ResponseData } from "../lib/playground";

export type CopyText=(value:string,message?:string)=>void;
const timestamp=(date:string)=>new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"medium",timeZone:"UTC"}).format(new Date(date));
export function PlaygroundCode({text,numbered=false}:{text:string;numbered?:boolean}) {
  return <pre className={`pg-code ${numbered?"pg-code-numbered":""}`} tabIndex={0}><code>
    {text.split("\n").map((line,i)=><span className="pg-code-line" key={i}>
      {numbered&&<span className="pg-line-number" aria-hidden="true">{i+1}</span>}
      <span>{line.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:true|false|null|\d+(?:\.\d+)?)\b)/g)
        .map((part,j)=><span key={j} className={j%2===0?undefined:/^['"]/.test(part)?"pg-token-string":"pg-token-literal"}>{part}</span>)}</span>
    </span>)}
  </code></pre>;
}

function PairEditor({rows,replace,kind}:{rows:Pair[];replace:(rows:Pair[])=>void;kind:"parameter"|"header"}) {
  const update=(id:string,patch:Partial<Pair>)=>replace(rows.map(row=>row.id===id?{...row,...patch}:row));
  return <><div className="table-scroll pg-pair-scroll" role="region" aria-label={`Request ${kind}s`} tabIndex={0}>
    <table className="pg-param-table"><thead><tr>{["Enabled","Key","Value","Description",""].map(s=><th scope="col" key={s}>{s||"Actions"}</th>)}</tr></thead>
      <tbody>{rows.map((row,index)=><tr key={row.id}>
        <td><input type="checkbox" aria-label={`Enable ${kind} ${row.key||index+1}`} checked={row.enabled} onChange={e=>update(row.id,{enabled:e.target.checked})}/></td>
        <td><input aria-label={`${kind} ${index+1} key`} value={row.key} maxLength={100} onChange={e=>update(row.id,{key:e.target.value})}/></td>
        <td><input aria-label={`${kind} ${index+1} value`} value={row.value} maxLength={1000} onChange={e=>update(row.id,{value:e.target.value})}/></td>
        <td className="muted">{row.description||"—"}</td>
        <td><button type="button" className="icon-button pg-icon" aria-label={`Remove ${kind} ${row.key||index+1}`} onClick={()=>replace(rows.filter(i=>i.id!==row.id))}><Trash2 size={15}/></button></td>
      </tr>)}</tbody>
    </table>
  </div>
  {!rows.length&&<p className="state">No {kind}s added.</p>}
  <button type="button" className="text-link pg-add" disabled={rows.length>=30} onClick={()=>replace([...rows,{id:crypto.randomUUID(),enabled:true,key:"",value:"",description:""}])}>
    <Plus size={15} aria-hidden="true"/> Add {kind}
  </button></>;
}

export function RequestBuilder({draft,update,run,pick,busy,format,example}:{draft:RequestDraft;update:(patch:Partial<RequestDraft>)=>void;
 run:(event:FormEvent<HTMLFormElement>)=>void;pick:(s:string)=>void;busy:boolean;format:()=>void;example:()=>void}) {
  const url=requestUrl(draft);
  return <section className="panel pg-request" aria-label="Request builder" onKeyDown={event=>{
    if((event.ctrlKey||event.metaKey)&&event.key==="Enter"&&!busy){event.preventDefault();event.currentTarget.querySelector("form")?.requestSubmit();}
  }}>
    <form className="pg-request-form" onSubmit={run}>
      <div className="pg-send-row">
        <select aria-label="HTTP method" className={`pg-method pg-${draft.method.toLowerCase()}`} value={draft.method}
          onChange={e=>update({method:e.target.value as RequestDraft["method"]})}>{METHODS.map(method=><option key={method}>{method}</option>)}</select>
        <input aria-label="API endpoint" placeholder="/api/v1/transactions" className="mono" value={draft.path} maxLength={2000} onChange={e=>update({path:e.target.value})}/>
        <button className="primary" type="submit" aria-label="Send test request" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={busy}><Play size={15} aria-hidden="true"/>{busy?"Sending…":"Send"}</button>
      </div>
      <div className="pg-request-options">
        <label>Endpoint examples<select value="" onChange={e=>pick(e.target.value)}>
          <option value="">Choose an example</option>{ROUTES.map((route,index)=><option value={index} key={route.method+route.path}>{route.method} {route.path}</option>)}
        </select></label>
        <label>Simulated outcome<select value={draft.outcome} onChange={e=>update({outcome:Number(e.target.value)})}>
          <option value={0}>Automatic</option>{Object.entries(statuses).map(([n,label])=><option value={n} key={n}>{n} {label}</option>)}
        </select></label>
      </div>
      <p className="muted pg-generated-url" aria-label="Generated request URL">{url?url.pathname+url.search:"Use a relative /api/v1/ endpoint."}</p>
    </form>
    <Tabs.Root defaultValue="params">
      <Tabs.List className="pg-tab-list" aria-label="Request configuration">
        <Tabs.Trigger value="params">Params <span>{draft.params.filter(row=>row.enabled&&row.key).length}</span></Tabs.Trigger>
        <Tabs.Trigger value="headers">Headers <span>{draft.headers.filter(row=>row.enabled&&row.key).length}</span></Tabs.Trigger>
        <Tabs.Trigger value="body">Body</Tabs.Trigger><Tabs.Trigger value="auth">Auth</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="params" className="pg-tab-content"><PairEditor kind="parameter" rows={draft.params} replace={params=>update({params})}/></Tabs.Content>
      <Tabs.Content value="headers" className="pg-tab-content"><PairEditor kind="header" rows={draft.headers} replace={headers=>update({headers})}/>
        <p className="muted">Use sample values only. Authorization is configured under Auth.</p></Tabs.Content>
      <Tabs.Content value="body" className="pg-tab-content">
        {!hasBody(draft.method)?<p className="state">GET and HEAD requests do not include a body.</p>:<>
          <div className="pg-request-options">
            <label>Body format<select value={draft.bodyMode} onChange={e=>update({bodyMode:e.target.value as BodyMode})}>
              <option value="none">None</option><option value="json">JSON</option><option value="form">Form data</option><option value="raw">Raw text</option>
            </select></label>
            <button type="button" className="secondary" onClick={example}>Use example body</button>
            {draft.bodyMode==="json"&&<button type="button" className="secondary" onClick={format}>Format JSON</button>}
          </div>
          {draft.bodyMode!=="none"&&<div className="pg-body-editor">
            <label>{draft.bodyMode==="json"?"JSON body":draft.bodyMode==="form"?"Form fields (name=value&name=value)":"Raw text body"}
              <textarea maxLength={16000} rows={7} value={draft.body} onChange={e=>update({body:e.target.value})} spellCheck={false}/>
            </label>
            {draft.bodyMode==="json"&&draft.body.trim()&&<details><summary>Highlighted JSON preview</summary><PlaygroundCode text={draft.body} numbered/></details>}
          </div>}
        </>}
      </Tabs.Content>
      <Tabs.Content value="auth" className="pg-tab-content pg-auth">
        <label>Authentication<select value={draft.auth} onChange={e=>update({auth:e.target.value as RequestDraft["auth"]})}>
          <option value="none">No authentication</option><option value="bearer">Bearer token</option><option value="api-key">API key</option>
        </select></label>
        {draft.auth!=="none"&&<label>Masked sample credential<input readOnly value={draft.auth==="api-key"?"pg_demo_••••1045":"tok_demo_••••2091"}/></label>}
        <p className="muted">The simulator never accepts or needs real credentials.</p>
      </Tabs.Content>
    </Tabs.Root>
  </section>;
}

export function ResponsePanel({response,busy,copy,download}:{response:ResponseData;busy:boolean;copy:CopyText;download:()=>void}){
  const [format,setFormat]=useState("pretty");
  const content=response.body==null?"":JSON.stringify(response.body,null,format==="pretty"?2:0);
  const payloadSize=response.body==null?"0 B":`${bytes(response.body)} B`;
  return <section className="panel pg-response" aria-label="Response" aria-busy={busy}>
    <div className="pg-response-header">
      <h2><Activity size={17} aria-hidden="true"/> Response</h2>
      <span className={`pill ${response.status<400?"good":response.status===429?"warn":"bad"}`}>{response.status} {statuses[response.status]}</span>
      <span>{response.latency} ms</span><span>{payloadSize}</span><time dateTime={response.at}>{timestamp(response.at)} UTC</time>
      <div className="inline pg-response-actions">
        <button className="icon-button pg-icon" type="button" title="Copy response" aria-label="Copy response" disabled={!content} onClick={()=>copy(content,"Response copied.")}><Copy size={16}/></button>
        <button className="icon-button pg-icon" type="button" title="Download response" aria-label="Download response" disabled={!content} onClick={download}><Download size={16}/></button>
      </div>
    </div>
    {busy&&<p role="status" className="muted">Simulating response…</p>}
    <Tabs.Root defaultValue="pretty">
      <div className="pg-response-toolbar">
        <Tabs.List className="pg-tab-list" aria-label="Response format">
          <Tabs.Trigger value="pretty">Pretty</Tabs.Trigger><Tabs.Trigger value="raw">Raw</Tabs.Trigger>
          <Tabs.Trigger value="headers">Headers <span>{Object.keys(response.headers).length}</span></Tabs.Trigger>
        </Tabs.List>
        <select aria-label="JSON format" value={format} onChange={e=>setFormat(e.target.value)}><option value="pretty">JSON</option><option value="compact">Compact JSON</option></select>
      </div>
      <Tabs.Content value="pretty">{content?<details className="pg-payload" open><summary>JSON payload</summary><PlaygroundCode text={content} numbered/></details>:<p className="state">No response body.</p>}</Tabs.Content>
      <Tabs.Content value="raw">{content?<PlaygroundCode text={JSON.stringify(response.body)}/>:<p className="state">No response body.</p>}</Tabs.Content>
      <Tabs.Content value="headers"><dl className="pg-header-list">{Object.entries(response.headers).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl></Tabs.Content>
    </Tabs.Root>
  </section>;
}

export function EndpointDocumentation({draft,copy}:{draft:RequestDraft;copy:CopyText}){
  const [lang,setLang]=useState("cURL");
  const endpoint=endpointFor(draft.path,draft.method);
  const snippet=buildSnippet(lang,draft);
  const example=endpoint?.method==="POST"?{success:true,data:{id:"demo_001"},sample:true}:endpoint?.category==="Transactions"&&!endpoint.path.endsWith("{id}")?
    {success:true,data:[],meta:{limit:firstBody.meta.limit,total:firstBody.meta.total}}:
    {success:true,data:endpoint?.path.endsWith("{id}")?{id:"sample_001"}:[],sample:true};
  const responseExample=JSON.stringify(example,null,2);
  return <aside className="pg-docs" aria-label="Endpoint documentation">
    <section className="panel">
      <h2 className="pg-doc-title"><span className={`pill pg-method pg-${draft.method.toLowerCase()}`}>{draft.method}</span> {endpoint?.title??"Unlisted sample endpoint"}</h2>
      <p className="muted">{endpoint?.description??"Choose an example from the request builder to see its sample contract."}</p>
      <div className="pg-endpoint-line"><code>{draft.method} {draft.path}</code>
        <button className="icon-button pg-icon" type="button" aria-label="Copy endpoint" onClick={()=>copy(draft.path,"Endpoint copied.")}><Copy size={15}/></button></div>
      {endpoint&&<dl className="pg-doc-auth"><div><dt>Authentication</dt><dd>Bearer token (API key)</dd></div><div><dt>Sample scope</dt><dd><code>{endpoint.scope}</code></dd></div></dl>}
    </section>
    <section className="panel">
      <div className="card-head"><h2 className="pg-doc-title"><Code size={16}/> Example request</h2><button type="button" className="icon-button pg-icon" aria-label="Copy example request" onClick={()=>copy(snippet,"Example request copied.")}><Copy size={15}/></button></div>
      <Tabs.Root value={lang} onValueChange={setLang}>
        <Tabs.List className="pg-tab-list" aria-label="Example language">{["cURL","Python","JavaScript","Java"].map(l=><Tabs.Trigger key={l} value={l}>{l}</Tabs.Trigger>)}</Tabs.List>
        {["cURL","Python","JavaScript","Java"].map(l=><Tabs.Content key={l} value={l}><PlaygroundCode text={snippet}/></Tabs.Content>)}
      </Tabs.Root>
      <p className="muted pg-doc-simulation">Sample only. This example uses a non-routable placeholder host.</p>
    </section>
    {endpoint&&<section className="panel">
      <div className="card-head"><h2 className="pg-doc-title"><Braces size={16}/> Response example</h2><button type="button" className="icon-button pg-icon" aria-label="Copy response example" onClick={()=>copy(responseExample,"Response example copied.")}><Copy size={15}/></button></div>
      <PlaygroundCode text={responseExample}/>
    </section>}
    <section className="panel pg-doc-links">
      <h2>Related documentation</h2>
      {[["API reference",resources.apiReference],["Authentication guide",resources.authentication],["SDK documentation",resources.sdks]].map(([name,href])=><PortalLink key={name} href={href}><BookOpen size={15}/>{name}<ExternalLink size={13} aria-hidden="true"/></PortalLink>)}
    </section>
  </aside>;
}

export function draftForChoice(value:string,draft:RequestDraft):RequestDraft|undefined {
  const route:Endpoint|undefined=value===""?undefined:ROUTES[Number(value)];
  return route?loadRoute(route,draft.environment):undefined;
}
