"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { Bookmark, Braces, Copy, Play, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { DEFAULT, METHODS, endpointFor, executeMock, initialResponse, requestProblem, sampleCollections, savedDraft, statuses,
  type Collection, type DemoEnvironment, type HistoryItem, type RequestDraft, type ResponseData } from "../lib/playground";
import { draftForChoice, EndpointDocumentation, RequestBuilder, ResponsePanel } from "./playground-panels";
import { NotificationSlot, useNotification } from "./notifications";

const STORAGE="pesaguard-playground-preview-v1";
type Modal={kind:"save"|"new"|"clear"}|{kind:"rename-collection"|"delete-collection";collectionId:string}|
  {kind:"rename-request"|"delete-request";collectionId:string;requestId:string};

export function Playground({initialLive=false,projectId="prj_default"}:{initialLive?:boolean;projectId?:string}) {
  const emptyProject=projectId!=="prj_default";
  const storeKey=emptyProject?STORAGE+":"+projectId+":"+(initialLive?"live":"test"):STORAGE;
  const [draft,setDraft]=useState<RequestDraft>(()=>({...structuredClone(DEFAULT),environment:initialLive?"Production":"Sandbox"}));
  const [response,setResponse]=useState<ResponseData>(initialResponse);
  const [tab,setTab]=useState("request");
  const [busy,setBusy]=useState(false);
  const [fromLog,setFromLog]=useState(false);
  const [hasImportedResponse,setHasImportedResponse]=useState(false);
  const [confirmWrite,setConfirmWrite]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [history,setHistory]=useState<HistoryItem[]>(()=>emptyProject?[]:[{id:"sample-initial",request:structuredClone(DEFAULT),response:initialResponse}]);
  const [collections,setCollections]=useState<Collection[]>(()=>emptyProject?[]:sampleCollections());
  const [modal,setModal]=useState<Modal|null>(null);
  const [name,setName]=useState("");
  const [collection,setCollection]=useState("");
  const [search,setSearch]=useState("");
  const [methodFilter,setMethodFilter]=useState("");
  const [statusFilter,setStatusFilter]=useState("");
  const running=useRef(false);
  const saveOrigin=useRef<HTMLElement|null>(null);
  const notify=useNotification();

  useEffect(()=>{
    try{
      const raw=localStorage.getItem(storeKey);
      if(raw){
        const value=JSON.parse(raw);
        if(Array.isArray(value.history))setHistory(value.history.slice(0,50));
        if(Array.isArray(value.collections))setCollections(value.collections.slice(0,25));
      }
    }catch{/* Preview still works when storage is blocked or unreadable. */}
    const pick=new URLSearchParams(location.search);
    const method=METHODS.find(method=>method===pick.get("method")),path=pick.get("path");
    if(!emptyProject&&pick.get("log")==="1"&&method&&path&&/^\/api\/v1\/(?:transactions(?:\/txn_1024)?|expected-payments|reconciliation|webhooks(?:\/wh_102)?|auth\/session|health)$/.test(path)){
      const params=["limit","page","status"].flatMap(key=>{
        const value=pick.get(key);
        return value&&(/^(?:[1-9]\d{0,2}|reconciled)$/.test(value))?[{id:key,key,value,description:"Copied sample parameter",enabled:true}]:[];
      });
      setDraft({...structuredClone(DEFAULT),method,path,params,bodyMode:"none",body:"",environment:initialLive?"Production":"Sandbox"});
      setFromLog(true);
    }
    setLoaded(true);
  },[]);
  useEffect(()=>{
    if(!loaded)return;
    try{localStorage.setItem(storeKey,JSON.stringify({history,collections}));}
    catch{/* In-memory operation still works. */}
  },[history,collections,loaded]);

  const update=(patch:Partial<RequestDraft>)=>setDraft(previous=>({...previous,...patch}));
  const copy=async(value:string,message="Copied.")=>{
    try{await navigator.clipboard.writeText(value);notify("success",message);}
    catch{notify("warning","Clipboard isn’t available. Select the displayed text to copy it.");}
  };
  async function send(request:RequestDraft) {
    if(running.current)return;
    running.current=true;setBusy(true);
    const problem=requestProblem(request);
    try{
      const result=await executeMock(request);
      setResponse(result);
      setHasImportedResponse(true);
      setHistory(current=>[{id:crypto.randomUUID(),request:savedDraft(request),response:result},...current].slice(0,50));
      if(result.status>=400)notify(result.status===429?"warning":"error",problem||`Simulated ${result.status} ${statuses[result.status]}.`);
      else notify("success",`Simulated ${result.status} ${statuses[result.status]}. No request was sent.`);
    }catch{notify("error","The sample request could not be simulated.");}
    finally{running.current=false;setBusy(false);}
  }
  function format(){
    try{update({body:JSON.stringify(JSON.parse(draft.body),null,2)});notify("success","JSON formatted.");}
    catch{notify("error","Enter valid JSON before formatting.");}
  }
  function exampleBody(){
    const example=endpointFor(draft.path,draft.method)?.body;
    update({bodyMode:"json",body:JSON.stringify(example??{},null,2)});
  }
  function download(){
    if(response.body===null)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(response.body,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="pesaguard-simulated-response.json";a.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    notify("success","Sample response downloaded.");
  }
  function open(next:Modal) {
    if(document.activeElement instanceof HTMLElement)saveOrigin.current=document.activeElement;
    let value="";
    if(next.kind==="save"){value=endpointFor(draft.path,draft.method)?.title??"Sample request";setCollection(collections[0]?.id??"");}
    if(next.kind==="rename-collection")value=collections.find(row=>row.id===next.collectionId)?.name??"";
    if(next.kind==="rename-request")value=collections.find(row=>row.id===next.collectionId)?.requests.find(row=>row.id===next.requestId)?.name??"";
    setName(value);setModal(next);
  }
  function saveModal(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!modal)return;
    const text=name.trim();
    if(["save","new","rename-collection","rename-request"].includes(modal.kind)&&!text)return;
    switch(modal.kind){
      case "clear":setHistory([]);notify("success","Request history cleared.");break;
      case "new":{
        if(collections.length>=25){notify("warning","The preview supports up to 25 collections.");return;}
        setCollections(rows=>[...rows,{id:crypto.randomUUID(),name:text,requests:[]}]);notify("success","Collection created.");break;
      }
      case "save":{
        if(!collections.some(row=>row.id===collection)){notify("warning","Create or select a collection first.");return;}
        if((collections.find(row=>row.id===collection)?.requests.length??0)>=30){notify("warning","This preview collection is full.");return;}
        if(requestProblem(draft)){notify("error",requestProblem(draft));return;}
        const saved={id:crypto.randomUUID(),name:text,request:savedDraft(draft)};
        setCollections(rows=>rows.map(row=>row.id===collection?{...row,requests:[...row.requests,saved]}:row));
        notify("success","Sample request saved.");break;
      }
      case "rename-collection":setCollections(rows=>rows.map(row=>row.id===modal.collectionId?{...row,name:text}:row));notify("success","Collection renamed.");break;
      case "delete-collection":setCollections(rows=>rows.filter(row=>row.id!==modal.collectionId));notify("success","Collection deleted.");break;
      case "rename-request":setCollections(rows=>rows.map(row=>row.id===modal.collectionId?{...row,requests:row.requests.map(item=>item.id===modal.requestId?{...item,name:text}:item)}:row));notify("success","Request renamed.");break;
      case "delete-request":setCollections(rows=>rows.map(row=>row.id===modal.collectionId?{...row,requests:row.requests.filter(item=>item.id!==modal.requestId)}:row));notify("success","Saved request deleted.");break;
    }
    setModal(null);
  }
  function openRequest(request:RequestDraft,result?:ResponseData){
    setDraft(structuredClone(request));if(result){setResponse(result);setHasImportedResponse(true);}setTab("request");
  }
  function duplicate(collectionId:string,requestId:string) {
    const col=collections.find(row=>row.id===collectionId),request=col?.requests.find(row=>row.id===requestId);
    if(!request||!col)return;
    if(col.requests.length>=30){notify("warning","This preview collection is full.");return;}
    setCollections(rows=>rows.map(row=>row.id===col.id?{...row,requests:[...row.requests,{...request,id:crypto.randomUUID(),name:`${request.name} copy`.slice(0,80)}]}:row));
    notify("success","Sample request duplicated.");
  }
  const list=history.filter(item=>(!methodFilter||item.request.method===methodFilter)&&(!statusFilter||String(item.response.status)===statusFilter)&&
    `${item.request.path} ${item.request.environment}`.toLowerCase().includes(search.trim().toLowerCase()));
  const modalTitle=modal?{save:"Save request",new:"Create collection",clear:"Clear request history",
    "rename-collection":"Rename collection","delete-collection":"Delete collection","rename-request":"Rename saved request","delete-request":"Delete saved request"}[modal.kind]:"Playground";
  const responseView=(fromLog||emptyProject)&&!hasImportedResponse?<section className="panel pg-response" aria-label="Response"><h2>Response</h2>
    <p className="state" role="status">{busy?"Simulating response…":"No response yet. Run the sample request to see a simulated result."}</p></section>:
    <ResponsePanel {...{response,busy,copy,download}}/>;
  const destructive=modal?.kind==="clear"||modal?.kind.startsWith("delete");

  return <>
    <header className="pg-titlebar">
      <div className="pg-title">
        <span className="pg-title-icon"><Braces size={24} aria-hidden="true"/></span>
        <div><h1>API Playground</h1><p>Explore PesaGuard API examples with simulated requests and responses.</p></div>
      </div>
      <div className="pg-title-controls">
        <label>Environment <span className="pg-environment"><i aria-hidden="true"/><select aria-label="Environment" value={draft.environment}
          onChange={e=>{const environment=e.target.value as DemoEnvironment;update({environment});notify("info",`${environment} simulation selected. No requests go to a live API.`);}}>
          <option value="Sandbox">Sandbox</option><option value="Production">Production (simulation)</option>
        </select></span></label>
        <button type="button" className="secondary" onClick={()=>open({kind:"save"})}><Bookmark size={16}/> Save request</button>
      </div>
    </header>
    {fromLog&&<p className="state">Loaded from a sample log. Only the method, route, and safe parameters were copied. Nothing is sent to a live API.</p>}
    <Dialog.Root open={confirmWrite} onOpenChange={setConfirmWrite}><Dialog.Portal><Dialog.Overlay className="overlay"/>
      <Dialog.Content className="dialog rl-confirm"><Dialog.Title>Simulate a write request?</Dialog.Title>
        <Dialog.Description className="muted">This method would modify data in a real integration. The playground only simulates it and sends nothing to a live API.</Dialog.Description>
        <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close>
          <button className="primary" type="button" onClick={()=>{setConfirmWrite(false);void send(draft);}}>Run simulation</button></div>
        <NotificationSlot/>
      </Dialog.Content></Dialog.Portal></Dialog.Root>
    <div className="pg-layout">
      <Tabs.Root value={tab} onValueChange={setTab} className="pg-workspace">
        <Tabs.List className="pg-tab-list pg-main-tabs" aria-label="Playground views">
          <Tabs.Trigger value="request">Request</Tabs.Trigger><Tabs.Trigger value="response">Response</Tabs.Trigger>
          <Tabs.Trigger value="history">History</Tabs.Trigger><Tabs.Trigger value="collections">Collections</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="request" className="pg-view">
          <RequestBuilder {...{draft,update,busy,format}} example={exampleBody}
            pick={value=>{const choice=draftForChoice(value,draft);if(choice)setDraft(choice);}}
            run={event=>{event.preventDefault();if(fromLog&&["POST","PUT","PATCH","DELETE"].includes(draft.method))setConfirmWrite(true);else void send(draft);}}/>
          {responseView}
        </Tabs.Content>
        <Tabs.Content value="response" className="pg-view">{responseView}</Tabs.Content>
        <Tabs.Content value="history" className="pg-view">
          <section className="panel" aria-label="Request history">
            <div className="card-head"><h2>Request history</h2><button type="button" className="secondary" disabled={!history.length} onClick={()=>open({kind:"clear"})}>Clear history</button></div>
            <div className="pg-request-options">
              <label>Search history<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
              <label>Filter method<select value={methodFilter} onChange={e=>setMethodFilter(e.target.value)}><option value="">All methods</option>{METHODS.map(method=><option key={method}>{method}</option>)}</select></label>
              <label>Filter status<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">All statuses</option>{Object.entries(statuses).map(([status,label])=><option key={status} value={status}>{status} {label}</option>)}</select></label>
            </div>
            {list.length?<div className="table-scroll" role="region" aria-label="Recorded requests" tabIndex={0}><table className="pg-history-table">
              <thead><tr>{["Method","Endpoint","Status","Time","Environment","Executed (UTC)","Actions"].map(title=><th scope="col" key={title}>{title}</th>)}</tr></thead>
              <tbody>{list.map(item=><tr key={item.id}><td>{item.request.method}</td><td><code>{item.request.path}</code></td>
                <td>{item.response.status}</td><td>{item.response.latency} ms</td><td>{item.request.environment}</td><td>{new Date(item.response.at).toISOString().replace("T"," ").slice(0,19)}</td>
                <td><div className="inline"><button type="button" className="text-link" onClick={()=>openRequest(item.request,item.response)}>Open</button>
                  <button type="button" className="text-link" disabled={busy} onClick={()=>{openRequest(item.request,item.response);void send(item.request);}}><Play size={14}/> Resend</button>
                  <button type="button" className="icon-button pg-icon" aria-label={`Delete history entry ${item.request.path}`} onClick={()=>{setHistory(rows=>rows.filter(row=>row.id!==item.id));notify("success","History entry deleted.");}}><Trash2 size={15}/></button></div></td>
              </tr>)}</tbody>
            </table></div>:<p className="state">{history.length?"No entries match these filters.":"No requests in history."}</p>}
          </section>
        </Tabs.Content>
        <Tabs.Content value="collections" className="pg-view">
          <section className="panel" aria-label="Request collections">
            <div className="card-head"><h2>Collections</h2><button type="button" className="secondary" onClick={()=>open({kind:"new"})}><Plus size={15}/> New collection</button></div>
            {!collections.length&&<p className="state">Create a collection to save sample requests.</p>}
            {collections.map(col=><details key={col.id} className="pg-collection">
              <summary>{col.name} <span className="muted">· {col.requests.length}</span></summary>
              <div className="inline">
                <button type="button" className="text-link" onClick={()=>open({kind:"rename-collection",collectionId:col.id})}>Rename collection</button>
                <button type="button" className="text-link" onClick={()=>open({kind:"delete-collection",collectionId:col.id})}>Delete collection</button>
              </div>
              {col.requests.map(item=><div key={item.id} className="pg-saved-row">
                <button type="button" className="text-link" onClick={()=>openRequest(item.request)}>{item.name}</button>
                <code>{item.request.method} {item.request.path}</code>
                <div className="inline">
                  <button type="button" className="text-link" onClick={()=>open({kind:"rename-request",collectionId:col.id,requestId:item.id})}>Rename</button>
                  <button type="button" className="text-link" onClick={()=>duplicate(col.id,item.id)}><Copy size={14}/> Duplicate</button>
                  <button type="button" className="text-link" onClick={()=>open({kind:"delete-request",collectionId:col.id,requestId:item.id})}>Delete</button>
                </div>
              </div>)}
            </details>)}
          </section>
        </Tabs.Content>
      </Tabs.Root>
      <EndpointDocumentation {...{draft,copy}}/>
    </div>
    <Dialog.Root open={!!modal} onOpenChange={open=>{if(!open)setModal(null);}}>
      <Dialog.Portal><Dialog.Overlay className="overlay"/>
        <Dialog.Content className="dialog" onCloseAutoFocus={event=>{
          event.preventDefault();if(saveOrigin.current?.isConnected)saveOrigin.current.focus();
        }}>
          <div className="card-head"><Dialog.Title>{modalTitle}</Dialog.Title><Dialog.Close type="button" className="icon-button" aria-label="Close dialog"><X size={17}/></Dialog.Close></div>
          <Dialog.Description className="muted">{destructive?"This removes local sample data. It cannot be undone.":"Saved on this browser only. Raw bodies and recognized credential fields aren’t retained."}</Dialog.Description>
          <form className="form" onSubmit={saveModal}>
            {!destructive&&<label>{modal?.kind==="new"||modal?.kind==="rename-collection"?"Collection name":"Request name"}<input autoFocus required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>}
            {modal?.kind==="save"&&<label>Collection<select required value={collection} onChange={e=>setCollection(e.target.value)}>
              <option value="">Choose a collection</option>{collections.map(col=><option key={col.id} value={col.id}>{col.name}</option>)}
            </select></label>}
            <div className="inline"><Dialog.Close type="button" className="secondary">Cancel</Dialog.Close>
              <button type="submit" className={destructive?"primary key-danger":"primary"}>{destructive?"Confirm":"Save"}</button></div>
          </form>
          <NotificationSlot/>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
