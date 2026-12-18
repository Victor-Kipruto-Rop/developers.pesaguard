import { DeveloperContactPage } from "../pages/public/DeveloperContactPage";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "../components/layout/AppShell";
import { UsagePage } from "../pages/analytics/UsagePage";
import { DebuggingPage } from "../pages/debugging/DebuggingPage";
import { LogsPage } from "../pages/logs/LogsPage";
import { ApiCatalogPage } from "../pages/apis/ApiCatalogPage";
import { ApiLifecyclePage } from "../pages/apis/ApiLifecyclePage";
import { ApiDetailsPage } from "../pages/apis/ApiDetailsPage";
import { ApiVersionsPage } from "../pages/apis/ApiVersionsPage";
import { EndpointPage } from "../pages/apis/EndpointPage";
import { AuditDetailsPage } from "../pages/audit/AuditDetailsPage";
import { AuditLogsPage } from "../pages/audit/AuditLogsPage";
import { ActivityPage } from "../pages/dashboard/ActivityPage";
import { OverviewPage } from "../pages/dashboard/OverviewPage";
import { SecurityPage } from "../pages/dashboard/SecurityPage";
import { ApiKeysPage } from "../pages/credentials/ApiKeysPage";
import { OAuthApplicationsPage } from "../pages/credentials/OAuthApplicationsPage";
import { ServiceAccountsPage } from "../pages/credentials/ServiceAccountsPage";
import { ApiExplorerPage } from "../pages/explorer/ApiExplorerPage";
import { NotFoundPage } from "../pages/errors/NotFoundPage";
import { ForbiddenPage } from "../pages/errors/ForbiddenPage";
import { SupportPage } from "../pages/support/SupportPage";
import { SandboxActivityPage } from "../pages/sandbox/SandboxActivityPage";
import { SandboxPage } from "../pages/sandbox/SandboxPage";
import { SandboxSettingsPage } from "../pages/sandbox/SandboxSettingsPage";
import { SecurityCenterPage } from "../pages/security/SecurityCenterPage";
import { SecurityEventsPage } from "../pages/security/SecurityEventsPage";
import { SessionsPage } from "../pages/security/SessionsPage";
import { FinancePage } from "../pages/finance/FinancePage";
import { readFinanceAvailability, type FinanceAvailability } from "../pages/finance/financeAccess";
import { TeamPage } from "../pages/team/TeamPage";
import { AccountSettingsPage } from "../pages/settings/AccountSettingsPage";
import { WebhooksPage } from "../pages/webhooks/WebhooksPage";
import { LoadTestingPage } from "../pages/load-testing/LoadTestingPage";
import { ReadOnlyLineagePage } from "../pages/events/ReadOnlyLineagePage";
import { EventsPage } from "../pages/events/EventsPage";
import { DeveloperOnboardingPage } from "../pages/onboarding/DeveloperOnboardingPage";
import { LoginPage, RegisterPage } from "../pages/auth/AuthPages";
import { DeveloperFaqPage } from "../pages/onboarding/DeveloperFaqPage";
import { DeveloperLegalPage } from "../pages/legal/DeveloperLegalPage";
import { PublicHomePage } from "../pages/public/PublicHomePage";
import { MaintenancePage } from "../pages/errors/MaintenancePage";
import { useAuth } from "../context/AuthContext";
import { apiData } from "../lib/api";
import { confirmLeavingUnsavedForm, installUnsavedChangesWarning } from "../lib/unsavedChanges";
import { featureForPage, isFeatureEnabled, type PlatformRuntimeStatus } from "../lib/runtimeFeatures";
import { isRetiredWorkspaceRoute, pageIds, type PageId } from "./routes";

function pageFromLocation(): { page: PageId; logId: string | null; apiKeyId?: string } {
  const pathname = window.location.pathname;
  const queryParams = new URLSearchParams(window.location.search);
  const apiKeyId = queryParams.get("apiKeyId") ?? undefined;
  const pageParam = queryParams.get("page");
  if (isRetiredWorkspaceRoute(pathname, pageParam) || /^\/api-keys\/?$/.test(pathname)) return { page: "api-keys", logId: null };
  if (/^\/go-live(?:\/|$)/.test(pathname)) return { page: "go-live", logId: null };
  if (pageParam && pageIds.includes(pageParam as (typeof pageIds)[number])) {
    return { page: pageParam as PageId, logId: null, ...(apiKeyId ? { apiKeyId } : {}) };
  }
  if (pathname === "/support" || pathname.startsWith("/support/")) {
    return { page: "support-hub", logId: null };
  }
  if (/^\/finance\/?$/.test(pathname)) return { page: "finance", logId: null };
  if (/^\/team\/?$/.test(pathname)) return { page: "team", logId: null };
  if (pathname === "/debugging") return { page: "debugging", logId: null };
  if (pathname === "/load-testing" || pathname === "/load-testing/") return { page: "load-testing", logId: null };
  if (pathname === "/events" || pathname === "/events/") return { page: "events", logId: null };
  if (pathname === "/logs" || pathname === "/logs/")   return { page: "logs", logId: null, ...(apiKeyId ? { apiKeyId } : {}) };
  const logMatch = pathname.match(/^\/logs\/([^/]+)\/?$/);
  if (logMatch) {
    try {
      return { page: "logs", logId: decodeURIComponent(logMatch[1]), ...(apiKeyId ? { apiKeyId } : {}) };
    } catch {
      return { page: "logs", logId: logMatch[1], ...(apiKeyId ? { apiKeyId } : {}) };
    }
  }
  return { page: "overview", logId: null };
}

const publicResourceRedirects: Record<string, string> = {
  "/docs": "https://docs.pesaguard.co.ke/",
  "/api-reference": "https://docs.pesaguard.co.ke/api-reference/",
  "/changelog": "https://docs.pesaguard.co.ke/changelog/",
  "/status": "https://status.pesaguard.co.ke/",
  "/support": "https://docs.pesaguard.co.ke/support/",
};

export default function App() {
  const { status, hasPermission, permissionsLoaded, logout, organization, user } = useAuth();
  const [runtimeStatus, setRuntimeStatus] = useState<PlatformRuntimeStatus | null>(null);
  const [financeRevision, setFinanceRevision] = useState(0);
  const [financeProbe, setFinanceProbe] = useState<{ key: string; value: FinanceAvailability } | null>(null);
  const financeIdentity = status === "authenticated" && organization?.id && user?.id
    ? JSON.stringify([organization.id, user.id, financeRevision]) : "";
  const financeAvailability: FinanceAvailability = financeProbe?.key === financeIdentity ? financeProbe.value : { state: "checking" };
  const [location, setLocation] = useState(pageFromLocation);
  const historyPosition = useRef(
    typeof window.history.state?.pesaguardHistoryIndex === "number"
      ? window.history.state.pesaguardHistoryIndex as number
      : 0,
  );
  const restoringHistory = useRef(false);
  const lastKnownUrl = useRef(window.location.href);
  const { page: activePage, logId, apiKeyId } = location;

  useEffect(() => {
    if (!financeIdentity) { setFinanceProbe(null); return; }
    const controller = new AbortController();
    void readFinanceAvailability(controller.signal).then((value) => {
      if (!controller.signal.aborted) setFinanceProbe({ key: financeIdentity, value });
    }).catch(() => {
      if (!controller.signal.aborted) setFinanceProbe({ key: financeIdentity, value: { state: "error" } });
    });
    return () => controller.abort();
  }, [financeIdentity]);

  useEffect(() => {
    document.documentElement.dataset.theme = "light";
    const state = window.history.state && typeof window.history.state === "object"
      ? window.history.state
      : {};
    window.history.replaceState(
      { ...state, pesaguardHistoryIndex: historyPosition.current },
      "",
      window.location.href,
    );
    return installUnsavedChangesWarning();
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiData<PlatformRuntimeStatus>("/api/v1/platform/status", { anonymous: true })
      .then((runtime) => { if (!cancelled) setRuntimeStatus(runtime); })
      .catch(() => {
        if (!cancelled) setRuntimeStatus({
          maintenanceMode: false,
          maintenanceMessage: "The developer platform is temporarily unavailable while updates are being applied.",
          maintenanceStartsAt: null,
          estimatedRecoveryAt: null,
          features: {},
        });
      });
    return () => { cancelled = true; };
  }, []);
  const resourcePath = window.location.pathname.replace(/\/$/, "") || "/";
  const legalDocument = resourcePath === "/terms" ? "terms"
    : resourcePath === "/privacy" ? "privacy"
      : null;
  const publicRedirect = resourcePath === "/support" && status === "authenticated"
    ? undefined
    : publicResourceRedirects[resourcePath];

  useEffect(() => {
    if (publicRedirect) window.location.replace(publicRedirect);
  }, [publicRedirect]);

  useEffect(() => {
    const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
    if (status === "checking") return;
    if (status !== "authenticated" && pathname === "/onboarding") {
      window.history.replaceState(window.history.state, "", "/login");
      lastKnownUrl.current = window.location.href;
      return;
    }
    if (status !== "authenticated") return;

    const exemptPath = pathname === "/terms" || pathname === "/privacy"
      || pathname === "/faqs" || pathname === "/accept-invitation";
    const authPath = ["/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/locked", "/onboarding"]
      .includes(pathname);
    // Return only to the fixed developer contact route, never an arbitrary URL.
    const returnToContact = pathname === "/login"
      && new URLSearchParams(window.location.search).get("return") === "contact";
    const nextPath = !exemptPath && authPath
      ? (returnToContact ? "/contact" : pathname === "/onboarding" ? "/?page=api-keys" : "/") : null;
    if (nextPath && pathname !== nextPath) {
      window.history.replaceState(window.history.state, "", nextPath);
      lastKnownUrl.current = window.location.href;
      setLocation(pageFromLocation());
    }
  }, [status]);

  useEffect(() => {
    function syncPath(event: PopStateEvent) {
      const nextIndex = typeof event.state?.pesaguardHistoryIndex === "number"
        ? event.state.pesaguardHistoryIndex as number
        : null;
      if (restoringHistory.current) {
        restoringHistory.current = false;
        if (nextIndex !== null) historyPosition.current = nextIndex;
        lastKnownUrl.current = window.location.href;
        return;
      }
      if (!confirmLeavingUnsavedForm()) {
        if (nextIndex !== null && nextIndex !== historyPosition.current) {
          restoringHistory.current = true;
          window.history.go(historyPosition.current - nextIndex);
        } else {
          window.history.pushState(
            { pesaguardHistoryIndex: historyPosition.current },
            "",
            lastKnownUrl.current,
          );
        }
        return;
      }
      if (nextIndex !== null) historyPosition.current = nextIndex;
      lastKnownUrl.current = window.location.href;
      setLocation(pageFromLocation());
    }
    window.addEventListener("popstate", syncPath);
    return () => window.removeEventListener("popstate", syncPath);
  }, []);

  useEffect(() => {
    function openSearchedLog(event: Event) {
      const requestId = (event as CustomEvent<string>).detail;
      if (typeof requestId === "string" && requestId.length > 0 && requestId.length <= 64) {
        openLog(requestId);
      }
    }
    window.addEventListener("pesaguard:open-log", openSearchedLog);
    return () => window.removeEventListener("pesaguard:open-log", openSearchedLog);
  }, [apiKeyId]);

  useEffect(() => {
    if (status !== "authenticated") return;
    const retiredRoute = isRetiredWorkspaceRoute(window.location.pathname, new URLSearchParams(window.location.search).get("page"));
    const canonicalPath = retiredRoute ? "/?page=api-keys" : activePage === "go-live" ? "/go-live" : null;
    if (canonicalPath && `${window.location.pathname}${window.location.search}` !== canonicalPath) {
      window.history.replaceState({ ...window.history.state, pesaguardHistoryIndex: historyPosition.current }, "", canonicalPath);
      lastKnownUrl.current = window.location.href;
      if (retiredRoute) setLocation({ page: "api-keys", logId: null });
    }
  }, [activePage, status, location]);

  function pushHistoryUrl(nextUrl: string) {
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      const nextIndex = historyPosition.current + 1;
      historyPosition.current = nextIndex;
      window.history.pushState({ pesaguardHistoryIndex: nextIndex }, "", nextUrl);
    }
    lastKnownUrl.current = window.location.href;
  }

  function navigate(page: PageId, keyId?: string) {
    if (!confirmLeavingUnsavedForm()) return;
    if (isRetiredWorkspaceRoute("/", page)) page = "api-keys";
    const params = new URLSearchParams();
    if (page !== "overview" && page !== "support-hub" && page !== "go-live" && page !== "team" && page !== "finance") {
      params.set("page", page);
    }
    if (keyId && (page === "usage" || page === "logs")) params.set("apiKeyId", keyId);
    const nextUrl = page === "overview" ? "/" : page === "support-hub" ? "/support"
      : page === "go-live" ? "/go-live" : page === "team" ? "/team" : page === "finance" ? "/finance" : `/?${params.toString()}`;
    pushHistoryUrl(nextUrl);
    setLocation({
      page,
      logId: null,
      ...(keyId && (page === "usage" || page === "logs") ? { apiKeyId: keyId } : {}),
    });
  }

  function openLog(logId: string) {
    if (!confirmLeavingUnsavedForm()) return;
    const params = new URLSearchParams();
    if (apiKeyId) params.set("apiKeyId", apiKeyId);
    const nextPath = `/logs/${encodeURIComponent(logId)}${params.size ? `?${params.toString()}` : ""}`;
    pushHistoryUrl(nextPath);
    setLocation({ page: "logs", logId, ...(apiKeyId ? { apiKeyId } : {}) });
  }

  function backToLogs() {
    if (!confirmLeavingUnsavedForm()) return;
    const params = new URLSearchParams({ page: "logs" });
    if (apiKeyId) params.set("apiKeyId", apiKeyId);
    const path = `/?${params.toString()}`;
    pushHistoryUrl(path);
    setLocation({ page: "logs", logId: null, ...(apiKeyId ? { apiKeyId } : {}) });
  }

  function finishInvitation(): Promise<boolean> {
    pushHistoryUrl("/");
    setLocation({ page: "overview", logId: null });
    return Promise.resolve(true);
  }

  const renderPage = () => {
    const requiredPermission: Partial<Record<PageId, string>> = {
      "api-keys": "credential:read",
      "oauth-applications": "oauth_application:read",
      "service-accounts": "credential:read",
      webhooks: "webhook:read",
      events: "lineage:read",
      usage: "usage:read",
      logs: "usage:read",
      debugging: "usage:read",
      activity: "audit:read",
      "audit-logs": "audit:read",
      "audit-details": "audit:read",
      security: "security:read",
      "security-center": "security:read",
      "security-events": "security:read",
      "sandbox": "sandbox:read",
      "sandbox-activity": "sandbox:read",
      "sandbox-settings": "sandbox:update",
      "danger-zone": "organization:update",
      team: "organization:read",
    };
    const required = requiredPermission[activePage];
    if (required && !permissionsLoaded) {
      return <div className="onboarding-loading" role="status">Loading workspace permissions…</div>;
    }
    const createOnlyViewAllowed = activePage === "api-keys"
      ? hasPermission("credential:create") || (runtimeStatus?.features?.productionAccess !== false
        && (hasPermission("production_access:request") || hasPermission("production_access:review")))
      : activePage === "webhooks" && hasPermission("webhook:create");
    if (required && !hasPermission(required) && !createOnlyViewAllowed) return <ForbiddenPage />;
    switch (activePage) {
      case "overview":
        return <OverviewPage onNavigate={navigate} />;
      case "projects":
      case "project-overview":
      case "project-settings":
      case "project-activity":
      case "environments":
      case "environment-detail":
      case "environment-settings":
        return <OverviewPage onNavigate={navigate} />;
      case "api-explorer":
        return <ApiExplorerPage />;
      case "api-lifecycle":
        return <ApiLifecyclePage onNavigate={navigate} />;
      case "api-catalog":
        return <ApiCatalogPage />;
      case "api-details":
        return <ApiDetailsPage onNavigate={navigate} />;
      case "api-versions":
        return <ApiVersionsPage />;
      case "api-endpoint":
        return <EndpointPage />;
      case "api-keys":
        return <ApiKeysPage key={organization?.id} onNavigate={navigate} />;
      case "oauth-applications":
        return <OAuthApplicationsPage />;
      case "service-accounts":
        return <ServiceAccountsPage />;
      case "webhooks":
        return <WebhooksPage />;
      case "load-testing":
        return <LoadTestingPage />;
      case "events":
        return hasPermission("webhook:read") ? <EventsPage /> : <ReadOnlyLineagePage key={organization?.id} />;
      case "usage":
        return <UsagePage apiKeyId={apiKeyId} />;
      case "logs":
        return <LogsPage apiKeyId={apiKeyId} logId={logId} onOpenLog={openLog} onBack={backToLogs} />;
      case "debugging":
        return <DebuggingPage />;
      case "activity":
        return <ActivityPage />;
      case "security":
        return <SecurityPage />;
      case "security-center":
        return <SecurityCenterPage />;
      case "security-events":
        return <SecurityEventsPage />;
      case "sessions":
        return <SessionsPage />;
      case "production":
      case "production-access":
      case "production-requirements":
      case "verification":
      case "go-live":
        return <section className="panel backend-capability-state">
          <h1>Live access</h1>
          <p>New keys from this portal are for Test. Already issued Live keys remain manageable in API Keys if your role allows it. For a new production integration, contact Developer Support.</p>
          <div className="overview-header-actions">
            <button className="button button--primary" type="button" onClick={() => navigate("api-keys")}>Open API Keys</button>
            {isFeatureEnabled(runtimeStatus?.features ?? {}, "support") && <button className="button button--secondary" type="button" onClick={() => navigate("support-hub")}>Developer Support</button>}
          </div>
        </section>;
      case "audit-logs":
        return <AuditLogsPage />;
      case "audit-details":
        return <AuditDetailsPage />;
      case "support-hub":
        return <SupportPage />;
      case "sandbox":
        return <SandboxPage />;
      case "sandbox-activity":
        return <SandboxActivityPage />;
      case "sandbox-settings":
        return <SandboxSettingsPage />;
      case "finance":
        return <FinancePage key={JSON.stringify([organization?.id, user?.id])} availability={financeAvailability}
          refreshAvailability={() => setFinanceRevision((value) => value + 1)} />;
      case "team":
        return <TeamPage key={JSON.stringify([organization?.id, user?.id])} />;
      case "account-settings":
        return <AccountSettingsPage />;
      case "not-found":
      case "unauthorized":
      case "forbidden":
      case "server-error":
      case "maintenance":
        return <NotFoundPage />;
      default:
        return <NotFoundPage />;
    }
  };

  // Sign-in is enforced unconditionally. The previous `VITE_AUTH_ENABLED` flag let
  // the dashboard open with no credential, which is not a supported
  // configuration: every request it made failed with 401, so the UI looked
  // populated while displaying nothing real.
  if (legalDocument) {
    return <DeveloperLegalPage kind={legalDocument} />;
  }

  if (resourcePath === "/faqs") {
    return <DeveloperFaqPage />;
  }

  if (resourcePath === "/contact") {
    const supportAvailable = Boolean(runtimeStatus &&
      isFeatureEnabled(runtimeStatus.features ?? {}, featureForPage("support-hub")));
    return <DeveloperContactPage canSubmit={supportAvailable && Boolean(organization?.id)}
      temporarilyUnavailable={runtimeStatus
        ? runtimeStatus.maintenanceMode || !supportAvailable
        : Boolean(organization?.id)} />;
  }

  if (status === "checking") {
    return <div className="onboarding-loading" aria-live="polite">Checking your secure session…</div>;
  }

  if (publicRedirect) return <div className="onboarding-loading" aria-live="polite">Opening public PesaGuard resources…</div>;

  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  const authRouteViews: Record<string, "verify" | "forgot" | "reset" | "locked"> = {
    "/verify-email": "verify",
    "/forgot-password": "forgot",
    "/reset-password": "reset",
    "/locked": "locked",
  };
  const authRouteView = authRouteViews[pathname];

  const invitationRoute = pathname === "/accept-invitation";
  if (invitationRoute) {
    return <DeveloperOnboardingPage
      onComplete={finishInvitation}
      initialStep="invitation"
    />;
  }

  if (status !== "authenticated") {
    const verifyToken = new URLSearchParams(window.location.hash.slice(1)).get("verify-email");
    if (pathname === "/" && !new URLSearchParams(window.location.search).has("page") && !verifyToken) {
      return <PublicHomePage />;
    }
    if (pathname === "/register") return <RegisterPage />;
    return <LoginPage initialView={authRouteView ?? (verifyToken ? "verify" : "login")} />;
  }

  if (runtimeStatus?.maintenanceMode) {
    return <MaintenancePage
      message={runtimeStatus.maintenanceMessage}
      estimatedRecoveryAt={runtimeStatus.estimatedRecoveryAt}
      onSignOut={() => { void logout(); }}
    />;
  }

  if (!runtimeStatus) {
    return <div className="onboarding-loading" aria-live="polite">Checking platform availability…</div>;
  }

  const feature = featureForPage(activePage);
  if (!isFeatureEnabled(runtimeStatus?.features ?? {}, feature)) {
    return <main className="page-content" role="status">
      <section className="panel center-panel">
        <div className="empty-state-box">
          <h2>Feature temporarily unavailable</h2>
          <p>This area has been temporarily disabled by the platform operator. Please try again later.</p>
        </div>
      </section>
    </main>;
  }

  return <AppShell
    activePage={activePage}
    financeNav={financeAvailability.state === "ready" && financeAvailability.eligible}
    onNavigate={navigate}
    features={runtimeStatus?.features ?? {}}
  >{renderPage()}</AppShell>;
}
