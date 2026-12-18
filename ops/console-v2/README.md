# Console V2 Phase 0: staging isolation

This directory is only for the V2 staging foundation. It starts a **fixture** HTTP API, PostgreSQL, and Redis. It does not deploy Core or the customer Console, configure public DNS, create real sessions, or move data from V1.

## Fixed boundary

| Resource | Phase 0 |
|---|---|
| Deployment | Separate `feat/console-v2-phase-0` branch. The workflow runs only on this branch on a GitHub-hosted temporary machine. No production deploy jobs or secrets. |
| Hostname | `console-v2.test`, a reserved test name checked via HTTP Host. No public DNS or host ports. |
| Docker | Exclusive, explicitly labeled Docker daemon. Dedicated project, unique internal bridge with isolated gateway, no IPv6 routing, host mounts other than the reviewed fixture inputs, or Docker socket mounts. |
| Database | Fresh `console_v2_phase0` database in a private labeled Compose project volume with two synthetic rows. No V1 backup or imported data. |
| Queue | Dedicated password-protected Redis instance. Fixture key only; no workers, external providers or reused Redis DB indexes. |
| Secrets | Unique, generated PostgreSQL and Redis passwords in a private, ignored runtime directory. Never use a V1 env file. |
| Authentication | No cookie or token issuance in Phase 0. Reserve `__Host-pesaguard-v2-staging-session` and `urn:pesaguard:console-v2:staging` for Phase 1. When enabled, use separate keys, audiences and host-only cookies, with an explicitly approved staging origin. |
| External effects | Payments, charging, email, OAuth and outbound webhook delivery are disabled. The probe rejects requests that would mutate data and starts only with its exact known environment settings. |

Isolation uses Docker's [internal isolated bridge](https://docs.docker.com/engine/network/port-publishing/#gateway-modes), available in Engine 28+. This is an environment boundary, not a replacement for authorization within V2.

## Run order

1. Run `python3 -m unittest discover -s ops/console-v2 -p 'test_*.py' -v`. These tests do not call Docker or any V1 service.
2. Prefer the branch-only GitHub Actions job, or use a **separate, clean V2 VM** with Docker Engine 28+ and a recent Compose plugin. Do **not** label or reconfigure the V1 VPS. An operator must supply an exclusive local Docker context named `pesaguard-console-v2` and a daemon label `pesaguard.environment=console-v2-staging`; the launcher refuses hosts with other containers.
3. From the repository root on that VM, run the following in order:

   ```sh
   python3 ops/console-v2/isolation.py validate
   python3 ops/console-v2/isolation.py up
   python3 ops/console-v2/isolation.py verify
   ```

   Give the fixture database time to initialize before the verification step and retry verification if PostgreSQL is still starting. Verification inspects the exact running network, verifies no unexpected attachment or port mapping, checks that documentation-only external addresses are unreachable, checks hostname and read-only behavior, queries both synthetic rows, and exercises authenticated Redis. Do not test by connecting to production addresses.
4. Stop **only** the V2 fixture containers with `python3 ops/console-v2/isolation.py down`. It retains the V2 fixture volume. There is no prune command, V1 rollback or operation against any existing live stack.

## Exit gate

- The unit tests and real Docker run must both pass.
- Before hosted staging, select a dedicated staging VM/project, verify that it is not the V1 VPS, and provision separate ingress, TLS, secrets, database and queue under that owner. Do not connect V2 to V1 by adding a shared private network.
- Bind the console and API to approved staging origins only. Prove that V1 cookies and tokens are rejected, that staging destinations cannot access V1, and that test workspaces cannot see each other before wiring write operations.
- This Phase 0 code does not move production traffic. V1 remains serving and collecting payments as before. Separate billing is prohibited: the first real rollout needs a single billing authority and one subscription ledger per organization.

## Validation evidence

The Python boundary tests also run on machines without a Docker daemon. Docker Compose v5.3.1 successfully rendered the generated configuration; this proves the launcher can validate the real Compose configuration format, not that containers started or that traffic was blocked. Runtime verification is captured separately by the branch-only Actions job.

## Cloudflare guard

The repository is connected to the existing Developer Worker. On this branch only, the legacy root build stops before bundling and both Wrangler configurations point away from V1 Worker names and domains, to an intentionally absent assets directory. Build the V2 preview from `dashboard-reference/` instead. The Worker can still show an automatically triggered failed check for this branch. Exclude `feat/console-v2-phase-0` in the existing Worker's non-production branch filters before enabling any hosted V2 rollout; V2 must use a separately configured project. Do not add the V2 branch to V1's production branch settings.
