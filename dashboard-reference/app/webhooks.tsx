"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Code, Copy, Ellipsis, Pause, Play, Plus, Trash2, Webhook, X } from "lucide-react";
import { useId, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { EVENT_TYPES, mockApi, type Hook } from "../lib/mock-api";
import type { Environment } from "../lib/navigation";
import { NotificationSlot, useNotification } from "./notifications";

const SIZES=[40,80,120] as const;
type View={kind:"add"; source?:Hook}|{kind:"delete"|"detail"; id:string}|{kind:"secret"; value:string}|{kind:"code"};

export function Webhooks({env}:{env:Environment}) {
  const client=useQueryClient();
  const query=useQuery({queryKey:["hooks",env],queryFn:()=>mockApi.hooks(env)});
  const notify=useNotification();
  const [view,setView]=useState<View|null>(null);
  const [url,setUrl]=useState("");
  const [events,setEvents]=useState<string[]>([]);
  const [expanded,setExpanded]=useState(false);
  const [size,setSize]=useState(40);
  const [page,setPage]=useState(1);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const opener=useRef<HTMLButtonElement|null>(null);
  const addButton=useRef<HTMLButtonElement>(null);
  const form=useRef<HTMLFormElement>(null);
  const pickerID=useId();
  const editable=env==="test";
  const rows=query.data??[];
  const pageCount=Math.max(1,Math.ceil(rows.length/size));
  const current=Math.min(page,pageCount);
  const visible=rows.slice((current-1)*size,current*size);
  const selected=view && "id" in view ? rows.find(row=>row.id===view.id) : undefined;

  function open(next:View,button:HTMLButtonElement|null) {
    if(lock.current)return;
    opener.current=button;
    if(next.kind==="add"){
      setUrl(next.source?.url??"");setEvents(next.source?.types??[]);setExpanded(false);
    }
    setView(next);
  }
  const openFrom=(next:View)=>(e:MouseEvent<HTMLButtonElement>)=>open(next,e.currentTarget);

  async function mutate(action:()=>Promise<void>,message:string) {
    if(!editable||lock.current)return;
    lock.current=true;setBusy(true);
    try {await action();notify("success",message);}
    catch(error){notify("error",error instanceof Error?error.message:"Could not update this sample webhook.");}
    finally{lock.current=false;setBusy(false);}
  }
  const refresh=()=>client.invalidateQueries({queryKey:["hooks",env]});
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!url.trim()||!events.length)return;
    void mutate(async()=>{
      const value=await mockApi.addHook(env,url,events);
      await refresh();setPage(1);setView({kind:"secret",value});
    },"Sample webhook added. No request was sent.");
  }
  async function copy(value:string,message:string){
    try{await navigator.clipboard.writeText(value);notify("success",message);}
    catch{notify("warning","Clipboard isn’t available. Select the displayed text to copy it.");}
  }
  const title=view?.kind==="code"?"Webhook example":view?.kind==="detail"?"Webhook details":
    view?.kind==="secret"?"Copy your sample signing secret":view?.kind==="delete"?"Delete webhook":
    view?.kind==="add"&&view.source?"Duplicate webhook":"Add webhook";
  const description=view?.kind==="code"?"An illustrative event payload. No request is sent from this preview.":
    view?.kind==="detail"?"Inspect the selected endpoint and simulated deliveries.":
    view?.kind==="secret"?"Shown once. This sample secret is not a real credential.":
    view?.kind==="delete"?"This removes the sample endpoint from the preview.":view?.kind==="add"&&view.source?
      "Choose a different URL. Event selections were copied, but the signing secret will be new.":"Enter an HTTPS destination and choose its event subscriptions.";
  const example=JSON.stringify({id:"evt_demo",type:"item.created",data:{id:"it_demo"},sample:true},null,2);

  return <>
    <div className="keys-heading hooks-heading">
      <div className="page-heading"><h1>Webhooks</h1></div>
      <div className="inline">
        <button ref={addButton} type="button" className="primary key-create" onClick={openFrom({kind:"add"})} disabled={!editable}><Plus size={15} aria-hidden="true"/> Add webhook</button>
        <button type="button" className="icon-button key-action-trigger" onClick={openFrom({kind:"code"})} aria-label="View webhook example" title="View webhook example"><Code size={18} aria-hidden="true"/></button>
      </div>
    </div>
    <section className="hooks-inventory" aria-label="Webhook endpoints">
      {!editable && <p className="muted">Live mode is read-only in this preview.</p>}
      {query.isError?<p role="alert" className="state">Couldn’t load sample endpoints. <button type="button" className="text-link" onClick={()=>void query.refetch()}>Retry</button></p>:
      query.isPending?<p role="status" className="state">Loading webhooks…</p>:!visible.length?
      <p className="state">No endpoints are registered here.</p>:
      <>
        <div className="table-scroll hooks-scroll" role="region" aria-label="Webhook inventory" tabIndex={0}>
          <table className="hooks-table">
            <thead><tr><th scope="col">Endpoint</th><th scope="col">Status</th><th scope="col">Created</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{visible.map(row=><tr key={row.id}>
              <td><button type="button" className="hook-endpoint" onClick={openFrom({kind:"detail",id:row.id})}>
                <span className="hook-symbol"><Webhook size={17} aria-hidden="true"/></span><span>{row.url}</span>
              </button></td>
              <td><span className={row.status==="Active"?"pill good":"pill"}>{row.status==="Active"?"Enabled":"Disabled"}</span></td>
              <td>{row.created}</td>
              <td>{editable && <HookActions row={row}
                toggle={()=>void mutate(async()=>{await mockApi.setHookEnabled(env,row.id,row.status!=="Active");await refresh();},
                  row.status==="Active"?"Sample endpoint disabled.":"Sample endpoint enabled.")}
                duplicate={button=>open({kind:"add",source:row},button)} remove={button=>open({kind:"delete",id:row.id},button)}/>}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <nav className="key-pagination hook-pagination" aria-label="Webhook pagination">
          <span>Page {current} of {pageCount} · {rows.length} {rows.length===1?"webhook":"webhooks"}</span>
          <Dropdown.Root>
            <Dropdown.Trigger type="button" className="key-page-size" aria-label={`Webhooks per page: ${size}`}>{size} items <ChevronDown size={14} aria-hidden="true"/></Dropdown.Trigger>
            <Dropdown.Portal><Dropdown.Content className="key-action-menu" align="start" sideOffset={4} collisionPadding={8}>
              <Dropdown.RadioGroup value={String(size)} onValueChange={value=>{
                const next=Number(value);
                if(SIZES.some(s=>s===next)){setSize(next);setPage(1);}
              }}>
                {SIZES.map(s=><Dropdown.RadioItem className="key-action-item key-page-option" key={s} value={String(s)}>
                  {s} items <Dropdown.ItemIndicator><Check aria-hidden="true" size={14}/></Dropdown.ItemIndicator>
                </Dropdown.RadioItem>)}
              </Dropdown.RadioGroup>
            </Dropdown.Content></Dropdown.Portal>
          </Dropdown.Root>
          {pageCount>1&&<>
            <button type="button" className="icon-button key-action-trigger" aria-label="Previous page" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button>
            <button type="button" className="icon-button key-action-trigger" aria-label="Next page" disabled={current===pageCount} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button>
          </>}
        </nav>
      </>}
    </section>
    <Dialog.Root open={!!view} onOpenChange={open=>{if(!open&&!lock.current)setView(null);}}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay"/>
        <Dialog.Content className="dialog hook-dialog" onCloseAutoFocus={event=>{
          event.preventDefault();(opener.current?.isConnected?opener.current:addButton.current)?.focus();
        }}>
          <div className="card-head"><Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="Close dialog" disabled={busy}><X size={18}/></Dialog.Close>
          </div>
          <Dialog.Description className={view?.kind==="add"&&!view.source?"sr-only":"muted"}>{description}</Dialog.Description>
          {view?.kind==="add"&&<form ref={form} className="form hook-form" onSubmit={submit} onKeyDown={e=>{
            if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&url.trim()&&events.length&&!busy){e.preventDefault();form.current?.requestSubmit();}
          }}>
            <label>Endpoint URL<input autoFocus type="url" required maxLength={2048} placeholder="https://" value={url} onChange={e=>setUrl(e.target.value)}/></label>
            <div>
              <p className="hook-field-label">Select events to listen for</p>
              <button type="button" className="hook-event-button secondary" aria-expanded={expanded} aria-controls={pickerID}
                aria-label={events.length?`Select events, ${events.length} selected`:"Select events"} onClick={()=>setExpanded(!expanded)}>
                {events.length===EVENT_TYPES.length?"All events":events.length?`${events.length} events selected`:"Select events…"}
                <ChevronDown size={16} aria-hidden="true"/>
              </button>
              {expanded&&<fieldset id={pickerID} className="event-pick hook-event-picker"><legend className="sr-only">Webhook events</legend>
                <div className="inline"><button className="text-link" type="button" onClick={()=>setEvents([...EVENT_TYPES])}>Select all</button>
                  <button className="text-link" type="button" onClick={()=>setEvents([])}>Clear</button></div>
                {EVENT_TYPES.map(event=><label key={event}><input type="checkbox" checked={events.includes(event)}
                  onChange={e=>setEvents(e.target.checked?[...events,event]:events.filter(type=>type!==event))}/><code>{event}</code></label>)}
              </fieldset>}
            </div>
            <div className="inline hook-dialog-buttons">
              <button className="primary" type="submit" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={!events.length||!url.trim()||busy}>
                {busy?"Adding…":"Add"} <kbd aria-hidden="true">Ctrl ↵</kbd>
              </button>
              <Dialog.Close type="button" className="secondary" disabled={busy}>Cancel <kbd aria-hidden="true">Esc</kbd></Dialog.Close>
            </div>
          </form>}
          {view?.kind==="code"&&<><pre className="secret">{example}</pre><button type="button" className="primary"
            onClick={()=>void copy(example,"Sample event copied.")}>Copy example</button></>}
          {view?.kind==="secret"&&<><pre className="secret">{view.value}</pre><div className="inline">
            <button type="button" className="primary" onClick={()=>void copy(view.value,"Sample signing secret copied.")}>Copy secret</button>
            <Dialog.Close className="secondary" type="button">Done</Dialog.Close>
          </div></>}
          {view?.kind==="detail"&&selected&&<>
            <p className="break"><strong>{selected.url}</strong></p>
            <p>{selected.types.map(event=><code className="pill" key={event}>{event}</code>)}</p>
            <p>{selected.attempts} simulated retry attempts</p>
            <button type="button" className="secondary" disabled={!editable||busy||selected.status!=="Active"}
              onClick={()=>void mutate(async()=>{await mockApi.retry(env,selected.id);await refresh();},"Sample retry recorded. No request was sent.")}>Retry delivery</button>
          </>}
          {view?.kind==="delete"&&selected&&<>
            <p className="break"><strong>{selected.url}</strong></p>
            <div className="inline hook-dialog-buttons">
              <button type="button" className="primary key-danger" disabled={busy} onClick={()=>void mutate(async()=>{
                await mockApi.deleteHook(env,selected.id);await refresh();
                setPage(Math.min(current,Math.max(1,Math.ceil((rows.length-1)/size))));setView(null);
              },"Sample webhook deleted.")}>Delete webhook</button>
              <Dialog.Close type="button" className="secondary" disabled={busy}>Cancel</Dialog.Close>
            </div>
          </>}
          <NotificationSlot/>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}

function HookActions({row,toggle,duplicate,remove}:{row:Hook;toggle:()=>void;
  duplicate:(button:HTMLButtonElement|null)=>void;remove:(button:HTMLButtonElement|null)=>void}){
  const button=useRef<HTMLButtonElement>(null);
  const opensDialog=useRef(false);
  return <Dropdown.Root onOpenChange={open=>{if(open)opensDialog.current=false;}}>
    <Dropdown.Trigger ref={button} type="button" className="icon-button key-action-trigger" aria-label={`Actions for ${row.url}`}><Ellipsis size={16} aria-hidden="true"/></Dropdown.Trigger>
    <Dropdown.Portal><Dropdown.Content className="key-action-menu" align="end" sideOffset={6} collisionPadding={8}
      onCloseAutoFocus={event=>{if(opensDialog.current)event.preventDefault();}}>
      <Dropdown.Item className="key-action-item" onSelect={toggle}>{row.status==="Active"?
        <><Pause size={15} aria-hidden="true"/>Disable endpoint</>:<><Play size={15} aria-hidden="true"/>Enable endpoint</>}</Dropdown.Item>
      <Dropdown.Item className="key-action-item" onSelect={()=>{opensDialog.current=true;duplicate(button.current);}}><Copy size={15} aria-hidden="true"/>Duplicate webhook</Dropdown.Item>
      <Dropdown.Separator className="hook-menu-divider"/>
      <Dropdown.Item className="key-action-item key-action-delete" onSelect={()=>{opensDialog.current=true;remove(button.current);}}><Trash2 size={15} aria-hidden="true"/>Delete webhook</Dropdown.Item>
    </Dropdown.Content></Dropdown.Portal>
  </Dropdown.Root>;
}
