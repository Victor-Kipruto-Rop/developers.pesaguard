import { ManagedWebhookDialog } from "./ManagedWebhookDialog";
import { WebhookCatalog, isCatalogResponse, type EventType } from "./WebhookCatalog";
import "./webhook-catalog.css";
import { ActionFeedback } from "../../components/ui/ToastProvider";
import { ValidatedForm } from "../../components/forms/ValidatedForm";
import { getUserMessage } from "../../lib/errors";
import { useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  BookOpen,
  AlertCircle,
  Check,
  Copy,
  Download,
  KeyRound,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Send,
  ShieldCheck,
  Trash2,
  Webhook,
  X,
  Zap,
} from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { useAuth } from "../../context/AuthContext";
import { apiBlob, apiData } from "../../lib/api";
import { copyTextToClipboard } from "../../lib/clipboard";
import { useDeveloperWorkspace } from "../../components/layout/AppShell";

type Endpoint = {
  id: string;
  projectId: string;
  environmentId: string;
  name: string;
  url: string;
  status: string;
  createdAt: string;
};
type CreatedEndpoint = { endpoint: Endpoint; signingSecret: string };
type Subscription = {
  id: string;
  projectId: string;
  environmentId: string;
  endpointId: string;
  eventType: string;
  eventVersion: number;
  status: string;
  description: string | null;
  createdAt: string;
};
type Delivery = {
  id: string;
  eventId: string;
  eventType: string;
  subscriptionId: string;
  environmentId: string;
  endpointId: string;
  attempt: number;
  status: string;
  responseCode: number | null;
  errorCode: string | null;
  latencyMs: number | null;
  nextAttemptAt: string | null;
  createdAt: string;
};
type PageResponse<T> = { items: T[]; totalElements: number };
type DialogMode = "create" | "secret" | null;
const ENDPOINT_PAGE_SIZE = 12;
const validDestination = (value: string) => {
  try {
    const target = new URL(value.trim());
    return target.protocol === "https:" && !!target.hostname && !target.username && !target.password && !target.hash;
  } catch { return false; }
};


function formatTimestamp(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function statusTone(status: string) {
  if (["ACTIVE", "DELIVERED"].includes(status)) return "good";
  if (["SUSPENDED", "PENDING", "IN_FLIGHT", "RETRY_SCHEDULED"].includes(status)) return "warn";
  if (["FAILED", "DEAD_LETTERED"].includes(status)) return "bad";
  return "muted";
}

export function WebhooksPage() {
  const { isAuthenticated, hasPermission } = useAuth();
  const canRead = hasPermission("webhook:read");
  const canCreate = hasPermission("webhook:create");
  const canUpdate = hasPermission("webhook:update");
  const canDelete = hasPermission("webhook:delete");

  const { testContext } = useDeveloperWorkspace();
  const projectId = testContext?.projectId ?? "";
  const environmentId = testContext?.environmentId ?? "";
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [selectedEndpointId, setSelectedEndpointId] = useState("");
  const [catalog, setCatalog] = useState<EventType[]>([]);
  const [catalogUnavailable, setCatalogUnavailable] = useState(false);
  const [tab, setTab] = useState<"endpoints"|"catalog"|"deliveries"|"settings">("endpoints");
  const [endpointQuery, setEndpointQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [endpointSort, setEndpointSort] = useState<"newest"|"oldest"|"name">("newest");
  const [endpointPage, setEndpointPage] = useState(1);
  const [deliveryQuery, setDeliveryQuery] = useState("");
  const [details, setDetails] = useState<Delivery|null>(null);
  const [loadedEndpoints, setLoadedEndpoints] = useState(false);
  const [loadedDeliveries, setLoadedDeliveries] = useState(false);
  const [subscriptionTotal, setSubscriptionTotal] = useState<number|null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [deliveryTotal, setDeliveryTotal] = useState(0);
  const [deliveryPage, setDeliveryPage] = useState(0);
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState("ALL");
  const [deliveryEndpointFilter, setDeliveryEndpointFilter] = useState("ALL");

  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const [created, setCreated] = useState<CreatedEndpoint | null>(null);
  const [endpointName, setEndpointName] = useState("");
  const [url, setUrl] = useState("");
  const [urlTouched, setUrlTouched] = useState(false);
  const [copied, setCopied] = useState(false);

  const [editingEndpointId, setEditingEndpointId] = useState("");
  const [editName, setEditName] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [eventType, setEventType] = useState("");
  const [subscriptionEndpointId, setSubscriptionEndpointId] = useState("");
  const [saving, setSaving] = useState(false);
  const [replayingDeliveryId, setReplayingDeliveryId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [exportingDeliveries, setExportingDeliveries] = useState(false);
  const [deliveryExportTruncated, setDeliveryExportTruncated] = useState(false);

  const selectedEndpoint = endpoints.find((endpoint) => endpoint.id === selectedEndpointId) ?? null;
  const activeEndpoints = endpoints.filter((endpoint) => endpoint.status === "ACTIVE");
  const counts = new Map<string, number>();
  for (const subscription of subscriptions) {
    if (subscription.status === "ACTIVE") counts.set(subscription.endpointId, (counts.get(subscription.endpointId) ?? 0) + 1);
  }
  const deliverySearch = deliveryQuery.trim().toLowerCase();
  const queryText = endpointQuery.trim().toLowerCase();
  const endpointResults = endpoints.filter(row => (statusFilter === "ALL" || row.status === statusFilter) &&
    [row.name, row.url].some(value => value.toLowerCase().includes(queryText))).sort((a,b) =>
    endpointSort === "name" ? a.name.localeCompare(b.name) :
      endpointSort === "oldest" ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt));
  const endpointPageCount = Math.max(1, Math.ceil(endpointResults.length / ENDPOINT_PAGE_SIZE));
  const currentEndpointPage = Math.min(endpointPage, endpointPageCount);
  const endpointRows = endpointResults.slice((currentEndpointPage - 1) * ENDPOINT_PAGE_SIZE, currentEndpointPage * ENDPOINT_PAGE_SIZE);
  const delivered = deliveries.filter(row => row.status === "DELIVERED").length;
  const categories = new Map<string, EventType[]>();
  for (const row of catalog) categories.set(row.category,[...(categories.get(row.category)??[]),row]);
  const completeSubscriptionList = subscriptionTotal !== null && subscriptionTotal === subscriptions.length;
  const failedDeliveries = deliveries.filter((delivery) =>
    delivery.status === "FAILED" || delivery.status === "DEAD_LETTERED").length;
  const filteredDeliveries = deliveries.filter((delivery) => {
    const endpointMatches = deliveryEndpointFilter === "ALL" || delivery.endpointId === deliveryEndpointFilter;
    const statusMatches = deliveryStatusFilter === "ALL" || delivery.status === deliveryStatusFilter;
    const searched = !deliverySearch || [delivery.id, delivery.eventType, endpointNameFor(delivery.endpointId)]
      .some(value => value.toLowerCase().includes(deliverySearch));
    return endpointMatches && statusMatches && searched;
  });

  useEffect(() => {
    if (!isAuthenticated || !canRead || !projectId || !environmentId) {
      setEndpoints([]);
      setCatalog([]);
      setSubscriptions([]);
      setDeliveries([]);
      setDeliveryTotal(0);
      setSelectedEndpointId("");
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoadedEndpoints(false);
    setLoadedDeliveries(false);
    setSubscriptionTotal(null);
    setEndpoints([]);
    setCatalog([]);
    setCatalogUnavailable(false);
    setSubscriptions([]);
    setDeliveries([]);
    setDeliveryTotal(0);
    setLoading(true);
    setError("");
    void Promise.allSettled([
      apiData<Endpoint[]>(
        `/api/v1/webhooks/endpoints?projectId=${encodeURIComponent(projectId)}&environmentId=${encodeURIComponent(environmentId)}`,
        { signal: controller.signal },
      ),
      apiData<PageResponse<Delivery>>(
        `/api/v1/events/deliveries?projectId=${encodeURIComponent(projectId)}&environmentId=${encodeURIComponent(environmentId)}&page=${deliveryPage}&size=50`,
        { signal: controller.signal },
      ),
      apiData<EventType[]>("/api/v1/events/catalog", { signal: controller.signal }),
      apiData<PageResponse<Subscription>>(
        `/api/v1/events/subscriptions?projectId=${encodeURIComponent(projectId)}&environmentId=${encodeURIComponent(environmentId)}&page=0&size=100`,
        { signal: controller.signal },
      ),
    ]).then(([endpointResult, deliveryResult, catalogResult, subscriptionResult]) => {
      if (controller.signal.aborted) return;
      const failures: string[] = [];

      if (endpointResult.status === "fulfilled" && Array.isArray(endpointResult.value)) {
        setLoadedEndpoints(true);
        setEndpoints(endpointResult.value);
        setSelectedEndpointId((current) =>
          endpointResult.value.some((endpoint) => endpoint.id === current)
            ? current
            : endpointResult.value.find((endpoint) => endpoint.status === "ACTIVE")?.id
              ?? endpointResult.value[0]?.id
              ?? "");
      } else {
        failures.push(endpointResult.status === "rejected"
          ? getUserMessage(endpointResult.reason, "Endpoints could not be loaded.")
          : "The webhook API returned an invalid endpoint response.");
      }

      if (deliveryResult.status === "fulfilled"
        && deliveryResult.value
        && Array.isArray(deliveryResult.value.items)) {
        setLoadedDeliveries(true);
        setDeliveries(deliveryResult.value.items);
        setDeliveryTotal(deliveryResult.value.totalElements);
      } else {
        failures.push(deliveryResult.status === "rejected"
          ? getUserMessage(deliveryResult.reason, "Delivery history could not be loaded.")
          : "The events API returned an invalid delivery response.");
      }

      if (catalogResult.status === "fulfilled" && isCatalogResponse(catalogResult.value)) {
        setCatalog(catalogResult.value);
        setEventType((current) =>
          current && catalogResult.value.some((type) => type.name === current && type.lifecycle === "ACTIVE")
            ? current
            : catalogResult.value.find((type) => type.lifecycle === "ACTIVE")?.name ?? "");
      } else {
        setCatalogUnavailable(true);
        failures.push(catalogResult.status === "rejected"
          ? getUserMessage(catalogResult.reason, "Event types could not be loaded.")
          : "The events API returned an invalid catalog response.");
      }

      if (subscriptionResult.status === "fulfilled" && Array.isArray(subscriptionResult.value.items)) {
        setSubscriptions(subscriptionResult.value.items);
        setSubscriptionTotal(subscriptionResult.value.totalElements);
      } else {
        failures.push(subscriptionResult.status === "rejected"
          ? getUserMessage(subscriptionResult.reason, "Subscriptions could not be loaded.")
          : "The events API returned an invalid subscription response.");
      }
      setError(failures.join(" "));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [isAuthenticated, canRead, projectId, environmentId, deliveryPage, refreshKey]);

  useEffect(() => {
    if (!loading && !activeEndpoints.some((endpoint) => endpoint.id === subscriptionEndpointId)) {
      setSubscriptionEndpointId(activeEndpoints[0]?.id ?? "");
    }
  }, [activeEndpoints, loading, subscriptionEndpointId]);

  function closeDialog() {
    setDialogMode(null);
    setCreated(null);
    setCopied(false);
  }

  async function createEndpoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !canCreate || !projectId || !environmentId) return;
    if (!validDestination(url)) { setError("Use an HTTPS URL without credentials or a fragment."); return; }
    setSaving(true);
    setError("");
    setMessage("");
    setCopied(false);
    try {
      const result = await apiData<CreatedEndpoint>("/api/v1/webhooks/endpoints", {
        method: "POST",
        body: JSON.stringify({ projectId, environmentId, name: endpointName.trim(), url: url.trim() }),
      });
      if (!result?.endpoint?.id || !result.signingSecret) {
        throw new Error("The webhook API did not return the one-time signing secret.");
      }
      setCreated(result);
      setMessage(`Endpoint ${result.endpoint.name} has been registered.`);
      setEndpointName("");
      setUrl("");
      setDialogMode("secret");
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getUserMessage(requestError, "The webhook endpoint could not be created."));
    } finally {
      setSaving(false);
    }
  }

  async function changeEndpoint(endpoint: Endpoint, status: "ACTIVE" | "SUSPENDED" | "DELETED") {
    if (status === "DELETED" && !window.confirm(`Delete the endpoint “${endpoint.name}”? This cannot be undone.`)) return;
    setError("");
    setMessage("");
    try {
      await apiData<Endpoint>(`/api/v1/webhooks/endpoints/${encodeURIComponent(endpoint.id)}/status?environmentId=${encodeURIComponent(environmentId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setMessage(`${endpoint.name} is now ${status.toLowerCase()}.`);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getUserMessage(requestError, "Endpoint status could not be updated."));
    }
  }

  async function saveEndpoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedEndpoint || !canUpdate || saving) return;
    if (!validDestination(editUrl)) { setError("Use an HTTPS URL without credentials or a fragment."); return; }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const updated = await apiData<Endpoint>(
        `/api/v1/webhooks/endpoints/${encodeURIComponent(selectedEndpoint.id)}?environmentId=${encodeURIComponent(environmentId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ name: editName.trim(), url: editUrl.trim() }),
        },
      );
      setMessage(`${updated.name} configuration saved.`);
      setEditingEndpointId("");
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getUserMessage(requestError, "Endpoint configuration could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  async function rotateSecret(endpoint: Endpoint) {
    if (!window.confirm(`Rotate the signing secret for ${endpoint.name}? The current secret will stop working immediately.`)) return;
    setError("");
    setMessage("");
    setCreated(null);
    setCopied(false);
    setSaving(true);
    try {
      const result = await apiData<CreatedEndpoint>(
        `/api/v1/webhooks/endpoints/${encodeURIComponent(endpoint.id)}/rotate-secret?environmentId=${encodeURIComponent(environmentId)}`,
        { method: "POST" },
      );
      if (!result?.signingSecret) throw new Error("The webhook API did not return the one-time signing secret.");
      setCreated(result);
      setDialogMode("secret");
      setMessage(`Signing secret rotated for ${endpoint.name}.`);
    } catch (requestError) {
      setError(getUserMessage(requestError, "The signing secret could not be rotated."));
    } finally {
      setSaving(false);
    }
  }

  async function createSubscription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate || saving || !projectId || !environmentId ||
      !activeEndpoints.some(item => item.id === subscriptionEndpointId) ||
      !catalog.some(item => item.name === eventType && item.lifecycle === "ACTIVE")) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const createdSubscription = await apiData<Subscription>("/api/v1/events/subscriptions", {
        method: "POST",
        body: JSON.stringify({
          projectId,
          environmentId,
          endpointId: subscriptionEndpointId,
          eventType,
          filters: {},
        }),
      });
      if (!createdSubscription?.id) throw new Error("The events API did not return the created subscription.");
      setMessage(`Subscribed ${createdSubscription.endpointId} to ${createdSubscription.eventType}.`);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getUserMessage(requestError, "The subscription could not be created."));
    } finally {
      setSaving(false);
    }
  }

  async function changeSubscription(subscription: Subscription, status: "ACTIVE" | "SUSPENDED" | "CANCELLED") {
    if (status === "CANCELLED"
      && !window.confirm(`Cancel the ${subscription.eventType} subscription? No new deliveries will be sent.`)) return;
    setError("");
    setMessage("");
    try {
      await apiData<Subscription>(
        `/api/v1/events/subscriptions/${encodeURIComponent(subscription.id)}/status?environmentId=${encodeURIComponent(environmentId)}`,
        { method: "PATCH", body: JSON.stringify({ status }) },
      );
      setMessage(`${subscription.eventType} subscription is now ${status.toLowerCase()}.`);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getUserMessage(requestError, "Subscription status could not be updated."));
    }
  }

  async function replayDelivery(delivery: Delivery) {
    if (!canUpdate || replayingDeliveryId || delivery.environmentId !== environmentId ||
      !["FAILED","DEAD_LETTERED"].includes(delivery.status)) return;
    if (!window.confirm("Replay this delivery to its configured Test endpoint?")) return;
    setError("");
    setMessage("");
    setReplayingDeliveryId(delivery.id);
    try {
      const attempt = await apiData<Delivery>(
        `/api/v1/events/deliveries/${encodeURIComponent(delivery.id)}/replay?environmentId=${encodeURIComponent(delivery.environmentId)}`,
        { method: "POST" },
      );
      setDetails(null);
      setMessage(`Replay recorded as attempt ${attempt.attempt} (${attempt.status.toLowerCase()}).`);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getUserMessage(requestError, "The delivery could not be replayed."));
    } finally {
      setReplayingDeliveryId("");
    }
  }

  async function exportDeliveryHistory() {
    if (!projectId || !environmentId || !canRead) return;
    setExportingDeliveries(true);
    setDeliveryExportTruncated(false);
    setError("");
    try {
      const blob = await apiBlob(
        `/api/v1/exports/webhook-deliveries?projectId=${encodeURIComponent(projectId)}&environmentId=${encodeURIComponent(environmentId)}`,
        {
          onResponse: (response) => setDeliveryExportTruncated(response.headers.get("X-Export-Truncated") === "true"),
        },
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "pesaguard-webhook-deliveries.csv";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (requestError) {
      setError(getUserMessage(requestError, "Delivery history could not be exported."));
    } finally {
      setExportingDeliveries(false);
    }
  }

  async function copySecret() {
    if (!created?.signingSecret) return;
    try {
      await copyTextToClipboard(created.signingSecret);
      setCopied(true);
    } catch (copyError) {
      setError(getUserMessage(copyError, "Could not copy the signing secret."));
    }
  }

  function endpointNameFor(id: string) {
    const endpoint = endpoints.find((item) => item.id === id);
    return endpoint?.name ?? `${id.slice(0, 8)}…`;
  }

  return (
    <>
      <PageHeader
        eyebrow="INTEGRATIONS"
        title="Webhooks"
        description="Receive event notifications in your application and inspect delivery outcomes."
        action={
          <div className="usage-header-actions">
            <button className="button button--secondary" type="button" disabled={loading || !canRead} onClick={() => setRefreshKey((key) => key + 1)}>
              <RefreshCw size={14} />Refresh
            </button>
            <a className="button button--secondary" href="https://docs.pesaguard.co.ke/api-reference/"><BookOpen size={14} />Documentation</a>
            {canCreate && <button className="button button--primary" type="button"
              disabled={!projectId || !environmentId || saving} onClick={() => {
                setError(""); setEndpointName(""); setUrl(""); setUrlTouched(false); setDialogMode("create");
              }}><Plus size={15} />Create webhook</button>}
          </div>
        }
      />

      {!isAuthenticated && <p className="workflow-error" role="alert">Sign in to manage webhook endpoints.</p>}
      {deliveryExportTruncated && <p className="workflow-hint" role="status">The export reached the 5,000-row limit. Only the first 5,000 Test delivery records were exported.</p>}
      {isAuthenticated && !canRead && !canCreate && (
        <p className="workflow-error" role="alert">You do not have permission to manage webhook endpoints.</p>
      )}

      {isAuthenticated && (canRead || canCreate) && (
        <>
          <p className="field-help">Sandbox (Test) · Endpoints and delivery logs are scoped to this workspace’s managed Test environment.</p>

          <ActionFeedback kind="error" message={error} />
          <ActionFeedback kind="success" message={message} />

          {canRead && projectId && environmentId && (
            <>
              <section className="webhooks-summary-grid" aria-label="Webhook activity summary">
                <article className="webhooks-summary-card">
                  <span className="webhooks-summary-icon"><Webhook size={17} /></span>
                  <span><small>Total endpoints</small><strong>{loadedEndpoints ? endpoints.filter(row=>row.status!=="DELETED").length : "—"}</strong></span>
                </article>
                <article className="webhooks-summary-card">
                  <span className="webhooks-summary-icon"><Zap size={17} /></span>
                  <span><small>Active endpoints</small><strong>{loadedEndpoints ? activeEndpoints.length : "—"}</strong></span>
                </article>
                <article className="webhooks-summary-card">
                  <span className="webhooks-summary-icon webhooks-summary-icon--warn"><AlertCircle size={17} /></span>
                  <span><small>Failed attempts</small><strong>{loadedDeliveries ? failedDeliveries : "—"}</strong><em>On this page</em></span>
                </article>
                <article className="webhooks-summary-card">
                  <span className="webhooks-summary-icon"><Activity size={17} /></span>
                  <span><small>Successful deliveries</small><strong>{loadedDeliveries ? delivered : "—"}</strong><em>On this page</em></span>
                </article>
              </section>

              <div className="webhook-catalog-nav" role="group" aria-label="Webhook views">
                {([["endpoints","Endpoints"],["catalog","Event catalog"],["deliveries","Delivery logs"],["settings","Settings"]] as const).map(([id,title])=>
                  <button key={id} type="button" className={`button button--${tab===id?"primary":"secondary"}`}
                    aria-pressed={tab===id} onClick={()=>setTab(id)}>{title}</button>)}
              </div>
              {tab==="catalog" && <WebhookCatalog events={catalog} loading={loading} unavailable={catalogUnavailable}
                retry={()=>setRefreshKey(key=>key+1)}/>}
              {tab==="endpoints" && <>
                <section className="panel webhooks-panel" aria-labelledby="webhook-endpoints-title">
                  <div className="webhooks-section-heading"><div><h2 id="webhook-endpoints-title">Endpoints</h2>
                    <p>Inspect registered destinations or open Settings to manage a specific endpoint.</p></div></div>
                  <div className="webhooks-delivery-filters webhook-inventory-filters">
                    <label>Search endpoints<input type="search" value={endpointQuery} onChange={event=>{setEndpointQuery(event.target.value);setEndpointPage(1);}} placeholder="Name or URL"/></label>
                    <label>Endpoint status<select value={statusFilter} onChange={event=>{setStatusFilter(event.target.value);setEndpointPage(1);}}>
                      <option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="DELETED">Deleted</option>
                    </select></label>
                    <label>Sort endpoints<select value={endpointSort} onChange={event=>{setEndpointSort(event.target.value as typeof endpointSort);setEndpointPage(1);}}>
                      <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option>
                    </select></label>
                  </div>
                  {loading ? <p className="workflow-hint" role="status">Loading endpoints…</p> :
                    !loadedEndpoints ? <p className="workflow-error">The endpoint inventory couldn’t be loaded.</p> :
                    !endpointRows.length ? <p className="workflow-hint">{endpoints.length ? "No endpoints match these filters." : "No endpoints registered yet."}</p> :
                    <div className="webhook-table-scroll" role="region" aria-label="Webhook endpoint inventory" tabIndex={0}>
                      <table className="webhook-inventory-table">
                        <thead><tr>{["Name","Endpoint URL","Environment","Active subscriptions","Status","Created","Actions"].map(heading=><th key={heading} scope="col">{heading}</th>)}</tr></thead>
                        <tbody>{endpointRows.map(endpoint=><tr key={endpoint.id}>
                          <th scope="row">{endpoint.name}</th><td><code>{endpoint.url}</code></td><td>Test</td>
                          <td>{completeSubscriptionList ? counts.get(endpoint.id)??0 : "—"}</td>
                          <td><span className={`webhooks-status webhooks-status--${statusTone(endpoint.status)}`}>{endpoint.status}</span></td>
                          <td>{formatTimestamp(endpoint.createdAt)}</td>
                          <td><div className="webhook-row-actions">
                            <button type="button" className="text-button" aria-label={`View details for ${endpoint.name}`}
                              onClick={()=>{setSelectedEndpointId(endpoint.id);setEditingEndpointId("");setTab("settings");}}>View details</button>
                            <button type="button" className="text-button" aria-label={`View delivery logs for ${endpoint.name}`}
                              onClick={()=>{setDeliveryEndpointFilter(endpoint.id);setDeliveryStatusFilter("ALL");setDeliveryQuery("");setTab("deliveries");}}>Delivery logs</button>
                          </div></td>
                        </tr>)}</tbody>
                      </table>
                    </div>}
                  {loadedEndpoints && !!endpointResults.length && <div className="webhooks-pagination">
                    <span>Page {currentEndpointPage} of {endpointPageCount} · {endpointResults.length} endpoints</span>
                    {endpointPageCount>1 && <div>
                      <button className="button button--secondary" type="button" disabled={currentEndpointPage<=1} onClick={()=>setEndpointPage(currentEndpointPage-1)}>Previous</button>
                      <button className="button button--secondary" type="button" disabled={currentEndpointPage>=endpointPageCount} onClick={()=>setEndpointPage(currentEndpointPage+1)}>Next</button>
                    </div>}
                  </div>}
                </section>
              </>}
              {tab==="settings" && <>
                <div className="webhooks-toolbar">
                  <label>Endpoint to configure<select value={selectedEndpointId} onChange={event=>{setSelectedEndpointId(event.target.value);setEditingEndpointId("");}}>
                    <option value="">Select an endpoint</option>{endpoints.map(endpoint=><option key={endpoint.id} value={endpoint.id}>{endpoint.name}</option>)}
                  </select></label>
                </div>
                <section className="panel webhooks-panel webhooks-detail-panel">
                  {!selectedEndpoint ? (
                    <div className="webhooks-empty webhooks-empty--detail">
                      <ShieldCheck size={22} />
                      <strong>Select an endpoint</strong>
                      <span>Endpoint configuration, signing-secret controls, and subscriptions will appear here.</span>
                    </div>
                  ) : (
                    <>
                      <div className="webhooks-detail-heading">
                        <div className="webhooks-detail-icon"><Webhook size={19} /></div>
                        <div className="webhooks-detail-title">
                          <span className="webhooks-eyebrow">ENDPOINT DETAILS</span>
                          {editingEndpointId === selectedEndpoint.id ? (
                            <h2>Update endpoint</h2>
                          ) : (
                            <h2>{selectedEndpoint.name}</h2>
                          )}
                          <code title={selectedEndpoint.url}>{selectedEndpoint.url}</code>
                        </div>
                        <span className={`webhooks-status webhooks-status--${statusTone(selectedEndpoint.status)}`}>{selectedEndpoint.status}</span>
                      </div>

                      {editingEndpointId === selectedEndpoint.id ? (
                        <ValidatedForm className="webhooks-edit-form" onSubmit={(event) => void saveEndpoint(event)}>
                          <label>Endpoint name<input required maxLength={120} value={editName} onChange={(event) => setEditName(event.target.value)} /></label>
                          <label>HTTPS destination<input type="url" required maxLength={2048} value={editUrl} onChange={(event) => setEditUrl(event.target.value)} /></label>
                          <div className="webhooks-actions">
                            <button className="button button--primary" type="submit" disabled={saving || !editName.trim() || !editUrl.trim()}>{saving ? "Saving…" : "Save changes"}</button>
                            <button className="button button--secondary" type="button" disabled={saving} onClick={() => setEditingEndpointId("")}>Cancel</button>
                          </div>
                        </ValidatedForm>
                      ) : (
                        <>
                          <div className="webhooks-detail-facts">
                            <span><small>Created</small><strong>{formatTimestamp(selectedEndpoint.createdAt)}</strong></span>
                            <span><small>Active subscriptions</small><strong>{completeSubscriptionList ? counts.get(selectedEndpoint.id)??0 : "—"}</strong></span>
                            <span><small>Endpoint ID</small><code title={selectedEndpoint.id}>{selectedEndpoint.id}</code></span>
                          </div>
                          <p className="webhooks-security-note"><ShieldCheck size={15} />Signing secrets are only returned when created or rotated.</p>
                          <div className="webhooks-actions">
                            {canUpdate && selectedEndpoint.status !== "DELETED" && (
                              <>
                                <button
                                  className="button button--secondary"
                                  type="button"
                                  disabled={saving}
                                  onClick={() => {
                                    setEditingEndpointId(selectedEndpoint.id);
                                    setEditName(selectedEndpoint.name);
                                    setEditUrl(selectedEndpoint.url);
                                  }}
                                >
                                  <Pencil size={14} />Edit
                                </button>
                                <button className="button button--secondary" type="button" disabled={saving} onClick={() => void rotateSecret(selectedEndpoint)}>
                                  <RotateCw size={14} />Rotate secret
                                </button>
                                <button
                                  className="button button--secondary"
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void changeEndpoint(selectedEndpoint, selectedEndpoint.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}
                                >
                                  {selectedEndpoint.status === "ACTIVE" ? <Pause size={14} /> : <Play size={14} />}
                                  {selectedEndpoint.status === "ACTIVE" ? "Suspend" : "Resume"}
                                </button>
                              </>
                            )}
                            {canDelete && selectedEndpoint.status !== "DELETED" && (
                              <button className="button button--danger" type="button" disabled={saving} onClick={() => void changeEndpoint(selectedEndpoint, "DELETED")}>
                                <Trash2 size={14} />Delete
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </section>

              <section className="panel webhooks-panel webhooks-subscriptions-panel">
                <div className="webhooks-section-heading">
                  <div><span className="webhooks-eyebrow">EVENT ROUTING</span><h2>Subscriptions</h2><p>Choose which platform events are delivered to active endpoints.</p></div>
                  <span className="webhooks-count">{subscriptions.length}</span>
                </div>
                {canCreate && (
                  <ValidatedForm className="webhooks-subscribe-form" onSubmit={(event) => void createSubscription(event)}>
                    <label>
                      <span>Endpoint</span>
                      <select required value={subscriptionEndpointId} onChange={(event) => setSubscriptionEndpointId(event.target.value)} disabled={saving || activeEndpoints.length === 0}>
                        <option value="">Select an active endpoint</option>
                        {activeEndpoints.map((endpoint) => <option key={endpoint.id} value={endpoint.id}>{endpoint.name}</option>)}
                      </select>
                    </label>
                    <label>
                      <span>Event type</span>
                      <select required value={eventType} onChange={(event) => setEventType(event.target.value)} disabled={saving || catalog.every((type) => type.lifecycle !== "ACTIVE")}>
                        <option value="">Select an event</option>
                        {Array.from(categories.entries()).sort(([a],[b])=>a.localeCompare(b)).map(([category,types])=>
                          <optgroup key={category} label={category.replaceAll("_"," ")}>{types.map(type=>
                            <option key={type.name} value={type.name} disabled={type.lifecycle!=="ACTIVE"}>
                              {type.name} · v{type.version}{type.lifecycle!=="ACTIVE" ? ` · ${type.lifecycle.toLowerCase()}` : ""}
                            </option>)}</optgroup>)}
                      </select>
                    </label>
                    <button className="button button--primary" type="submit" disabled={saving || !projectId || !subscriptionEndpointId || !eventType || activeEndpoints.length === 0}>
                      <Plus size={14} />{saving ? "Adding…" : "Add subscription"}
                    </button>
                  </ValidatedForm>
                )}
                {loading && subscriptions.length === 0 ? (
                  <p className="workflow-hint" role="status">Loading subscriptions…</p>
                ) : subscriptions.length === 0 ? (
                  <div className="webhooks-empty webhooks-empty--compact">
                    <Zap size={18} /><strong>No subscriptions configured</strong>
                    <span>Connect an active endpoint to an event type above.</span>
                  </div>
                ) : (
                  <div className="webhooks-subscription-list">
                    {subscriptions.map((subscription) => (
                      <article className="webhooks-subscription-row" key={subscription.id}>
                        <span className="webhooks-subscription-icon"><Zap size={15} /></span>
                        <div className="webhooks-subscription-main">
                          <strong>{subscription.eventType}</strong>
                          <span>{endpointNameFor(subscription.endpointId)} · v{subscription.eventVersion}</span>
                        </div>
                        <span className={`webhooks-status webhooks-status--${statusTone(subscription.status)}`}>{subscription.status}</span>
                        {canUpdate && subscription.status !== "CANCELLED" && (
                          <div className="webhooks-subscription-actions">
                            <button
                              className="text-button"
                              type="button"
                              disabled={saving}
                              onClick={() => void changeSubscription(subscription, subscription.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}
                            >
                              {subscription.status === "ACTIVE" ? <Pause size={13} /> : <Play size={13} />}
                              {subscription.status === "ACTIVE" ? "Suspend" : "Resume"}
                            </button>
                            <button className="text-button text-button--danger" type="button" disabled={saving} onClick={() => void changeSubscription(subscription, "CANCELLED")}>Cancel</button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>

              </>}
              {tab==="deliveries" &&
              <section className="panel webhooks-panel webhooks-deliveries-panel">
                <div className="webhooks-section-heading webhooks-deliveries-heading">
                  <div><span className="webhooks-eyebrow">OBSERVABILITY</span><h2>Delivery attempts</h2><p>System-recorded outcomes. Failed attempts can be replayed when the endpoint and subscription are active.</p></div>
                  <div className="webhook-row-actions"><span className="webhooks-count">{loadedDeliveries ? deliveryTotal : "—"}</span>
                    <button type="button" className="button button--secondary" disabled={loading||!loadedDeliveries||exportingDeliveries}
                      onClick={()=>void exportDeliveryHistory()}><Download size={14}/>{exportingDeliveries?"Preparing CSV…":"Export delivery history"}</button>
                  </div>
                </div>
                <div className="webhooks-delivery-filters webhook-inventory-filters">
                  <label>Search deliveries<input type="search" value={deliveryQuery} placeholder="ID, event or endpoint" onChange={event=>setDeliveryQuery(event.target.value)}/></label>
                  <label>
                    <span>Endpoint</span>
                    <select value={deliveryEndpointFilter} onChange={(event) => setDeliveryEndpointFilter(event.target.value)}>
                      <option value="ALL">All endpoints</option>
                      {endpoints.map((endpoint) => <option key={endpoint.id} value={endpoint.id}>{endpoint.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Outcome</span>
                    <select value={deliveryStatusFilter} onChange={(event) => setDeliveryStatusFilter(event.target.value)}>
                      <option value="ALL">All outcomes</option>
                      <option value="DELIVERED">Delivered</option>
                      <option value="RETRY_SCHEDULED">Retry scheduled</option>
                      <option value="FAILED">Failed</option>
                      <option value="DEAD_LETTERED">Dead-lettered</option>
                      <option value="PENDING">Pending</option>
                      <option value="IN_FLIGHT">In flight</option>
                      <option value="SUPPRESSED">Suppressed</option>
                    </select>
                  </label>
                  <span className="webhooks-filter-note">Filters apply to the current page of 50 attempts.</span>
                </div>
                {loading && deliveries.length === 0 ? (
                  <p className="workflow-hint" role="status">Loading delivery history…</p>
                ) : filteredDeliveries.length === 0 ? (
                  <div className="webhooks-empty webhooks-empty--compact">
                    <Send size={18} />
                    <strong>{deliveries.length ? "No attempts match these filters" : "No delivery attempts yet"}</strong>
                    <span>{deliveries.length ? "Change the filters to see other results on this page." : "Delivery results will appear here when subscribed events are emitted."}</span>
                  </div>
                ) : (
                  <div className="webhook-table-scroll" role="region" aria-label="Webhook delivery inventory" tabIndex={0}>
                    <table className="webhook-inventory-table">
                      <thead><tr>{["Delivery ID","Event","Endpoint","HTTP","Status","Attempt","Latency","Timestamp",""].map(label=><th key={label} scope="col">{label||"Details"}</th>)}</tr></thead>
                      <tbody>{filteredDeliveries.map(row=><tr key={row.id}>
                        <th scope="row"><code>{row.id}</code></th><td><code>{row.eventType}</code></td>
                        <td>{endpointNameFor(row.endpointId)}</td><td>{row.responseCode??"—"}</td>
                        <td><span className={`webhooks-status webhooks-status--${statusTone(row.status)}`}>{row.status.replaceAll("_"," ")}</span></td>
                        <td>{row.attempt}</td><td>{row.latencyMs==null?"—":`${row.latencyMs} ms`}</td><td>{formatTimestamp(row.createdAt)}</td>
                        <td><button type="button" className="text-button" aria-label={`View delivery ${row.id}`} onClick={()=>setDetails(row)}>View details</button></td>
                      </tr>)}</tbody>
                    </table>
                  </div>
                )}
                <div className="webhooks-pagination">
                  <span>Page {deliveryPage + 1} · {deliveries.length} of {deliveryTotal} attempts</span>
                  <div>
                    <button className="button button--secondary" type="button" disabled={loading || deliveryPage === 0} onClick={() => setDeliveryPage((page) => Math.max(0, page - 1))}>Previous</button>
                    <button className="button button--secondary" type="button" disabled={loading || (deliveryPage + 1) * 50 >= deliveryTotal} onClick={() => setDeliveryPage((page) => page + 1)}>Next</button>
                  </div>
                </div>
              </section>}
            </>
          )}
        </>
      )}

      {details && <ManagedWebhookDialog titleId="webhook-delivery-detail" locked={!!replayingDeliveryId} onClose={()=>setDetails(null)}>
        <div className="webhooks-dialog-heading">
          <h2 id="webhook-delivery-detail">Delivery details</h2>
          <button type="button" className="webhooks-dialog-close" aria-label="Close delivery details" disabled={!!replayingDeliveryId} onClick={()=>setDetails(null)}><X size={18}/></button>
        </div>
        <dl className="webhook-delivery-facts">
          {[
            ["Delivery ID",details.id],["Event",details.eventType],["Endpoint",endpointNameFor(details.endpointId)],
            ["Environment","Test"],["Status",details.status.replaceAll("_"," ")],["HTTP status",details.responseCode??"—"],
            ["Attempt",details.attempt],["Response time",details.latencyMs===null?"—":`${details.latencyMs} ms`],
            ["Timestamp",formatTimestamp(details.createdAt)],["Next retry",formatTimestamp(details.nextAttemptAt)],
            ["Failure code",details.errorCode??"—"],
          ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <p className="field-help">Request bodies, response bodies, credentials, and signing secrets are not shown in delivery history.</p>
        {error&&<p className="workflow-error" role="alert">{error}</p>}
        {canUpdate && ["FAILED","DEAD_LETTERED"].includes(details.status) && details.environmentId===environmentId &&
          <button className="button button--secondary" type="button" disabled={!!replayingDeliveryId}
            onClick={()=>void replayDelivery(details)}><RotateCw size={14}/>{replayingDeliveryId?"Replaying…":"Replay delivery"}</button>}
      </ManagedWebhookDialog>}

      {dialogMode && (
        <ManagedWebhookDialog titleId="webhooks-dialog-title" drawer={dialogMode==="create"} locked={saving} onClose={closeDialog}>
            <div className="webhooks-dialog-heading">
              <div>
                <span className="webhooks-eyebrow">{dialogMode === "secret" ? "SAVE THIS CREDENTIAL" : "NEW DESTINATION"}</span>
                <h2 id="webhooks-dialog-title">{dialogMode === "secret" ? "Signing secret" : "Create webhook"}</h2>
                <p>{dialogMode === "secret"
                  ? "This secret is shown once. Copy it now and store it in your secret manager."
                  : "Register an HTTPS endpoint to receive signed event notifications."}</p>
              </div>
              <button className="webhooks-dialog-close" type="button" aria-label="Close dialog" disabled={saving} onClick={closeDialog}><X size={18} /></button>
            </div>

            {error&&<p className="workflow-error" role="alert">{error}</p>}
            {dialogMode === "create" ? (
              <ValidatedForm className="webhooks-create-form webhook-drawer-form" onSubmit={(event) => void createEndpoint(event)}>
                <fieldset className="webhook-drawer-section">
                  <legend>Endpoint configuration</legend>
                  <label>
                    <span>Endpoint name</span>
                    <input autoFocus required maxLength={120} value={endpointName} onChange={(event) => setEndpointName(event.target.value)} placeholder="Reconciliation notifications" disabled={saving} />
                  </label>
                  <label>
                    <span id="webhook-destination-label">HTTPS destination URL</span>
                    <input aria-labelledby="webhook-destination-label" type="url" required maxLength={2048} value={url} onChange={(event) => setUrl(event.target.value)}
                      onBlur={()=>setUrlTouched(true)} aria-invalid={urlTouched && !!url && !validDestination(url) ? true : undefined}
                      aria-describedby="webhook-destination-help" placeholder="https://example.com/webhooks/pesaguard" disabled={saving} />
                    <small id="webhook-destination-help">{urlTouched && !!url && !validDestination(url)
                      ? "Enter a valid HTTPS URL without credentials or a fragment."
                      : "Public HTTPS targets only. Redirects are not followed during delivery."}</small>
                  </label>
                  <label>
                    <span id="webhook-environment-label">Environment</span>
                    <input aria-labelledby="webhook-environment-label" value="Sandbox (Test)" readOnly aria-describedby="webhook-environment-help"/>
                    <small id="webhook-environment-help">This drawer uses your workspace’s managed Test environment. It cannot create a Production endpoint.</small>
                  </label>
                </fieldset>
                <fieldset className="webhook-drawer-section">
                  <legend>Event subscriptions</legend>
                  <p className="field-help">Save the endpoint first, then manage subscriptions in Settings. Registered definitions below are not a guarantee of outbound delivery.</p>
                  {loading ? <p className="field-help" role="status">Loading registry categories…</p> : catalogUnavailable ?
                    <p className="field-help">The event registry is unavailable. You can still register a destination.</p> :
                    Array.from(categories.entries()).sort(([a],[b])=>a.localeCompare(b)).map(([category,types])=>
                      <details className="webhook-catalog-group" key={category}>
                        <summary>{category.replaceAll("_"," ")} <span className="field-help">({types.length})</span></summary>
                        <ul>{types.map(type=><li key={`${type.name}:${type.version}`}>
                          <code>{type.name}</code> <span className="field-help">v{type.version} · {type.lifecycle.toLowerCase()}</span>
                        </li>)}</ul>
                      </details>)}
                </fieldset>
                <div className="webhooks-dialog-security"><ShieldCheck size={16}/><span>Signing is enabled by the Developer API. The signing secret is shown once after creation.</span></div>
                <div className="webhooks-dialog-actions">
                  <button className="button button--secondary" type="button" disabled={saving} onClick={closeDialog}>Cancel</button>
                  <button className="button button--primary" type="submit" disabled={saving || !projectId || !environmentId || !endpointName.trim() || !validDestination(url)}>
                    {saving ? "Registering…" : "Create webhook"}
                  </button>
                </div>
              </ValidatedForm>
            ) : (
              <div className="webhooks-secret-content">
                <div className="webhooks-secret-info">
                  <KeyRound size={17} />
                  <span><strong>{created?.endpoint.name ?? "Webhook endpoint"}</strong><small>{created?.endpoint.url ?? "Signing secret rotated"}</small></span>
                </div>
                <code className="webhooks-secret-value">{created?.signingSecret}</code>
                <p>This value will not be available after closing this dialog.</p>
                <div className="webhooks-dialog-actions">
                  <button className="button button--secondary" type="button" onClick={() => void copySecret()}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy secret"}</button>
                  <button className="button button--primary" type="button" onClick={()=>{
                    const id=created?.endpoint.id;
                    closeDialog();
                    if(id){setSelectedEndpointId(id);setSubscriptionEndpointId(id);setTab("settings");}
                  }}>I’ve saved it</button>
                </div>
              </div>
            )}
        </ManagedWebhookDialog>
      )}
    </>
  );
}
