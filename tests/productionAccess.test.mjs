import assert from "node:assert/strict";
import test from "node:test";
import { canIssueProductionKey, productionRequestState, selectProductionRequest } from "../src/pages/credentials/productionAccess.ts";

const expiresAt = new Date(Date.now() + 60_000).toISOString();
const grant = { id: "active", projectId: "p", environmentId: "production", expiresAt, status: "ACTIVE", live: true };
const pending = { ...grant, id: "pending", status: "PENDING", live: false, expiresAt: null };

test("requires the exact project and environment", () => {
  assert.equal(selectProductionRequest([{ ...grant, environmentId: "other" }, { ...grant, projectId: "other" }, pending], "p", "production"), pending);
});

test("active grant wins over a newer application without needing a new request per key", () => {
  assert.equal(selectProductionRequest([pending, grant], "p", "production"), grant);
  assert.equal(canIssueProductionKey(grant), true);
});

test("approval, expiry, suspension and unconfirmed activation cannot unlock issuance", () => {
  for (const request of [pending, { ...grant, status: "APPROVED" }, { ...grant, status: "SUSPENDED" },
    { ...grant, expiresAt: "2020-01-01T00:00:00Z" }, { ...grant, expiresAt: null },
    { ...grant, live: false }, undefined]) assert.equal(canIssueProductionKey(request), false);
  assert.equal(productionRequestState({ ...grant, expiresAt: "invalid" }), "EXPIRED");
});

test("expired grants do not mask an existing pending request", () => {
  assert.equal(selectProductionRequest([{ ...grant, expiresAt: "2020-01-01T00:00:00Z" }, pending], "p", "production"), pending);
});
