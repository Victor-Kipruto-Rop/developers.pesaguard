import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, CheckCircle2, KeyRound, RefreshCw, ShieldCheck } from "lucide-react";
import { ValidatedForm } from "../../components/forms/ValidatedForm";
import { ActionFeedback } from "../../components/ui/ToastProvider";
import { apiData } from "../../lib/api";
import { getUserMessage } from "../../lib/errors";
import { canIssueProductionKey, productionRequestState, selectProductionRequest, type ProductionRequest } from "./productionAccess";
import "./production-access.css";

const path = "/api/v1/production-access/requests";
const copy: Record<string, [string, string]> = {
  NONE: ["Request production access", "Send the integration details once for this environment. You can keep testing in Sandbox while the team reviews them."],
  PENDING: ["Request received", "Your request is in the review queue. You don't need to submit it again."],
  UNDER_REVIEW: ["Under review", "The review team is checking your integration details."],
  APPROVED: ["Approved, awaiting activation", "The team approved your request. Key creation opens when the grant is activated."],
  ACTIVATION_REQUIRED: ["Activation not confirmed", "The API has not confirmed an active grant. Refresh or contact Developer Support."],
  ACTIVE: ["Production access active", "Create scoped keys under this grant without another application. Go Live still controls when live traffic can start."],
  SUSPENDED: ["Production access suspended", "Contact Developer Support about restoring this grant."],
  REJECTED: ["Request declined", "Review your integration details before submitting a new request."],
  CANCELLED: ["Request cancelled", "Submit a new request when your integration is ready."],
  REVOKED: ["Production access revoked", "Contact Developer Support before starting another application."],
  EXPIRED: ["Production access expired", "Submit a new request to renew access to this environment."],
};

export function useProductionAccess(projectId: string, environmentId: string, organizationId: string, enabled: boolean) {
  const [reload, setReload] = useState(0);
  const scope = enabled && projectId && environmentId && organizationId ? JSON.stringify([organizationId, projectId, environmentId, reload]) : "";
  const [result, setResult] = useState<{ scope: string; items: ProductionRequest[]; error?: string }>();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    void apiData<ProductionRequest[]>(path, { signal: controller.signal })
      .then((items) => {
        if (!Array.isArray(items)) throw new Error("Invalid access response");
        if (!controller.signal.aborted) setResult({ scope, items });
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ scope, items: [], error: getUserMessage(error, "Could not check production access.") });
      });
    return () => controller.abort();
  }, [scope]);
  const settled = !!scope && result?.scope === scope;
  const request = settled ? selectProductionRequest(result.items, projectId, environmentId) : undefined;
  useEffect(() => {
    if (!request?.expiresAt) return;
    const delay = Date.parse(request.expiresAt) - Date.now();
    if (!Number.isFinite(delay) || delay <= 0) return;
    const timer = window.setInterval(() => tick((value) => value + 1), Math.min(delay + 50, 30_000));
    return () => window.clearInterval(timer);
  }, [request?.expiresAt]);
  return {
    request,
    loading: !!scope && !settled,
    error: settled ? result.error : undefined,
    canIssue: canIssueProductionKey(request),
    refresh: () => setReload((value) => value + 1),
    record: (item: ProductionRequest) => setResult((current) => current?.scope === scope
      ? { scope, items: [item, ...current.items.filter((existing) => existing.id !== item.id)] } : current),
  };
}

type Scope = { name: string; description: string };
type Props = {
  access: ReturnType<typeof useProductionAccess>;
  project: { id: string; name: string; description?: string };
  environment: { id: string; name: string; status: string };
  organizationName: string;
  scopes: Scope[];
  canRequest: boolean;
  canView: boolean;
  onCreate?: () => void;
  onGoLive: () => void;
  showReadiness?: boolean;
};

export function ProductionAccessPanel({ access, project, environment, organizationName, scopes, canRequest, canView, onCreate, onGoLive, showReadiness = true }: Props) {
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; message: string }>();
  const [selected, setSelected] = useState<string[]>([]);
  const requestInFlight = useRef(false);
  const state = access.request ? productionRequestState(access.request) : "NONE";
  const editable = canRequest && environment.status === "ACTIVE" && ["NONE", "REJECTED", "CANCELLED", "EXPIRED"].includes(state);
  const [title, description] = !canView
    ? ["Production access is restricted", "Ask a workspace owner with production access permission to view or request a grant."]
    : access.loading ? ["Checking production access", "Loading the current approval for this project and environment."]
    : access.error ? ["Production access unavailable", "We could not confirm access. Refresh before requesting or creating a key."]
    : copy[state] ?? ["Production access not confirmed", "Refresh or contact Developer Support before creating a key."];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestInFlight.current || !editable || access.loading || access.error) return;
    if (!selected.length || selected.join(", ").length > 1000) {
      setFeedback({ kind: "error", message: "Choose at least one supported API scope and keep the selection under 1,000 characters." });
      return;
    }
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const intendedApiUsage = value("intendedApiUsage");
    const payload = {
      environmentId: environment.id,
      applicationName: value("applicationName"),
      organizationDetails: value("organizationDetails"),
      intendedApiUsage,
      reason: intendedApiUsage,
      requestedScopes: selected.join(", "),
      requestedLimits: value("requestedLimits"),
      integrationInformation: value("integrationInformation"),
      securityInformation: value("securityInformation"),
    };
    if (payload.applicationName.length < 2 || payload.organizationDetails.length < 10 || intendedApiUsage.length < 10
        || payload.requestedLimits.length < 2 || payload.integrationInformation.length < 10 || payload.securityInformation.length < 10) {
      setFeedback({ kind: "error", message: "Complete all required details before submitting." });
      return;
    }
    requestInFlight.current = true;
    setSending(true);
    setFeedback(undefined);
    try {
      const created = await apiData<ProductionRequest>(`/api/v1/production-access/projects/${encodeURIComponent(project.id)}/requests`, {
        method: "POST", body: JSON.stringify(payload), requestPolicy: { timeoutMs: 30000, retryCount: 0 },
      });
      if (!created?.id || created.projectId !== project.id || created.environmentId !== environment.id) {
        throw new Error("The request receipt could not be verified.");
      }
      access.record(created);
      setEditing(false);
      setFeedback({ kind: "success", message: "Production access request sent." });
    } catch (cause) {
      setEditing(false);
      access.refresh();
      setFeedback({ kind: "error", message: `${getUserMessage(cause, "Could not confirm submission.")} Check the refreshed status before trying again.` });
    } finally {
      requestInFlight.current = false;
      setSending(false);
    }
  }

  return <section className="panel production-access-panel" aria-label="Production access">
    <div className="production-access-summary">
      <span className="production-access-icon">{access.canIssue ? <CheckCircle2 size={20} /> : <ShieldCheck size={20} />}</span>
      <div><span className="section-eyebrow">PRODUCTION ACCESS</span><h2 aria-live="polite">{title}</h2><p>{description}</p>
        <small>{project.name} · {environment.name}{access.request && !access.loading && !access.error
          ? ` · Request ${access.request.id.slice(0, 8)}${access.request.expiresAt ? ` · Grant expiry ${new Date(access.request.expiresAt).toLocaleString()}` : ""}` : ""}</small>
        {environment.status !== "ACTIVE" && <p>This environment is not active.</p>}
      </div>
      <div className="production-access-actions">
        {canView && !editing && <button type="button" className="button button--secondary" onClick={access.refresh} disabled={access.loading || sending}><RefreshCw size={15} /> Refresh status</button>}
        {editable && !access.loading && !access.error && !editing && <button type="button" className="button button--primary" onClick={() => {
          setSelected(access.request?.requestedScopes?.split(",").map((name) => name.trim()).filter((name) => scopes.some((scope) => scope.name === name)) ?? []);
          setFeedback(undefined);
          setEditing(true);
        }}>Request access</button>}
        {access.canIssue && onCreate && environment.status === "ACTIVE" && <button type="button" className="button button--primary" onClick={onCreate}><KeyRound size={15} /> Create production key</button>}
        {showReadiness && access.canIssue && <button type="button" className="button button--secondary" onClick={onGoLive}>Go-Live readiness <ArrowUpRight size={15} /></button>}
      </div>
    </div>
    <ActionFeedback kind={feedback?.kind ?? "error"} message={feedback?.message ?? access.error} />
    {editing && editable && !access.loading && !access.error && <ValidatedForm onSubmit={(event) => void submit(event)} className="production-access-form">
      <div><h3>Integration details</h3><p>Confirm the prefilled information. Don’t enter API keys, passwords, or payment records.</p></div>
      <fieldset disabled={sending} className="production-access-fields">
        <label>Application name <input name="applicationName" className="field-control" defaultValue={access.request?.applicationName || project.name} minLength={2} maxLength={160} required /></label>
        <label>Organization details <input name="organizationDetails" className="field-control" defaultValue={access.request?.organizationDetails || organizationName} placeholder="Organization name and business context" minLength={10} maxLength={2000} required /></label>
        <label>What will the integration do, and why does it need live access? <textarea name="intendedApiUsage" className="field-control" defaultValue={access.request?.intendedApiUsage || project.description || ""} minLength={10} maxLength={1000} required /></label>
        <label>Expected traffic <input name="requestedLimits" className="field-control" defaultValue={access.request?.requestedLimits} placeholder="Expected requests per minute or day" minLength={2} maxLength={1000} required /></label>
        <label>Integration setup <textarea name="integrationInformation" className="field-control" defaultValue={access.request?.integrationInformation} placeholder="Where the integration runs and how you tested it" minLength={10} maxLength={2000} required /></label>
        <label>Security controls <textarea name="securityInformation" className="field-control" defaultValue={access.request?.securityInformation} placeholder="How you store keys and restrict access" minLength={10} maxLength={2000} required /></label>
        <fieldset className="production-access-scopes"><legend>Required API scopes</legend>
          {scopes.length ? scopes.map((scope) => <label key={scope.name}><input type="checkbox" checked={selected.includes(scope.name)} onChange={(e) => setSelected((current) => e.target.checked ? [...current, scope.name] : current.filter((name) => name !== scope.name))} /><span><strong>{scope.name}</strong><small>{scope.description}</small></span></label>)
            : <p>No assignable scopes were loaded. Refresh and try again.</p>}
        </fieldset>
      </fieldset>
      <div className="production-access-actions"><button className="button button--secondary" type="button" disabled={sending} onClick={() => { setEditing(false); setFeedback(undefined); }}>Cancel</button><button className="button button--primary" type="submit" disabled={sending || scopes.length === 0}>{sending ? "Submitting…" : "Submit for review"}</button></div>
    </ValidatedForm>}
  </section>;
}
