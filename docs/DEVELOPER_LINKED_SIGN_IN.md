# Developer Portal linked sign-in rollout

This change is for the Developer Portal and its dedicated Spring API. It does not enable GitHub or Google on the tenant App, Core API or Admin portal. It does not enable new account registration through providers.

## What the flow does

1. An existing verified user with an enrolled authenticator signs in normally, opens Account settings → Connected sign-in and confirms their current password and a fresh PesaGuard authenticator code.
2. The same browser tab starts a short-lived, single-use authorization-code flow with S256 PKCE. The link callback must return to the same PesaGuard account, workspace and session. Duplicate provider identities are rejected by the database. The provider's email address is never used to find, verify or create a PesaGuard account.
3. Subsequent provider sign-in resolves only that previously linked provider subject and workspace. A new authenticator code is required before the normal PesaGuard session is issued. The API rechecks active membership, account state, workspace policy and IP restrictions. This path does not issue password/email MFA proof used for restricted actions.
4. Disconnect requires the same password and authenticator step-up. It prevents new sign-ins using the provider but does not revoke already-issued sessions; use Security Center → Sessions for that.

Google ID tokens require an RS256 signature against Google's keys and validated issuer, audience, time and nonce. GitHub subject comes from `GET /user` using the access token obtained directly from GitHub. No repo permissions or additional email scopes are requested. Use a dedicated GitHub OAuth App that has never requested broader scopes. The provider token is not returned to the browser or stored.

## Staging before production

- Deploy the matching API and Portal branches to isolated staging before configuring providers. Align migration V100 with any earlier migrations already on the target release. Apply the earlier migrations before V100; do not cherry-pick V100 into an older production deployment.
- Register a **GitHub OAuth App** and a **Google OAuth web client**, separately per environment. Use the exact HTTPS Portal callback `/auth/provider` for both. Production callback, only if separately approved: `https://developers.pesaguard.co.ke/auth/provider`.
- Set these runtime variables on the dedicated Developer **API**, not in Vite, GitHub commits, chat, or client-side configuration:

  - `PESAGUARD_SOCIAL_CALLBACK_URI`
  - `PESAGUARD_SOCIAL_GITHUB_CLIENT_ID`
  - `PESAGUARD_SOCIAL_GITHUB_CLIENT_SECRET`
  - `PESAGUARD_SOCIAL_GOOGLE_CLIENT_ID`
  - `PESAGUARD_SOCIAL_GOOGLE_CLIENT_SECRET`

- Keep normal Redis, PostgreSQL and the existing authentication service available. Allow outbound HTTPS only to the official endpoints used by the chosen provider. Require exact staging Portal CORS; do not add a localhost production CORS exception.
- Configure the Portal host to serve the SPA at `/auth/provider`, disable caching there, and redact its OAuth query string in edge/access logs and telemetry. The app clears the callback query from browser history and does not include it in referrers. Ensure request/response logging never captures code, verifier, password, OTP, provider tokens or PesaGuard tokens.
- Test account linking, consent denial, repeat/replayed callback, wrong browser/session, already-linked identity, expired state, unlink, wrong/replayed authenticator code and workspace suspension with authorized staging accounts. Verify the existing password login, email checks, passkey recovery and session refresh are unchanged. Keep production credentials unset until that verification succeeds.
- To turn a provider off without altering stored connections, remove one of its server-side credentials and restart/redeploy the API. Previously issued PesaGuard sessions are managed by the existing session policy. Do not copy provider secrets between staging and production.

Provider sources: [GitHub OAuth App authorization](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) and [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).
