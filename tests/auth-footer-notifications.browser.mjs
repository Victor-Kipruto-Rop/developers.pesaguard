import assert from "node:assert/strict";
const origin = process.env.DEVELOPER_TEST_ORIGIN || "http://127.0.0.1:4268";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  for (const width of [320, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const api = "https://api.developers.pesaguard.co.ke";
    let mode = "error";
    const future = new Date(Date.now() + 3600000).toISOString();
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== api) return route.abort();
      const headers = { "access-control-allow-origin": origin, "access-control-allow-methods": "GET,POST,OPTIONS",
        "access-control-allow-headers": req.headers()["access-control-request-headers"] || "content-type",
        "access-control-allow-credentials": "true" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith("/auth/session")) return route.fulfill({ status: 401, headers, json: { error: { code:"UNAUTHORIZED" } } });
      if (url.pathname.endsWith("/auth/login")) {
        const error = mode === "otp"
          ? { code:"LOGIN_EMAIL_MFA_REQUIRED", loginChallengeId:"fixture", loginChallengeExpiresAt:future, loginChallengeResendAvailableAt:future, maskedLoginEmail:"d***@example.test" }
          : mode === "enrollment" ? { code:"MFA_ENROLLMENT_REQUIRED", mfaEnrollmentToken:"fixture", mfaEnrollmentExpiresAt:future }
          : { code:"INVALID_CREDENTIALS" };
        return route.fulfill({ status: 401, headers, json: { error } });
      }
      if (url.pathname.endsWith("/mfa/enroll")) return route.fulfill({ headers, json: { data: { secret:"FIXTURE_ONLY", provisioningUri:"otpauth://totp/Fixture?secret=FIXTURE_ONLY" } } });
      if (url.pathname.endsWith("/mfa/confirm")) return route.fulfill({ headers, json: { data: { backupCodes:["fixture-recovery"] } } });
      if (url.pathname.endsWith("/auth/reset-password") || url.pathname.endsWith("/auth/forgot-password")) return route.fulfill({ headers, json: { data:null } });
      if (url.pathname.endsWith("/invitations/fixture/preview")) return route.fulfill({ headers, json: { data: { status:"PENDING", organizationName:"Fixture", invitedEmailHint:"f***@example.test", role:"Developer", inviterName:"Fixture admin", expiresAt:future } } });
      return route.fulfill({ headers, json: { data: { maintenanceMode:false, features:{} } } });
    });
    const page = await context.newPage();
    async function footer() {
      const nav = page.locator(".developer-auth-footer > nav");
      await nav.waitFor();
      assert.equal(await nav.count(), 1);
      assert.deepEqual(await nav.locator("a").evaluateAll(els => els.map(el => [el.textContent, el.getAttribute("href")])),
        [["FAQs", "/faqs"], ["Policy", "/privacy"], ["Terms", "/terms"]]);
      assert(await nav.evaluate(el => {
        const footerRect = el.parentElement.getBoundingClientRect();
        const panelRect = document.querySelector(".public-auth-panel,.onboarding-card--account").getBoundingClientRect();
        return footerRect.top >= panelRect.bottom - 1 && footerRect.width <= innerWidth + 1;
      }));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    const appearance = (locator) => locator.evaluate(el => {
      const css = getComputedStyle(el);
      return [css.color, css.backgroundColor, css.backgroundImage, css.borderRadius,
        css.borderTopColor, css.minHeight, css.fontWeight, css.textDecorationLine];
    });
    await page.goto(origin);
    const primary = await appearance(page.locator(".hero-copy .public-home-button.button-primary"));
    const secondary = await appearance(page.locator("#apis .public-home-button.button-outline"));
    const notification = page.locator(".global-toast");
    async function toast(content, kind) {
      await notification.getByText(content, { exact:false }).waitFor();
      assert.equal(await notification.count(), 1);
      assert(await notification.evaluate((el, name) => el.classList.contains("global-toast--" + name), kind));
      const b = await notification.boundingBox();
      assert(b.y >= 0 && b.y < 40 && width - b.x - b.width < 26);
      return b;
    }
    for (const path of ["/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/locked", "/accept-invitation#invitation=fixture"]) {
      await page.goto(origin + path);
      await footer();
      if (path === "/register") {
        assert.deepEqual(await appearance(page.getByRole("button", { name:"Sign up", exact:true })), primary);
        const fieldOrder = await page.locator(".public-auth-register-grid input").evaluateAll(nodes => nodes.map(el => el.id));
        assert.deepEqual(fieldOrder, ["register-full-name", "register-email", "register-phone", "register-password", "register-confirm-password"]);
        await page.getByRole("button", { name:"Sign up", exact:true }).click();
        await toast("Correct the highlighted issues", "warning");
        assert((await page.locator(".public-auth-field-error").count()) > 1);
      }
      if (path.startsWith("/accept-invitation")) {

        assert.deepEqual(await appearance(page.getByRole("button", { name:"Sign in to accept" })), secondary);
        await page.getByRole("button", { name:"Sign in to accept" }).click();
        await footer();
      }
    }
    async function login() {
      await page.goto(origin + "/login");
      await page.locator("#public-login-identifier").fill("dev@example.test");
      await page.locator("#public-login-password").fill("DevFixture!123");
      const loginButton = page.getByRole("button", { name:"Login", exact:true });
      if (mode === "error") {
        await page.mouse.move(4, 4);
        await page.waitForFunction(expected => {
          const button = document.querySelector("button.public-auth-submit:enabled:not(:hover)");
          if (!button) return false;
          const css = getComputedStyle(button);
          return [css.color, css.backgroundColor, css.backgroundImage, css.borderRadius,
            css.borderTopColor, css.minHeight, css.fontWeight, css.textDecorationLine]
            .every((value, index) => value === expected[index]);
        }, primary);
      }
      await loginButton.click();
    }
    await login();
    const before = await toast("Invalid email or password", "error");
    const move = page.getByRole("button", { name:/Move notification/ });
    await move.focus();
    await move.press("ArrowDown");
    await page.waitForFunction(y => document.querySelector(".global-toast")?.getBoundingClientRect().y > y, before.y);
    await move.press("Home");
    await page.waitForFunction(y => Math.abs((document.querySelector(".global-toast")?.getBoundingClientRect().y ?? -100) - y) < 2, before.y);
    const handle = await move.boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 90, { steps:5 });
    await page.mouse.up();
    await page.waitForFunction(y => document.querySelector(".global-toast")?.getBoundingClientRect().y > y + 50, before.y);
    await page.getByRole("button", { name:"Dismiss notification" }).click();
    await notification.waitFor({ state:"detached" });
    await page.goto(origin + "/forgot-password");
    await page.locator("#forgot-email").fill("dev@example.test");
    await page.locator(".public-auth-form button[type=submit]").click();
    await toast("If an account matches this email", "info");
    mode = "otp";
    await login();
    await page.locator(".public-auth--email-mfa").waitFor();
    assert.deepEqual(await appearance(page.getByRole("button", { name:"Use another account" })), secondary);
    await footer();
    mode = "enrollment";
    await login();
    await page.locator("#authenticator-setup-uri").waitFor();
    await footer();
    await page.locator("#authenticator-code").fill("123456");
    await page.getByRole("button", { name:"Confirm authenticator" }).click();
    await toast("Authenticator verified", "success");
    await footer();
    await page.goto(origin + "/reset-password#reset-password=fixture");
    await page.locator("#reset-password").fill("FixturePass@89123");
    await page.locator("#reset-password-confirm").fill("FixturePass@89123");
    await page.getByRole("button", { name:"Reset Password", exact:true }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.waitFor();
    assert.deepEqual(await appearance(dialog.getByRole("link", { name:"Proceed" })), primary);
    await notification.waitFor({ state:"detached" });
    await page.keyboard.press("Escape");
    await page.waitForURL(origin + "/login");
    console.log("Auth footer, single toast behavior and reset confirmation:", width, "px");
    await context.close();
  }
} finally {
  await browser.close();
}
