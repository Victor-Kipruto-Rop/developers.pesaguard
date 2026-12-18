import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { ActionFeedback } from "../../components/ui/ToastProvider";
import { apiData } from "../../lib/api";
import { getUserMessage } from "../../lib/errors";

type Context = { projectId: string; projectName: string; environmentId: string; environmentName: string; environmentType: string };
type ContextPage = { items: Context[]; hasNext: boolean };
type Lineage = { id: string; eventId: string; eventType: string; traceId: string | null; status: string; createdAt: string };
type Delivery = { id: string; eventId: string; eventType: string; status: string; attempt: number; responseCode: number | null; createdAt: string };
type Result<T> = { items: T[]; totalPages: number };

export function ReadOnlyLineagePage() {
  const [contexts, setContexts] = useState<Context[]>([]);
  const [contextPage, setContextPage] = useState(0);
  const [hasNextContext, setHasNextContext] = useState(false);
  const [context, setContext] = useState<Context>();
  const [view, setView] = useState<"lineage" | "deliveries">("lineage");
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [choicesBusy, setChoicesBusy] = useState(true);
  const [choicesError, setChoicesError] = useState("");
  const [result, setResult] = useState<Result<Lineage | Delivery>>();
  const [recordError, setRecordError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setChoicesBusy(true);
    setChoicesError("");
    void apiData<ContextPage>(`/api/v1/events/read-only-contexts?page=${contextPage}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setContexts(data.items);
        setHasNextContext(data.hasNext);
        setContext((current) => data.items.find((item) => item.environmentId === current?.environmentId) ?? data.items[0]);
        setPage(0);
      }).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setContexts([]);
        setContext(undefined);
        setChoicesError(getUserMessage(error, "Your authorized data sources could not be loaded."));
      }).finally(() => { if (!controller.signal.aborted) setChoicesBusy(false); });
    return () => controller.abort();
  }, [contextPage, refresh]);

  useEffect(() => {
    setResult(undefined);
    setRecordError("");
    if (!context || choicesBusy) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ projectId: context.projectId, environmentId: context.environmentId, page: String(page) });
    const path = view === "lineage" ? "/api/v1/events" : "/api/v1/events/deliveries";
    void apiData<Result<Lineage | Delivery>>(`${path}?${query}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setRecordError(getUserMessage(error, "Records could not be loaded."));
    });
    return () => controller.abort();
  }, [context, view, page, refresh, choicesBusy]);

  const isLineage = view === "lineage";
  return <>
    <PageHeader eyebrow="MONITOR" title="Lineage and delivery" description="View event history and webhook delivery status. This seat cannot change configuration, view secrets, or export records."
      action={<button className="button button--secondary" type="button" onClick={() => setRefresh((value) => value + 1)}><RefreshCw size={14} />Refresh</button>} />
    <ActionFeedback kind="error" message={choicesError || recordError} />
    <section className="panel table-panel">
      <div className="panel-heading"><div><h2>Data source</h2><p>Only environments authorized for your workspace membership are listed.</p></div></div>
      <div className="workflow-form">
        <label>Environment<select value={context?.environmentId ?? ""} disabled={choicesBusy || contexts.length === 0}
          onChange={(event) => { setResult(undefined); setContext(contexts.find((item) => item.environmentId === event.target.value)); setPage(0); }}>
          {contexts.length === 0 && <option value="">{choicesBusy ? "Loading…" : "No sources on this page"}</option>}
          {contexts.map((item) => <option key={item.environmentId} value={item.environmentId}>{item.projectName} · {item.environmentName} ({item.environmentType === "PRODUCTION" ? "Production" : item.environmentType.toLowerCase()})</option>)}
        </select></label>
        {(contextPage > 0 || hasNextContext) && <div className="workflow-form-actions">
          <button className="button button--secondary" type="button" disabled={choicesBusy || contextPage === 0} onClick={() => { setResult(undefined); setContext(undefined); setContextPage((value) => value - 1); }}>Previous sources</button>
          <button className="button button--secondary" type="button" disabled={choicesBusy || !hasNextContext} onClick={() => { setResult(undefined); setContext(undefined); setContextPage((value) => value + 1); }}>More sources</button>
        </div>}
      </div>
    </section>
    <section className="panel table-panel">
      <div className="panel-heading"><div><h2>{isLineage ? "Event lineage" : "Webhook delivery status"}</h2></div>
        <div className="workflow-form-actions">
          <button className="button button--secondary" type="button" aria-pressed={isLineage} onClick={() => { if (view !== "lineage") { setResult(undefined); setView("lineage"); setPage(0); } }}>Lineage</button>
          <button className="button button--secondary" type="button" aria-pressed={!isLineage} onClick={() => { if (view !== "deliveries") { setResult(undefined); setView("deliveries"); setPage(0); } }}>Deliveries</button>
        </div>
      </div>
      {choicesBusy || (context && !result && !recordError)
        ? <p className="workflow-hint" role="status">Loading records…</p>
        : recordError ? <p className="workflow-hint">No records can be shown until the request succeeds.</p>
        : !context ? <p className="workflow-hint">No authorized source selected.</p>
        : result?.items.length === 0 ? <p className="workflow-hint">No records for this source yet.</p>
        : <div className="table-scroll" tabIndex={0} aria-label={isLineage ? "Event lineage records" : "Webhook delivery records"}><table className="data-table">
          <thead><tr><th>Time</th><th>Event</th><th>Status</th><th>Event ID</th><th>{isLineage ? "Trace ID" : "Attempt / HTTP"}</th></tr></thead>
          <tbody>{result?.items.map((item) => <tr key={item.id}><td>{new Date(item.createdAt).toLocaleString()}</td><td>{item.eventType}</td><td>{item.status}</td><td><code>{item.eventId}</code></td>
            <td>{"traceId" in item ? <code>{item.traceId ?? "Not recorded"}</code> : `${item.attempt} / ${item.responseCode ?? "No response"}`}</td></tr>)}</tbody>
        </table></div>}
      {Boolean(result && result.totalPages > 1) && <div className="events-pagination"><span>Page {page + 1} of {result?.totalPages}</span><div>
        <button className="button button--secondary" type="button" disabled={page === 0} onClick={() => { setResult(undefined); setPage((value) => value - 1); }}>Previous</button>
        <button className="button button--secondary" type="button" disabled={page + 1 >= (result?.totalPages ?? 0)} onClick={() => { setResult(undefined); setPage((value) => value + 1); }}>Next</button>
      </div></div>}
    </section>
  </>;
}
