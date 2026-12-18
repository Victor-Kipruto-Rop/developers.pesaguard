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
  "usage:read", "webhook:read", "audit:read", "production:view"];
const project = { id: "fixture-project", name: "Payments connector", status: "ACTIVE" };
const environments = [
  { id: "fixture-sandbox", projectId: project.id, name: "Sandbox", type: "SANDBOX", status: "ACTIVE" },
  { id: "fixture-production", projectId: project.id, name: "Production", type: "PRODUCTION", status: "ACTIVE" },
];
const usage = { summary: { totalRequests: 12, errorRate: 0.25, p95LatencyMs: 125 },
  points: [{ windowStart: "2026-12-18T12:00:00Z", successfulRequests: 9, failedRequests: 3 }] };
const deliveries = { totalElements: 28, items: [{ status: "DELIVERED" }, { status: "DEAD_LETTERED" }, { status: "PENDING" }] };

try {
  for (const width of [320, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const requests = [];
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== backend) return route.abort();
      const headers = {
        "access-control-allow-origin": origin, "access-control-allow-methods": "GET,POST,OPTIONS",
        "access-control-allow-headers": req.headers()["access-control-request-headers"] || "content-type",
        "access-control-allow-credentials": "true",
      };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      requests.push({ method: req.method(), path: url.pathname, parameters: Object.fromEntries(url.searchParams) });
      if (url.pathname === "/api/v1/auth/login") return route.fulfill({ headers, json: { data: session } });
      if (url.pathname === "/api/v1/auth/session") return route.fulfill({ headers, json: { data: { user, organizationId: organization.id, sessionId: "synthetic-only", authorities } } });
      if (url.pathname === "/api/v1/platform/status") return route.fulfill({ headers, json: { data: { maintenanceMode: false, features: {} } } });
      if (url.pathname === "/api/v1/projects") return route.fulfill({ headers, json: { data: { items: [project], totalElements: 1 } } });
      if (url.pathname === "/api/v1/projects/fixture-project/environments") return route.fulfill({ headers, json: { data: environments } });
      if (url.pathname === "/api/v1/usage") {
        return url.searchParams.get("environmentId") === "fixture-production"
          ? route.fulfill({ headers, status: 403, json: { error: { code: "FORBIDDEN" } } })
          : route.fulfill({ headers, json: { data: usage } });
      }
      if (url.pathname === "/api/v1/events/deliveries") {
        return route.fulfill({ headers, json: { data: url.searchParams.get("environmentId") === "fixture-production"
          ? { items: [], totalElements: 0 } : deliveries } });
      }
      return route.fulfill({ headers, json: { data: { items: [], totalElements: 0, unreadCount: 0 } } });
    });

    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    await page.goto(origin + "/login");
    await page.locator("#public-login-identifier").fill(user.email);
    await page.locator("#public-login-password").fill("SyntheticPassword123!");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.getByRole("heading", { name: organization.name }).waitFor();
    await page.getByText("9 successful · 3 failed").waitFor();
    assert.equal(await page.locator(".workspace-metric").filter({ hasText: "API requests" }).locator("strong").textContent(), "12");
    assert.equal(await page.locator(".workspace-metric").filter({ hasText: "Error rate" }).locator("strong").textContent(), "25%");
    assert.equal(await page.locator(".workspace-metric").filter({ hasText: "Webhook delivery attempts" }).locator("strong").textContent(), "28");
    assert.equal(await page.locator(".workspace-delivery-outcomes").getByText("Delivered", { exact: true }).locator("+ dd").textContent(), "1");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `Overview overflows at ${width}px`);

    const nav = page.getByRole("navigation", { name: "Main navigation" });
    if (width < 851) await page.getByRole("button", { name: "Open navigation" }).click();
    assert.equal(await nav.getByRole("button", { name: "Overview", exact: true }).getAttribute("aria-current"), "page");
    for (const label of ["Projects", "API Keys", "Webhooks", "API Explorer", "Usage", "Logs", "Go Live", "Support", "Settings"]) {
      assert.equal(await nav.getByRole("button", { name: label, exact: true }).count(), 1, label);
    }
    for (const label of ["Environments", "Activity", "Changelog", "Load Testing"]) {
      assert.equal(await nav.getByRole("button", { name: label, exact: true }).count(), 0, label);
    }
    if (width < 851) {
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Close navigation");
      await page.getByRole("button", { name: "Close navigation" }).click();
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Open navigation");
    }
    await page.getByLabel("Usage time range").selectOption("7d");
    await page.waitForFunction(() => [...document.querySelectorAll(".workspace-metric p")].some((p) => p.textContent === "Last 7 days"));
    assert(requests.some((request) => request.path === "/api/v1/usage" && request.parameters.environmentId === "fixture-sandbox"
      && Date.parse(request.parameters.to) - Date.parse(request.parameters.from) === 604_800_000));
    await page.getByLabel("Active environment").selectOption("fixture-production");
    await page.getByRole("button", { name: "Open production API keys" }).waitFor();
    await page.getByText("No delivery attempts recorded.", { exact: true }).waitFor();
    assert.equal(await page.locator(".workspace-metric").filter({ hasText: "API requests" }).locator("strong").textContent(), "—");
    assert.equal(await page.getByText("9 successful · 3 failed").count(), 0);
    await page.getByText("Could not load data", { exact: true }).first().waitFor();
    assert(requests.some((request) => request.path === "/api/v1/usage" && request.parameters.projectId === project.id && request.parameters.environmentId === "fixture-production"));
    assert(requests.every((request) => request.method === "GET" || request.path === "/api/v1/auth/login"), "Unexpected write request");
    console.log(`PASS ${width}px: scoped metrics, navigation, time range, Production switch, no fabricated metrics`);
    await context.close();
  }
} finally {
  await browser.close();
}
