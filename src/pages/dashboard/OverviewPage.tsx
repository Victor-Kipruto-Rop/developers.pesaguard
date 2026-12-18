import { ArrowRight, KeyRound, Terminal, Workflow } from "lucide-react";
import type { PageId } from "../../app/routes";
import { DashboardMonitor } from "../../components/developer/DashboardMonitor";
import { useDeveloperWorkspace } from "../../components/layout/AppShell";
import { useAuth } from "../../context/AuthContext";
import { OverviewPreview } from "./OverviewPreview";

interface OverviewPageProps {
  onNavigate: (page: PageId) => void;
}

export function OverviewPage({ onNavigate }: OverviewPageProps) {
  const { organization, isAuthenticated, hasPermission, permissionsLoaded } = useAuth();
  const { policy, testContext, loading, error, featureEnabled } = useDeveloperWorkspace();
  const canOpenKeys = permissionsLoaded && (hasPermission("credential:read") || hasPermission("credential:create"));
  const keyAction = canOpenKeys ? { label: "Open API Keys", run: () => onNavigate("api-keys") } : undefined;
  const nextStep = !permissionsLoaded || loading
    ? { title: "Checking your workspace", body: "Checking Test access with the API.", icon: Workflow }
    : error
      ? { title: "Test setup is unavailable", body: "The API did not confirm Test access. Check API Keys for the current status.", icon: Workflow, action: keyAction }
      : !testContext
        ? { title: policy?.canIssue ? "Create your first API key" : "Check Test access", body: policy?.canIssue
            ? "Create a Test key to start using the API. Your Test workspace is set up automatically."
            : "If Test access is missing, ask your workspace administrator to check your permissions.", icon: KeyRound, action: keyAction }
        : { title: "Test your integration", body: "Use an existing Test key with API Explorer. Test activity stays separate from live traffic.", icon: Terminal,
            action: { label: "Open API Explorer", run: () => onNavigate("api-explorer") } };
  const NextIcon = nextStep.icon;

  return (
    <div className="workspace-overview">
      <header className="workspace-overview-heading">
        <div>
          <p className="workspace-overline">DEVELOPER WORKSPACE</p>
          <h1>{organization?.name || "Workspace overview"}</h1>
          <p>Integration activity, API keys, and next steps.</p>
        </div>
        {isAuthenticated && canOpenKeys && (
          <button className="button button--secondary" type="button" onClick={() => onNavigate("api-keys")}><KeyRound size={15} aria-hidden="true" />API Keys</button>
        )}
      </header>
      {isAuthenticated ? (
        <>
          <section className="workspace-next-step" aria-labelledby="workspace-next-title">
            <span className="workspace-next-icon"><NextIcon size={21} aria-hidden="true" /></span>
            <div>
              <p className="workspace-overline">NEXT STEP</p>
              <h2 id="workspace-next-title">{nextStep.title}</h2>
              <p>{nextStep.body}</p>
            </div>
            {nextStep.action && (
              <button className="button button--primary" type="button" onClick={nextStep.action.run}>
                {nextStep.action.label}<ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </section>
          <DashboardMonitor onNavigate={onNavigate} projectId={testContext?.projectId} environmentId={testContext?.environmentId}
            environmentName={testContext ? "Test" : undefined} usageEnabled={featureEnabled("usage")} webhooksEnabled={featureEnabled("webhooks")} />
        </>
      ) : <OverviewPreview onNavigate={onNavigate} />}
    </div>
  );
}
