export type ProductionRequest = {
  id: string;
  projectId: string;
  environmentId: string;
  status: string;
  live: boolean;
  expiresAt: string | null;
  applicationName?: string;
  organizationDetails?: string;
  intendedApiUsage?: string;
  requestedScopes?: string;
  requestedLimits?: string;
  integrationInformation?: string;
  securityInformation?: string;
};

const accessPriority: Record<string, number> = { ACTIVE: 0, APPROVED: 1, UNDER_REVIEW: 2, PENDING: 3, SUSPENDED: 4 };

export function productionRequestState(request: ProductionRequest, now = Date.now()) {
  if (["ACTIVE", "APPROVED"].includes(request.status)) {
    const expiry = request.expiresAt ? Date.parse(request.expiresAt) : NaN;
    if (!Number.isFinite(expiry) || expiry <= now) return "EXPIRED";
  }
  if (request.status === "ACTIVE" && request.live !== true) return "ACTIVATION_REQUIRED";
  return request.status;
}

export function selectProductionRequest(requests: ProductionRequest[], projectId: string, environmentId: string) {
  return requests.filter((request) => request.projectId === projectId && request.environmentId === environmentId)
    .sort((a, b) => (accessPriority[productionRequestState(a)] ?? 5) - (accessPriority[productionRequestState(b)] ?? 5))[0];
}

export function canIssueProductionKey(request: ProductionRequest | undefined) {
  return !!request && productionRequestState(request) === "ACTIVE";
}
