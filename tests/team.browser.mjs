// Drives only the isolated production bundle. Every API request is mocked.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const origin = process.env.PESAGUARD_DEVELOPER_TEST_ORIGIN || "http://127.0.0.1:4173";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const backend = "https://api.developers.pesaguard.co.ke";
const { chromium } = await import(process.env.PESAGUARD_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PESAGUARD_PLAYWRIGHT_MODULE).href : "playwright");
const browser = await chromium.launch({ executablePath: process.env.PESAGUARD_CHROMIUM || undefined, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const invitationToken = "synthetic-only-invite-fixture";
const future = new Date(Date.now() + 3_600_000).toISOString();
const date = new Date().toISOString();
const user = { id: "owner-user", email: "owner@example.test", displayName: "Sample Owner" };
const organization = { id: "sample-org", name: "Sample Development", slug: "sample" };
const invitedWorkspace = { id: "invite-org", name: "Invited workspace", slug: "invited" };
const invitedMember = { id: "invited-member", userId: "invited-user", email: "colleague@example.test", displayName: "Sample Colleague", role: "DEVELOPER", status: "ACTIVE", createdAt: date, lastActivityAt: date, mfaVerified: false, environmentScope: "SANDBOX" };
const expiredInvitation = { id: "expired-invite", email: "expired@example.test", role: "VIEWER", status: "EXPIRED", expiresAt: date, sentAt: date, deliveryStatus: "SENT", environmentScope: "SANDBOX", requireMfa: true };
const session = (org = organization) => ({ user, organization: org, accessToken: "synthetic-token", tokenType: "Bearer", expiresAt: future, refreshToken: "synthetic-refresh", refreshTokenExpiresAt: future });
const scopes = (...permissions) => ["organization:read", ...permissions];
const org = "/api/v1/organization";
let mode;

try {
  for (const width of [320, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const calls = [];
    let activeOrg = organization;
    let legacyPolicyMode = false;
    let transferBlocked = true;
    let copied = false;
    const virtualTarget = "75fc1b50-00e2-492e-9d65-73fcada0ef66";
    const verifiedMember = { ...invitedMember, id: virtualTarget, userId: "verified-member", email: "verified@example.test", displayName: "Verified Developer", mfaVerified: true };
    let recentMfa = false;
    let accepted = false;
    let inviteFailure = true;
    let authorities = scopes("workspace:invite", "workspace_member:remove", "organization:update", "audit:read");
    let invitations = [{ ...expiredInvitation }];
    let members = [{ ...invitedMember }, verifiedMember, { id: "owner-membership", userId: user.id, email: user.email, displayName: user.displayName, role: "OWNER", status: "ACTIVE", createdAt: date, mfaVerified: true, environmentScope: "SANDBOX_AND_PRODUCTION" }];
    let teams = [];
    mode = "dashboard";
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== backend) return route.abort();
      const path = url.pathname, method = req.method();
      const headers = { "access-control-allow-origin": origin, "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
        "access-control-allow-headers": req.headers()["access-control-request-headers"] || "content-type",
        "access-control-allow-credentials": "true" };
      const success = (data, status = 200) => route.fulfill({ status, headers, json: { data } });
      const error = (code, status, details = {}) => route.fulfill({ status, headers, json: { error: { code, ...details } } });
      if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
      const body = req.postDataJSON();
      calls.push({ path, method, body, headers: req.headers(), auditFilter: path === org + "/team-audit" ? Object.fromEntries(url.searchParams) : undefined });
      if (path === "/api/v1/platform/status") return success({ maintenanceMode: false, features: {} });
      if (path === "/api/v1/auth/session") return success({ user, organizationId: activeOrg.id, sessionId: "synthetic-session", authorities });
      if (path === "/api/v1/auth/register") {
        assert.equal(body.organizationName, "Personal workspace");
        assert.equal(body.email, user.email);
        assert.equal(body.termsAccepted, true);
        return success({ email: user.email, organizationName: "Personal workspace", verificationRequired: true, verificationExpiresAt: future, verificationResendAvailableAt: future, serverNow: new Date().toISOString() });
      }
      if (path === "/api/v1/auth/verify-email/complete-registration") {
        assert.equal(body.email, user.email);
        assert.equal(body.code, "123456");
        assert.equal(recentMfa, false, "Registration mailbox code is not sign-in MFA");
        return success(session());
      }
      if (path === "/api/v1/auth/login") {
        if (mode === "invitation" && !body.organizationId) return error("ORGANIZATION_SELECTION_REQUIRED", 401, { selectableOrganizations: [{ ...organization, role: "OWNER" }] });
        if (mode === "invitation" || mode === "reauthenticate") {
          return error("LOGIN_EMAIL_MFA_REQUIRED", 401, { loginChallengeId: "synthetic-challenge", loginChallengeExpiresAt: future, loginChallengeResendAvailableAt: future, maskedLoginEmail: "o***@example.test" });
        }
        return success(session());
      }
      if (path === "/api/v1/auth/login/email-mfa/verify") {
        assert.deepEqual(body, { challengeId: "synthetic-challenge", code: "987654" });
        recentMfa = true;
        return success(session());
      }
      if (path === "/api/v1/auth/switch-workspace") {
        assert.equal(body.workspaceId, invitedWorkspace.id);
        activeOrg = invitedWorkspace;
        authorities = scopes();
        return success(session(activeOrg));
      }
      if (path === "/api/v1/workspaces") return success([
        { ...organization, role: "OWNER", status: "ACTIVE", current: activeOrg.id === organization.id },
        { ...invitedWorkspace, role: "DEVELOPER", status: "ACTIVE", current: activeOrg.id === invitedWorkspace.id },
        { id: "suspended", name: "Inactive workspace", status: "SUSPENDED", role: "VIEWER", current: false },
      ]);
      if (path === org + "/invitations/policy") return legacyPolicyMode ? error("NOT_FOUND", 404) : success({
        roles: ["DEVELOPER", "FINANCE", "AUDITOR", "READ_ONLY", "VIEWER", "ADMIN"],
        environmentScopes: ["SANDBOX", "SANDBOX_AND_PRODUCTION"],
        minExpiresInHours: 1, maxExpiresInHours: 168, defaultExpiresInHours: 24, requireMfa: true,
      });
      if (path === "/api/v1/rbac/team-matrix") return success({
        roles: ["OWNER", "DEVELOPER", "FINANCE", "AUDITOR", "READ_ONLY"],
        capabilities: [
          { id: "cred", label: "API keys", access: { OWNER: "Manage", DEVELOPER: "Own keys", FINANCE: "No access", AUDITOR: "No access", READ_ONLY: "No access" } },
          { id: "finance", label: "Core Reconciliation CSV exports", access: { OWNER: "Unavailable", DEVELOPER: "Unavailable", FINANCE: "Unavailable", AUDITOR: "Unavailable", READ_ONLY: "Unavailable" } },
        ],
        notes: ["Production credentials remain separately approved."],
      });
      if (path === org + "/team-audit") {
        const query = url.searchParams;
        return success({ page: Number(query.get("page")), size: 25, hasNext: query.get("page") === "0", items: query.get("page") === "1" ? [] : [
          { id: "fixture-audit", actorUserId: user.id, targetId: virtualTarget, action: "team.member.role_updated", ipAddress: "192.0.2.7", metadata: { scope: "SANDBOX" }, createdAt: date },
        ] });
      }
      if (path === org + "/ownership/transfer") {
        assert.deepEqual(body, { membershipId: virtualTarget });
        if (transferBlocked) { transferBlocked = false; return error("OWNERSHIP_MFA_REQUIRED", 403); }
        members = members.map((member) => member.id === virtualTarget ? { ...member, role: "OWNER" } : member.userId === user.id ? { ...member, role: "ADMIN" } : member);
        return success(organization);
      }
      if (path === org + "/members") return success(members);
      if (path === org + "/teams" && method === "GET") return success(teams);
      if (path === org + "/invitations" && method === "GET") return success(invitations);
      if (path === org + "/invitations" && method === "POST") {
        assert.match(req.headers()["idempotency-key"], /^[a-f0-9-]{36}$/);
        assert.deepEqual(body, { email: "new@example.test", role: "VIEWER", environmentScope: "SANDBOX", expiresInHours: 36 });
        if (inviteFailure) { inviteFailure = false; return error("SERVICE_UNAVAILABLE", 503); }
        assert.equal(calls.filter(call => call.path === path && call.method === "POST")[0].headers["idempotency-key"], req.headers()["idempotency-key"]);
        const created = { id: "new-invite", ...body, status: "PENDING", expiresAt: future, deliveryStatus: "QUEUED", requireMfa: true };
        invitations.unshift(created);
        return success(created, 201);
      }
      if (path === org + "/invitations/expired-invite/resend") {
        invitations = invitations.map(item => item.id === "expired-invite" ? { ...item, status: "PENDING", deliveryStatus: "QUEUED", expiresAt: future } : item);
        return success({ deliveryStatus: "QUEUED" });
      }
      if (path === org + "/invitations/new-invite/copy-link") {
        copied = true;
        return success({ url: origin + "/accept-invitation#token=" + invitationToken, expiresAt: future });
      }
      if (path === org + "/invitations/new-invite" && method === "DELETE") {
        invitations = invitations.map(item => item.id === "new-invite" ? { ...item, status: "REVOKED", deliveryStatus: "CANCELLED" } : item);
        return route.fulfill({ status: 204, headers });
      }
      if (path === org + "/teams" && method === "POST") {
        assert.deepEqual(body, { name: "API Integrations", description: "Own the sandbox rollout." });
        const team = { id: "sample-team", ...body, memberIds: [], createdAt: date };
        teams.push(team);
        return success(team, 201);
      }
      if (path === org + "/teams/sample-team" && method === "PATCH") {
        assert.deepEqual(body, { name: "Integrations", description: "Own the sandbox rollout." });
        teams[0] = { ...teams[0], ...body };
        return success(teams[0]);
      }
      if (path === org + "/teams/sample-team/members" && method === "PUT") {
        assert.deepEqual(body, { membershipIds: [invitedMember.id] });
        teams[0] = { ...teams[0], memberIds: body.membershipIds };
        return success(teams[0]);
      }
      if (path === org + "/members/" + invitedMember.id + "/status" && method === "PATCH") {
        assert.equal(body.reason, "Reviewed workspace access");
        members = members.map(m => m.id === invitedMember.id ? { ...m, status: body.status } : m);
        return success(members[0]);
      }
      if (path === org + "/members/" + invitedMember.id + "/role" && method === "PATCH") {
        assert.deepEqual(body, { role: "VIEWER", environmentScope: "SANDBOX_AND_PRODUCTION" });
        members = members.map(m => m.id === invitedMember.id ? { ...m, role: body.role, environmentScope: body.environmentScope } : m);
        return success(members[0]);
      }
      if (path === "/api/v1/invitations/" + invitationToken + "/preview") {
        return success({ status: "PENDING", organizationName: invitedWorkspace.name, invitedEmailHint: "o***@example.test", role: "DEVELOPER", inviterName: "Sample Owner", expiresAt: future });
      }
      if (path === "/api/v1/invitations/" + invitationToken + "/accept") {
        if (!recentMfa) return error("INVITATION_MFA_REQUIRED", 403);
        accepted = true;
        return success({ organizationId: invitedWorkspace.id });
      }
      if (path === "/api/v1/api-keys/issuance") return success({ projectId: null, environmentId: null, environmentType: "SANDBOX", canIssue: true, reason: null, allowedScopes: ["usage:read"], defaultExpiresIn: "PT2160H" });
      return success({ items: [], totalElements: 0, unreadCount: 0 });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7500);
    await page.goto(origin + "/login");
    await page.locator("#public-login-identifier").fill(user.email);
    await page.locator("#public-login-password").fill("SyntheticPassword123!");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.getByRole("heading", { name: organization.name }).waitFor();
    assert.equal(await page.locator(".team-page").count(), 0);
    const workspaceColor = await page.locator(".main-content").evaluate((node) => getComputedStyle(node).backgroundColor);
    if (width < 851) await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Team", exact: true }).click();
    await page.waitForURL(origin + "/team");
    await page.getByRole("heading", { name: "Team & Members", exact: true }).waitFor();
    assert.equal(await page.locator(".team-page").evaluate((node) => getComputedStyle(node).backgroundColor), "rgb(11, 15, 20)");
    assert.equal(await page.locator(".main-content").evaluate((node) => getComputedStyle(node).backgroundColor), workspaceColor);
    await page.getByText(invitedMember.email, { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(await page.getByRole("row").filter({ hasText: user.email }).getByRole("button").count(), 0);
    await page.getByRole("button", { name: "Invite member", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Work email address").fill("new@example.test");
    await dialog.getByLabel("Workspace role").selectOption("VIEWER");
    await dialog.getByLabel("Expires after (hours)").fill("36");
    assert(await dialog.getByRole("checkbox", { name: "Require 2FA on first sign-in" }).isChecked());
    assert(await dialog.getByRole("checkbox", { name: "Require 2FA on first sign-in" }).isDisabled());
    assert.equal(await dialog.locator("option[value=OWNER]").count(), 0);
    await dialog.getByRole("button", { name: "Send invitation" }).click();
    await dialog.getByRole("alert").waitFor();
    await dialog.getByRole("button", { name: "Send invitation" }).click();
    await dialog.waitFor({ state: "detached" });
    const inviteRow = (email) => page.getByRole("row").filter({ hasText: email });
    await inviteRow("new@example.test").getByText("Email queued").waitFor();
    await inviteRow("expired@example.test").getByRole("button", { name: "Resend" }).click();
    await dialog.getByRole("button", { name: "Resend invitation" }).click();
    await inviteRow("expired@example.test").getByText("Pending", { exact: true }).waitFor();
    await inviteRow("new@example.test").getByRole("button", { name: "Copy link" }).click();
    assert(!copied, "Opening the dialog must not rotate the link");
    await dialog.getByRole("button", { name: "Generate and copy link" }).click();
    await dialog.getByLabel("New invitation link").waitFor();
    assert(copied);
    assert.match(await dialog.getByLabel("New invitation link").inputValue(), /accept-invitation#token=/);
    await dialog.getByRole("button", { name: "Done" }).click();
    assert.equal(await page.getByLabel("New invitation link").count(), 0);
    await inviteRow("new@example.test").getByRole("button", { name: "Revoke" }).click();
    await dialog.getByRole("button", { name: "Revoke invitation" }).click();
    await inviteRow("new@example.test").getByText("Revoked", { exact: true }).waitFor();

    await page.getByRole("button", { name: "Create team", exact: true }).click();
    await dialog.getByLabel("Team name").fill("API Integrations");
    await dialog.getByLabel(/Description/).fill("Own the sandbox rollout.");
    await dialog.getByRole("button", { name: "Create a team" }).click();
    const teamRow = page.getByRole("listitem").filter({ hasText: "Own the sandbox rollout." });
    await teamRow.getByRole("button", { name: "Edit team" }).click();
    await dialog.getByLabel("Team name").fill("Integrations");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await teamRow.getByRole("button", { name: "Manage members" }).click();
    await dialog.getByRole("checkbox", { name: /Sample Colleague/ }).check();
    await dialog.getByRole("button", { name: "Save members" }).click();
    await teamRow.getByText("1 member", { exact: true }).waitFor();

    await page.getByRole("navigation", { name: "Team views" }).getByRole("button", { name: "Members" }).click();
    const colleague = inviteRow(invitedMember.email);
    await colleague.getByRole("combobox", { name: "Role for Sample Colleague" }).selectOption("VIEWER");
    await dialog.getByLabel("Environment scope").selectOption("SANDBOX_AND_PRODUCTION");
    await dialog.getByRole("button", { name: "Save access" }).click();
    await colleague.getByText("Sandbox + Prod", { exact: true }).waitFor();
    assert.equal(await colleague.getByRole("combobox", { name: "Role for Sample Colleague" }).inputValue(), "VIEWER");
    for (const [action, status] of [["Suspend", "Suspended"], ["Restore", "Active"], ["Remove", "Removed"]]) {
      await colleague.getByRole("button", { name: action, exact: true }).click();
      await dialog.getByLabel("Reason for this change").fill("Reviewed workspace access");
      await dialog.getByRole("button", { name: action + " member" }).click();
      await colleague.getByText(status, { exact: true }).waitFor();
      if (status === "Suspended") assert.equal(await colleague.getByRole("button", { name: "Remove", exact: true }).count(), 0);
    }
    assert.equal(await colleague.getByRole("button").count(), 0);

    const tabs = page.getByRole("navigation", { name: "Team views" });
    await tabs.getByRole("button", { name: "Permission matrix" }).click();
    const matrix = page.getByRole("table", { name: "Workspace permission matrix" });
    await matrix.waitFor();
    assert.equal(await matrix.getByRole("row").filter({ hasText: "Core Reconciliation CSV exports" }).getByText("Unavailable", { exact: true }).count(), 5);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await tabs.getByRole("button", { name: "Audit trail" }).click();
    await page.getByRole("table", { name: "Workspace audit events" }).waitFor();
    await page.getByText("Event metadata", { exact: true }).click();
    await page.getByText('"scope": "SANDBOX"', { exact: false }).waitFor();
    await page.getByLabel("Action", { exact: true }).selectOption("team.member.role_updated");
    await page.getByLabel("Target ID").fill(virtualTarget);
    await page.getByLabel("IP address", { exact: true }).fill("192.0.2.7");
    await page.getByLabel("From (local time)", { exact: true }).fill("2026-12-18T10:30");
    await page.getByLabel("Before (local time)", { exact: true }).fill("2026-12-18T12:30");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByText("No audit events match these filters.", { exact: true }).waitFor();
    assert(calls.some(({ path, auditFilter }) => path === org + "/team-audit" && auditFilter?.ipAddress === "192.0.2.7"
      && auditFilter.action === "team.member.role_updated" && auditFilter.targetId === virtualTarget
      && auditFilter.from?.endsWith("Z") && auditFilter.to?.endsWith("Z")));
    await tabs.getByRole("button", { name: "Members", exact: true }).click();
    await page.getByRole("button", { name: "Transfer ownership", exact: true }).click();
    assert.equal(await dialog.getByLabel("New owner").locator(`option[value="${virtualTarget}"]`).count(), 1);
    assert.equal(await dialog.getByLabel("New owner").locator("option[value=invited-member]").count(), 0);
    await dialog.getByLabel("New owner").selectOption(virtualTarget);
    await dialog.getByRole("checkbox", { name: "I understand I will lose ownership." }).check();
    await dialog.getByRole("button", { name: "Transfer workspace ownership" }).click();
    await dialog.getByText("A fresh password sign-in and email code are required.", { exact: false }).waitFor();
    assert.equal(await inviteRow("verified@example.test").getByText("Protected").count(), 0);
    await dialog.getByRole("button", { name: "Transfer workspace ownership" }).click();
    await inviteRow("verified@example.test").getByText("Protected").waitFor();
    assert.equal(await page.getByRole("button", { name: "Transfer ownership", exact: true }).count(), 0);
    legacyPolicyMode = true;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByText("Current invitation and access rules could not be verified.", { exact: false }).waitFor();
    assert(await page.getByRole("button", { name: "Invite member", exact: true }).isDisabled());
    legacyPolicyMode = false;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByRole("button", { name: "Switch workspace", exact: true }).click();
    await dialog.getByLabel("Workspace", { exact: true }).waitFor();
    assert.equal(await dialog.locator("option[value=suspended]").count(), 0);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.equal(await page.getByRole("button", { name: "Switch workspace", exact: true }).evaluate(button => button === document.activeElement), true);

    mode = "reauthenticate";
    await page.goto(origin + "/accept-invitation#token=" + invitationToken);
    await page.getByText(invitedWorkspace.name, { exact: true }).waitFor();
    assert.equal(new URL(page.url()).hash, "");
    await page.getByRole("button", { name: "Accept invitation", exact: true }).click();
    assert.equal(accepted, false);
    await page.getByRole("button", { name: "Sign in again to accept" }).click();
    assert.equal(await page.locator("#account-email").inputValue(), user.email);
    await page.locator("#account-password").fill("SyntheticPassword123!");
    await page.locator(".onboarding-form").getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText("Enter the six-digit sign-in code", { exact: false }).waitFor();
    const digits = page.locator(".onboarding-login-mfa-form input");
    for (const [index, value] of [..."987654"].entries()) await digits.nth(index).fill(value);
    const submitCode = page.locator(".onboarding-login-mfa-form button[type=submit]");
    if (await submitCode.isEnabled()) await submitCode.click();
    await page.getByRole("button", { name: "Accept invitation", exact: true }).click();
    await page.waitForURL(origin + "/");
    await page.getByRole("heading", { name: invitedWorkspace.name, exact: true }).waitFor();
    assert(accepted && recentMfa);
    await page.goto(origin + "/team");
    await page.getByRole("heading", { name: "Team & Members", exact: true }).waitFor();
    await page.getByText(invitedMember.email, { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Invite member", exact: true }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Create team", exact: true }).count(), 0);
    assert.equal(await page.getByRole("navigation", { name: "Team views" }).getByRole("button", { name: "Invitations", exact: true }).count(), 0);
    assert.equal(calls.filter((call) => call.path === "/api/v1/auth/switch-workspace").length, 1);
    assert(calls.every((call) => !call.body || !JSON.stringify(call.body).includes(invitationToken)));
    if (width === 320) {
      await page.evaluate(() => localStorage.clear());
      recentMfa = false;
      accepted = false;
      activeOrg = organization;
      {
        await page.goto(origin + "/accept-invitation?token=" + invitationToken);
        await page.getByText(invitedWorkspace.name, { exact: true }).waitFor();
        assert.equal(new URL(page.url()).search, "");
        await page.getByRole("button", { name: "Create account to accept" }).click();
        await page.locator("#account-name").fill("Sample Owner");
        await page.locator("#account-email").fill(user.email);
        await page.locator("#account-password").fill("SyntheticPassword123!");
        await page.locator("#account-password-confirm").fill("SyntheticPassword123!");
        await page.getByRole("checkbox").check();
        await page.locator(".onboarding-form").getByRole("button", { name: "Create account", exact: true }).click();
        await page.getByRole("region", { name: "Verify your email", exact: true }).getByText("You’ll sign in separately before accepting the invitation.", { exact: false }).waitFor();
        const verifyDigits = page.locator(".onboarding-email-form input[inputmode=numeric]");
        await verifyDigits.first().fill("123456");
        await page.getByRole("button", { name: "Sign in again to accept", exact: true }).waitFor();
        assert.equal(await page.locator("#organization-name").count(), 0);
        assert.equal(recentMfa, false);
        assert.equal(accepted, false);
      }
    }
    console.log(`PASS ${width}px: scoped role changes, 2FA and audit, confirmed ownership transfer, invite retry/resend/copy/revoke, teams, membership lifecycle, workspace switch and read-only access`);
    await context.close();
  }
} finally {
  await browser.close();
}
