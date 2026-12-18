# Account requests in the dashboard preview

Open **Settings → Danger zone → Personal account**. The preview starts as the sample workspace owner. Switch to Sarah Wanjiku to submit a request, then switch to the selected sample reviewers to approve or decline it. The last verified active owner and accounts without verified MFA cannot request suspension or deletion.

- “All eligible members” snapshots all other active, MFA-verified members in this workspace. “Selected members” requires a non-empty subset. Each selected member must approve; one decline ends the request. To change reviewers or replace an ineligible reviewer, cancel and resubmit.
- The final approval schedules deletion exactly 30 days later. The requester can cancel before that timestamp. The preview does not run a deletion job.
- The final suspension approval immediately marks the sample personal account suspended and blocks its sample Team access. A Team membership restore does not lift personal account suspension.
- In **Team → Members**, owners and administrators can view member details and, for permitted targets, suspend or restore workspace membership or revoke elevated privileges. Revocation keeps membership, restricts it to Viewer and any existing Test access, removes explicit privileges and leaves project scope unchanged. Administrators cannot change other administrators, and no one can use these actions on their own membership or an owner.
- The sample Team activity log records submissions, decisions and membership changes. Preview changes last for the current app session. They do not notify real members, revoke real sessions, or change live resources.

Production activation is separate: enforce account ownership and review eligibility in the Developer API, bind destructive decisions to fresh MFA, store requests and decisions transactionally, use the approved notification outbox, revoke only affected sessions, and run a server-side cancellable deletion job with ownership and retention checks. Do not ship the preview persona switch to production.
