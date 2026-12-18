import { ArrowRight, FolderKanban, KeyRound, Rocket, Terminal, Workflow } from "lucide-react";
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
  const { project, environment, loading, error, featureEnabled } = useDeveloperWorkspace();
  const canOpenKeys = permissionsLoaded && (hasPermission("credential:read") || hasPermission("credential:create") || (featureEnabled("go-live") && (hasPermission("production_access:request") || hasPermission("production_access:review"))));
  const canCreateProject = permissionsLoaded && hasPermission("project:create");
  const canBrowseProjects = permissionsLoaded && hasPermission("project:read");
  const canGoLive = permissionsLoaded && hasPermission("production:view") && featureEnabled("go-live");

  function createProject() {
    window.sessionStorage.setItem("pesaguard.command.intent", "create-project");
    onNavigate("projects");
  }

  const nextStep = !permissionsLoaded || loading
    ? { title: "Checking your workspace", body: "Loading your project and environment.", icon: Workflow }
    : error
      ? { title: "Project context unavailable", body: "The workspace could not load your available contexts. Refresh this page or open Projects to try again.", icon: Workflow,
          action: canBrowseProjects ? { label: "Open projects", run: () => onNavigate("projects") } : undefined }
      : !project
        ? { title: canCreateProject ? "Create a project to get started" : "No project available", body: canCreateProject ? "Keep your integration and API keys together in one project." : "Ask your workspace administrator to give you access to a project.", icon: FolderKanban,
            action: canCreateProject && canBrowseProjects ? { label: "Create project", run: createProject } : undefined }
        : !environment
          ? { title: "Choose an active environment", body: "Use the environment selector above to keep test and production activity separate.", icon: Workflow,
              action: hasPermission("environment:read") ? { label: "View environments", run: () => onNavigate("environments") } : undefined }
          : environment.type === "PRODUCTION"
            ? { title: "Check production access", body: "Use API Keys to see whether this environment can issue credentials. Go Live verifies readiness before enabling live traffic.", icon: Rocket,
                action: canOpenKeys ? { label: "Open production API keys", run: () => onNavigate("api-keys") } : canGoLive ? { label: "Open Go Live", run: () => onNavigate("go-live") } : undefined }
            : { title: "Test your integration", body: "Use the selected environment to create or manage a test key and try a request before going live.", icon: Terminal,
                action: canOpenKeys ? { label: "Open API keys", run: () => onNavigate("api-keys") } : { label: "Open API Explorer", run: () => onNavigate("api-explorer") } };
  const NextIcon = nextStep.icon;

  return (
    <div className="workspace-overview">
      <header className="workspace-overview-heading">
        <div>
          <p className="workspace-overline">DEVELOPER WORKSPACE</p>
          <h1>{organization?.name || "Workspace overview"}</h1>
          <p>{project?.name && environment?.name ? `${project.name} · ${environment.name}` : "Projects, integration activity, and next steps."}</p>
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
          <DashboardMonitor onNavigate={onNavigate} projectId={project?.id} environmentId={environment?.id}
            environmentName={environment?.name} usageEnabled={featureEnabled("usage")} webhooksEnabled={featureEnabled("webhooks")} />
        </>
      ) : <OverviewPreview onNavigate={onNavigate} />}
    </div>
  );
}
