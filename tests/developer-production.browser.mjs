import assert from "node:assert/strict";
const { chromium } = await import(process.env.PESAGUARD_PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.PESAGUARD_DEV_TEST_ORIGIN || "http://127.0.0.1:4397";
const user = { id: "fixture-user", email: "developer@example.test", displayName: "Fixture Developer" };
const org = { id: "fixture-org", name: "Fixture Workspace", slug: "fixture-workspace" };
const project = { id: "project-1", name: "Fixture integration", status: "ACTIVE", description: "Read reconciliation reports for the finance team." };
const permissions = ["project:read", "environment:read", "credential:read", "credential:create", "production_access:request", "production:view"];
const scope = { name: "transactions:read", description: "Read transactions", category: "Transactions", apiKeyAssignable: true, deprecated: false, restricted: false };
const other = { ...scope, name: "reports:read", description: "Read reports" };
const environments = [
  { id: "test-env", projectId: project.id, name: "Test", type: "SANDBOX", status: "ACTIVE", baseUrl: "https://sandbox.example.test" },
  { id: "live-env", projectId: project.id, name: "Live", type: "PRODUCTION", status: "ACTIVE", baseUrl: "https://production.example.test" },
];
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM || undefined, args: ["--no-sandbox"] });
try {
  for (const width of [320, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: "reduce", serviceWorkers: "block" });
    await context.addInitScript(({ user, org }) => {
      localStorage.setItem("pesaguard_session_token", "fixture-token");
      localStorage.setItem("pesaguard_session_expires_at", new Date(Date.now() + 3_600_000).toISOString());
      localStorage.setItem("pesaguard_refresh_token", "fixture-refresh");
      localStorage.setItem("pesaguard_session_user", JSON.stringify(user));
      localStorage.setItem("pesaguard_session_organization", JSON.stringify(org));
    }, { user, org });
    let access;
    let nextStatus = "missing";
    let keyPosts = [];
    let applications = [];
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      const method = route.request().method();
      const fulfill = (data, status = 200) => route.fulfill({ status, json: status >= 400 ? { error: { code: "SERVICE_UNAVAILABLE" } } : { data, requestId: "fixture" } });
      if (url.pathname === "/api/v1/auth/session") return fulfill({ user, organizationId: org.id, sessionId: "fixture", authorities: permissions });
      if (url.pathname === "/api/v1/platform/status") return fulfill({ maintenanceMode: false, features: {} });
      if (url.pathname === "/api/v1/projects") return fulfill({ items: [project] });
      if (url.pathname.endsWith("/environments")) return fulfill(environments);
      if (url.pathname === "/api/v1/scopes") return fulfill([scope, other]);
      if (url.pathname.endsWith("/api-keys/issuance")) return fulfill(null, 404);
      if (url.pathname === "/api/v1/production-access/requests") {
        const otherGrant = { id: "other", projectId: project.id, environmentId: "other-env", status: "ACTIVE", live: true, expiresAt: new Date(Date.now() + 60_000).toISOString() };
        if (nextStatus === "error") return fulfill(null, 503);
        if (nextStatus === "missing") return fulfill([otherGrant]);
        return fulfill([otherGrant, { ...access, status: nextStatus, live: nextStatus === "ACTIVE", expiresAt: ["ACTIVE", "APPROVED"].includes(nextStatus) ? new Date(Date.now() + 60_000).toISOString() : null }]);
      }
      if (url.pathname === "/api/v1/production-access/projects/project-1/requests" && method === "POST") {
        applications.push(route.request().postDataJSON());
        access = { id: "fixture-request-1", projectId: project.id, environmentId: "live-env", status: "PENDING", live: false, expiresAt: null, requestedScopes: applications.at(-1).requestedScopes };
        nextStatus = "PENDING";
        return fulfill(access, 201);
      }
      if (url.pathname.endsWith("/api-keys") && method === "POST") {
        keyPosts.push({ path: url.pathname, body: route.request().postDataJSON(), idempotency: route.request().headers()["idempotency-key"] });
        return fulfill({ id: "fixture-key", name: "Finance integration", key: "fixture-key-only-not-real", prefix: "fixture", baseUrl: environments[1].baseUrl }, 201);
      }
      if (url.pathname.endsWith("/go-live/readiness")) return fulfill({ state: "IN_PROGRESS", checks: [], canLaunch: false, readinessPercent: 20 });
      return fulfill([]);
    });
    const page = await context.newPage();
    const browserErrors = [];
    page.on("pageerror", (error) => browserErrors.push(error.message));
    await page.goto(origin + "/?page=api-keys");
    const flow = page.locator(".credential-environment-flow");
    const panel = page.getByRole("region", { name: "Production access", exact: true });
    await flow.getByRole("button", { name: "Sandbox", exact: true }).waitFor();
    await flow.getByRole("button", { name: "Production", exact: true }).click();
    await panel.getByRole("heading", { name: "Request production access" }).waitFor();
    assert.equal(await panel.getByRole("button", { name: "Create production key" }).count(), 0);
    await panel.getByRole("button", { name: "Request access", exact: true }).click();
    assert.equal(await panel.locator('[name="applicationName"]').inputValue(), project.name);
    assert.equal(await panel.locator('[name="organizationDetails"]').inputValue(), org.name);
    assert.equal(await panel.locator('[name="intendedApiUsage"]').inputValue(), project.description);
    await panel.locator('[name="requestedLimits"]').fill("100 daily requests");
    await panel.locator('[name="integrationInformation"]').fill("Server integration tested in Sandbox");
    await panel.locator('[name="securityInformation"]').fill("Credentials in managed secrets store");
    await panel.getByRole("checkbox", { name: /transactions:read/ }).check();
    await panel.getByRole("button", { name: "Submit for review" }).click();
    await panel.getByRole("heading", { name: "Request received" }).waitFor();
    assert.equal(applications.length, 1);
    assert.equal(applications[0].environmentId, "live-env");
    assert.equal(applications[0].requestedScopes, scope.name);
    assert.equal(applications[0].reason, project.description);
    assert.equal(await panel.getByRole("button", { name: "Request access", exact: true }).count(), 0);
    nextStatus = "APPROVED";
    await panel.getByRole("button", { name: "Refresh status" }).click();
    await panel.getByRole("heading", { name: "Approved, awaiting activation" }).waitFor();
    assert.equal(await panel.getByRole("button", { name: "Create production key" }).count(), 0);
    nextStatus = "ACTIVE";
    await panel.getByRole("button", { name: "Refresh status" }).click();
    await panel.getByRole("button", { name: "Create production key" }).click();
    const dialog = page.getByRole("dialog", { name: "Create production key" });
    await dialog.getByRole("textbox", { name: "Key name" }).fill("Finance integration");
    assert.equal(await dialog.getByRole("checkbox", { name: /reports:read/ }).count(), 0);
    const chosenScope = dialog.getByRole("checkbox", { name: /transactions:read/ });
    assert.equal(await chosenScope.isChecked(), false);
    await chosenScope.check();
    await dialog.getByRole("button", { name: "Create API key", exact: true }).click();
    await page.getByText("fixture-key-only-not-real", { exact: true }).waitFor();
    assert.equal(keyPosts.length, 1);
    assert.match(keyPosts[0].path, /\/project-1\/environments\/live-env\/api-keys$/);
    assert.deepEqual(keyPosts[0].body.scopes, [scope.name]);
    assert(keyPosts[0].idempotency);
    assert.equal(applications.length, 1);
    await page.getByRole("button", { name: /Close one-time reveal/ }).first().click();
    assert.equal(await page.getByText("fixture-key-only-not-real", { exact: true }).count(), 0);
    await panel.getByRole("button", { name: "Go-Live readiness" }).click();
    await page.getByRole("button", { name: "Open Production API Keys" }).click();
    await panel.getByRole("heading", { name: "Production access active" }).waitFor();
    await page.getByRole("button", { name: "Use Live for key creation", exact: true }).click();
    await panel.getByRole("button", { name: "Create production key" }).click();
    await dialog.getByRole("textbox", { name: "Key name" }).fill("Blocked after grant change");
    await dialog.getByRole("checkbox", { name: /transactions:read/ }).check();
    nextStatus = "SUSPENDED";
    await dialog.getByRole("button", { name: "Create API key", exact: true }).click();
    await panel.getByRole("heading", { name: "Production access suspended" }).waitFor();
    assert.equal(keyPosts.length, 1);
    if (width === 1440) {
      nextStatus = "error";
      await panel.getByRole("button", { name: "Refresh status" }).click();
      await panel.getByRole("heading", { name: "Production access unavailable" }).waitFor();
      assert.equal(await panel.getByRole("button", { name: "Create production key" }).count(), 0);
      await flow.getByRole("button", { name: "Sandbox", exact: true }).click();
      await page.getByRole("button", { name: "Create API key", exact: true }).first().click();
      const sandboxDialog = page.getByRole("dialog", { name: "Create API key" });
      await sandboxDialog.getByRole("checkbox", { name: /reports:read/ }).waitFor();
      await sandboxDialog.getByRole("button", { name: "Cancel" }).click();
      assert.equal(keyPosts.length, 1);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 ? [] :
      Array.from(document.querySelectorAll("body *")).filter((element) => element.getBoundingClientRect().right > innerWidth + 1)
        .slice(0, 10).map((element) => [element.tagName, String(element.className), Math.round(element.getBoundingClientRect().right)]));
    assert.deepEqual(overflow, [], `horizontal overflow at ${width}: ${JSON.stringify(overflow)}`);
    assert.deepEqual(browserErrors, []);
    await context.close();
  }
  console.log("Production request, status refresh, scope restrictions, key reveal, and Go-Live handoff passed at 320, 768 and 1440px.");
} finally {
  await browser.close();
}
