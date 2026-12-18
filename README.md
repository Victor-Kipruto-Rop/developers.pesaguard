# PesaGuard Developer Frontend

Standalone React/TypeScript frontend for **https://developers.pesaguard.co.ke**.
Imported from the frontend at developer platform revision
`0d5fd3859762d81d52beb4448da3086803142846`, including the glass redesign.
The Java backend, data stores, secrets, and backend deployment workflows remain
in the original project. This repository does not provision or deploy them.

## Local development

Use the version of Node supported by the locked package versions (Node 24
recommended).

```sh
npm ci
npm test
npm run dev
```

Use the dedicated local developer backend, or mock it when testing the UI.
No live credentials are needed for local UI checks.

## Stage before production

Deploy the Java API using the [staging VPS runbook](https://github.com/Victor-Kipruto-Rop/developer.plartform/blob/main/docs/developer-vps-staging.md). Verify TLS and the staging frontend's exact CORS origin before deploying the frontend. Use a separate Cloudflare Worker for staging:

- Build variable: `VITE_API_BASE_URL=https://api.developers.staging.pesaguard.co.ke`
- Build: `npm run build -- --mode staging`
- Deploy: `npx wrangler deploy --config wrangler.staging.jsonc`
- Frontend: `https://developers.staging.pesaguard.co.ke`

Staging builds emit `dist-staging`. The production Worker uses `dist`, never
the staging bundle. Local fixture builds emit `dist-fixture`; do not deploy it.

## Publish on the custom domain

This repository includes a static Cloudflare Workers configuration. It binds
only `developers.pesaguard.co.ke` and serves the React entry point on direct
links such as `/login` and `/forgot-password`. It does not create an API proxy.

1. Find the dedicated **developer platform backend** origin. Verify that
   `GET /api/v1/platform/status` returns the developer-platform JSON envelope
   and that its auth endpoints are registered. Do not substitute the tenant
   Core API or the frontend hostname.
2. On that backend, allow the exact origin
   `https://developers.pesaguard.co.ke` for CORS. Verify preflight for the real
   client headers and make the backend’s invite, verification and password
   reset links point to the new frontend before real sign-in is tested.
3. Configure the Cloudflare build command as `npm run build` and set
   `VITE_API_BASE_URL` to the verified HTTPS origin, with **no** `/api` suffix.
   Set the deploy command to `npx wrangler deploy`. Use the existing
   `pesaguard.co.ke` Cloudflare zone, not a new zone. The custom-domain binding
   in `wrangler.jsonc` handles DNS and TLS when the Worker is deployed.
4. Verify HTTPS, direct page navigation and a read-only frontend-to-backend
   request before sharing the site or exercising real account flows.

The production build accepts only `https://api.developers.pesaguard.co.ke`,
the standalone developer backend. A missing or wrong API origin stops the
build before a bundle can route credentials to the wrong service. Build variables prefixed with `VITE_` are public.

For an isolated browser fixture build only:
`VITE_API_BASE_URL=http://127.0.0.1:4205 npm run build -- --mode fixture`.
Do not deploy a fixture build.

### Production API key workflow

In the signed-in portal, choose a project, then **API Keys → Production**.
The access card is scoped to that exact project and environment. First-time
requesters confirm the prefilled workspace and application details, select real
API scopes, and add their expected usage and security details. Review and
activation remain backend decisions; approval alone does not unlock issuance.
An active, unexpired grant allows authorized teammates to create additional keys
with scopes listed on that grant without another application. The existing
credential API still checks role and environment policy, and the secret is shown
once. Verify and launch live traffic separately in **Go Live**.

On backends with the scoped issuance policy, the **Add API key** dialog asks
only for a name, an optional description and permissions. A backend-allowed
read-only preset is shown when available. The current project and Test or Live
environment are shown outside the editable fields; expiration is determined by
backend policy. The server must approve the precise environment and permissions
on creation. An older API that lacks the policy endpoint keeps the earlier
expiration and rename controls. An authorization or service error is not
treated as an invitation to fall back.

To run the browser fixture, build and preview in fixture mode with
`VITE_API_BASE_URL=http://127.0.0.1:4397`, then run
`node tests/developer-production.browser.mjs` with Playwright and Chromium
available. The fixture intercepts all API calls; it does not request access or
create credentials on a real server.
