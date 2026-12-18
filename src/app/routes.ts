import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  BookOpenText,
  ChartNoAxesCombined,
  Code2,
  FileText,
  Landmark,
  KeyRound,
  LifeBuoy,
  Settings,
  Users,
  Webhook,
} from "lucide-react";

export type PageId =
  | "overview"
  | "projects"
  | "project-overview"
  | "project-settings"
  | "project-activity"
  | "environments"
  | "environment-detail"
  | "environment-settings"
  | "api-explorer"
  | "api-lifecycle"
  | "go-live"
  | "api-catalog"
  | "api-details"
  | "api-versions"
  | "api-endpoint"
  | "api-keys"
  | "oauth-applications"
  | "service-accounts"
  | "webhooks"
  | "events"
  | "load-testing"
  | "usage"
  | "logs"
  | "debugging"
  | "activity"
  | "security"
  | "security-center"
  | "security-events"
  | "sessions"
  | "production"
  | "production-access"
  | "production-requirements"
  | "verification"
  | "audit-logs"
  | "audit-details"
  | "notifications"
  | "notification-settings"
  | "support-hub"
  | "sandbox"
  | "sandbox-activity"
  | "sandbox-settings"
  | "team"
  | "finance"
  | "account-settings"
  | "danger-zone"
  | "not-found"
  | "unauthorized"
  | "forbidden"
  | "server-error"
  | "maintenance";

const retiredWorkspacePages = new Set([
  "project", "projects", "project-overview", "project-settings", "project-activity",
  "environment", "environments", "environment-detail", "environment-settings",
]);

export function isRetiredWorkspaceRoute(pathname: string, page: string | null): boolean {
  const segments = pathname.split("/").filter(Boolean);
  const segment = ["workspace", "dashboard", "onboarding"].includes(segments[0]) ? segments[1] || "" : segments[0] || "";
  return (page !== null && retiredWorkspacePages.has(page)) || retiredWorkspacePages.has(segment);
}

export const pageIds = [
  "overview",
  "projects",
  "project-overview",
  "project-settings",
  "project-activity",
  "environments",
  "environment-detail",
  "environment-settings",
  "api-explorer",
  "api-lifecycle",
  "go-live",
  "api-catalog",
  "api-details",
  "api-versions",
  "api-endpoint",
  "api-keys",
  "oauth-applications",
  "service-accounts",
  "webhooks",
  "events",
  "load-testing",
  "usage",
  "logs",
  "debugging",
  "activity",
  "production",
  "production-access",
  "production-requirements",
  "verification",
  "audit-logs",
  "audit-details",
  "support-hub",
  "sandbox",
  "sandbox-activity",
  "sandbox-settings",
  "team",
  "finance",
  "account-settings",
  "not-found",
  "unauthorized",
  "forbidden",
  "server-error",
  "maintenance",
] as const satisfies readonly PageId[];

export type NavigationGroup = "Overview" | "Build" | "Monitor" | "Resources";
export type NavigationDrawer = "changelog";

export type NavigationTarget =
  | { kind: "page"; page: PageId }
  | { kind: "drawer"; drawer: NavigationDrawer }
  | { kind: "external"; href: string };

export interface NavigationItem {
  id: string;
  label: string;
  icon: LucideIcon;
  group: NavigationGroup;
  target: NavigationTarget;
}

export const navigationItems: NavigationItem[] = [
  { id: "workspace", label: "Overview", icon: LayoutDashboard, group: "Overview", target: { kind: "page", page: "overview" } },
  { id: "api-keys", label: "API Keys", icon: KeyRound, group: "Build", target: { kind: "page", page: "api-keys" } },
  { id: "webhooks", label: "Webhooks", icon: Webhook, group: "Build", target: { kind: "page", page: "webhooks" } },
  { id: "api-explorer", label: "API Explorer", icon: Code2, group: "Build", target: { kind: "page", page: "api-explorer" } },
  { id: "finance", label: "Finance", icon: Landmark, group: "Monitor", target: { kind: "page", page: "finance" } },
  { id: "usage", label: "Usage", icon: ChartNoAxesCombined, group: "Monitor", target: { kind: "page", page: "usage" } },
  { id: "logs", label: "Logs", icon: FileText, group: "Monitor", target: { kind: "page", page: "logs" } },
  { id: "events", label: "Lineage & delivery", icon: FileText, group: "Monitor", target: { kind: "page", page: "events" } },
  { id: "documentation", label: "Docs", icon: BookOpenText, group: "Resources", target: { kind: "external", href: "https://docs.pesaguard.co.ke" } },
  { id: "support", label: "Support", icon: LifeBuoy, group: "Resources", target: { kind: "page", page: "support-hub" } },
  { id: "team", label: "Team", icon: Users, group: "Resources", target: { kind: "page", page: "team" } },
  { id: "settings", label: "Settings", icon: Settings, group: "Resources", target: { kind: "page", page: "account-settings" } },
];

export const apiEndpointSearchIndex = [
  { method: "GET", path: "/v1/transactions", title: "List transactions" },
  { method: "POST", path: "/v1/reconciliation/runs", title: "Create reconciliation run" },
  { method: "GET", path: "/v1/accounts/{account_id}", title: "Retrieve account" },
  { method: "POST", path: "/v1/transactions", title: "Create transaction" },
  { method: "GET", path: "/v1/transactions/{transaction_id}", title: "Retrieve transaction" },
  { method: "GET", path: "/v1/accounts", title: "List accounts" },
  { method: "GET", path: "/v1/reconciliation/runs", title: "List reconciliation runs" },
  { method: "GET", path: "/v1/reconciliation/runs/{run_id}", title: "Retrieve reconciliation run" },
  { method: "GET", path: "/v1/webhooks/endpoints", title: "List webhook endpoints" },
  { method: "POST", path: "/v1/webhooks/endpoints", title: "Create webhook endpoint" },
];

export const externalLinks = {
  docs: "https://docs.pesaguard.co.ke",
  status: "https://status.pesaguard.co.ke",
};

export const helpLinks = [
  { label: "Documentation", href: externalLinks.docs, icon: BookOpenText },
];
