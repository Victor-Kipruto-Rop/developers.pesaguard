export interface TestKeyIssuance {
  projectId: string | null;
  environmentId: string | null;
  environmentType: "SANDBOX";
  canIssue: boolean;
  reason: string | null;
  allowedScopes: string[];
  defaultExpiresIn: string;
}

export const testKeyInventoryPath = "/api/v1/api-keys";

export function parseTestKeyIssuance(value: TestKeyIssuance): TestKeyIssuance {
  const id = (input: unknown) => typeof input === "string" && input.length > 0 && input.length <= 100 && /^[A-Za-z0-9_-]+$/.test(input);
  if (!value || value.environmentType !== "SANDBOX"
    || !((value.projectId === null && value.environmentId === null) || (id(value.projectId) && id(value.environmentId)))
    || typeof value.canIssue !== "boolean"
    || !(value.reason === null || typeof value.reason === "string")
    || !Array.isArray(value.allowedScopes) || value.allowedScopes.some((scope) => typeof scope !== "string")
    || typeof value.defaultExpiresIn !== "string" || !/^(?:P[1-9]\d{0,5}D|PT[1-9]\d{0,5}H)$/.test(value.defaultExpiresIn)) {
    throw new Error("The API returned an invalid managed Test policy.");
  }
  return value;
}
