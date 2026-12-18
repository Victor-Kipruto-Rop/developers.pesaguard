import { useEffect, useRef, useState } from "react";
import { BookOpen, Search, X } from "lucide-react";

export type EventType = {
  name: string;
  description: string;
  category: string;
  version: number;
  schema?: string;
  lifecycle: string;
};

export function isCatalogResponse(value: unknown): value is EventType[] {
  return Array.isArray(value) && value.every(item => item != null &&
    typeof item.name === "string" && !!item.name.trim() &&
    typeof item.description === "string" && typeof item.category === "string" &&
    typeof item.lifecycle === "string" && Number.isInteger(item.version) && item.version > 0 &&
    (item.schema === undefined || typeof item.schema === "string"));
}

function label(category: string) {
  return category.replace(/[_-]+/g, " ").toLowerCase().replace(/^./, char => char.toUpperCase()) || "Uncategorized";
}

function EventDetails({ event, onClose }: { event: EventType; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="webhooks-dialog webhook-catalog-dialog" aria-labelledby="webhook-event-title" onClose={onClose}>
    <div className="webhooks-dialog-heading">
      <div><h2 id="webhook-event-title">Event details</h2><code>{event.name}</code></div>
      <button type="button" className="webhooks-dialog-close" aria-label="Close event details" onClick={() => dialog.current?.close()}><X size={18}/></button>
    </div>
    <p>{event.description}</p>
    <p className="field-help">{label(event.category)} · Version {event.version} · {label(event.lifecycle)}</p>
    <h3>Registry payload schema</h3>
    {event.schema ? <pre tabIndex={0} aria-label="Registry payload schema">{event.schema}</pre> :
      <p className="field-help">The API did not return a payload schema for this event.</p>}
    <p className="field-help">A registry entry does not confirm outbound delivery or availability in a particular environment.</p>
  </dialog>;
}

export function WebhookCatalog({ events, loading, unavailable, retry }: {
  events:EventType[]; loading:boolean; unavailable:boolean; retry:()=>void;
}) {
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<EventType|null>(null);
  const term=search.trim().toLowerCase();
  const groups=new Map<string,EventType[]>();
  for(const event of events){
    if(term && ![event.name,event.category,event.description].some(value=>value.toLowerCase().includes(term))) continue;
    const group=groups.get(event.category)??[];
    group.push(event); groups.set(event.category,group);
  }
  const matchCount=Array.from(groups.values()).reduce((sum,events)=>sum+events.length,0);
  return <section className="panel webhooks-panel" aria-labelledby="webhook-catalog-title">
    <div className="webhooks-section-heading"><div>
      <h2 id="webhook-catalog-title">Event catalog</h2>
      <p>Browse versioned event definitions returned by the Developer API. Registered does not mean verified for outbound delivery.</p>
    </div><BookOpen size={18} aria-hidden="true"/></div>
    {loading ? <p className="workflow-hint" role="status">Loading event definitions…</p> : unavailable ?
      <p className="workflow-error" role="alert">The event registry could not be loaded. <button className="text-button" type="button" onClick={retry}>Retry</button></p> :
      <>
        <label className="webhook-catalog-search"><Search size={17} aria-hidden="true"/><span>Search event definitions</span>
          <input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Event, category, or description"/>
        </label>
        <p className="field-help" role="status">{matchCount} {matchCount===1?"event":"events"} found</p>
        {!matchCount && <p className="workflow-hint">{events.length?"No event definitions match your search.":"The Developer API returned no event definitions."}</p>}
        {Array.from(groups.entries()).sort(([a],[b])=>a.localeCompare(b)).map(([category,items])=>
          <details key={category+(term?"-search":"-browse")} className="webhook-catalog-group" open={term?true:undefined}>
            <summary>{label(category)} <span className="field-help">({items.length})</span></summary>
            <ul>
              {items.map(item=><li key={`${item.name}:${item.version}`}>
                <button className="text-button" type="button" onClick={()=>setSelected(item)}><code>{item.name}</code></button>
                <span className="field-help"> v{item.version} · {label(item.lifecycle)}</span>
                <p>{item.description}</p>
              </li>)}
            </ul>
          </details>)}
      </>}
    {selected&&<EventDetails event={selected} onClose={()=>setSelected(null)}/>}
  </section>;
}
