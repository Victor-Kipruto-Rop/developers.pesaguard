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
  "usage:read", "webhook:read", "webhook:create", "audit:read", "production:view"];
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
    let unavailable = false;
    const endpoints = Array.from({length:13}, (_, index)=>({
      id:`fixture-endpoint-${index+1}`, name:`Fixture endpoint ${index+1}`, url:`https://example.invalid/hooks/${index+1}`,
      projectId:project.id, environmentId:environments[0].id, status:index===12?"SUSPENDED":"ACTIVE",
      createdAt:new Date(Date.UTC(2026,11,index+1)).toISOString(),
    }));
    const recorded = {id:"fixture-attempt-1",eventId:"fixture-event-1",eventType:"fixture.platform.ready",
      subscriptionId:"fixture-subscription-1",environmentId:environments[0].id,endpointId:endpoints[0].id,attempt:1,
      status:"DELIVERED",responseCode:204,errorCode:null,latencyMs:31,nextAttemptAt:null,createdAt:"2026-12-18T12:00:00Z"};
    let createdRequest;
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
      if (url.pathname === "/api/v1/api-keys/issuance") return route.fulfill({ headers, json: { data: {
        projectId: project.id, environmentId: environments[0].id, environmentType: "SANDBOX", canIssue: true,
        reason: null, allowedScopes: ["usage:read"], defaultExpiresIn: "PT2160H",
      } } });
      if (url.pathname === "/api/v1/usage") {
        return unavailable
          ? route.fulfill({ headers, status: 403, json: { error: { code: "FORBIDDEN" } } })
          : route.fulfill({ headers, json: { data: usage } });
      }
      if (url.pathname === "/api/v1/webhooks/endpoints") {
        if (req.method()==="POST") {
          createdRequest=req.postDataJSON();
          const saved={...createdRequest,id:"fixture-new-endpoint",status:"ACTIVE",createdAt:"2026-12-20T12:00:00Z"};
          endpoints.push(saved);
          return route.fulfill({headers,json:{data:{endpoint:saved,signingSecret:"fixture-single-display-secret"}}});
        }
        return route.fulfill({headers,json:{data:endpoints}});
      }
      if (url.pathname === "/api/v1/events/catalog") return route.fulfill({ headers, json: { data: [
        { name:"fixture.platform.ready", description:"Synthetic platform event", category:"PLATFORM", version:2, schema:'{"type":"object"}', lifecycle:"ACTIVE" },
        { name:"fixture.notification.sent", description:"Synthetic notification event", category:"NOTIFICATIONS", version:1, lifecycle:"DEPRECATED" },
      ] } });
      if (url.pathname === "/api/v1/events/deliveries") {
        return route.fulfill({ headers, json: { data: unavailable
          ? { items: [], totalElements: 0 } : {items:[recorded],totalElements:1} } });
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
    if (width < 851) await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Webhooks",exact:true}).click();
    const inventory=page.getByRole("region",{name:"Webhook endpoint inventory"});
    await inventory.waitFor();
    assert.equal(await inventory.getByRole("row").count(),13);
    await page.getByRole("button",{name:"Next",exact:true}).click();
    await inventory.getByText("Fixture endpoint 1",{exact:true}).waitFor();
    await page.getByLabel("Endpoint status").selectOption("SUSPENDED");
    assert.equal(await inventory.getByRole("row").count(),2);
    await inventory.getByText("Fixture endpoint 13",{exact:true}).waitFor();
    await page.getByLabel("Endpoint status").selectOption("ALL");
    await page.getByLabel("Search endpoints").fill("fixture endpoint 7");
    assert.equal(await inventory.getByRole("row").count(),2);
    await inventory.getByRole("button",{name:"View details for Fixture endpoint 7",exact:true}).click();
    await page.getByRole("heading",{name:"Fixture endpoint 7",exact:true}).waitFor();
    await page.getByRole("button",{name:"Create webhook",exact:true}).click();
    const drawer=page.getByRole("dialog",{name:"Create webhook"});
    await drawer.getByText("Endpoint configuration",{exact:true}).waitFor();
    await drawer.getByText("Event subscriptions",{exact:true}).waitFor();
    assert.equal(await drawer.getByLabel("Environment",{exact:true}).inputValue(),"Sandbox (Test)");
    await drawer.getByLabel("Endpoint name").fill("New fixture destination");
    await drawer.getByLabel("HTTPS destination URL").fill("http://example.invalid/new");
    assert(await drawer.getByRole("button",{name:"Create webhook",exact:true}).isDisabled());
    await drawer.getByLabel("HTTPS destination URL").fill("https://example.invalid/new");
    await drawer.getByRole("button",{name:"Create webhook",exact:true}).click();
    const key=page.getByRole("dialog",{name:"Signing secret"});
    await key.getByText("fixture-single-display-secret",{exact:true}).waitFor();
    assert.deepEqual(createdRequest,{projectId:project.id,environmentId:environments[0].id,name:"New fixture destination",url:"https://example.invalid/new"});
    await key.getByRole("button",{name:"I’ve saved it",exact:true}).click();
    await page.getByRole("heading",{name:"New fixture destination",exact:true}).waitFor();
    assert.equal(await page.getByText("fixture-single-display-secret",{exact:true}).count(),0);
    await page.getByRole("button",{name:"Event catalog",exact:true}).click();
    const catalog=page.getByRole("region",{name:"Event catalog"});
    await catalog.getByText("2 events found",{exact:true}).waitFor();
    await catalog.getByLabel("Search event definitions").fill("platform");
    await catalog.getByText("1 event found",{exact:true}).waitFor();
    await catalog.getByRole("button",{name:"fixture.platform.ready",exact:true}).click();
    const modal=page.getByRole("dialog",{name:"Event details"});
    await modal.getByText('{"type":"object"}',{exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await modal.waitFor({state:"hidden"});
    await page.getByRole("button",{name:"Delivery logs",exact:true}).click();
    await page.getByRole("heading",{name:"Delivery attempts",exact:true}).waitFor();
    await page.getByLabel("Search deliveries").fill("fixture-attempt-1");
    await page.getByRole("button",{name:"View delivery fixture-attempt-1",exact:true}).click();
    const delivery=page.getByRole("dialog",{name:"Delivery details",exact:true});
    await delivery.getByText("204",{exact:true}).waitFor();
    await delivery.getByText("31 ms",{exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await delivery.waitFor({state:"hidden"});
    assert(requests.some(r=>r.path==="/api/v1/events/catalog"));
    assert(requests.filter(r=>r.method==="GET"&&r.path==="/api/v1/webhooks/endpoints").every(r=>r.parameters.environmentId===environments[0].id));
    assert(requests.every(r=>r.method==="GET"||r.path==="/api/v1/auth/login"||r.path==="/api/v1/webhooks/endpoints"));
    console.log(`PASS ${width}px: endpoint pagination/filters, scoped create drawer and one-time secret, event catalog, safe delivery details`);
    await context.close();
  }
} finally {
  await browser.close();
}
