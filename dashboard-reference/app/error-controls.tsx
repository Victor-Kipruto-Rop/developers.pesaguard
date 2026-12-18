"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useQuery } from "@tanstack/react-query";
import { Check,ChevronDown,Download,Search,X } from "lucide-react";
import { useMemo,useRef,useState } from "react";
import {categories,codes,exportRows,keys,levels,methods,serialize,states,statuses,windowFor,type ErrorQuery,type ExportFormat,type ExportSet,type Filters} from "../lib/error-monitor";
import { ANCHOR,categories as domains,dates,statusText } from "../lib/request-logs";
import { dateInput,num } from "./request-log-controls";
import { saveLogFile } from "./request-log-detail";
import { NotificationSlot,useNotification } from "./notifications";

export function ErrorDates({values,set,custom=false}:{values:Filters;set:(p:Partial<Filters>)=>void;custom?:boolean}){
 return <><label>Date range<select aria-label="Date range" value={values.date} onChange={e=>set(e.target.value==="custom"?
   {date:"custom",from:values.from||dateInput(ANCHOR-6*86400000),to:values.to||dateInput(ANCHOR),bucket:""}:{date:e.target.value,from:"",to:"",bucket:""})}>
  {Object.entries(dates).map(([key,label])=><option key={key} value={key}>{label}</option>)}
 </select></label>{custom&&<CustomErrors values={values} set={set}/>}</>;
}
export function CustomErrors({values,set}:{values:Filters;set:(p:Partial<Filters>)=>void}){
 return values.date==="custom"?<div className="rl-range">
  <label>From (UTC)<input type="date" required value={values.from} onChange={e=>set({from:e.target.value,bucket:""})}/></label>
  <label>Through (UTC)<input type="date" required min={values.from||undefined} value={values.to} onChange={e=>set({to:e.target.value,bucket:""})}/></label>
 </div>:null;
}
type Option=[string,string];
const toOptions=(list:readonly string[]):Option[]=>list.map(v=>[v,v]);
export function FilterPick({title,value,options,onChange,searchable=false}:{title:string;value:string;options:Option[];onChange:(v:string)=>void;searchable?:boolean}){
 const host=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null), [term,setTerm]=useState("");
 const chosen=value?value.split(","):[],list=options.filter(([id,label])=>`${id} ${label}`.toLowerCase().includes(term.trim().toLowerCase()));
 return <div className="err-pick" ref={host}><span>{title}</span>
  <Dropdown.Root modal={false} onOpenChange={v=>{if(!v)setTerm("");else if(searchable)requestAnimationFrame(()=>input.current?.focus());}}>
   <Dropdown.Trigger asChild><button className="secondary ev-type-trigger" aria-label={title} type="button">{chosen.length?chosen.length+" selected":"All"} <ChevronDown size={13}/></button></Dropdown.Trigger>
   <Dropdown.Portal container={host.current}><Dropdown.Content aria-label={title+" options"} className="key-action-menu ev-type-menu err-pick-menu" sideOffset={4} align="start" collisionPadding={10}>
    {searchable&&<label className="rl-search"><Search size={14}/><input ref={input} aria-label={"Search "+title.toLowerCase()} placeholder="Search options" value={term}
     onChange={e=>setTerm(e.target.value)} onKeyDown={e=>{if(!["Escape","Tab","ArrowUp","ArrowDown"].includes(e.key))e.stopPropagation();}}/></label>}
    <div className="ev-type-list">{list.map(([key,label])=><Dropdown.CheckboxItem className="key-action-item" key={key} checked={chosen.includes(key)}
     onSelect={e=>e.preventDefault()} onCheckedChange={v=>onChange((v?[...chosen,key]:chosen.filter(x=>x!==key)).sort().join(","))}>
      <span className="ev-checkbox"><Dropdown.ItemIndicator><Check size={13}/></Dropdown.ItemIndicator></span>{label}</Dropdown.CheckboxItem>)}</div>
    {!list.length&&<p className="state">No matching options.</p>}
   </Dropdown.Content></Dropdown.Portal>
  </Dropdown.Root></div>;
}
export function ErrorFilterGrid({f,set,env}:{f:Filters;set:(p:Partial<Filters>)=>void;env:string}){
 const definitions:[keyof Filters,string,Option[]][]=[
  ["category","Error category",toOptions(categories)],["code","Error code",toOptions(codes)],["http","HTTP status",statuses.map(n=>[String(n),n+" "+statusText(n)])],
  ["level","Severity",toOptions(levels)],["endpoint","API endpoint",toOptions(domains)],["method","HTTP method",toOptions(methods)],["key","API key",toOptions(keys)],
 ];
 return <div className="rl-filter-grid err-filter-grid">
  {definitions.map(([k,title,items])=><FilterPick key={k} title={title} value={f[k]} options={items} searchable={k==="code"} onChange={v=>set({[k]:v})}/>)}
  <label>Issue status<select aria-label="Issue status" value={f.state} onChange={e=>set({state:e.target.value})}><option value="">Active issues</option><option value="all">All issues</option>
   {states.map(s=><option key={s}>{s}</option>)}</select></label>
  <label>Environment<input aria-label="Current environment" readOnly value={env}/></label>
 </div>;
}
const sets:Record<ExportSet,string>={page:"Current page",selected:"Selected issues",all:"All filtered issues",occurrences:"Individual error occurrences",complete:"Complete error report"};
export function ExportErrors({query,ids,initialSet,allowed,close,restore}:{query:ErrorQuery;ids:string[];initialSet?:ExportSet;allowed:boolean;close:()=>void;restore:()=>void}){
 const notify=useNotification(),[filters,setFilters]=useState(query.filters),[set,setSet]=useState<ExportSet>(initialSet??"all"),[format,setFormat]=useState<ExportFormat>("csv");
 const [include,setInclude]=useState(false),[busy,setBusy]=useState(false);
 const opts=useMemo(()=>({...query,filters}),[query,filters]), [a,b]=windowFor(query.scope,filters);
 const report=useQuery({queryKey:["error-export-preview",opts,set,ids,include],queryFn:({signal})=>exportRows(opts,set,ids,include,allowed,signal),enabled:allowed&&a<=b,retry:false});
 const count=report.data?.length??0;
 async function save(){
  if(!allowed||!count||busy||!report.data)return;
  setBusy(true);
  try{
   saveLogFile(serialize(report.data,format),`pesaguard-${query.scope.env}-sample-errors.${format}`,format==="csv"?"text/csv":format==="jsonl"?"application/x-ndjson":"application/json");
   notify("success","Error report exported.");close();
  }catch{notify("error","Unable to export the error report.");}finally{setBusy(false);}
 }
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog rl-export err-modal"
  onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
  <div className="card-head"><Dialog.Title>Export errors</Dialog.Title><Dialog.Close className="icon-button" aria-label="Close export"><X size={18}/></Dialog.Close></div>
  <Dialog.Description className="muted">Uses the active filters and selected scope. Credentials, customer details, request bodies, and private notes are excluded.</Dialog.Description>
  <form className="form" onSubmit={e=>{e.preventDefault();void save();}}>
   <label>Records<select value={set} onChange={e=>setSet(e.target.value as ExportSet)}>{Object.entries(sets).map(([key,label])=><option key={key} value={key} disabled={key==="selected"&&!ids.length}>{label}</option>)}</select></label>
   <label>File format<select value={format} onChange={e=>setFormat(e.target.value as ExportFormat)}><option value="csv">CSV</option><option value="json">JSON</option><option value="jsonl">JSONL</option></select></label>
   <ErrorDates values={filters} set={p=>setFilters({...filters,...p})} custom/>
   <label>Environment<input value={query.scope.env==="test"?"Test mode":"Live mode (sample)"} readOnly/></label>
   <label className="err-check"><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/> Include sanitized error details</label>
   <p role="status">{busy||report.isFetching?"Preparing report…":num(count)+" estimated records"}</p>
   {a>b&&<p role="alert" className="rl-invalid">Select a valid date range.</p>}
   {report.isError&&<p role="alert" className="rl-invalid">Unable to prepare this error report. <button type="button" className="text-link" onClick={()=>void report.refetch()}>Retry</button></p>}
   <div className="inline"><Dialog.Close className="secondary">Cancel</Dialog.Close><button type="submit" disabled={!count||busy||report.isFetching} className="primary"><Download size={15}/> Export errors</button></div>
  </form><NotificationSlot/>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
