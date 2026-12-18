import { Activity, ArrowRight, Gauge, RefreshCw, Timer, Webhook } from "lucide-react";
import { useEffect, useState } from "react";
import type { PageId } from "../../app/routes";
import { useAuth } from "../../context/AuthContext";
import { apiData } from "../../lib/api";

type UsageRange = "24h" | "7d" | "30d";
type UsagePoint = { windowStart: string; successfulRequests: number; failedRequests: number };
type Usage = {
  summary: { totalRequests: number; errorRate: number; p95LatencyMs: number };
  points: UsagePoint[];
};
type DeliveryPage = { items: { status: string }[]; totalElements: number };
type MetricSource<T> =
  | { state: "ready"; value: T }
  | { state: "loading" | "unavailable" | "restricted" | "no-context" };

const ranges: Record<UsageRange, { hours: number; label: string }> = {
  "24h": { hours: 24, label: "Last 24 hours" },
  "7d": { hours: 168, label: "Last 7 days" },
  "30d": { hours: 720, label: "Last 30 days" },
};
const formatNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const formatPercent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 });
const formatBucket = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

function nonnegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function MetricPanel<T>({ source, value, detail, label, icon: Icon, destination, onNavigate }: {
  source: MetricSource<T>;
  value: (record: T) => string;
  detail: string;
  label: string;
  icon: typeof Activity;
  destination: PageId;
  onNavigate: (page: PageId) => void;
}) {
  const statusText = {
    loading: "Loading…",
    unavailable: "Could not load data",
    restricted: "Not available for your access",
    "no-context": "Create an API key to connect your integration",
  };
  return (
    <article className="workspace-metric">
      <span className="workspace-metric-icon"><Icon size={17} aria-hidden="true" /></span>
      <h3>{label}</h3>
      <strong>{source.state === "ready" ? value(source.value) : "—"}</strong>
      <p>{source.state === "ready" ? detail : statusText[source.state]}</p>
      {source.state === "ready" && <button type="button" onClick={() => onNavigate(destination)} aria-label={`View ${label.toLowerCase()} details`}>View details <ArrowRight size={13} aria-hidden="true" /></button>}
    </article>
  );
}

export function DashboardMonitor({ onNavigate, projectId, environmentId, environmentName, usageEnabled, webhooksEnabled }: {
  onNavigate: (page: PageId) => void;
  projectId?: string;
  environmentId?: string;
  environmentName?: string;
  usageEnabled: boolean;
  webhooksEnabled: boolean;
}) {
  const { hasPermission, permissionsLoaded, isAuthenticated } = useAuth();
  const [range, setRange] = useState<UsageRange>("24h");
  const [refresh, setRefresh] = useState(0);
  const [usage, setUsage] = useState<{ key: string; source: MetricSource<Usage> }>();
  const [deliveries, setDeliveries] = useState<{ key: string; source: MetricSource<DeliveryPage> }>();

  const canReadUsage = isAuthenticated && permissionsLoaded && usageEnabled && hasPermission("usage:read");
  const canReadDeliveries = isAuthenticated && permissionsLoaded && webhooksEnabled && hasPermission("webhook:read");
  const contextKey = projectId && environmentId ? JSON.stringify([projectId, environmentId, refresh]) : "";
  const usageKey = JSON.stringify([contextKey, range]);

  useEffect(() => {
    if (!canReadUsage || !projectId || !environmentId) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setUsage({ key: usageKey, source: { state: "unavailable" } });
      controller.abort();
    }, 10_000);
    const to = new Date();
    const from = new Date(to.getTime() - ranges[range].hours * 3_600_000);
    const params = new URLSearchParams({ projectId, environmentId, from: from.toISOString(), to: to.toISOString() });
    void apiData<Usage>(`/api/v1/usage?${params}`, { signal: controller.signal })
      .then((data) => {
        if (!data?.summary || !Array.isArray(data.points)) throw new Error("Invalid usage response");
        if (!controller.signal.aborted) setUsage({ key: usageKey, source: { state: "ready", value: data } });
      })
      .catch(() => { if (!controller.signal.aborted) setUsage({ key: usageKey, source: { state: "unavailable" } }); })
      .finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [canReadUsage, projectId, environmentId, usageKey, range]);

  useEffect(() => {
    if (!canReadDeliveries || !projectId || !environmentId) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setDeliveries({ key: contextKey, source: { state: "unavailable" } });
      controller.abort();
    }, 10_000);
    const params = new URLSearchParams({ projectId, environmentId, page: "0", size: "12" });
    void apiData<DeliveryPage>(`/api/v1/events/deliveries?${params}`, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items) || !nonnegative(data.totalElements)) throw new Error("Invalid deliveries response");
        if (!controller.signal.aborted) setDeliveries({ key: contextKey, source: { state: "ready", value: data } });
      })
      .catch(() => { if (!controller.signal.aborted) setDeliveries({ key: contextKey, source: { state: "unavailable" } }); })
      .finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [canReadDeliveries, projectId, environmentId, contextKey]);

  const sourceFor = <T,>(allowed: boolean, source: { key: string; source: MetricSource<T> } | undefined, key: string): MetricSource<T> =>
    !permissionsLoaded ? { state: "loading" } : !allowed ? { state: "restricted" } : !contextKey ? { state: "no-context" }
      : source?.key === key ? source.source : { state: "loading" };
  const usageSource = sourceFor(canReadUsage, usage, usageKey);
  const deliverySource = sourceFor(canReadDeliveries, deliveries, contextKey);
  const points = usageSource.state === "ready" ? usageSource.value.points
    .filter((point) => Number.isFinite(Date.parse(point.windowStart)) && nonnegative(point.successfulRequests) && nonnegative(point.failedRequests))
    .sort((a, b) => Date.parse(a.windowStart) - Date.parse(b.windowStart)).slice(-12) : [];
  const scale = Math.max(1, ...points.map((point) => point.successfulRequests + point.failedRequests));
  const observed = deliverySource.state === "ready" ? deliverySource.value.items : [];
  const delivered = observed.filter((item) => item.status === "DELIVERED").length;
  const failed = observed.filter((item) => ["FAILED", "DEAD_LETTERED"].includes(item.status)).length;
  const other = observed.length - delivered - failed;

  return (
    <section className="workspace-activity" aria-labelledby="workspace-activity-title">
      <header className="workspace-activity-heading">
        <div><h2 id="workspace-activity-title">Integration activity</h2><p>{environmentName ? `Showing ${environmentName} only` : "Activity appears after you create your first API key."}</p></div>
        <div className="workspace-range-controls">
          <label className="visually-hidden" htmlFor="workspace-usage-range">Usage time range</label>
          <select id="workspace-usage-range" value={range} onChange={(event) => setRange(event.target.value as UsageRange)} disabled={!canReadUsage}>
            {Object.entries(ranges).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
          </select>
          <button className="button button--secondary" type="button" onClick={() => setRefresh((id) => id + 1)} disabled={!contextKey || (!canReadUsage && !canReadDeliveries)}><RefreshCw size={14} aria-hidden="true" />Refresh</button>
        </div>
      </header>
      <div className="workspace-metrics">
        {usageEnabled && <>
          <MetricPanel label="API requests" icon={Activity} source={usageSource} value={({ summary }) => nonnegative(summary.totalRequests) ? formatNumber.format(summary.totalRequests) : "—"} detail={ranges[range].label} destination="usage" onNavigate={onNavigate} />
          <MetricPanel label="Error rate" icon={Gauge} source={usageSource} value={({ summary }) => summary.totalRequests > 0 && nonnegative(summary.errorRate) && summary.errorRate <= 1 ? formatPercent.format(summary.errorRate) : "—"} detail={ranges[range].label} destination="logs" onNavigate={onNavigate} />
          <MetricPanel label="p95 latency" icon={Timer} source={usageSource} value={({ summary }) => summary.totalRequests > 0 && nonnegative(summary.p95LatencyMs) ? `${formatNumber.format(summary.p95LatencyMs)} ms` : "—"} detail={ranges[range].label} destination="usage" onNavigate={onNavigate} />
        </>}
        {webhooksEnabled && <MetricPanel label="Webhook delivery attempts" icon={Webhook} source={deliverySource} value={(result) => formatNumber.format(result.totalElements)} detail="Production attempts · all time" destination="webhooks" onNavigate={onNavigate} />}
      </div>
      <div className="workspace-activity-details">
        {usageEnabled && <article className="workspace-activity-panel">
          <h3>Requests by interval</h3><p>{ranges[range].label}. Latest 12 reported intervals, in UTC.</p>
          {usageSource.state !== "ready"
            ? <p className="workspace-activity-empty">{usageSource.state === "loading" ? "Loading API usage…" : "API usage is not available for this selection."}</p>
            : points.length === 0
              ? <p className="workspace-activity-empty">No request intervals were recorded for this period.</p>
              : <div className="workspace-usage-chart" role="list" aria-label="API requests by UTC interval">
                  {points.map((point) => <div className="workspace-usage-bucket" role="listitem" key={point.windowStart}>
                    <time dateTime={point.windowStart}>{formatBucket.format(Date.parse(point.windowStart))}</time>
                    <div className="workspace-usage-bar" aria-hidden="true">
                      <span style={{ inlineSize: `${100 * point.successfulRequests / scale}%` }} />
                      <span style={{ inlineSize: `${100 * point.failedRequests / scale}%` }} />
                    </div>
                    <small>{formatNumber.format(point.successfulRequests)} successful · {formatNumber.format(point.failedRequests)} failed</small>
                  </div>)}
                </div>}
        </article>}
        {webhooksEnabled && <article className="workspace-activity-panel">
          <h3>Recent webhook outcomes</h3><p>Latest 12 production delivery attempts, independent of the usage range.</p>
          {deliverySource.state !== "ready"
            ? <p className="workspace-activity-empty">{deliverySource.state === "loading" ? "Loading webhook activity…" : "Webhook activity is not available for this selection."}</p>
            : !observed.length
              ? <p className="workspace-activity-empty">No delivery attempts recorded.</p>
              : <dl className="workspace-delivery-outcomes"><div><dt>Delivered</dt><dd>{delivered}</dd></div><div><dt>Failed or dead-lettered</dt><dd>{failed}</dd></div><div><dt>Other states</dt><dd>{other}</dd></div></dl>}
        </article>}
      </div>
    </section>
  );
}
