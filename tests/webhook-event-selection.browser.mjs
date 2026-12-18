// Production-build browser fixture. Every backend request is intercepted.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { chromium } = await import(process.env.PESAGUARD_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PESAGUARD_PLAYWRIGHT_MODULE).href : "playwright");
const origin = process.env.PESAGUARD_DEVELOPER_TEST_ORIGIN || "http://127.0.0.1:4173";
const backend = "https://api.developers.pesaguard.co.ke";
const browser = await chromium.launch({
  executablePath: process.env.PESAGUARD_CHROMIUM || undefined,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const user = { id: "synthetic-user", email: "synthetic@example.test", displayName: "Sample Developer" };
const organization = { id: "synthetic-org", name: "Acacia Integration Lab", slug: "acacia" };
const future = new Date(Date.now() + 3_600_000).toISOString();
const session = { user, organization, accessToken: "fixture-access", tokenType: "Bearer",
  expiresAt: future, refreshToken: "fixture-refresh", refreshTokenExpiresAt: future };
const authorities = ["project:read", "project:create", "environment:read", "credential:read", "credential:create",
  "usage:read", "webhook:read", "webhook:create", "webhook:update", "audit:read", "production:view"];
const project = { id: "fixture-project", name: "Payments connector", status: "ACTIVE" };
const environments = [
  { id: "fixture-sandbox", projectId: project.id, name: "Sandbox", type: "SANDBOX", status: "ACTIVE" },
  { id: "fixture-production", projectId: project.id, name: "Production", type: "PRODUCTION", status: "ACTIVE" },
];
const events = ["developer.api_key.revoked", "developer.sandbox.expired"];
const base = "/api/v1/webhooks/endpoints";
const environmentId = environments[0].id;
assert.equal(new URL(origin).hostname, "127.0.0.1");
try {
  for (const width of [320, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const writes = [];
    let endpoint;
    let selected = [];
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== backend) return route.abort();
      const headers = { "access-control-allow-origin": origin,
        "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
        "access-control-allow-headers": req.headers()["access-control-request-headers"] || "content-type" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const send = (data) => route.fulfill({ status: 200, headers, json: { data } });
      if (url.pathname === "/api/v1/auth/login") return send(session);
      if (url.pathname === "/api/v1/auth/session") return send({ user, organizationId: organization.id, sessionId: "fixture", authorities });
      if (url.pathname === "/api/v1/rbac/permissions/effective") return send(authorities);
      if (url.pathname === "/api/v1/platform/status") return send({ maintenanceMode: false, features: {} });
      if (url.pathname === "/api/v1/api-keys/issuance") return send({ projectId: project.id,
        environmentId, environmentType: "SANDBOX", canIssue: true, allowedScopes: [], reason: null, defaultExpiresIn: "PT2160H" });
      if (url.pathname === "/api/v1/events/catalog") return send(events.map((name) => ({ name, description: "Fixture event type", lifecycle: "ACTIVE", version: 1 })));
      if (url.pathname === base + "/event-types") {
        assert.equal(url.searchParams.get("environmentId"), environmentId);
        return send(events);
      }
      if (url.pathname === base + "/fixture-endpoint/event-types") return send(selected);
      if (url.pathname === base && req.method() === "GET") return send(endpoint ? [endpoint] : []);
      if (url.pathname.startsWith(base) && ["POST", "PATCH"].includes(req.method())) {
        const body = req.postDataJSON();
        writes.push({ method: req.method(), events: body.eventTypes });
        selected = body.eventTypes;
        endpoint = { id: "fixture-endpoint", projectId: project.id, environmentId, name: body.name,
          url: body.url, status: "ACTIVE", createdAt: "2026-12-18T12:00:00Z" };
        return send(req.method() === "POST" ? { endpoint, signingSecret: "whsec_only-a-fixture" } : endpoint);
      }
      return send({ items: [], totalElements: 0, unreadCount: 0 });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/login");
    await page.locator("#public-login-identifier").fill(user.email);
    await page.locator("#public-login-password").fill("SyntheticPassword123!");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.getByRole("heading", { name: organization.name }).waitFor();
    if (width < 851) await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Webhooks", exact: true }).click();
    await page.getByRole("button", { name: "Add endpoint", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    const register = dialog.getByRole("button", { name: "Register endpoint" });
    await dialog.getByText("0 of 2 selected").waitFor();
    await dialog.getByLabel("Endpoint name").fill("Alerts endpoint");
    await dialog.locator('input[type="url"]').fill("https://fixture.example.test/webhooks");
    assert.equal(await register.isDisabled(), true);
    await dialog.locator("summary").click();
    await dialog.getByRole("button", { name: "Select all" }).click();
    await dialog.getByText("2 of 2 selected").waitFor();
    await register.click();
    await dialog.getByText("whsec_only-a-fixture", { exact: true }).waitFor();
    await dialog.getByRole("button", { name: "I’ve saved it" }).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByText("2 of 2 selected").waitFor();
    await page.locator(".webhook-event-picker summary").click();
    await page.getByRole("checkbox", { name: /developer.api_key.revoked/ }).uncheck();
    await page.getByText("1 of 2 selected").waitFor();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByText("1 of 2 selected").waitFor();
    await page.locator(".webhook-event-picker summary").click();
    assert.equal(await page.getByRole("checkbox", { name: /developer.api_key.revoked/ }).isChecked(), false);
    assert.equal(await page.getByRole("checkbox", { name: /developer.sandbox.expired/ }).isChecked(), true);
    assert.deepEqual(writes, [{ method: "POST", events }, { method: "PATCH", events: [events[1]] }]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log("Webhook selection, persistence and responsive layout passed at 320 and 1440 px.");
} finally { await browser.close(); }
