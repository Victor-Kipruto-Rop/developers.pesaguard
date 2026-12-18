export const organizationPath = "/api/v1/organization";
export type AccessScope = "SANDBOX" | "SANDBOX_AND_PRODUCTION";
export type Member = {
  id: string; userId: string; email: string; displayName: string; role: string;
  status: "ACTIVE" | "SUSPENDED" | "REVOKED"; createdAt: string;
  environmentScope?: AccessScope; mfaVerified?: boolean; lastActivityAt?: string | null;
};
export type Invitation = {
  id: string; email: string; role: string; status: "PENDING" | "ACCEPTED" | "DECLINED" | "REVOKED" | "EXPIRED" | "CANCELLED";
  expiresAt: string; createdAt: string; sentAt?: string | null; deliveryStatus?: string | null; environmentScope?: AccessScope;
  requireMfa?: boolean;
};
export type InvitationPolicy = {
  roles: string[]; environmentScopes: AccessScope[]; minExpiresInHours: number; maxExpiresInHours: number;
  defaultExpiresInHours: number; requireMfa: true;
};
export type Matrix = { roles: string[]; capabilities: { id: string; label: string; access: Record<string, string> }[]; notes: string[] };
export type AuditItem = { id: string; actorUserId: string | null; targetId: string | null; action: string; ipAddress?: string | null; metadata: unknown; createdAt: string };
export type AuditPage = { items: AuditItem[]; page: number; size: number; hasNext: boolean };
export const auditActions = [
  "team.invite.sent", "team.invite.accepted", "team.invite.revoked", "team.invite.queued", "team.invite.resent", "team.invite.link_copied", "team.invite.declined",
  "team.member.role_updated", "team.member.suspended", "team.member.restored", "team.member.removed", "team.ownership.transferred",
];
const labels: Record<string, string> = {
  OWNER: "Owner", ADMIN: "Admin", DEVELOPER: "Developer", SECURITY: "Security",
  ANALYST: "Analyst", VIEWER: "Viewer", READ_ONLY: "Read-only", FINANCE: "Finance", AUDITOR: "Auditor", SUPPORT: "Support",
  SANDBOX: "Sandbox", SANDBOX_AND_PRODUCTION: "Sandbox + Prod",
  ACTIVE: "Active", SUSPENDED: "Suspended", REVOKED: "Revoked", PENDING: "Pending", ACCEPTED: "Accepted",
  DECLINED: "Declined", EXPIRED: "Expired", CANCELLED: "Cancelled",
  QUEUED: "Email queued", LINK_ONLY: "Link only", SENT: "Handed to email provider", FAILED: "Email failed", DELIVERED: "Email delivered",
};
export const label = (value?: string | null) => value ? labels[value] ?? value : "Unavailable";
export const statusAction = (status: Member["status"]) => ({ ACTIVE: "Restore", SUSPENDED: "Suspend", REVOKED: "Remove" })[status];
export const when = (value?: string | null) => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(Date.parse(value))
  : "Not recorded";
export function countdown(value: string, now: number): string {
  const remaining = Date.parse(value) - now;
  if (!Number.isFinite(remaining)) return "Unavailable";
  if (remaining <= 0) return "Expiry time reached";
  const minutes = Math.ceil(remaining / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days) return `${days}d ${hours % 24}h`;
  if (hours) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m`;
}
export function isScope(value: unknown): value is AccessScope {
  return value === "SANDBOX" || value === "SANDBOX_AND_PRODUCTION";
}
export function parsePolicy(value: InvitationPolicy | null | undefined): InvitationPolicy {
  if (!value || value.requireMfa !== true || !Array.isArray(value.roles) || !value.roles.every((role) => typeof role === "string" && /^[A-Z][A-Z_]{1,31}$/.test(role) && role !== "OWNER")
    || !Array.isArray(value.environmentScopes) || !value.environmentScopes.length || !value.environmentScopes.every(isScope)
    || !Number.isInteger(value.minExpiresInHours) || !Number.isInteger(value.maxExpiresInHours)
    || !Number.isInteger(value.defaultExpiresInHours) || value.minExpiresInHours < 1 || value.maxExpiresInHours < value.minExpiresInHours
    || value.defaultExpiresInHours < value.minExpiresInHours || value.defaultExpiresInHours > value.maxExpiresInHours) throw new Error("Invalid invitation policy");
  return value;
}
export function parseMatrix(value: Matrix): Matrix {
  if (!value || !Array.isArray(value.roles) || !value.roles.length || !value.roles.every((role) => typeof role === "string") || !Array.isArray(value.notes)
    || !value.notes.every((note) => typeof note === "string") || !Array.isArray(value.capabilities) || !value.capabilities.length
    || !value.capabilities.every((item) => typeof item?.id === "string" && typeof item?.label === "string" && item.access
      && value.roles.every((role) => Object.hasOwn(item.access, role) && typeof item.access[role] === "string"))) throw new Error("Invalid permission matrix");
  return value;
}
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function isAuditId(value: string) { return value === "" || uuid.test(value); }
export function verifiedCopyLink(value: unknown): string {
  if (typeof value !== "string" || value.length > 1024) throw new Error("Invalid invitation link");
  const url = new URL(value);
  const permittedHost = url.origin === window.location.origin
    || url.origin === "https://developers.pesaguard.co.ke" || url.origin === "https://developers.staging.pesaguard.co.ke";
  const token = new URLSearchParams(url.hash.slice(1)).get("token");
  if (!permittedHost || url.username || url.password || url.pathname !== "/accept-invitation" || url.search || !token || !/^[A-Za-z0-9_-]{16,256}$/.test(token)) {
    throw new Error("Invalid invitation link");
  }
  return url.href;
}
