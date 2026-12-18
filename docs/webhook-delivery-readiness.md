# Webhooks: delivery readiness and verification

The portal consumes the dedicated Developer API, not Core's inbound callbacks or the Operations platform. The Event catalog view reads `GET /api/v1/events/catalog`, groups the categories returned by the registry, and displays exact names, versions, lifecycle and schemas. A registry definition is not evidence of customer-facing delivery.

| Capability | Evidence in Developer API main | Release gate |
| --- | --- | --- |
| Endpoints and secrets | Authorization and environment-scoped list, create, edit, status/delete and rotation handlers in `WebhookEndpointController`; one-time secret response | Verify role matrix and organization/project/environment separation on staging |
| Subscriptions | Version-pinned individual subscriptions and status mutations in `EventPlatformController` and `EventPlatformService` | Verify atomic group selection and edit semantics against a shipped bulk endpoint; a sequence of frontend POSTs is not an atomic edit |
| Delivery | Immutable attempts, retries, signing, outbound target checks and replay exist in Developer API source | Verify staging isolation, replay eligibility and signed deliveries against a controlled receiver; no production sends assumed |
| Event catalog | Registry gives name, description, category, version, schema and lifecycle | Do not interpret lifecycle as per-environment publisher support. Publish a server-owned outbound capability for each verified event/version/environment |
| Core business events | The Core and Developer API repositories contain their own event processing paths | Verify an authorized tenant mapping, sanitized payload, durable event handoff and one staging delivery per advertised event. No finance or fraud events enabled by this patch |
| Tests, settings and metrics | Current portal uses a managed Test context. Delivery filters on the existing screen are page-local. | No test-send controls, Production switch, retries settings or success-rate totals until the corresponding scoped server contracts and staging evidence exist |

**Release order:** Developer API and schema changes, scoped staging verification, then portal rollout. Keep candidate event names out of production catalog claims until publisher, schema, authorization, and delivery are verified. For delivery evidence, use IDs, status, timing and safe error codes only. Never surface signing secrets, customer payloads or unsanitized responses in history. Do not reuse a Test subscription for Production.

Source baselines: Developer API `faa7647d5cdad50f3c530b7fcd7fade23e3db5e0`, Core `5dbcb434b3a47dd70e4804970f1e7177b58c8281`, and Developer Portal `51eb9830a0f0b0b701439a3df210ec943b2b47d5`. This is a source audit, not a claim about deployed versions.
