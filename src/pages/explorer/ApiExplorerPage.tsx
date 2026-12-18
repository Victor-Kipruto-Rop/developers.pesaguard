import { useToast } from "../../components/ui/ToastProvider";
import { getUserMessage } from "../../lib/errors";
import { useEffect, useState } from "react";
import { Check, Clipboard, Eye, EyeOff, KeyRound, Play, ShieldCheck, Terminal, Timer } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { API_BASE_URL as PORTAL_API_BASE_URL, ApiError, NetworkRequestError, apiData } from "../../lib/api";
import { copyTextToClipboard } from "../../lib/clipboard";
import { useDeveloperWorkspace } from "../../components/layout/AppShell";

type Endpoint = {
  id: string;
  label: string;
  path: string;
  description: string;
  scope?: string;
};
type AuthenticationMode = "session" | "api-key";
type ApiEnvironment = {
  id: string;
  projectId: string;
  name: string;
  type: string;
  status: string;
  baseUrl: string;
};

const sessionEndpoints: Endpoint[] = [
  { id: "organization", label: "Personal workspace", path: "/api/v1/organization", description: "Read the personal workspace associated with your signed-in session." },
  { id: "members", label: "Organization members", path: "/api/v1/organization/members", description: "Read persisted member and invitation status records." },
  { id: "sessions", label: "Active sessions", path: "/api/v1/auth/sessions", description: "List sessions owned by your signed-in account." },
  { id: "audit", label: "Audit events", path: "/api/v1/audit-events?page=0&size=20", description: "Read the latest organization-scoped audit records." },
  { id: "notifications", label: "Notification inbox", path: "/api/v1/notifications", description: "Read saved notifications and their current read state." },
  { id: "sandboxes", label: "Sandbox instances", path: "/api/v1/sandboxes", description: "List persisted sandbox instances for this organization." },
];

const apiKeyEndpoints: Endpoint[] = [
  { id: "usage", label: "Usage summary", path: "/api/v1/key-data/usage", description: "Usage totals scoped to this Test key.", scope: "usage:read" },
  { id: "audit", label: "Test audit events", path: "/api/v1/key-data/audit-events?page=0&size=20", description: "A page of persisted Test audit events.", scope: "audit:read" },
  { id: "events", label: "Test events", path: "/api/v1/key-data/events?page=0&size=20", description: "Recent event records available to this Test key.", scope: "events:read" },
  { id: "event-catalog", label: "Event catalog", path: "/api/v1/key-data/events/catalog", description: "Active and deprecated event definitions.", scope: "events:read" },
  { id: "subscriptions", label: "Event subscriptions", path: "/api/v1/key-data/events/subscriptions", description: "Subscriptions available to this Test key.", scope: "events:read" },
  { id: "deliveries", label: "Event deliveries", path: "/api/v1/key-data/events/deliveries", description: "Delivery attempts available to this Test key.", scope: "events:read" },
  { id: "webhooks", label: "Webhook endpoints", path: "/api/v1/key-data/webhooks", description: "Webhook endpoints available to this Test key.", scope: "webhooks:read" },
];

export function ApiExplorerPage() {
  const { showToast } = useToast();
  const [authenticationMode, setAuthenticationMode] = useState<AuthenticationMode>("session");
  const [apiKey, setApiKey] = useState("");
  const [apiKeyVisible, setApiKeyVisible] = useState(false);
  const { testContext, loading: testContextLoading } = useDeveloperWorkspace();
  const projectId = testContext?.projectId;
  const environmentId = testContext?.environmentId;
  const [testEnvironment, setTestEnvironment] = useState<ApiEnvironment>();
  const [environmentError, setEnvironmentError] = useState("");
  const [environmentLoading, setEnvironmentLoading] = useState(false);
  const [endpointId, setEndpointId] = useState(sessionEndpoints[0].id);
  const [response, setResponse] = useState("");
  const [error, setError] = useState("");
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [requestPolicy, setRequestPolicy] = useState<{ timeoutMs: number; retryCount: number } | null>(null);
  const [policyLoading, setPolicyLoading] = useState(true);
  const [preferencesError, setPreferencesError] = useState("");
  const [policyRetry, setPolicyRetry] = useState(0);
  const [copyState, setCopyState] = useState<"idle" | "request" | "response">("idle");

  const availableEndpoints = authenticationMode === "session" ? sessionEndpoints : apiKeyEndpoints;
  const endpoint = availableEndpoints.find((item) => item.id === endpointId) ?? availableEndpoints[0];
  const exampleToken = authenticationMode === "api-key" ? "$PESAGUARD_API_KEY" : "$PESAGUARD_ACCESS_TOKEN";
  const selectedEnvironment = testEnvironment?.id === environmentId && testEnvironment?.projectId === projectId
    ? testEnvironment : undefined;
  const testKeyEntered = apiKey.trim().startsWith("pgk_sbx_");
  const requestBaseUrl = authenticationMode === "api-key"
    ? selectedEnvironment?.baseUrl?.replace(/\/+$/, "") ?? ""
    : PORTAL_API_BASE_URL;
  const curlExample = `curl --request GET "${requestBaseUrl}${endpoint.path}" \\
  --header "Accept: application/json" \\
  --header "Authorization: Bearer ${exampleToken}"`;

  useEffect(() => {
    setApiKey("");
    setApiKeyVisible(false);
    setTestEnvironment(undefined);
    setEnvironmentError("");
    if (authenticationMode !== "api-key" || !projectId || !environmentId) {
      setEnvironmentLoading(false);
      return;
    }
    const controller = new AbortController();
    setEnvironmentLoading(true);
    void apiData<ApiEnvironment[]>(`/api/v1/projects/${encodeURIComponent(projectId)}/environments`, { signal: controller.signal })
      .then((items) => {
        const trustedTest = Array.isArray(items) ? items.find((item) => item.id === environmentId
          && item.projectId === projectId && item.status === "ACTIVE" && item.type === "SANDBOX") : undefined;
        if (!trustedTest?.baseUrl) throw new Error("Test API details unavailable");
        if (!controller.signal.aborted) setTestEnvironment(trustedTest);
      })
      .catch(() => { if (!controller.signal.aborted) setEnvironmentError("The API did not confirm a Test base URL."); })
      .finally(() => { if (!controller.signal.aborted) setEnvironmentLoading(false); });
    return () => controller.abort();
  }, [authenticationMode, projectId, environmentId]);

  useEffect(() => {
    let active = true;
    setPolicyLoading(true);
    setPreferencesError("");
    apiData<{ requestTimeoutMs: number; retryCount: number }>("/api/v1/developer/preferences")
      .then((preferences) => {
        if (active) {
          setRequestPolicy({
            timeoutMs: preferences.requestTimeoutMs,
            retryCount: preferences.retryCount,
          });
        }
      })
      .catch((cause: unknown) => {
        if (active) setPreferencesError(getUserMessage(cause, "Unable to load request preferences."));
      })
      .finally(() => {
        if (active) setPolicyLoading(false);
      });
    return () => { active = false; };
  }, [policyRetry]);

  function clearResult() {
    setResponse("");
    setError("");
    setDurationMs(null);
    setCopyState("idle");
  }

  function selectAuthentication(mode: AuthenticationMode) {
    if (mode === authenticationMode) return;
    setAuthenticationMode(mode);
    setEndpointId((mode === "session" ? sessionEndpoints : apiKeyEndpoints)[0].id);
    setApiKey("");
    setApiKeyVisible(false);
    clearResult();
  }

  async function sendRequest() {
    if (!requestPolicy || (authenticationMode === "api-key"
      && (!testKeyEntered || !selectedEnvironment || !requestBaseUrl))) return;
    setLoading(true);
    clearResult();
    const startedAt = performance.now();
    try {
      const data = await apiData<unknown>(endpoint.path, authenticationMode === "api-key"
        ? {
          anonymous: true,
          headers: { Authorization: `Bearer ${apiKey.trim()}` },
          requestPolicy,
          baseUrl: requestBaseUrl,
        }
        : { requestPolicy });
      setResponse(data === undefined ? "No response body returned." : JSON.stringify(data, null, 2));
    } catch (requestError) {
      if (requestError instanceof ApiError) {
        const reference = requestError.supportReference
          ? `\nReference: ${requestError.supportReference}`
          : "";
        setError(`Request failed\n\n${getUserMessage(requestError, "We couldn't complete this request. Please try again.")}\n\nStatus: ${requestError.status}${reference}`);
      } else {
        setError(requestError instanceof NetworkRequestError
          ? getUserMessage(requestError)
          : "We couldn't complete this request. Please try again.");
      }
    } finally {
      setDurationMs(Math.round(performance.now() - startedAt));
      setLoading(false);
      if (authenticationMode === "api-key") {
        setApiKey("");
        setApiKeyVisible(false);
      }
    }
  }

  async function copyText(text: string, kind: "request" | "response") {
    try {
      await copyTextToClipboard(text);
      showToast({ kind: "success", title: kind === "request" ? "Request copied" : "Response copied" });
      setCopyState(kind);
      window.setTimeout(() => setCopyState((current) => current === kind ? "idle" : current), 1800);
    } catch {
      showToast({ kind: "warning", title: "Clipboard unavailable", message: "Select and copy the text manually." });
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="DEVELOPER TOOLS"
        title="API Explorer"
        description="Choose a supported endpoint, send a real read-only request, and inspect the response from your PesaGuard server."
      />

      <div className="api-live-workbench">
        <div className="api-live-workbench-heading">
          <div>
            <span className="section-eyebrow">INTERACTIVE WORKBENCH</span>
            <h2>Make a safe test request</h2>
            <p>Explore supported endpoints with scoped credentials. Requests are read-only and secrets are cleared after use.</p>
          </div>
          <div className="api-live-workbench-badges" aria-label="Explorer capabilities">
            <span><ShieldCheck size={13} />GET only</span>
            <span><KeyRound size={13} />Scoped access</span>
            {authenticationMode === "api-key" && <span><Terminal size={13} />Environment host</span>}
          </div>
        </div>
        <section className="api-live-explorer" aria-label="API request explorer">
        <div className="panel api-live-request">
          <div className="api-live-heading">
            <div>
              <span className="section-eyebrow">REQUEST BUILDER</span>
              <h2>Try an endpoint</h2>
              <p>Requests are sent to your configured API server. This explorer only makes GET requests.</p>
            </div>
            <span className="api-live-readonly"><ShieldCheck size={14} />Read-only</span>
          </div>

          <fieldset className="api-live-auth">
            <legend>Choose authentication</legend>
            <div className="api-live-auth-options">
              <button type="button" className={authenticationMode === "session" ? "is-active" : ""} aria-pressed={authenticationMode === "session"} onClick={() => selectAuthentication("session")}>
                <ShieldCheck size={15} /><span><strong>Portal session</strong><small>Use your current sign-in</small></span>
              </button>
              <button type="button" className={authenticationMode === "api-key" ? "is-active" : ""} aria-pressed={authenticationMode === "api-key"} onClick={() => selectAuthentication("api-key")}>
                <KeyRound size={15} /><span><strong>API key</strong><small>Use a Test key</small></span>
              </button>
            </div>
          </fieldset>

          {authenticationMode === "api-key" && (
            <>
              {testContextLoading || environmentLoading
                ? <p className="field-help" role="status">Checking your managed Test connection…</p>
                : !testContext ? <p className="field-help" role="status">Open API Keys to create a Test key before using it here.</p>
                : environmentError && <p className="workflow-error" role="alert">{environmentError}</p>}
              {selectedEnvironment && <div className="api-live-environment-url">
                <span>Test API URL</span><code>{selectedEnvironment.baseUrl}</code>
                <small>API-key requests go directly to this environment host so the API validates the key against Test.</small>
              </div>}
              <div className="api-live-label">
                  <label htmlFor="api-live-api-key">API key</label>
                  <span className="api-live-secret-field">
                    <input id="api-live-api-key" className="field-control" type={apiKeyVisible ? "text" : "password"} autoComplete="off" spellCheck={false} aria-describedby="api-live-api-key-help" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Paste a Test API key" disabled={!selectedEnvironment} />
                    <button
                      className="api-live-secret-toggle"
                      type="button"
                      aria-label={apiKeyVisible ? "Hide API key" : "Show API key"}
                      aria-pressed={apiKeyVisible}
                      onClick={() => setApiKeyVisible((visible) => !visible)}
                      disabled={!apiKey}
                    >
                      {apiKeyVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </span>
                  <span id="api-live-api-key-help" className="api-live-description">Use a Test key only. Live keys should stay on your server. The pasted Test key is cleared after the request.</span>
                </div>
            </>
          )}

          <label className="api-live-label">
            Endpoint
            <select className="field-control" value={endpoint.id} onChange={(event) => { setEndpointId(event.target.value); clearResult(); }}>
              {availableEndpoints.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <p className="api-live-description api-live-endpoint-description">{endpoint.description}{endpoint.scope && <> Required scope: <code>{endpoint.scope}</code>.</>}</p>

          <div className="api-live-request-preview">
            <div className="api-live-selected">
              <span className="api-live-method">GET</span>
              <code>{endpoint.path}</code>
            </div>
            <span className="api-live-host">{requestBaseUrl || "Test API host not confirmed"}</span>
            {endpoint.scope && <span className="api-live-scope">Required API-key scope <code>{endpoint.scope}</code></span>}
          </div>

          <div className="api-live-policy">
            <span><Timer size={14} />Request policy</span>
            {requestPolicy
              ? <small>{requestPolicy.timeoutMs.toLocaleString()} ms timeout · {requestPolicy.retryCount} safe retries</small>
              : <small>{policyLoading ? "Loading your saved preferences…" : "Unavailable"}</small>}
          </div>
          {preferencesError && <div className="api-live-policy-error" role="alert">
            <span>Could not load request preferences: {preferencesError}</span>
            <button type="button" className="text-button" onClick={() => setPolicyRetry((retry) => retry + 1)}>Try again</button>
          </div>}

          <details className="api-live-curl">
            <summary><Terminal size={14} />View cURL example</summary>
            <pre>{curlExample}</pre>
            <button className="text-button" type="button" onClick={() => void copyText(curlExample, "request")}>
              {copyState === "request" ? <Check size={14} /> : <Clipboard size={14} />}
              {copyState === "request" ? "Copied" : "Copy example"}
            </button>
          </details>

          <div className="api-live-actions">
            <button className="button button--primary" type="button" disabled={loading || !requestPolicy || (authenticationMode === "api-key" && (!testKeyEntered || !selectedEnvironment || !requestBaseUrl))} onClick={() => void sendRequest()}>
              <Play size={14} />{loading ? "Waiting for the server…" : "Send request"}
            </button>
          </div>
        </div>

        <section className="panel api-live-response" aria-label="Server response">
          <div className="api-live-heading api-live-response-heading">
            <div>
              <span className="section-eyebrow">LIVE SERVER RESPONSE</span>
              <h2>Response</h2>
              <p>{durationMs === null ? "Your response will appear here." : `Request completed in ${durationMs.toLocaleString()} ms.`}</p>
            </div>
            {response && <button className="button button--secondary api-live-copy" type="button" onClick={() => void copyText(response, "response")}>
              {copyState === "response" ? <Check size={14} /> : <Clipboard size={14} />}
              {copyState === "response" ? "Copied" : "Copy response"}
            </button>}
          </div>
          {error
            ? <pre className="api-live-output api-live-error" role="alert">{error}</pre>
            : response
              ? <pre className="api-live-output" aria-live="polite">{response}</pre>
              : <div className={`api-live-empty${loading ? " is-loading" : ""}`} aria-live="polite">
                <span className="api-live-empty-icon">{loading ? <Timer size={18} /> : <Terminal size={18} />}</span>
                <strong>{loading ? "Waiting for the server" : "Ready when you are"}</strong>
                <span>{loading ? "The request is in progress." : "Send a request to see live data from this endpoint."}</span>
              </div>}
        </section>
        </section>
      </div>
    </>
  );
}
