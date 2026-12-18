import assert from "node:assert/strict";

const origin = process.env.DEVELOPER_TEST_ORIGIN || "http://127.0.0.1:4267";
assert.equal(new URL(origin).hostname, "127.0.0.1", "Use a local preview, never a deployed portal.");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  for (const width of [320, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 920 }, reducedMotion: "reduce" });
    const api = "https://api.developers.pesaguard.co.ke";
    let reply = 429;
    let supportEnabled = true;
    const sent = [];
    const registrations = [];
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== api) return route.abort();
      const headers = {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": request.headers()["access-control-request-headers"] || "content-type",
        "access-control-allow-credentials": "true",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname === "/api/v1/support/contact" && request.method() === "POST") {
        assert.equal(request.headers().authorization, undefined);
        assert.equal((await request.allHeaders()).cookie, undefined);
        sent.push(request.postDataJSON());
        return route.fulfill({ status: reply, headers, json: reply === 202
          ? { reference: "PGC-TEST123" } : { error: { code: "RATE_LIMITED" } } });
      }
      if (url.pathname.endsWith("/auth/register") && request.method() === "POST") {
        registrations.push(request.postDataJSON());
        return route.fulfill({ status: 201, headers,
          json: { data: { email: "amina@example.test", verificationRequired: true } } });
      }
      if (url.pathname.includes("/auth/")) return route.fulfill({ status: 401, headers, json: { error: { code: "UNAUTHORIZED" } } });
      return route.fulfill({ headers, json: { data: { maintenanceMode: false, features: { support: supportEnabled } } } });
    });
    const page = await context.newPage();
    const assertNoOverflow = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    await page.goto(origin);
    assert.equal(await page.getByText("WHY BUILD WITH PESAGUARD", { exact: true }).count(), 0);
    assert.equal(await page.getByText("DISCOVER PESAGUARD APIS", { exact: true }).count(), 0);
    assert.equal(await page.locator("#benefits .benefit-card").count(), 3);
    assert.equal(await page.locator("#apis .api-area-card").count(), 4);
    const hero = page.getByRole("region", { name: "Developer API request examples" });
    await hero.getByRole("button", { name: "Play rotation" }).waitFor();
    for (const language of ["Java", "Python", "TypeScript", "Go", "PHP", "C#"]) {
      await hero.getByRole("button", { name: language, exact: true }).click();
      assert.match(await hero.getByRole("region", { name: language + " request code" }).innerText(), /\/api\/v1\/status/);
      await assertNoOverflow();
    }

    await page.goto(origin + "/register");
    const visibleInputs = await page.locator(".public-auth-register-grid input").evaluateAll(nodes => nodes.map(node => node.id));
    assert.deepEqual(visibleInputs, ["register-full-name", "register-email", "register-phone", "register-password", "register-confirm-password"]);
    const rows = await page.locator(".public-auth-register-grid > div").evaluateAll(nodes => nodes.map(node => {
      const b = node.getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width };
    }));
    assert.equal(rows.length, 5);
    for (let i = 1; i < rows.length; i += 1) {
      assert(rows[i].y > rows[i - 1].y, "Registration fields must remain vertically ordered");
      assert.equal(rows[i].x, rows[0].x);
      assert.equal(rows[i].width, rows[0].width);
    }
    const country = await page.locator("#register-phone-country").boundingBox();
    const phone = await page.locator("#register-phone").boundingBox();
    assert(Math.abs(country.y - phone.y) <= 1 && country.x < phone.x);
    assert.equal(await page.locator("#register-email").getAttribute("required"), "");
    assert.equal(await page.getByRole("meter").count(), 0);
    assert.equal(await page.getByText("Estimate only.", { exact: false }).count(), 0);
    await assertNoOverflow();
    await page.locator("#register-full-name").fill("Amina W. Otieno");
    await page.locator("#register-email").fill("amina@example.test");
    await page.locator("#register-phone").fill("712345678");
    await page.locator("#register-password").fill("short");
    await page.locator("#register-confirm-password").fill("short");
    await page.locator(".public-auth-register-form input[type=checkbox]").check();
    await page.getByRole("button", { name: "Sign up", exact: true }).click();
    await page.getByText("Use at least 12 characters.").waitFor();
    assert.equal(registrations.length, 0);
    await page.locator("#register-password").fill("FixturePass212#!");
    await page.locator("#register-confirm-password").fill("FixturePass212#!");
    await page.getByRole("button", { name: "Sign up", exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes("Enter the verification code"));
    assert.equal(registrations[0].displayName, "Amina W. Otieno");
    assert.equal(registrations[0].phoneNumber, "+254712345678");

    for (const path of ["/terms", "/privacy"]) {
      await page.goto(origin + path);
      assert(await page.locator('a[href="mailto:support@pesaguard.co.ke"]').count() > 0);
      assert.doesNotMatch(await page.locator("body").innerText(), /(?:legal|privacy)@pesaguard\.co\.ke/);
    }

    await context.addCookies([{ name: "fixture-session", value: "not-a-real-session", domain: "api.developers.pesaguard.co.ke", path: "/", secure: true, sameSite: "None" }]);
    await page.goto(origin + "/contact");
    const submit = page.getByRole("button", { name: "Send support request" });
    await submit.click();
    assert.equal(await page.locator(".public-auth-field-error").count(), 5);
    assert.equal(sent.length, 0);
    await page.locator("#developer-contact-name").fill(" Amina Otieno ");
    await page.locator("#developer-contact-email").fill("amina@example.test");
    await page.locator("#developer-contact-topic").selectOption("WEBHOOKS");
    await page.locator("#developer-contact-subject").fill(" Test subject ");
    await page.locator("#developer-contact-message").fill(" Test message ");
    await submit.click();
    await page.getByText("Too many requests", { exact: true }).waitFor();
    assert.equal(await page.locator("#developer-contact-message").inputValue(), " Test message ");
    reply = 202;
    await submit.click();
    await page.getByText("PGC-TEST123", { exact: true }).waitFor();
    assert.equal(await page.getByRole("link", { name: "View your support ticket" }).count(), 0);
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[1], { name: "Amina Otieno", email: "amina@example.test", topic: "WEBHOOKS", subject: "Test subject", message: "Test message" });
    await assertNoOverflow();
    supportEnabled = false;
    await page.reload();
    await page.getByText("The developer support form is temporarily unavailable.").waitFor();
    assert.equal(await submit.count(), 0);
    await context.close();
    console.log("Verified examples, registration and anonymous contact:", width, "px");
  }
  const context = await browser.newContext({ reducedMotion: "no-preference" });
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(origin);
  const hero = page.getByRole("region", { name: "Developer API request examples" });
  await hero.getByRole("button", { name: "Pause rotation" }).waitFor();
  await page.clock.fastForward(6600);
  await hero.getByRole("region", { name: "Python request code" }).waitFor();
  await hero.getByRole("button", { name: "Pause rotation" }).click();
  await page.mouse.move(0, 0);
  await page.locator("body").click({ position: { x: 2, y: 2 } });
  await page.clock.fastForward(13200);
  assert.equal(await hero.getByRole("region", { name: "Python request code" }).count(), 1);
  console.log("Verified automatic rotation and pause");
  await context.close();
} finally {
  await browser.close();
}
