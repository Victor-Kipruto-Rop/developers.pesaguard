// Browser contract for account-level production keys and webhook event choice.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const { chromium } = await import(process.env.PESAGUARD_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PESAGUARD_PLAYWRIGHT_MODULE).href : "playwright");
const origin = process.env.PESAGUARD_DEV_TEST_ORIGIN || "http://127.0.0.1:4397";
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM || undefined,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] });
const user = { id: "fixture-user", email: "dev@example.test", displayName: "Fixture Developer" };
const organization = { id: "fixture-org", name: "Fixture Developer Lab", slug: "fixture" };
const authorities = ["credential:read", "credential:create", "credential:update", "credential:revoke", "credential:rotate",
  "usage:read", "webhook:read", "webhook:create", "webhook:update", "webhook:delete", "project:read", "environment:read"];
try {
  for (const width of [320, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", serviceWorkers: "block" });
    await context.addInitScript(({ user, organization }) => {
      localStorage.setItem("pesaguard_session_token", "fixture-only");
      localStorage.setItem("pesaguard_session_expires_at", new Date(Date.now() + 3_600_000).toISOString());
      localStorage.setItem("pesaguard_refresh_token", "fixture-refresh-only");
      localStorage.setItem("pesaguard_session_user", JSON.stringify(user));
      localStorage.setItem("pesaguard_session_organization", JSON.stringify(organization));
    }, { user, organization });
    const calls = [], keys = [], endpoints = [];
    await context.route("**/*", async (route) => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      const method = request.method(), path = url.pathname, body = request.postDataJSON();
      calls.push({ method, path, body, headers: request.headers() });
      const reply = (data, status = 200) => route.fulfill({ status, json: { data } });
      if (path === "/api/v1/auth/session") return reply({ user, organizationId: organization.id, sessionId: "fixture", authorities });
      if (path === "/api/v1/platform/status") return reply({ maintenanceMode: false, features: {} });
      if (path === "/api/v1/api-keys/issuance") return reply(null, 404);
      if (path === "/api/v1/api-keys/context") return reply({ environmentType: "PRODUCTION",
        projectId: keys.length ? "managed-project" : null, environmentId: keys.length ? "managed-production" : null,
        canIssue: true, allowedScopes: ["api:read", "webhooks:write"], defaultExpiresIn: "PT2160H" });
      if (path === "/api/v1/api-keys/permissions") return reply(["api:read", "webhooks:write"]);
      if (path === "/api/v1/api-keys" && method === "GET") return reply(keys);
      if (path === "/api/v1/api-keys" && method === "POST") {
        const key = { id: "live-key", projectId: "managed-project", environmentId: "managed-production",
          name: body.name, description: body.description, prefix: "pgk_live_fixture", scopes: body.scopes,
          status: "ACTIVE", lastUsedAt: null, createdAt: "2026-12-18T00:00:00Z" };
        keys.push(key);
        return reply({ ...key, key: "pgk_live_fixture_one_time", baseUrl: origin }, 201);
      }
      if (path === "/api/v1/events/catalog") return reply([
        { name: "payment.received", description: "A payment was received", lifecycle: "ACTIVE", version: 1 },
        { name: "payment.failed", description: "A payment failed", lifecycle: "ACTIVE", version: 1 },
      ]);
      if (path === "/api/v1/webhooks/endpoints" && method === "GET") return reply(endpoints);
      if (path === "/api/v1/webhooks/endpoints" && method === "POST") {
        const endpoint = { id: `endpoint-${endpoints.length + 1}`, projectId: body.projectId,
          environmentId: body.environmentId, name: body.name, url: body.url, status: "ACTIVE",
          createdAt: "2026-12-18T00:00:00Z" };
        endpoints.push(endpoint);
        return reply({ endpoint, signingSecret: "fixture-signing-secret" });
      }
      if (path === "/api/v1/events/deliveries" || path === "/api/v1/events/subscriptions") return reply({ items: [], totalElements: 0 });
      if (path === "/api/v1/developer/preferences") return reply({ requestTimeoutMs: 5000, retryCount: 0 });
      return reply([]);
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/?page=api-keys");
    await page.getByRole("heading", { name: "API keys", exact: true }).waitFor();
    await page.getByRole("button", { name: "Create API key" }).click();
    const create = page.getByRole("dialog", { name: "Create API key" });
    assert.equal(await create.locator("select").count(), 0, "No environment selection");
    await create.getByLabel("Name", { exact: true }).fill("Payment events");
    await create.getByLabel(/Description/).fill("Production event handler");
    await create.getByLabel("webhooks:write").check();
    await create.getByRole("button", { name: "Create API key" }).click();
    await page.getByText("pgk_live_fixture_one_time").waitFor();
    const issuance = calls.find((call) => call.method === "POST" && call.path === "/api/v1/api-keys");
    assert(issuance?.headers["idempotency-key"]);
    assert.deepEqual(issuance.body.scopes.sort(), ["api:read", "webhooks:write"]);
    assert.equal(issuance.body.description, "Production event handler");
    await page.goto(origin + "/?page=webhooks");
    await page.getByRole("button", { name: "Add endpoint" }).first().click();
    const webhook = page.getByRole("dialog", { name: "Add webhook endpoint" });
    await webhook.getByLabel("Endpoint name").fill("Payment events");
    await webhook.getByLabel("HTTPS destination URL").fill("https://example.com/pesaguard");
    await webhook.getByLabel("Select individually").check();
    await webhook.getByLabel(/payment.received/).check();
    await webhook.getByRole("button", { name: "Register endpoint" }).click();
    const registration = calls.find((call) => call.method === "POST" && call.path === "/api/v1/webhooks/endpoints");
    assert.equal(registration.body.environmentId, "managed-production");
    assert.equal(registration.body.eventSelection, "SELECTED");
    assert.deepEqual(registration.body.eventTypes, ["payment.received"]);
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: "Add endpoint" }).first().click();
    const all = page.getByRole("dialog", { name: "Add webhook endpoint" });
    await all.getByLabel("Endpoint name").fill("All events");
    await all.getByLabel("HTTPS destination URL").fill("https://example.com/all-events");
    assert(await all.getByLabel("All current event types").isChecked());
    await all.getByRole("button", { name: "Register endpoint" }).click();
    const registrations = calls.filter((call) => call.method === "POST" && call.path === "/api/v1/webhooks/endpoints");
    assert.equal(registrations[1].body.eventSelection, "ALL");
    assert.deepEqual(registrations[1].body.eventTypes, []);
    assert.deepEqual(errors, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    console.log(`PASS ${width}px: production key permissions and all or selected webhook events`);
    await context.close();
  }
} finally {
  await browser.close();
}
