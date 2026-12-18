import assert from "node:assert/strict";
const { chromium } = await import(process.env.PESAGUARD_PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.PESAGUARD_DEV_TEST_ORIGIN || "http://127.0.0.1:4397";
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM || undefined, args: ["--no-sandbox"] });
const user = { id: "test-user", email: "key-fixtures@example.test", displayName: "Fixture Developer" };
const org = { id: "test-org", name: "Fixture Workspace", slug: "fixture" };
const project = { id: "test-project", name: "Payout connector", status: "ACTIVE" };
const auth = ["project:read", "environment:read", "credential:read", "credential:create", "credential:update", "credential:rotate", "credential:revoke", "production_access:request", "production:view"];
const scopes = ["transactions:read", "reports:write", "profiles:read"].map((name) => ({
  name, description: name, category: "Test", apiKeyAssignable: true, deprecated: false, restricted: name === "profiles:read",
}));
const environments = [
  { id: "test-env", projectId: project.id, name: "Test", type: "SANDBOX", status: "ACTIVE", baseUrl: "https://sandbox.example.test" },
  { id: "live-env", projectId: project.id, name: "Live", type: "PRODUCTION", status: "ACTIVE", baseUrl: "https://production.example.test" },
];
const fixtureKey = (id, name, permission) => ({ id, name, projectId: project.id, environmentId: "test-env", prefix: "fixture_" + id,
  description: null, scopes: [permission], status: "ACTIVE", requestCount: 0, lastUsedAt: null,
  createdAt: "2026-12-17T12:00:00Z", expiresAt: "2027-03-17T12:00:00Z" });

try {
  for (const width of [320, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", serviceWorkers: "block" });
    const writes = [];
    let failPolicy = false;
    let failCreate = false;
    let liveEligible = false;
    let items = [fixtureKey("alpha", "Alpha integration", scopes[0].name), fixtureKey("beta", "Beta integration", scopes[1].name)];
    await context.addInitScript(({ user, org }) => {
      localStorage.setItem("pesaguard_session_token", "synthetic-not-a-token");
      localStorage.setItem("pesaguard_session_expires_at", new Date(Date.now() + 3_600_000).toISOString());
      localStorage.setItem("pesaguard_refresh_token", "synthetic-refresh-not-a-token");
      localStorage.setItem("pesaguard_session_user", JSON.stringify(user));
      localStorage.setItem("pesaguard_session_organization", JSON.stringify(org));
    }, { user, org });
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      const json = (data, status = 200) => route.fulfill({ status, json: status >= 400 ? { error: { code: "FORBIDDEN" } } : { data } });
      if (url.pathname === "/api/v1/auth/session") return json({ user, organizationId: org.id, sessionId: "fixture", authorities: auth });
      if (url.pathname === "/api/v1/platform/status") return json({ maintenanceMode: false, features: {} });
      if (url.pathname === "/api/v1/projects") return json({ items: [project] });
      if (url.pathname.endsWith("/environments")) return json(environments);
      if (url.pathname === "/api/v1/scopes") return json(scopes);
      if (url.pathname === "/api/v1/production-access/requests") return json(liveEligible ? [{
        id: "grant-fixture", projectId: project.id, environmentId: "live-env", status: "ACTIVE", live: true,
        requestedScopes: scopes[0].name, expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }] : []);
      const environment = environments.find((item) => url.pathname.includes(`/environments/${item.id}/api-keys`));
      if (!environment) return json([]);
      const live = environment.type === "PRODUCTION";
      if (url.pathname.endsWith("/issuance")) {
        if (failPolicy && !live) return json(null, 403);
        return json({ environmentId: environment.id, environmentType: environment.type, canIssue: !live || liveEligible,
          reason: live && !liveEligible ? "NO_ACTIVE_PRODUCTION_GRANT" : null,
          allowedScopes: live && !liveEligible ? [] : live ? [scopes[0].name] : [scopes[0].name, scopes[1].name], defaultExpiresIn: "PT2160H" });
      }
      if (req.method() === "GET") return json(live ? [] : items);
      writes.push({ path: url.pathname, method: req.method(), body: req.postDataJSON(), idempotency: req.headers()["idempotency-key"] });
      if (req.method() === "POST" && url.pathname.endsWith("/api-keys")) {
        if (failCreate) return json(null, 403);
        const next = { ...fixtureKey("new", writes.at(-1).body.name, scopes[0].name), description: writes.at(-1).body.description ?? null };
        if (!live) items = [...items, next];
        return json({ ...next, environmentId: environment.id, key: "fixture-one-time-secret", baseUrl: environment.baseUrl }, 201);
      }
      if (req.method() === "PATCH" && url.pathname.endsWith("/alpha/details")) {
        items = items.map((item) => item.id === "alpha" ? { ...item, ...writes.at(-1).body } : item);
        return json(items.find((item) => item.id === "alpha"));
      }
      if (req.method() === "POST" && url.pathname.endsWith("/beta/rotate")) {
        const rotated = fixtureKey("beta", "Beta integration", scopes[1].name);
        return json({ ...rotated, key: "fixture-replacement-only", baseUrl: environment.baseUrl });
      }
      if (req.method() === "DELETE" && url.pathname.endsWith("/beta")) {
        items = items.map((item) => item.id === "beta" ? { ...item, status: "REVOKED" } : item);
        return route.fulfill({ status: 204 });
      }
      return json(null, 403);
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8500);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/?page=api-keys");
    const visible = (text) => page.getByText(text, { exact: true }).filter({ visible: true });
    await visible("Alpha integration").waitFor();
    assert.equal(await page.getByText("fixture-one-time-secret", { exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.getByLabel("Search keys").fill("Beta");
    assert.equal(await visible("Alpha integration").count(), 0);
    await visible("Beta integration").waitFor();
    await page.getByLabel("Search keys").clear();
    await page.getByLabel("Filter by permission").selectOption(scopes[0].name);
    assert.equal(await visible("Beta integration").count(), 0);
    await page.getByLabel("Filter by permission").selectOption("");

    await page.getByRole("button", { name: "Add API key", exact: true }).click();
    const add = page.getByRole("dialog", { name: "Add API key", exact: true });
    assert.equal(await add.getByLabel("Expiration").count(), 0);
    assert.equal(await add.locator("select").count(), 0);
    assert(await add.getByRole("button", { name: "Add API key", exact: true }).isDisabled());
    await add.getByLabel("Key name").fill("Finance tool");
    await add.getByLabel(/Description/).fill("Pull reconciliation data");
    await add.getByRole("button", { name: "Read-only", exact: true }).click();
    await add.getByText("Selected: transactions:read", { exact: true }).waitFor();
    if (width === 1440) {
      failCreate = true;
      await add.getByRole("button", { name: "Add API key", exact: true }).click();
      await add.getByRole("alert").waitFor();
      assert.equal(await visible("fixture-one-time-secret").count(), 0);
      failCreate = false;
    }
    await add.getByRole("button", { name: "Add API key", exact: true }).click();
    await visible("fixture-one-time-secret").waitFor();
    assert.deepEqual(writes.at(-1).body, { name: "Finance tool", description: "Pull reconciliation data", scopes: [scopes[0].name], expiresIn: "PT2160H", expectedEnvironmentType: "SANDBOX" });
    assert(writes.at(-1).idempotency);
    if (width === 1440) assert.equal(writes.at(-1).idempotency, writes.at(-2).idempotency);
    await page.getByRole("button", { name: "Close one-time reveal" }).click();
    assert.equal(await page.getByText("fixture-one-time-secret", { exact: true }).count(), 0);
    await visible("Finance tool").waitFor();

    await page.getByRole("button", { name: "More actions for Alpha integration" }).click();
    await page.getByRole("menuitem", { name: "Edit details" }).click();
    const edit = page.getByRole("dialog", { name: "Edit API key" });
    await edit.getByLabel("Key name").fill("Renamed integration");
    await edit.getByLabel(/Description/).fill("Used by the ledger team");
    await edit.getByRole("button", { name: "Save details" }).click();
    await visible("Renamed integration").waitFor();
    assert.deepEqual(writes.at(-1).body, { name: "Renamed integration", description: "Used by the ledger team" });
    assert.match(writes.at(-1).path, /\/alpha\/details$/);

    if (width === 1440) {
      await page.getByRole("button", { name: "More actions for Beta integration" }).click();
      await page.getByRole("menuitem", { name: "Rotate key" }).click();
      await page.getByRole("dialog", { name: "Confirm key action" }).getByRole("button", { name: "Rotate key", exact: true }).click();
      await visible("fixture-replacement-only").waitFor();
      await page.getByRole("button", { name: "Close one-time reveal" }).click();
      await page.getByRole("button", { name: "More actions for Beta integration" }).click();
      await page.getByRole("menuitem", { name: "Revoke key" }).click();
      await page.getByRole("dialog", { name: "Confirm key action" }).getByRole("button", { name: "Revoke key", exact: true }).click();
      await visible("Revoked").waitFor();
      assert.equal(writes.at(-1).method, "DELETE");
    }

    await page.locator(".credential-environment-flow").getByRole("button", { name: "Production", exact: true }).click();
    await page.getByRole("heading", { name: "Request production access" }).waitFor();
    assert(await page.getByRole("button", { name: "Add Live API key", exact: true }).isDisabled());
    assert.equal(await visible("Finance tool").count(), 0);
    liveEligible = true;
    await page.getByRole("region", { name: "Production access" }).getByRole("button", { name: "Refresh status" }).click();
    await page.getByRole("button", { name: "Add Live API key", exact: true }).click();
    const live = page.getByRole("dialog", { name: "Add Live API key" });
    await live.getByRole("button", { name: "Custom", exact: true }).click();
    assert.equal(await live.getByRole("checkbox").count(), 1);
    await live.getByRole("checkbox", { name: /transactions:read/ }).waitFor();
    await live.getByRole("button", { name: "Cancel" }).click();
    assert(!writes.some((row) => row.path.includes("/live-env/")));

    failPolicy = true;
    await page.locator(".credential-environment-flow").getByRole("button", { name: "Sandbox", exact: true }).click();
    await page.getByText("Key creation policy is unavailable. No key can be issued until it is confirmed.").waitFor();
    assert(await page.getByRole("button", { name: "Add API key", exact: true }).isDisabled());
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS ${width}px: mask and filters, one-time test issuance, edits, Live policy, auth denial`);
  }
} finally {
  await browser.close();
}
