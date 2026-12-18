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

The production build rejects localhost, the frontend origin, and the existing
tenant/Core origin so a missing config cannot send developer credentials to
the wrong service. Build variables prefixed with `VITE_` are public.

For an isolated browser fixture build only:
`VITE_API_BASE_URL=http://127.0.0.1:4205 npm run build -- --mode fixture`.
Do not deploy a fixture build.
