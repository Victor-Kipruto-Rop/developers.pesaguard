# Integrations preview

Open `/integrations/` from Build. Discover includes 33 catalog entries. M-Pesa Daraja is the only configurable sample integration. All other entries are proposals; the Slack and PostgreSQL demo rows are read-only examples, not available integrations. Paystack, QuickBooks and Azure Blob Storage are listed by name only due to brand usage restrictions. Provider marks do not imply partnerships or endorsement.

The six-step M-Pesa wizard uses fixture credentials and supports success, invalid credentials, and provider unavailable scenarios. The callback examples use the reserved `.invalid` domain. C2B confirmation is the core ingestion workflow; validation applies only where Safaricom enables it. The preview does not implement STK Push, B2C, B2B, reversals, transaction-status queries or independent settlement verification.

The sample adapter is in `lib/integration-preview.ts`. Its catalog is separate from view and operation code. Connections, tests, history and feedback exist only in the current app session. Switching projects or environments selects different data. Live mode and proposed-provider sample records are read-only. Tests, updates, credential replacement, pause, resume and disconnect do not contact any provider. Disconnect retains redacted sample history.

## Production handoff

Implement the existing authenticated Core M-Pesa setup through a server-authorized adapter. Keep separate operations for catalog, scoped connections, configuration and verification, credential replacement, pause/resume/disconnect, health, and activity. Use existing support infrastructure for actual integration feedback. Do not run a parallel payment pipeline from the developer portal.

- Re-authorize every server operation against the authenticated user, actual workspace, organization, project and environment. Scope all reads and writes in storage; do not trust client-provided tenant identifiers.
- Use the existing encrypted C2B credential store and derive callback URLs on the server. The list/detail API must never return secrets. Keep authenticating callback registration, verifying delivery and verifying ingestion as separate states.
- Only enable real provider operations after implementation and verification. Before adding outbound tests to any provider adapter, require approved HTTPS destinations, controlled network egress, no unsafe redirects, timeouts, rate limits and redacted audit evidence. For applicable OAuth, bind state and use PKCE; keep token refresh and rotation server-side.
- Build health from verified evidence, not preview counts. Redact secrets, callback tokens and financial records from logs and activity.
- Do not transmit financial records without explicit configuration and narrowly scoped authorization.

Product reference: https://github.com/Victor-Kipruto-Rop/api.pesaguard/blob/main/docs/integrations/mpesa/IMPLEMENTATION_STATUS.md

Local checks: `node tests/integration-model.mjs`, `npm run build`, and `node tests/integrations.browser.mjs` against a loopback-served static export with Playwright.
