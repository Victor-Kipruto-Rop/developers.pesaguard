"use client";
import { useRef, useState } from "react";
import { Boxes, Radio } from "lucide-react";
import { demoEventIds, sampleGroups, unverifiedGroups, type DemoEvent } from "../lib/webhook-catalog";

export function SubscriptionPicker({value,onChange}:{value:string[];onChange:(value:string[])=>void}) {
  const [search,setSearch]=useState("");
  const [selectedOnly,setSelectedOnly]=useState(false);
  const [expanded,setExpanded]=useState<string[]>(sampleGroups.map(group=>group.name));
  const select=(ids:string[],enabled:boolean)=>onChange(enabled?[...new Set([...value,...ids])]:value.filter(id=>!ids.includes(id)));
  const needle=search.trim().toLowerCase();
  return <fieldset className="webhook-picker">
    <legend>Event subscriptions</legend>
    <label>Search events<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Event name or identifier"/></label>
    <div className="inline hook-picker-controls">
      <button type="button" className="text-link" onClick={()=>onChange([...demoEventIds])}>Select all events</button>
      <button type="button" className="text-link" onClick={()=>onChange([])}>Clear selection</button>
      <button type="button" className="text-link" onClick={()=>setExpanded(sampleGroups.map(group=>group.name))}>Expand all</button>
      <button type="button" className="text-link" onClick={()=>setExpanded([])}>Collapse all</button>
      <label className="hook-check"><input type="checkbox" checked={selectedOnly} onChange={event=>setSelectedOnly(event.target.checked)}/> Show selected only</label>
    </div>
    <p role="status" className="muted">{value.length} of {demoEventIds.length} simulation events selected</p>
    {sampleGroups.every(group=>group.events.every(event=>!matches(event)))&&<p className="muted">No events match these filters.</p>}
    {sampleGroups.map((group,index)=>{
      const rows=group.events.filter(matches);
      if(!rows.length)return null;
      const ids=group.events.map(event=>event.id), count=ids.filter(id=>value.includes(id)).length;
      const open=expanded.includes(group.name), Glyph=index===0?Boxes:Radio;
      return <div className="hook-catalog-group" key={group.name}>
        <div className="hook-catalog-line">
          <button type="button" className="hook-catalog-toggle" aria-expanded={open} onClick={()=>setExpanded(open?expanded.filter(name=>name!==group.name):[...expanded,group.name])}>
            <Glyph size={17} aria-hidden="true"/> <strong>{group.name}</strong><span>{count}/{ids.length} selected</span><span aria-hidden="true">{open?"−":"+"}</span>
          </button>
          <label className="hook-check hook-group-all"><input type="checkbox" checked={count===ids.length}
            ref={element=>{if(element)element.indeterminate=count>0&&count<ids.length;}}
            onChange={event=>select(ids,event.target.checked)} aria-label={`Select all ${group.name} events`}/> All</label>
        </div>
        {open&&<><p className="muted">{group.description}</p>
          {rows.map(event=><label className="hook-check hook-event-row" key={event.id}>
            <input aria-label={event.id} type="checkbox" checked={value.includes(event.id)} onChange={e=>select([event.id],e.target.checked)}/>
            <span><strong>{event.name}</strong> <code>{event.id}</code><small>{event.description} · v{event.version} · Simulation only</small></span>
          </label>)}
        </>}
      </div>;
    })}
  </fieldset>;
  function matches(event:DemoEvent) {
    return (!selectedOnly||value.includes(event.id))&&`${event.id} ${event.name} ${event.description}`.toLowerCase().includes(needle);
  }
}

export function Catalog({inspect}:{inspect:(event:DemoEvent,opener:HTMLButtonElement)=>void}){
  const [search,setSearch]=useState("");
  const filter=search.trim().toLowerCase();
  const searchRef=useRef<HTMLInputElement>(null);
  const verified=sampleGroups.map(group=>({...group,events:group.events.filter(event=>`${group.name} ${event.name} ${event.id}`.toLowerCase().includes(filter))})).filter(group=>group.events.length);
  const candidates=unverifiedGroups.map(group=>({...group,ids:group.ids.filter(id=>`${group.name} ${id}`.toLowerCase().includes(filter))})).filter(group=>group.ids.length);
  return <section className="panel" aria-label="Event catalog">
    <div className="card-head"><h2>Event catalog</h2></div>
    <p className="muted">Only simulation events can be selected locally. Candidate PesaGuard events are not verified for outbound delivery and aren’t selectable.</p>
    <div className="form hook-catalog-search"><label>Search catalog<input ref={searchRef} type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Category or identifier"/></label></div>
    {!verified.length&&!candidates.length&&<p className="state">No events match your search.</p>}
    {verified.map(group=><details className="hook-catalog-group" key={group.name+(filter?"-search":"")} open={filter?true:undefined}>
      <summary>{group.name} · {group.events.length} simulation events</summary><p className="muted">{group.description}</p>
      {group.events.map(event=><div className="hook-catalog-entry" key={event.id}>
        <button type="button" className="text-link" onClick={e=>inspect(event,e.currentTarget)}>{event.name}</button> <code>{event.id}</code>
        <span className="pill">Simulation only · v{event.version}</span>
        <p className="muted">{event.description}</p>
      </div>)}
    </details>)}
    {candidates.map(group=><details className="hook-catalog-group" key={group.name+(filter?"-search":"")} open={filter?true:undefined}>
      <summary>{group.name} · {group.ids.length} unverified</summary>
      {group.ids.map(id=><div className="hook-catalog-entry" key={id}><code>{id}</code><span className="pill">Not verified</span></div>)}
    </details>)}
  </section>;
}
