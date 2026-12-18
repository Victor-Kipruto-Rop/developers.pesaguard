// Exercises the user's Finance routes on a local production bundle; all backend requests are intercepted.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const origin = process.env.PESAGUARD_DEVELOPER_TEST_ORIGIN || "http://127.0.0.1:4173";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const api = "https://api.developers.pesaguard.co.ke";
const base = "/api/v1/finance";
const { chromium } = await import(process.env.PESAGUARD_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PESAGUARD_PLAYWRIGHT_MODULE).href : "playwright");
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM || undefined, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const future = new Date(Date.now() + 3_600_000).toISOString();
const time = "2026-12-18T09:25:00Z";
const user = { id: "finance-fixture-user", email: "finance@example.test", displayName: "Sample Finance" };
const organization = { id: "finance-fixture-org", name: "Finance sample workspace", slug: "finance-sample" };
const session = { user, organization, accessToken: "fixture-session", tokenType: "Bearer",
  expiresAt: future, refreshToken: "fixture-refresh", refreshTokenExpiresAt: future };
const csv = 'id,reference,status,matchedAt,score\r\n"row-0","M-PESA-0","MATCHED","2026-12-18T09:25:00Z","0.999900"\r\n';
const settlement = {
  id: 1234, reference: "Evidence ABC", status: "MISMATCHED", currency: "KES",
  providerAmount: "999999999999.0000100", ledgerAmount: "999999999999.0000000", settlementAmount: null,
  providerLedgerDelta: "0.0000100", providerSettlementDelta: null, asOf: time, keySecret: "UNRENDERED-CANARY",
};
const exception = {
  id: "exception-1", reference: "Exception XYZ", status: "OPEN", severity: "HIGH", type: "AMOUNT_MISMATCH",
  detectedAt: time, accountToken: "UNRENDERED-CANARY",
};
const cases = ["eligible", "ineligible", "unavailable", "malformed"];

try {
  for (const width of [320, 768, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
    let scenario = "eligible";
    let settlementEmpty = true, exportMode = "ok", malformedList = false;
    const requests = [];
    await ctx.route("**/*", async (route) => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== api) return route.abort();
      const headers = {
        "access-control-allow-origin": origin, "access-control-allow-methods": "GET,POST,OPTIONS",
        "access-control-allow-headers": req.headers()["access-control-request-headers"] || "content-type",
        "access-control-allow-credentials": "true",
      };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const path = url.pathname;
      const success = (data) => route.fulfill({ headers, json: { data } });
      requests.push({ path, url, method: req.method(), auth: req.headers().authorization });
      if (path === "/api/v1/auth/login") return success(session);
      if (path === "/api/v1/auth/session") return success({ user, organizationId: organization.id, sessionId: "fixture-only", authorities: ["organization:read", "audit:read", "usage:read"] });
      if (path === "/api/v1/platform/status") return success({ maintenanceMode: false, features: {} });
      if (path === base + "/availability") return success(scenario === "malformed" ? { eligible: "true", available: true }
        : { eligible: scenario !== "ineligible", available: scenario === "eligible" });
      if (path.startsWith(base + "/")) {
        assert.equal(req.method(), "GET");
        assert.equal(req.headers().authorization, "Bearer fixture-session");
        assert.equal(scenario, "eligible", "Disallowed connection must not request records or exports");
        if (path.endsWith("/export")) {
          const format = url.searchParams.get("format");
          assert(format === "csv" || format === "json");
          assert.equal(url.searchParams.size, 1, "Export must not submit workspace or environment identifiers");
          if (exportMode === "over-limit") return route.fulfill({ status: 413, headers, json: { error: { code: "FINANCE_EXPORT_TOO_LARGE" } } });
          if (exportMode === "wrong-format") return route.fulfill({ headers, contentType: "text/html", body: "<!doctype html><p>Not a valid attachment</p>" });
          return route.fulfill({ headers, contentType: format === "csv" ? "text/csv; charset=utf-8" : "application/json", body: format === "csv" ? csv : JSON.stringify([exportMode === "unsafe-json" ? exception : Object.fromEntries(Object.entries(exception).filter(([key]) => key !== "accountToken"))]) });
        }
        const limit = Number(url.searchParams.get("limit"));
        const offset = Number(url.searchParams.get("offset"));
        assert.equal(url.searchParams.size, 2, "Record requests are scoped by the session, not a browser-supplied tenant");
        assert.equal(limit, 25);
        if (malformedList) return success({ items: [exception], limit: 10, offset, hasMore: false });
        const items = path.endsWith("/reconciliation") ? Array.from({ length: offset === 0 ? 25 : 1 }, (_, index) => ({
          id: "row-" + (offset + index), reference: "M-PESA-" + (offset + index), status: "MATCHED", matchedAt: time, score: "0.999900",
          apiKey: "UNRENDERED-CANARY",
        })) : path.endsWith("/three-way-match") ? settlementEmpty ? [] : [settlement] : [exception];
        return success({ items, limit, offset, hasMore: path.endsWith("/reconciliation") && offset === 0 });
      }
      return success({ items: [], totalElements: 0, unreadCount: 0 });
    });

    const page = await ctx.newPage();
    page.setDefaultTimeout(7500);
    await page.goto(origin + "/login");
    await page.locator("#public-login-identifier").fill(user.email);
    await page.locator("#public-login-password").fill("SyntheticFinance123!");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.getByRole("heading", { name: organization.name }).waitFor();
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    if (width < 851) await page.getByRole("button", { name: "Open navigation" }).click();
    await nav.getByRole("button", { name: "Finance", exact: true }).click();
    await page.waitForURL(origin + "/finance");
    const recordTable = page.getByRole("table", { name: "Reconciliation logs" });
    await recordTable.getByText("M-PESA-0", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(await recordTable.getByText("UNRENDERED-CANARY").count(), 0);
    await recordTable.getByText("0.999900").first().waitFor();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await recordTable.getByText("M-PESA-25", { exact: true }).waitFor();
    assert.equal(await recordTable.getByText("M-PESA-0", { exact: true }).count(), 0);
    const csvReady = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const csvResult = await csvReady;
    assert.equal(csvResult.suggestedFilename(), "pesaguard-reconciliation.csv");
    assert.equal(await readFile(await csvResult.path(), "utf8"), csv);
    exportMode = "over-limit";
    await page.getByRole("button", { name: "Export CSV" }).click();
    await page.getByRole("alert").getByText("never silently truncates", { exact: false }).waitFor();
    exportMode = "wrong-format";
    await page.getByRole("button", { name: "Export CSV" }).click();
    await page.getByRole("alert").getByText("Could not download this export.", { exact: false }).waitFor();
    exportMode = "ok";

    const financeNav = page.getByRole("navigation", { name: "Finance views" });
    await financeNav.getByRole("button", { name: "Three-Way Match" }).click();
    await page.getByText("No settlement evidence has been recorded for this workspace.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Export CSV" }).count(), 0);
    settlementEmpty = false;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    const matchTable = page.getByRole("table", { name: "Three-Way Match" });
    await matchTable.getByText("999999999999.0000100", { exact: true }).waitFor();
    await matchTable.getByText("0.0000100", { exact: true }).waitFor();
    assert.equal(await matchTable.getByText("Not recorded", { exact: true }).count(), 2);
    assert.equal(await page.getByText("UNRENDERED-CANARY").count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

    await financeNav.getByRole("button", { name: "Exception queue" }).click();
    const exceptionTable = page.getByRole("table", { name: "Exception queue" });
    await exceptionTable.getByText("Exception XYZ", { exact: true }).waitFor();
    assert.equal(await exceptionTable.getByRole("button").count(), 0);
    exportMode = "unsafe-json";
    await page.getByRole("button", { name: "Export JSON" }).click();
    await page.getByRole("alert").getByText("Could not download this export.", { exact: false }).waitFor();
    exportMode = "ok";
    const jsonReady = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON" }).click();
    const jsonResult = await jsonReady;
    assert.equal(jsonResult.suggestedFilename(), "pesaguard-exceptions.json");
    assert.equal(JSON.parse(await readFile(await jsonResult.path(), "utf8"))[0].reference, "Exception XYZ");

    malformedList = true;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByRole("alert").getByText("No financial records are shown.", { exact: false }).waitFor();
    assert.equal(await exceptionTable.count(), 0);
    assert.equal(await page.getByRole("button", { name: /Export/ }).count(), 0);
    malformedList = false;

    for (const mode of cases.slice(1)) {
      scenario = mode;
      const before = requests.filter((record) => record.path.startsWith(base + "/") && record.path !== base + "/availability").length;
      await page.goto(origin + "/finance");
      const expected = mode === "ineligible" ? "Finance access is not available to this seat"
        : mode === "unavailable" ? "Core finance records unavailable" : "Finance access could not be verified";
      await page.getByRole("heading", { name: expected }).waitFor();
      assert.equal(await financeNav.count(), 0);
      assert.equal(await page.getByRole("button", { name: /Export/ }).count(), 0);
      assert.equal(requests.filter((record) => record.path.startsWith(base + "/") && record.path !== base + "/availability").length, before);
      if (width < 851) await page.getByRole("button", { name: "Open navigation" }).click();
      assert.equal(await nav.getByRole("button", { name: "Finance", exact: true }).count(), mode === "unavailable" ? 1 : 0);
    }
    console.log(`PASS ${width}px: Finance navigation, live-only access probe, records + pagination, exact deltas, read-only exceptions, verified CSV/JSON downloads, old/malformed/unavailable API handling`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
