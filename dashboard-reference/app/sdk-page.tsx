"use client";

import { PortalLink, ResourceLink } from "./resource-link";
import { resources } from "../lib/resources";

import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpen, Braces, Code, Copy, Download, ExternalLink, History, Search, Terminal, Webhook, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { brands, codeExample, integrationSource, languages, sdks, toolExamples, type Brand, type Language, type Sdk } from "../lib/sdk-catalog";
import type { Environment } from "../lib/navigation";
import { SDKLogo } from "./sdk-logo";
import { NotificationSlot, useNotification } from "./notifications";

type Filter="all"|"Official SDK"|"Community";
type Tool="openapi"|"postman";
type View={kind:"sdk";sdk:Sdk}|{kind:"tool";tool:Tool};
type CopyText=(value:string,message:string)=>void;
const filters:[Filter,string][]=[["all","All libraries"],["Official SDK","Official SDKs"],["Community","Community libraries"]];
const names={openapi:"OpenAPI specification",postman:"Postman collection"};
const toolGroups=[
  {title:"API tools",description:"Inspect the API contract and try a sample request.",items:[
    {name:names.openapi,description:"Read the sample schema and endpoint definitions.",action:"View specification",tool:"openapi",brand:"openapi"},
    {name:names.postman,description:"Preview an importable sample collection.",action:"View collection",tool:"postman",brand:"postman"},
    {name:"API reference",description:"Read the official OpenAPI contract.",action:"View reference",href:resources.apiReference,icon:Braces},
  ]},
  {title:"Guides & examples",description:"Go from the first request to an integration.",items:[
    {name:"Integration examples",description:"Follow the official quickstart.",action:"View integration examples",href:resources.quickstart,icon:Code},
    {name:"Webhook examples",description:"Read the webhook delivery guide.",action:"View webhook examples",href:resources.webhooks,icon:Webhook},
    {name:"Changelog",description:"Review documentation and API changes.",action:"View changelog",href:resources.changelog,icon:History},
  ]},
] as const;
const toolFile:Record<Tool,string>={openapi:"openapi.preview.json",postman:"postman.preview.json"};


function Section({title,description,children,label,id}:{title:string;description?:string;children:ReactNode;label?:string;id?:string}) {
  return <section id={id} className="panel sdk-panel" aria-label={label||title}><h2>{title}</h2>{description&&<p className="muted sdk-description">{description}</p>}{children}</section>;
}
function CodeBlock({value,filename,copy,message="Code copied to clipboard."}:{value:string;filename:string;copy:CopyText;message?:string}) {
  return <div className="sdk-code">
    <div className="sdk-code-top"><code>{filename}</code><button type="button" className="icon-button sdk-copy" aria-label={`Copy ${filename}`} onClick={()=>copy(value,message)}><Copy size={15}/></button></div>
    <pre tabIndex={0}><code>{value.split("\n").map((line,i)=><span className="sdk-code-line" key={i}>
      <span className="sdk-line-number" aria-hidden="true">{i+1}</span><span>{line.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:from|import|const|await|let|var|using|package|func|if|true|false|null)\b)/g).map((part,j)=>
        <span className={j%2?(part.startsWith('"')||part.startsWith("'")?"sdk-code-string":"sdk-code-keyword"):undefined} key={j}>{part}</span>)}</span>
    </span>)}</code></pre>
  </div>;
}
export function SdkPage({env}:{env:Environment}) {
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState<Filter>("all");
  const [language,setLanguage]=useState<Brand|"all">("all");
  const [example,setExample]=useState<Language>("python");
  const [view,setView]=useState<View|null>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);
  const notify=useNotification();
  const query=useQuery({queryKey:["sdk-preview-catalog"],queryFn:async()=>structuredClone(sdks)});
  const needle=search.trim().toLowerCase();
  const visible=(query.data??[]).filter(sdk=>(filter==="all"||filter===sdk.classification)&&(language==="all"||sdk.languages.includes(language))&&
    [sdk.name,sdk.packageName,...sdk.languages.map(brand=>brands[brand])].some(value=>value.toLowerCase().includes(needle)));
  const quick=languages.find(lang=>lang.id===example)??languages[0];
  const activeSdk=view?.kind==="sdk"?view.sdk:null;
  const tool=view?.kind==="tool"?view.tool:null;
  const sampleLanguage=activeSdk?.id as Language|undefined;
  function open(next:View,button:HTMLButtonElement){trigger.current=button;setView(next);}
  async function copy(value:string,message:string){
    try{await navigator.clipboard.writeText(value);notify("success",message);}
    catch{notify("warning","Couldn’t copy to the clipboard. Select the displayed text to copy it manually.");}
  }
  function downloadTool(kind:Tool){
    const json=JSON.stringify(toolExamples[kind],null,2);
    const url=URL.createObjectURL(new Blob([json],{type:"application/json"}));
    const link=document.createElement("a");
    link.href=url;link.download=toolFile[kind];
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    notify("success","Sample file downloaded.");
  }
  return <>
    <header className="keys-heading sdk-heading">
      <div className="page-heading"><h1>SDKs &amp; libraries</h1><p>Explore client libraries and developer tools for integrating with PesaGuard.</p></div>
      <div className="inline sdk-header-actions">
        <ResourceLink className="secondary" resource="sdks"><BookOpen size={15}/> View documentation</ResourceLink>
        <a className="primary" href={integrationSource} target="_blank" rel="noopener noreferrer"><span className="sdk-github-tile"><SDKLogo brand="github" placement="tab" decorative/></span> GitHub repositories <ExternalLink size={14}/></a>
      </div>
    </header>
    <Section title="Client libraries" description="Choose a language to explore the sample SDK catalog. Packages, versions and classifications are illustrative, not verified releases.">
      <div className="sdk-toolbar">
        <label className="sdk-search"><Search size={16} aria-hidden="true"/><span className="sr-only">Search libraries</span>
          <input type="search" placeholder="Search libraries…" aria-label="Search libraries" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <div className="pg-tab-list sdk-catalog-filters" role="group" aria-label="Library classification">
          {filters.map(([value,label])=><button key={value} type="button" data-state={value===filter?"active":"inactive"} aria-pressed={value===filter} onClick={()=>setFilter(value)}>{label}</button>)}
        </div>
        <label className="sdk-language">Language <select aria-label="Filter by language" value={language} onChange={e=>setLanguage(e.target.value as Brand|"all")}>
          <option value="all">All languages</option>{[...new Set(sdks.flatMap(row=>row.languages))].map(brand=><option key={brand} value={brand}>{brands[brand]}</option>)}
        </select></label>
      </div>
      {query.isPending?<p role="status" className="state">Loading libraries…</p>:query.isError?
        <p role="alert" className="state">The catalog couldn’t load. <button type="button" className="text-link" onClick={()=>void query.refetch()}>Retry</button></p>:
      !visible.length?<div className="state"><p>No libraries match those filters.</p><button type="button" className="text-link" onClick={()=>{setSearch("");setFilter("all");setLanguage("all");}}>Clear filters</button></div>:
      <div className="sdk-grid">{visible.map(sdk=><article className="sdk-card" key={sdk.id}>
        <div className="sdk-card-header">
          <div className="sdk-card-logos"><SDKLogo brand={sdk.logo} placement="card"/>
            {sdk.languages.filter(brand=>brand!==sdk.logo).map(brand=><SDKLogo brand={brand} placement="card" key={brand}/>)}</div>
          <div><h3>{sdk.name}</h3><span className="pill sdk-classification">{sdk.classification} · sample</span></div>
        </div>
        <p className="muted">{sdk.description}</p>
        <div className="sdk-package">
          {sdk.manager&&<SDKLogo brand={sdk.manager} placement="package"/>}
          <code>{sdk.packageName}</code><span className="pill">{sdk.version}</span>
        </div>
        <div className="sdk-install">
          <pre tabIndex={0}><code>{sdk.manager==="maven"?"Maven dependency · see details":sdk.install}</code></pre>
          <button type="button" className="icon-button sdk-copy" aria-label={`Copy ${sdk.name} sample install command`}
            onClick={()=>void copy(sdk.install,"Sample installation command copied.")}><Copy size={15}/></button>
        </div>
        <div className="sdk-card-footer">
          <button className="secondary" type="button" onClick={e=>open({kind:"sdk",sdk},e.currentTarget)} aria-label={`View ${sdk.name} details`}>View details</button>
          <ResourceLink className="text-link" resource="sdks">Docs</ResourceLink>
          {sdk.repository?<a className="text-link" href={sdk.repository}>GitHub</a>:<span className="muted sdk-availability" title="No public SDK repository has been verified">Repo unverified</span>}
        </div>
      </article>)}</div>}
      <p className="muted sdk-footnote">Don’t install a sample package without verifying its publisher and release.</p>
    </Section>
    <Section title="Quick start" description="Make your first sample API request in the language you use.">
      <div className="sdk-quick-grid">
        <div className="sdk-steps">
          {[
            ["Install the SDK","Review the library example and verify the publisher before installing."],
            ["Configure your API key","Use only a test credential in your own development environment."],
            ["Make your first request","Explore the sample transaction response in the playground."],
          ].map(([title,body],i)=><div className="sdk-step" key={title}><span className="step">{i+1}</span><div><strong>{title}</strong><small className="muted">{body}</small></div></div>)}
          <div className="inline sdk-guides"><Link className="text-link" href="/api-keys/">API keys</Link><Link className="text-link" href="/playground/">API playground</Link><Link className="text-link" href="/getting-started/">Integration guide</Link></div>
        </div>
        <div className="sdk-quick-code">
          <Tabs.Root value={example} onValueChange={value=>setExample(value as Language)}>
            <Tabs.List className="pg-tab-list sdk-language-tabs" aria-label="Quick-start languages">{languages.map(lang=>
              <Tabs.Trigger key={lang.id} value={lang.id}>{"logo" in lang?<SDKLogo brand={lang.logo} placement="tab" decorative/>:<Terminal size={16} aria-hidden="true"/>}{lang.name}</Tabs.Trigger>)}</Tabs.List>
            {languages.map(lang=><Tabs.Content key={lang.id} value={lang.id}>
              <CodeBlock key={lang.id+env} value={codeExample(quick.id,env)} filename={quick.file} copy={(value,message)=>void copy(value,message)}/>
            </Tabs.Content>)}
          </Tabs.Root>
          <p className="muted sdk-footnote">{env==="test"?"Test mode examples":"Live mode examples"} · Sample credentials and endpoints only</p>
        </div>
      </div>
    </Section>
    <Section id="developer-tools" title="Developer tools" description="Open a reference, download a sample, or follow a guide.">
      <div className="sdk-tools-grid">
        {toolGroups.map((group,index)=><section className="sdk-tool-group" aria-labelledby={`sdk-tools-group-${index}`} key={group.title}>
          <header><h3 id={`sdk-tools-group-${index}`}>{group.title}</h3><p className="muted">{group.description}</p></header>
          <ul className="sdk-tool-list">
            {group.items.map(row=>{
              const details=<>
                <span className="sdk-tool-icon">{"brand" in row?<SDKLogo brand={row.brand} placement="tool"/>:<row.icon size={19} aria-hidden="true"/>}</span>
                <span className="sdk-tool-copy">
                  <span className="sdk-tool-name">{row.name}{"tool" in row&&<span className="pill">Sample JSON</span>}</span>
                  <span className="muted">{row.description}</span>
                </span>
                <ArrowRight className="sdk-tool-arrow" size={16} aria-hidden="true"/>
              </>;
              return <li key={row.name}>
                {"tool" in row?<button className="sdk-tool-target" type="button" aria-label={row.action} onClick={e=>open({kind:"tool",tool:row.tool},e.currentTarget)}>{details}</button>:
                <PortalLink className="sdk-tool-target" href={row.href} aria-label={row.action}>{details}</PortalLink>}
              </li>;
            })}
          </ul>
        </section>)}
      </div>
    </Section>

    <Dialog.Root open={!!view} onOpenChange={open=>{if(!open)setView(null);}}>
      <Dialog.Portal><Dialog.Overlay className="overlay"/>
        <Dialog.Content className={`dialog ${activeSdk?"dialog-detail sdk-drawer":""}`} onCloseAutoFocus={event=>{event.preventDefault();trigger.current?.focus();}}>
          <div className="card-head">
            <div className="sdk-drawer-heading">
              {activeSdk&&<SDKLogo brand={activeSdk.logo} placement="drawer"/>}
              {tool&&<SDKLogo brand={tool} placement="tool"/>}
              <div><Dialog.Title>{activeSdk?.name??(tool?names[tool]:"Details")}</Dialog.Title>
                {activeSdk&&<span className="pill sdk-classification">{activeSdk.classification} · sample</span>}</div>
            </div>
            <Dialog.Close type="button" className="icon-button sdk-copy" aria-label="Close details"><X size={17}/></Dialog.Close>
          </div>
          <Dialog.Description className="muted">{activeSdk?.description??"Illustrative data only. This is not a published PesaGuard artifact."}</Dialog.Description>
          {activeSdk&&sampleLanguage&&<>
            <dl className="hook-facts">
              <div><dt>Package</dt><dd><code>{activeSdk.packageName}</code></dd></div>
              <div><dt>Sample version</dt><dd>{activeSdk.version}</dd></div>
              <div><dt>Supported runtimes</dt><dd>{activeSdk.runtimes}</dd></div>
              <div><dt>Package manager</dt><dd className="inline">{activeSdk.manager&&<SDKLogo brand={activeSdk.manager} placement="package"/>}{activeSdk.managerName}</dd></div>
            </dl>
            <h3>Installation</h3>
            <CodeBlock value={activeSdk.install} filename={activeSdk.manager==="maven"?"pom.xml":"terminal"} copy={(value,message)=>void copy(value,message)}
              message="Sample installation command copied."/>
            <h3>Authentication and transactions</h3>
            <p className="muted">This example authenticates with a placeholder and lists illustrative transactions.</p>
            <CodeBlock value={codeExample(sampleLanguage,env)} filename={languages.find(row=>row.id===sampleLanguage)?.file??"sample"} copy={(value,message)=>void copy(value,message)}/>
            <h3>Reconciliation example</h3>
            <CodeBlock value={codeExample(sampleLanguage,env,"/api/v1/reconciliations")} filename="reconciliation example" copy={(value,message)=>void copy(value,message)}/>
            <h3>Webhook verification</h3>
            <CodeBlock value={"raw = read_unmodified_request_body()\nverify_with_provider_signature_contract(raw, request_headers, signing_secret)\nreject_invalid_or_replayed_events()"} filename="illustrative pseudocode" copy={(value,message)=>void copy(value,message)}/>
            <p className="muted">Use the documented signature format for your actual integration. This example does not define that format.</p>
            <h3>Release history</h3><p><strong>{activeSdk.release.version}</strong> · {activeSdk.release.notes}</p>
            <div className="inline"><ResourceLink className="secondary" resource="sdks">Developer documentation</ResourceLink>
              {activeSdk.repository?<a className="text-link" href={activeSdk.repository}><SDKLogo brand="github" placement="tab" decorative/> Repository</a>:<span className="muted">SDK repository not verified.</span>}</div>
          </>}
          {tool&&<>
            <CodeBlock value={JSON.stringify(toolExamples[tool],null,2)} filename={toolFile[tool]} copy={(value,message)=>void copy(value,message)}/>
            <div className="sdk-tool-dialog-actions">
              <button type="button" className="secondary" onClick={()=>downloadTool(tool)}><Download size={15} aria-hidden="true"/> Download sample JSON</button>
            </div>
          </>}
          <NotificationSlot/>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
