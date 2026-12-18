# PesaGuard developer dashboard reference

An isolated frontend implementation of the indigo reference design. It uses Next.js App Router, TypeScript, Tailwind tokens, Radix Dialog/Dropdown Menu/Tabs/Tooltip, Lucide, Recharts, and TanStack Query. The existing Vite portal and deployment configuration are intentionally untouched.

## Run
From this folder, with Node 22 or newer:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. `npm run build` emits a static site in `out/`. Serve the directory with any static HTTP server that serves directory indexes. The routes are pre-rendered; app data is loaded in the browser.

## Troubleshoot local storage errors

On Linux, error -122 during a file write means EDQUOT (a storage quota was exceeded). Tailwind loads the CommonJS config without a TypeScript transform cache, but Next.js still needs writable space for its build output. If the error persists, check free space, inodes, and user or filesystem quotas:

~~~sh
df -h . "${TMPDIR:-/tmp}"
df -i . "${TMPDIR:-/tmp}"
quota -s  # if installed
~~~

Free space within the affected quota or move the checkout to a filesystem with enough room. Then restart the dev server.

## Prototype behavior

- The home reproduces the sidebar, Test/Live switch, search bar, setup and quickstart cards, KPIs, chart, status, requests, and changelog. Build and monitor pages share the same shell. The sidebar is a drawer below 1024 px.
- Press **Ctrl/Cmd+K** to open search. **/** focuses desktop search or opens mobile search. Locked links state why they are unavailable. Direct navigation goes through the same frontend access check.
- The typed mock contract in `lib/mock-api.ts` stands in for `/me/context`, metrics, logs, events, keys, webhooks, and workspace data. **All** statuses, times, endpoints, keys, webhook retries, and notifications are samples. Mutations are in-memory only (a reload resets them); the environment selection persists in this browser. No API calls, webhooks, emails or payments leave the prototype. Live mode is read-only.
- Action feedback appears in one top-right notification. Green means success, red means error, amber means warning, and indigo means information. Use the grip to drag it, or focus the grip and use the arrow keys (Home resets it). Use the close button to dismiss it. The top-bar bell keeps up to 20 notices during this preview session and clears its unread indicator when opened.
- Request logs and events have filtering and details drawers. API keys expose new sample key values once. Webhooks has Endpoints, Event catalog, Delivery logs and Settings, with a Create drawer, grouped simulation subscriptions, edit, rotation, and test/replay simulation. Candidate event names are labeled unverified and cannot be subscribed to. No requests leave the preview. The API Playground uses a separate, network-free request simulator in Sandbox and Production demo modes. The builder, code examples, response inspection, history and collections work locally. History and collections persist in the browser; raw bodies and recognized credential fields are not retained. Billing has no payment provider.

## Overview fixtures

Overview reads the typed adapter in `lib/overview.ts`. The date controls use the fixed sample snapshot ending December 18, 2026. Test and Live have separate fixtures, not production measurements. Usage limits are examples, and service health remains Unknown because the preview does not poll live monitoring.

## SDK catalog

The SDKs & libraries route uses illustrative packages and release records. Only the logos use genuine brand assets, stored in `public/sdk-logos` with pinned sources and attribution. There are no claimed or fabricated published SDK repositories.

## Extend the navigation or connect data

1. Add an entry to `lib/navigation.ts` with its icon, section, permission, environments, activation requirement and optional badge. The dynamic route generates its static path from the manifest.
2. Add the corresponding view in `app/dashboard.tsx`. Preserve access checks on navigation and direct URLs. The manifest is presentation only: a real API must authorize tenant, role, environment and resource access on every request.
3. Replace the mock adapter with typed backend calls using the existing contract, including a verified API origin and authenticated context. Keep Query keys scoped by workspace and environment where resources are real; invalidate affected data after writes. Never expose secret keys, credentials or service tokens in sample code, logs or client bundles. This branch does not define or deploy a backend.
4. Update `tailwind.config.cjs` and the CSS custom properties in `app/styles.css` together when changing design tokens.

Browser smoke checks use a local static server and Playwright installed in the test environment. Set `TEST_ORIGIN`, `PLAYWRIGHT_MODULE` (optional absolute module path), and `CHROMIUM_PATH` (optional executable), then run `npm run test:browser`.

### Request logs

Open `/logs/` in the preview. The dated snapshot contains independent sample records for Test and Live. Filters, metrics, chart, and exports use the same scoped log source. Live tail simulates a new record every six seconds, stops when you leave the page or change scope, and never contacts an API. The Playground handoff copies only the sample method, route and allowed query parameters; it never executes a request automatically.

This static preview does not implement production tracing, RBAC, retention, or export authorization. Any live adapter must enforce these server-side, including workspace/project/environment isolation and redaction before returning data. Exports in the preview allowlist metadata and omit headers, cookies, and bodies.

Browser check: `TEST_ORIGIN=http://127.0.0.1:3001 node tests/request-logs.browser.mjs` (use the same Playwright/Chromium overrides as the dashboard tests if needed).

### Events

Open `/events/` to inspect independent Test and Live event fixtures. The seven-day Test snapshot contains 12,846 events: 12,653 delivered, 148 pending or retrying, 44 failed or partially delivered, and one unsubscribed event included only in the total. The event catalog is illustrative and does not advertise production subscriptions. Security and webhook operations are inspection-only and cannot produce recursive deliveries.

Use the Events drawer to inspect sanitized payloads, deliveries, correlated events, and sample lifecycle timing. Replay and retry require confirmation and create only a local queued attempt and audit record. They never contact a webhook, execute a payment, or rerun reconciliation. Replay keeps the original event ID and payload. Retry stays attached to the original failed delivery. These sample changes survive in-app navigation and reset on reload. A production adapter still needs verified event contracts, server-side scope and access enforcement, redaction, retention, durable audit, signing, and delivery scheduling.

Browser check: `TEST_ORIGIN=http://127.0.0.1:3001 node tests/events.browser.mjs` (same Playwright/Chromium overrides as the dashboard tests).

### Usage

Open `/usage/` to explore independent Test and Live analytics. The sample adapter has 119 days of hourly rollups. The seven-day Test view shows 24,856 API requests, 12,846 webhook attempts, 486.2 MB of request/response payload data, and 128 HTTP 429 responses. Request, endpoint, key, rate-limit and webhook breakdowns derive from the same rollups within the page. Current quotas and the forecast use a separate UTC monthly boundary; resource inventories do not reset monthly. Metrics and policies are illustrative, not production measurements. Request Logs and Events links open the related preview fixtures; their independent sample datasets are not the source of Usage totals.

Alert rules are scoped in memory and reset on reload. Evaluate sample alerts to exercise threshold crossing and deduplication. No notifications are sent. CSV and JSON exports contain filtered aggregate metadata only. A production adapter must perform server-side authorization, aggregation, quota and rate policy lookup, export filtering, retention, and durable alert evaluation/audit; the browser does not access Redis, PostgreSQL, Prometheus, or production APIs.

Run `node tests/usage-model.mjs` for model verification and `TEST_ORIGIN=http://127.0.0.1:3001 node tests/usage.browser.mjs` for the browser checks (use the same Playwright/Chromium overrides as the other dashboard tests).

### Errors

Open `/errors/` to inspect grouped failures. Errors and Request Logs share the same scoped sample occurrence records and request denominator; the historical extension is available through a custom date range. Issue fingerprints are based on normalized route, method, code, category and scope. Request IDs, timestamps and customer values are not part of a fingerprint. Initial severity/history and alert policies are illustrative and do not establish production error contracts.

Lifecycle changes and notes are local to the preview and do not modify retained request records. Use Restore/Ignore only to change investigation tracking, not to imply the integration is fixed. Simulated recurrence records a new sample occurrence without sending an API request or repeating financial work. Error alert checks record sample threshold crossings and recoveries without sending notices. Reports contain scoped metadata and optional sanitized error messages; they never include credentials, request payloads or private notes.

A production adapter needs server-authorized retention, redaction, grouping, durable audit, exports, alerts and correlation. The browser does not talk to Prometheus, Redis, Jaeger, or any production endpoint. Run `node tests/error-model.mjs` and `TEST_ORIGIN=http://127.0.0.1:3001 node tests/errors.browser.mjs` (same Playwright/Chromium overrides as other preview suites).

### Documentation and Status links

The Resources sidebar links to the existing public Documentation, OpenAPI reference, Changelog and Status websites. The preview does not generate local copies of these pages. Sandbox and Live intentionally use the same official destinations; no workspace data or credentials travel with the links. Contextual documentation links use the same allowlisted configuration in `lib/resources.ts`. Sample playground, webhook tooling, and downloadable example files remain local to the preview.

Run `TEST_ORIGIN=http://127.0.0.1:3001 node tests/resources.browser.mjs` to check desktop and mobile links, keyboard activation, and new-tab behavior. The browser test intercepts the public destination request locally; verify external availability separately with an ordinary HTTP GET.

### Team

Open `/team/` for the workspace members, invitations, access comparison, and audit views. The same workspace state is shown in Test and Live; environment grants are per member. Inviting, resending, revoking, accepting/declining, and changing membership all run against in-memory fixtures. Reloading resets the preview. The acceptance drawer uses an explicit simulated identity and email verification, not a real login or a shareable invitation link. No emails, invitation tokens, production role changes, or credential revocations are generated. Owner removal is blocked; production ownership transfer is intentionally unavailable in the preview.

The existing Developer API has organization invitation routes, token preview/accept/decline routes, and built-in organization roles. The preview uses the corresponding role identifiers where available; its matrix is illustrative, not a replacement for server-side RBAC. A live adapter must reuse the existing identity, token delivery, email proof, MFA, permission, session revocation and audit contracts. No such backend is connected to this static preview.

Run `node tests/team-model.mjs` and `TEST_ORIGIN=http://127.0.0.1:3001 node tests/team.browser.mjs` to verify the preview.
