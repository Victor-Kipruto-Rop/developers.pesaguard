import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const origin = process.env.PESAGUARD_DEVELOPER_TEST_ORIGIN || "http://127.0.0.1:4173";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const api = "https://api.developers.pesaguard.co.ke";
const { chromium } = await import(process.env.PESAGUARD_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PESAGUARD_PLAYWRIGHT_MODULE).href : "playwright");
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM || undefined, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const actor = { id: "support-user", displayName: "Support Fixture", email: "support@example.test" };
const organization = { id: "workspace", slug: "fixture", name: "Fixture workspace" };
const token = { accessToken: "only-a-fixture", refreshToken: "only-a-fixture-refresh", tokenType: "Bearer", user: actor, organization, expiresAt: new Date(Date.now() + 3600000).toISOString(), refreshTokenExpiresAt: new Date(Date.now() + 3600000).toISOString() };
try {
  for (const width of [320, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const calls = [];
    const errors = [];
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== api) return route.abort();
      const headers = { "access-control-allow-origin": origin, "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": req.headers()["access-control-request-headers"] || "content-type" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      calls.push({ path: url.pathname, method: req.method() });
      const data = (body) => route.fulfill({ status: 200, headers, json: { data: body } });
      switch (url.pathname) {
        case "/api/v1/auth/login": return data(token);
        case "/api/v1/auth/session": return data({ user: actor, organizationId: organization.id, sessionId: "fixture", authorities: ["organization:read", "lineage:read", "webhook_delivery:read"] });
        case "/api/v1/rbac/permissions/effective": return data(["organization:read", "lineage:read", "webhook_delivery:read"]);
        case "/api/v1/platform/status": return data({ maintenanceMode: false, features: {} });
        case "/api/v1/events/read-only-contexts": return data({ items: [{ projectId: "p1", projectName: "Callbacks", environmentId: "e1", environmentName: "Test", environmentType: "SANDBOX" }], hasNext: false });
        case "/api/v1/events":
        case "/api/v1/events/deliveries": {
          assert.equal(url.searchParams.get("projectId"), "p1");
          assert.equal(url.searchParams.get("environmentId"), "e1");
          const base = { id: "row-1", eventId: "event-1", eventType: "transaction.recorded", status: "OBSERVED", createdAt: "2026-12-18T00:00:00Z" };
          return data({ totalPages: 1, items: [url.pathname.endsWith("deliveries") ? { ...base, status: "DELIVERED", attempt: 1, responseCode: 204 } : { ...base, traceId: "trace-fixture" }] });
        }
        default: return data({ items: [], unreadCount: 0 });
      }
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/login");
    await page.locator("#public-login-identifier").fill(actor.email);
    await page.locator("#public-login-password").fill("SyntheticPassword123!");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.getByRole("heading", { name: organization.name }).waitFor();
    if (width < 851) await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Lineage & delivery" }).click();
    await page.getByRole("heading", { name: "Lineage and delivery" }).waitFor();
    await page.getByText("trace-fixture", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Deliveries", exact: true }).click();
    await page.getByText("DELIVERED", { exact: true }).waitFor();
    assert.equal(await page.getByText("1 / 204", { exact: true }).count(), 1);
    assert.equal(await page.getByRole("button", { name: /Export|Replay|Rotate|Create subscription/i }).count(), 0);
    assert(!calls.some(({ path }) => path.includes("/webhooks/endpoints") || path.includes("/events/subscriptions") || path.includes("/exports")));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log("Read-only lineage and webhook delivery passed at 320 and 1440 pixels.");
} finally { await browser.close(); }
