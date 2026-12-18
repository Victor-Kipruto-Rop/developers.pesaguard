"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRight,ExternalLink,Search,X } from "lucide-react";
import { useEffect,useMemo,useRef,useState } from "react";
import { type Context } from "../lib/navigation";
import { matches,safeTerm,shellIndex,shellRecords,type Result } from "../lib/shell-search";
import { type Project } from "../lib/settings-preview";
import { resources,resourceAnchorProps } from "../lib/resources";
import { NotificationSlot } from "./notifications";

type History={pages:string[];searched:string[]};
const blank:History={pages:[],searched:[]};
const historyKey=(c:Context)=>"pesaguard.preview.nav:"+c.workspaceId+":"+c.actorId+":"+c.projectId+":"+c.environment;
function history(c:Context):History{
 try{
  const x=JSON.parse(sessionStorage.getItem(historyKey(c))??"null");
  return {pages:Array.isArray(x?.pages)?x.pages.filter((y:unknown)=>typeof y==="string").slice(0,6):[],searched:Array.isArray(x?.searched)?x.searched.filter((y:unknown)=>typeof y==="string").slice(0,6):[]};
 }catch{return blank;}
}
function save(c:Context,h:History){try{sessionStorage.setItem(historyKey(c),JSON.stringify(h));}catch{/* history is optional */}}
const prepend=(id:string,ids:string[])=>[id,...ids.filter(x=>x!==id)].slice(0,5);
export function rememberPage(c:Context,id:string){const old=history(c);save(c,{...old,pages:prepend(id,old.pages)});}
function mark(label:string,term:string){
 const needle=term.toLowerCase(),i=label.toLowerCase().indexOf(needle);
 return !needle||i<0?label:<>{label.slice(0,i)}<mark>{label.slice(i,i+needle.length)}</mark>{label.slice(i+needle.length)}</>;
}

export function CommandPalette({open,setOpen,context,projects,choose,restore,shortcut}:{open:boolean;setOpen:(v:boolean)=>void;context:Context|undefined;projects:Project[];choose:(r:Result)=>void;restore:()=>void;shortcut:string}){
 const [input,setInput]=useState(""),[cursor,setCursor]=useState(0),[remote,setRemote]=useState<{key:string;term:string;rows:Result[];error:boolean}|null>(null);
 const [recents,setRecents]=useState<History>(blank);
 const scroll=useRef<HTMLDivElement>(null),inputRef=useRef<HTMLInputElement>(null);
 const term=safeTerm(input);
 const key=context?historyKey(context):"";
 const catalog=useMemo(()=>context?shellIndex(context,projects):null,[context,projects]);
 useEffect(()=>{if(open&&context)setRecents(history(context));if(!open){setInput("");setRemote(null);setCursor(0);}},[open,key]);
 useEffect(()=>{
  if(!open||!context||term.length<2)return;
  const abort=new AbortController();
  const timer=window.setTimeout(()=>{
   void shellRecords(context,term,abort.signal).then(result=>{
    if(!abort.signal.aborted)setRemote({key,term,rows:result,error:false});
   },()=>{if(!abort.signal.aborted)setRemote({key,term,rows:[],error:true});});
  },200);
  return()=>{clearTimeout(timer);abort.abort();};
 },[open,key,term,context]);
 const pending=!!context&&term.length>=2&&(remote?.key!==key||remote.term!==term);
 const results=useMemo(()=>{
  if(!catalog)return [];
  const {entries,actions}=catalog;
  if(term)return [...entries,...actions].filter(r=>matches(term,r.label,r.detail,r.group)).slice(0,24).concat(!pending&&term.length>=2?remote?.rows??[]:[]);
  const recent=recents.searched.flatMap(id=>{const item=[...entries,...actions].find(x=>x.id===id);return item?[{...item,group:"Recent searches"}]:[];});
  const visited=recents.pages.flatMap(id=>{const item=entries.find(x=>x.id===id);return item?[{...item,group:"Recently visited"}]:[];});
  return [...actions,...recent,...visited];
 },[catalog,term,pending,remote,recents]);
 const groups=Array.from(new Set(results.map(r=>r.group)));
 const ordered=groups.flatMap(g=>results.filter(row=>row.group===g));
 const active=Math.min(cursor,Math.max(0,ordered.length-1));
 useEffect(()=>{scroll.current?.querySelector("[data-current=true]")?.scrollIntoView({block:"nearest"});},[active,term]);
 function remember(r:Result){
  // Store known navigation IDs only; user queries and record names are never persisted.
  if(context&&term&&catalog&&[...catalog.entries,...catalog.actions].some(x=>x.id===r.id&&x.destination.type!=="project")){
   const prev=history(context);save(context,{...prev,searched:prepend(r.id,prev.searched)});
  }
 }
 function run(r:Result){
  remember(r);
  if(r.destination.type==="external"){window.open(resources[r.destination.resource],"_blank","noopener,noreferrer");setOpen(false);}
  else choose(r);
 }
 return <Dialog.Root open={open} onOpenChange={setOpen}>
 <Dialog.Portal><Dialog.Overlay className="overlay sh-overlay"/><Dialog.Content className="dialog sh-palette" onOpenAutoFocus={e=>{e.preventDefault();inputRef.current?.focus();}}
 onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
 <Dialog.Title className="sr-only">Search workspace</Dialog.Title>
 <Dialog.Description className="sr-only">Search this project, environment, dashboard pages and documentation.</Dialog.Description>
 <div className="sh-palette-head"><Search size={20}/><input ref={inputRef} aria-label="Search pages" aria-controls="sh-search-results" placeholder="Search anything…" autoComplete="off" spellCheck={false} value={input} onChange={e=>{setInput(e.target.value.slice(0,90));setCursor(0);}}
 onKeyDown={e=>{
  if(e.nativeEvent.isComposing)return;
  if((e.key==="ArrowDown"||e.key==="ArrowUp")&&ordered.length){e.preventDefault();setCursor((active+(e.key==="ArrowDown"?1:-1)+ordered.length)%ordered.length);}
  if(e.key==="Enter"&&ordered[active]){e.preventDefault();run(ordered[active]);}
 }}/>
 <Dialog.Close className="sh-icon" aria-label="Close search"><X size={17}/></Dialog.Close></div>
 <div className="sh-palette-results" id="sh-search-results" ref={scroll}>
 {!context?<p className="sh-muted" role="status">Loading workspace…</p>:null}
 {groups.map((group)=><section key={group} aria-label={group}><h3>{group}</h3>
 {ordered.map((r,i)=>{if(r.group!==group)return null;
  const content=<><span><strong>{mark(r.label,term)}</strong>{r.detail&&<small>{r.detail}</small>}</span>{r.destination.type==="external"?<ExternalLink size={14}/>:<ArrowRight size={15}/>}</>;
  return r.destination.type==="external"?<a key={r.id} href={resources[r.destination.resource]} {...resourceAnchorProps} data-current={i===active} onMouseMove={()=>setCursor(i)} onClick={()=>{remember(r);setOpen(false);}}>{content}</a>:
  <button key={r.id} type="button" data-current={i===active} onMouseMove={()=>setCursor(i)} onClick={()=>run(r)}>{content}</button>;
 })}</section>)}
 {pending&&<p className="sh-muted" role="status">Searching this project…</p>}
 {!pending&&remote?.error&&remote.term===term&&remote.key===key&&<p className="sh-muted" role="status">Some sample results could not load. Try another query.</p>}
 {!pending&&context&&!ordered.length&&<p className="sh-muted" role="status">No results found.</p>}</div>
 <footer><span><kbd>↑</kbd><kbd>↓</kbd> Navigate <kbd>↵</kbd> Open</span><span><kbd>Esc</kbd> Close{shortcut?" · "+shortcut:""}</span></footer>
 <NotificationSlot/></Dialog.Content></Dialog.Portal></Dialog.Root>;
}
