// Signed-in browser test. Dedicated fixture build and intercepted transport only.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PESAGUARD_PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.PESAGUARD_DEV_TEST_ORIGIN || "http://127.0.0.1:4397";
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM || undefined, args: ["--no-sandbox"] });
const org = { id: "fixture-org", name: "Fixture Developer Lab", slug: "fixture" };
const user = { id: "fixture-user", email: "dev@example.test", displayName: "Fixture Developer" };
const auth = ["credential:read", "credential:create", "credential:update", "credential:revoke", "credential:rotate", "usage:read", "webhook:read", "audit:read", "project:read", "environment:read"];
const live = { id: "old-live", environmentType: "PRODUCTION", projectId: "old-project", environmentId: "old-production",
  name: "Existing Live key", prefix: "pgk_live_fixture", scopes: ["usage:read"], status: "ACTIVE",
  createdAt: "2026-12-18T00:00:00Z", lastUsedAt: null, description: "Historical credential" };
const test = { ...live, id: "new-test", environmentType: "SANDBOX", projectId: "managed-project", environmentId: "managed-test",
  name: "Invoice testing", prefix: "pgk_sbx_fixture", description: "Only for reconciliation testing" };

try {
  for (const width of [320, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: "reduce", serviceWorkers: "block" });
    await context.addInitScript(({ org, user }) => {
      localStorage.setItem("pesaguard_session_token", "fixture-session-not-real");
      localStorage.setItem("pesaguard_session_expires_at", new Date(Date.now() + 3_600_000).toISOString());
      localStorage.setItem("pesaguard_refresh_token", "fixture-refresh-not-real");
      localStorage.setItem("pesaguard_session_user", JSON.stringify(user));
      localStorage.setItem("pesaguard_session_organization", JSON.stringify(org));
      localStorage.setItem("pesaguard.active-project-id", "old-project");
      localStorage.setItem("pesaguard.active-environment.old-project", "old-production");
    }, { org, user });
    const calls = [];
    let hasTest = false;
    let failPolicy = false;
    let paused = false;
    let liveItem = { ...live };
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      const method = request.method(), path = url.pathname;
      const reply = (data, status = 200) => route.fulfill({ status, json: status < 400 ? { data } : { error: { code: status === 404 ? "NOT_FOUND" : "FORBIDDEN" } } });
      calls.push({ method, path, query: url.search, body: request.postDataJSON(), headers: request.headers() });
      if (path === "/api/v1/auth/session") return reply({ user, organizationId: org.id, sessionId: "fixture", authorities: auth });
      if (path === "/api/v1/platform/status") return reply({ maintenanceMode: false, features: {} });
      if (path === "/api/v1/api-keys/issuance") {
        if (failPolicy) return reply(null, 404);
        return reply({ environmentType: "SANDBOX", projectId: hasTest ? test.projectId : null,
          environmentId: hasTest ? test.environmentId : null, canIssue: !paused, reason: paused ? "TEST_ISSUANCE_DISABLED" : null,
          allowedScopes: paused ? [] : test.scopes, defaultExpiresIn: "PT2160H" });
      }
      if (path === "/api/v1/api-keys" && method === "GET") return reply(hasTest ? [liveItem, test] : [liveItem]);
      if (path === "/api/v1/api-keys" && method === "POST") {
        hasTest = true;
        return reply({ ...test, key: "pgk_sbx_fixture_one_time_only", baseUrl: origin }, 201);
      }
      if (path.endsWith("/old-live/details") && method === "PATCH") {
        liveItem = { ...liveItem, ...request.postDataJSON() };
        return reply(liveItem);
      }
      if (path.endsWith("/old-live/rotate") && method === "POST") {
        return reply({ ...liveItem, key: "pgk_live_fixture_replacement_only", baseUrl: origin }, 201);
      }
      if (path.endsWith("/old-live") && method === "DELETE") {
        liveItem = { ...liveItem, status: "REVOKED" };
        return route.fulfill({ status: 204 });
      }
      if (path === "/api/v1/usage") return reply({ summary: { totalRequests: 3, errorRate: 0, p95LatencyMs: 7 },
        points: [{ windowStart: "2026-12-18T08:00:00Z", successfulRequests: 3, failedRequests: 0 }] });
      if (path === "/api/v1/events/deliveries") return reply({ items: [], totalElements: 0 });
      if (path === "/api/v1/developer/preferences") return reply({ requestTimeoutMs: 5000, retryCount: 0 });
      if (path === "/api/v1/projects/managed-project/environments") return reply([
        { id: "different-live", projectId: "managed-project", type: "PRODUCTION", status: "ACTIVE", baseUrl: "https://must-not-be-used.example.test" },
        { id: "managed-test", projectId: "managed-project", type: "SANDBOX", status: "ACTIVE", baseUrl: origin },
      ]);
      return reply([]);
    });
    const p = await context.newPage();
    p.setDefaultTimeout(8500);
    const errors = [];
    p.on("pageerror", (error) => errors.push(error.message));
    await p.goto(origin + (width === 320 ? "/onboarding?nextStep=project" : width === 768 ? "/projects/old-project/settings" : "/?page=environments"));
    await p.waitForURL(origin + "/?page=api-keys");
    await p.getByRole("heading", { name: "API Keys", exact: true }).waitFor();
    const visibleText = (name) => p.getByText(name, { exact: true }).filter({ visible: true });
    await visibleText("Existing Live key").waitFor();
    await visibleText("pgk_live_fixture••••••••").waitFor();
    assert.equal(await p.getByLabel("Active project").count(), 0);
    assert.equal(await p.getByLabel("Active environment").count(), 0);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
    assert(calls.every((call) => call.method === "GET"), "No resources should be created by navigation");
    const nav = p.getByRole("navigation", { name: "Main navigation" });
    if (width < 851) await p.getByRole("button", { name: "Open navigation" }).click();
    for (const label of ["Projects", "Environments"]) assert.equal(await nav.getByRole("button", { name: label, exact: true }).count(), 0);
    if (width < 851) await p.getByRole("button", { name: "Close navigation" }).click();
    await p.getByRole("button", { name: /Open command center/ }).click();
    assert.equal(await p.getByText("Create project", { exact: true }).count(), 0);
    await p.keyboard.press("Escape");

    await p.getByRole("button", { name: "Add API key", exact: true }).click();
    const add = p.getByRole("dialog", { name: "Add API key" });
    assert.equal(await add.locator("select").count(), 0);
    await add.getByLabel("Key name").fill(test.name);
    await add.getByLabel(/Description/).fill(test.description);
    await add.getByRole("button", { name: "Read-only" }).click();
    await add.getByRole("button", { name: "Add API key", exact: true }).click();
    await visibleText("pgk_sbx_fixture_one_time_only").waitFor();
    const writes = () => calls.filter((call) => call.method !== "GET");
    assert.equal(writes().length, 1);
    assert.equal(writes()[0].path, "/api/v1/api-keys");
    assert.deepEqual(writes()[0].body, { name: test.name, scopes: test.scopes, description: test.description });
    assert(writes()[0].headers["idempotency-key"]);
    await p.getByRole("button", { name: "Close one-time reveal" }).click();
    assert.equal(await visibleText("pgk_sbx_fixture_one_time_only").count(), 0);
    await visibleText(test.name).waitFor();
    await p.getByLabel("Filter by key type").selectOption("SANDBOX");
    assert.equal(await visibleText(live.name).count(), 0);
    await p.getByLabel("Filter by key type").selectOption("");
    await p.goto(origin + "/");
    await p.getByText("3 successful · 0 failed").waitFor();
    assert(calls.some((call) => call.path === "/api/v1/usage" && call.query.includes("environmentId=managed-test") && call.query.includes("projectId=managed-project")));
    assert(!calls.some((call) => call.query.includes("old-production")));

    if (width === 1440) {
      await p.goto(origin + "/?page=api-explorer");
      await p.getByRole("button", { name: /^API key/ }).click();
      await p.getByText("Test API URL", { exact: true }).waitFor();
      assert.equal(await p.getByLabel("Project", { exact: true }).count(), 0);
      assert.equal(await p.getByLabel("Environment", { exact: true }).count(), 0);
      await p.getByLabel("API key", { exact: true }).fill("pgk_live_fixture_unsent");
      assert(await p.getByRole("button", { name: /Send request/i }).isDisabled());
      assert(!calls.some((call) => call.headers.authorization?.includes("pgk_live_")));
      await p.goto(origin + "/go-live/readiness");
      await p.getByRole("heading", { name: "Live access" }).waitFor();
      assert.equal(await p.getByText("Create Production environment", { exact: true }).count(), 0);
      await p.goto(origin + "/?page=api-keys");
      await p.getByRole("button", { name: "More actions for Existing Live key" }).click();
      await p.getByRole("menuitem", { name: "Edit details" }).click();
      const edit = p.getByRole("dialog", { name: "Edit API key" });
      await edit.getByLabel(/Description/).fill("Updated legacy description");
      await edit.getByRole("button", { name: "Save details" }).click();
      await visibleText("Updated legacy description").waitFor();
      assert.equal(writes().at(-1).path, "/api/v1/projects/old-project/environments/old-production/api-keys/old-live/details");
      await p.getByRole("button", { name: "More actions for Existing Live key" }).click();
      await p.getByRole("menuitem", { name: "Rotate key" }).click();
      await p.getByRole("dialog", { name: "Confirm key action" }).getByRole("button", { name: "Rotate key", exact: true }).click();
      await visibleText("pgk_live_fixture_replacement_only").waitFor();
      await p.getByRole("button", { name: "Close one-time reveal" }).click();
      await p.getByRole("button", { name: "More actions for Existing Live key" }).click();
      await p.getByRole("menuitem", { name: "Revoke key" }).click();
      await p.getByRole("dialog", { name: "Confirm key action" }).getByRole("button", { name: "Revoke key", exact: true }).click();
      await visibleText("Revoked").waitFor();
      assert.equal(writes().at(-1).path, "/api/v1/projects/old-project/environments/old-production/api-keys/old-live");
      assert.equal(writes().at(-1).method, "DELETE");
    }

    paused = true;
    await p.goto(origin + "/?page=api-keys");
    await p.getByText("New Test key creation is paused. You can still manage existing keys.").waitFor();
    assert(await p.getByRole("button", { name: "Add API key", exact: true }).isDisabled());
    await visibleText(test.name).waitFor();
    failPolicy = true;
    await p.reload();
    await p.getByText("Test key creation is unavailable until the API confirms the new setup.").waitFor();
    assert(await p.getByRole("button", { name: "Add API key", exact: true }).isDisabled());
    assert(!writes().some((call) => /onboarding|\/projects$|\/environments$/.test(call.path)));
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: retired setup links, direct Test creation, verified Test-only metrics, Live inventory/actions, paused and old API fail closed`);
    await context.close();
  }
} finally {
  await browser.close();
}
