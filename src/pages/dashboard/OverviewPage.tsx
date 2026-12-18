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
  const { productionContext, productionLoading, productionError, featureEnabled } = useDeveloperWorkspace();
  const canOpenKeys = permissionsLoaded && (hasPermission("credential:read") || hasPermission("credential:create"));
  const keyAction = canOpenKeys ? { label: "Open API Keys", run: () => onNavigate("api-keys") } : undefined;
  const nextStep = !permissionsLoaded || productionLoading
    ? { title: "Checking your workspace", body: "Checking integration access with the API.", icon: Workflow }
    : productionError
      ? { title: "Integration access is unavailable", body: "The API did not confirm production access. Check API Keys for the current status.", icon: Workflow, action: keyAction }
      : !productionContext
        ? { title: "Create your first API key", body: "Choose only the permissions your integration needs. Your production context is set up automatically.", icon: KeyRound, action: keyAction }
        : { title: "Connect your integration", body: "Use your server-side API key to access the production API.", icon: Terminal,
            action: { label: "Open API Keys", run: () => onNavigate("api-keys") } };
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
          <DashboardMonitor onNavigate={onNavigate} projectId={productionContext?.projectId} environmentId={productionContext?.environmentId}
            environmentName={productionContext ? "Production" : undefined} usageEnabled={featureEnabled("usage")} webhooksEnabled={featureEnabled("webhooks")} />
        </>
      ) : <OverviewPreview onNavigate={onNavigate} />}
    </div>
  );
}
